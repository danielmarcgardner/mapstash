import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { IonContent, IonMenu, IonSpinner, IonSplitPane } from "@ionic/react";
import { AdvancedMarker, APIProvider, Map as GoogleMap, Pin, useMap } from "@vis.gl/react-google-maps";
import { MarkerClusterer } from "@googlemaps/markerclusterer";
import Header from "./Header";
import ActiveFilters from "./ActiveFilters";
import SideBar from "./SideBar";
import PlaceDetail from "./PlaceDetail";
import PlaceForm from "./PlaceForm";
import { useGetPlacesQuery } from "../state/api/placeApi";
import { useGetTagsQuery } from "../state/api/tagApi";
import { useGetListsQuery } from "../state/api/listApi";
import type { Place } from "../types/place";
import { useMapFilters } from "../hooks/useMapFilters";
import { SIDEBAR_MENU } from "../constants/menus";
import { darken, readableOn } from "../tagColors";

const DEFAULT_CENTER = { lat: 33.7501, lng: -84.3885 }; // Atlanta
const SINGLE_PLACE_ZOOM = 14;
// Advanced Markers need a Map ID; Google's demo ID works for development.
const MAP_ID = import.meta.env.VITE_GOOGLE_MAPS_MAP_ID || "DEMO_MAP_ID";

type MappablePlace = Place & { lat: number; lng: number };

// Frames the map around the places, or the user's area when there are none.
const FitToPlaces = ({ places }: { places: MappablePlace[] }) => {
    const map = useMap();
    const framedFor = useRef<string | null>(null);

    useEffect(() => {
        if (!map) return;
        // Tag and list edits refetch places; only re-frame when the coordinates change, so the user's zoom survives.
        const coordinates = places.map(({ lat, lng }) => `${lat},${lng}`).join("|");
        if (framedFor.current === coordinates) return;
        framedFor.current = coordinates;
        if (places.length === 0) {
            navigator.geolocation?.getCurrentPosition(
                ({ coords }) => map.panTo({ lat: coords.latitude, lng: coords.longitude }),
                () => {}, // denied or unavailable: stay on the default center
            );
        } else if (places.length === 1) {
            map.setCenter({ lat: places[0].lat, lng: places[0].lng });
            map.setZoom(SINGLE_PLACE_ZOOM); // fitBounds on one point zooms all the way in
        } else {
            const bounds = new google.maps.LatLngBounds();
            places.forEach(({ lat, lng }) => bounds.extend({ lat, lng }));
            map.fitBounds(bounds, 48);
        }
    }, [map, places]);

    return null;
};

// Pans to the selected place; keyed on id so refetches of the same place don't re-pan.
const PanToPlace = ({ place }: { place: MappablePlace | undefined }) => {
    const map = useMap();
    const id = place?.id;

    useEffect(() => {
        if (map && place) map.panTo({ lat: place.lat, lng: place.lng });
    }, [map, id]); // eslint-disable-line react-hooks/exhaustive-deps

    return null;
};

// Groups overlapping markers; clicking a cluster zooms to its bounds (the library default) until its places separate.
const useClusterer = () => {
    const map = useMap();
    const clusterer = useMemo(() => (map ? new MarkerClusterer({}) : null), [map]);
    // Attached here, not in useMemo, so StrictMode's cleanup-then-rerun re-attaches it.
    useEffect(() => {
        if (!map || !clusterer) return;
        clusterer.setMap(map);
        return () => clusterer.setMap(null);
    }, [map, clusterer]);
    return clusterer;
};

type MarkerElement = google.maps.marker.AdvancedMarkerElement;
type MarkersById = Map<number, MarkerElement>;

// A selected pin folded into a cluster (e.g. a place just saved next to others) is hidden;
// zoom in one level per redraw until the clusterer shows it on its own. Keyed on the id, like PanToPlace.
const useRevealSelected = (clusterer: MarkerClusterer | null, markers: MarkersById, selectedId: number | null) => {
    const map = useMap();

    useEffect(() => {
        if (!map || !clusterer || selectedId === null) return;
        const reveal = () => {
            const marker = markers.get(selectedId);
            // Not registered yet, or PanToPlace hasn't brought it on screen: wait, so we don't zoom around the wrong center.
            if (!marker?.position || !map.getBounds()?.contains(marker.position)) return false;
            if (marker.map) return true; // the clusterer shows it on its own
            map.setZoom((map.getZoom() ?? 0) + 1);
            return false;
        };
        if (reveal()) return;
        // Stops once the pin shows, or once the user drags the map, so their own panning and zooming is left alone.
        const listeners = [
            clusterer.addListener("clusteringend", () => { if (reveal()) stop(); }),
            map.addListener("dragstart", () => stop()),
        ];
        const stop = () => listeners.forEach(l => l.remove());
        return stop;
    }, [map, clusterer, markers, selectedId]);
};

const PlaceMarker = ({ place, clusterer, markers, onSelect, tagFilter }: {
    place: MappablePlace; clusterer: MarkerClusterer | null; markers: MarkersById; onSelect: (id: number) => void; tagFilter: number[];
}) => {
    const { id } = place;
    // Stable per clusterer, so re-renders don't remove and re-add the marker.
    const register = useCallback((marker: MarkerElement | null) => {
        if (!marker || !clusterer) return;
        clusterer.addMarker(marker);
        markers.set(id, marker);
        return () => { clusterer.removeMarker(marker); markers.delete(id); };
    }, [clusterer, markers, id]);
    // With a tag filter on, the pin takes the colour of a tag in the filter, so it matches why it's shown.
    const color = (place.tags.find(t => tagFilter.includes(t.id)) ?? place.tags[0])?.color;
    // A visited pin keeps its color and swaps the dot for a ✓ that reads on it (Google's default red takes white).
    const glyphColor = place.visited ? (color ? readableOn(color) : "#ffffff") : color && "#ffffff";
    return (
        <AdvancedMarker ref={register} position={{ lat: place.lat, lng: place.lng }} title={place.title} onClick={() => onSelect(place.id)}>
            {/* A darker border keeps light tag colors visible against the map. */}
            <Pin background={color} borderColor={color && darken(color)} glyphColor={glyphColor} glyph={place.visited ? "✓" : undefined} />
        </AdvancedMarker>
    );
};

const ClusteredMarkers = ({ places, selectedId, onSelect, tagFilter }: {
    places: MappablePlace[]; selectedId: number | null; onSelect: (id: number) => void; tagFilter: number[];
}) => {
    const clusterer = useClusterer();
    const markers = useRef<MarkersById>(new Map()).current;
    useRevealSelected(clusterer, markers, selectedId);
    return places.map(place => <PlaceMarker key={place.id} place={place} clusterer={clusterer} markers={markers} onSelect={onSelect} tagFilter={tagFilter} />);
};

const MapOverlay = ({ children, alert = false }: { children: React.ReactNode; alert?: boolean }) => (
    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <div className="pointer-events-auto text-center bg-white rounded-md shadow-md p-4" role={alert ? "alert" : undefined}>
            {children}
        </div>
    </div>
);

const Dashboard = () => {
    const { tagFilter, setTagFilter, listFilter, setListFilter, visitedFilter, setVisitedFilter, clearFilters } = useMapFilters();
    const filtered = tagFilter.length > 0 || listFilter.length > 0 || visitedFilter !== 'all';
    const { data: tags = [] } = useGetTagsQuery();
    const { data: lists = [] } = useGetListsQuery();
    const { data: places, isLoading, isFetching, isError, isSuccess } = useGetPlacesQuery(
        filtered ? {
            tag_ids: tagFilter,
            list_ids: listFilter,
            visited: visitedFilter === 'all' ? undefined : visitedFilter === 'visited',
        } : undefined,
    );
    const mappable = useMemo(
        () => (places ?? []).filter((p): p is MappablePlace => p.lat !== null && p.lng !== null),
        [places],
    );
    const [selectedId, setSelectedId] = useState<number | null>(null);
    // The sidebar keeps the unfiltered list loaded; falling back to it keeps the details open on a place
    // that just left the filter (e.g. marked visited under "To visit").
    const { data: allPlaces } = useGetPlacesQuery();
    // Derived from query data, so a deleted place deselects itself after the refetch.
    const selectedPlace = mappable.find(p => p.id === selectedId)
        ?? allPlaces?.find((p): p is MappablePlace => p.id === selectedId && p.lat !== null && p.lng !== null);
    const [formPlace, setFormPlace] = useState<Place | "new" | null>(null);
    // On a phone the menu covers the map, so close it once a choice should show on the map: a visited filter or a save.
    // Tags and lists are multi-select, so picking one leaves it open. On desktop the split pane keeps it open anyway.
    const menu = useRef<HTMLIonMenuElement>(null);
    const closeMenu = () => { void menu.current?.close(); };

    return (
        <IonSplitPane contentId="main" when="md">
            {/* No swipe gesture: on the map page a sideways pan must move the map, not open the menu. */}
            <IonMenu ref={menu} menuId={SIDEBAR_MENU} contentId="main" swipeGesture={false} data-testid="sidebar-menu">
                <SideBar
                    tagFilter={tagFilter} onTagFilterChange={setTagFilter}
                    listFilter={listFilter} onListFilterChange={setListFilter}
                    visitedFilter={visitedFilter} onVisitedFilterChange={f => { setVisitedFilter(f); closeMenu(); }}
                />
            </IonMenu>

            <div id="main" className="ion-page">
                <Header onAddPlace={() => setFormPlace("new")} />
                <ActiveFilters
                    lists={lists.filter(l => listFilter.includes(l.id))}
                    tags={tags.filter(t => tagFilter.includes(t.id))}
                    visited={visitedFilter}
                    onRemoveList={id => setListFilter(listFilter.filter(l => l !== id))}
                    onRemoveTag={id => setTagFilter(tagFilter.filter(t => t !== id))}
                    onClearVisited={() => setVisitedFilter('all')}
                    onClearAll={clearFilters}
                />
                <IonContent scrollY={false}>
                <div className="relative w-full h-full">
                    <APIProvider apiKey={import.meta.env.VITE_GOOGLE_MAPS_API_KEY}>
                        <GoogleMap mapId={MAP_ID} defaultCenter={DEFAULT_CENTER} defaultZoom={12} gestureHandling="greedy">
                            <ClusteredMarkers places={mappable} selectedId={selectedId} onSelect={setSelectedId} tagFilter={tagFilter} />
                        </GoogleMap>
                        {isSuccess && <FitToPlaces places={mappable} />}
                        <PanToPlace place={selectedPlace} />
                        {formPlace && (
                            <PlaceForm
                                key={formPlace === "new" ? "new" : formPlace.id}
                                place={formPlace === "new" ? undefined : formPlace}
                                onClose={() => setFormPlace(null)}
                                onSaved={saved => { setFormPlace(null); setSelectedId(saved.id); closeMenu(); }}
                            />
                        )}
                    </APIProvider>

                    {/* Hidden while the form is open, so its focus trap can't take focus from the form; it comes back after
                        Cancel or Save. Its dismiss during that hand-off keeps the selection. */}
                    <PlaceDetail
                        place={formPlace ? undefined : selectedPlace}
                        onClose={() => { if (!formPlace) setSelectedId(null); }}
                        onEdit={() => setFormPlace(selectedPlace ?? null)}
                    />

                    {isLoading && (
                        <MapOverlay>
                            <IonSpinner name="crescent" />
                            <p className="text-sm">Loading your places…</p>
                        </MapOverlay>
                    )}
                    {isError && (
                        <MapOverlay alert>
                            <p className="text-sm text-red-600">Something went wrong. Please try again later.</p>
                        </MapOverlay>
                    )}
                    {/* While a new filter loads, data is still the previous result, so wait before calling it empty. */}
                    {isSuccess && !isFetching && mappable.length === 0 && (
                        <MapOverlay>
                            {filtered ? (
                                <>
                                    <p className="font-semibold">No places match these filters</p>
                                    <button type="button" onClick={clearFilters} className="mt-2 text-sm text-blue-600 cursor-pointer">Clear all filters</button>
                                </>
                            ) : (
                                <>
                                    <p className="font-semibold">No places yet</p>
                                    <p className="text-sm text-gray-500">Add your first place to see it on the map.</p>
                                </>
                            )}
                        </MapOverlay>
                    )}
                </div>
                </IonContent>
            </div>
        </IonSplitPane>
    );
};

export default Dashboard;
