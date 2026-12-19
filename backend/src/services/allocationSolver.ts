export interface ShelterRecord {
  shelterId: string;
  districtId: string;
  name: string;
  kind: 'shelter' | 'depot';
  capacity: number;
  currentOccupancy: number;
  blanketsAvailable: number;
  foodPacketsAvailable: number;
  activeVolunteers: number;
}

export interface WeatherContext {
  temperatureC: number;
  windSpeedKmh: number;
  visibilityMeters: number;
  normalMinTempC?: number;
}

export interface CurrentsContext {
  newsUrgencyBoost: number; // 0..3
  matchingHeadlinesCount: number;
  topHeadline?: string;
}

export interface AllocationItem {
  fromDepotId: string;
  fromDepotName: string;
  toDistrictId: string;
  toShelterId: string;
  toShelterName: string;
  blankets: number;
  foodPackets: number;
  volunteersAssigned: number;
  rationale: string;
}

/**
 * Deterministic resource allocation solver.
 * Combines:
 *   1. Shelter occupancy pressure & open field incident casualties
 *   2. Live weather severity (temperature, wind chill, dense fog visibility)
 *   3. Currents API regional crisis news signals (newsUrgencyBoost 0..3)
 * Strictly bounded by available depot stock (never uses LLM arithmetic).
 */
export function calculateOptimalAllocation(
  targetDistrictId: string,
  facilities: ShelterRecord[],
  openIncidentPeopleAffected: number,
  weather?: WeatherContext,
  currents?: CurrentsContext
): AllocationItem[] {
  const targetShelters = facilities
    .filter((f) => f.kind === 'shelter' && f.districtId === targetDistrictId)
    .sort((a, b) => {
      const pressureA = a.capacity > 0 ? a.currentOccupancy / a.capacity : 0;
      const pressureB = b.capacity > 0 ? b.currentOccupancy / b.capacity : 0;
      return pressureB - pressureA;
    });

  const fallbackShelters =
    targetShelters.length > 0
      ? targetShelters
      : facilities.filter((f) => f.kind === 'shelter').slice(0, 1);

  const depots = facilities
    .filter((f) => f.kind === 'depot' && f.blanketsAvailable > 0)
    .sort((a, b) => b.blanketsAvailable - a.blanketsAvailable);

  if (fallbackShelters.length === 0 || depots.length === 0) {
    return [];
  }

  // 1. Weather severity surge calculation
  let weatherBlanketSurge = 0;
  let weatherFoodSurge = 0;
  let weatherVolunteerSurge = 0;
  if (weather) {
    const drop = weather.normalMinTempC !== undefined ? weather.normalMinTempC - weather.temperatureC : 0;
    if (weather.temperatureC <= 2 || drop >= 6) {
      weatherBlanketSurge += 40;
      weatherFoodSurge += 50;
      weatherVolunteerSurge += 2;
    } else if (weather.temperatureC <= 4 || drop >= 5) {
      weatherBlanketSurge += 20;
      weatherFoodSurge += 25;
      weatherVolunteerSurge += 1;
    }
    if (weather.visibilityMeters <= 200) {
      weatherBlanketSurge += 15;
      weatherFoodSurge += 20;
    }
  }

  // 2. Currents API news urgency surge calculation
  const boost = Math.max(0, Math.min(3, currents?.newsUrgencyBoost ?? 0));
  const newsBlanketSurge = boost * 20;
  const newsFoodSurge = boost * 25;
  const newsVolunteerSurge = boost >= 2 ? 1 : 0;

  const primaryDepot = depots[0];
  let remainingBlankets = primaryDepot.blanketsAvailable;
  let remainingFood = primaryDepot.foodPacketsAvailable;
  let remainingVolunteers = primaryDepot.activeVolunteers;

  const allocations: AllocationItem[] = [];

  for (let i = 0; i < fallbackShelters.length; i++) {
    const shelter = fallbackShelters[i];
    const incidentBoost = i === 0 ? openIncidentPeopleAffected : 0;
    const isPrimaryTarget = i === 0;

    const desiredBlankets = Math.max(
      40,
      shelter.currentOccupancy +
        incidentBoost +
        30 +
        (isPrimaryTarget ? weatherBlanketSurge + newsBlanketSurge : Math.round(weatherBlanketSurge / 2)) -
        shelter.blanketsAvailable
    );
    const desiredFood = Math.max(
      60,
      Math.round((shelter.currentOccupancy + incidentBoost) * 1.5) +
        (isPrimaryTarget ? weatherFoodSurge + newsFoodSurge : Math.round(weatherFoodSurge / 2)) -
        shelter.foodPacketsAvailable
    );
    const desiredVolunteers =
      (shelter.currentOccupancy > 120 || incidentBoost > 0 ? 5 : 3) +
      (isPrimaryTarget ? weatherVolunteerSurge + newsVolunteerSurge : 0);

    const blankets = Math.min(remainingBlankets, Math.min(260, desiredBlankets));
    const foodPackets = Math.min(remainingFood, Math.min(380, desiredFood));
    const volunteersAssigned = Math.min(remainingVolunteers, desiredVolunteers);

    if (blankets <= 0 && foodPackets <= 0 && volunteersAssigned <= 0) continue;

    remainingBlankets -= blankets;
    remainingFood -= foodPackets;
    remainingVolunteers -= volunteersAssigned;

    const occPct =
      shelter.capacity > 0 ? Math.round((shelter.currentOccupancy / shelter.capacity) * 100) : 0;

    const weatherNote = weather
      ? `Live weather ${weather.temperatureC}°C / ${weather.visibilityMeters}m vis`
      : 'Baseline weather';
    const newsNote =
      currents && currents.matchingHeadlinesCount > 0
        ? `Currents API +${boost} urgency (${currents.matchingHeadlinesCount} reports)`
        : 'Currents API 0 crisis reports';

    allocations.push({
      fromDepotId: primaryDepot.shelterId,
      fromDepotName: primaryDepot.name,
      toDistrictId: targetDistrictId,
      toShelterId: shelter.shelterId,
      toShelterName: shelter.name,
      blankets,
      foodPackets,
      volunteersAssigned,
      rationale: `Occupancy ${occPct}% (${shelter.currentOccupancy}/${shelter.capacity}); ${weatherNote}; ${newsNote}${incidentBoost > 0 ? `; ${incidentBoost} incident casualties` : ''}.`,
    });
  }

  return allocations;
}

export interface StateDistrictAllocationInput {
  districtId: string;
  districtName: string;
  openIncidentPeopleAffected: number;
  weather: WeatherContext;
}

/**
 * State-level deterministic solver:
 * Ranks all districts in the selected state by cold-wave/fog severity and allocates
 * supplies from the state's depots (never exceeding depot stock across districts).
 */
export function calculateStateAllocation(
  stateDistricts: StateDistrictAllocationInput[],
  stateFacilities: ShelterRecord[],
  currents?: CurrentsContext
): AllocationItem[] {
  const districtIds = new Set(stateDistricts.map((d) => d.districtId));
  const inStateDepots = stateFacilities
    .filter((f) => f.kind === 'depot' && districtIds.has(f.districtId) && f.blanketsAvailable > 0)
    .sort((a, b) => b.blanketsAvailable - a.blanketsAvailable);

  const availableDepots =
    inStateDepots.length > 0
      ? inStateDepots
      : stateFacilities
          .filter((f) => f.kind === 'depot' && f.blanketsAvailable > 0)
          .sort((a, b) => b.blanketsAvailable - a.blanketsAvailable);

  if (availableDepots.length === 0 || stateDistricts.length === 0) {
    return [];
  }

  // Prefer in-state depots exclusively while they have stock; exclude out-of-state depots
  // so states like Madhya Pradesh draw from Bhopal Central Relief Depot instead of other states.
  const allowedDepotIds = new Set(availableDepots.map((d) => d.shelterId));
  const workingFacilities: ShelterRecord[] = stateFacilities
    .filter((f) => f.kind === 'shelter' || allowedDepotIds.has(f.shelterId))
    .map((f) => ({ ...f }));
  const rankedDistricts = [...stateDistricts].sort((a, b) => {
    const score = (d: StateDistrictAllocationInput) => {
      const drop =
        d.weather.normalMinTempC !== undefined
          ? d.weather.normalMinTempC - d.weather.temperatureC
          : 0;
      const coldScore = Math.max(0, 12 - d.weather.temperatureC) * 4 + Math.max(0, drop) * 5;
      const fogScore = d.weather.visibilityMeters <= 200 ? 15 : 0;
      return coldScore + fogScore + d.openIncidentPeopleAffected * 0.5;
    };
    return score(b) - score(a);
  });

  const allAllocations: AllocationItem[] = [];
  for (const dist of rankedDistricts) {
    const hasShelter = workingFacilities.some(
      (f) => f.kind === 'shelter' && f.districtId === dist.districtId
    );
    if (!hasShelter) continue;

    const distAllocs = calculateOptimalAllocation(
      dist.districtId,
      workingFacilities,
      dist.openIncidentPeopleAffected,
      dist.weather,
      currents
    );

    for (const alloc of distAllocs) {
      const depot = workingFacilities.find((f) => f.shelterId === alloc.fromDepotId);
      if (depot) {
        depot.blanketsAvailable = Math.max(0, depot.blanketsAvailable - alloc.blankets);
        depot.foodPacketsAvailable = Math.max(0, depot.foodPacketsAvailable - alloc.foodPackets);
        depot.activeVolunteers = Math.max(0, depot.activeVolunteers - alloc.volunteersAssigned);
      }
      allAllocations.push(alloc);
    }

    // Keep state plan concise and actionable (top shelters across highest-risk districts)
    if (allAllocations.length >= 6) break;
  }

  return allAllocations;
}
