"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useRef } from "react";
import { BASEMAP_ATTRIBUTION, BASEMAP_URL } from "./listings-map";

/** Small map with a single price label for the listing page (same base map as the search map). */
export function ListingLocationMap({ lat, lng, label }: { lat: number; lng: number; label: string }) {
  const element = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let cancelled = false;
    let remove: (() => void) | null = null;
    import("leaflet").then(({ default: L }) => {
      if (cancelled || !element.current) return;
      const map = L.map(element.current, { center: [lat, lng], zoom: 14, scrollWheelZoom: false, zoomControl: true });
      L.tileLayer(BASEMAP_URL, { maxZoom: 19, attribution: BASEMAP_ATTRIBUTION }).addTo(map);
      L.marker([lat, lng], { icon: L.divIcon({ className: "map-price is-hot", html: `<span>${label.replace(/[<>&"]/g, "")}</span>`, iconSize: [0, 0] }), keyboard: false }).addTo(map);
      L.circle([lat, lng], { radius: 600, color: "#188c63", weight: 1, fillColor: "#188c63", fillOpacity: .08 }).addTo(map);
      remove = () => map.remove();
    });
    return () => { cancelled = true; remove?.(); };
  }, [lat, lng, label]);
  return <div ref={element} className="listing-location-map" role="img" aria-label="Map showing the location of this home" />;
}
