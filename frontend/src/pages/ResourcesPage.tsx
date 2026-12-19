import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BedDouble,
  CloudSnow,
  Newspaper,
  Package,
  RefreshCw,
  SlidersHorizontal,
  Users,
  Utensils,
  X,
} from 'lucide-react';
import { useWinterOps } from '../context/WinterOpsContext';
import type { AllocationItem, Shelter } from '../types/winterops';

const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:5000/api';

interface LiveRecommendation {
  districtId: string;
  districtName: string;
  weather: { temperatureC: number; visibilityMeters: number; source: string };
  newsSignal: {
    matchingHeadlinesCount: number;
    newsUrgencyBoost: number;
    summary: string;
    source: string;
  };
  allocations: AllocationItem[];
}

export const ResourcesPage: React.FC = () => {
  const { t } = useTranslation();
  const {
    selectedState,
    stateShelters: shelters,
    stateDistricts: districts,
    adjustStock,
  } = useWinterOps();
  const [districtFilter, setDistrictFilter] = useState<string>('all');
  const [kindFilter, setKindFilter] = useState<'all' | 'shelter' | 'depot'>('all');
  const [editing, setEditing] = useState<Shelter | null>(null);

  const [blanketsDelta, setBlanketsDelta] = useState(0);
  const [foodDelta, setFoodDelta] = useState(0);
  const [occupancyDelta, setOccupancyDelta] = useState(0);
  const [volunteersDelta, setVolunteersDelta] = useState(0);
  const [recDistrictId, setRecDistrictId] = useState<string>(districts[0]?.districtId ?? 'darjeeling');
  const [recLoading, setRecLoading] = useState(false);
  const [recommendation, setRecommendation] = useState<LiveRecommendation | null>(null);

  useEffect(() => {
    setDistrictFilter('all');
    if (districts[0] && !districts.some((d) => d.districtId === recDistrictId)) {
      setRecDistrictId(districts[0].districtId);
    }
  }, [districts, recDistrictId]);

  const fetchRecommendation = useCallback(async () => {
    setRecLoading(true);
    try {
      const res = await fetch(
        `${API_BASE}/resources/recommend?district=${encodeURIComponent(recDistrictId)}`
      );
      if (res.ok) {
        setRecommendation((await res.json()) as LiveRecommendation);
      }
    } catch {
      // Backend offline
    } finally {
      setRecLoading(false);
    }
  }, [recDistrictId]);

  useEffect(() => {
    void fetchRecommendation();
  }, [fetchRecommendation]);

  const filtered = shelters.filter((s) => {
    if (districtFilter !== 'all' && s.districtId !== districtFilter) return false;
    if (kindFilter !== 'all' && s.kind !== kindFilter) return false;
    return true;
  });

  const totalBlankets = shelters.reduce((sum, s) => sum + s.blanketsAvailable, 0);
  const totalFood = shelters.reduce((sum, s) => sum + s.foodPacketsAvailable, 0);
  const totalVolunteers = shelters.reduce((sum, s) => sum + s.activeVolunteers, 0);
  const totalFreeBeds = shelters
    .filter((s) => s.kind === 'shelter')
    .reduce((sum, s) => sum + Math.max(0, s.capacity - s.currentOccupancy), 0);

  const openModal = (shelter: Shelter) => {
    setEditing(shelter);
    setBlanketsDelta(0);
    setFoodDelta(0);
    setOccupancyDelta(0);
    setVolunteersDelta(0);
  };

  const handleSaveAdjustment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    adjustStock({
      shelterId: editing.shelterId,
      blanketsDelta,
      foodDelta,
      occupancyDelta,
      volunteersDelta,
    });
    setEditing(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            {t('resources.title', { state: selectedState.name })}
          </h1>
          <p className="text-sm text-slate-400">
            {t('resources.subtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={districtFilter}
            onChange={(e) => setDistrictFilter(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 focus:border-cyan-400 focus:outline-none"
          >
            <option value="all">All Districts</option>
            {districts.map((d) => (
              <option key={d.districtId} value={d.districtId}>
                {d.name}
              </option>
            ))}
          </select>

          <select
            value={kindFilter}
            onChange={(e) => setKindFilter(e.target.value as 'all' | 'shelter' | 'depot')}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 focus:border-cyan-400 focus:outline-none"
          >
            <option value="all">Shelters & Depots</option>
            <option value="shelter">Shelters Only</option>
            <option value="depot">Depots Only</option>
          </select>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-4 flex items-center gap-3">
          <Package className="h-8 w-8 text-cyan-400" />
          <div>
            <p className="text-xs text-slate-400">Total Blankets</p>
            <p className="text-xl font-bold tabular-nums text-white">{totalBlankets.toLocaleString()}</p>
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-4 flex items-center gap-3">
          <Utensils className="h-8 w-8 text-amber-400" />
          <div>
            <p className="text-xs text-slate-400">Food Packets</p>
            <p className="text-xl font-bold tabular-nums text-white">{totalFood.toLocaleString()}</p>
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-4 flex items-center gap-3">
          <BedDouble className="h-8 w-8 text-emerald-400" />
          <div>
            <p className="text-xs text-slate-400">Open Shelter Beds</p>
            <p className="text-xl font-bold tabular-nums text-white">{totalFreeBeds}</p>
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-4 flex items-center gap-3">
          <Users className="h-8 w-8 text-indigo-400" />
          <div>
            <p className="text-xs text-slate-400">Active Volunteers</p>
            <p className="text-xl font-bold tabular-nums text-white">{totalVolunteers}</p>
          </div>
        </div>
      </div>

      {/* Combined Live Weather + Currents API Resource Recommendation */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/75 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white">
              Live Weather + Currents API Resource Advisor
            </h2>
            <p className="text-xs text-slate-400">
              Combines live Open-Meteo telemetry and Currents API regional news urgency to compute exact allocations.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={recDistrictId}
              onChange={(e) => setRecDistrictId(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
            >
              {districts.map((d) => (
                <option key={d.districtId} value={d.districtId}>
                  {d.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={recLoading}
              onClick={fetchRecommendation}
              className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${recLoading ? 'animate-spin' : ''}`} />
              {recLoading ? 'Calculating...' : 'Compute Live Recommendation'}
            </button>
          </div>
        </div>

        {recommendation && (
          <div className="space-y-3 border-t border-slate-800 pt-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs space-y-1">
                <div className="flex items-center gap-1.5 font-semibold text-cyan-300">
                  <CloudSnow className="h-3.5 w-3.5" />
                  Live Weather ({recommendation.weather.source})
                </div>
                <p className="text-slate-200">
                  {recommendation.districtName}: {recommendation.weather.temperatureC}°C • Visibility{' '}
                  {recommendation.weather.visibilityMeters}m
                </p>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs space-y-1">
                <div className="flex items-center gap-1.5 font-semibold text-amber-300">
                  <Newspaper className="h-3.5 w-3.5" />
                  Currents API Signal ({recommendation.newsSignal.source})
                </div>
                <p className="text-slate-200">{recommendation.newsSignal.summary}</p>
              </div>
            </div>

            <div className="space-y-2">
              {recommendation.allocations.map((a) => (
                <div
                  key={`${a.fromDepotId}-${a.toShelterId}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/60 p-3 text-xs"
                >
                  <div>
                    <p className="font-semibold text-white">
                      {a.fromDepotName} → {a.toShelterName}
                    </p>
                    <p className="text-slate-400">{a.rationale}</p>
                  </div>
                  <div className="flex gap-3 font-semibold tabular-nums">
                    <span className="text-cyan-300">{a.blankets} blankets</span>
                    <span className="text-amber-300">{a.foodPackets} food</span>
                    <span className="text-emerald-300">{a.volunteersAssigned} volunteers</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Inventory Table */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-5 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-slate-800 text-xs uppercase tracking-wider text-slate-400">
              <th className="pb-3 pr-4">Facility</th>
              <th className="pb-3 pr-4">Type</th>
              <th className="pb-3 pr-4">District</th>
              <th className="pb-3 pr-4">Occupancy</th>
              <th className="pb-3 pr-4">Blankets</th>
              <th className="pb-3 pr-4">Food Kits</th>
              <th className="pb-3 pr-4">Volunteers</th>
              <th className="pb-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {filtered.map((s) => {
              const districtName =
                districts.find((d) => d.districtId === s.districtId)?.name ?? s.districtId;
              const occPct =
                s.kind === 'shelter' && s.capacity > 0
                  ? Math.round((s.currentOccupancy / s.capacity) * 100)
                  : 0;
              return (
                <tr key={s.shelterId} className="hover:bg-slate-800/30">
                  <td className="py-3.5 pr-4 font-medium text-white">{s.name}</td>
                  <td className="py-3.5 pr-4">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase ${
                        s.kind === 'depot'
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : 'bg-cyan-500/15 text-cyan-300'
                      }`}
                    >
                      {s.kind}
                    </span>
                  </td>
                  <td className="py-3.5 pr-4 text-slate-300">{districtName}</td>
                  <td className="py-3.5 pr-4">
                    {s.kind === 'shelter' ? (
                      <div className="w-32 space-y-1">
                        <div className="flex justify-between text-xs tabular-nums text-slate-300">
                          <span>
                            {s.currentOccupancy}/{s.capacity}
                          </span>
                          <span>{occPct}%</span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                          <div
                            className={`h-full ${
                              occPct >= 85 ? 'bg-rose-500' : occPct >= 65 ? 'bg-amber-400' : 'bg-cyan-400'
                            }`}
                            style={{ width: `${Math.min(100, occPct)}%` }}
                          />
                        </div>
                      </div>
                    ) : (
                      <span className="text-xs text-slate-500">Storage Hub</span>
                    )}
                  </td>
                  <td className="py-3.5 pr-4 tabular-nums font-semibold text-cyan-200">
                    {s.blanketsAvailable.toLocaleString()}
                  </td>
                  <td className="py-3.5 pr-4 tabular-nums text-slate-200">
                    {s.foodPacketsAvailable.toLocaleString()}
                  </td>
                  <td className="py-3.5 pr-4 tabular-nums text-slate-200">{s.activeVolunteers}</td>
                  <td className="py-3.5 text-right">
                    <button
                      type="button"
                      onClick={() => openModal(s)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-700"
                    >
                      <SlidersHorizontal className="h-3 w-3" />
                      Adjust
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Stock Adjustment Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-xl border border-slate-700 bg-slate-900 p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-semibold text-white">Adjust Stock & Roster</h3>
                <p className="text-xs text-slate-400">{editing.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveAdjustment} className="mt-4 space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1 text-xs">
                  <span className="text-slate-300">Blankets (+/-)</span>
                  <input
                    type="number"
                    value={blanketsDelta}
                    onChange={(e) => setBlanketsDelta(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  />
                  <span className="block text-[11px] text-slate-500">
                    Current: {editing.blanketsAvailable}
                  </span>
                </label>

                <label className="space-y-1 text-xs">
                  <span className="text-slate-300">Food Packets (+/-)</span>
                  <input
                    type="number"
                    value={foodDelta}
                    onChange={(e) => setFoodDelta(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  />
                  <span className="block text-[11px] text-slate-500">
                    Current: {editing.foodPacketsAvailable}
                  </span>
                </label>

                {editing.kind === 'shelter' && (
                  <label className="space-y-1 text-xs">
                    <span className="text-slate-300">Occupancy (+/-)</span>
                    <input
                      type="number"
                      value={occupancyDelta}
                      onChange={(e) => setOccupancyDelta(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                    />
                    <span className="block text-[11px] text-slate-500">
                      {editing.currentOccupancy} / {editing.capacity} beds
                    </span>
                  </label>
                )}

                <label className="space-y-1 text-xs">
                  <span className="text-slate-300">Volunteers (+/-)</span>
                  <input
                    type="number"
                    value={volunteersDelta}
                    onChange={(e) => setVolunteersDelta(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  />
                  <span className="block text-[11px] text-slate-500">
                    Current: {editing.activeVolunteers}
                  </span>
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="rounded-lg border border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
                >
                  Save Adjustment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
