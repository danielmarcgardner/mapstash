import { MantineProvider } from '@mantine/core';
import { fireEvent, render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import SideBar from './SideBar';
import { refreshData } from '../state/api/refreshData';
import { findSegmentButton, isSegmentSelected } from '../test/ionic';
import { makeStore } from '../state/store';
import { tagApi } from '../state/api/tagApi';
import { stubFetch } from '../test/fetchStub';

afterEach(() => vi.unstubAllGlobals());

const renderSideBar = (onVisitedFilterChange = vi.fn()) => {
    const store = makeStore();
    render(
        <MantineProvider>
            <Provider store={store}>
                <SideBar tagFilter={[]} onTagFilterChange={() => {}} listFilter={null} onListFilterChange={() => {}}
                    visitedFilter="all" onVisitedFilterChange={onVisitedFilterChange} />
            </Provider>
        </MantineProvider>,
    );
    return store;
};

describe('SideBar', () => {
    it('shows a newly created tag without a reload', async () => {
        const tags = [{ id: 1, name: 'Brunch', color: '#eee', places_count: 0 }];
        stubFetch({
            'GET /api/tags': () => tags,
            'GET /api/lists': () => [{ id: 1, title: 'SF Trip', places_count: 0, place_ids: [] }],
            'POST /api/tags': (body) => {
                const { tag } = body as { tag: { name: string; color: string } };
                const created = { id: tags.length + 1, ...tag, places_count: 0 };
                tags.push(created);
                return created;
            },
        });
        const store = renderSideBar();

        expect(await screen.findByRole('button', { name: 'Brunch 0' })).toBeInTheDocument(); // name plus places count
        expect(await screen.findByRole('button', { name: 'SF Trip 0' })).toBeInTheDocument();

        await act(() => store.dispatch(tagApi.endpoints.createTag.initiate({ name: 'Coffee', color: '#fff' })));
        expect(await screen.findByRole('button', { name: 'Coffee 0' })).toBeInTheDocument();
    });

    it('shows an error, not an empty state, when loading fails', async () => {
        stubFetch({}); // every request 404s
        renderSideBar();

        expect(await screen.findAllByRole('alert')).toHaveLength(2);
        expect(screen.getAllByText('Something went wrong. Please try again later.')).toHaveLength(2);
        expect(screen.queryByText('No lists yet')).not.toBeInTheDocument();
        expect(screen.queryByText('No tags yet')).not.toBeInTheDocument();
    });

    it('shows the visited filter as a segment with counts', async () => {
        stubFetch({
            'GET /api/tags': () => [],
            'GET /api/lists': () => [],
            'GET /api/places': () => [{ id: 1, visited: true }, { id: 2, visited: false }, { id: 3, visited: false }],
        });
        const onVisitedFilterChange = vi.fn();
        renderSideBar(onVisitedFilterChange);

        expect(isSegmentSelected(await findSegmentButton('All 3'))).toBe(true);
        expect(await findSegmentButton('To visit 2')).toBeInTheDocument();
        fireEvent.click(await findSegmentButton('Visited 1'));
        expect(onVisitedFilterChange).toHaveBeenCalledWith('visited');
    });

    it('refetches places, tags and lists on pull-to-refresh, then hides the spinner', async () => {
        const { count } = stubFetch({ 'GET /api/tags': () => [], 'GET /api/lists': () => [], 'GET /api/places': () => [] });
        const store = renderSideBar();
        await vi.waitFor(() => expect(count('GET', '/api/places')).toBe(1));

        const done = vi.fn();
        act(() => refreshData(store.dispatch, done));
        expect(done).toHaveBeenCalledOnce();
        await vi.waitFor(() => {
            expect(count('GET', '/api/places')).toBe(2);
            expect(count('GET', '/api/tags')).toBe(2);
            expect(count('GET', '/api/lists')).toBe(2);
        });
    });
});
