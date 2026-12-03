import { useEffect, useRef, useState } from "react";
import {
    IonButton, IonButtons, IonChip, IonContent, IonHeader, IonIcon, IonInput, IonModal, IonTextarea, IonTitle, IonToolbar, useIonToast,
} from "@ionic/react";
import { add, checkmark, closeCircle } from "ionicons/icons";
import { useForm } from "@mantine/form";
import { useMapsLibrary } from "@vis.gl/react-google-maps";
import { useCreatePlaceMutation, useUpdatePlaceMutation } from "../state/api/placeApi";
import { useCreateTagMutation, useGetTagsQuery } from "../state/api/tagApi";
import { useGetListsQuery } from "../state/api/listApi";
import { errorMessage } from "../state/api/errorMessage";
import { useDebouncedValue } from "../hooks/useDebouncedValue";
import type { CreatePlacePayload, Place } from "../types/place";
import { nextTagColor } from "../tagColors";

type Props = { place?: Place; onClose: () => void; onSaved: (place: Place) => void };

const isHttpUrl = (value: string) => {
    try {
        const url = new URL(value);
        return url.protocol === "http:" || url.protocol === "https:";
    } catch {
        return false;
    }
};

const MAX_SUGGESTIONS = 8;

const PlaceForm = ({ place, onClose, onSaved }: Props) => {
    const placesLib = useMapsLibrary("places");
    const [createPlace, createStatus] = useCreatePlaceMutation();
    const [updatePlace, updateStatus] = useUpdatePlaceMutation();
    const { data: tags = [] } = useGetTagsQuery();
    const { data: lists = [] } = useGetListsQuery();
    const [createTag, createTagStatus] = useCreateTagMutation();
    const [presentToast] = useIonToast();
    const [submitError, setSubmitError] = useState<string | null>(null);
    const saving = createStatus.isLoading || updateStatus.isLoading || createTagStatus.isLoading;

    const searchInput = useRef<HTMLIonInputElement>(null);
    const [search, setSearch] = useState("");
    const debouncedSearch = useDebouncedValue(search, 300);
    const [predictions, setPredictions] = useState<google.maps.places.PlacePrediction[]>([]);
    const [pickedLabel, setPickedLabel] = useState<string | null>(null);
    const sessionToken = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
    const latestPick = useRef(0);
    const [tagQuery, setTagQuery] = useState("");
    // Tags this form already created, so a retry after a failed save reuses them instead of re-creating them.
    const createdTags = useRef(new Map<string, number>());

    const form = useForm({
        initialValues: {
            title: place?.title ?? "",
            link_url: place?.link_url ?? "",
            description: place?.description ?? "",
            notes: place?.notes ?? "",
            location_name: place?.location_name ?? "",
            address: place?.address ?? "",
            lat: place?.lat ?? null as number | null,
            lng: place?.lng ?? null as number | null,
            google_place_id: place?.google_place_id ?? "",
            tags: place?.tags.map(t => t.name) ?? [],
            list_ids: place?.list_ids ?? [],
        },
        validate: {
            title: (value) => (value.trim() ? null : "Title is required"),
            lat: (value) => (value === null ? "Pick a location from the search" : null),
            link_url: (value) => (!value || isHttpUrl(value) ? null : "Enter an http(s) URL"),
        },
    });

    // Binds a text field to the form; Ionic shows errorText only on an ion-invalid, ion-touched field.
    const field = (name: "title" | "link_url" | "description" | "notes") => {
        const error = form.errors[name] as string | undefined;
        return {
            value: form.values[name],
            onIonInput: (e: CustomEvent<{ value?: string | null }>) => form.setFieldValue(name, e.detail.value ?? ""),
            errorText: error,
            className: error ? "ion-invalid ion-touched" : undefined,
        };
    };

    useEffect(() => {
        // Picking an option writes its label into the search box; don't search for it again.
        if (!placesLib || !debouncedSearch.trim() || debouncedSearch === pickedLabel) return;
        let current = true;
        sessionToken.current ??= new placesLib.AutocompleteSessionToken();
        placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions({ input: debouncedSearch, sessionToken: sessionToken.current })
            .then(({ suggestions }) => {
                if (current) setPredictions(suggestions.flatMap(s => (s.placePrediction ? [s.placePrediction] : [])));
            })
            .catch(() => current && setPredictions([]));
        return () => { current = false; };
    }, [placesLib, debouncedSearch, pickedLabel]);

    const pickLocation = async (prediction: google.maps.places.PlacePrediction) => {
        const pick = ++latestPick.current;
        const label = prediction.text.toString();
        setPickedLabel(label);
        setSearch(label);
        // Clear the old location so a failed or pending pick can't be saved with stale coordinates.
        form.setValues({ location_name: "", address: "", lat: null, lng: null, google_place_id: "" });
        const picked = prediction.toPlace();
        try {
            await picked.fetchFields({ fields: ["displayName", "formattedAddress", "location"] });
        } catch {
            if (pick === latestPick.current) form.setFieldError("lat", "Couldn't load that place. Try searching again.");
            return;
        }
        if (pick !== latestPick.current) return; // a newer pick won the race
        sessionToken.current = null; // a session ends once a place's details are fetched
        const name = picked.displayName ?? "";
        form.setValues({
            location_name: name,
            address: picked.formattedAddress ?? "",
            lat: picked.location?.lat() ?? null,
            lng: picked.location?.lng() ?? null,
            google_place_id: picked.id,
            ...(form.getValues().title.trim() ? {} : { title: name }),
        });
        form.clearFieldError("lat");
    };
    // The options show inline under the search (never over the next field) until one is picked.
    const showPredictions = search.trim() !== "" && search !== pickedLabel;

    // Tags: chosen names as removable chips, then an input whose matches show inline as chips to tap.
    const chosen = form.values.tags;
    const isChosen = (name: string) => chosen.some(n => n.toLowerCase() === name.trim().toLowerCase());
    const query = tagQuery.trim().toLowerCase();
    const suggestions = query ? tags.filter(t => t.name.toLowerCase().includes(query) && !isChosen(t.name)).slice(0, MAX_SUGGESTIONS) : [];
    const canCreate = query !== "" && !isChosen(tagQuery) && !tags.some(t => t.name.toLowerCase() === query);
    const addTag = (name: string) => {
        if (name.trim() && !isChosen(name)) form.setFieldValue("tags", [...chosen, name.trim()]);
        setTagQuery("");
    };
    const removeTag = (name: string) => form.setFieldValue("tags", chosen.filter(n => n !== name));
    const onTagKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === "Enter") {
            e.preventDefault();
            // An existing tag typed in another case is added under its own name.
            addTag(tags.find(t => t.name.toLowerCase() === query)?.name ?? tagQuery);
        } else if (e.key === "Backspace" && !tagQuery && chosen.length) {
            removeTag(chosen[chosen.length - 1]);
        }
    };

    const toggleList = (id: number) => form.setFieldValue("list_ids",
        form.values.list_ids.includes(id) ? form.values.list_ids.filter(l => l !== id) : [...form.values.list_ids, id]);

    // Typed names that match no tag (case-insensitive, like the server's uniqueness rule) are created on save,
    // so cancelling before saving leaves no orphan tags. New tags get the least-used palette color, so their pins stand out.
    const resolveTagIds = async (names: string[]) => {
        // The place's own tags count as known even if the tags list hasn't loaded.
        const known = [...tags, ...(place?.tags ?? [])];
        const usedColors = [...new Map(known.map(t => [t.id, t.color])).values()]; // the place's tags are also in `tags`
        const ids: number[] = [];
        for (const name of names) {
            const key = name.trim().toLowerCase();
            let id = known.find(t => t.name.toLowerCase() === key)?.id ?? createdTags.current.get(key);
            if (id === undefined) {
                const color = nextTagColor(usedColors);
                id = (await createTag({ name: name.trim(), color }).unwrap()).id;
                usedColors.push(color);
                createdTags.current.set(key, id);
            }
            ids.push(id);
        }
        return [...new Set(ids)];
    };

    const handleSubmit = async (values: typeof form.values) => {
        if (saving) return;
        setSubmitError(null);
        // Edits send only changed fields, so display-only values (like a missing address's placeholder) aren't saved back.
        const { tags: tagNames, list_ids: listIds, ...fieldValues } = values;
        const fields = Object.entries(fieldValues).filter(([key]) => !place || form.isDirty(key));
        // Blank optional fields are stored as null, not "". Built per key, so TS can't see the shape:
        // title and lat/lng are guaranteed by validation, and the API accepts null for the rest.
        const payload = Object.fromEntries(fields.map(([key, value]) => [key, value === "" ? null : value])) as unknown as CreatePlacePayload;
        try {
            if (!place || form.isDirty("list_ids")) payload.list_ids = listIds;
            if (!place || form.isDirty("tags")) payload.tag_ids = await resolveTagIds(tagNames);
            const saved = place
                ? await updatePlace({ id: place.id, ...payload }).unwrap()
                : await createPlace(payload).unwrap();
            presentToast({ message: "Place saved", color: "success", duration: 2000, position: "top" });
            onSaved(saved);
        } catch (err) {
            setSubmitError(errorMessage(err, "Couldn't save the place."));
        }
    };
    const submit = form.onSubmit(handleSubmit);
    const heading = place ? "Edit place" : "Add place";

    return (
        <IonModal isOpen onDidDismiss={onClose} onDidPresent={() => searchInput.current?.setFocus()} aria-label={heading} className="form-sheet">
            <IonHeader>
                <IonToolbar>
                    <IonButtons slot="start"><IonButton onClick={onClose}>Cancel</IonButton></IonButtons>
                    <IonTitle>{heading}</IonTitle>
                    <IonButtons slot="end">
                        <IonButton strong disabled={saving} onClick={() => submit()}>Save</IonButton>
                    </IonButtons>
                </IonToolbar>
            </IonHeader>
            <IonContent className="ion-padding">
                <form onSubmit={submit} className="flex flex-col gap-4">
                    <div>
                        <IonInput ref={searchInput} label="Location" labelPlacement="stacked" fill="outline" placeholder="Search for a place"
                            value={search} onIonInput={e => setSearch(e.detail.value ?? "")}
                            errorText={form.errors.lat as string | undefined} className={form.errors.lat ? "ion-invalid ion-touched" : undefined} />
                        {form.values.address && <p className="mt-1 text-xs text-gray-500">{form.values.address}</p>}
                        {showPredictions && (
                            <div role="listbox" aria-label="Locations" className="mt-1 rounded-md border border-gray-200">
                                {predictions.map(p => (
                                    <button key={p.placeId} type="button" role="option" aria-selected={false} onClick={() => pickLocation(p)}
                                        className="block w-full text-left px-3 py-2 text-sm hover:bg-gray-50 cursor-pointer">
                                        {p.text.toString()}
                                    </button>
                                ))}
                                {predictions.length === 0 && debouncedSearch.trim() && <p className="px-3 py-2 text-sm text-gray-500">No matches</p>}
                            </div>
                        )}
                    </div>
                    <IonInput label="Title" labelPlacement="stacked" fill="outline" {...field("title")} />

                    <div>
                        <p className="text-sm text-gray-700 mb-1">Tags</p>
                        {chosen.length > 0 && (
                            <div className="flex flex-wrap gap-1 mb-1">
                                {chosen.map(name => (
                                    <IonChip key={name} className="m-0 text-xs">
                                        {name}
                                        <button type="button" aria-label={`Remove tag ${name}`} onClick={() => removeTag(name)} className="ml-1 cursor-pointer">
                                            <IonIcon icon={closeCircle} aria-hidden="true" />
                                        </button>
                                    </IonChip>
                                ))}
                            </div>
                        )}
                        <IonInput aria-label="Add tags" fill="outline" placeholder="Add tags" value={tagQuery}
                            onIonInput={e => setTagQuery(e.detail.value ?? "")} onKeyDown={onTagKeyDown} />
                        {(suggestions.length > 0 || canCreate) && (
                            <div className="flex flex-wrap gap-1 mt-1">
                                {suggestions.map(t => (
                                    <IonChip key={t.id} outline className="m-0 text-xs">
                                        <button type="button" onClick={() => addTag(t.name)} className="cursor-pointer">{t.name}</button>
                                    </IonChip>
                                ))}
                                {canCreate && (
                                    <IonChip outline color="primary" className="m-0 text-xs">
                                        <button type="button" onClick={() => addTag(tagQuery)} className="flex items-center gap-0.5 cursor-pointer">
                                            <IonIcon icon={add} aria-hidden="true" />Create tag "{tagQuery.trim()}"
                                        </button>
                                    </IonChip>
                                )}
                            </div>
                        )}
                    </div>

                    <div role="group" aria-label="Lists">
                        <p className="text-sm text-gray-700 mb-1">Lists</p>
                        {lists.length === 0 && <p className="text-xs text-gray-500">No lists yet</p>}
                        <div className="flex flex-wrap gap-1">
                            {lists.map(list => {
                                const selected = form.values.list_ids.includes(list.id);
                                return (
                                    <IonChip key={list.id} color={selected ? "primary" : undefined} outline={!selected} className="m-0 text-xs">
                                        <button type="button" aria-pressed={selected} onClick={() => toggleList(list.id)} className="flex items-center gap-0.5 cursor-pointer">
                                            {selected && <IonIcon icon={checkmark} aria-hidden="true" />}
                                            {list.title}
                                        </button>
                                    </IonChip>
                                );
                            })}
                        </div>
                    </div>

                    <IonInput label="Link" labelPlacement="stacked" fill="outline" placeholder="https://www.instagram.com/reel/…" {...field("link_url")} />
                    <IonTextarea label="Description" labelPlacement="stacked" fill="outline" autoGrow rows={2} {...field("description")} />
                    <IonTextarea label="Notes" labelPlacement="stacked" fill="outline" autoGrow rows={2} {...field("notes")} />

                    {submitError && <p role="alert" className="text-sm text-red-600">{submitError}</p>}
                    {/* Save lives in the toolbar, outside the form; this lets Enter in a field save, as before. */}
                    <button type="submit" className="sr-only" tabIndex={-1} aria-hidden="true" />
                </form>
            </IonContent>
        </IonModal>
    );
};

export default PlaceForm;
