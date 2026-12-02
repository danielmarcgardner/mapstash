import { useCallback, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { useGetListsQuery } from "../state/api/listApi";
import { useGetTagsQuery } from "../state/api/tagApi";
import type { VisitedFilter } from "../types/place";

const VISITED: VisitedFilter[] = ['to-visit', 'visited'];
const ids = (params: URLSearchParams, key: string) =>
    params.getAll(key).map(Number).filter(n => Number.isInteger(n) && n > 0);

// The map's filters live in the URL (?tags=1&tags=2&lists=7&visited=to-visit), so a refresh or a shared link keeps them.
export const useMapFilters = () => {
    const [params, setParams] = useSearchParams();
    const tagFilter = ids(params, 'tags');
    // `lists` can hold several ids for multi-select later; one list is selectable for now.
    const listFilter = ids(params, 'lists')[0] ?? null;
    const visitedParam = params.get('visited') as VisitedFilter | null;
    const visitedFilter: VisitedFilter = visitedParam && VISITED.includes(visitedParam) ? visitedParam : 'all';

    // replace, so changing a filter doesn't add Back-button steps.
    const update = useCallback((key: string, values: (string | number)[]) => setParams(prev => {
        const next = new URLSearchParams(prev);
        next.delete(key);
        values.forEach(v => next.append(key, String(v)));
        return next;
    }, { replace: true }), [setParams]);

    // Once tags and lists load, drop ids the user doesn't have (deleted, or someone else's) and bad values.
    const { data: tags } = useGetTagsQuery();
    const { data: lists } = useGetListsQuery();
    const raw = params.toString();
    useEffect(() => {
        if (!tags || !lists) return;
        const known = (items: { id: number }[], value: string) => items.some(item => String(item.id) === value);
        // Filters entries in place, so a URL with nothing to drop keeps its order and isn't rewritten.
        const next = new URLSearchParams([...new URLSearchParams(raw)].filter(([key, value]) =>
            key === 'tags' ? known(tags, value)
                : key === 'lists' ? known(lists, value)
                : key === 'visited' ? VISITED.includes(value as VisitedFilter)
                : true));
        if (next.toString() !== raw) setParams(next, { replace: true });
    }, [raw, tags, lists, setParams]);

    return {
        tagFilter,
        setTagFilter: (next: number[]) => update('tags', next),
        listFilter,
        setListFilter: (id: number | null) => update('lists', id === null ? [] : [id]),
        visitedFilter,
        setVisitedFilter: (filter: VisitedFilter) => update('visited', filter === 'all' ? [] : [filter]),
    };
};
