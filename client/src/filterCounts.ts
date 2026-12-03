import type { Place, VisitedFilter } from "./types/place";

export type MapFilters = { tagFilter: number[]; listFilter: number[]; visitedFilter: VisitedFilter };

// Within tags, and within lists, a place matches any selected one; the groups combine (same as the API).
const passesTags = (place: Place, tags: number[]) => !tags.length || place.tags.some(t => tags.includes(t.id));
const passesLists = (place: Place, lists: number[]) => !lists.length || place.list_ids.some(id => lists.includes(id));
const passesVisited = (place: Place, visited: VisitedFilter) => visited === 'all' || place.visited === (visited === 'visited');

// Sidebar counts that follow the other filters: each option counts the places that would show with it selected,
// given the filters in the other groups. With nothing filtered these are the plain totals.
export const filterCounts = (places: Place[], { tagFilter, listFilter, visitedFilter }: MapFilters) => {
    const tags = new Map<number, number>();
    const lists = new Map<number, number>();
    let all = 0;
    let visited = 0;
    for (const place of places) {
        const t = passesTags(place, tagFilter);
        const l = passesLists(place, listFilter);
        const v = passesVisited(place, visitedFilter);
        if (l && v) place.tags.forEach(tag => tags.set(tag.id, (tags.get(tag.id) ?? 0) + 1));
        if (t && v) place.list_ids.forEach(id => lists.set(id, (lists.get(id) ?? 0) + 1));
        if (t && l) {
            all += 1;
            if (place.visited) visited += 1;
        }
    }
    return {
        tag: (id: number) => tags.get(id) ?? 0,
        list: (id: number) => lists.get(id) ?? 0,
        all,
        visited,
        toVisit: all - visited,
    };
};
