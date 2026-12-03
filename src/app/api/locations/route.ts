import { PROVINCE_CODES, addressMatches } from "../../../lib/listings";
import { cachedPlaces } from "../../market-data";

// Suggestions for the location search box: cities, communities, street addresses and
// MLS® numbers matching what the visitor has typed. Cities and communities come from an
// hourly list of every place with homes for sale; addresses and MLS® numbers are looked
// up live, so newly synced listings are found right away.

export type LocationSuggestion = {
  kind: "city" | "community" | "address" | "mls";
  label: string;
  detail: string;
  /** Filters to apply for a place (city / community). */
  params?: { query?: string; city?: string; province?: string };
  /** Page to open for a single listing (address / MLS®). */
  href?: string;
};

const count = new Intl.NumberFormat("en-CA");
const fold = (text: string) => text.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
const homes = (n: number) => `${count.format(n)} ${n === 1 ? "home" : "homes"}`;

/** 0 = starts with the text, 1 = a later word starts with it, 2 = contains it, -1 = no match. */
function rank(name: string, typed: string) {
  const value = fold(name);
  if (value.startsWith(typed)) return 0;
  if (` ${value}`.includes(` ${typed}`)) return 1;
  return value.includes(typed) ? 2 : -1;
}

export async function GET(request: Request) {
  const raw = (new URL(request.url).searchParams.get("q") ?? "").trim().slice(0, 60);
  // "Calgary, AB" (a picked city) matches on the name before the comma.
  const typed = fold(raw.replace(/,\s*[a-z]{2}$/i, "").trim());
  if (typed.length < 2) return Response.json({ suggestions: [] });

  const [places, listings] = await Promise.all([cachedPlaces(), addressMatches(raw.replace(/,\s*[a-z]{2}$/i, ""))]);
  const code = (province: string) => PROVINCE_CODES[province] ?? province;

  const cityTotals = new Map<string, { city: string; province: string; count: number }>();
  for (const place of places) {
    const key = `${place.city.toLowerCase()}|${place.province}`;
    const entry = cityTotals.get(key);
    if (entry) entry.count += place.count; else cityTotals.set(key, { city: place.city, province: place.province, count: place.count });
  }
  const best = <T,>(items: T[], name: (item: T) => string, size: (item: T) => number, limit: number) => items
    .map(item => ({ item, score: rank(name(item), typed) }))
    .filter(entry => entry.score >= 0)
    .sort((a, b) => a.score - b.score || size(b.item) - size(a.item))
    .slice(0, limit).map(entry => entry.item);

  const cities = best([...cityTotals.values()], city => city.city, city => city.count, 5);
  const communities = best(places.filter(place => place.community), place => place.community!, place => place.count, 6);

  const suggestions: LocationSuggestion[] = [
    ...cities.map(city => ({ kind: "city" as const, label: city.city, detail: `${city.province} · ${homes(city.count)}`,
      params: { query: `${city.city}, ${code(city.province)}`, city: "", province: code(city.province) } })),
    ...communities.map(place => ({ kind: "community" as const, label: place.community!, detail: `${place.city}, ${code(place.province)} · ${homes(place.count)}`,
      params: { query: place.community!, city: place.city, province: code(place.province) } })),
    ...listings.map(listing => ({ kind: /^[a-z]{0,2}\d{3,}$/i.test(raw) ? "mls" as const : "address" as const,
      label: listing.address, detail: `${listing.area} · ${listing.priceLabel} · MLS® ${listing.mls}`, href: `/listing/${listing.slug}` })),
  ];
  return Response.json({ suggestions }, { headers: { "Cache-Control": "public, max-age=120" } });
}
