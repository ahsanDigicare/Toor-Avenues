import { mapListings, parseListingFilters } from "../../../../lib/listings";

// Map pins for the current search (located listings only, newest first, capped).
// `area` ("south,west,north,east") limits the pins to the part of the map on screen, so every
// home in view is shown once the visitor zooms in. Without it, the pins cover the whole search
// (used to frame the map). The `bounds` filter is ignored: it narrows the list, not the map.
export async function GET(request: Request) {
  const params: Record<string, string> = {};
  new URL(request.url).searchParams.forEach((value, key) => { params[key] = value; });
  const { area, bounds: _ignored, ...rest } = params;
  void _ignored;
  const { bounds: viewport, ...filters } = parseListingFilters({ ...rest, bounds: area });
  const result = await mapListings({ ...filters, bounds: viewport });
  if (!result) return Response.json({ points: [], total: 0 }, { status: 503 });
  return Response.json(result, { headers: { "Cache-Control": "public, max-age=60" } });
}
