import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  CloudSnow,
  MapPin,
  Newspaper,
  Package,
  ShieldAlert,
  ThermometerSnowflake,
  XCircle,
} from 'lucide-react';
import { SeverityBadge } from '../components/SeverityBadge';
import { StatCard } from '../components/StatCard';
import { useWinterOps } from '../context/WinterOpsContext';
import type { AllocationItem } from '../types/winterops';

const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:5000/api';

interface OverviewRecommendation {
  districtName: string;
  weather: { temperatureC: number; visibilityMeters: number; source: string };
  newsSignal: { matchingHeadlinesCount: number; newsUrgencyBoost: number; summary: string; source: string };
  allocations: AllocationItem[];
}

export const DashboardPage: React.FC = () => {
  const { t } = useTranslation();
  const {
    authUser,
    selectedState,
    stateDistricts: districts,
    stateShelters: shelters,
    stateHazards: hazards,
    statePlans: plans,
    stateIncidents: incidents,
    stateNewsSignal,
    apiConnected,
    addDistrictToState,
    approvePlan,
    rejectPlan,
  } = useWinterOps();
  const [liveRec, setLiveRec] = useState<OverviewRecommendation | null>(null);
  const [districtFilter, setDistrictFilter] = useState('');
  const [loadingDistrict, setLoadingDistrict] = useState<string | null>(null);

  const priorityDistrict =
    districts.find((d) => d.riskLevel === 'critical') ??
    districts.find((d) => d.riskLevel === 'high') ??
    districts[0];

  useEffect(() => {
    if (!apiConnected || !priorityDistrict) return;
    let cancelled = false;
    fetch(`${API_BASE}/resources/recommend?district=${encodeURIComponent(priorityDistrict.districtId)}`)
      .then((r) => (r.ok ? (r.json() as Promise<OverviewRecommendation>) : null))
      .then((data) => {
        if (!cancelled && data) setLiveRec(data);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [apiConnected, priorityDistrict]);

  const activeAlertsCount = hazards.length;
  const affectedDistrictsCount = districts.filter((d) => d.riskLevel !== 'low').length;
  const totalBlankets = shelters.reduce((sum, s) => sum + s.blanketsAvailable, 0);
  const pendingPlans = plans.filter((p) => p.status === 'AWAITING_APPROVAL');
  const nextPendingPlan = pendingPlans[0];

  const totalBeds = shelters
    .filter((s) => s.kind === 'shelter')
    .reduce((sum, s) => sum + s.capacity, 0);
  const occupiedBeds = shelters
    .filter((s) => s.kind === 'shelter')
    .reduce((sum, s) => sum + s.currentOccupancy, 0);
  const occupancyPct = totalBeds > 0 ? Math.round((occupiedBeds / totalBeds) * 100) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            {t('dashboard.title', { state: selectedState.name })}
          </h1>
          <p className="text-sm text-slate-400">
            {t('dashboard.subtitle', {
              region: selectedState.region,
              kind: selectedState.kind === 'ut' ? t('dashboard.utKind') : t('dashboard.stateKind'),
              count: districts.length,
              capital: selectedState.capital,
            })}
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <span>{t('dashboard.shelterOccupancy')}</span>
          <span className="font-semibold text-cyan-300">
            {t('dashboard.bedsOccupied', { occupied: occupiedBeds, total: totalBeds, pct: occupancyPct })}
          </span>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title={t('dashboard.activeHazardAlerts')}
          value={activeAlertsCount}
          subtitle={t('dashboard.openFieldIncidents', { count: incidents.filter((i) => i.status === 'open').length })}
          icon={ShieldAlert}
          accent="rose"
        />
        <StatCard
          title={t('dashboard.affectedDistricts')}
          value={`${affectedDistrictsCount} / ${districts.length}`}
          subtitle={t('dashboard.monitoredZones', { state: selectedState.name, total: selectedState.allDistrictNames.length })}
          icon={MapPin}
          accent="amber"
        />
        <StatCard
          title={t('dashboard.totalBlanketsReady')}
          value={totalBlankets.toLocaleString()}
          subtitle={t('dashboard.acrossFacilities')}
          icon={Package}
          accent="cyan"
        />
        <StatCard
          title={t('dashboard.pendingAiPlans')}
          value={pendingPlans.length}
          subtitle={pendingPlans.length > 0 ? t('dashboard.awaitingSignOff') : t('dashboard.allClear')}
          icon={ClipboardList}
          accent={pendingPlans.length > 0 ? 'amber' : 'emerald'}
        />
      </div>

      {/* Main Grid: Quick Approval Widget + Active Hazard Feed */}
      <div className="grid gap-6 lg:grid-cols-5">
        {/* Quick Action Approval Widget */}
        <section className="lg:col-span-3 rounded-xl border border-slate-800 bg-slate-900/75 p-5">
          <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-3">
            <div>
              <h2 className="text-base font-semibold text-white">
                {t('dashboard.pendingApprovalTitle')}
              </h2>
              <p className="text-xs text-slate-400">
                {t('plans.subtitle')}
              </p>
            </div>
            <Link
              to="/plans"
              className="inline-flex items-center gap-1 text-xs font-medium text-cyan-400 hover:text-cyan-300"
            >
              {t('dashboard.reviewAllPlans')} <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {nextPendingPlan ? (
            <div className="mt-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-cyan-300">
                    {nextPendingPlan.planId}
                  </span>
                  <span className="text-sm font-semibold text-white">
                    {nextPendingPlan.districtName} District
                  </span>
                </div>
                <SeverityBadge variant={nextPendingPlan.status} />
              </div>

              <p className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-sm leading-relaxed text-slate-200">
                {nextPendingPlan.prioritySummary}
              </p>

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-3">
                  <p className="text-[11px] uppercase text-slate-400">Est. People at Risk</p>
                  <p className="mt-1 text-lg font-bold tabular-nums text-white">
                    {nextPendingPlan.estimatedPeopleAtRisk.toLocaleString()}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-3">
                  <p className="text-[11px] uppercase text-slate-400">Blankets Allocated</p>
                  <p className="mt-1 text-lg font-bold tabular-nums text-cyan-300">
                    {nextPendingPlan.allocations.reduce((s, a) => s + a.blankets, 0)}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-3">
                  <p className="text-[11px] uppercase text-slate-400">Volunteers Assigned</p>
                  <p className="mt-1 text-lg font-bold tabular-nums text-emerald-300">
                    {nextPendingPlan.allocations.reduce((s, a) => s + a.volunteersAssigned, 0)}
                  </p>
                </div>
              </div>

              {authUser?.role === 'admin' ? (
                <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => rejectPlan(nextPendingPlan.planId)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                  >
                    <XCircle className="h-4 w-4 text-rose-400" />
                    {t('dashboard.reject')}
                  </button>
                  <button
                    type="button"
                    onClick={() => approvePlan(nextPendingPlan.planId)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {t('dashboard.approveAndDispatch')}
                  </button>
                </div>
              ) : (
                <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                  Volunteer View — Admin approval required to dispatch plans.
                </p>
              )}
            </div>
          ) : (
            <div className="mt-6 flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-800 py-10 text-center">
              <CheckCircle2 className="h-8 w-8 text-emerald-400" />
              <p className="mt-2 text-sm font-medium text-white">All AI plans reviewed</p>
              <p className="mt-1 text-xs text-slate-400">
                Use &ldquo;Simulate Cold Wave&rdquo; in the top bar to test a new multi-agent response.
              </p>
            </div>
          )}
        </section>

        {/* Recent Hazard Feed */}
        <section className="lg:col-span-2 rounded-xl border border-slate-800 bg-slate-900/75 p-5">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <h2 className="text-base font-semibold text-white">{t('dashboard.recentHazards')}</h2>
            <Link
              to="/weather"
              className="text-xs font-medium text-cyan-400 hover:text-cyan-300"
            >
              {t('nav.weather')}
            </Link>
          </div>

          <div className="mt-4 space-y-3">
            {hazards.slice(0, 4).map((hz) => (
              <div
                key={hz.id}
                className="rounded-lg border border-slate-800 bg-slate-950/65 p-3 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-sm font-semibold text-white">
                    <ThermometerSnowflake className="h-4 w-4 text-cyan-400" />
                    {hz.districtName}
                  </span>
                  <SeverityBadge variant={hz.severity} />
                </div>
                <p className="text-xs leading-relaxed text-slate-300">{hz.summary}</p>
                <div className="flex items-center gap-3 text-[11px] text-slate-400 tabular-nums">
                  <span>Temp: {hz.temperatureC}°C</span>
                  <span>Wind: {hz.windSpeedKmh} km/h</span>
                  <span>Vis: {hz.visibilityMeters}m</span>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Combined Live Weather + Currents API Resource Signal */}
      {(liveRec || stateNewsSignal) && (
        <section className="rounded-xl border border-slate-800 bg-slate-900/75 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-white">
                {selectedState.name} Localized Weather + News Signal ({liveRec?.districtName ?? selectedState.name})
              </h2>
              <p className="text-xs text-slate-400">
                Real-time Open-Meteo telemetry paired with Currents API localized crisis news urgency.
              </p>
            </div>
            <Link
              to="/resources"
              className="inline-flex items-center gap-1 text-xs font-medium text-cyan-400 hover:text-cyan-300"
            >
              Open Resource Advisor <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            <div className="rounded-lg border border-slate-800 bg-slate-950/65 p-3 text-xs space-y-1">
              <div className="flex items-center gap-1.5 font-semibold text-cyan-300">
                <CloudSnow className="h-3.5 w-3.5" />
                Live Weather ({liveRec?.weather.source ?? 'open-meteo'})
              </div>
              <p className="text-slate-200">
                {liveRec
                  ? `${liveRec.weather.temperatureC}°C • Visibility ${liveRec.weather.visibilityMeters}m`
                  : `${priorityDistrict?.currentWeather.temperatureC ?? '--'}°C • ${districts.length} districts synced`}
              </p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/65 p-3 text-xs space-y-1">
              <div className="flex items-center gap-1.5 font-semibold text-amber-300">
                <Newspaper className="h-3.5 w-3.5" />
                Currents API ({(stateNewsSignal ?? liveRec?.newsSignal)?.source ?? 'fallback'})
              </div>
              <p className="text-slate-200 line-clamp-2">
                {(stateNewsSignal ?? liveRec?.newsSignal)?.summary}
              </p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/65 p-3 text-xs space-y-1">
              <div className="font-semibold text-emerald-300">Recommended Dispatch</div>
              <p className="text-slate-200 tabular-nums">
                {liveRec
                  ? `${liveRec.allocations.reduce((s, a) => s + a.blankets, 0)} blankets • ${liveRec.allocations.reduce((s, a) => s + a.foodPackets, 0)} food • ${liveRec.allocations.reduce((s, a) => s + a.volunteersAssigned, 0)} volunteers`
                  : 'Run State Pipeline to compute multi-district allocation'}
              </p>
            </div>
          </div>
        </section>
      )}

      {/* District Status Snapshot Table */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/75 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-4">
          <div>
            <h2 className="text-base font-semibold text-white">Monitored District Readiness</h2>
            <p className="text-xs text-slate-400">
              Live temperature, visibility, and vulnerable population exposure across regions.
            </p>
          </div>
          <Link
            to="/map"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
          >
            <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
            Open Geospatial Map
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-800 text-xs uppercase tracking-wider text-slate-400">
                <th className="pb-3 pr-4">District</th>
                <th className="pb-3 pr-4">Temp / Feels Like</th>
                <th className="pb-3 pr-4">Visibility</th>
                <th className="pb-3 pr-4">Vulnerable Pop.</th>
                <th className="pb-3 pr-4">Condition</th>
                <th className="pb-3">Risk</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {districts.map((d) => (
                <tr key={d.districtId} className="hover:bg-slate-800/30">
                  <td className="py-3 pr-4 font-medium text-white">{d.name}</td>
                  <td className="py-3 pr-4 tabular-nums text-slate-200">
                    {d.currentWeather.temperatureC}°C{' '}
                    <span className="text-xs text-slate-400">
                      (feels {d.currentWeather.feelsLikeC}°C)
                    </span>
                  </td>
                  <td className="py-3 pr-4 tabular-nums text-slate-300">
                    {d.currentWeather.visibilityMeters} m
                  </td>
                  <td className="py-3 pr-4 tabular-nums text-slate-300">
                    {d.vulnerablePopulation.toLocaleString()}
                  </td>
                  <td className="py-3 pr-4 text-xs text-slate-300">{d.currentWeather.condition}</td>
                  <td className="py-3">
                    <SeverityBadge variant={d.riskLevel} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Complete State Districts Directory */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/75 p-5 space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-white">
              All {selectedState.name} Districts ({selectedState.allDistrictNames.length})
            </h2>
            <p className="text-xs text-slate-400">
              Complete official district directory for {selectedState.name}. Click any district to sync live weather & shelter readiness.
            </p>
          </div>
          <input
            type="text"
            value={districtFilter}
            onChange={(e) => setDistrictFilter(e.target.value)}
            placeholder={`Search ${selectedState.name} districts...`}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none sm:w-64"
          />
        </div>

        <div className="flex flex-wrap gap-2 max-h-56 overflow-y-auto pr-1">
          {selectedState.allDistrictNames
            .filter((name) => name.toLowerCase().includes(districtFilter.trim().toLowerCase()))
            .map((name) => {
              const liveMatch = districts.find((d) => {
                const base = d.name.split(' (')[0].toLowerCase();
                return base === name.toLowerCase() || d.name.toLowerCase() === name.toLowerCase();
              });
              const isBusy = loadingDistrict === name;
              return (
                <button
                  key={name}
                  type="button"
                  disabled={isBusy}
                  onClick={async () => {
                    if (liveMatch) return;
                    setLoadingDistrict(name);
                    await addDistrictToState(selectedState.stateId, name);
                    setLoadingDistrict(null);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition-colors ${
                    liveMatch
                      ? 'border-cyan-500/40 bg-cyan-500/10 text-cyan-200'
                      : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-600 hover:text-white'
                  } disabled:opacity-50`}
                >
                  <span>{name}</span>
                  {liveMatch ? (
                    <span className="font-mono text-[10px] text-cyan-300">
                      {liveMatch.currentWeather.temperatureC}°C
                    </span>
                  ) : (
                    <span className="text-[10px] text-slate-500">
                      {isBusy ? 'Syncing...' : '+ Sync'}
                    </span>
                  )}
                </button>
              );
            })}
        </div>
      </section>
    </div>
  );
};
