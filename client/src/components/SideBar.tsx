import { useRef, useState } from "react";
import { useDispatch } from "react-redux";
import {
    IonAlert, IonBadge, IonChip, IonContent, IonIcon, IonItem, IonItemOption, IonItemOptions, IonItemSliding, IonLabel, IonList,
    IonRefresher, IonRefresherContent, IonSegment, IonSegmentButton,
} from "@ionic/react";
import { addOutline, checkmark, pencilOutline } from "ionicons/icons";
import ListEditor from "./ListEditor";
import TagEditor from "./TagEditor";
import type { List } from "../types/list";
import type { Tag } from "../types/tag";
import { useDeleteListMutation, useGetListsQuery } from "../state/api/listApi";
import { useGetTagsQuery } from "../state/api/tagApi";
import { useGetPlacesQuery } from "../state/api/placeApi";
import type { VisitedFilter } from "../types/place";
import { refreshData } from "../state/api/refreshData";
import { readableOn } from "../tagColors";
import { filterCounts } from "../filterCounts";
import type { AppDispatch } from "../state/store";

const LOAD_ERROR = 'Something went wrong. Please try again later.';
const VISITED_VALUES: VisitedFilter[] = ['all', 'to-visit', 'visited'];
const NO_MATCHES = 'No places with the other filters';

type Props = {
    tagFilter: number[];
    onTagFilterChange: (ids: number[]) => void;
    listFilter: number[];
    onListFilterChange: (ids: number[]) => void;
    visitedFilter: VisitedFilter;
    onVisitedFilterChange: (filter: VisitedFilter) => void;
};

const toggled = (ids: number[], id: number) => (ids.includes(id) ? ids.filter(i => i !== id) : [...ids, id]);

const SideBar = ({ tagFilter, onTagFilterChange, listFilter, onListFilterChange, visitedFilter, onVisitedFilterChange }: Props) => {
    const [editing, setEditing] = useState<Tag | null>(null);
    const [editingList, setEditingList] = useState<List | "new" | null>(null);
    const [swiped, setSwiped] = useState<List | null>(null);
    const slidingList = useRef<HTMLIonListElement>(null);
    const [swipeError, setSwipeError] = useState(false);
    const [deleteList] = useDeleteListMutation();
    const dispatch = useDispatch<AppDispatch>();
    const dropList = (id: number) => { if (listFilter.includes(id)) onListFilterChange(listFilter.filter(l => l !== id)); };
    // Swipe-to-delete on a list row (phones); the editor's Delete does the same on desktop.
    const deleteSwiped = async (list: List) => {
        setSwipeError(false);
        try {
            await deleteList(list.id).unwrap();
            dropList(list.id);
        } catch {
            setSwipeError(true);
        }
    };

    const { data: lists = [], isLoading: listsLoading, isError: listsError } = useGetListsQuery();
    const { data: tags = [], isLoading: tagsLoading, isError: tagsError } = useGetTagsQuery();
    // The unfiltered places (the map's own cache entry when nothing is filtered) drive counts that follow the filters.
    const { data: allPlaces } = useGetPlacesQuery();
    const filtering = tagFilter.length > 0 || listFilter.length > 0 || visitedFilter !== 'all';
    const counts = allPlaces && filterCounts(allPlaces, { tagFilter, listFilter, visitedFilter });
    // No visited counts until places load, so a failed or pending load doesn't read as zero. Tags and lists fall back
    // to their stored totals meanwhile.
    const counted = (label: string, n: number) => (counts ? `${label} ${n}` : label);
    const tagCount = (tag: Tag) => (counts ? counts.tag(tag.id) : tag.places_count);
    const listCount = (list: List) => (counts ? counts.list(list.id) : list.places_count);
    // While filtering, an option that would match nothing is dimmed (but still selectable).
    const dimmed = (n: number, selected: boolean) => filtering && n === 0 && !selected;
    const VISITED_OPTIONS: { value: VisitedFilter; label: string; count: number }[] = [
        { value: 'all', label: 'All', count: counts?.all ?? 0 },
        { value: 'to-visit', label: 'To visit', count: counts?.toVisit ?? 0 },
        { value: 'visited', label: 'Visited', count: counts?.visited ?? 0 },
    ];

    return (
        <IonContent className="ion-padding">
            <IonRefresher slot="fixed" onIonRefresh={e => refreshData(dispatch, () => e.detail.complete())}>
                <IonRefresherContent />
            </IonRefresher>
            {/* ionChange covers keyboard (Enter/Space) and dragging the indicator; onClick also catches a tap on the
                already-selected option, so the menu still closes on a phone. */}
            <IonSegment aria-label="Visited filter" value={visitedFilter} className="mb-3"
                onIonChange={e => VISITED_VALUES.includes(e.detail.value as VisitedFilter) && onVisitedFilterChange(e.detail.value as VisitedFilter)}>
                {VISITED_OPTIONS.map(({ value, label, count }) => (
                    <IonSegmentButton key={value} value={value} data-selected={visitedFilter === value ? "true" : undefined} onClick={() => onVisitedFilterChange(value)}>
                        <IonLabel>{counted(label, count)}</IonLabel>
                    </IonSegmentButton>
                ))}
            </IonSegment>
            <div className="flex items-center justify-between mb-1">
                <h2 className="text-base font-semibold">Your Lists</h2>
                <button type="button" aria-label="New list" onClick={() => setEditingList("new")} className="p-1 text-gray-500 hover:text-black cursor-pointer">
                    <IonIcon icon={addOutline} aria-hidden="true" />
                </button>
            </div>
            {listFilter.length > 1 && <p className="text-xs text-gray-500 mb-1">Places in any of these lists</p>}
            <IonList ref={slidingList} lines="none" className="mb-4">
                {listsLoading && <IonItem><IonLabel color="medium">Loading…</IonLabel></IonItem>}
                {listsError && <IonItem><p role="alert" className="text-sm text-red-600">{LOAD_ERROR}</p></IonItem>}
                {!listsLoading && !listsError && lists.length === 0 && <IonItem><IonLabel color="medium">No lists yet</IonLabel></IonItem>}
                {lists.map(list => {
                    const selected = listFilter.includes(list.id);
                    const n = listCount(list);
                    return (
                        <IonItemSliding key={list.id}>
                            <IonItem className={dimmed(n, selected) ? "opacity-50" : undefined}>
                                <button type="button" aria-pressed={selected} aria-description={dimmed(n, selected) ? NO_MATCHES : undefined}
                                    onClick={() => onListFilterChange(toggled(listFilter, list.id))}
                                    className={`flex-1 flex items-center gap-1 text-left text-sm cursor-pointer rounded px-1 py-1 ${selected ? "font-semibold text-black bg-blue-50" : "text-gray-700 hover:text-black"}`}>
                                    {/* The checkmark, not just the background, shows the selection at a glance. */}
                                    <IonIcon icon={checkmark} aria-hidden="true" className={selected ? "text-blue-600" : "invisible"} />
                                    {list.title} <IonBadge color={selected ? "primary" : "light"}>{n}</IonBadge>
                                </button>
                                <button type="button" aria-label={`Edit ${list.title}`} onClick={() => setEditingList(list)} className="p-1 text-gray-500 hover:text-black cursor-pointer">
                                    <IonIcon icon={pencilOutline} aria-hidden="true" />
                                </button>
                            </IonItem>
                            <IonItemOptions side="end">
                                <IonItemOption color="danger" onClick={() => setSwiped(list)}>Delete</IonItemOption>
                            </IonItemOptions>
                        </IonItemSliding>
                    );
                })}
            </IonList>
            {swipeError && <p role="alert" className="text-sm text-red-600 mb-2">Couldn't delete the list. Please try again.</p>}
            <IonAlert
                isOpen={swiped !== null}
                header={`Delete ${swiped?.title ?? "this list"}?`}
                message="Its places stay on the map."
                onDidDismiss={() => { setSwiped(null); slidingList.current?.closeSlidingItems?.(); }}
                buttons={[{ text: 'Cancel', role: 'cancel' }, { text: 'Delete', role: 'destructive', handler: () => { if (swiped) deleteSwiped(swiped); } }]}
            />

            <div className="flex items-center justify-between mb-1">
                <h2 className="text-base font-semibold">Tags</h2>
                {tagFilter.length > 0 && (
                    <button type="button" onClick={() => onTagFilterChange([])} className="text-xs text-blue-600 cursor-pointer">Clear tags</button>
                )}
            </div>
            {tagFilter.length > 1 && <p className="text-xs text-gray-500 mb-1">Places with any of these tags</p>}
            <div className="flex flex-wrap gap-1">
                {tagsLoading && <span className="text-sm text-gray-500">Loading…</span>}
                {tagsError && <span role="alert" className="text-sm text-red-600">{LOAD_ERROR}</span>}
                {!tagsLoading && !tagsError && tags.length === 0 && <span className="text-sm text-gray-500">No tags yet</span>}
                {tags.map(tag => {
                    const selected = tagFilter.includes(tag.id);
                    const n = tagCount(tag);
                    return (
                        <IonChip key={tag.id} className={`m-0 text-xs ${selected ? "ring-2 ring-offset-1 ring-gray-800" : ""} ${dimmed(n, selected) ? "opacity-40" : ""}`}
                            style={{ backgroundColor: tag.color, color: readableOn(tag.color) }}>
                            <button type="button" aria-pressed={selected} aria-description={dimmed(n, selected) ? NO_MATCHES : undefined}
                                onClick={() => onTagFilterChange(toggled(tagFilter, tag.id))} className="flex items-center gap-0.5 cursor-pointer">
                                {selected && <IonIcon icon={checkmark} aria-hidden="true" />}
                                {tag.name} <span className="opacity-70">{n}</span>
                            </button>
                            <button type="button" aria-label={`Edit ${tag.name}`} onClick={() => setEditing(tag)} className="ml-1 cursor-pointer">
                                <IonIcon icon={pencilOutline} aria-hidden="true" />
                            </button>
                        </IonChip>
                    );
                })}
            </div>
            {editing && (
                <TagEditor
                    key={editing.id}
                    tag={editing}
                    onClose={() => setEditing(null)}
                    onDeleted={id => onTagFilterChange(tagFilter.filter(t => t !== id))}
                />
            )}
            {editingList && (
                <ListEditor
                    key={editingList === "new" ? "new" : editingList.id}
                    list={editingList === "new" ? undefined : editingList}
                    onClose={() => setEditingList(null)}
                    onDeleted={dropList}
                />
            )}
        </IonContent>
    );
};

export default SideBar;
