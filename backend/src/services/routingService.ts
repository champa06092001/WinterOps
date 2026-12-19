export interface RouteStep {
  instruction: string;
  distanceMeters: number;
  durationSeconds: number;
  roadName: string;
}

export interface OptimizedRouteResult {
  source: 'osrm' | 'haversine-fallback';
  distanceKm: number;
  durationMinutes: number;
  coordinates: Array<[number, number]>; // [lat, lng] for Leaflet Polyline
  steps: RouteStep[];
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

function formatOsrmStep(step: {
  name?: string;
  distance: number;
  duration: number;
  maneuver?: { type?: string; modifier?: string };
}): RouteStep {
  const type = step.maneuver?.type ?? 'continue';
  const mod = step.maneuver?.modifier ? ` ${step.maneuver.modifier}` : '';
  const road = step.name?.trim() || 'local road';
  const instruction =
    type === 'depart'
      ? `Depart onto ${road}`
      : type === 'arrive'
        ? `Arrive at destination (${road})`
        : `${type.charAt(0).toUpperCase() + type.slice(1)}${mod} onto ${road}`;
  return {
    instruction,
    distanceMeters: Math.round(step.distance),
    durationSeconds: Math.round(step.duration),
    roadName: road,
  };
}

/**
 * Computes the best driving route between two coordinates using the free, open-source
 * OSRM (Open Source Routing Machine) API, with a deterministic Haversine fallback.
 */
export async function findBestReliefRoute(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number
): Promise<OptimizedRouteResult> {
  const url = `https://router.project-osrm.org/route/v1/driving/${fromLng},${fromLat};${toLng},${toLat}?overview=full&geometries=geojson&steps=true`;

  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(7000) });
    if (res.ok) {
      const data = (await res.json()) as {
        code?: string;
        routes?: Array<{
          distance: number;
          duration: number;
          geometry?: { coordinates?: Array<[number, number]> };
          legs?: Array<{
            steps?: Array<{
              name?: string;
              distance: number;
              duration: number;
              maneuver?: { type?: string; modifier?: string };
            }>;
          }>;
        }>;
      };

      const route = data.routes?.[0];
      if (data.code === 'Ok' && route?.geometry?.coordinates?.length) {
        const latLngCoords: Array<[number, number]> = route.geometry.coordinates.map(
          ([lng, lat]) => [Number(lat.toFixed(5)), Number(lng.toFixed(5))]
        );
        const steps = (route.legs?.[0]?.steps ?? []).map(formatOsrmStep);
        return {
          source: 'osrm',
          distanceKm: Number((route.distance / 1000).toFixed(2)),
          durationMinutes: Math.max(1, Math.round(route.duration / 60)),
          coordinates: latLngCoords,
          steps,
        };
      }
    }
  } catch {
    // Fall through to deterministic Haversine fallback
  }

  const straightKm = haversineKm(fromLat, fromLng, toLat, toLng);
  const roadEstimateKm = Number((straightKm * 1.25).toFixed(2));
  const durationMinutes = Math.max(2, Math.round((roadEstimateKm / 35) * 60));

  return {
    source: 'haversine-fallback',
    distanceKm: roadEstimateKm,
    durationMinutes,
    coordinates: [
      [fromLat, fromLng],
      [toLat, toLng],
    ],
    steps: [
      {
        instruction: 'Proceed along primary relief corridor toward target shelter/incident',
        distanceMeters: Math.round(roadEstimateKm * 1000),
        durationSeconds: durationMinutes * 60,
        roadName: 'Estimated Relief Corridor',
      },
    ],
  };
}
