import crypto from 'node:crypto';
import { Agent } from '@strands-agents/sdk';
import {
  createBedrockStrandsModel,
  shouldUseBedrockModel,
  WinterOpsStateStrandsModel,
  WinterOpsStrandsModel,
} from '../agents/winteropsModel.js';
import {
  type PipelineInvocationState,
  type StatePipelineInvocationState,
  winteropsStateStrandsTools,
  winteropsStrandsTools,
} from '../agents/winteropsTools.js';
import { getRepository, type HazardRecord } from '../db/repository.js';
import { ensureStateHydrated } from './indiaStateService.js';
import { monitorFourAgents } from './supervisorAgent.js';

const STRANDS_SYSTEM_PROMPT =
  'You are the WinterOps Response Planning Agent built on Strands Agents SDK. ' +
  'Always execute weather_monitoring_agent and impact_assessment_agent first, then pass their exact outputs ' +
  'into resource_allocation_agent (never compute supply quantities yourself). ' +
  'Finally, write a concise 1-2 sentence executive commander briefing preserving all numbers returned by the tools.';

async function invokeStrandsPipeline(
  districtId: string,
  districtName: string,
  state: PipelineInvocationState
): Promise<{ briefingText: string; provider: 'bedrock' | 'gemini' | 'grok' | 'deterministic' }> {
  const prompt =
    `Run the severe winter emergency pipeline for districtId="${districtId}" (${districtName} District). ` +
    `Call weather_monitoring_agent, impact_assessment_agent, and resource_allocation_agent, then provide the commander briefing.`;

  if (shouldUseBedrockModel()) {
    try {
      const bedrockAgent = new Agent({
        name: 'WinterOps Strands Pipeline',
        model: createBedrockStrandsModel(),
        systemPrompt: STRANDS_SYSTEM_PROMPT,
        tools: winteropsStrandsTools,
        printer: false,
      });
      const result = await bedrockAgent.invoke(prompt, { invocationState: state });
      const text = result.toString().trim();
      if (state.weather && state.impact && state.allocation && text.length > 0) {
        return { briefingText: text, provider: 'bedrock' };
      }
    } catch (err) {
      console.warn(
        '[PipelineService] Bedrock Strands invocation failed, falling back to WinterOpsStrandsModel:',
        err instanceof Error ? err.message : err
      );
    }
  }

  // Fallback / local model inside the Strands Agent loop
  state.weather = undefined;
  state.impact = undefined;
  state.allocation = undefined;
  state.toolDurations = {};

  const fallbackModel = new WinterOpsStrandsModel({ districtId, districtName });
  const localAgent = new Agent({
    name: 'WinterOps Strands Pipeline',
    model: fallbackModel,
    systemPrompt: STRANDS_SYSTEM_PROMPT,
    tools: winteropsStrandsTools,
    printer: false,
  });

  const result = await localAgent.invoke(prompt, { invocationState: state });
  return {
    briefingText: result.toString().trim(),
    provider: fallbackModel.lastProvider,
  };
}

export async function runColdWavePipeline(districtId: string) {
  const repo = getRepository();
  const district = await repo.getDistrictById(districtId);

  if (!district) {
    throw new Error(`District not found: ${districtId}`);
  }

  const state: PipelineInvocationState = {
    districtId,
    district,
    toolDurations: {},
  };

  const responseStart = Date.now();
  const { briefingText, provider } = await invokeStrandsPipeline(
    districtId,
    district.name,
    state
  );
  const responseMs = Math.max(1, Date.now() - responseStart);

  if (!state.weather || !state.impact || !state.allocation) {
    throw new Error(`Strands pipeline did not complete all tools for district: ${districtId}`);
  }

  const {
    baseWeather,
    simulatedTemp,
    simulatedWind,
    simulatedVisibility,
    weatherSource,
  } = state.weather;
  const { newsSignal, openIncidentPeople, estimatedPeopleAtRisk } = state.impact;
  const {
    facilities,
    allocations,
    totalBlankets,
    totalFood,
    totalVolunteers,
  } = state.allocation;

  const now = new Date().toISOString();
  const hazardId = `hz-${crypto.randomUUID().slice(0, 6)}`;
  const planId = `plan-${crypto.randomUUID().slice(0, 6)}`;

  const actionSteps = [
    {
      stepOrder: 1,
      targetTeam: allocations[0]?.fromDepotName ?? 'Regional Logistics Hub',
      actionDescription: `Stage ${totalBlankets} thermal blankets and ${totalFood} hot meal kits for dispatch.`,
      deadlineMinutes: 20,
    },
    {
      stepOrder: 2,
      targetTeam: `${district.name} Field Volunteers`,
      actionDescription: `Deploy ${totalVolunteers} volunteers for street outreach and shelter intake.`,
      deadlineMinutes: 40,
    },
  ];

  const weatherMs = state.toolDurations.weather ?? 100;
  const impactMs = state.toolDurations.impact ?? 100;
  const resourceMs = state.toolDurations.resource ?? 25;

  const agentTrace = [
    {
      agentName: 'Weather Monitoring Agent',
      role: 'Strands Tool: Live Open-Meteo + Threshold Evaluator',
      summary: `Live base ${baseWeather.temperatureC}°C (${weatherSource}) simulated to ${simulatedTemp}°C (wind ${simulatedWind} km/h, vis ${simulatedVisibility}m); breached <=4°C threshold.`,
      durationMs: weatherMs,
    },
    {
      agentName: 'Impact Assessment Agent',
      role: 'Strands Tool: Vulnerability, Incidents & Currents API Analyzer',
      summary: `${newsSignal.summary} Combined with ${district.vulnerablePopulation.toLocaleString()} vulnerable residents and ${openIncidentPeople} open incident casualties.`,
      durationMs: impactMs,
    },
    {
      agentName: 'Resource Allocation Agent',
      role: 'Strands Tool: Combined Weather + Currents Deterministic Solver',
      summary: `Allocated ${totalBlankets} blankets, ${totalFood} food kits, and ${totalVolunteers} volunteers using live weather severity + Currents urgency (+${newsSignal.newsUrgencyBoost}).`,
      durationMs: resourceMs,
    },
    {
      agentName: 'Response Planning Agent',
      role: 'Strands Agents SDK Briefing Synthesizer',
      summary: `Compiled ${planId} via Strands Agent (${provider}) in AWAITING_APPROVAL state pending human commander authorization.`,
      durationMs: responseMs,
    },
  ];

  const hazardSummary = `SIMULATED COLD WAVE: Temp plunged to ${simulatedTemp}°C with severe wind chill.`;

  // Central Supervisor Agent monitors all 4 agents + Human-in-the-Loop guardrail
  const supervisorReport = monitorFourAgents({
    planStatus: 'AWAITING_APPROVAL',
    temperatureC: simulatedTemp,
    visibilityMeters: simulatedVisibility,
    estimatedPeopleAtRisk,
    allocations,
    facilities,
    actionStepsCount: actionSteps.length,
    prioritySummary: briefingText,
    agentDurations: {
      weatherMs,
      impactMs,
      resourceMs,
      responseMs,
    },
    weatherSource,
    newsSource: newsSignal.source,
  });

  const updatedWeather = {
    temperatureC: simulatedTemp,
    feelsLikeC: Number((simulatedTemp - 4.1).toFixed(1)),
    windSpeedKmh: simulatedWind,
    humidityPct: baseWeather.humidityPct,
    visibilityMeters: simulatedVisibility,
    condition: 'Simulated Severe Cold Wave',
    updatedAt: now,
  };

  const hazard = {
    id: hazardId,
    districtId,
    districtName: district.name,
    hazardType: 'cold_wave',
    severity: 'critical',
    temperatureC: simulatedTemp,
    windSpeedKmh: simulatedWind,
    visibilityMeters: simulatedVisibility,
    summary: hazardSummary,
    detectedAt: now,
  };

  const plan = {
    planId,
    triggerHazardId: hazardId,
    districtId,
    districtName: district.name,
    status: 'AWAITING_APPROVAL',
    prioritySummary: briefingText,
    estimatedPeopleAtRisk,
    allocations,
    actionSteps,
    agentTrace,
    supervisorReport,
    snsDispatched: false,
    createdAt: now,
  };

  await repo.saveSimulationResult({
    districtId,
    currentWeather: updatedWeather,
    riskLevel: 'critical',
    hazard,
    plan,
  });

  return {
    hazard,
    plan: {
      planId,
      triggerHazardId: hazardId,
      districtId,
      districtName: district.name,
      status: 'AWAITING_APPROVAL',
      prioritySummary: briefingText,
      estimatedPeopleAtRisk,
      allocations,
      actionSteps,
      agentTrace,
      supervisorReport,
      createdAt: now,
    },
    newsSignal,
  };
}

const STATE_STRANDS_SYSTEM_PROMPT =
  'You are the WinterOps All-India State Response Planning Agent built on Strands Agents SDK. ' +
  'Execute state_weather_monitoring_agent and state_impact_assessment_agent first, then run ' +
  'state_resource_allocation_agent (never compute supply quantities yourself). ' +
  'Finally write a concise 1-2 sentence State Emergency Commander briefing preserving exact numbers.';

async function invokeStateStrandsPipeline(
  stateId: string,
  stateName: string,
  simulateColdWave: boolean,
  invocationState: StatePipelineInvocationState
): Promise<{ briefingText: string; provider: 'bedrock' | 'gemini' | 'grok' | 'deterministic' }> {
  const prompt =
    `Run the state-wide winter emergency pipeline for ${stateName} (stateId="${stateId}", simulateColdWave=${simulateColdWave}). ` +
    `Scan all districts, assess localized news + incidents, run the deterministic state allocator, and output the commander briefing.`;

  if (shouldUseBedrockModel()) {
    try {
      const bedrockAgent = new Agent({
        name: 'WinterOps State Strands Pipeline',
        model: createBedrockStrandsModel(),
        systemPrompt: STATE_STRANDS_SYSTEM_PROMPT,
        tools: winteropsStateStrandsTools,
        printer: false,
      });
      const result = await bedrockAgent.invoke(prompt, { invocationState });
      const text = result.toString().trim();
      if (
        invocationState.weather &&
        invocationState.impact &&
        invocationState.allocation &&
        text.length > 0
      ) {
        return { briefingText: text, provider: 'bedrock' };
      }
    } catch (err) {
      console.warn(
        '[PipelineService] Bedrock state Strands invocation failed, falling back:',
        err instanceof Error ? err.message : err
      );
    }
  }

  invocationState.weather = undefined;
  invocationState.impact = undefined;
  invocationState.allocation = undefined;
  invocationState.toolDurations = {};

  const fallbackModel = new WinterOpsStateStrandsModel({
    stateId,
    stateName,
    simulateColdWave,
  });
  const localAgent = new Agent({
    name: 'WinterOps State Strands Pipeline',
    model: fallbackModel,
    systemPrompt: STATE_STRANDS_SYSTEM_PROMPT,
    tools: winteropsStateStrandsTools,
    printer: false,
  });
  const result = await localAgent.invoke(prompt, { invocationState });
  return {
    briefingText: result.toString().trim(),
    provider: fallbackModel.lastProvider,
  };
}

/**
 * State-First Pan-India Pipeline:
 * 1. Hydrates all districts & depots/shelters for the selected Indian State/UT
 * 2. Fetches live Open-Meteo weather across every district in that state
 * 3. Fetches localized Currents API news & open incidents for that state
 * 4. Runs the deterministic multi-district state allocation solver via Strands Agents SDK
 * 5. Audits via Central Supervisor Agent and persists in AWAITING_APPROVAL state
 */
export async function runStateWinterPipeline(
  stateIdOrName: string,
  simulateColdWave = false
) {
  const { state, districts } = await ensureStateHydrated(stateIdOrName);
  const repo = getRepository();

  const invocationState: StatePipelineInvocationState = {
    stateId: state.stateId,
    stateName: state.name,
    simulateColdWave,
    districts,
    toolDurations: {},
  };

  const responseStart = Date.now();
  const { briefingText, provider } = await invokeStateStrandsPipeline(
    state.stateId,
    state.name,
    simulateColdWave,
    invocationState
  );
  const responseMs = Math.max(1, Date.now() - responseStart);

  if (!invocationState.weather || !invocationState.impact || !invocationState.allocation) {
    throw new Error(`State Strands pipeline did not complete all tools for ${state.name}`);
  }

  const { districtSnapshots, primaryDistrict, weatherSource } = invocationState.weather;
  const { newsSignal, totalOpenIncidentPeople, estimatedPeopleAtRisk } = invocationState.impact;
  const { facilities, allocations, totalBlankets, totalFood, totalVolunteers } =
    invocationState.allocation;

  const now = new Date().toISOString();
  const planId = `plan-${crypto.randomUUID().slice(0, 6)}`;

  const hazards: HazardRecord[] = districtSnapshots
    .filter((s) => s.hazardTriggered)
    .map((s) => ({
      id: `hz-${crypto.randomUUID().slice(0, 6)}`,
      districtId: s.districtId,
      districtName: s.districtName,
      hazardType: s.hazardType ?? 'cold_wave',
      severity: s.riskLevel,
      temperatureC: s.currentWeather.temperatureC,
      windSpeedKmh: s.currentWeather.windSpeedKmh,
      visibilityMeters: s.currentWeather.visibilityMeters,
      summary: s.hazardSummary,
      detectedAt: now,
    }));

  // Ensure at least one hazard anchor exists for the state plan when triggered manually
  if (hazards.length === 0) {
    hazards.push({
      id: `hz-${crypto.randomUUID().slice(0, 6)}`,
      districtId: primaryDistrict.districtId,
      districtName: primaryDistrict.districtName,
      hazardType: 'cold_wave',
      severity: primaryDistrict.riskLevel === 'low' ? 'medium' : primaryDistrict.riskLevel,
      temperatureC: primaryDistrict.currentWeather.temperatureC,
      windSpeedKmh: primaryDistrict.currentWeather.windSpeedKmh,
      visibilityMeters: primaryDistrict.currentWeather.visibilityMeters,
      summary: `${state.name} preventive cold-weather watch led by ${primaryDistrict.districtName} (${primaryDistrict.currentWeather.temperatureC}°C).`,
      detectedAt: now,
    });
  }

  const triggerHazardId = hazards[0].id;
  const affectedDistrictCount = new Set(allocations.map((a) => a.toDistrictId)).size;

  const actionSteps = [
    {
      stepOrder: 1,
      targetTeam: allocations[0]?.fromDepotName ?? state.depotName,
      actionDescription: `Stage ${totalBlankets} blankets and ${totalFood} meal packets for ${affectedDistrictCount || 1} priority district(s) across ${state.name}.`,
      deadlineMinutes: 25,
    },
    {
      stepOrder: 2,
      targetTeam: `${state.name} State & District Field Teams`,
      actionDescription: `Deploy ${totalVolunteers} volunteers led by ${primaryDistrict.districtName} (${primaryDistrict.currentWeather.temperatureC}°C) shelter intake.`,
      deadlineMinutes: 45,
    },
  ];

  const weatherMs = invocationState.toolDurations.weather ?? 120;
  const impactMs = invocationState.toolDurations.impact ?? 110;
  const resourceMs = invocationState.toolDurations.resource ?? 30;

  const agentTrace = [
    {
      agentName: 'Weather Monitoring Agent',
      role: `Strands State Tool: ${districtSnapshots.length} Districts (${state.name})`,
      summary: `Scanned ${districtSnapshots.length} districts in ${state.name} (${weatherSource}); coldest is ${primaryDistrict.districtName} at ${primaryDistrict.currentWeather.temperatureC}°C; ${hazards.length} hazard(s) flagged.`,
      durationMs: weatherMs,
    },
    {
      agentName: 'Impact Assessment Agent',
      role: `Strands State Tool: Localized News + State Incidents`,
      summary: `${newsSignal.summary} Aggregated ${totalOpenIncidentPeople} open incident casualties across ${state.name}; estimated ${estimatedPeopleAtRisk.toLocaleString()} at risk.`,
      durationMs: impactMs,
    },
    {
      agentName: 'Resource Allocation Agent',
      role: 'Strands State Tool: Multi-District Deterministic Solver',
      summary: `Allocated ${totalBlankets} blankets, ${totalFood} meal packets, and ${totalVolunteers} volunteers across ${allocations.length} shelter(s) in ${state.name}.`,
      durationMs: resourceMs,
    },
    {
      agentName: 'Response Planning Agent',
      role: 'Strands Agents SDK State Briefing Synthesizer',
      summary: `Compiled ${state.name} state response plan ${planId} (${provider}) in AWAITING_APPROVAL pending commander authorization.`,
      durationMs: responseMs,
    },
  ];

  const supervisorReport = monitorFourAgents({
    planStatus: 'AWAITING_APPROVAL',
    temperatureC: primaryDistrict.currentWeather.temperatureC,
    visibilityMeters: primaryDistrict.currentWeather.visibilityMeters,
    estimatedPeopleAtRisk,
    allocations,
    facilities,
    actionStepsCount: actionSteps.length,
    prioritySummary: briefingText,
    agentDurations: {
      weatherMs,
      impactMs,
      resourceMs,
      responseMs,
    },
    weatherSource,
    newsSource: newsSignal.source,
  });

  const plan = {
    planId,
    triggerHazardId,
    districtId: primaryDistrict.districtId,
    districtName: `${state.name} (${primaryDistrict.districtName})`,
    status: 'AWAITING_APPROVAL',
    prioritySummary: briefingText,
    estimatedPeopleAtRisk,
    allocations,
    actionSteps,
    agentTrace,
    supervisorReport,
    snsDispatched: false,
    createdAt: now,
  };

  await repo.saveStateSimulationResult({
    districtUpdates: districtSnapshots.map((s) => ({
      districtId: s.districtId,
      currentWeather: s.currentWeather,
      hourlyForecast: s.hourlyForecast,
      riskLevel: s.riskLevel,
    })),
    hazards,
    plan,
  });

  return {
    state: {
      stateId: state.stateId,
      name: state.name,
      region: state.region,
      districtsAnalyzed: districtSnapshots.length,
    },
    hazards,
    plan: {
      planId,
      triggerHazardId,
      districtId: primaryDistrict.districtId,
      districtName: plan.districtName,
      status: 'AWAITING_APPROVAL',
      prioritySummary: briefingText,
      estimatedPeopleAtRisk,
      allocations,
      actionSteps,
      agentTrace,
      supervisorReport,
      createdAt: now,
    },
    newsSignal,
  };
}
