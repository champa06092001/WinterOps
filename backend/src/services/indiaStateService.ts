import crypto from 'node:crypto';
import {
  buildBaselineWeather,
  buildStateSeedEntities,
  findStateInCatalog,
  INDIA_STATES_CATALOG,
  type IndiaStateCatalogEntry,
} from '../data/indiaCatalog.js';
import { INDIA_DISTRICTS_BY_STATE } from '../data/indiaDistrictsByState.js';
import { type DistrictRecord, getRepository, type ShelterEntity } from '../db/repository.js';
import { evaluateHazardThresholds, fetchOpenMeteoWeather } from './weatherService.js';

export interface IndiaStateSummary {
  stateId: string;
  name: string;
  kind: 'state' | 'ut';
  region: IndiaStateCatalogEntry['region'];
  capital: string;
  center: { lat: number; lng: number };
  defaultZoom: number;
  catalogDistrictCount: number;
  totalDistrictCount: number;
  allDistrictNames: string[];
  loadedDistrictCount: number;
  hydrated: boolean;
}

export async function listAllIndiaStates(): Promise<IndiaStateSummary[]> {
  const allDistricts = await getRepository().listDistricts();
  const countsByState = new Map<string, number>();
  for (const d of allDistricts) {
    const key = d.state.trim().toLowerCase();
    countsByState.set(key, (countsByState.get(key) ?? 0) + 1);
  }

  return INDIA_STATES_CATALOG.map((st) => {
    const loaded = countsByState.get(st.name.toLowerCase()) ?? 0;
    const allDistrictNames =
      INDIA_DISTRICTS_BY_STATE[st.stateId] ?? st.districts.map((d) => d.name);
    return {
      stateId: st.stateId,
      name: st.name,
      kind: st.kind,
      region: st.region,
      capital: st.capital,
      center: st.center,
      defaultZoom: st.defaultZoom,
      catalogDistrictCount: st.districts.length,
      totalDistrictCount: allDistrictNames.length,
      allDistrictNames,
      loadedDistrictCount: loaded,
      hydrated: loaded > 0,
    };
  });
}

export async function ensureStateHydrated(stateIdOrName: string): Promise<{
  state: IndiaStateCatalogEntry;
  districts: DistrictRecord[];
  newlyHydrated: boolean;
}> {
  const state = findStateInCatalog(stateIdOrName);
  if (!state) {
    throw new Error(`Unknown Indian state/UT: ${stateIdOrName}`);
  }

  const repo = getRepository();
  const existing = await repo.listDistrictsByState(state.name);
  if (existing.length > 0) {
    return { state, districts: existing, newlyHydrated: false };
  }

  const { districts, shelters } = buildStateSeedEntities(state);
  await Promise.all([
    ...districts.map((d) => repo.upsertDistrict(d)),
    ...shelters.map((s) => repo.upsertShelter(s)),
  ]);

  const hydratedDistricts = await repo.listDistrictsByState(state.name);
  return { state, districts: hydratedDistricts, newlyHydrated: true };
}

export async function refreshStateWeatherFromOpenMeteo(stateIdOrName: string): Promise<{
  state: IndiaStateCatalogEntry;
  districts: DistrictRecord[];
  refreshedCount: number;
}> {
  const { state, districts } = await ensureStateHydrated(stateIdOrName);
  const repo = getRepository();

  let refreshedCount = 0;
  await Promise.all(
    districts.map(async (d) => {
      const live = await fetchOpenMeteoWeather(d.coordinates.lat, d.coordinates.lng);
      if (!live) return;

      const evalResult = evaluateHazardThresholds(
        live.temperatureC,
        live.windSpeedKmh,
        live.visibilityMeters,
        d.normalMinTempC
      );

      await repo.updateDistrictWeather(
        d.districtId,
        {
          temperatureC: live.temperatureC,
          feelsLikeC: live.feelsLikeC,
          windSpeedKmh: live.windSpeedKmh,
          humidityPct: live.humidityPct,
          visibilityMeters: live.visibilityMeters,
          condition: live.condition,
          updatedAt: live.updatedAt,
        },
        live.hourlyForecast,
        evalResult.riskLevel
      );
      refreshedCount++;
    })
  );

  const updated = await repo.listDistrictsByState(state.name);
  return { state, districts: updated, refreshedCount };
}

interface GeocodingApiResult {
  results?: Array<{
    name?: string;
    latitude?: number;
    longitude?: number;
    country_code?: string;
    admin1?: string;
    population?: number;
    elevation?: number;
  }>;
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
}

async function geocodeIndianLocation(
  query: string,
  stateName: string
): Promise<{
  name: string;
  lat: number;
  lng: number;
  population: number;
  elevation: number;
} | null> {
  const attempts = [query, query.split(/[-/]/)[0].trim()].filter(
    (q, idx, arr) => q.length >= 2 && arr.indexOf(q) === idx
  );

  for (const term of attempts) {
    try {
      const geoUrl =
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(term)}` +
        `&count=10&language=en&format=json`;
      const geoRes = await fetch(geoUrl, { signal: AbortSignal.timeout(6000) });
      if (!geoRes.ok) continue;

      const geoData = (await geoRes.json()) as GeocodingApiResult;
      const indianMatches = (geoData.results ?? []).filter(
        (r) =>
          r.country_code?.toUpperCase() === 'IN' &&
          typeof r.latitude === 'number' &&
          typeof r.longitude === 'number'
      );
      if (indianMatches.length === 0) continue;

      const stateLower = stateName.toLowerCase();
      const bestMatch =
        indianMatches.find((r) => r.admin1?.toLowerCase().includes(stateLower)) ??
        indianMatches[0];

      return {
        name: bestMatch.name ?? query,
        lat: Number((bestMatch.latitude ?? 0).toFixed(4)),
        lng: Number((bestMatch.longitude ?? 0).toFixed(4)),
        population:
          bestMatch.population && bestMatch.population > 10000 ? bestMatch.population : 450000,
        elevation: bestMatch.elevation ?? 200,
      };
    } catch {
      // Try next query variant
    }
  }
  return null;
}

/**
 * Looks up any Indian district/town via Open-Meteo Geocoding API (no API key required)
 * and registers it + an emergency shelter under the chosen state.
 */
export async function lookupAndAddDistrictToState(
  stateIdOrName: string,
  districtQuery: string
): Promise<{ district: DistrictRecord; shelter: ShelterEntity }> {
  const { state, districts } = await ensureStateHydrated(stateIdOrName);
  const trimmed = districtQuery.trim();
  if (trimmed.length < 2) {
    throw new Error('District name must be at least 2 characters');
  }

  const repo = getRepository();
  const normalizedQuery = trimmed.toLowerCase();
  const existingMatch = districts.find((d) => {
    const baseName = d.name.split(' (')[0].toLowerCase();
    return d.name.toLowerCase() === normalizedQuery || baseName === normalizedQuery;
  });

  if (existingMatch) {
    const allShelters = await repo.listShelters();
    const existingShelter =
      allShelters.find((s) => s.districtId === existingMatch.districtId) ?? {
        shelterId: `sh-${existingMatch.districtId}`,
        districtId: existingMatch.districtId,
        name: `${existingMatch.name} Winter Night Shelter`,
        kind: 'shelter' as const,
        coordinates: existingMatch.coordinates,
        capacity: 140,
        currentOccupancy: 80,
        blanketsAvailable: 60,
        foodPacketsAvailable: 90,
        activeVolunteers: 6,
      };
    return { district: existingMatch, shelter: existingShelter };
  }

  const geocoded = await geocodeIndianLocation(trimmed, state.name);
  const isOfficialCatalogDistrict = (INDIA_DISTRICTS_BY_STATE[state.stateId] ?? []).some(
    (name) => name.toLowerCase() === normalizedQuery
  );

  if (!geocoded && !isOfficialCatalogDistrict) {
    throw new Error(`No Indian location found matching "${trimmed}"`);
  }

  const jitterLat = (Math.random() - 0.5) * 0.8;
  const jitterLng = (Math.random() - 0.5) * 0.8;
  const lat = geocoded ? geocoded.lat : Number((state.center.lat + jitterLat).toFixed(4));
  const lng = geocoded ? geocoded.lng : Number((state.center.lng + jitterLng).toFixed(4));
  const name = isOfficialCatalogDistrict ? trimmed : (geocoded?.name ?? trimmed);
  const population = geocoded?.population ?? 520000;
  const vulnerablePopulation = Math.max(8500, Math.round(population * 0.045));
  const elevation = geocoded?.elevation ?? 200;

  const rawNormalMin = 24 - Math.max(0, lat - 8) * 0.72 - elevation * 0.0055;
  const normalMinTempC = Number(Math.max(-16, Math.min(23, rawNormalMin)).toFixed(1));

  const districtId = `${slugify(name)}-${slugify(state.stateId).slice(0, 6)}-${crypto.randomUUID().slice(0, 4)}`;

  const live = await fetchOpenMeteoWeather(lat, lng);
  const baseline = buildBaselineWeather(normalMinTempC);

  const currentWeather = live
    ? {
        temperatureC: live.temperatureC,
        feelsLikeC: live.feelsLikeC,
        windSpeedKmh: live.windSpeedKmh,
        humidityPct: live.humidityPct,
        visibilityMeters: live.visibilityMeters,
        condition: live.condition,
        updatedAt: live.updatedAt,
      }
    : baseline.currentWeather;

  const hourlyForecast = live ? live.hourlyForecast : baseline.hourlyForecast;
  const riskLevel = live
    ? evaluateHazardThresholds(
        live.temperatureC,
        live.windSpeedKmh,
        live.visibilityMeters,
        normalMinTempC
      ).riskLevel
    : baseline.riskLevel;

  const district: DistrictRecord = {
    districtId,
    name,
    state: state.name,
    coordinates: { lat, lng },
    population,
    vulnerablePopulation,
    normalMinTempC,
    currentWeather,
    hourlyForecast,
    riskLevel,
  };

  const shelter: ShelterEntity = {
    shelterId: `sh-${districtId}`,
    districtId,
    name: `${name} Municipal Winter Shelter`,
    kind: 'shelter',
    coordinates: { lat: Number((lat + 0.01).toFixed(4)), lng: Number((lng - 0.01).toFixed(4)) },
    capacity: 140,
    currentOccupancy: 84,
    blanketsAvailable: 60,
    foodPacketsAvailable: 95,
    activeVolunteers: 7,
  };

  await repo.upsertDistrict(district);
  await repo.upsertShelter(shelter);

  return { district, shelter };
}
