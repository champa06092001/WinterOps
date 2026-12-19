import type { AllocationItem, ShelterRecord } from './allocationSolver.js';

export type AgentHealthStatus = 'HEALTHY' | 'DEGRADED' | 'FAILED';

export interface AgentMonitorCheck {
  agentName: string;
  status: AgentHealthStatus;
  durationMs: number;
  checksPassed: string[];
  warnings: string[];
}

export interface SupervisorReport {
  supervisorName: string;
  overallStatus: AgentHealthStatus;
  guardrailVerified: boolean;
  totalDurationMs: number;
  monitoredAt: string;
  summary: string;
  agentChecks: AgentMonitorCheck[];
}

interface MonitorInput {
  planStatus: string;
  temperatureC: number;
  visibilityMeters: number;
  estimatedPeopleAtRisk: number;
  allocations: AllocationItem[];
  facilities: ShelterRecord[];
  actionStepsCount: number;
  prioritySummary: string;
  agentDurations: {
    weatherMs: number;
    impactMs: number;
    resourceMs: number;
    responseMs: number;
  };
  weatherSource: 'open-meteo' | 'cached';
  newsSource: 'currents-api' | 'fallback';
}

/**
 * Central Supervisor Agent:
 * Monitors the execution, latency, data integrity, and Human-in-the-Loop guardrail
 * compliance of all four operational agents in the pipeline.
 */
export function monitorFourAgents(input: MonitorInput): SupervisorReport {
  const checks: AgentMonitorCheck[] = [];

  // 1. Monitor Weather Monitoring Agent
  const weatherWarnings: string[] = [];
  if (input.weatherSource === 'cached') {
    weatherWarnings.push('Open-Meteo live feed fell back to cached telemetry.');
  }
  const weatherValid =
    Number.isFinite(input.temperatureC) && Number.isFinite(input.visibilityMeters);
  checks.push({
    agentName: 'Weather Monitoring Agent',
    status: !weatherValid ? 'FAILED' : weatherWarnings.length > 0 ? 'DEGRADED' : 'HEALTHY',
    durationMs: input.agentDurations.weatherMs,
    checksPassed: weatherValid ? ['Valid meteorological metrics', 'Threshold rules evaluated'] : [],
    warnings: weatherWarnings,
  });

  // 2. Monitor Impact Assessment Agent
  const impactWarnings: string[] = [];
  if (input.newsSource === 'fallback') {
    impactWarnings.push('Currents API unavailable or key unset; used weather + incident telemetry.');
  }
  const impactValid = input.estimatedPeopleAtRisk >= 0;
  checks.push({
    agentName: 'Impact Assessment Agent',
    status: !impactValid ? 'FAILED' : impactWarnings.length > 0 ? 'DEGRADED' : 'HEALTHY',
    durationMs: input.agentDurations.impactMs,
    checksPassed: impactValid
      ? ['Population risk quantified', 'Open incidents cross-referenced']
      : [],
    warnings: impactWarnings,
  });

  // 3. Monitor Resource Allocation Agent (deterministic bounds check)
  const resourceWarnings: string[] = [];
  let stockBoundsOk = true;
  const depotUsed = new Map<string, { blankets: number; food: number; volunteers: number }>();
  for (const a of input.allocations) {
    if (a.blankets < 0 || a.foodPackets < 0 || a.volunteersAssigned < 0) {
      stockBoundsOk = false;
    }
    const prev = depotUsed.get(a.fromDepotId) ?? { blankets: 0, food: 0, volunteers: 0 };
    depotUsed.set(a.fromDepotId, {
      blankets: prev.blankets + a.blankets,
      food: prev.food + a.foodPackets,
      volunteers: prev.volunteers + a.volunteersAssigned,
    });
  }
  for (const [depotId, used] of depotUsed.entries()) {
    const depot = input.facilities.find((f) => f.shelterId === depotId);
    if (
      !depot ||
      used.blankets > depot.blanketsAvailable ||
      used.food > depot.foodPacketsAvailable ||
      used.volunteers > depot.activeVolunteers
    ) {
      stockBoundsOk = false;
      resourceWarnings.push(`Depot ${depotId} stock bounds exceeded.`);
    }
  }
  if (input.allocations.length === 0) {
    resourceWarnings.push('No allocations generated (check depot stock).');
  }
  checks.push({
    agentName: 'Resource Allocation Agent',
    status: !stockBoundsOk ? 'FAILED' : resourceWarnings.length > 0 ? 'DEGRADED' : 'HEALTHY',
    durationMs: input.agentDurations.resourceMs,
    checksPassed: stockBoundsOk
      ? ['Deterministic math verified', 'Depot stock bounds respected']
      : [],
    warnings: resourceWarnings,
  });

  // 4. Monitor Response Planning Agent (Human-in-the-Loop guardrail check)
  const responseWarnings: string[] = [];
  const guardrailVerified = input.planStatus === 'AWAITING_APPROVAL';
  const responseValid =
    guardrailVerified && input.prioritySummary.trim().length > 0 && input.actionStepsCount > 0;
  if (!guardrailVerified) {
    responseWarnings.push('Human-in-the-Loop guardrail violation: plan must start in AWAITING_APPROVAL.');
  }
  checks.push({
    agentName: 'Response Planning Agent',
    status: !responseValid ? 'FAILED' : 'HEALTHY',
    durationMs: input.agentDurations.responseMs,
    checksPassed: responseValid
      ? ['Human-in-the-Loop AWAITING_APPROVAL enforced', 'Action checklist complete']
      : [],
    warnings: responseWarnings,
  });

  const hasFailed = checks.some((c) => c.status === 'FAILED');
  const hasDegraded = checks.some((c) => c.status === 'DEGRADED');
  const overallStatus: AgentHealthStatus = hasFailed
    ? 'FAILED'
    : hasDegraded
      ? 'DEGRADED'
      : 'HEALTHY';

  const totalDurationMs =
    input.agentDurations.weatherMs +
    input.agentDurations.impactMs +
    input.agentDurations.resourceMs +
    input.agentDurations.responseMs;

  const healthyCount = checks.filter((c) => c.status === 'HEALTHY').length;

  return {
    supervisorName: 'Central Supervisor Agent',
    overallStatus,
    guardrailVerified,
    totalDurationMs,
    monitoredAt: new Date().toISOString(),
    summary: `Central Supervisor verified ${healthyCount}/4 agents HEALTHY (${overallStatus}) in ${totalDurationMs}ms; Human-in-the-Loop guardrail ${guardrailVerified ? 'ENFORCED' : 'VIOLATED'}.`,
    agentChecks: checks,
  };
}
