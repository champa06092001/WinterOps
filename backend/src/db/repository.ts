import type {
  HazardType,
  IncidentStatus,
  PlanStatus,
  SeverityLevel,
  UrgentNeed,
} from '../schemas/winterops.js';
import type { AllocationItem, ShelterRecord } from '../services/allocationSolver.js';
import type { SupervisorReport } from '../services/supervisorAgent.js';

export interface HourlyForecastItem {
  time: string;
  temperatureC: number;
  visibilityMeters: number;
  humidityPct: number;
}

export interface CurrentWeatherData {
  temperatureC: number;
  feelsLikeC: number;
  windSpeedKmh: number;
  humidityPct: number;
  visibilityMeters: number;
  condition: string;
  updatedAt: string;
}

export interface DistrictRecord {
  districtId: string;
  name: string;
  state: string;
  coordinates: { lat: number; lng: number };
  population: number;
  vulnerablePopulation: number;
  normalMinTempC: number;
  currentWeather: CurrentWeatherData;
  hourlyForecast: HourlyForecastItem[];
  riskLevel: SeverityLevel | string;
}

export interface ShelterEntity extends ShelterRecord {
  coordinates: { lat: number; lng: number };
}

export interface HazardRecord {
  id: string;
  districtId: string;
  districtName: string;
  hazardType: HazardType | string;
  severity: SeverityLevel | string;
  temperatureC: number;
  windSpeedKmh: number;
  visibilityMeters: number;
  summary: string;
  detectedAt: string;
}

export interface IncidentRecord {
  reportId: string;
  districtId: string;
  coordinates: { lat: number; lng: number };
  reportedBy: 'citizen' | 'volunteer' | 'authority' | string;
  reporterName: string;
  locationNote: string;
  peopleAffected: number;
  urgentNeeds: UrgentNeed[] | string[];
  status: IncidentStatus | string;
  createdAt: string;
}

export interface PlanActionStep {
  stepOrder: number;
  targetTeam: string;
  actionDescription: string;
  deadlineMinutes: number;
}

export interface PlanAgentTraceItem {
  agentName: string;
  role: string;
  summary: string;
  durationMs: number;
}

export interface PlanRecord {
  planId: string;
  triggerHazardId: string;
  districtId: string;
  districtName: string;
  status: PlanStatus | string;
  prioritySummary: string;
  estimatedPeopleAtRisk: number;
  allocations: AllocationItem[];
  actionSteps: PlanActionStep[];
  agentTrace: PlanAgentTraceItem[];
  createdAt: string;
  approvedBy?: string;
  approvedAt?: string;
  rejectionReason?: string;
  snsDispatched: boolean;
  supervisorReport?: SupervisorReport;
}

export interface AlertLogRecord {
  alert_id: string;
  plan_id: string;
  channel: string;
  recipient: string;
  message: string;
  status: string;
  created_at: string;
}

export interface StockAdjustInput {
  shelterId: string;
  blanketsDelta: number;
  foodDelta: number;
  occupancyDelta: number;
  volunteersDelta: number;
}

export interface SaveSimulationInput {
  districtId: string;
  currentWeather: CurrentWeatherData;
  riskLevel: SeverityLevel | string;
  hazard: HazardRecord;
  plan: PlanRecord;
}

export interface SaveStateSimulationInput {
  districtUpdates: Array<{
    districtId: string;
    currentWeather: CurrentWeatherData;
    hourlyForecast?: HourlyForecastItem[];
    riskLevel: SeverityLevel | string;
  }>;
  hazards: HazardRecord[];
  plan: PlanRecord;
}

export type PlanMutationResult =
  | { ok: true; plan: PlanRecord }
  | { ok: false; reason: 'NOT_FOUND' | 'CONFLICT'; currentStatus?: string };

export type PlanCleanupScope = 'rejected' | 'completed' | 'all';

export interface PlanCleanupResult {
  deletedPlans: number;
  deletedHazards: number;
}

export interface SeedDistrictInput {
  districtId: string;
  name: string;
  state: string;
  lat: number;
  lng: number;
  population: number;
  vulnerablePopulation: number;
  normalMinTempC: number;
  currentWeather: CurrentWeatherData;
  hourlyForecast: HourlyForecastItem[];
  riskLevel: string;
}

export interface SeedShelterInput {
  shelterId: string;
  districtId: string;
  name: string;
  kind: 'shelter' | 'depot';
  lat: number;
  lng: number;
  capacity: number;
  currentOccupancy: number;
  blanketsAvailable: number;
  foodPacketsAvailable: number;
  activeVolunteers: number;
}

export interface SeedIncidentInput {
  reportId: string;
  districtId: string;
  lat: number;
  lng: number;
  reportedBy: string;
  reporterName: string;
  locationNote: string;
  peopleAffected: number;
  urgentNeeds: string[];
  status: string;
  createdAt: string;
}

export interface SeedPlanInput {
  planId: string;
  triggerHazardId: string;
  districtId: string;
  districtName: string;
  status: string;
  prioritySummary: string;
  estimatedPeopleAtRisk: number;
  allocations: AllocationItem[];
  actionSteps: PlanActionStep[];
  agentTrace: PlanAgentTraceItem[];
  createdAt: string;
  approvedBy: string | null;
  approvedAt: string | null;
  rejectionReason: string | null;
  snsDispatched: number;
}

export interface SeedDataPayload {
  districts: SeedDistrictInput[];
  shelters: SeedShelterInput[];
  hazards: HazardRecord[];
  incidents: SeedIncidentInput[];
  plans: SeedPlanInput[];
}

/**
 * Async persistence abstraction so routes and services remain agnostic of
 * SQLite (local/test) vs. Amazon DynamoDB (cloud).
 */
export interface WinterOpsRepository {
  readonly providerLabel: string;
  init(): Promise<void>;
  close(): Promise<void>;

  countDistricts(): Promise<number>;
  listDistricts(): Promise<DistrictRecord[]>;
  listDistrictsByState(stateName: string): Promise<DistrictRecord[]>;
  getDistrictById(districtId: string): Promise<DistrictRecord | null>;
  upsertDistrict(district: DistrictRecord): Promise<void>;
  updateDistrictWeather(
    districtId: string,
    currentWeather: CurrentWeatherData,
    hourlyForecast: HourlyForecastItem[],
    riskLevel: SeverityLevel | string
  ): Promise<void>;

  listShelters(): Promise<ShelterEntity[]>;
  upsertShelter(shelter: ShelterEntity): Promise<void>;
  adjustShelterStock(input: StockAdjustInput): Promise<ShelterEntity | null>;

  listHazards(): Promise<HazardRecord[]>;

  listIncidents(): Promise<IncidentRecord[]>;
  getOpenIncidentPeopleSum(districtId: string): Promise<number>;
  createIncident(incident: IncidentRecord): Promise<IncidentRecord>;
  updateIncidentStatus(reportId: string, status: IncidentStatus): Promise<IncidentRecord | null>;

  listPlans(): Promise<PlanRecord[]>;
  getPlanById(planId: string): Promise<PlanRecord | null>;
  getLatestSupervisedPlan(): Promise<PlanRecord | null>;
  saveSimulationResult(input: SaveSimulationInput): Promise<void>;
  saveStateSimulationResult(input: SaveStateSimulationInput): Promise<void>;
  approvePlanAndTransferStock(
    planId: string,
    approverName: string,
    approvedAt: string
  ): Promise<PlanMutationResult>;
  rejectPlan(planId: string, reason: string): Promise<PlanMutationResult>;
  deletePlan(planId: string): Promise<boolean>;
  cleanupPlans(scope: PlanCleanupScope, districtIds?: string[]): Promise<PlanCleanupResult>;

  insertAlertLog(log: AlertLogRecord): Promise<void>;
  listAlertLogs(limit?: number): Promise<AlertLogRecord[]>;

  seedData(payload: SeedDataPayload, forceReset: boolean): Promise<void>;
}

let activeRepository: WinterOpsRepository | null = null;

export function setRepository(repo: WinterOpsRepository): void {
  activeRepository = repo;
}

export function getRepository(): WinterOpsRepository {
  if (!activeRepository) {
    throw new Error('WinterOps repository has not been initialized. Call initDatabase() first.');
  }
  return activeRepository;
}
