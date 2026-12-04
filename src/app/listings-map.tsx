"use client";

import "leaflet/dist/leaflet.css";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { Canvas, LatLngBoundsExpression, LayerGroup, Map as LeafletMap, Marker } from "leaflet";
import type { MapPoint } from "../lib/listings";

type Props = {
  /** Current search as a query string (without page / sort / view / bounds). */
  query: string;
  /** "south,west,north,east" when the results are limited to a map area. */
  bounds?: string;
  /** Listing highlighted from the results list (hovered card). */
  hoveredId?: string | null;
  /** A home's dot or price label is hovered on the map (null when the pointer leaves). */
  onHover?: (id: string | null) => void;
  /** A home's dot or price label is clicked on the map. */
  onSelect?: (id: string) => void;
};

const CANADA: [number, number] = [53.5, -96];
const count = new Intl.NumberFormat("en-CA");
// "250K", "1.65M" (like the big portals' map labels).
const shortPrice = (value: number) => value >= 995_000 ? `${Number((value / 1_000_000).toFixed(2))}M` : `${Math.round(value / 1000)}K`;
/** Base map: standard OpenStreetMap tiles (also used on the listing page). */
export const BASEMAP_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
export const BASEMAP_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors';
const escape = (text: string) => text.replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);

/**
 * Interactive map of the current search, in the style of the big listing portals: every
 * home is a small green dot, with price labels wherever they fit without overlapping
 * (more appear as you zoom in; homes at one address show "N units"). Photo pop-ups,
 * a red label for the card hovered in the list, and "Search this area".
 */
export default function ListingsMap({ query, bounds, hoveredId = null, onHover, onSelect }: Props) {
  const router = useRouter();
  const element = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const markers = useRef(new Map<string, Marker>());
  const renderer = useRef<Canvas | null>(null);
  const [points, setPoints] = useState<MapPoint[] | null>(null);
  const [total, setTotal] = useState(0);
  // Homes inside the visible map (the same homes the list shows when it follows the map).
  const [inView, setInView] = useState<number | null>(null);
  const onHoverRef = useRef(onHover);
  const onSelectRef = useRef(onSelect);
  useEffect(() => { onHoverRef.current = onHover; onSelectRef.current = onSelect; });
  const [moved, setMoved] = useState(false);
  const [ready, setReady] = useState(false);
  // "Search as I move the map": the list follows the visible map area (on by default, remembered).
  const [auto, setAuto] = useState(true);
  const autoRef = useRef(true);
  // True while the code (not the visitor) moves the map, so that move doesn't start a search.
  const programmatic = useRef(false);
  const userMoving = useRef(false);
  // The area this map last searched: when it comes back as `bounds`, the map is already there.
  const ownBounds = useRef<string | null>(null);
  // Every area this map has searched. Quick moves start several searches and the router may
  // finish an older one last: such an area is ours, so the map must not jump back to it.
  const ownAreas = useRef(new Set<string>());
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchAreaRef = useRef<(replace: boolean) => void>(() => {});
  // Pins follow the part of the map on screen (so zooming in shows every home there).
  const popupOpen = useRef(false);
  const wholeFor = useRef<string | null>(null); // the search whose whole-search pins are loaded (to frame the map)
  const fittedFor = useRef<string | null>(null);
  const lastArea = useRef<string | null>(null);
  const areaRequest = useRef<AbortController | null>(null);
  const areaTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loadAreaRef = useRef<() => void>(() => {});
  const scheduleArea = () => {
    if (areaTimer.current) clearTimeout(areaTimer.current);
    areaTimer.current = setTimeout(() => loadAreaRef.current(), 250);
  };

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const stored = window.localStorage.getItem("toor-map-auto") !== "0";
      autoRef.current = stored;
      setAuto(stored);
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  const toggleAuto = (next: boolean) => {
    autoRef.current = next;
    setAuto(next);
    window.localStorage.setItem("toor-map-auto", next ? "1" : "0");
    if (next) { setMoved(false); searchAreaRef.current(true); }
  };

  // Pins for the whole search (frames the map; then replaced by the pins of the area on screen).
  useEffect(() => {
    const controller = new AbortController();
    areaRequest.current?.abort();
    lastArea.current = null;
    fetch(`/api/listings/map?${query}`, { signal: controller.signal })
      .then(response => response.json())
      .then((result: { points: MapPoint[]; total: number }) => { wholeFor.current = query; setPoints(result.points); setTotal(result.total); })
      .catch(() => { if (!controller.signal.aborted) { wholeFor.current = query; setPoints([]); } });
    return () => controller.abort();
  }, [query]);

  // Create the map once.
  useEffect(() => {
    let cancelled = false;
    let instance: LeafletMap | null = null;
    import("leaflet").then(({ default: L }) => {
      if (cancelled || !element.current) return;
      instance = L.map(element.current, { center: CANADA, zoom: 4, zoomSnap: 0.5, zoomControl: false, attributionControl: true, scrollWheelZoom: true });
      L.control.zoom({ position: "topright" }).addTo(instance);
      L.tileLayer(BASEMAP_URL, { maxZoom: 19, attribution: BASEMAP_ATTRIBUTION }).addTo(instance);
      // Dots are drawn on one canvas, so thousands of homes stay fast.
      renderer.current = L.canvas({ padding: 0.3 });
      instance.on("dragstart zoomstart", () => {
        if (programmatic.current) return;
        userMoving.current = true;
        if (searchTimer.current) clearTimeout(searchTimer.current);
      });
      // When the visitor stops moving the map: refresh the list for the new area (after a short
      // pause, so dragging around doesn't fire a search per frame), or offer "Search this area".
      instance.on("moveend", () => {
        scheduleArea();
        if (!userMoving.current) return;
        userMoving.current = false;
        if (!autoRef.current) { setMoved(true); return; }
        if (searchTimer.current) clearTimeout(searchTimer.current);
        searchTimer.current = setTimeout(() => searchAreaRef.current(true), 500);
      });
      map.current = instance;
      setReady(true);
    });
    return () => {
      cancelled = true;
      if (searchTimer.current) clearTimeout(searchTimer.current);
      if (areaTimer.current) clearTimeout(areaTimer.current);
      areaRequest.current?.abort();
      instance?.remove();
      map.current = null;
    };
  }, []);

  // Pins for the map area on screen (plus a margin, so a small drag doesn't show empty edges).
  const loadArea = () => {
    const instance = map.current;
    if (!instance || popupOpen.current) return; // a pop-up's auto-pan must not reload (it would close it)
    const view = instance.getBounds().pad(0.25);
    const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value));
    const area = [clamp(view.getSouth(), 90), clamp(view.getWest(), 180), clamp(view.getNorth(), 90), clamp(view.getEast(), 180)]
      .map(value => value.toFixed(4)).join(",");
    if (area === lastArea.current) return;
    lastArea.current = area;
    areaRequest.current?.abort();
    const controller = new AbortController();
    areaRequest.current = controller;
    fetch(`/api/listings/map?${query ? `${query}&` : ""}area=${area}`, { signal: controller.signal })
      .then(response => response.json())
      .then((result: { points: MapPoint[]; total: number }) => { setPoints(result.points); setTotal(result.total); })
      .catch(() => { if (!controller.signal.aborted && lastArea.current === area) lastArea.current = null; });
  };
  useEffect(() => { loadAreaRef.current = loadArea; });

  // Draw dots and price labels whenever the data or the view changes.
  useEffect(() => {
    const instance = map.current;
    if (!ready || !instance || !points) return;
    let layer: LayerGroup | null = null;
    let redraw: (() => void) | null = null; // detaches this draw's map listeners
    let disposed = false;

    // Homes at the same spot (units in one building) are shown together.
    const places = new Map<string, MapPoint[]>();
    for (const point of points) {
      const key = `${point.lat.toFixed(5)},${point.lng.toFixed(5)}`;
      const place = places.get(key);
      if (place) place.push(point); else places.set(key, [point]);
    }
    const groups = [...places.values()];

    const card = (point: MapPoint) => `<a class="map-card" href="/listing/${escape(point.slug)}">
      ${point.photo ? `<img src="${escape(point.photo)}" alt="" loading="lazy" />` : ""}
      <span><b>${escape(point.label)}</b><em>${escape(point.address)}</em>
      <small>${point.beds ?? "–"} bd · ${point.baths ?? "–"} ba</small><i>View home →</i></span></a>`;
    const popupHtml = (group: MapPoint[]) => group.length === 1 ? card(group[0])
      : `<div class="map-units"><b>${group.length} homes at this address</b>${group.slice(0, 8).map(point =>
          `<a href="/listing/${escape(point.slug)}"><span>${escape(point.label)}</span><small>${point.beds ?? "–"} bd · ${point.baths ?? "–"} ba</small></a>`).join("")}</div>`;
    const popup = (offset: number) => ({ closeButton: false, className: "map-popup", offset: [0, offset] as [number, number], maxWidth: 260, minWidth: 240 });

    import("leaflet").then(({ default: L }) => {
      if (disposed) return;
      layer = L.layerGroup().addTo(instance);
      const draw = () => {
        layer!.clearLayers();
        markers.current.clear();
        const zoom = instance.getZoom();
        const view = instance.getBounds().pad(0.2);
        const size = instance.getSize();
        const visible = groups.filter(group => view.contains([group[0].lat, group[0].lng]));
        const exact = instance.getBounds();
        setInView(visible.reduce((sum, group) => exact.contains([group[0].lat, group[0].lng]) ? sum + group.length : sum, 0));
        // Map → list: hovering a home highlights its card; clicking scrolls the list to it.
        const linkToList = <T extends { on: (type: string, fn: () => void) => T }>(item: T, group: MapPoint[]) => item
          .on("mouseover", () => onHoverRef.current?.(group[0].id))
          .on("mouseout", () => onHoverRef.current?.(null))
          .on("click", () => onSelectRef.current?.(group[0].id));

        // Every home is a dot.
        for (const group of visible) {
          linkToList(L.circleMarker([group[0].lat, group[0].lng], {
            renderer: renderer.current ?? undefined, radius: zoom >= 14 ? 6 : zoom >= 12 ? 4.5 : 3.5, weight: zoom >= 12 ? 1.5 : 1,
            color: "#ffffff", fillColor: "#0d7a47", fillOpacity: 1,
          }), group).bindPopup(popupHtml(group), popup(-2)).addTo(layer!);
        }

        // Price labels wherever one fits without covering another (newest homes first).
        const placed: { x: number; y: number; w: number; h: number }[] = [];
        for (const group of visible) {
          if (placed.length >= (zoom >= 14 ? 70 : zoom >= 12.5 ? 45 : 25)) break;
          const text = group.length > 1 ? `${group.length} units` : shortPrice(group[0].price);
          const at = instance.latLngToContainerPoint([group[0].lat, group[0].lng]);
          const w = text.length * 7.4 + 22, h = 24;
          const gap = 10; // breathing room between labels
          const box = { x: at.x - w / 2 - gap, y: at.y - h - 10 - gap / 2, w: w + gap * 2, h: h + gap };
          if (box.x < 0 || box.y < 0 || box.x + box.w > size.x || at.y > size.y) continue;
          if (placed.some(other => box.x < other.x + other.w && other.x < box.x + box.w && box.y < other.y + other.h && other.y < box.y + box.h)) continue;
          placed.push(box);
          const marker = linkToList(L.marker([group[0].lat, group[0].lng], {
            icon: L.divIcon({ className: "map-price", html: `<span>${escape(text)}</span>`, iconSize: [0, 0] }),
            keyboard: true, title: group.length > 1 ? `${group.length} homes at ${group[0].address}` : `${group[0].label} · ${group[0].address}`,
          }), group).bindPopup(popupHtml(group), popup(-30)).addTo(layer!);
          for (const point of group) markers.current.set(point.id, marker);
        }
      };

      // First view: the searched area, else all pins, else all of Canada. Not when the area is the
      // one this map just searched (the map is already showing it; re-fitting would jump the zoom).
      // Without animation the move events fire right away, while `programmatic` is set.
      // Framed once per search: later pin updates (the area on screen) must not move the map.
      const key = `${query}|${bounds ?? ""}`;
      const area = bounds?.split(",").map(Number);
      const hasArea = area?.length === 4 && area.every(Number.isFinite);
      if (fittedFor.current !== key && (hasArea || wholeFor.current === query)) {
        fittedFor.current = key;
        programmatic.current = true;
        if (bounds && ownAreas.current.has(bounds)) { /* this map searched it: already there */ }
        else if (hasArea) {
          instance.fitBounds([[area![0], area![1]], [area![2], area![3]]] as LatLngBoundsExpression, { animate: false });
          // The map shows a little more than the linked area (its shape differs): when the list
          // follows the map, search what is actually on screen so both show the same homes.
          if (autoRef.current) setTimeout(() => searchAreaRef.current(true), 0);
        }
        else if (points.length) {
          // Frame where most homes are (5th–95th percentile), so a few far-away listings don't zoom the map out.
          const pick = (values: number[], q: number) => values[Math.min(values.length - 1, Math.max(0, Math.floor(q * (values.length - 1))))];
          const lats = points.map(point => point.lat).sort((x, y) => x - y), lngs = points.map(point => point.lng).sort((x, y) => x - y);
          instance.fitBounds([[pick(lats, 0.05), pick(lngs, 0.05)], [pick(lats, 0.95), pick(lngs, 0.95)]], { padding: [20, 20], maxZoom: 14, animate: false });
        }
        programmatic.current = false;
        scheduleArea();
      }
      draw();
      // A pop-up's auto-pan must not redraw (that would remove the pop-up it just opened).
      const onPopupOpen = () => { popupOpen.current = true; };
      const onPopupClose = () => { popupOpen.current = false; };
      const onMove = () => { if (!popupOpen.current) draw(); };
      instance.on("popupopen", onPopupOpen).on("popupclose", onPopupClose).on("moveend", onMove);
      redraw = () => instance.off("popupopen", onPopupOpen).off("popupclose", onPopupClose).off("moveend", onMove);
    });

    return () => {
      disposed = true;
      redraw?.();
      layer?.remove();
    };
  }, [ready, points, bounds, query]);

  // The card hovered in the list shows as a red price label on the map.
  useEffect(() => {
    const instance = map.current;
    const point = hoveredId ? points?.find(item => item.id === hoveredId) : undefined;
    if (!instance || !point) return;
    const label = markers.current.get(point.id);
    if (label) {
      label.getElement()?.classList.add("is-hot");
      label.setZIndexOffset(1000);
      return () => { label.getElement()?.classList.remove("is-hot"); label.setZIndexOffset(0); };
    }
    // Only a dot is shown for this home: add a temporary label.
    let temporary: Marker | null = null;
    let cancelled = false;
    import("leaflet").then(({ default: L }) => {
      if (cancelled) return;
      temporary = L.marker([point.lat, point.lng], { icon: L.divIcon({ className: "map-price is-hot", html: `<span>${escape(shortPrice(point.price))}</span>`, iconSize: [0, 0] }), zIndexOffset: 1000, interactive: false }).addTo(instance);
    });
    return () => { cancelled = true; temporary?.remove(); };
  }, [hoveredId, points]);

  // Limit the results to the visible map area. Automatic searches replace the history entry,
  // so Back leaves the search instead of stepping through every map move.
  const searchArea = (replace: boolean) => {
    const instance = map.current;
    if (!instance) return;
    const b = instance.getBounds();
    const area = [b.getSouth(), b.getWest(), b.getNorth(), b.getEast()].map(value => value.toFixed(5)).join(",");
    if (area === bounds) return;
    const params = new URLSearchParams(query);
    params.set("bounds", area);
    ownBounds.current = area;
    ownAreas.current.add(area);
    setMoved(false);
    if (replace) router.replace(`/search?${params}`, { scroll: false });
    else router.push(`/search?${params}#listing-results`, { scroll: false });
  };
  useEffect(() => { searchAreaRef.current = searchArea; });

  // An older map search finished after the latest one: search the area on screen again.
  useEffect(() => {
    if (!bounds || !ownAreas.current.has(bounds) || bounds === ownBounds.current || !autoRef.current) return;
    const timer = setTimeout(() => searchAreaRef.current(true), 300);
    return () => clearTimeout(timer);
  }, [bounds]);

  return <div className="listings-map">
    <div ref={element} className="listings-map-canvas" role="application" aria-label="Map of homes for sale in this search" />
    <label className="map-auto">
      <input type="checkbox" checked={auto} onChange={event => toggleAuto(event.target.checked)} />
      <span>Search as I move the map</span>
    </label>
    {!auto && moved && <button type="button" className="map-search-area" onClick={() => searchArea(false)}>Search this area</button>}
    <p className="map-status" aria-live="polite">
      {points === null ? "Loading map…" : total > points.length ? `${count.format(total)} homes here · zoom in to see every one` : `${count.format(inView ?? total)} ${(inView ?? total) === 1 ? "home" : "homes"} in view`}
    </p>
  </div>;
}
