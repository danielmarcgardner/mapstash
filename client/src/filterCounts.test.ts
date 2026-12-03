import { describe, expect, it } from 'vitest';
import { filterCounts } from './filterCounts';
import type { Place } from './types/place';

const coffee = { id: 1, name: 'Coffee', color: '#e03131' };
const hike = { id: 2, name: 'Hike', color: '#2f9e44' };
const place = (id: number, extra: Partial<Place>) =>
    ({ id, title: `Place ${id}`, tags: [], list_ids: [], visited: false, ...extra }) as Place;

// Place 1: coffee, lists 7 and 8, visited. Place 2: hike, list 7. Place 3: coffee + hike, no list.
const places = [
    place(1, { tags: [coffee], list_ids: [7, 8], visited: true }),
    place(2, { tags: [hike], list_ids: [7] }),
    place(3, { tags: [coffee, hike] }),
];
const none = { tagFilter: [], listFilter: [], visitedFilter: 'all' as const };

describe('filterCounts', () => {
    it('gives plain totals with no filter, counting a place in two lists in each', () => {
        const counts = filterCounts(places, none);
        expect([counts.tag(1), counts.tag(2)]).toEqual([2, 2]);
        expect([counts.list(7), counts.list(8), counts.list(99)]).toEqual([2, 1, 0]);
        expect([counts.all, counts.toVisit, counts.visited]).toEqual([3, 2, 1]);
    });

    it('counts each tag against the list and visited filters, not the other tags', () => {
        const counts = filterCounts(places, { ...none, tagFilter: [1], listFilter: [7] });
        // Tags ignore the tag filter (any-of), so Hike shows what adding it would bring: place 2 in list 7.
        expect([counts.tag(1), counts.tag(2)]).toEqual([1, 1]);
        // Lists ignore the list filter: places with Coffee are 1 (lists 7, 8) and 3 (no list).
        expect([counts.list(7), counts.list(8)]).toEqual([1, 1]);
        // Visited counts follow tags and lists: only place 1 has Coffee and is in list 7.
        expect([counts.all, counts.toVisit, counts.visited]).toEqual([1, 0, 1]);
    });

    it('applies the visited filter to tag and list counts', () => {
        const counts = filterCounts(places, { ...none, visitedFilter: 'to-visit' });
        expect([counts.tag(1), counts.tag(2)]).toEqual([1, 2]);
        expect([counts.list(7), counts.list(8)]).toEqual([1, 0]);
        // The segment's own counts ignore the visited filter, so every option keeps its number.
        expect([counts.all, counts.toVisit, counts.visited]).toEqual([3, 2, 1]);
    });
});
