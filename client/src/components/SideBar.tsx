import { useState } from "react";
import { useDispatch } from "react-redux";
import { IonBadge, IonChip, IonContent, IonIcon, IonItem, IonLabel, IonList, IonRefresher, IonRefresherContent, IonSegment, IonSegmentButton } from "@ionic/react";
import { addOutline, pencilOutline } from "ionicons/icons";
import ListEditor from "./ListEditor";
import TagEditor from "./TagEditor";
import type { List } from "../types/list";
import type { Tag } from "../types/tag";
import { useGetListsQuery } from "../state/api/listApi";
import { useGetTagsQuery } from "../state/api/tagApi";
import { useGetPlacesQuery } from "../state/api/placeApi";
import type { VisitedFilter } from "../types/place";
import { refreshData } from "../state/api/refreshData";
import { readableOn } from "../tagColors";
import type { AppDispatch } from "../state/store";

const LOAD_ERROR = 'Something went wrong. Please try again later.';
const VISITED_VALUES: VisitedFilter[] = ['all', 'to-visit', 'visited'];

type Props = {
    tagFilter: number[];
    onTagFilterChange: (ids: number[]) => void;
    listFilter: number | null;
    onListFilterChange: (id: number | null) => void;
    visitedFilter: VisitedFilter;
    onVisitedFilterChange: (filter: VisitedFilter) => void;
};

const SideBar = ({ tagFilter, onTagFilterChange, listFilter, onListFilterChange, visitedFilter, onVisitedFilterChange }: Props) => {
    const [editing, setEditing] = useState<Tag | null>(null);
    const [editingList, setEditingList] = useState<List | "new" | null>(null);
    const toggle = (id: number) =>
        onTagFilterChange(tagFilter.includes(id) ? tagFilter.filter(t => t !== id) : [...tagFilter, id]);

    const { data: lists = [], isLoading: listsLoading, isError: listsError } = useGetListsQuery();
    const { data: tags = [], isLoading: tagsLoading, isError: tagsError } = useGetTagsQuery();
    // Totals, like the tag and list counts; the unfiltered list is the map's own cache entry when nothing is filtered.
    const { data: allPlaces } = useGetPlacesQuery();
    const visitedCount = allPlaces?.filter(p => p.visited).length ?? 0;
    // No counts until places load, so a failed or pending load doesn't read as zero.
    const counted = (label: string, n: number) => (allPlaces ? `${label} ${n}` : label);
    const total = allPlaces?.length ?? 0;
    const VISITED_OPTIONS: { value: VisitedFilter; label: string; count: number }[] = [
        { value: 'all', label: 'All', count: total },
        { value: 'to-visit', label: 'To visit', count: total - visitedCount },
        { value: 'visited', label: 'Visited', count: visitedCount },
    ];
    const dispatch = useDispatch<AppDispatch>();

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
            <IonList lines="none" className="mb-4">
                {listsLoading && <IonItem><IonLabel color="medium">Loading…</IonLabel></IonItem>}
                {listsError && <IonItem><p role="alert" className="text-sm text-red-600">{LOAD_ERROR}</p></IonItem>}
                {!listsLoading && !listsError && lists.length === 0 && <IonItem><IonLabel color="medium">No lists yet</IonLabel></IonItem>}
                {lists.map(list => {
                    const selected = listFilter === list.id;
                    return (
                        <IonItem key={list.id} className={selected ? "font-semibold" : undefined}>
                            <button type="button" aria-pressed={selected} onClick={() => onListFilterChange(selected ? null : list.id)}
                                className={`flex-1 text-left text-sm cursor-pointer rounded px-1 py-1 ${selected ? "text-black bg-gray-100" : "text-gray-700 hover:text-black"}`}>
                                {list.title} <IonBadge color="light">{list.places_count}</IonBadge>
                            </button>
                            <button type="button" aria-label={`Edit ${list.title}`} onClick={() => setEditingList(list)} className="p-1 text-gray-500 hover:text-black cursor-pointer">
                                <IonIcon icon={pencilOutline} aria-hidden="true" />
                            </button>
                        </IonItem>
                    );
                })}
            </IonList>

            <div className="flex items-center justify-between mb-1">
                <h2 className="text-base font-semibold">Tags</h2>
                {tagFilter.length > 0 && (
                    <button type="button" onClick={() => onTagFilterChange([])} className="text-xs text-blue-600 cursor-pointer">Clear filter</button>
                )}
            </div>
            <div className="flex flex-wrap gap-1">
                {tagsLoading && <span className="text-sm text-gray-500">Loading…</span>}
                {tagsError && <span role="alert" className="text-sm text-red-600">{LOAD_ERROR}</span>}
                {!tagsLoading && !tagsError && tags.length === 0 && <span className="text-sm text-gray-500">No tags yet</span>}
                {tags.map(tag => {
                    const selected = tagFilter.includes(tag.id);
                    return (
                        <IonChip key={tag.id} className={`m-0 text-xs ${selected ? "ring-2 ring-offset-1 ring-gray-800" : ""}`}
                            style={{ backgroundColor: tag.color, color: readableOn(tag.color) }}>
                            <button type="button" aria-pressed={selected} onClick={() => toggle(tag.id)} className="cursor-pointer">
                                {tag.name} <span className="opacity-70">{tag.places_count}</span>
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
                    onDeleted={id => { if (listFilter === id) onListFilterChange(null); }}
                />
            )}
        </IonContent>
    );
};

export default SideBar;
