import { act, fireEvent, screen, within } from '@testing-library/react';
import { StrictMode, type ReactNode } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Dashboard from './Dashboard';
import { jsonResponse, stubFetch, type Route } from '../test/fetchStub';
import { renderWithStore } from '../test/renderWithStore';
import { presentToast } from '../test/ionicStandIns';
import { findIonButton, findSegmentButton, getIonButton, getSegmentButton, isSegmentSelected } from '../test/ionic';
import { baseApi } from '../state/api/baseApi';
import { darken, TAG_PALETTE } from '../tagColors';
import dayjs from 'dayjs';

// jsdom can't run Google Maps, so the library is replaced with inspectable stand-ins.
const map = vi.hoisted(() => ({
    fitBounds: vi.fn(), setCenter: vi.fn(), setZoom: vi.fn(), panTo: vi.fn(),
    getZoom: () => 12,
    // Tests flip `inView` to put pins off screen.
    view: { inView: true },
    getBounds() { return { contains: () => this.view.inView }; },
    handlers: [] as { event: string; fn: () => void }[],
    addListener(event: string, fn: () => void) {
        const handler = { event, fn };
        this.handlers.push(handler);
        return { remove: () => { this.handlers = this.handlers.filter(h => h !== handler); } };
    },
    emit(event: string) { this.handlers.filter(h => h.event === event).forEach(h => h.fn()); },
}));
// Ionic's props don't reach its elements in jsdom (they do in browsers), so the sidebar menu is a stand-in that
// records swipeGesture and exposes close(), the two things Dashboard relies on. Overlays and inputs use the shared
// stand-ins in test/ionicStandIns.
const menuClose = vi.hoisted(() => vi.fn(async () => true));
vi.mock('@ionic/react', async () => {
    const actual = await vi.importActual<typeof import('@ionic/react')>('@ionic/react');
    const standIns = await vi.importActual<typeof import('../test/ionicStandIns')>('../test/ionicStandIns');
    const { forwardRef, useImperativeHandle } = await vi.importActual<typeof import('react')>('react');
    const IonMenu = forwardRef<unknown, { children?: ReactNode; swipeGesture?: boolean }>(({ children, swipeGesture }, ref) => {
        useImperativeHandle(ref, () => ({ close: menuClose }));
        return <nav data-testid="sidebar-menu" data-swipe-gesture={String(swipeGesture)}>{children}</nav>;
    });
    return { ...actual, ...standIns, IonMenu };
});
vi.mock('@vis.gl/react-google-maps', async () => {
    const { useCallback } = await vi.importActual<typeof import('react')>('react');
    return {
    APIProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
    Map: ({ children }: { children: ReactNode }) => <div data-testid="map">{children}</div>,
    // The button stands in for the AdvancedMarkerElement handed to the ref.
    AdvancedMarker: ({ ref, position, title, children, onClick }: {
        ref?: (el: HTMLButtonElement | null) => (() => void) | void; position: object; title: string; children: ReactNode; onClick?: () => void;
    }) => {
        // Stable like the real ref, so re-renders don't re-register the marker.
        const register = useCallback((el: HTMLButtonElement | null) => ref?.(el && Object.assign(el, { position })), [ref]); // eslint-disable-line react-hooks/exhaustive-deps
        return <button ref={register} data-testid="marker" title={title} onClick={onClick}>{children}</button>;
    },
    Pin: ({ background, borderColor, glyphColor, glyph }: { background?: string; borderColor?: string; glyphColor?: string; glyph?: string }) => (
        <span data-testid="pin" data-background={background ?? ''} data-border={borderColor ?? ''} data-glyph={glyphColor ?? ''}
            {...(glyph && { 'data-glyph-text': glyph })} />
    ),
    useMap: () => map,
    useMapsLibrary: () => placesLib,
    };
});

// Records every clusterer the map builds, with the options and markers it was given.
type FakeClusterer = {
    options: unknown; addMarker: ReturnType<typeof vi.fn>; removeMarker: ReturnType<typeof vi.fn>; setMap: ReturnType<typeof vi.fn>;
    emit: (event: string) => void; listening: (event: string) => boolean;
};
const clusterers = vi.hoisted(() => [] as FakeClusterer[]);
// Titles of pins the fake clusterer folds into a cluster as they're added, instead of showing them on their own.
const clusteredTitles = vi.hoisted(() => new Set<string>());
vi.mock('@googlemaps/markerclusterer', () => ({
    MarkerClusterer: class {
        // Pins start shown on their own; a test sets `map = null` to fold one into a cluster.
        addMarker = vi.fn((marker: { map?: unknown; title?: string }) => { marker.map = clusteredTitles.has(marker.title ?? '') ? null : map; });
        removeMarker = vi.fn();
        setMap = vi.fn();
        options: unknown;
        handlers: { event: string; fn: () => void }[] = [];
        constructor(options: unknown) { this.options = options; clusterers.push(this); }
        addListener(event: string, fn: () => void) {
            const handler = { event, fn };
            this.handlers.push(handler);
            return { remove: () => { this.handlers = this.handlers.filter(h => h !== handler); } };
        }
        emit(event: string) { this.handlers.filter(h => h.event === event).forEach(h => h.fn()); }
        listening(event: string) { return this.handlers.some(h => h.event === event); }
    },
}));

// A fake Places API (New): one prediction for "Sammy's", whose place resolves to canned fields.
const sammys = {
    id: 'gp-sammys', displayName: "Sammy's Sandwich Shop", formattedAddress: '1 Peachtree St NE, Atlanta, GA',
    location: { lat: () => 33.7537, lng: () => -84.3863 },
};
const placesLib = vi.hoisted(() => ({
    AutocompleteSessionToken: class {},
    AutocompleteSuggestion: { fetchAutocompleteSuggestions: vi.fn() },
}));

class FakeBounds {
    points: google.maps.LatLngLiteral[] = [];
    extend(point: google.maps.LatLngLiteral) { this.points.push(point); return this; }
}

const tag = { id: 1, name: 'Coffee', color: '#ff8800' };
const place = (id: number, extra: object = {}) => ({
    id, title: `Place ${id}`, address: 'x', lat: 30 + id, lng: -80 - id, tags: [], list_ids: [] as number[],
    description: null, image_url: null, location_name: null, link_url: null, visited: false, visited_on: null as string | null, notes: null,
    google_place_id: null, created_at: '', updated_at: '', ...extra,
});

const lists = [
    { id: 7, title: 'Date night', description: null, places_count: 1, place_ids: [1] },
    { id: 8, title: 'Brunch', description: null, places_count: 0, place_ids: [] },
];

const renderDashboard = (places: unknown, placesRoute: Route = () => places, extraRoutes: Parameters<typeof stubFetch>[0] = {}, ui: ReactNode = <Dashboard />, path = '/') => {
    const { calls, count } = stubFetch({
        'GET /api/places': placesRoute,
        'GET /api/tags': () => [],
        'GET /api/lists': () => lists,
        'GET /api/users/me': () => ({ id: 1, email: 'a@b.co', first_name: 'A', last_name: 'B' }),
        ...extraRoutes,
    });
    const store = renderWithStore(ui, undefined, path);
    return { store, calls, count };
};

// Simulates a tag or list edit, which refetches places.
const refetchPlaces = async (store: ReturnType<typeof renderWithStore>, count: (m: string, p: string) => number) => {
    store.dispatch(baseApi.util.invalidateTags(['Place']));
    await vi.waitFor(() => expect(count('GET', '/api/places')).toBe(2));
};

const geolocation = { getCurrentPosition: vi.fn() };

// Clicks a button in the confirm alert with this header.
const confirmIn = (header: string, button: string) =>
    fireEvent.click(within(screen.getByRole('alertdialog', { name: header })).getByRole('button', { name: button }));
// The open tag or list editor, for its Ionic buttons.
const editorEl = () => screen.getByRole('dialog', { name: /^(Edit tag|Edit list|New list)$/ });
// The open place form.
const formDialog = () => screen.getByRole('dialog', { name: /^(Add|Edit) place$/ });

beforeEach(() => {
    placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions.mockImplementation(async ({ input }: { input: string }) => ({
        suggestions: input.includes('Sammy') ? [{
            placePrediction: {
                placeId: sammys.id,
                text: { toString: () => "Sammy's Sandwich Shop, Atlanta, GA" },
                toPlace: () => ({ ...sammys, fetchFields: async () => ({}) }),
            },
        }] : [],
    }));
    vi.stubGlobal('google', { maps: { LatLngBounds: FakeBounds } });
    clusterers.length = 0;
    clusteredTitles.clear();
    map.view.inView = true;
    map.handlers = [];
    Object.defineProperty(navigator, 'geolocation', { value: geolocation, configurable: true });
});
afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
});

describe('Dashboard map', () => {
    it('shows a marker per place and frames all of them', async () => {
        renderDashboard([1, 2, 3, 4, 5].map(id => place(id)));
        expect(await screen.findAllByTestId('marker')).toHaveLength(5);
        await vi.waitFor(() => expect(map.fitBounds).toHaveBeenCalledOnce());
        const [bounds] = map.fitBounds.mock.calls[0] as [FakeBounds];
        expect(bounds.points).toHaveLength(5);
        expect(bounds.points[0]).toEqual({ lat: 31, lng: -81 });
    });

    it("colors a marker by its first tag with a darker border and white glyph, and leaves untagged ones default", async () => {
        renderDashboard([place(1, { tags: [tag, { ...tag, id: 2, color: '#000000' }] }), place(2)]);
        const pins = await screen.findAllByTestId('pin');
        expect(pins.map(p => ({ ...p.dataset }))).toEqual([
            { testid: 'pin', background: '#ff8800', border: darken('#ff8800'), glyph: '#ffffff' },
            { testid: 'pin', background: '', border: '', glyph: '' },
        ]);
    });

    it("adds every marker to one clusterer that keeps the default zoom-to-cluster click", async () => {
        renderDashboard([place(1), place(2)]);
        const markers = await screen.findAllByTestId('marker');
        expect(clusterers).toHaveLength(1);
        expect(clusterers[0].options).toEqual({}); // no onClusterClick, so clicks fit the cluster's bounds
        expect(clusterers[0].setMap.mock.calls).toEqual([[map]]);
        expect(clusterers[0].addMarker.mock.calls.map(([m]) => m)).toEqual(markers);
    });

    it("keeps the clusterer on the map under StrictMode's effect re-run", async () => {
        renderDashboard([place(1), place(2)], undefined, {}, <StrictMode><Dashboard /></StrictMode>);
        await screen.findAllByTestId('marker');
        const used = clusterers.filter(c => c.addMarker.mock.calls.length > 0);
        expect(used).toHaveLength(1);
        expect(used[0].setMap).toHaveBeenLastCalledWith(map);
    });

    it("removes a dropped place's marker from the clusterer without re-adding the others", async () => {
        let call = 0;
        const { store, count } = renderDashboard(null, () => (++call === 1 ? [place(1), place(2)] : [place(1)]));
        const [, second] = await screen.findAllByTestId('marker');
        await refetchPlaces(store, count);
        await vi.waitFor(() => expect(clusterers[0].removeMarker).toHaveBeenCalledWith(second));
        expect(clusterers[0].removeMarker).toHaveBeenCalledOnce();
        expect(clusterers[0].addMarker).toHaveBeenCalledTimes(2);
    });

    it("doesn't re-frame when a refetch changes only non-coordinate data, like a tag color", async () => {
        let call = 0;
        const { store, count } = renderDashboard(null, () =>
            [place(1, { tags: [{ ...tag, color: ++call === 1 ? '#ff8800' : '#0055ff' }] }), place(2)]);
        await vi.waitFor(() => expect(map.fitBounds).toHaveBeenCalledOnce());
        await refetchPlaces(store, count);
        await vi.waitFor(() => expect(screen.getAllByTestId('pin')[0].dataset.background).toBe('#0055ff'));
        expect(map.fitBounds).toHaveBeenCalledOnce();
    });

    it('re-frames when the coordinates change', async () => {
        let call = 0;
        const { store, count } = renderDashboard(null, () => (++call === 1 ? [place(1), place(2)] : [place(1), place(2), place(3)]));
        await vi.waitFor(() => expect(map.fitBounds).toHaveBeenCalledOnce());
        await refetchPlaces(store, count);
        await vi.waitFor(() => expect(map.fitBounds).toHaveBeenCalledTimes(2));
        expect((map.fitBounds.mock.calls[1][0] as FakeBounds).points).toHaveLength(3);
    });

    it('skips places without coordinates', async () => {
        renderDashboard([place(1), place(2), place(3, { lat: null, lng: null })]);
        expect(await screen.findAllByTestId('marker')).toHaveLength(2);
        await vi.waitFor(() => expect(map.fitBounds).toHaveBeenCalled());
        expect((map.fitBounds.mock.calls[0][0] as FakeBounds).points).toHaveLength(2);
    });

    it('centers and zooms on a single place instead of fitting bounds', async () => {
        renderDashboard([place(1)]);
        await vi.waitFor(() => expect(map.setCenter).toHaveBeenCalledWith({ lat: 31, lng: -81 }));
        expect(map.setZoom).toHaveBeenCalledWith(14);
        expect(map.fitBounds).not.toHaveBeenCalled();
    });

    it("shows the empty state and pans to the user's area when there are no places", async () => {
        geolocation.getCurrentPosition.mockImplementation((ok: PositionCallback) =>
            ok({ coords: { latitude: 40, longitude: -74 } } as GeolocationPosition));
        renderDashboard([]);
        expect(await screen.findByText('No places yet')).toBeInTheDocument();
        expect(screen.getByText('Add your first place to see it on the map.')).toBeInTheDocument();
        expect(screen.queryByTestId('marker')).not.toBeInTheDocument();
        await vi.waitFor(() => expect(map.panTo).toHaveBeenCalledWith({ lat: 40, lng: -74 }));
    });

    it('stays on the default center when geolocation is denied', async () => {
        geolocation.getCurrentPosition.mockImplementation((_ok: PositionCallback, fail: PositionErrorCallback) =>
            fail({ code: 1 } as GeolocationPositionError));
        renderDashboard([]);
        expect(await screen.findByText('No places yet')).toBeInTheDocument();
        expect(geolocation.getCurrentPosition).toHaveBeenCalled();
        expect(map.panTo).not.toHaveBeenCalled();
    });

    it('shows a loading overlay while places load', () => {
        renderDashboard([]);
        expect(screen.getByText('Loading your places…')).toBeInTheDocument();
    });

    it('shows an error, not the empty state, when places fail to load', async () => {
        renderDashboard(null, () => jsonResponse(500));
        expect(await screen.findByText('Something went wrong. Please try again later.', { selector: 'p' })).toBeInTheDocument();
        expect(screen.queryByText('No places yet')).not.toBeInTheDocument();
    });
});

describe('Place details', () => {
    const detailed = place(1, {
        address: '123 Peachtree St', description: 'Great sandwiches', notes: 'Get the Cuban',
        link_url: 'https://www.instagram.com/reel/abc', tags: [tag], list_ids: [7],
    });

    const openMarker = async (title: string) => {
        const markers = await screen.findAllByTestId('marker');
        fireEvent.click(markers.find(m => m.title === title)!);
        return screen.findByRole('dialog');
    };

    it("opens a marker's details and pans the map to it", async () => {
        renderDashboard([detailed, place(2)]);
        const drawer = within(await openMarker('Place 1'));
        expect(drawer.getByText('Place 1')).toBeInTheDocument();
        expect(drawer.getByText('123 Peachtree St')).toBeInTheDocument();
        expect(drawer.getByText('Great sandwiches')).toBeInTheDocument();
        expect(drawer.getByText('Get the Cuban')).toBeInTheDocument();
        expect(drawer.getByText('Coffee')).toBeInTheDocument();
        expect(await drawer.findByText('Date night')).toBeInTheDocument();
        expect(drawer.queryByText('Brunch')).not.toBeInTheDocument();
        expect(map.panTo).toHaveBeenCalledWith({ lat: 31, lng: -81 });
    });

    it('closes the details on Escape or the close button', async () => {
        renderDashboard([detailed]);
        fireEvent.keyDown(await openMarker('Place 1'), { key: 'Escape' });
        await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
        fireEvent.click(within(await openMarker('Place 1')).getByLabelText('Close'));
        await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    });

    it('opens the saved link in a new tab', async () => {
        renderDashboard([detailed]);
        const link = within(await openMarker('Place 1')).getByRole('link', { name: 'Open link' });
        expect(link).toHaveAttribute('href', 'https://www.instagram.com/reel/abc');
        expect(link).toHaveAttribute('target', '_blank');
        expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    });

    it('hides Open link when the place has no link', async () => {
        renderDashboard([place(1)]);
        expect(within(await openMarker('Place 1')).queryByRole('link', { name: 'Open link' })).not.toBeInTheDocument();
    });

    it('deletes after confirming, removing the marker and closing the details', async () => {
        let deleted = false;
        const { count } = renderDashboard(null, () => (deleted ? [place(2)] : [detailed, place(2)]), {
            'DELETE /api/places/1': () => { deleted = true; return new Response(null, { status: 204 }); },
        });
        fireEvent.click(getIonButton('Delete', await openMarker('Place 1')));
        expect(count('DELETE', '/api/places/1')).toBe(0);
        confirmIn('Delete this place?', 'Delete');
        await vi.waitFor(() => expect(screen.getAllByTestId('marker')).toHaveLength(1));
        expect(count('DELETE', '/api/places/1')).toBe(1);
        expect(count('GET', '/api/places')).toBe(2); // refetched, not reloaded
        await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    });

    it("doesn't delete when the confirm is cancelled", async () => {
        const { count } = renderDashboard([detailed]);
        fireEvent.click(getIonButton('Delete', await openMarker('Place 1')));
        confirmIn('Delete this place?', 'Cancel');
        expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
        expect(screen.getByRole('dialog', { name: 'Place 1' })).toBeInTheDocument();
        expect(count('DELETE', '/api/places/1')).toBe(0);
    });

    describe('visits', () => {
        const today = dayjs().format('YYYY-MM-DD');
        // The fake server keeps one place and applies visit calls to it, like the real API.
        const renderVisits = (start: object = {}, visitRoute?: Route) => {
            let current = place(1, start);
            return renderDashboard(null, () => [current], {
                'POST /api/places/1/visit': visitRoute ?? ((body) => {
                    const { visited_on } = body as { visited_on: string };
                    current = { ...current, visited: true, visited_on };
                    return current;
                }),
                'DELETE /api/places/1/visit': () => (current = { ...current, visited: false, visited_on: null }),
            });
        };

        it('marks a place visited today in one tap and shows the badge without a reload', async () => {
            const { calls, count } = renderVisits();
            const drawer = within(await openMarker('Place 1'));
            fireEvent.click(getIonButton('Mark visited'));

            const label = `Visited ${dayjs().toDate().toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
            expect(await drawer.findByText(label)).toBeInTheDocument();
            expect(calls.find(c => c.method === 'POST')?.body).toEqual({ visited_on: today });
            expect(count('GET', '/api/places')).toBe(1); // the returned place is written into the cache, no refetch
            expect(drawer.queryByText('Mark visited')).not.toBeInTheDocument();
        });

        it('ignores a second tap on Mark visited while the first saves', async () => {
            let release = () => {};
            let current = place(1);
            const { count } = renderDashboard(null, () => [current], {
                'POST /api/places/1/visit': async () => {
                    await new Promise<void>(resolve => { release = resolve; });
                    return (current = { ...current, visited: true, visited_on: today });
                },
            });
            await openMarker('Place 1');
            const button = getIonButton('Mark visited');
            fireEvent.click(button);
            await vi.waitFor(() => expect(count('POST', '/api/places/1/visit')).toBe(1));
            fireEvent.click(button);
            release();
            expect(await screen.findByText(/^Visited /)).toBeInTheDocument();
            expect(count('POST', '/api/places/1/visit')).toBe(1);
        });

        it("shows the date in the user's locale, with the year only when it isn't this year", async () => {
            renderVisits({ visited: true, visited_on: `${dayjs().year()}-01-01` });
            expect(within(await openMarker('Place 1')).getByText('Visited Jan 1')).toBeInTheDocument();
        });

        it('shows the year for a visit in an earlier year', async () => {
            renderVisits({ visited: true, visited_on: '2024-03-04' });
            expect(within(await openMarker('Place 1')).getByText('Visited Mar 4, 2024')).toBeInTheDocument();
        });

        // The badge opens an action sheet with the visit's options.
        const openVisitMenu = async (badge: string) => {
            fireEvent.click(within(await openMarker('Place 1')).getByRole('button', { name: badge }));
            return within(await screen.findByRole('menu'));
        };

        it('changes the date to a past day picked from the calendar', async () => {
            const { calls } = renderVisits({ visited: true, visited_on: '2024-03-04' });
            fireEvent.click((await openVisitMenu('Visited Mar 4, 2024')).getByRole('menuitem', { name: 'Change date' }));
            const picker = await screen.findByRole('dialog', { name: 'Change visit date' });
            fireEvent.change(within(picker).getByLabelText('Visit date'), { target: { value: '2024-03-01' } });

            expect(await screen.findByText('Visited Mar 1, 2024')).toBeInTheDocument();
            expect(calls.find(c => c.method === 'POST')?.body).toEqual({ visited_on: '2024-03-01' });
            await vi.waitFor(() => expect(screen.queryByRole('dialog', { name: 'Change visit date' })).not.toBeInTheDocument());
        });

        it("won't let a future day be picked", async () => {
            renderVisits({ visited: true, visited_on: '2024-03-04' });
            fireEvent.click((await openVisitMenu('Visited Mar 4, 2024')).getByRole('menuitem', { name: 'Change date' }));
            expect(await screen.findByLabelText('Visit date')).toHaveAttribute('max', today);
        });

        it('removes the badge with Mark not visited', async () => {
            const { count } = renderVisits({ visited: true, visited_on: '2024-03-04' });
            fireEvent.click((await openVisitMenu('Visited Mar 4, 2024')).getByRole('menuitem', { name: 'Mark not visited' }));

            expect(await screen.findByText('Mark visited')).toBeInTheDocument();
            expect(within(screen.getByRole('dialog', { name: 'Place 1' })).queryByText(/^Visited /)).not.toBeInTheDocument();
            expect(count('DELETE', '/api/places/1/visit')).toBe(1);
        });

        it('leaves the visit alone when the action sheet is cancelled', async () => {
            const { count } = renderVisits({ visited: true, visited_on: '2024-03-04' });
            fireEvent.click((await openVisitMenu('Visited Mar 4, 2024')).getByRole('menuitem', { name: 'Cancel' }));
            await vi.waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
            expect(screen.getByText('Visited Mar 4, 2024')).toBeInTheDocument();
            expect(count('POST', '/api/places/1/visit') + count('DELETE', '/api/places/1/visit')).toBe(0);
        });

        it('shows an error and no badge when marking visited fails', async () => {
            renderVisits({}, () => jsonResponse(500));
            const drawer = within(await openMarker('Place 1'));
            fireEvent.click(getIonButton('Mark visited'));

            expect(await drawer.findByRole('alert')).toHaveTextContent("Couldn't update the visit");
            expect(drawer.queryByText(/^Visited /)).not.toBeInTheDocument();
        });
    });

    it('shows an error and keeps the place when the delete fails', async () => {
        renderDashboard([detailed], undefined, { 'DELETE /api/places/1': () => jsonResponse(500) });
        const details = await openMarker('Place 1');
        fireEvent.click(getIonButton('Delete', details));
        confirmIn('Delete this place?', 'Delete');
        expect(await within(details).findByRole('alert')).toHaveTextContent("Couldn't delete this place");
        expect(screen.getByRole('dialog')).toBeInTheDocument();
        expect(screen.getAllByTestId('marker')).toHaveLength(1);
    });
});

describe('Place form', () => {
    const created = place(9, {
        title: "Sammy's Sandwich Shop", address: sammys.formattedAddress, location_name: sammys.displayName,
        lat: 33.7537, lng: -84.3863, google_place_id: sammys.id,
    });

    const searchFor = async (text: string, option: string) => {
        const input = screen.getByPlaceholderText('Search for a place');
        await vi.waitFor(() => expect(input).toHaveFocus()); // the modal focuses the search when it opens
        fireEvent.change(input, { target: { value: text } });
        fireEvent.click(await screen.findByRole('option', { name: option }));
    };
    const save = () => fireEvent.click(getIonButton('Save', formDialog()));

    it('adds a place from a location search and selects it on the map', async () => {
        let saved = false;
        const { calls } = renderDashboard(null, () => (saved ? [place(1), created] : [place(1)]), {
            'POST /api/places': () => { saved = true; return created; },
        });
        fireEvent.click(await findIonButton('Add place'));
        await searchFor("Sammy's Sandwich Shop Atlanta", "Sammy's Sandwich Shop, Atlanta, GA");
        await vi.waitFor(() => expect(screen.getByLabelText('Title')).toHaveValue("Sammy's Sandwich Shop"));
        expect(screen.getByText(sammys.formattedAddress)).toBeInTheDocument();
        save();

        await vi.waitFor(() => expect(screen.getAllByTestId('marker')).toHaveLength(2));
        expect(calls.find(c => c.method === 'POST')?.body).toEqual({
            place: expect.objectContaining({
                title: "Sammy's Sandwich Shop", address: sammys.formattedAddress, location_name: sammys.displayName,
                lat: 33.7537, lng: -84.3863, google_place_id: sammys.id,
            }),
        });
        expect(presentToast).toHaveBeenCalledWith(expect.objectContaining({ message: 'Place saved' }));
        expect(within(await screen.findByRole('dialog', { name: "Sammy's Sandwich Shop" })).getByText(sammys.formattedAddress)).toBeInTheDocument();
        await vi.waitFor(() => expect(map.panTo).toHaveBeenCalledWith({ lat: 33.7537, lng: -84.3863 }));
    });

    it("edits a place's notes and shows them in its details", async () => {
        let notes = 'Old notes';
        // The serializer shows a placeholder for a missing address; an edit mustn't save it back.
        const { calls } = renderDashboard(null, () => [place(1, { notes, description: 'Old description', address: 'No address provided' })], {
            'PATCH /api/places/1': (body) => { notes = (body as { place: { notes: string } }).place.notes; return place(1, { notes }); },
        });
        fireEvent.click((await screen.findAllByTestId('marker'))[0]);
        fireEvent.click(await findIonButton('Edit'));
        const notesField = await screen.findByLabelText('Notes');
        expect(notesField).toHaveValue('Old notes');
        expect(screen.getByLabelText('Title')).toHaveValue('Place 1');
        fireEvent.change(notesField, { target: { value: 'Get the Cuban' } });
        fireEvent.change(screen.getByLabelText('Description'), { target: { value: '' } });
        save();

        // Only the changed fields, with a cleared one sent as null.
        await vi.waitFor(() => expect(calls.find(c => c.method === 'PATCH')?.body).toEqual({ place: { notes: 'Get the Cuban', description: null } }));
        expect(await within(await screen.findByRole('dialog', { name: 'Place 1' })).findByText('Get the Cuban')).toBeInTheDocument();
    });

    it('hides the details while editing and brings them back after Cancel', async () => {
        renderDashboard([place(1)]);
        fireEvent.click(await screen.findByTestId('marker'));
        await screen.findByRole('dialog', { name: 'Place 1' });
        fireEvent.click(await findIonButton('Edit'));
        await screen.findByLabelText('Notes');
        expect(screen.queryByRole('dialog', { name: 'Place 1' })).not.toBeInTheDocument();

        fireEvent.click(getIonButton('Cancel', formDialog()));
        expect(await screen.findByRole('dialog', { name: 'Place 1' })).toBeInTheDocument();
    });

    it('shows the API error in the form and stays open', async () => {
        renderDashboard([], undefined, {
            'POST /api/places': () => jsonResponse(422, { errors: ["Title can't be blank"] }),
        });
        fireEvent.click(await findIonButton('Add place'));
        await searchFor("Sammy's", "Sammy's Sandwich Shop, Atlanta, GA");
        save();
        const form = within(screen.getByRole('dialog', { name: 'Add place' }));
        expect(await form.findByRole('alert')).toHaveTextContent("Title can't be blank");
    });

    it('requires a location and an http(s) link before saving', async () => {
        const { count } = renderDashboard([]);
        fireEvent.click(await findIonButton('Add place'));
        fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Somewhere' } });
        fireEvent.change(screen.getByLabelText('Link'), { target: { value: 'ftp://nope' } });
        save();
        expect(await screen.findByText('Pick a location from the search')).toBeInTheDocument();
        expect(screen.getByText('Enter an http(s) URL')).toBeInTheDocument();
        expect(count('POST', '/api/places')).toBe(0);
    });

    describe('revealing the selected place', () => {
        type FakeMarker = HTMLElement & { map: unknown };
        const pinFor = (title: string) => screen.getAllByTestId('marker').find(m => m.title === title) as FakeMarker;
        const redraw = () => clusterers[clusterers.length - 1].emit('clusteringend');

        // Saves Sammy's next to two places and returns its pin, selected and folded into a cluster, before the pan to it
        // has brought it on screen.
        const saveClusteredPlace = async () => {
            let saved = false;
            renderDashboard(null, () => (saved ? [place(1), place(2), created] : [place(1), place(2)]), {
                'POST /api/places': () => { saved = true; return created; },
            });
            fireEvent.click(await findIonButton('Add place'));
            await searchFor("Sammy's Sandwich Shop Atlanta", "Sammy's Sandwich Shop, Atlanta, GA");
            await vi.waitFor(() => expect(screen.getByLabelText('Title')).toHaveValue("Sammy's Sandwich Shop"));
            clusteredTitles.add("Sammy's Sandwich Shop");
            map.view.inView = false;
            save();
            await screen.findByRole('dialog', { name: "Sammy's Sandwich Shop" });
            // The reveal is waiting for the pan once it listens for the clusterer's redraws.
            await vi.waitFor(() => expect(clusterers[clusterers.length - 1].listening('clusteringend')).toBe(true));
            return pinFor("Sammy's Sandwich Shop");
        };

        it('zooms in only until a saved pin leaves its cluster, waiting while it is off screen', async () => {
            const pin = await saveClusteredPlace(); // folded into a cluster…
            map.view.inView = false; // …but the pan hasn't brought it on screen yet
            redraw();
            expect(map.setZoom).not.toHaveBeenCalled();

            map.view.inView = true;
            redraw();
            expect(map.setZoom.mock.calls).toEqual([[13]]); // one level in from 12

            pin.map = map; // shown on its own at 13
            redraw();
            pin.map = null; // the user zooms back out: left alone
            redraw();
            expect(map.setZoom).toHaveBeenCalledOnce();
        });

        it('gives up if the user drags the map before the pin shows', async () => {
            await saveClusteredPlace();
            map.view.inView = false; // the pan is still on its way
            map.emit('dragstart');
            map.view.inView = true; // the pin later comes into view, still clustered
            redraw();
            expect(map.setZoom).not.toHaveBeenCalled();
        });

        it("doesn't change the zoom when the selected pin is already visible", async () => {
            renderDashboard([place(1), place(2)]);
            await screen.findAllByTestId('marker');
            fireEvent.click(pinFor('Place 1'));
            await screen.findByRole('dialog', { name: 'Place 1' });
            redraw();
            expect(map.setZoom).not.toHaveBeenCalled();
        });
    });
});

describe('Place form location picks', () => {
    const prediction = (id: string, label: string, fetchFields: () => Promise<unknown>, fields: object) => ({
        placePrediction: { placeId: id, text: { toString: () => label }, toPlace: () => ({ id, ...fields, fetchFields }) },
    });
    const openAndSearch = async () => {
        renderDashboard([]);
        fireEvent.click(await findIonButton('Add place'));
        const input = screen.getByPlaceholderText('Search for a place');
        await vi.waitFor(() => expect(input).toHaveFocus());
        fireEvent.change(input, { target: { value: 'Sam' } });
        return input;
    };
    // Picking fills the search with the option's label and hides the options; typing again brings them back.
    const pick = async (input: HTMLElement, name: string) => {
        fireEvent.change(input, { target: { value: 'Sam' } });
        fireEvent.click(await screen.findByRole('option', { name }));
    };

    it("tells the user when a place's details fail to load, and won't save it", async () => {
        placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions.mockResolvedValue({
            suggestions: [prediction('a', 'Broken place', () => Promise.reject(new Error('quota')), { displayName: 'Broken' })],
        });
        const input = await openAndSearch();
        await pick(input, 'Broken place');
        expect(await screen.findByText("Couldn't load that place. Try searching again.")).toBeInTheDocument();
        expect(screen.getByLabelText('Title')).toHaveValue('');
    });

    it('keeps the latest pick when an earlier one resolves last', async () => {
        let resolveSlow = () => {};
        placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions.mockResolvedValue({
            suggestions: [
                prediction('slow', 'Slow place', () => new Promise<void>(r => { resolveSlow = r; }),
                    { displayName: 'Slow', formattedAddress: 'Slow St', location: { lat: () => 1, lng: () => 1 } }),
                prediction('fast', 'Fast place', async () => ({}),
                    { displayName: 'Fast', formattedAddress: 'Fast St', location: { lat: () => 2, lng: () => 2 } }),
            ],
        });
        const input = await openAndSearch();
        await pick(input, 'Slow place');
        await pick(input, 'Fast place');
        await vi.waitFor(() => expect(screen.getByText('Fast St')).toBeInTheDocument());
        resolveSlow();
        await new Promise(r => setTimeout(r, 0));
        expect(screen.getByText('Fast St')).toBeInTheDocument();
        expect(screen.queryByText('Slow St')).not.toBeInTheDocument();
        expect(screen.getByLabelText('Title')).toHaveValue('Fast');
    });
});

describe('Place form tags', () => {
    const tags = [
        { id: 1, name: 'Coffee', color: '#ff8800', places_count: 0 },
        { id: 2, name: 'Bar', color: '#000000', places_count: 0 },
    ];
    const addTag = (name: string) => {
        const input = screen.getByPlaceholderText('Add tags');
        fireEvent.change(input, { target: { value: name } });
        fireEvent.keyDown(input, { key: 'Enter' });
    };
    const openAddForm = async () => {
        fireEvent.click(await findIonButton('Add place'));
        await searchFor("Sammy's", "Sammy's Sandwich Shop, Atlanta, GA");
        await vi.waitFor(() => expect(screen.getByLabelText('Title')).toHaveValue("Sammy's Sandwich Shop"));
    };
    // The location search helper from 'Place form', repeated here because it's scoped to that describe.
    const searchFor = async (text: string, option: string) => {
        const input = screen.getByPlaceholderText('Search for a place');
        await vi.waitFor(() => expect(input).toHaveFocus());
        fireEvent.change(input, { target: { value: text } });
        fireEvent.click(await screen.findByRole('option', { name: option }));
    };
    const save = () => fireEvent.click(getIonButton('Save', formDialog()));

    it('creates a new tag and applies it with an existing one in one save', async () => {
        const { calls } = renderDashboard([], undefined, {
            'GET /api/tags': () => tags,
            'POST /api/tags': () => ({ id: 3, name: 'Brunch', color: '#c1d5f5', places_count: 0 }),
            'POST /api/places': () => place(9),
        });
        await openAddForm();
        addTag('Coffee');
        addTag('Brunch');
        save();

        await vi.waitFor(() => expect(calls.some(c => c.method === 'POST' && c.path === '/api/places')).toBe(true));
        const tagPost = calls.findIndex(c => c.method === 'POST' && c.path === '/api/tags');
        const placePost = calls.findIndex(c => c.method === 'POST' && c.path === '/api/places');
        expect(calls[tagPost].body).toEqual({ tag: { name: 'Brunch', color: TAG_PALETTE[0] } });
        expect(tagPost).toBeLessThan(placePost);
        expect(calls[placePost].body).toEqual({ place: expect.objectContaining({ tag_ids: [1, 3] }) });
    });

    it('gives new tags the least-used palette colors, one after another in a single save', async () => {
        let nextId = 3;
        const { calls, count } = renderDashboard([], undefined, {
            'GET /api/tags': () => [
                { ...tags[0], color: TAG_PALETTE[0] },
                { ...tags[1], color: TAG_PALETTE[1].toUpperCase() },
            ],
            'POST /api/tags': (body) => ({ id: nextId++, ...(body as { tag: object }).tag, places_count: 0 }),
            'POST /api/places': () => place(9),
        });
        await openAddForm();
        addTag('Brunch');
        addTag('Tacos');
        save();

        await vi.waitFor(() => expect(count('POST', '/api/places')).toBe(1));
        expect(calls.filter(c => c.method === 'POST' && c.path === '/api/tags').map(c => c.body)).toEqual([
            { tag: { name: 'Brunch', color: TAG_PALETTE[2] } },
            { tag: { name: 'Tacos', color: TAG_PALETTE[3] } },
        ]);
    });

    it('reuses an existing tag typed in a different case', async () => {
        const { calls, count } = renderDashboard([], undefined, {
            'GET /api/tags': () => tags,
            'POST /api/places': () => place(9),
        });
        await openAddForm();
        addTag('coffee');
        save();

        await vi.waitFor(() => expect(count('POST', '/api/places')).toBe(1));
        expect(count('POST', '/api/tags')).toBe(0);
        expect(calls.find(c => c.method === 'POST')?.body).toEqual({ place: expect.objectContaining({ tag_ids: [1] }) });
    });

    it("removes a tag from a place and updates its chips", async () => {
        let placeTags = [tags[1], tags[0]].map(({ id, name, color }) => ({ id, name, color }));
        const { calls } = renderDashboard(null, () => [place(1, { tags: placeTags })], {
            'GET /api/tags': () => tags,
            'PATCH /api/places/1': () => { placeTags = placeTags.filter(t => t.id === 2); return place(1, { tags: placeTags }); },
        });
        fireEvent.click((await screen.findAllByTestId('marker'))[0]);
        fireEvent.click(await findIonButton('Edit'));
        const input = await screen.findByPlaceholderText('Add tags');
        fireEvent.keyDown(input, { key: 'Backspace' }); // removes the last tag, Coffee
        save();

        await vi.waitFor(() => expect(calls.find(c => c.method === 'PATCH')?.body).toEqual({ place: { tag_ids: [2] } }));
        const drawer = within(await screen.findByRole('dialog', { name: 'Place 1' }));
        await vi.waitFor(() => expect(drawer.queryByText('Coffee')).not.toBeInTheDocument());
        expect(drawer.getByText('Bar')).toBeInTheDocument();
    });

    it("knows the place's own tags even when the tags list fails to load", async () => {
        const { calls, count } = renderDashboard(null, () => [place(1, { tags: [{ id: 1, name: 'Coffee', color: '#ff8800' }] })], {
            'GET /api/tags': () => jsonResponse(500),
            'POST /api/tags': () => ({ id: 3, name: 'Brunch', color: '#c1d5f5', places_count: 0 }),
            'PATCH /api/places/1': () => place(1),
        });
        fireEvent.click((await screen.findAllByTestId('marker'))[0]);
        fireEvent.click(await findIonButton('Edit'));
        await screen.findByPlaceholderText('Add tags');
        addTag('Brunch');
        save();

        await vi.waitFor(() => expect(calls.find(c => c.method === 'PATCH')?.body).toEqual({ place: { tag_ids: [1, 3] } }));
        expect(count('POST', '/api/tags')).toBe(1);
        expect(calls.find(c => c.method === 'POST')?.body).toEqual({ tag: { name: 'Brunch', color: TAG_PALETTE[0] } });
    });

    it('reuses a tag it already created when retrying a failed save', async () => {
        let attempts = 0;
        const { calls, count } = renderDashboard([], undefined, {
            'GET /api/tags': () => tags,
            'POST /api/tags': () => ({ id: 3, name: 'Brunch', color: '#c1d5f5', places_count: 0 }),
            'POST /api/places': () => (++attempts === 1 ? jsonResponse(500) : place(9)),
        });
        await openAddForm();
        addTag('Brunch');
        save();
        expect(await within(screen.getByRole('dialog', { name: 'Add place' })).findByRole('alert')).toHaveTextContent("Couldn't save the place.");
        save();

        await vi.waitFor(() => expect(count('POST', '/api/places')).toBe(2));
        expect(count('POST', '/api/tags')).toBe(1);
        expect(calls.filter(c => c.path === '/api/places' && c.method === 'POST')[1].body).toEqual({ place: expect.objectContaining({ tag_ids: [3] }) });
    });

    it("shows a failed tag create and doesn't save the place", async () => {
        const { count } = renderDashboard([], undefined, {
            'GET /api/tags': () => tags,
            'POST /api/tags': () => jsonResponse(422, { errors: ['Name is too long'] }),
        });
        await openAddForm();
        addTag('Brunch');
        save();

        expect(await within(screen.getByRole('dialog', { name: 'Add place' })).findByRole('alert')).toHaveTextContent('Name is too long');
        expect(count('POST', '/api/places')).toBe(0);
    });

    it('never adds a tag when a list is tapped while tag suggestions show', async () => {
        const { calls, count } = renderDashboard([], undefined, {
            'GET /api/tags': () => tags,
            'POST /api/places': () => place(9, { list_ids: [8] }),
        });
        await openAddForm();
        fireEvent.change(screen.getByPlaceholderText('Add tags'), { target: { value: 'Cof' } });
        const form = within(formDialog());
        expect(await form.findByRole('button', { name: 'Coffee' })).toBeInTheDocument(); // suggestions are showing
        fireEvent.click(within(form.getByRole('group', { name: 'Lists' })).getByRole('button', { name: 'Brunch' }));
        save();

        await vi.waitFor(() => expect(count('POST', '/api/places')).toBe(1));
        expect(calls.find(c => c.method === 'POST' && c.path === '/api/places')?.body).toEqual({ place: expect.objectContaining({ tag_ids: [], list_ids: [8] }) });
        expect(form.queryByRole('button', { name: 'Remove tag Coffee' })).not.toBeInTheDocument();
    });

    it('adds an existing tag by tapping its suggestion', async () => {
        const { calls, count } = renderDashboard([], undefined, {
            'GET /api/tags': () => tags,
            'POST /api/places': () => place(9),
        });
        await openAddForm();
        fireEvent.change(screen.getByPlaceholderText('Add tags'), { target: { value: 'cof' } });
        fireEvent.click(await within(formDialog()).findByRole('button', { name: 'Coffee' }));
        expect(screen.getByRole('button', { name: 'Remove tag Coffee' })).toBeInTheDocument();
        expect(screen.getByPlaceholderText('Add tags')).toHaveValue('');
        save();

        await vi.waitFor(() => expect(count('POST', '/api/places')).toBe(1));
        expect(count('POST', '/api/tags')).toBe(0);
        expect(calls.find(c => c.method === 'POST' && c.path === '/api/places')?.body).toEqual({ place: expect.objectContaining({ tag_ids: [1] }) });
    });

    it('offers to create a typed tag that does not exist, and creates it on save', async () => {
        const { calls } = renderDashboard([], undefined, {
            'GET /api/tags': () => tags,
            'POST /api/tags': () => ({ id: 3, name: 'Tacos', color: TAG_PALETTE[0], places_count: 0 }),
            'POST /api/places': () => place(9),
        });
        await openAddForm();
        fireEvent.change(screen.getByPlaceholderText('Add tags'), { target: { value: 'Coffee' } });
        expect(screen.queryByRole('button', { name: /^Create tag/ })).not.toBeInTheDocument(); // it exists already
        fireEvent.change(screen.getByPlaceholderText('Add tags'), { target: { value: 'Tacos' } });
        fireEvent.click(await screen.findByRole('button', { name: 'Create tag "Tacos"' }));
        expect(screen.getByRole('button', { name: 'Remove tag Tacos' })).toBeInTheDocument();
        save();

        await vi.waitFor(() => expect(calls.some(c => c.method === 'POST' && c.path === '/api/places')).toBe(true));
        expect(calls.find(c => c.path === '/api/tags' && c.method === 'POST')?.body).toEqual({ tag: { name: 'Tacos', color: TAG_PALETTE[0] } });
        expect(calls.find(c => c.method === 'POST' && c.path === '/api/places')?.body).toEqual({ place: expect.objectContaining({ tag_ids: [3] }) });
    });

    it('saves a new place into two lists', async () => {
        const { calls } = renderDashboard([], undefined, { 'POST /api/places': () => place(9, { list_ids: [7, 8] }) });
        await openAddForm();
        const listsGroup = within(screen.getByRole('group', { name: 'Lists' }));
        for (const name of ['Date night', 'Brunch']) fireEvent.click(await listsGroup.findByRole('button', { name }));
        expect(listsGroup.getByRole('button', { name: 'Brunch' })).toHaveAttribute('aria-pressed', 'true');
        save();

        await vi.waitFor(() => expect(calls.find(c => c.method === 'POST')?.body).toEqual({ place: expect.objectContaining({ list_ids: [7, 8] }) }));
    });

    it("removes a place from a list and sends only the lists", async () => {
        const { calls } = renderDashboard(null, () => [place(1, { list_ids: [7, 8] })], {
            'PATCH /api/places/1': () => place(1, { list_ids: [7] }),
        });
        fireEvent.click((await screen.findAllByTestId('marker'))[0]);
        fireEvent.click(await findIonButton('Edit'));
        fireEvent.click(await within(await screen.findByRole('group', { name: 'Lists' })).findByRole('button', { name: 'Brunch', pressed: true }));
        save();

        await vi.waitFor(() => expect(calls.find(c => c.method === 'PATCH')?.body).toEqual({ place: { list_ids: [7] } }));
    });
});

describe('Tag filter and management', () => {
    const coffee = { id: 1, name: 'Coffee', color: '#ff8800' };
    const bar = { id: 2, name: 'Bar', color: '#000000' };
    const allPlaces = [place(1, { tags: [coffee] }), place(2, { tags: [bar] }), place(3)];
    // Answers like the API: any of the requested tag_ids, or everything without a filter.
    const placesFor = (_body: unknown, url: URL) => {
        const ids = url.searchParams.getAll('tag_ids[]').map(Number);
        return ids.length ? allPlaces.filter(p => (p.tags as { id: number }[]).some(t => ids.includes(t.id))) : allPlaces;
    };
    const tagRow = (tag: { id: number; name: string; color: string }, count: number) => ({ ...tag, places_count: count });
    const placeQueries = (calls: { method: string; path: string; query: string }[]) =>
        calls.filter(c => c.method === 'GET' && c.path === '/api/places').map(c => c.query);
    const tagButton = (name: string) => screen.findByRole('button', { name: new RegExp(`^${name}\\b`) });

    it('filters the map by the selected tags and clears the filter', async () => {
        const { calls } = renderDashboard(null, placesFor, {
            'GET /api/tags': () => [tagRow(coffee, 1), tagRow(bar, 1)],
        });
        expect(await screen.findAllByTestId('marker')).toHaveLength(3);
        expect(await tagButton('Coffee')).toHaveTextContent('1');

        fireEvent.click(await tagButton('Coffee'));
        await vi.waitFor(() => expect(screen.getAllByTestId('marker')).toHaveLength(1));
        expect(screen.getByTestId('marker')).toHaveAttribute('title', 'Place 1');
        expect(await tagButton('Coffee')).toHaveAttribute('aria-pressed', 'true');

        fireEvent.click(await tagButton('Bar'));
        await vi.waitFor(() => expect(screen.getAllByTestId('marker')).toHaveLength(2));
        expect(placeQueries(calls)).toEqual(['', '?tag_ids[]=1', '?tag_ids[]=1&tag_ids[]=2']);

        fireEvent.click(screen.getByRole('button', { name: 'Clear tags' }));
        await vi.waitFor(() => expect(screen.getAllByTestId('marker')).toHaveLength(3));
        expect(screen.queryByRole('button', { name: 'Clear tags' })).not.toBeInTheDocument();
    });

    it("doesn't flash an empty state while a new filter loads", async () => {
        const lonely = { id: 5, name: 'Lonely', color: '#123456' };
        let release: (() => void) | null = null;
        renderDashboard(null, (body, url) => {
            const ids = url.searchParams.getAll('tag_ids[]').map(Number);
            if (ids.includes(1)) return new Promise(resolve => { release = () => resolve(placesFor(body, url)); });
            return placesFor(body, url);
        }, { 'GET /api/tags': () => [tagRow(lonely, 0), tagRow(coffee, 1)] });
        fireEvent.click(await tagButton('Lonely'));
        expect(await screen.findByText('No places match these filters')).toBeInTheDocument();

        // The Lonely + Coffee request is held open; the old empty result must not be presented as this filter's answer.
        fireEvent.click(await tagButton('Coffee'));
        await vi.waitFor(() => expect(screen.queryByText('No places match these filters')).not.toBeInTheDocument());
        await vi.waitFor(() => expect(release).not.toBeNull()); // the request reached the stub and is held
        release!();
        await vi.waitFor(() => expect(screen.getAllByTestId('marker')).toHaveLength(1));
    });

    it('says when no places have the selected tags', async () => {
        const lonely = { id: 5, name: 'Lonely', color: '#123456' };
        renderDashboard(null, placesFor, { 'GET /api/tags': () => [tagRow(lonely, 0)] });
        fireEvent.click(await tagButton('Lonely'));
        expect(await screen.findByText('No places match these filters')).toBeInTheDocument();
        expect(screen.queryByText('No places yet')).not.toBeInTheDocument();
    });

    it('renames and recolors a tag, updating chips and pins without a reload', async () => {
        let current = coffee;
        const { calls } = renderDashboard(null, () => [place(1, { tags: [current] })], {
            'GET /api/tags': () => [tagRow(current, 1)],
            'PATCH /api/tags/1': (body) => {
                current = { ...current, ...(body as { tag: object }).tag };
                return tagRow(current, 1);
            },
        });
        fireEvent.click((await screen.findAllByTestId('marker'))[0]);
        await screen.findByRole('dialog', { name: 'Place 1' });

        fireEvent.click(await screen.findByRole('button', { name: 'Edit Coffee' }));
        const editor = within(await screen.findByRole('dialog', { name: 'Edit tag' }));
        fireEvent.change(editor.getByLabelText('Name'), { target: { value: 'Espresso' } });
        fireEvent.change(editor.getByLabelText('Color'), { target: { value: '#0055ff' } });
        fireEvent.click(getIonButton('Save', editorEl()));

        await vi.waitFor(() => expect(calls.find(c => c.method === 'PATCH')?.body).toEqual({ tag: { name: 'Espresso', color: '#0055ff' } }));
        expect(await tagButton('Espresso')).toBeInTheDocument();
        await vi.waitFor(() => expect(screen.getByTestId('pin').dataset.background).toBe('#0055ff'));
        expect(within(screen.getByRole('dialog', { name: 'Place 1' })).getByText('Espresso')).toBeInTheDocument();
        await vi.waitFor(() => expect(screen.queryByRole('dialog', { name: 'Edit tag' })).not.toBeInTheDocument());
    });

    it('shows the API error when a rename fails', async () => {
        renderDashboard([], undefined, {
            'GET /api/tags': () => [tagRow(coffee, 0)],
            'PATCH /api/tags/1': () => jsonResponse(422, { errors: ['Name has already been taken'] }),
        });
        fireEvent.click(await screen.findByRole('button', { name: 'Edit Coffee' }));
        const editor = within(await screen.findByRole('dialog', { name: 'Edit tag' }));
        fireEvent.change(editor.getByLabelText('Name'), { target: { value: 'Bar' } });
        fireEvent.click(getIonButton('Save', editorEl()));
        expect(await editor.findByRole('alert')).toHaveTextContent('Name has already been taken');
    });

    it('deletes a tag after confirming and drops it from the filter', async () => {
        let deleted = false;
        const { calls, count } = renderDashboard(null, placesFor, {
            'GET /api/tags': () => (deleted ? [tagRow(bar, 1)] : [tagRow(coffee, 1), tagRow(bar, 1)]),
            'DELETE /api/tags/1': () => { deleted = true; return new Response(null, { status: 204 }); },
        });
        fireEvent.click(await tagButton('Coffee'));
        await vi.waitFor(() => expect(screen.getAllByTestId('marker')).toHaveLength(1));

        fireEvent.click(screen.getByRole('button', { name: 'Edit Coffee' }));
        await screen.findByRole('dialog', { name: 'Edit tag' });
        fireEvent.click(getIonButton('Delete', editorEl()));
        confirmIn('Delete this tag?', 'Cancel');
        expect(count('DELETE', '/api/tags/1')).toBe(0);
        fireEvent.click(getIonButton('Delete', editorEl()));
        confirmIn('Delete this tag?', 'Delete');

        await vi.waitFor(() => expect(screen.queryByRole('button', { name: /^Coffee\b/ })).not.toBeInTheDocument());
        expect(count('DELETE', '/api/tags/1')).toBe(1);
        // The filter dropped the deleted tag, so every place shows again from a fresh unfiltered list.
        // (The sidebar's counts keep that list subscribed, so it can refetch before the stale tag list does.)
        await vi.waitFor(() => expect(screen.getAllByTestId('marker')).toHaveLength(3));
        const afterDelete = calls.slice(calls.findIndex(c => c.method === 'DELETE'));
        expect(placeQueries(afterDelete)).toContain('');
    });
});

describe('Visited pins and filter', () => {
    const coffee = { id: 1, name: 'Coffee', color: '#ff8800' };
    const visited = { visited: true, visited_on: '2024-03-04' };
    const startPlaces = () => [place(1, { ...visited, tags: [coffee] }), place(2, { tags: [coffee] }), place(3)];
    // Answers like the API: visited and tag_ids filters, with visit calls applied to the shared rows.
    const renderVisited = () => {
        let rows = startPlaces();
        const placesFor = (_body: unknown, url: URL) => {
            const v = url.searchParams.get('visited');
            const tagIds = url.searchParams.getAll('tag_ids[]').map(Number);
            return rows.filter(p => (v === null || p.visited === (v === 'true'))
                && (!tagIds.length || (p.tags as { id: number }[]).some(t => tagIds.includes(t.id))));
        };
        return renderDashboard(null, placesFor, {
            'GET /api/tags': () => [{ ...coffee, places_count: 2 }],
            'POST /api/places/2/visit': (body) => {
                const { visited_on } = body as { visited_on: string };
                rows = rows.map(p => (p.id === 2 ? { ...p, visited: true, visited_on } : p));
                return rows.find(p => p.id === 2);
            },
        });
    };
    const placeQueries = (calls: { method: string; path: string; query: string }[]) =>
        calls.filter(c => c.method === 'GET' && c.path === '/api/places').map(c => c.query);
    const markerTitles = () => screen.getAllByTestId('marker').map(m => m.title);
    const pinOf = (title: string) => screen.getAllByTestId('marker').find(m => m.title === title)!.querySelector('[data-testid="pin"]') as HTMLElement;

    it("keeps a pin's color when visited and swaps the dot for a readable ✓", async () => {
        const pale = { id: 5, name: 'Default', color: '#c1d5f5' };
        const red = { id: 6, name: 'Red', color: '#e03131' };
        renderDashboard([
            place(1, { ...visited, tags: [pale] }), place(2, { ...visited, tags: [red] }), place(3, visited), place(4, { tags: [pale] }),
        ]);
        await screen.findAllByTestId('marker');
        // Pale tag: same fill and border as unvisited, dark ✓.
        expect({ ...pinOf('Place 1').dataset }).toEqual({
            testid: 'pin', background: '#c1d5f5', border: darken('#c1d5f5'), glyph: '#1a1b1e', glyphText: '✓',
        });
        // Saturated tag: same fill and border, white ✓.
        expect({ ...pinOf('Place 2').dataset }).toEqual({
            testid: 'pin', background: '#e03131', border: darken('#e03131'), glyph: '#ffffff', glyphText: '✓',
        });
        // Untagged: Google's default pin, white ✓.
        expect({ ...pinOf('Place 3').dataset }).toEqual({ testid: 'pin', background: '', border: '', glyph: '#ffffff', glyphText: '✓' });
        // Unvisited: unchanged, no ✓.
        expect({ ...pinOf('Place 4').dataset }).toEqual({ testid: 'pin', background: '#c1d5f5', border: darken('#c1d5f5'), glyph: '#ffffff' });
    });

    it('shows All / To visit / Visited with counts', async () => {
        renderVisited();
        expect(isSegmentSelected(await findSegmentButton('All 3'))).toBe(true);
        expect(getSegmentButton('To visit 2')).toBeInTheDocument();
        expect(getSegmentButton('Visited 1')).toBeInTheDocument();
    });

    it('filters the map to visited or unvisited places, and back to all', async () => {
        const { calls } = renderVisited();
        expect(await screen.findAllByTestId('marker')).toHaveLength(3);

        fireEvent.click(await findSegmentButton('Visited 1'));
        await vi.waitFor(() => expect(markerTitles()).toEqual(['Place 1']));
        fireEvent.click(getSegmentButton('To visit 2'));
        await vi.waitFor(() => expect(markerTitles()).toEqual(['Place 2', 'Place 3']));
        fireEvent.click(getSegmentButton('All 3'));
        await vi.waitFor(() => expect(screen.getAllByTestId('marker')).toHaveLength(3));

        expect(placeQueries(calls)).toEqual(['', '?visited=true', '?visited=false']); // "All" is still cached
    });

    it('combines the visited filter with the tag filter', async () => {
        const { calls } = renderVisited();
        fireEvent.click(await screen.findByRole('button', { name: 'Coffee 2' }));
        // The counts follow the tag filter: of the Coffee places, one is still to visit.
        fireEvent.click(await findSegmentButton('To visit 1'));
        await vi.waitFor(() => expect(placeQueries(calls).slice(-1)).toEqual(['?tag_ids[]=1&visited=false']));
        await vi.waitFor(() => expect(markerTitles()).toEqual(['Place 2']));
    });

    it('updates the pin and the counts without a reload when a place is marked visited', async () => {
        const { count } = renderVisited();
        fireEvent.click((await screen.findAllByTestId('marker')).find(m => m.title === 'Place 2')!);
        fireEvent.click(await findIonButton('Mark visited'));

        await vi.waitFor(() => expect(pinOf('Place 2').dataset.glyphText).toBe('✓'));
        expect(getSegmentButton('To visit 1')).toBeInTheDocument();
        expect(getSegmentButton('Visited 2')).toBeInTheDocument();
        expect(count('GET', '/api/places')).toBe(1);
    });

    it('leaves the counts off until places load, so a failed load does not read as zero', async () => {
        renderDashboard(null, () => jsonResponse(500));
        expect(await findSegmentButton('All')).toBeInTheDocument();
        expect(getSegmentButton('To visit')).toBeInTheDocument();
        expect(getSegmentButton('Visited')).toBeInTheDocument();
    });

    it('drops a place from "To visit" once it is marked visited, keeping its details open', async () => {
        const { calls } = renderVisited();
        fireEvent.click(await findSegmentButton('To visit 2'));
        await vi.waitFor(() => expect(markerTitles()).toEqual(['Place 2', 'Place 3']));
        fireEvent.click(screen.getAllByTestId('marker').find(m => m.title === 'Place 2')!);
        fireEvent.click(await findIonButton('Mark visited'));

        await vi.waitFor(() => expect(markerTitles()).toEqual(['Place 3']));
        expect(placeQueries(calls)).toEqual(['', '?visited=false', '?visited=false']); // only the filtered list refetched
        expect(getSegmentButton('Visited 2')).toBeInTheDocument();
        // The drawer stays on the place, so the badge confirms what the user did.
        const drawer = within(screen.getByRole('dialog'));
        expect(drawer.getByText(/^Visited /)).toBeInTheDocument();
        expect(drawer.getByText('Place 2')).toBeInTheDocument();
    });
});

describe('List filter and management', () => {
    const coffee = { id: 1, name: 'Coffee', color: '#ff8800' };
    const allPlaces = [place(1, { list_ids: [7, 8], tags: [coffee] }), place(2, { list_ids: [7] }), place(3)];
    // Answers like the API: places in any of list_id[] (if given) that have any of tag_ids (if given).
    const placesFor = (_body: unknown, url: URL) => {
        const listIds = url.searchParams.getAll('list_id[]').map(Number);
        const tagIds = url.searchParams.getAll('tag_ids[]').map(Number);
        return allPlaces.filter(p => (!listIds.length || p.list_ids.some(id => listIds.includes(id)))
            && (!tagIds.length || (p.tags as { id: number }[]).some(t => tagIds.includes(t.id))));
    };
    const listRow = (id: number, title: string, place_ids: number[]) => ({ id, title, description: null, places_count: place_ids.length, place_ids });
    const defaultLists = () => [listRow(7, 'Date night', [1, 2]), listRow(8, 'Brunch', [1])];
    const placeQueries = (calls: { method: string; path: string; query: string }[]) =>
        calls.filter(c => c.method === 'GET' && c.path === '/api/places').map(c => c.query);
    const listButton = (name: string) => screen.findByRole('button', { name: new RegExp(`^${name} \\d+$`) });

    it('shows each list with its places count', async () => {
        renderDashboard(null, placesFor, { 'GET /api/lists': defaultLists });
        expect(await screen.findByRole('button', { name: 'Date night 2' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Brunch 1' })).toBeInTheDocument();
    });

    it('shows places in either of two selected lists, and deselects with a second click', async () => {
        const { calls } = renderDashboard(null, placesFor, { 'GET /api/lists': defaultLists });
        expect(await screen.findAllByTestId('marker')).toHaveLength(3);

        fireEvent.click(await listButton('Brunch'));
        await vi.waitFor(() => expect(screen.getAllByTestId('marker')).toHaveLength(1));
        expect(screen.getByTestId('marker')).toHaveAttribute('title', 'Place 1');
        expect(await listButton('Brunch')).toHaveAttribute('aria-pressed', 'true');
        expect(screen.queryByText('Places in any of these lists')).not.toBeInTheDocument();

        // A second list adds to the filter: places in either list.
        fireEvent.click(await listButton('Date night'));
        await vi.waitFor(() => expect(screen.getAllByTestId('marker')).toHaveLength(2));
        expect(await listButton('Brunch')).toHaveAttribute('aria-pressed', 'true');
        expect(await listButton('Date night')).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getByText('Places in any of these lists')).toBeInTheDocument();

        fireEvent.click(await listButton('Date night'));
        await vi.waitFor(() => expect(screen.getAllByTestId('marker')).toHaveLength(1));
        fireEvent.click(await listButton('Brunch'));
        await vi.waitFor(() => expect(screen.getAllByTestId('marker')).toHaveLength(3));
        expect(placeQueries(calls)).toEqual(['', '?list_id[]=8', '?list_id[]=8&list_id[]=7']);
    });

    it('combines the list filter with the tag filter', async () => {
        const { calls } = renderDashboard(null, placesFor, {
            'GET /api/lists': defaultLists,
            'GET /api/tags': () => [{ ...coffee, places_count: 1 }],
        });
        fireEvent.click(await screen.findByRole('button', { name: 'Coffee 1' }));
        fireEvent.click(await listButton('Date night'));
        await vi.waitFor(() => expect(placeQueries(calls).slice(-1)).toEqual(['?tag_ids[]=1&list_id[]=7']));
        await vi.waitFor(() => expect(screen.getAllByTestId('marker')).toHaveLength(1));
    });

    it('says when no places match the selected list', async () => {
        renderDashboard(null, placesFor, { 'GET /api/lists': () => [listRow(9, 'Empty', [])] });
        fireEvent.click(await listButton('Empty'));
        expect(await screen.findByText('No places match these filters')).toBeInTheDocument();
        expect(screen.queryByText('No places yet')).not.toBeInTheDocument();
    });

    it('creates a list from the modal without a reload, requiring a title', async () => {
        const rows = defaultLists();
        const { calls, count } = renderDashboard(null, placesFor, {
            'GET /api/lists': () => rows,
            'POST /api/lists': (body) => {
                const created = listRow(10, (body as { list: { title: string } }).list.title, []);
                rows.push(created);
                return created;
            },
        });
        fireEvent.click(await screen.findByRole('button', { name: 'New list' }));
        const editor = within(await screen.findByRole('dialog', { name: 'New list' }));
        expect(editor.queryByText('Delete')).not.toBeInTheDocument();
        fireEvent.click(getIonButton('Save', editorEl()));
        expect(await editor.findByRole('alert')).toHaveTextContent('Title is required');
        expect(count('POST', '/api/lists')).toBe(0);

        fireEvent.change(editor.getByLabelText('Title'), { target: { value: 'Weekend' } });
        fireEvent.click(getIonButton('Save', editorEl()));

        await vi.waitFor(() => expect(calls.find(c => c.method === 'POST')?.body).toEqual({ list: { title: 'Weekend' } }));
        expect(await screen.findByRole('button', { name: 'Weekend 0' })).toBeInTheDocument();
        await vi.waitFor(() => expect(screen.queryByRole('dialog', { name: 'New list' })).not.toBeInTheDocument());
    });

    it('renames a list in the sidebar and in the open place details', async () => {
        let rows = defaultLists();
        const { calls } = renderDashboard(null, placesFor, {
            'GET /api/lists': () => rows,
            'PATCH /api/lists/8': (body) => {
                rows = rows.map(l => (l.id === 8 ? { ...l, ...(body as { list: object }).list } : l));
                return rows.find(l => l.id === 8);
            },
        });
        fireEvent.click((await screen.findAllByTestId('marker'))[0]);
        const drawer = within(await screen.findByRole('dialog', { name: 'Place 1' }));
        expect(await drawer.findByText('Brunch')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Edit Brunch' }));
        const editor = within(await screen.findByRole('dialog', { name: 'Edit list' }));
        fireEvent.change(editor.getByLabelText('Title'), { target: { value: 'Sunday brunch' } });
        fireEvent.click(getIonButton('Save', editorEl()));

        await vi.waitFor(() => expect(calls.find(c => c.method === 'PATCH')?.body).toEqual({ list: { title: 'Sunday brunch' } }));
        expect(await screen.findByRole('button', { name: 'Sunday brunch 1' })).toBeInTheDocument();
        expect(await drawer.findByText('Sunday brunch')).toBeInTheDocument();
    });

    it('shows the API error when a rename fails', async () => {
        renderDashboard([], undefined, {
            'GET /api/lists': defaultLists,
            'PATCH /api/lists/8': () => jsonResponse(422, { errors: ['Title has already been taken'] }),
        });
        fireEvent.click(await screen.findByRole('button', { name: 'Edit Brunch' }));
        const editor = within(await screen.findByRole('dialog', { name: 'Edit list' }));
        fireEvent.change(editor.getByLabelText('Title'), { target: { value: 'Date night' } });
        fireEvent.click(getIonButton('Save', editorEl()));
        expect(await editor.findByRole('alert')).toHaveTextContent('Title has already been taken');
    });

    it('deletes a list after confirming, clears the filter and keeps its places on the map', async () => {
        let deleted = false;
        const { count } = renderDashboard(null, placesFor, {
            'GET /api/lists': () => (deleted ? [listRow(8, 'Brunch', [1])] : defaultLists()),
            'DELETE /api/lists/7': () => { deleted = true; return new Response(null, { status: 204 }); },
        });
        fireEvent.click(await listButton('Date night'));
        await vi.waitFor(() => expect(screen.getAllByTestId('marker')).toHaveLength(2));

        fireEvent.click(screen.getByRole('button', { name: 'Edit Date night' }));
        await screen.findByRole('dialog', { name: 'Edit list' });
        fireEvent.click(getIonButton('Delete', editorEl()));
        confirmIn('Delete this list?', 'Cancel');
        expect(count('DELETE', '/api/lists/7')).toBe(0);
        fireEvent.click(getIonButton('Delete', editorEl()));
        confirmIn('Delete this list?', 'Delete');

        await vi.waitFor(() => expect(screen.queryByRole('button', { name: /^Date night \d+$/ })).not.toBeInTheDocument());
        expect(count('DELETE', '/api/lists/7')).toBe(1);
        await vi.waitFor(() => expect(screen.getAllByTestId('marker')).toHaveLength(3));
    });
    // The swipe itself is Ionic's; the test taps the Delete option it reveals.
    const swipeDelete = (title: string) =>
        fireEvent.click(within(screen.getAllByText(title).map(el => el.closest('ion-item-sliding')).find(Boolean) as HTMLElement)
            .getByText('Delete').closest('ion-item-option')!);

    it('deletes a list by swiping its row, after confirming, and clears it from the filter', async () => {
        let deleted = false;
        const { count } = renderDashboard(null, placesFor, {
            'GET /api/lists': () => (deleted ? [listRow(8, 'Brunch', [1])] : defaultLists()),
            'DELETE /api/lists/7': () => { deleted = true; return new Response(null, { status: 204 }); },
        });
        fireEvent.click(await listButton('Date night'));
        await vi.waitFor(() => expect(screen.getAllByTestId('marker')).toHaveLength(2));

        swipeDelete('Date night');
        confirmIn('Delete Date night?', 'Cancel');
        expect(count('DELETE', '/api/lists/7')).toBe(0);
        swipeDelete('Date night');
        confirmIn('Delete Date night?', 'Delete');

        await vi.waitFor(() => expect(screen.queryByRole('button', { name: /^Date night \d+$/ })).not.toBeInTheDocument());
        expect(count('DELETE', '/api/lists/7')).toBe(1);
        await vi.waitFor(() => expect(screen.getAllByTestId('marker')).toHaveLength(3));
    });

    it('shows an error when a swiped delete fails', async () => {
        renderDashboard(null, placesFor, { 'GET /api/lists': defaultLists, 'DELETE /api/lists/8': () => jsonResponse(500) });
        await listButton('Brunch');
        swipeDelete('Brunch');
        confirmIn('Delete Brunch?', 'Delete');
        expect(await screen.findByText("Couldn't delete the list. Please try again.")).toBeInTheDocument();
        expect(await listButton('Brunch')).toBeInTheDocument();
    });
});

describe('Phone layout', () => {
    const desktopMatchMedia = window.matchMedia;
    // useIsPhone reads matchMedia; matching every max-width query puts us below the md breakpoint.
    const usePhoneWidth = () => {
        window.matchMedia = (query: string) => ({ ...desktopMatchMedia(query), matches: query.includes('max-width') });
    };
    afterEach(() => { window.matchMedia = desktopMatchMedia; });

    // The sidebar is an IonMenu; on a phone it slides over the map, so map choices close it.
    it("doesn't let a sideways pan on the map open the menu", async () => {
        renderDashboard([]);
        expect(await screen.findByTestId('sidebar-menu')).toHaveAttribute('data-swipe-gesture', 'false');
    });

    it('keeps the menu open after picking a tag or a list, which are multi-select', async () => {
        renderDashboard([place(1)], undefined, { 'GET /api/tags': () => [{ ...tag, places_count: 0 }] });
        fireEvent.click(await screen.findByRole('button', { name: /^Coffee\b/ }));
        fireEvent.click(await screen.findByRole('button', { name: /^Brunch\b/ }));
        await screen.findByRole('region', { name: 'Active filters' });
        expect(menuClose).not.toHaveBeenCalled();
    });

    it('closes the menu after picking a visited filter', async () => {
        renderDashboard([place(1)]);
        const close = menuClose;
        fireEvent.click(await findSegmentButton('Visited 0'));
        expect(close).toHaveBeenCalledOnce();
    });

    it('closes the menu after saving a place', async () => {
        renderDashboard([place(1)], undefined, { 'PATCH /api/places/1': () => place(1, { notes: 'New' }) });
        const close = menuClose;
        fireEvent.click(await screen.findByTestId('marker'));
        fireEvent.click(await findIonButton('Edit'));
        fireEvent.change(await screen.findByLabelText('Notes'), { target: { value: 'New' } });
        fireEvent.click(getIonButton('Save', formDialog()));
        await vi.waitFor(() => expect(close).toHaveBeenCalledOnce());
    });

    it('opens the place details as a half-height sheet over the map on a phone', async () => {
        usePhoneWidth();
        renderDashboard([place(1)]);
        fireEvent.click(await screen.findByTestId('marker'));
        const sheet = await screen.findByRole('dialog', { name: 'Place 1' });
        expect(sheet).toHaveAttribute('data-breakpoints', '0,0.5,1');
        expect(sheet).toHaveAttribute('data-initial-breakpoint', '0.5');
        expect(sheet).not.toHaveClass('side-sheet');
    });

    it('opens the place details as a side sheet on a desktop', async () => {
        renderDashboard([place(1)]);
        fireEvent.click(await screen.findByTestId('marker'));
        const sheet = await screen.findByRole('dialog', { name: 'Place 1' });
        expect(sheet).toHaveClass('side-sheet');
        expect(sheet).not.toHaveAttribute('data-breakpoints');
    });
});

describe('Filters in the URL', () => {
    const coffee = { id: 1, name: 'Coffee', color: '#ff8800' };
    const bar = { id: 2, name: 'Bar', color: '#000000' };
    const allPlaces = [
        place(1, { tags: [coffee], list_ids: [7], visited: true, visited_on: '2024-03-04' }),
        place(2, { tags: [bar], list_ids: [7] }),
        place(3, { tags: [coffee] }),
    ];
    // Answers like the API: any of tag_ids, in any of list_id[], visited or not.
    const placesFor = (_body: unknown, url: URL) => {
        const tagIds = url.searchParams.getAll('tag_ids[]').map(Number);
        const listIds = url.searchParams.getAll('list_id[]').map(Number);
        const v = url.searchParams.get('visited');
        return allPlaces.filter(p => (!tagIds.length || (p.tags as { id: number }[]).some(t => tagIds.includes(t.id)))
            && (!listIds.length || p.list_ids.some(id => listIds.includes(id)))
            && (v === null || p.visited === (v === 'true')));
    };
    // Shows the router's current query string and how it got there, for the tests to read.
    const LocationProbe = () => {
        const { search } = useLocation();
        return <output data-testid="location" data-nav={useNavigationType()}>{search}</output>;
    };
    const renderAt = (path: string) => renderDashboard(null, placesFor, {
        'GET /api/tags': () => [{ ...coffee, places_count: 2 }, { ...bar, places_count: 1 }],
    }, <><Dashboard /><LocationProbe /></>, path);
    const search = () => screen.getByTestId('location').textContent;
    const placeQueries = (calls: { method: string; path: string; query: string }[]) =>
        calls.filter(c => c.method === 'GET' && c.path === '/api/places').map(c => c.query);
    const button = (name: string) => screen.findByRole('button', { name: new RegExp(`^${name} \\d+$`) });

    it('writes the chosen filters to the URL without adding history entries', async () => {
        renderAt('/');
        fireEvent.click(await button('Coffee'));
        fireEvent.click(await button('Bar'));
        fireEvent.click(await button('Date night'));
        fireEvent.click(await findSegmentButton(/^To visit/));

        await vi.waitFor(() => expect(search()).toBe('?tags=1,2&lists=7&visited=to-visit'));
        expect(screen.getByTestId('location')).toHaveAttribute('data-nav', 'REPLACE');
    });

    it('applies the filters in the URL when the page opens, as after a refresh', async () => {
        const { calls } = renderAt('/?tags=1&lists=7&visited=visited');
        await vi.waitFor(() => expect(screen.getAllByTestId('marker')).toHaveLength(1));
        expect(screen.getByTestId('marker')).toHaveAttribute('title', 'Place 1');
        expect(placeQueries(calls)).toContain('?tag_ids[]=1&list_id[]=7&visited=true');
        expect(await button('Coffee')).toHaveAttribute('aria-pressed', 'true');
        expect(await button('Date night')).toHaveAttribute('aria-pressed', 'true');
        // The label with its count: the filter bar above the map also has a "Visited" chip.
        expect(isSegmentSelected(getSegmentButton(/^Visited \d+$/))).toBe(true);
    });

    it('drops tags, lists and visited values the user does not have from the URL', async () => {
        renderAt('/?tags=1,999,abc&lists=555&visited=bogus');
        await vi.waitFor(() => expect(search()).toBe('?tags=1'));
        await vi.waitFor(() => expect(screen.getAllByTestId('marker')).toHaveLength(2));
        expect(await button('Date night')).toHaveAttribute('aria-pressed', 'false');
        expect(isSegmentSelected(getSegmentButton(/^All/))).toBe(true);
    });

    it('keeps both changes when two filters change before a re-render', async () => {
        renderAt('/');
        const coffeeButton = await button('Coffee');
        const listButton = await button('Date night');
        act(() => {
            coffeeButton.click();
            listButton.click();
        });
        await vi.waitFor(() => expect(search()).toBe('?tags=1&lists=7'));
    });

    it('reads an encoded comma list, as a pasted or shared link may have', async () => {
        renderAt('/?tags=1%2C2');
        expect(await button('Coffee')).toHaveAttribute('aria-pressed', 'true');
        expect(await button('Bar')).toHaveAttribute('aria-pressed', 'true');
        await vi.waitFor(() => expect(screen.getAllByTestId('marker')).toHaveLength(3));
    });

    it('removes cleared filters from the URL', async () => {
        renderAt('/?tags=1&lists=7&visited=to-visit');
        expect(await button('Coffee')).toHaveAttribute('aria-pressed', 'true');

        fireEvent.click(screen.getByRole('button', { name: 'Clear tags' }));
        fireEvent.click(await button('Date night'));
        fireEvent.click(getSegmentButton(/^All/));

        await vi.waitFor(() => expect(search()).toBe(''));
        await vi.waitFor(() => expect(screen.getAllByTestId('marker')).toHaveLength(3));
    });
});

describe('Filter clarity', () => {
    const coffee = { id: 1, name: 'Coffee', color: '#ff8800' };
    const bar = { id: 2, name: 'Bar', color: '#000000' };
    // Place 1: Coffee + Bar, lists 7 and 8, visited. Place 2: Bar, list 7. Place 3: Coffee, no list.
    const allPlaces = [
        place(1, { tags: [coffee, bar], list_ids: [7, 8], visited: true, visited_on: '2024-03-04' }),
        place(2, { tags: [bar], list_ids: [7] }),
        place(3, { tags: [coffee] }),
    ];
    const placesFor = (_body: unknown, url: URL) => {
        const tagIds = url.searchParams.getAll('tag_ids[]').map(Number);
        const listIds = url.searchParams.getAll('list_id[]').map(Number);
        const v = url.searchParams.get('visited');
        return allPlaces.filter(p => (!tagIds.length || (p.tags as { id: number }[]).some(t => tagIds.includes(t.id)))
            && (!listIds.length || p.list_ids.some(id => listIds.includes(id)))
            && (v === null || p.visited === (v === 'true')));
    };
    const LocationProbe = () => <output data-testid="location">{useLocation().search}</output>;
    const renderAt = (path: string) => renderDashboard(null, placesFor, {
        'GET /api/tags': () => [{ ...coffee, places_count: 2 }, { ...bar, places_count: 2 }],
    }, <><Dashboard /><LocationProbe /></>, path);
    const button = (name: string) => screen.findByRole('button', { name: new RegExp(`^${name} \\d+$`) });
    const bar_ = () => screen.queryByRole('region', { name: 'Active filters' });

    it('shows every active filter above the map, removes one at a time, and clears all', async () => {
        renderAt('/?tags=2&lists=8&visited=visited');
        const filters = within(await screen.findByRole('region', { name: 'Active filters' }));
        expect(filters.getByText('Brunch')).toBeInTheDocument();
        expect(filters.getByText('Bar')).toBeInTheDocument();
        expect(filters.getByText('Visited')).toBeInTheDocument();

        fireEvent.click(filters.getByRole('button', { name: 'Remove filter Bar' }));
        await vi.waitFor(() => expect(screen.getByTestId('location').textContent).toBe('?lists=8&visited=visited'));
        expect(await button('Bar')).toHaveAttribute('aria-pressed', 'false');

        fireEvent.click(within(bar_()!).getByRole('button', { name: 'Clear all' }));
        await vi.waitFor(() => expect(screen.getByTestId('location').textContent).toBe(''));
        await vi.waitFor(() => expect(screen.getAllByTestId('marker')).toHaveLength(3));
        expect(bar_()).not.toBeInTheDocument();
    });

    it("doesn't show the filter bar when nothing is filtered", async () => {
        renderAt('/');
        expect(await screen.findAllByTestId('marker')).toHaveLength(3);
        expect(bar_()).not.toBeInTheDocument();
    });

    it('counts each option against the other filters and dims the ones that would match nothing', async () => {
        renderAt('/');
        expect(await button('Coffee')).toHaveAccessibleName('Coffee 2');
        expect(await button('Brunch')).toHaveAccessibleName('Brunch 1');

        // With Brunch (list 8: place 1 only), Coffee and Bar each match 1; Date night still counts both its places
        // that pass the other groups.
        fireEvent.click(await button('Brunch'));
        await vi.waitFor(() => expect(screen.getByRole('button', { name: /^Coffee \d+$/ })).toHaveAccessibleName('Coffee 1'));
        expect(await button('Bar')).toHaveAccessibleName('Bar 1');
        expect(await button('Date night')).toHaveAccessibleName('Date night 2');

        // Visited too: the only Brunch place is visited, so "To visit" now has 0, and every tag drops to 0.
        fireEvent.click(await findSegmentButton(/^To visit/));
        await vi.waitFor(() => expect(screen.getByRole('button', { name: /^Coffee \d+$/ })).toHaveAccessibleName('Coffee 0'));
        expect(await button('Coffee')).toHaveAccessibleDescription('No places with the other filters');
        expect(await button('Brunch')).not.toHaveAccessibleDescription(); // selected options are never dimmed
    });

    it('says how tags combine once two are selected', async () => {
        renderAt('/');
        fireEvent.click(await button('Coffee'));
        expect(screen.queryByText('Places with any of these tags')).not.toBeInTheDocument();
        fireEvent.click(await button('Bar'));
        expect(await screen.findByText('Places with any of these tags')).toBeInTheDocument();
    });

    it('colours a pin by a tag in the filter, not just its first tag', async () => {
        renderAt('/?tags=2');
        await vi.waitFor(() => expect(screen.getAllByTestId('marker')).toHaveLength(2));
        // Place 1's first tag is Coffee, but the filter is Bar, so its pin is Bar's colour.
        const pins = screen.getAllByTestId('pin').map(p => p.dataset.background);
        expect(pins).toEqual(['#000000', '#000000']);
    });

    it('offers to clear all filters when none match', async () => {
        renderAt('/?tags=2&visited=to-visit&lists=8');
        expect(await screen.findByText('No places match these filters')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Clear all filters' }));
        await vi.waitFor(() => expect(screen.getAllByTestId('marker')).toHaveLength(3));
        expect(screen.getByTestId('location').textContent).toBe('');
    });
});
