import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  SEED_DISTRICTS,
  SEED_HAZARDS,
  SEED_INCIDENTS,
  SEED_PLANS,
  SEED_SHELTERS,
} from '../data/mockData';
import type {
  AlertLogEntry,
  AuthUser,
  District,
  HazardEvent,
  IncidentReport,
  IncidentStatus,
  IndiaStateSummary,
  ResponsePlan,
  Shelter,
  StateNewsSignal,
  UrgentNeed,
} from '../types/winterops';

const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:5000/api';

const FALLBACK_STATES: IndiaStateSummary[] = [
  {
    stateId: 'west-bengal',
    name: 'West Bengal',
    kind: 'state',
    region: 'East',
    capital: 'Kolkata',
    center: { lat: 25.2, lng: 87.7 },
    defaultZoom: 7,
    catalogDistrictCount: 5,
    totalDistrictCount: 24,
    allDistrictNames: [
      'Alipurduar',
      'Bankura',
      'Birbhum',
      'Cooch Behar',
      'Dakshin Dinajpur',
      'Darjeeling',
      'Hooghly',
      'Howrah',
      'Jalpaiguri',
      'Jhargram',
      'Kalimpong',
      'Kolkata',
      'Malda',
      'Murshidabad',
      'Nadia',
      'North 24 Parganas',
      'Paschim Bardhaman',
      'Paschim Medinipur',
      'Purba Bardhaman',
      'Purba Medinipur',
      'Purulia',
      'Siliguri',
      'South 24 Parganas',
      'Uttar Dinajpur',
    ],
    loadedDistrictCount: 5,
    hydrated: true,
  },
];

interface NewIncidentInput {
  districtId: string;
  reportedBy: 'citizen' | 'volunteer' | 'authority';
  reporterName: string;
  locationNote: string;
  peopleAffected: number;
  urgentNeeds: UrgentNeed[];
}

interface StockAdjustmentInput {
  shelterId: string;
  blanketsDelta: number;
  foodDelta: number;
  occupancyDelta: number;
  volunteersDelta: number;
}

interface WinterOpsContextValue {
  authUser: AuthUser | null;
  authToken: string | null;
  loginStaff: (
    role: 'admin' | 'volunteer',
    username: string,
    password: string
  ) => Promise<{ ok: boolean; error?: string }>;
  loginCitizen: (input: {
    name: string;
    phone?: string;
    email?: string;
    locationName?: string;
    lat?: number;
    lng?: number;
  }) => Promise<{ ok: boolean; error?: string }>;
  logout: () => void;
  states: IndiaStateSummary[];
  selectedStateId: string;
  selectedState: IndiaStateSummary;
  stateLoading: boolean;
  stateNewsSignal: StateNewsSignal | null;
  districts: District[];
  shelters: Shelter[];
  hazards: HazardEvent[];
  incidents: IncidentReport[];
  plans: ResponsePlan[];
  stateDistricts: District[];
  stateShelters: Shelter[];
  stateHazards: HazardEvent[];
  stateIncidents: IncidentReport[];
  statePlans: ResponsePlan[];
  alertLogs: AlertLogEntry[];
  apiConnected: boolean;
  backendDatabase: string | null;
  lastActionToast: string | null;
  clearToast: () => void;
  selectState: (stateId: string) => Promise<void>;
  runStatePipeline: (stateId: string, simulateColdWave?: boolean) => Promise<void>;
  addDistrictToState: (stateId: string, districtName: string) => Promise<District | null>;
  approvePlan: (planId: string, approverName?: string) => void;
  rejectPlan: (planId: string, reason?: string) => void;
  deletePlan: (planId: string) => Promise<void>;
  cleanupPlans: (scope: 'rejected' | 'completed' | 'all', stateOnly?: boolean) => Promise<void>;
  simulateColdWave: (districtId: string) => Promise<void>;
  submitIncident: (input: NewIncidentInput) => IncidentReport;
  updateIncidentStatus: (reportId: string, status: IncidentStatus) => void;
  adjustStock: (input: StockAdjustmentInput) => void;
  refreshLiveWeather: () => Promise<void>;
  resetDemoData: () => void;
}

const STORAGE_KEY = 'winterops_phase1_state_v1';
const STATE_STORAGE_KEY = 'winterops_selected_state_v1';
const AUTH_STORAGE_KEY = 'winterops_auth_v1';

interface StoredAuth {
  token: string;
  user: AuthUser;
}

function loadStoredAuth(): StoredAuth | null {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as StoredAuth;
      if (parsed.token && parsed.user?.role) return parsed;
    }
  } catch {
    // ignore
  }
  return null;
}

interface PersistedState {
  districts: District[];
  shelters: Shelter[];
  hazards: HazardEvent[];
  incidents: IncidentReport[];
  plans: ResponsePlan[];
}

function loadInitialState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PersistedState;
      if (parsed.districts?.length && parsed.shelters?.length) {
        return parsed;
      }
    }
  } catch {
    // Fallback to seed data if storage is unavailable or corrupted
  }
  return {
    districts: SEED_DISTRICTS,
    shelters: SEED_SHELTERS,
    hazards: SEED_HAZARDS,
    incidents: SEED_INCIDENTS,
    plans: SEED_PLANS,
  };
}

function loadInitialStateId(): string {
  try {
    return localStorage.getItem(STATE_STORAGE_KEY) ?? 'west-bengal';
  } catch {
    return 'west-bengal';
  }
}

const WinterOpsContext = createContext<WinterOpsContextValue | null>(null);

export const WinterOpsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authSession, setAuthSession] = useState<StoredAuth | null>(() => loadStoredAuth());
  const authUser = authSession?.user ?? null;
  const authToken = authSession?.token ?? null;

  const authHeaders = useCallback(
    (extra: Record<string, string> = {}): Record<string, string> => {
      if (authToken) {
        return { ...extra, Authorization: `Bearer ${authToken}` };
      }
      return extra;
    },
    [authToken]
  );

  const persistAuth = (next: StoredAuth | null) => {
    setAuthSession(next);
    try {
      if (next) {
        localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(next));
      } else {
        localStorage.removeItem(AUTH_STORAGE_KEY);
      }
    } catch {
      // ignore
    }
  };

  const loginStaff = async (
    role: 'admin' | 'volunteer',
    username: string,
    password: string
  ): Promise<{ ok: boolean; error?: string }> => {
    try {
      const res = await fetch(`${API_BASE}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role, username, password }),
      });
      const data = (await res.json()) as { token?: string; user?: AuthUser; error?: string };
      if (!res.ok || !data.token || !data.user) {
        return { ok: false, error: data.error ?? 'Invalid credentials' };
      }
      persistAuth({ token: data.token, user: data.user });
      return { ok: true };
    } catch {
      return { ok: false, error: 'Backend unreachable. Please ensure the server is running.' };
    }
  };

  const loginCitizen = async (input: {
    name: string;
    phone?: string;
    email?: string;
    locationName?: string;
    lat?: number;
    lng?: number;
  }): Promise<{ ok: boolean; error?: string }> => {
    try {
      const res = await fetch(`${API_BASE}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: 'user', ...input }),
      });
      const data = (await res.json()) as { token?: string; user?: AuthUser; error?: string };
      if (!res.ok || !data.token || !data.user) {
        return { ok: false, error: data.error ?? 'Could not sign in' };
      }
      persistAuth({ token: data.token, user: data.user });
      return { ok: true };
    } catch {
      return { ok: false, error: 'Backend unreachable. Please ensure the server is running.' };
    }
  };

  const logout = () => {
    persistAuth(null);
  };

  const [state, setState] = useState<PersistedState>(loadInitialState);
  const [states, setStates] = useState<IndiaStateSummary[]>(FALLBACK_STATES);
  const [selectedStateId, setSelectedStateId] = useState<string>(loadInitialStateId);
  const [stateLoading, setStateLoading] = useState(false);
  const [stateNewsSignal, setStateNewsSignal] = useState<StateNewsSignal | null>(null);
  const [alertLogs, setAlertLogs] = useState<AlertLogEntry[]>([]);
  const [apiConnected, setApiConnected] = useState(false);
  const [backendDatabase, setBackendDatabase] = useState<string | null>(null);
  const [lastActionToast, setLastActionToast] = useState<string | null>(null);

  const syncFromBackend = useCallback(async () => {
    try {
      const [dRes, sRes, hRes, iRes, pRes, healthRes, statesRes, alertsRes] = await Promise.all([
        fetch(`${API_BASE}/districts`),
        fetch(`${API_BASE}/resources`),
        fetch(`${API_BASE}/hazards`),
        fetch(`${API_BASE}/incidents`),
        fetch(`${API_BASE}/plans`),
        fetch(`${API_BASE}/health`),
        fetch(`${API_BASE}/states`),
        fetch(`${API_BASE}/alerts`),
      ]);
      if (!dRes.ok || !sRes.ok || !hRes.ok || !iRes.ok || !pRes.ok) return;

      const [districts, shelters, hazards, incidents, plans] = await Promise.all([
        dRes.json() as Promise<District[]>,
        sRes.json() as Promise<Shelter[]>,
        hRes.json() as Promise<HazardEvent[]>,
        iRes.json() as Promise<IncidentReport[]>,
        pRes.json() as Promise<ResponsePlan[]>,
      ]);

      if (healthRes.ok) {
        const health = (await healthRes.json()) as { database?: string };
        setBackendDatabase(health.database ?? null);
      }

      if (statesRes.ok) {
        const stateList = (await statesRes.json()) as IndiaStateSummary[];
        if (stateList.length > 0) setStates(stateList);
      }

      if (alertsRes.ok) {
        const logs = (await alertsRes.json()) as AlertLogEntry[];
        setAlertLogs(logs);
      }

      setState({ districts, shelters, hazards, incidents, plans });
      setApiConnected(true);
    } catch {
      setApiConnected(false);
      setBackendDatabase(null);
    }
  }, []);

  const selectState = useCallback(
    async (nextStateId: string) => {
      setSelectedStateId(nextStateId);
      try {
        localStorage.setItem(STATE_STORAGE_KEY, nextStateId);
      } catch {
        // Ignore storage errors
      }

      setStateLoading(true);
      try {
        const res = await fetch(`${API_BASE}/states/${encodeURIComponent(nextStateId)}/activate`, {
          method: 'POST',
        });
        if (res.ok) {
          const data = (await res.json()) as {
            state?: { name: string };
            districts?: District[];
            newsSignal?: StateNewsSignal;
          };
          if (data.newsSignal) setStateNewsSignal(data.newsSignal);
          await syncFromBackend();
          setLastActionToast(
            `Loaded ${data.state?.name ?? nextStateId}: ${data.districts?.length ?? 0} district(s) synced with live weather & localized news.`
          );
        }
      } catch {
        setLastActionToast('Backend offline — unable to activate another state.');
      } finally {
        setStateLoading(false);
      }
    },
    [syncFromBackend]
  );

  useEffect(() => {
    void (async () => {
      await syncFromBackend();
      // Ensure persisted state is hydrated if user previously chose a different Indian state
      const initialId = loadInitialStateId();
      if (initialId !== 'west-bengal') {
        await selectState(initialId);
      }
    })();
  }, [syncFromBackend, selectState]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }, [state]);

  const selectedState = useMemo(
    () => states.find((s) => s.stateId === selectedStateId) ?? states[0] ?? FALLBACK_STATES[0],
    [states, selectedStateId]
  );

  // State-scoped slices across the selected Indian State / UT
  const stateDistricts = useMemo(() => {
    const target = selectedState.name.trim().toLowerCase();
    const matches = state.districts.filter((d) => d.state.trim().toLowerCase() === target);
    return matches.length > 0 ? matches : state.districts;
  }, [state.districts, selectedState.name]);

  const stateDistrictIds = useMemo(
    () => new Set(stateDistricts.map((d) => d.districtId)),
    [stateDistricts]
  );

  const stateShelters = useMemo(
    () => state.shelters.filter((s) => stateDistrictIds.has(s.districtId)),
    [state.shelters, stateDistrictIds]
  );

  const stateHazards = useMemo(
    () => state.hazards.filter((h) => stateDistrictIds.has(h.districtId)),
    [state.hazards, stateDistrictIds]
  );

  const stateIncidents = useMemo(
    () => state.incidents.filter((i) => stateDistrictIds.has(i.districtId)),
    [state.incidents, stateDistrictIds]
  );

  const statePlans = useMemo(() => {
    const stateLower = selectedState.name.toLowerCase();
    return state.plans.filter(
      (p) =>
        stateDistrictIds.has(p.districtId) || p.districtName.toLowerCase().startsWith(stateLower)
    );
  }, [state.plans, stateDistrictIds, selectedState.name]);

  const clearToast = () => setLastActionToast(null);

  const runStatePipeline = async (stateId: string, simulateColdWaveFlag = false) => {
    const targetState = states.find((s) => s.stateId === stateId) ?? selectedState;
    if (stateLoading) return;
    if (!apiConnected) {
      const targetDistrict = stateDistricts[0];
      if (targetDistrict) await simulateColdWave(targetDistrict.districtId);
      return;
    }

    setStateLoading(true);
    setLastActionToast(
      `Running State-Level Strands Agents pipeline across all districts of ${targetState.name}...`
    );
    try {
      const res = await fetch(`${API_BASE}/states/${encodeURIComponent(stateId)}/pipeline`, {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ simulateColdWave: simulateColdWaveFlag }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          plan?: { planId: string };
          newsSignal?: StateNewsSignal;
          state?: { districtsAnalyzed: number };
        };
        if (data.newsSignal) setStateNewsSignal(data.newsSignal);
        await syncFromBackend();
        setLastActionToast(
          `Strands planned ${targetState.name} (${data.state?.districtsAnalyzed ?? stateDistricts.length} districts): ${data.plan?.planId ?? ''} awaiting approval.`
        );
      } else {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string };
        setLastActionToast(errBody.error ?? `State pipeline failed for ${targetState.name}.`);
      }
    } catch {
      setLastActionToast(`Network error running Strands pipeline for ${targetState.name}.`);
    } finally {
      setStateLoading(false);
    }
  };

  const addDistrictToState = async (
    stateId: string,
    districtName: string
  ): Promise<District | null> => {
    if (!apiConnected) {
      setLastActionToast('Connect backend to look up & add Indian districts via Open-Meteo Geocoding.');
      return null;
    }

    setStateLoading(true);
    try {
      const res = await fetch(
        `${API_BASE}/states/${encodeURIComponent(stateId)}/districts/add`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: districtName }),
        }
      );
      if (res.ok) {
        const data = (await res.json()) as { district: District };
        await syncFromBackend();
        setLastActionToast(
          `Synced ${data.district.name} (${data.district.currentWeather.temperatureC}°C) in ${data.district.state}.`
        );
        return data.district;
      }
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      setLastActionToast(errBody.error ?? `Could not find Indian district "${districtName}".`);
      return null;
    } catch {
      setLastActionToast('Network error looking up district.');
      return null;
    } finally {
      setStateLoading(false);
    }
  };

  const approvePlan = (planId: string, approverName = 'Cmdr. S. Mukherjee') => {
    const now = new Date().toISOString();
    setState((prev) => {
      const targetPlan = prev.plans.find((p) => p.planId === planId);
      if (!targetPlan || targetPlan.status !== 'AWAITING_APPROVAL') return prev;

      const updatedShelters = prev.shelters.map((s) => ({ ...s }));
      for (const alloc of targetPlan.allocations) {
        const depot = updatedShelters.find((s) => s.shelterId === alloc.fromDepotId);
        const dest = updatedShelters.find((s) => s.shelterId === alloc.toShelterId);
        if (depot) {
          depot.blanketsAvailable = Math.max(0, depot.blanketsAvailable - alloc.blankets);
          depot.foodPacketsAvailable = Math.max(0, depot.foodPacketsAvailable - alloc.foodPackets);
          depot.activeVolunteers = Math.max(0, depot.activeVolunteers - alloc.volunteersAssigned);
        }
        if (dest) {
          dest.blanketsAvailable += alloc.blankets;
          dest.foodPacketsAvailable += alloc.foodPackets;
          dest.activeVolunteers += alloc.volunteersAssigned;
        }
      }

      const updatedPlans = prev.plans.map((p) =>
        p.planId === planId
          ? {
              ...p,
              status: 'APPROVED' as const,
              approvedBy: approverName,
              approvedAt: now,
              snsDispatched: true,
            }
          : p
      );

      return { ...prev, shelters: updatedShelters, plans: updatedPlans };
    });
    setLastActionToast(`Plan ${planId} approved. Inventory reserved & alerts dispatched.`);

    if (apiConnected) {
      void fetch(`${API_BASE}/plans/${planId}/approve`, {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ approverName }),
      })
        .then(async (res) => {
          if (!res.ok) {
            const errBody = (await res.json().catch(() => ({}))) as { error?: string };
            setLastActionToast(errBody.error ?? `Failed to approve plan ${planId}.`);
          } else {
            const data = (await res.json().catch(() => ({}))) as {
              alerts?: {
                languageName?: string;
                nativeLanguageName?: string;
                channels?: string[];
              };
            };
            if (data.alerts?.languageName) {
              setLastActionToast(
                `Plan ${planId} approved. SNS/SMS alert dispatched in ${data.alerts.languageName} (${data.alerts.nativeLanguageName ?? data.alerts.languageName}).`
              );
            }
          }
          await syncFromBackend();
        })
        .catch(() => setLastActionToast(`Network error approving plan ${planId}.`));
    }
  };

  const rejectPlan = (planId: string, reason = 'Manual override by duty commander') => {
    setState((prev) => ({
      ...prev,
      plans: prev.plans.map((p) =>
        p.planId === planId && p.status === 'AWAITING_APPROVAL'
          ? { ...p, status: 'REJECTED' as const, rejectionReason: reason }
          : p
      ),
    }));
    setLastActionToast(`Plan ${planId} rejected. No resources were dispatched.`);

    if (apiConnected) {
      void fetch(`${API_BASE}/plans/${planId}/reject`, {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ reason }),
      })
        .then(async (res) => {
          if (!res.ok) {
            const errBody = (await res.json().catch(() => ({}))) as { error?: string };
            setLastActionToast(errBody.error ?? `Failed to reject plan ${planId}.`);
          }
          await syncFromBackend();
        })
        .catch(() => setLastActionToast(`Network error rejecting plan ${planId}.`));
    }
  };

  const deletePlan = async (planId: string) => {
    const targetPlan = state.plans.find((p) => p.planId === planId);
    setState((prev) => {
      const remainingPlans = prev.plans.filter((p) => p.planId !== planId);
      const referencedHazards = new Set(remainingPlans.map((p) => p.triggerHazardId));
      return {
        ...prev,
        plans: remainingPlans,
        hazards:
          targetPlan && !referencedHazards.has(targetPlan.triggerHazardId)
            ? prev.hazards.filter((h) => h.id !== targetPlan.triggerHazardId)
            : prev.hazards,
      };
    });

    if (apiConnected) {
      try {
        const res = await fetch(`${API_BASE}/plans/${encodeURIComponent(planId)}`, {
          method: 'DELETE',
          headers: authHeaders(),
        });
        if (!res.ok) {
          const errBody = (await res.json().catch(() => ({}))) as { error?: string };
          setLastActionToast(errBody.error ?? `Failed to delete plan ${planId}.`);
        } else {
          setLastActionToast(`Removed plan ${planId}.`);
        }
        await syncFromBackend();
      } catch {
        setLastActionToast(`Network error deleting plan ${planId}.`);
      }
    } else {
      setLastActionToast(`Removed plan ${planId}.`);
    }
  };

  const cleanupPlans = async (
    scope: 'rejected' | 'completed' | 'all',
    stateOnly = true
  ) => {
    const scopedDistrictIds = stateOnly ? Array.from(stateDistrictIds) : undefined;
    const scopeSet = scopedDistrictIds ? new Set(scopedDistrictIds) : null;

    setState((prev) => {
      const remainingPlans = prev.plans.filter((p) => {
        if (scopeSet && !scopeSet.has(p.districtId)) return true;
        if (scope === 'rejected') return p.status !== 'REJECTED';
        if (scope === 'completed') {
          return p.status !== 'REJECTED' && p.status !== 'APPROVED' && p.status !== 'EXECUTED';
        }
        return false;
      });
      const referencedHazards = new Set(remainingPlans.map((p) => p.triggerHazardId));
      const remainingHazards = prev.hazards.filter((h) => {
        if (referencedHazards.has(h.id)) return true;
        if (scope === 'all' && (!scopeSet || scopeSet.has(h.districtId))) return false;
        return !scopeSet || !scopeSet.has(h.districtId);
      });
      return {
        ...prev,
        plans: remainingPlans,
        hazards: remainingHazards,
      };
    });

    if (apiConnected) {
      try {
        const res = await fetch(`${API_BASE}/plans/cleanup`, {
          method: 'POST',
          headers: authHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            scope,
            districtIds: scopedDistrictIds,
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as { deletedPlans?: number; deletedHazards?: number };
          setLastActionToast(
            `Cleaned up ${data.deletedPlans ?? 0} plan(s) and ${data.deletedHazards ?? 0} hazard(s).`
          );
        } else {
          const errBody = (await res.json().catch(() => ({}))) as { error?: string };
          setLastActionToast(errBody.error ?? 'Failed to clean up plans.');
        }
        await syncFromBackend();
      } catch {
        setLastActionToast('Network error cleaning up plans.');
      }
    } else {
      setLastActionToast(`Cleaned up ${scope} plans.`);
    }
  };

  const simulateColdWave = async (districtId: string): Promise<void> => {
    if (stateLoading) return;
    const now = new Date().toISOString();
    const district = state.districts.find((d) => d.districtId === districtId) ?? state.districts[0];

    if (apiConnected) {
      setStateLoading(true);
      setLastActionToast(`Running Strands pipeline for ${district.name}...`);
      try {
        const res = await fetch(`${API_BASE}/pipeline/simulate`, {
          method: 'POST',
          headers: authHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ districtId }),
        });
        if (res.ok) {
          const data = (await res.json()) as { plan?: { planId: string } };
          setLastActionToast(
            `Simulated cold wave in ${district.name}. Generated Strands plan ${data.plan?.planId ?? ''} (Awaiting Approval).`
          );
        } else {
          const errBody = (await res.json().catch(() => ({}))) as { error?: string };
          setLastActionToast(errBody.error ?? `Simulation failed for ${district.name}.`);
        }
        await syncFromBackend();
      } catch {
        setLastActionToast(`Network error simulating cold wave in ${district.name}.`);
      } finally {
        setStateLoading(false);
      }
      return;
    }

    const simulatedTemp = Math.min(1.2, district.currentWeather.temperatureC - 3.5);
    const hazardId = `hz-${Math.floor(100 + Math.random() * 900)}`;
    const planId = `plan-${Math.floor(100 + Math.random() * 900)}`;

    const targetShelters = state.shelters.filter(
      (s) => s.districtId === district.districtId && s.kind === 'shelter'
    );
    const fallbackShelter = targetShelters[0] ?? state.shelters.find((s) => s.kind === 'shelter')!;
    const sourceDepot =
      state.shelters
        .filter((s) => s.kind === 'depot')
        .sort((a, b) => b.blanketsAvailable - a.blanketsAvailable)[0] ?? state.shelters[0];

    const blanketsToSend = Math.min(
      160,
      Math.max(40, Math.floor(sourceDepot.blanketsAvailable * 0.15))
    );
    const foodToSend = Math.min(
      240,
      Math.max(60, Math.floor(sourceDepot.foodPacketsAvailable * 0.15))
    );

    const newHazard: HazardEvent = {
      id: hazardId,
      districtId: district.districtId,
      districtName: district.name,
      hazardType: 'cold_wave',
      severity: 'critical',
      temperatureC: Number(simulatedTemp.toFixed(1)),
      windSpeedKmh: district.currentWeather.windSpeedKmh + 8,
      visibilityMeters: Math.max(90, district.currentWeather.visibilityMeters - 120),
      summary: `SIMULATED COLD WAVE: Temp plunged to ${simulatedTemp.toFixed(1)}°C with severe wind chill.`,
      detectedAt: now,
    };

    const newPlan: ResponsePlan = {
      planId,
      triggerHazardId: hazardId,
      districtId: district.districtId,
      districtName: district.name,
      status: 'AWAITING_APPROVAL',
      prioritySummary: `Simulated cold-wave emergency in ${district.name}: dispatch ${blanketsToSend} blankets, ${foodToSend} meal packets, and 6 volunteers from ${sourceDepot.name} to ${fallbackShelter.name}.`,
      estimatedPeopleAtRisk: Math.round(district.vulnerablePopulation * 0.045),
      allocations: [
        {
          fromDepotId: sourceDepot.shelterId,
          fromDepotName: sourceDepot.name,
          toDistrictId: district.districtId,
          toShelterId: fallbackShelter.shelterId,
          toShelterName: fallbackShelter.name,
          blankets: blanketsToSend,
          foodPackets: foodToSend,
          volunteersAssigned: 6,
          rationale: `Deterministic solver prioritized ${fallbackShelter.name} based on simulated ${simulatedTemp.toFixed(1)}°C drop and current occupancy.`,
        },
      ],
      actionSteps: [
        {
          stepOrder: 1,
          targetTeam: `${sourceDepot.name} Logistics`,
          actionDescription: `Stage ${blanketsToSend} blankets and ${foodToSend} meal kits for immediate dispatch.`,
          deadlineMinutes: 20,
        },
        {
          stepOrder: 2,
          targetTeam: `${district.name} Field Volunteers`,
          actionDescription: `Open overflow warming bay at ${fallbackShelter.name} and begin street outreach.`,
          deadlineMinutes: 40,
        },
      ],
      agentTrace: [
        {
          agentName: 'Weather Monitoring Agent',
          role: 'Meteorological Threshold Evaluator',
          summary: `Simulated drop to ${simulatedTemp.toFixed(1)}°C breached <=4°C threshold; emitted CRITICAL HazardEvent.`,
          durationMs: 510,
        },
        {
          agentName: 'Impact Assessment Agent',
          role: 'Vulnerability & Occupancy Analyzer',
          summary: `Evaluated ${district.name} vulnerable population (${district.vulnerablePopulation.toLocaleString()}) and nearby shelters.`,
          durationMs: 680,
        },
        {
          agentName: 'Resource Allocation Agent',
          role: 'Deterministic Optimization Solver',
          summary: `Allocated ${blanketsToSend} blankets and ${foodToSend} meal kits from ${sourceDepot.name}.`,
          durationMs: 85,
        },
        {
          agentName: 'Response Planning Agent',
          role: 'Operational Briefing Synthesizer',
          summary: `Drafted ${planId} in AWAITING_APPROVAL state for human commander review.`,
          durationMs: 760,
        },
      ],
      createdAt: now,
    };

    setState((prev) => {
      // Replace any previous unapproved offline simulation for this district so clicks don't pile up
      const removedHazardIds = new Set(
        prev.plans
          .filter((p) => p.districtId === district.districtId && p.status === 'AWAITING_APPROVAL')
          .map((p) => p.triggerHazardId)
      );
      const filteredPlans = prev.plans.filter(
        (p) => !(p.districtId === district.districtId && p.status === 'AWAITING_APPROVAL')
      );
      const filteredHazards = prev.hazards.filter((h) => !removedHazardIds.has(h.id));

      return {
        ...prev,
        districts: prev.districts.map((d) =>
          d.districtId === district.districtId
            ? {
                ...d,
                riskLevel: 'critical',
                currentWeather: {
                  ...d.currentWeather,
                  temperatureC: Number(simulatedTemp.toFixed(1)),
                  feelsLikeC: Number((simulatedTemp - 4.1).toFixed(1)),
                  condition: 'Simulated Severe Cold Wave',
                  updatedAt: now,
                },
              }
            : d
        ),
        hazards: [newHazard, ...filteredHazards],
        plans: [newPlan, ...filteredPlans],
      };
    });

    setLastActionToast(
      `Simulated cold wave in ${district.name}. Generated plan ${planId} (Awaiting Approval).`
    );
  };

  const submitIncident = (input: NewIncidentInput): IncidentReport => {
    const district = state.districts.find((d) => d.districtId === input.districtId) ?? state.districts[0];
    const jitterLat = (Math.random() - 0.5) * 0.03;
    const jitterLng = (Math.random() - 0.5) * 0.03;
    const report: IncidentReport = {
      reportId: `inc-${Math.floor(300 + Math.random() * 700)}`,
      districtId: district.districtId,
      coordinates: {
        lat: Number((district.coordinates.lat + jitterLat).toFixed(4)),
        lng: Number((district.coordinates.lng + jitterLng).toFixed(4)),
      },
      reportedBy: input.reportedBy,
      reporterName: input.reporterName.trim() || 'Anonymous Field Reporter',
      locationNote: input.locationNote.trim(),
      peopleAffected: Math.max(1, input.peopleAffected),
      urgentNeeds: input.urgentNeeds.length ? input.urgentNeeds : ['blankets'],
      status: 'open',
      createdAt: new Date().toISOString(),
    };

    setState((prev) => ({
      ...prev,
      incidents: [report, ...prev.incidents],
    }));
    setLastActionToast(`Field incident ${report.reportId} logged for ${district.name}.`);

    if (apiConnected) {
      void fetch(`${API_BASE}/incidents`, {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(input),
      }).then(() => syncFromBackend());
    }

    return report;
  };

  const updateIncidentStatus = (reportId: string, status: IncidentStatus) => {
    setState((prev) => ({
      ...prev,
      incidents: prev.incidents.map((inc) =>
        inc.reportId === reportId ? { ...inc, status } : inc
      ),
    }));
    setLastActionToast(`Incident ${reportId} marked as ${status.toUpperCase()}.`);

    if (apiConnected) {
      void fetch(`${API_BASE}/incidents/${reportId}`, {
        method: 'PATCH',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ status }),
      }).then(() => syncFromBackend());
    }
  };

  const adjustStock = (input: StockAdjustmentInput) => {
    setState((prev) => ({
      ...prev,
      shelters: prev.shelters.map((s) =>
        s.shelterId === input.shelterId
          ? {
              ...s,
              blanketsAvailable: Math.max(0, s.blanketsAvailable + input.blanketsDelta),
              foodPacketsAvailable: Math.max(0, s.foodPacketsAvailable + input.foodDelta),
              currentOccupancy: Math.min(
                s.capacity,
                Math.max(0, s.currentOccupancy + input.occupancyDelta)
              ),
              activeVolunteers: Math.max(0, s.activeVolunteers + input.volunteersDelta),
            }
          : s
      ),
    }));
    setLastActionToast('Inventory & shelter counts updated.');

    if (apiConnected) {
      void fetch(`${API_BASE}/resources`, {
        method: 'PATCH',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(input),
      }).then(() => syncFromBackend());
    }
  };

  const refreshLiveWeather = async () => {
    try {
      const res = await fetch(
        `${API_BASE}/states/${encodeURIComponent(selectedStateId)}/weather/refresh`,
        { method: 'POST' }
      );
      if (res.ok) {
        await syncFromBackend();
        setLastActionToast(
          `Refreshed live Open-Meteo weather for all districts in ${selectedState.name}.`
        );
      }
    } catch {
      setLastActionToast('Backend offline — showing cached weather data.');
    }
  };

  const resetDemoData = () => {
    const fresh: PersistedState = {
      districts: SEED_DISTRICTS,
      shelters: SEED_SHELTERS,
      hazards: SEED_HAZARDS,
      incidents: SEED_INCIDENTS,
      plans: SEED_PLANS,
    };
    setState(fresh);
    setSelectedStateId('west-bengal');
    setStateNewsSignal(null);
    try {
      localStorage.setItem(STATE_STORAGE_KEY, 'west-bengal');
    } catch {
      // ignore
    }
    setLastActionToast('Demo state reset to baseline.');

    if (apiConnected) {
      void fetch(`${API_BASE}/reset`, {
        method: 'POST',
        headers: authHeaders(),
      }).then(() => syncFromBackend());
    }
  };

  return (
    <WinterOpsContext.Provider
      value={{
        authUser,
        authToken,
        loginStaff,
        loginCitizen,
        logout,
        states,
        selectedStateId,
        selectedState,
        stateLoading,
        stateNewsSignal,
        districts: state.districts,
        shelters: state.shelters,
        hazards: state.hazards,
        incidents: state.incidents,
        plans: state.plans,
        stateDistricts,
        stateShelters,
        stateHazards,
        stateIncidents,
        statePlans,
        alertLogs,
        apiConnected,
        backendDatabase,
        lastActionToast,
        clearToast,
        selectState,
        runStatePipeline,
        addDistrictToState,
        approvePlan,
        rejectPlan,
        deletePlan,
        cleanupPlans,
        simulateColdWave,
        submitIncident,
        updateIncidentStatus,
        adjustStock,
        refreshLiveWeather,
        resetDemoData,
      }}
    >
      {children}
    </WinterOpsContext.Provider>
  );
};

export function useWinterOps(): WinterOpsContextValue {
  const ctx = useContext(WinterOpsContext);
  if (!ctx) {
    throw new Error('useWinterOps must be used inside WinterOpsProvider');
  }
  return ctx;
}
