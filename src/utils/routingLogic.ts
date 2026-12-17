import { getCityCoordinates } from "./weatherLogic";

export interface OsrmLegRaw {
  distance?: number;
  duration?: number;
  summary?: string;
}

export interface OsrmApiRaw {
  code?: string;
  routes?: Array<{
    distance?: number;
    duration?: number;
    legs?: OsrmLegRaw[];
    geometry?: {
      type?: string;
      coordinates?: Array<[number, number]>;
    };
  }>;
}

export interface RoadRouteLeg {
  fromCity: string;
  toCity: string;
  distanceKm: number;
  durationMinutes: number;
  summary: string;
}

export interface RoadRouteResult {
  source: "osrm";
  cities: string[];
  totalDistanceKm: number;
  totalDurationMinutes: number;
  legs: RoadRouteLeg[];
  svgPoints: string;
  fetchedAt: string;
}

const GEO_BOUNDS = {
  minLng: 73.3,
  maxLng: 80.5,
  minLat: 19.6,
  maxLat: 24.0,
  width: 700,
  height: 460,
  padX: 55,
  padTop: 55,
  padBottom: 45,
};

export function projectLngLatToSvg(
  lng: number,
  lat: number
): { x: number; y: number } {
  const usableW = GEO_BOUNDS.width - GEO_BOUNDS.padX * 2;
  const usableH = GEO_BOUNDS.height - GEO_BOUNDS.padTop - GEO_BOUNDS.padBottom;
  const x =
    GEO_BOUNDS.padX +
    ((lng - GEO_BOUNDS.minLng) / (GEO_BOUNDS.maxLng - GEO_BOUNDS.minLng)) *
      usableW;
  const y =
    GEO_BOUNDS.height -
    GEO_BOUNDS.padBottom -
    ((lat - GEO_BOUNDS.minLat) / (GEO_BOUNDS.maxLat - GEO_BOUNDS.minLat)) *
      usableH;

  return {
    x: Math.round(x * 10) / 10,
    y: Math.round(y * 10) / 10,
  };
}

export function buildOsrmCoordinateString(cities: string[]): {
  dedupedCities: string[];
  coordParam: string;
} {
  const dedupedCities: string[] = [];
  for (const rawCity of cities) {
    const resolved = getCityCoordinates(rawCity).city;
    if (dedupedCities[dedupedCities.length - 1] !== resolved) {
      dedupedCities.push(resolved);
    }
  }
  const coordParam = dedupedCities
    .map((city) => {
      const c = getCityCoordinates(city);
      return `${c.longitude},${c.latitude}`;
    })
    .join(";");

  return { dedupedCities, coordParam };
}

export function normalizeOsrmResponse(
  raw: OsrmApiRaw,
  cities: string[]
): RoadRouteResult | null {
  if (raw.code !== "Ok" || !raw.routes || raw.routes.length === 0) {
    return null;
  }
  const primary = raw.routes[0];
  const totalDistanceKm = Math.round((Number(primary.distance ?? 0) / 1000) * 10) / 10;
  const totalDurationMinutes = Math.max(
    1,
    Math.round(Number(primary.duration ?? 0) / 60)
  );

  const rawLegs = primary.legs ?? [];
  const legs: RoadRouteLeg[] = rawLegs.map((leg, idx) => ({
    fromCity: cities[idx] ?? "Origin",
    toCity: cities[idx + 1] ?? "Destination",
    distanceKm: Math.round((Number(leg.distance ?? 0) / 1000) * 10) / 10,
    durationMinutes: Math.max(1, Math.round(Number(leg.duration ?? 0) / 60)),
    summary: (leg.summary || "Highway Corridor").trim(),
  }));

  const coords = primary.geometry?.coordinates ?? [];
  const svgPoints = coords
    .filter((_, idx) => idx === 0 || idx === coords.length - 1 || idx % 2 === 0)
    .map(([lng, lat]) => {
      const pt = projectLngLatToSvg(lng, lat);
      return `${pt.x},${pt.y}`;
    })
    .join(" ");

  return {
    source: "osrm",
    cities,
    totalDistanceKm,
    totalDurationMinutes,
    legs,
    svgPoints,
    fetchedAt: new Date().toISOString(),
  };
}
