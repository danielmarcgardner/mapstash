import { useCallback, useEffect, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useGetListsQuery } from "../state/api/listApi";
import { useGetTagsQuery } from "../state/api/tagApi";
import type { VisitedFilter } from "../types/place";

const VISITED: VisitedFilter[] = ['to-visit', 'visited'];
// One comma-separated value per key (?tags=1,2), so any parser's get() sees the whole list.
const ids = (params: URLSearchParams, key: string) =>
    (params.get(key) ?? '').split(',').map(Number).filter(n => Number.isInteger(n) && n > 0);
// URLSearchParams writes commas as %2C; a decoded comma is the same either way, so keep them readable.
const toSearch = (params: URLSearchParams) => {
    const query = params.toString().replace(/%2C/gi, ',');
    return query ? `?${query}` : '';
};

// The map's filters live in the URL (?tags=1,2&lists=7&visited=to-visit), so a refresh or a shared link keeps them.
export const useMapFilters = () => {
    const [params] = useSearchParams();
    const navigate = useNavigate();
    const raw = params.toString();
    const tagFilter = ids(params, 'tags');
    const listFilter = ids(params, 'lists');
    const visitedParam = params.get('visited') as VisitedFilter | null;
    const visitedFilter: VisitedFilter = visitedParam && VISITED.includes(visitedParam) ? visitedParam : 'all';

    // The query as last written, so two changes before a re-render build on each other instead of the second
    // overwriting the first.
    const latest = useRef(raw);
    useEffect(() => { latest.current = raw; }, [raw]);
    // replace, so changing a filter doesn't add Back-button steps. Other query params are kept.
    const write = useCallback((next: URLSearchParams) => {
        latest.current = next.toString();
        navigate({ search: toSearch(next) }, { replace: true });
    }, [navigate]);
    const update = (key: string, values: (string | number)[]) => {
        const next = new URLSearchParams(latest.current);
        if (values.length) next.set(key, values.join(',')); else next.delete(key);
        write(next);
    };

    // Once tags and lists load, drop ids the user doesn't have (deleted, or someone else's) and bad values.
    // A URL with nothing to drop isn't rewritten.
    const { data: tags } = useGetTagsQuery();
    const { data: lists } = useGetListsQuery();
    useEffect(() => {
        if (!tags || !lists) return;
        const current = new URLSearchParams(raw);
        const next = new URLSearchParams(current);
        const keep = (key: string, known: { id: number }[]) => {
            if (!current.has(key)) return;
            const valid = ids(current, key).filter(id => known.some(k => k.id === id));
            if (valid.length) next.set(key, valid.join(',')); else next.delete(key);
        };
        keep('tags', tags);
        keep('lists', lists);
        const v = current.get('visited');
        if (v !== null && !VISITED.includes(v as VisitedFilter)) next.delete('visited');
        if (toSearch(next) !== toSearch(current)) write(next);
    }, [raw, tags, lists, write]);

    return {
        tagFilter,
        setTagFilter: (next: number[]) => update('tags', next),
        listFilter,
        setListFilter: (next: number[]) => update('lists', next),
        visitedFilter,
        setVisitedFilter: (filter: VisitedFilter) => update('visited', filter === 'all' ? [] : [filter]),
        // Removes all three filters in one URL change; other query params are kept.
        clearFilters: () => {
            const next = new URLSearchParams(latest.current);
            ['tags', 'lists', 'visited'].forEach(key => next.delete(key));
            write(next);
        },
    };
};
