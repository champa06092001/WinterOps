import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, CheckCircle2, PlusCircle, UserCheck } from 'lucide-react';
import { SeverityBadge } from '../components/SeverityBadge';
import { useWinterOps } from '../context/WinterOpsContext';
import type { IncidentStatus, UrgentNeed } from '../types/winterops';

const ALL_NEEDS: UrgentNeed[] = ['blankets', 'shelter', 'food', 'medical'];

export const ReportsPage: React.FC = () => {
  const { t } = useTranslation();
  const {
    selectedState,
    stateDistricts: districts,
    stateIncidents: incidents,
    addDistrictToState,
    submitIncident,
    updateIncidentStatus,
  } = useWinterOps();

  const [selectedDistrictChoice, setSelectedDistrictChoice] = useState<string>(
    districts[0]?.name ?? selectedState.allDistrictNames[0] ?? 'Darjeeling'
  );
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const first = districts[0]?.name ?? selectedState.allDistrictNames[0] ?? '';
    setSelectedDistrictChoice(first);
  }, [selectedState.stateId, districts, selectedState.allDistrictNames]);

  const [reportedBy, setReportedBy] = useState<'citizen' | 'volunteer' | 'authority'>('volunteer');
  const [reporterName, setReporterName] = useState('');
  const [locationNote, setLocationNote] = useState('');
  const [peopleAffected, setPeopleAffected] = useState(12);
  const [urgentNeeds, setUrgentNeeds] = useState<UrgentNeed[]>(['blankets', 'food']);
  const [statusFilter, setStatusFilter] = useState<'all' | IncidentStatus>('all');

  const toggleNeed = (need: UrgentNeed) => {
    setUrgentNeeds((prev) =>
      prev.includes(need) ? prev.filter((n) => n !== need) : [...prev, need]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!locationNote.trim()) return;

    setSubmitting(true);
    try {
      const normalized = selectedDistrictChoice.trim().toLowerCase();
      let targetDistrict = districts.find((d) => {
        const base = d.name.split(' (')[0].toLowerCase();
        return d.name.toLowerCase() === normalized || base === normalized;
      });
      if (!targetDistrict) {
        targetDistrict =
          (await addDistrictToState(selectedState.stateId, selectedDistrictChoice)) ?? districts[0];
      }
      if (!targetDistrict) return;

      submitIncident({
        districtId: targetDistrict.districtId,
        reportedBy,
        reporterName,
        locationNote,
        peopleAffected,
        urgentNeeds,
      });
      setLocationNote('');
      setReporterName('');
      setPeopleAffected(10);
    } finally {
      setSubmitting(false);
    }
  };

  const filteredIncidents = incidents.filter((inc) =>
    statusFilter === 'all' ? true : inc.status === statusFilter
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">
          {t('reports.title', { state: selectedState.name })}
        </h1>
        <p className="text-sm text-slate-400">
          {t('reports.subtitle')}
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        {/* Submission Form */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-2 rounded-xl border border-slate-800 bg-slate-900/75 p-5 space-y-4 self-start"
        >
          <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
            <PlusCircle className="h-4 w-4 text-cyan-400" />
            <h2 className="text-base font-semibold text-white">{t('reports.submitTitle')}</h2>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-xs">
              <span className="text-slate-300">
                {t('reports.districtLabel', { count: selectedState.allDistrictNames.length })}
              </span>
              <select
                value={selectedDistrictChoice}
                onChange={(e) => setSelectedDistrictChoice(e.target.value)}
                disabled={submitting}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              >
                {Array.from(
                  new Set([
                    ...districts.map((d) => d.name),
                    ...selectedState.allDistrictNames,
                  ])
                ).map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 text-xs">
              <span className="text-slate-300">Reported By</span>
              <select
                value={reportedBy}
                onChange={(e) =>
                  setReportedBy(e.target.value as 'citizen' | 'volunteer' | 'authority')
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              >
                <option value="volunteer">Field Volunteer</option>
                <option value="citizen">Citizen</option>
                <option value="authority">Local Authority</option>
              </select>
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-xs">
              <span className="text-slate-300">Reporter Name / Unit</span>
              <input
                type="text"
                value={reporterName}
                onChange={(e) => setReporterName(e.target.value)}
                placeholder="e.g. Red Cross Unit 4"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder:text-slate-500"
              />
            </label>

            <label className="space-y-1 text-xs">
              <span className="text-slate-300">People Affected</span>
              <input
                type="number"
                min={1}
                value={peopleAffected}
                onChange={(e) => setPeopleAffected(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              />
            </label>
          </div>

          <label className="block space-y-1 text-xs">
            <span className="text-slate-300">Location & Situation Details *</span>
            <textarea
              required
              rows={3}
              value={locationNote}
              onChange={(e) => setLocationNote(e.target.value)}
              placeholder="Describe exact landmark, shelter need, or stranded group..."
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder:text-slate-500"
            />
          </label>

          <div className="space-y-1.5">
            <span className="text-xs text-slate-300">Urgent Needs</span>
            <div className="flex flex-wrap gap-2">
              {ALL_NEEDS.map((need) => {
                const active = urgentNeeds.includes(need);
                return (
                  <button
                    key={need}
                    type="button"
                    onClick={() => toggleNeed(need)}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-medium capitalize transition-colors ${
                      active
                        ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-200'
                        : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-white'
                    }`}
                  >
                    {need}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="submit"
            className="w-full rounded-lg bg-cyan-500 py-2.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
          >
            Log Incident & Pin on Map
          </button>
        </form>

        {/* Triage Queue */}
        <section className="lg:col-span-3 rounded-xl border border-slate-800 bg-slate-900/75 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-rose-400" />
              <h2 className="text-base font-semibold text-white">Dispatcher Triage Queue</h2>
            </div>

            <div className="flex gap-1.5">
              {(['all', 'open', 'assigned', 'resolved'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-medium uppercase ${
                    statusFilter === st
                      ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-200'
                      : 'border-slate-800 bg-slate-950 text-slate-400 hover:text-white'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            {filteredIncidents.map((inc) => {
              const districtName =
                districts.find((d) => d.districtId === inc.districtId)?.name ?? inc.districtId;
              return (
                <div
                  key={inc.reportId}
                  className="rounded-lg border border-slate-800 bg-slate-950/65 p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-cyan-300">
                        {inc.reportId}
                      </span>
                      <span className="text-sm font-semibold text-white">{districtName}</span>
                      <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] uppercase text-slate-300">
                        {inc.reportedBy}
                      </span>
                    </div>
                    <SeverityBadge variant={inc.status} />
                  </div>

                  <p className="text-sm text-slate-200">{inc.locationNote}</p>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                      <span>Reporter: {inc.reporterName}</span>
                      <span>•</span>
                      <span className="font-semibold text-slate-200">
                        {inc.peopleAffected} affected
                      </span>
                      <span>•</span>
                      <span className="capitalize text-amber-300">
                        Needs: {inc.urgentNeeds.join(', ')}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      {inc.status === 'open' && (
                        <button
                          type="button"
                          onClick={() => updateIncidentStatus(inc.reportId, 'assigned')}
                          className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-1 text-xs font-medium text-cyan-200 hover:bg-cyan-500/25"
                        >
                          <UserCheck className="h-3.5 w-3.5" />
                          Assign Team
                        </button>
                      )}
                      {inc.status !== 'resolved' && (
                        <button
                          type="button"
                          onClick={() => updateIncidentStatus(inc.reportId, 'resolved')}
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Resolve
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
};
