export type HazardType = 'cold_wave' | 'dense_fog' | 'winter_storm';
export type SeverityLevel = 'low' | 'medium' | 'high' | 'critical';
export type UrgentNeed = 'blankets' | 'shelter' | 'food' | 'medical';
export type IncidentStatus = 'open' | 'assigned' | 'resolved';
export type PlanStatus = 'AWAITING_APPROVAL' | 'APPROVED' | 'REJECTED' | 'EXECUTED';

export interface Coordinates {
  lat: number;
  lng: number;
}

export interface HourlyWeatherPoint {
  time: string;
  temperatureC: number;
  visibilityMeters: number;
  humidityPct: number;
}

export interface District {
  districtId: string;
  name: string;
  state: string;
  coordinates: Coordinates;
  population: number;
  vulnerablePopulation: number;
  normalMinTempC: number;
  currentWeather: {
    temperatureC: number;
    feelsLikeC: number;
    windSpeedKmh: number;
    humidityPct: number;
    visibilityMeters: number;
    condition: string;
    updatedAt: string;
  };
  hourlyForecast: HourlyWeatherPoint[];
  riskLevel: SeverityLevel;
}

export interface HazardEvent {
  id: string;
  districtId: string;
  districtName: string;
  hazardType: HazardType;
  severity: SeverityLevel;
  temperatureC: number;
  windSpeedKmh: number;
  visibilityMeters: number;
  summary: string;
  detectedAt: string;
}

export interface Shelter {
  shelterId: string;
  districtId: string;
  name: string;
  kind: 'shelter' | 'depot';
  coordinates: Coordinates;
  capacity: number;
  currentOccupancy: number;
  blanketsAvailable: number;
  foodPacketsAvailable: number;
  activeVolunteers: number;
}

export interface IncidentReport {
  reportId: string;
  districtId: string;
  coordinates: Coordinates;
  reportedBy: 'citizen' | 'volunteer' | 'authority';
  reporterName: string;
  locationNote: string;
  peopleAffected: number;
  urgentNeeds: UrgentNeed[];
  status: IncidentStatus;
  createdAt: string;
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

export interface ActionStep {
  stepOrder: number;
  targetTeam: string;
  actionDescription: string;
  deadlineMinutes: number;
}

export interface AgentTrace {
  agentName: string;
  role: string;
  summary: string;
  durationMs: number;
}

export interface AgentMonitorCheck {
  agentName: string;
  status: 'HEALTHY' | 'DEGRADED' | 'FAILED';
  durationMs: number;
  checksPassed: string[];
  warnings: string[];
}

export interface SupervisorReport {
  supervisorName: string;
  overallStatus: 'HEALTHY' | 'DEGRADED' | 'FAILED';
  guardrailVerified: boolean;
  totalDurationMs: number;
  monitoredAt: string;
  summary: string;
  agentChecks: AgentMonitorCheck[];
}

export interface ResponsePlan {
  planId: string;
  triggerHazardId: string;
  districtId: string;
  districtName: string;
  status: PlanStatus;
  prioritySummary: string;
  estimatedPeopleAtRisk: number;
  allocations: AllocationItem[];
  actionSteps: ActionStep[];
  agentTrace: AgentTrace[];
  supervisorReport?: SupervisorReport;
  createdAt: string;
  approvedBy?: string;
  approvedAt?: string;
  rejectionReason?: string;
  snsDispatched?: boolean;
}

export interface IndiaStateSummary {
  stateId: string;
  name: string;
  kind: 'state' | 'ut';
  region: string;
  capital: string;
  center: Coordinates;
  defaultZoom: number;
  catalogDistrictCount: number;
  totalDistrictCount: number;
  allDistrictNames: string[];
  loadedDistrictCount: number;
  hydrated: boolean;
}

export interface StateNewsArticle {
  id: string;
  title: string;
  description: string;
  url: string;
  published: string;
}

export interface AlertLogEntry {
  alert_id: string;
  plan_id: string;
  channel: string;
  recipient: string;
  message: string;
  status: string;
  created_at: string;
}

export interface StateNewsSignal {
  districtName: string;
  matchingHeadlinesCount: number;
  newsUrgencyBoost: number;
  topHeadline?: string;
  articles: StateNewsArticle[];
  summary: string;
  source: 'currents-api' | 'fallback';
}

export type UserRole = 'admin' | 'volunteer' | 'user';

export interface AuthUser {
  userId: string;
  role: UserRole;
  name: string;
  phone?: string;
  email?: string;
  locationName?: string;
  stateName?: string;
  districtId?: string;
  lat?: number;
  lng?: number;
}

export interface OptimizedRouteResult {
  source: 'osrm' | 'haversine-fallback';
  distanceKm: number;
  durationMinutes: number;
  coordinates: Array<[number, number]>;
  from?: { name: string; lat: number; lng: number };
  to?: { name: string; lat: number; lng: number };
  steps: Array<{
    instruction: string;
    distanceMeters: number;
    durationSeconds: number;
    roadName: string;
  }>;
}

export interface UserDashboardData {
  location: {
    locationName: string;
    stateName: string;
    districtId: string;
    lat: number;
    lng: number;
  };
  weather: {
    temperatureC: number;
    feelsLikeC: number;
    windSpeedKmh: number;
    humidityPct: number;
    visibilityMeters: number;
    condition: string;
    updatedAt: string;
    source: string;
  };
  hazards: HazardEvent[];
  alerts: AlertLogEntry[];
  newsSignal: StateNewsSignal;
}
