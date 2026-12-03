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
export default function ListingsMap({ query, bounds, hoveredId = null }: Props) {
  const router = useRouter();
  const element = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const markers = useRef(new Map<string, Marker>());
  const renderer = useRef<Canvas | null>(null);
  const [points, setPoints] = useState<MapPoint[] | null>(null);
  const [total, setTotal] = useState(0);
  const [moved, setMoved] = useState(false);
  const [ready, setReady] = useState(false);
  const programmatic = useRef(true);

  // Pins for the whole search.
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/listings/map?${query}`, { signal: controller.signal })
      .then(response => response.json())
      .then((result: { points: MapPoint[]; total: number }) => { setPoints(result.points); setTotal(result.total); })
      .catch(() => { if (!controller.signal.aborted) setPoints([]); });
    return () => controller.abort();
  }, [query]);

  // Create the map once.
  useEffect(() => {
    let cancelled = false;
    let instance: LeafletMap | null = null;
    import("leaflet").then(({ default: L }) => {
      if (cancelled || !element.current) return;
      instance = L.map(element.current, { center: CANADA, zoom: 4, zoomControl: false, attributionControl: true, scrollWheelZoom: true });
      L.control.zoom({ position: "topright" }).addTo(instance);
      L.tileLayer(BASEMAP_URL, { maxZoom: 19, attribution: BASEMAP_ATTRIBUTION }).addTo(instance);
      // Dots are drawn on one canvas, so thousands of homes stay fast.
      renderer.current = L.canvas({ padding: 0.3 });
      instance.on("dragstart zoomstart", () => { if (!programmatic.current) setMoved(true); });
      instance.on("moveend", () => { programmatic.current = false; });
      map.current = instance;
      setReady(true);
    });
    return () => { cancelled = true; instance?.remove(); map.current = null; };
  }, []);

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

        // Every home is a dot.
        for (const group of visible) {
          L.circleMarker([group[0].lat, group[0].lng], {
            renderer: renderer.current ?? undefined, radius: zoom >= 13 ? 7 : 6, weight: 1.5,
            color: "#ffffff", fillColor: "#0d7a47", fillOpacity: 1,
          }).bindPopup(popupHtml(group), popup(-2)).addTo(layer!);
        }

        // Price labels wherever one fits without covering another (newest homes first).
        const placed: { x: number; y: number; w: number; h: number }[] = [];
        for (const group of visible) {
          if (placed.length >= 150) break;
          const text = group.length > 1 ? `${group.length} units` : shortPrice(group[0].price);
          const at = instance.latLngToContainerPoint([group[0].lat, group[0].lng]);
          const w = text.length * 7.4 + 22, h = 24;
          const box = { x: at.x - w / 2 - 3, y: at.y - h - 10, w: w + 6, h: h + 6 };
          if (box.x < 0 || box.y < 0 || box.x + box.w > size.x || at.y > size.y) continue;
          if (placed.some(other => box.x < other.x + other.w && other.x < box.x + box.w && box.y < other.y + other.h && other.y < box.y + box.h)) continue;
          placed.push(box);
          const marker = L.marker([group[0].lat, group[0].lng], {
            icon: L.divIcon({ className: "map-price", html: `<span>${escape(text)}</span>`, iconSize: [0, 0] }),
            keyboard: true, title: group.length > 1 ? `${group.length} homes at ${group[0].address}` : `${group[0].label} · ${group[0].address}`,
          }).bindPopup(popupHtml(group), popup(-30)).addTo(layer!);
          for (const point of group) markers.current.set(point.id, marker);
        }
      };

      // First view: the searched area, else all pins, else all of Canada.
      programmatic.current = true;
      const area = bounds?.split(",").map(Number);
      if (area?.length === 4 && area.every(Number.isFinite)) instance.fitBounds([[area[0], area[1]], [area[2], area[3]]] as LatLngBoundsExpression);
      else if (points.length) {
        // Frame where most homes are (5th–95th percentile), so a few far-away listings don't zoom the map out.
        const pick = (values: number[], q: number) => values[Math.min(values.length - 1, Math.max(0, Math.floor(q * (values.length - 1))))];
        const lats = points.map(point => point.lat).sort((x, y) => x - y), lngs = points.map(point => point.lng).sort((x, y) => x - y);
        instance.fitBounds([[pick(lats, 0.05), pick(lngs, 0.05)], [pick(lats, 0.95), pick(lngs, 0.95)]], { padding: [20, 20], maxZoom: 14 });
      }
      draw();
      // A pop-up's auto-pan must not redraw (that would remove the pop-up it just opened).
      let popupOpen = false;
      const onPopupOpen = () => { popupOpen = true; };
      const onPopupClose = () => { popupOpen = false; };
      const onMove = () => { if (!popupOpen) draw(); };
      instance.on("popupopen", onPopupOpen).on("popupclose", onPopupClose).on("moveend", onMove);
      redraw = () => instance.off("popupopen", onPopupOpen).off("popupclose", onPopupClose).off("moveend", onMove);
    });

    return () => {
      disposed = true;
      redraw?.();
      layer?.remove();
    };
  }, [ready, points, bounds]);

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

  const searchArea = () => {
    const instance = map.current;
    if (!instance) return;
    const b = instance.getBounds();
    const params = new URLSearchParams(query);
    params.set("bounds", [b.getSouth(), b.getWest(), b.getNorth(), b.getEast()].map(value => value.toFixed(5)).join(","));
    params.set("view", "map");
    setMoved(false);
    router.push(`/search?${params}#listing-results`, { scroll: false });
  };

  return <div className="listings-map">
    <div ref={element} className="listings-map-canvas" role="application" aria-label="Map of homes for sale in this search" />
    {moved && <button type="button" className="map-search-area" onClick={searchArea}>Search this area</button>}
    <p className="map-status" aria-live="polite">
      {points === null ? "Loading map…" : total > points.length ? `Showing the ${count.format(points.length)} newest of ${count.format(total)} homes · refine the search to see the rest` : `${count.format(total)} ${total === 1 ? "home" : "homes"} on the map`}
    </p>
  </div>;
}
