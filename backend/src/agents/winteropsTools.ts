import { tool } from '@strands-agents/sdk';
import { z } from 'zod';
import {
  type CurrentWeatherData,
  type DistrictRecord,
  getRepository,
  type HourlyForecastItem,
} from '../db/repository.js';
import {
  type AllocationItem,
  calculateOptimalAllocation,
  calculateStateAllocation,
  type ShelterRecord,
  type StateDistrictAllocationInput,
} from '../services/allocationSolver.js';
import {
  type CurrentsNewsSignal,
  fetchDistrictWinterNews,
  fetchStateWinterNews,
} from '../services/currentsService.js';
import {
  evaluateHazardThresholds,
  fetchOpenMeteoWeather,
  type WeatherSnapshot,
} from '../services/weatherService.js';

export interface WeatherToolOutput {
  baseWeather: CurrentWeatherData | WeatherSnapshot;
  liveWeather: WeatherSnapshot | null;
  simulatedTemp: number;
  simulatedWind: number;
  simulatedVisibility: number;
  weatherSource: 'open-meteo' | 'cached';
}

export interface ImpactToolOutput {
  newsSignal: CurrentsNewsSignal;
  openIncidentPeople: number;
  estimatedPeopleAtRisk: number;
}

export interface AllocationToolOutput {
  facilities: ShelterRecord[];
  allocations: AllocationItem[];
  totalBlankets: number;
  totalFood: number;
  totalVolunteers: number;
}

export interface PipelineInvocationState extends Record<string, unknown> {
  districtId: string;
  district: DistrictRecord;
  weather?: WeatherToolOutput;
  impact?: ImpactToolOutput;
  allocation?: AllocationToolOutput;
  toolDurations: Record<string, number>;
  briefingProvider?: 'bedrock' | 'gemini' | 'grok' | 'deterministic';
}

function getPipelineState(
  invocationState: Record<string, unknown> | undefined
): PipelineInvocationState | undefined {
  return invocationState as PipelineInvocationState | undefined;
}

export const weatherMonitoringTool = tool({
  name: 'weather_monitoring_agent',
  description:
    'Agent 1: Fetches live Open-Meteo meteorological data for a district and evaluates severe cold-wave threshold conditions.',
  inputSchema: z.object({
    districtId: z.string().min(1),
  }),
  callback: async ({ districtId }, context) => {
    const start = Date.now();
    const state = getPipelineState(context?.invocationState);
    const repo = getRepository();
    const district = state?.district ?? (await repo.getDistrictById(districtId));
    if (!district) {
      throw new Error(`District not found: ${districtId}`);
    }

    const liveWeather = await fetchOpenMeteoWeather(
      district.coordinates.lat,
      district.coordinates.lng
    );
    const baseWeather = liveWeather ?? district.currentWeather;
    const simulatedTemp = Number(Math.min(1.2, baseWeather.temperatureC - 3.5).toFixed(1));
    const simulatedWind = baseWeather.windSpeedKmh + 8;
    const simulatedVisibility = Math.max(90, baseWeather.visibilityMeters - 120);
    const weatherSource: 'open-meteo' | 'cached' = liveWeather ? 'open-meteo' : 'cached';

    const result: WeatherToolOutput = {
      baseWeather,
      liveWeather,
      simulatedTemp,
      simulatedWind,
      simulatedVisibility,
      weatherSource,
    };

    if (state) {
      state.weather = result;
      state.toolDurations.weather = Math.max(1, Date.now() - start);
    }

    return {
      districtId,
      districtName: district.name,
      baseTemperatureC: baseWeather.temperatureC,
      simulatedTemp,
      simulatedWind,
      simulatedVisibility,
      weatherSource,
    };
  },
});

export const impactAssessmentTool = tool({
  name: 'impact_assessment_agent',
  description:
    'Agent 2: Cross-references district vulnerable population, open ground incidents, and Currents API winter crisis news signals.',
  inputSchema: z.object({
    districtId: z.string().min(1),
  }),
  callback: async ({ districtId }, context) => {
    const start = Date.now();
    const state = getPipelineState(context?.invocationState);
    const repo = getRepository();
    const district = state?.district ?? (await repo.getDistrictById(districtId));
    if (!district) {
      throw new Error(`District not found: ${districtId}`);
    }

    const [newsSignal, openIncidentPeople] = await Promise.all([
      fetchDistrictWinterNews(district.name),
      repo.getOpenIncidentPeopleSum(districtId),
    ]);

    const estimatedPeopleAtRisk = Math.round(
      district.vulnerablePopulation * (0.045 + newsSignal.newsUrgencyBoost * 0.005)
    );

    const result: ImpactToolOutput = {
      newsSignal,
      openIncidentPeople,
      estimatedPeopleAtRisk,
    };

    if (state) {
      state.impact = result;
      state.toolDurations.impact = Math.max(1, Date.now() - start);
    }

    return {
      districtId,
      districtName: district.name,
      vulnerablePopulation: district.vulnerablePopulation,
      openIncidentPeople,
      estimatedPeopleAtRisk,
      newsUrgencyBoost: newsSignal.newsUrgencyBoost,
      matchingHeadlinesCount: newsSignal.matchingHeadlinesCount,
      topHeadline: newsSignal.topHeadline ?? null,
      newsSummary: newsSignal.summary,
    };
  },
});

export const resourceAllocationTool = tool({
  name: 'resource_allocation_agent',
  description:
    'Agent 3: Runs the deterministic TypeScript allocation solver within depot stock bounds using weather severity, news urgency, and shelter demand.',
  inputSchema: z.object({
    districtId: z.string().min(1),
    temperatureC: z.number(),
    windSpeedKmh: z.number(),
    visibilityMeters: z.number(),
    openIncidentPeople: z.number().int().min(0),
    newsUrgencyBoost: z.number().int().min(0),
    matchingHeadlinesCount: z.number().int().min(0),
    topHeadline: z.string().optional(),
  }),
  callback: async (input, context) => {
    const start = Date.now();
    const state = getPipelineState(context?.invocationState);
    const repo = getRepository();
    const district = state?.district ?? (await repo.getDistrictById(input.districtId));
    if (!district) {
      throw new Error(`District not found: ${input.districtId}`);
    }

    const [allFacilities, sameStateDistricts] = await Promise.all([
      repo.listShelters(),
      repo.listDistrictsByState(district.state),
    ]);
    const sameStateIds = new Set(sameStateDistricts.map((d) => d.districtId));
    const hasInStateDepot = allFacilities.some(
      (f) => f.kind === 'depot' && sameStateIds.has(f.districtId) && f.blanketsAvailable > 0
    );
    const facilities = hasInStateDepot
      ? allFacilities.filter((f) => sameStateIds.has(f.districtId))
      : allFacilities;
    const allocations = calculateOptimalAllocation(
      input.districtId,
      facilities,
      input.openIncidentPeople,
      {
        temperatureC: input.temperatureC,
        windSpeedKmh: input.windSpeedKmh,
        visibilityMeters: input.visibilityMeters,
        normalMinTempC: district.normalMinTempC,
      },
      {
        newsUrgencyBoost: input.newsUrgencyBoost,
        matchingHeadlinesCount: input.matchingHeadlinesCount,
        topHeadline: input.topHeadline,
      }
    );

    const totalBlankets = allocations.reduce((s, a) => s + a.blankets, 0);
    const totalFood = allocations.reduce((s, a) => s + a.foodPackets, 0);
    const totalVolunteers = allocations.reduce((s, a) => s + a.volunteersAssigned, 0);

    const result: AllocationToolOutput = {
      facilities,
      allocations,
      totalBlankets,
      totalFood,
      totalVolunteers,
    };

    if (state) {
      state.allocation = result;
      state.toolDurations.resource = Math.max(1, Date.now() - start);
    }

    return {
      districtId: input.districtId,
      totalBlankets,
      totalFood,
      totalVolunteers,
      depotName: allocations[0]?.fromDepotName ?? 'Regional Logistics Hub',
      allocationsCount: allocations.length,
    };
  },
});

export const winteropsStrandsTools = [
  weatherMonitoringTool,
  impactAssessmentTool,
  resourceAllocationTool,
];

export interface StateDistrictWeatherSnapshot {
  districtId: string;
  districtName: string;
  normalMinTempC: number;
  vulnerablePopulation: number;
  currentWeather: CurrentWeatherData;
  hourlyForecast: HourlyForecastItem[];
  riskLevel: string;
  hazardTriggered: boolean;
  hazardType: string | null;
  hazardSummary: string;
  liveFetched: boolean;
}

export interface StatePipelineInvocationState extends Record<string, unknown> {
  stateId: string;
  stateName: string;
  simulateColdWave: boolean;
  districts: DistrictRecord[];
  weather?: {
    districtSnapshots: StateDistrictWeatherSnapshot[];
    primaryDistrict: StateDistrictWeatherSnapshot;
    weatherSource: 'open-meteo' | 'cached';
  };
  impact?: {
    newsSignal: CurrentsNewsSignal;
    openIncidentsByDistrict: Record<string, number>;
    totalOpenIncidentPeople: number;
    estimatedPeopleAtRisk: number;
  };
  allocation?: AllocationToolOutput;
  toolDurations: Record<string, number>;
}

export const stateWeatherMonitoringTool = tool({
  name: 'state_weather_monitoring_agent',
  description:
    'State Agent 1: Fetches live Open-Meteo weather across every district in the selected Indian state and evaluates cold-wave/fog thresholds.',
  inputSchema: z.object({
    stateId: z.string().min(1),
    simulateColdWave: z.boolean().default(false),
  }),
  callback: async ({ simulateColdWave }, context) => {
    const start = Date.now();
    const state = context?.invocationState as StatePipelineInvocationState | undefined;
    if (!state || state.districts.length === 0) {
      throw new Error('State districts not loaded in invocationState');
    }

    const now = new Date().toISOString();
    let liveHits = 0;

    const snapshots: StateDistrictWeatherSnapshot[] = await Promise.all(
      state.districts.map(async (d) => {
        const live = await fetchOpenMeteoWeather(d.coordinates.lat, d.coordinates.lng);
        if (live) liveHits++;
        const base = live ?? d.currentWeather;
        const evalResult = evaluateHazardThresholds(
          base.temperatureC,
          base.windSpeedKmh,
          base.visibilityMeters,
          d.normalMinTempC
        );

        return {
          districtId: d.districtId,
          districtName: d.name,
          normalMinTempC: d.normalMinTempC,
          vulnerablePopulation: d.vulnerablePopulation,
          currentWeather: {
            temperatureC: base.temperatureC,
            feelsLikeC: base.feelsLikeC,
            windSpeedKmh: base.windSpeedKmh,
            humidityPct: base.humidityPct,
            visibilityMeters: base.visibilityMeters,
            condition: base.condition,
            updatedAt: base.updatedAt ?? now,
          },
          hourlyForecast: live ? live.hourlyForecast : d.hourlyForecast,
          riskLevel: evalResult.riskLevel,
          hazardTriggered: evalResult.hazardTriggered,
          hazardType: evalResult.hazardType,
          hazardSummary: evalResult.summary,
          liveFetched: Boolean(live),
        };
      })
    );

    // Identify the coldest / highest-risk district in the state
    snapshots.sort((a, b) => a.currentWeather.temperatureC - b.currentWeather.temperatureC);
    const coldest = snapshots[0];

    if (simulateColdWave && coldest) {
      const simTemp = Number(Math.min(1.2, coldest.currentWeather.temperatureC - 3.5).toFixed(1));
      const simWind = coldest.currentWeather.windSpeedKmh + 8;
      const simVis = Math.max(90, coldest.currentWeather.visibilityMeters - 120);
      coldest.currentWeather = {
        ...coldest.currentWeather,
        temperatureC: simTemp,
        feelsLikeC: Number((simTemp - 4.1).toFixed(1)),
        windSpeedKmh: simWind,
        visibilityMeters: simVis,
        condition: 'Simulated Severe Cold Wave',
        updatedAt: now,
      };
      coldest.riskLevel = 'critical';
      coldest.hazardTriggered = true;
      coldest.hazardType = 'cold_wave';
      coldest.hazardSummary = `SIMULATED STATE COLD WAVE (${coldest.districtName}): Temp plunged to ${simTemp}°C with ${simWind} km/h wind chill.`;
    }

    const weatherSource: 'open-meteo' | 'cached' = liveHits > 0 ? 'open-meteo' : 'cached';
    state.weather = {
      districtSnapshots: snapshots,
      primaryDistrict: coldest,
      weatherSource,
    };
    state.toolDurations.weather = Math.max(1, Date.now() - start);

    return {
      stateName: state.stateName,
      districtsScanned: snapshots.length,
      liveOpenMeteoCount: liveHits,
      coldestDistrict: coldest.districtName,
      coldestTempC: coldest.currentWeather.temperatureC,
      hazardsTriggered: snapshots.filter((s) => s.hazardTriggered).length,
    };
  },
});

export const stateImpactAssessmentTool = tool({
  name: 'state_impact_assessment_agent',
  description:
    'State Agent 2: Fetches localized Currents API winter news for the state and aggregates open incidents + vulnerable population across all districts.',
  inputSchema: z.object({
    stateName: z.string().min(1),
  }),
  callback: async ({ stateName }, context) => {
    const start = Date.now();
    const state = context?.invocationState as StatePipelineInvocationState | undefined;
    if (!state) {
      throw new Error('State context missing in invocationState');
    }

    const repo = getRepository();
    const districtNames = state.districts.map((d) => d.name.split(' (')[0]);

    const [newsSignal, incidentSums] = await Promise.all([
      fetchStateWinterNews(stateName, districtNames),
      Promise.all(
        state.districts.map(async (d) => ({
          districtId: d.districtId,
          total: await repo.getOpenIncidentPeopleSum(d.districtId),
        }))
      ),
    ]);

    const openIncidentsByDistrict: Record<string, number> = {};
    let totalOpenIncidentPeople = 0;
    for (const item of incidentSums) {
      openIncidentsByDistrict[item.districtId] = item.total;
      totalOpenIncidentPeople += item.total;
    }

    const totalVulnerable = state.districts.reduce((s, d) => s + d.vulnerablePopulation, 0);
    const estimatedPeopleAtRisk = Math.round(
      totalVulnerable * (0.025 + newsSignal.newsUrgencyBoost * 0.004) + totalOpenIncidentPeople
    );

    state.impact = {
      newsSignal,
      openIncidentsByDistrict,
      totalOpenIncidentPeople,
      estimatedPeopleAtRisk,
    };
    state.toolDurations.impact = Math.max(1, Date.now() - start);

    return {
      stateName,
      totalVulnerable,
      totalOpenIncidentPeople,
      estimatedPeopleAtRisk,
      newsUrgencyBoost: newsSignal.newsUrgencyBoost,
      matchingHeadlinesCount: newsSignal.matchingHeadlinesCount,
      topHeadline: newsSignal.topHeadline ?? null,
    };
  },
});

export const stateResourceAllocationTool = tool({
  name: 'state_resource_allocation_agent',
  description:
    'State Agent 3: Invokes the deterministic state-wide resource solver across all districts and depots in the selected state.',
  inputSchema: z.object({
    stateId: z.string().min(1),
  }),
  callback: async (_input, context) => {
    const start = Date.now();
    const state = context?.invocationState as StatePipelineInvocationState | undefined;
    if (!state || !state.weather || !state.impact) {
      throw new Error('Weather and impact outputs must exist before running state allocation');
    }

    const repo = getRepository();
    const allFacilities = await repo.listShelters();
    const stateDistrictIds = new Set(state.districts.map((d) => d.districtId));
    const inStateFacilities = allFacilities.filter((f) => stateDistrictIds.has(f.districtId));
    const hasInStateDepot = inStateFacilities.some(
      (f) => f.kind === 'depot' && f.blanketsAvailable > 0
    );
    const stateFacilities = hasInStateDepot
      ? inStateFacilities
      : allFacilities.filter((f) => stateDistrictIds.has(f.districtId) || f.kind === 'depot');

    const solverInputs: StateDistrictAllocationInput[] = state.weather.districtSnapshots.map((s) => ({
      districtId: s.districtId,
      districtName: s.districtName,
      openIncidentPeopleAffected: state.impact?.openIncidentsByDistrict[s.districtId] ?? 0,
      weather: {
        temperatureC: s.currentWeather.temperatureC,
        windSpeedKmh: s.currentWeather.windSpeedKmh,
        visibilityMeters: s.currentWeather.visibilityMeters,
        normalMinTempC: s.normalMinTempC,
      },
    }));

    const allocations = calculateStateAllocation(solverInputs, stateFacilities, {
      newsUrgencyBoost: state.impact.newsSignal.newsUrgencyBoost,
      matchingHeadlinesCount: state.impact.newsSignal.matchingHeadlinesCount,
      topHeadline: state.impact.newsSignal.topHeadline,
    });

    const totalBlankets = allocations.reduce((s, a) => s + a.blankets, 0);
    const totalFood = allocations.reduce((s, a) => s + a.foodPackets, 0);
    const totalVolunteers = allocations.reduce((s, a) => s + a.volunteersAssigned, 0);

    state.allocation = {
      facilities: stateFacilities,
      allocations,
      totalBlankets,
      totalFood,
      totalVolunteers,
    };
    state.toolDurations.resource = Math.max(1, Date.now() - start);

    return {
      stateName: state.stateName,
      allocationsCount: allocations.length,
      totalBlankets,
      totalFood,
      totalVolunteers,
      depotName: allocations[0]?.fromDepotName ?? `${state.stateName} State Relief Depot`,
    };
  },
});

export const winteropsStateStrandsTools = [
  stateWeatherMonitoringTool,
  stateImpactAssessmentTool,
  stateResourceAllocationTool,
];
