import { useState } from "react";
import {
    IonActionSheet, IonAlert, IonBadge, IonButton, IonButtons, IonChip, IonContent, IonDatetime, IonHeader, IonIcon,
    IonModal, IonSpinner, IonTitle, IonToolbar,
} from "@ionic/react";
import { close } from "ionicons/icons";
import dayjs from "dayjs";
import { useClearVisitedMutation, useDeletePlaceMutation, useMarkVisitedMutation } from "../state/api/placeApi";
import { useGetListsQuery } from "../state/api/listApi";
import { useIsPhone } from "../hooks/useIsPhone";
import { readableOn } from "../tagColors";
import type { Place } from "../types/place";

// dayjs reads YYYY-MM-DD as a local date; new Date("2026-03-04") is UTC midnight and shows Mar 3 west of UTC.
const formatVisit = (visitedOn: string) => {
    const date = dayjs(visitedOn);
    return date.toDate().toLocaleDateString(undefined, {
        month: 'short', day: 'numeric', year: date.isSame(dayjs(), 'year') ? undefined : 'numeric',
    });
};

type Props = { place: Place | undefined; onClose: () => void; onEdit: () => void };

const PlaceDetail = ({ place, onClose, onEdit }: Props) => {
    const { data: lists = [] } = useGetListsQuery();
    const isPhone = useIsPhone();
    const [deletePlace] = useDeletePlaceMutation();
    const [confirming, setConfirming] = useState(false);
    const [error, setError] = useState(false);
    const [markVisited, { isLoading: marking }] = useMarkVisitedMutation();
    const [clearVisited, { isLoading: clearing }] = useClearVisitedMutation();
    const [visitError, setVisitError] = useState(false);
    const [visitMenu, setVisitMenu] = useState(false);
    const [pickingDate, setPickingDate] = useState(false);
    const [shownId, setShownId] = useState(place?.id);
    const [lastPlace, setLastPlace] = useState(place);

    // Reset the overlays and errors when a different place is selected (or the details close).
    if (shownId !== place?.id) {
        setShownId(place?.id);
        setConfirming(false);
        setError(false);
        setVisitError(false);
        setVisitMenu(false);
        setPickingDate(false);
    }
    // Keep the last place on screen so the sheet doesn't go blank while it animates out.
    if (place && place !== lastPlace) setLastPlace(place);
    const shown = place ?? lastPlace;

    const handleDelete = async () => {
        if (!place) return;
        setError(false);
        try {
            await deletePlace(place.id).unwrap();
            onClose();
        } catch {
            setError(true);
        }
    };

    // The client sends its own local date, so "today" is the user's today, not the server's UTC one.
    const today = dayjs().format('YYYY-MM-DD');
    const busy = marking || clearing;
    const updateVisit = async (call: () => Promise<unknown>) => {
        if (busy) return; // ignore repeat taps while saving
        setVisitError(false);
        setPickingDate(false);
        try {
            await call();
        } catch {
            setVisitError(true);
        }
    };
    const visitOn = (date: string) => place && updateVisit(() => markVisited({ id: place.id, visited_on: date }).unwrap());
    const unvisit = () => place && updateVisit(() => clearVisited(place.id).unwrap());

    const placeLists = lists.filter(list => shown?.list_ids.includes(list.id));

    // Phones get a sheet over the map: half height to start, draggable up to full or down to close. At half height
    // the map behind stays usable, so another pin can be tapped. Desktop gets a side sheet (see theme/variables.css).
    const sheet = isPhone ? { breakpoints: [0, 0.5, 1], initialBreakpoint: 0.5, backdropBreakpoint: 0.5 } : { className: "side-sheet" };

    return (
        <IonModal isOpen={!!place} onDidDismiss={onClose} aria-label={shown?.title} {...sheet}>
            <IonHeader>
                <IonToolbar>
                    <IonTitle>{shown?.title}</IonTitle>
                    <IonButtons slot="end">
                        {/* Native, so its label stays on the button (Ionic moves aria-label into its shadow DOM). */}
                        <button type="button" aria-label="Close" onClick={onClose} className="p-2 text-gray-600 cursor-pointer">
                            <IonIcon icon={close} aria-hidden="true" className="text-xl" />
                        </button>
                    </IonButtons>
                </IonToolbar>
            </IonHeader>
            <IonContent className="ion-padding">
                {shown && (
                    <div className="flex flex-col gap-3">
                        {shown.visited_on && (
                            <button type="button" aria-haspopup="menu" onClick={() => setVisitMenu(true)} className="w-fit cursor-pointer">
                                <IonBadge color="success">Visited {formatVisit(shown.visited_on)}</IonBadge>
                            </button>
                        )}
                        <p className="text-sm text-gray-500">{shown.address}</p>
                        {shown.description && <p className="text-sm">{shown.description}</p>}
                        {shown.notes && (
                            <div>
                                <p className="text-xs font-semibold text-gray-500">Notes</p>
                                <p className="text-sm">{shown.notes}</p>
                            </div>
                        )}
                        {shown.tags.length > 0 && (
                            <div className="flex flex-wrap gap-1">
                                {shown.tags.map(tag => (
                                    <IonChip key={tag.id} className="m-0 text-xs" style={{ backgroundColor: tag.color, color: readableOn(tag.color) }}>
                                        {tag.name}
                                    </IonChip>
                                ))}
                            </div>
                        )}
                        {placeLists.length > 0 && (
                            <div>
                                <p className="text-xs font-semibold text-gray-500">Lists</p>
                                {placeLists.map(list => <p key={list.id} className="text-sm">{list.title}</p>)}
                            </div>
                        )}
                        {shown.link_url && (
                            <a href={shown.link_url} target="_blank" rel="noopener noreferrer"
                                className="block text-center rounded-md bg-blue-50 text-blue-700 py-2 text-sm font-medium">
                                Open link
                            </a>
                        )}

                        <div className="flex gap-2">
                            <IonButton className="flex-1" fill="outline" color="medium" onClick={onEdit}>Edit</IonButton>
                            {!shown.visited_on && (
                                <IonButton className="flex-1" color="success" fill="outline" aria-busy={busy} onClick={() => visitOn(today)}>
                                    {busy && <IonSpinner slot="end" name="crescent" />}
                                    Mark visited
                                </IonButton>
                            )}
                        </div>
                        {visitError && <p role="alert" className="text-sm text-red-600">Couldn't update the visit. Please try again.</p>}
                        {error && <p role="alert" className="text-sm text-red-600">Couldn't delete this place. Please try again.</p>}
                        <IonButton fill="clear" color="danger" onClick={() => setConfirming(true)}>Delete</IonButton>
                    </div>
                )}
            </IonContent>

            <IonActionSheet
                isOpen={visitMenu}
                header={shown?.visited_on ? `Visited ${formatVisit(shown.visited_on)}` : undefined}
                onDidDismiss={() => setVisitMenu(false)}
                buttons={[
                    { text: 'Change date', handler: () => setPickingDate(true) },
                    { text: 'Mark not visited', role: 'destructive', handler: () => { unvisit(); } },
                    { text: 'Cancel', role: 'cancel' },
                ]}
            />
            <IonModal isOpen={pickingDate} onDidDismiss={() => setPickingDate(false)} aria-label="Change visit date" className="date-sheet">
                <IonDatetime
                    presentation="date"
                    max={today}
                    value={shown?.visited_on ?? undefined}
                    aria-label="Visit date"
                    onIonChange={e => typeof e.detail.value === 'string' && visitOn(e.detail.value.slice(0, 10))}
                />
            </IonModal>
            <IonAlert
                isOpen={confirming}
                header="Delete this place?"
                onDidDismiss={() => setConfirming(false)}
                buttons={[
                    { text: 'Cancel', role: 'cancel' },
                    { text: 'Delete', role: 'destructive', handler: () => { handleDelete(); } },
                ]}
            />
        </IonModal>
    );
};

export default PlaceDetail;
