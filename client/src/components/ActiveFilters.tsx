import { IonChip, IonIcon, IonLabel } from "@ionic/react";
import { closeCircle } from "ionicons/icons";
import type { List } from "../types/list";
import type { Tag } from "../types/tag";
import type { VisitedFilter } from "../types/place";

type Props = {
    lists: List[];
    tags: Tag[];
    visited: VisitedFilter;
    onRemoveList: (id: number) => void;
    onRemoveTag: (id: number) => void;
    onClearVisited: () => void;
    onClearAll: () => void;
};

const VISITED_LABEL: Record<VisitedFilter, string> = { all: 'All', 'to-visit': 'To visit', visited: 'Visited' };

// One chip per active filter above the map, each removable, plus "Clear all". Hidden when nothing is filtered.
const ActiveFilters = ({ lists, tags, visited, onRemoveList, onRemoveTag, onClearVisited, onClearAll }: Props) => {
    if (!lists.length && !tags.length && visited === 'all') return null;

    const chip = (key: string, label: string, onRemove: () => void, color?: string) => (
        <IonChip key={key} outline className="m-0 text-xs" style={color ? { borderColor: color } : undefined}>
            {color && <span className="w-2 h-2 rounded-full mr-1" style={{ backgroundColor: color }} aria-hidden="true" />}
            <IonLabel>{label}</IonLabel>
            <button type="button" aria-label={`Remove filter ${label}`} onClick={onRemove} className="ml-1 cursor-pointer text-gray-500 hover:text-black">
                <IonIcon icon={closeCircle} aria-hidden="true" />
            </button>
        </IonChip>
    );

    return (
        <div role="region" aria-label="Active filters" className="flex flex-wrap items-center gap-1 px-2 py-1 border-b border-gray-200 bg-white">
            {lists.map(list => chip(`list-${list.id}`, list.title, () => onRemoveList(list.id)))}
            {tags.map(tag => chip(`tag-${tag.id}`, tag.name, () => onRemoveTag(tag.id), tag.color))}
            {visited !== 'all' && chip('visited', VISITED_LABEL[visited], onClearVisited)}
            <button type="button" onClick={onClearAll} className="ml-1 text-xs text-blue-600 cursor-pointer">Clear all</button>
        </div>
    );
};

export default ActiveFilters;
