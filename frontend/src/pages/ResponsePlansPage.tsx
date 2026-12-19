import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Activity, Bot, CheckCircle2, Clock, Languages, Send, ShieldCheck, Trash2, XCircle } from 'lucide-react';
import { SeverityBadge } from '../components/SeverityBadge';
import { useWinterOps } from '../context/WinterOpsContext';

export const ResponsePlansPage: React.FC = () => {
  const { t } = useTranslation();
  const {
    selectedState,
    statePlans,
    plans: allPlans,
    alertLogs,
    approvePlan,
    rejectPlan,
    deletePlan,
    cleanupPlans,
  } = useWinterOps();
  const [scope, setScope] = useState<'state' | 'all'>('state');
  const plans = scope === 'state' && statePlans.length > 0 ? statePlans : allPlans;
  const [selectedPlanId, setSelectedPlanId] = useState<string>(plans[0]?.planId ?? '');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'AWAITING_APPROVAL' | 'APPROVED' | 'REJECTED'>('ALL');
  const [cleaning, setCleaning] = useState(false);

  const rejectedCount = plans.filter((p) => p.status === 'REJECTED').length;
  const completedCount = plans.filter(
    (p) => p.status === 'REJECTED' || p.status === 'APPROVED' || p.status === 'EXECUTED'
  ).length;

  const filteredPlans = plans.filter((p) => (statusFilter === 'ALL' ? true : p.status === statusFilter));
  const activePlan =
    filteredPlans.find((p) => p.planId === selectedPlanId) ?? filteredPlans[0] ?? plans[0];

  const handleCleanup = async (cleanupScope: 'rejected' | 'completed' | 'all') => {
    setCleaning(true);
    try {
      await cleanupPlans(cleanupScope, scope === 'state' && statePlans.length > 0);
    } finally {
      setCleaning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">{t('plans.title')}</h1>
          <p className="text-sm text-slate-400">
            {t('plans.subtitle')}
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setScope((s) => (s === 'state' ? 'all' : 'state'))}
            className="rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1 text-xs font-medium text-cyan-200 hover:bg-cyan-500/20"
          >
            {scope === 'state' ? t('plans.showingState', { state: selectedState.name }) : t('plans.showingAll')}
          </button>
          {(['ALL', 'AWAITING_APPROVAL', 'APPROVED', 'REJECTED'] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${
                statusFilter === status
                  ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-200'
                  : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-white'
              }`}
            >
              {t(`status.${status}`)}
            </button>
          ))}
          {rejectedCount > 0 && (
            <button
              type="button"
              disabled={cleaning}
              onClick={() => void handleCleanup('rejected')}
              className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1 text-xs font-medium text-rose-200 hover:bg-rose-500/20 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {t('plans.clearRejected', { count: rejectedCount })}
            </button>
          )}
          {completedCount > 0 && (
            <button
              type="button"
              disabled={cleaning}
              onClick={() => void handleCleanup('completed')}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-200 hover:bg-amber-500/20 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {t('plans.clearProcessed', { count: completedCount })}
            </button>
          )}
          {plans.length > 0 && (
            <button
              type="button"
              disabled={cleaning}
              onClick={() => void handleCleanup('all')}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-300 hover:bg-slate-700 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {t('plans.clearAll')}
            </button>
          )}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Left Queue */}
        <div className="space-y-3">
          {filteredPlans.map((plan) => {
            const isSelected = activePlan?.planId === plan.planId;
            return (
              <button
                key={plan.planId}
                type="button"
                onClick={() => setSelectedPlanId(plan.planId)}
                className={`w-full rounded-xl border p-4 text-left transition-all ${
                  isSelected
                    ? 'border-cyan-400 bg-cyan-500/10 ring-1 ring-cyan-400/40'
                    : 'border-slate-800 bg-slate-900/75 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-cyan-300">
                    {plan.planId}
                  </span>
                  <SeverityBadge variant={plan.status} />
                </div>
                <p className="mt-2 font-semibold text-white">
                  {plan.districtName} {t('plans.responseSuffix')}
                </p>
                <p className="mt-1 text-xs text-slate-400 line-clamp-2">{plan.prioritySummary}</p>
                <p className="mt-2 text-[11px] text-slate-500">
                  {t('plans.estAtRisk', {
                    count: plan.estimatedPeopleAtRisk.toLocaleString(),
                    allocs: plan.allocations.length,
                  })}
                </p>
              </button>
            );
          })}
          {filteredPlans.length === 0 && (
            <div className="rounded-xl border border-dashed border-slate-800 p-6 text-center text-xs text-slate-400">
              {t('plans.noPlansMatch')}
            </div>
          )}
        </div>

        {/* Right Detail Panel */}
        {activePlan && (
          <div className="lg:col-span-2 rounded-xl border border-slate-800 bg-slate-900/75 p-5 space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-4">
              <div>
                <div className="flex items-center gap-2.5">
                  <span className="font-mono text-xs font-bold text-cyan-300">
                    {activePlan.planId}
                  </span>
                  <SeverityBadge variant={activePlan.status} />
                </div>
                <h2 className="mt-1.5 text-lg font-bold text-white">
                  {t('plans.planTitle', { district: activePlan.districtName })}
                </h2>
                <p className="mt-1 text-xs text-slate-400">
                  {t('plans.triggerHazard')} <code className="text-slate-300">{activePlan.triggerHazardId}</code> •{' '}
                  {t('plans.estimatedAtRisk', { count: activePlan.estimatedPeopleAtRisk.toLocaleString() })}
                </p>
              </div>

              {activePlan.status === 'AWAITING_APPROVAL' ? (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => rejectPlan(activePlan.planId)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                  >
                    <XCircle className="h-4 w-4 text-rose-400" />
                    {t('plans.reject')}
                  </button>
                  <button
                    type="button"
                    onClick={() => approvePlan(activePlan.planId)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {t('plans.approveAndDispatch')}
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <div className="rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs text-slate-300">
                    {activePlan.status === 'APPROVED' ? (
                      <span className="flex items-center gap-1.5 text-emerald-300">
                        <Send className="h-3.5 w-3.5" />
                        {t('plans.approvedBy', { name: activePlan.approvedBy })}
                      </span>
                    ) : (
                      <span>{t('plans.rejectedReason', { reason: activePlan.rejectionReason })}</span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => void deletePlan(activePlan.planId)}
                    title="Delete this plan permanently"
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-2 text-xs font-medium text-slate-300 hover:border-rose-500/40 hover:bg-rose-500/15 hover:text-rose-200"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {t('plans.delete')}
                  </button>
                </div>
              )}
            </div>

            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5 text-sm leading-relaxed text-slate-200">
              {activePlan.prioritySummary}
            </div>

            {/* Central Supervisor Agent Audit */}
            {activePlan.supervisorReport && (
              <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/5 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Activity className="h-4 w-4 text-cyan-400" />
                    <span className="text-xs font-bold uppercase tracking-wider text-cyan-300">
                      {activePlan.supervisorReport.supervisorName} Audit
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <span
                      className={`rounded-full px-2.5 py-0.5 font-semibold ${
                        activePlan.supervisorReport.overallStatus === 'HEALTHY'
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : activePlan.supervisorReport.overallStatus === 'DEGRADED'
                            ? 'bg-amber-500/15 text-amber-300'
                            : 'bg-rose-500/15 text-rose-300'
                      }`}
                    >
                      {activePlan.supervisorReport.overallStatus}
                    </span>
                    <span className="font-mono text-[11px] text-slate-400">
                      {activePlan.supervisorReport.totalDurationMs}ms total
                    </span>
                  </div>
                </div>

                <p className="text-xs text-slate-200">{activePlan.supervisorReport.summary}</p>

                <div className="grid gap-2 sm:grid-cols-2">
                  {activePlan.supervisorReport.agentChecks.map((chk) => (
                    <div
                      key={chk.agentName}
                      className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-white">{chk.agentName}</span>
                        <span
                          className={`text-[10px] font-bold ${
                            chk.status === 'HEALTHY'
                              ? 'text-emerald-400'
                              : chk.status === 'DEGRADED'
                                ? 'text-amber-300'
                                : 'text-rose-400'
                          }`}
                        >
                          {chk.status}
                        </span>
                      </div>
                      {chk.checksPassed.length > 0 && (
                        <p className="text-[11px] text-emerald-300/90">
                          ✓ {chk.checksPassed.join(' • ')}
                        </p>
                      )}
                      {chk.warnings.length > 0 && (
                        <p className="text-[11px] text-amber-300">! {chk.warnings.join(' ')}</p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 4-Agent Pipeline Reasoning Trace */}
            <div>
              <h3 className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <Bot className="h-4 w-4 text-cyan-400" />
                {t('plans.reasoningTrace')}
              </h3>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {activePlan.agentTrace.map((step, idx) => (
                  <div
                    key={step.agentName}
                    className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 space-y-1"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-cyan-300">
                        {idx + 1}. {step.agentName}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500">
                        {step.durationMs}ms
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400">{step.role}</p>
                    <p className="text-xs leading-relaxed text-slate-200">{step.summary}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Deterministic Allocation Matrix */}
            <div>
              <h3 className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <ShieldCheck className="h-4 w-4 text-emerald-400" />
                {t('plans.allocationMatrix')}
              </h3>
              <div className="overflow-x-auto rounded-lg border border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-950/80 text-slate-400 uppercase">
                    <tr>
                      <th className="p-3">{t('plans.sourceDepot')}</th>
                      <th className="p-3">{t('plans.destinationShelter')}</th>
                      <th className="p-3">{t('plans.blankets')}</th>
                      <th className="p-3">{t('plans.foodKits')}</th>
                      <th className="p-3">{t('plans.volunteers')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {activePlan.allocations.map((alloc) => (
                      <tr key={`${alloc.fromDepotId}-${alloc.toShelterId}`}>
                        <td className="p-3 text-slate-300">{alloc.fromDepotName}</td>
                        <td className="p-3 font-medium text-white">
                          {alloc.toShelterName}
                          <p className="mt-0.5 text-[11px] font-normal text-slate-400">
                            {alloc.rationale}
                          </p>
                        </td>
                        <td className="p-3 font-bold tabular-nums text-cyan-300">{alloc.blankets}</td>
                        <td className="p-3 tabular-nums text-slate-200">{alloc.foodPackets}</td>
                        <td className="p-3 tabular-nums text-emerald-300">
                          {alloc.volunteersAssigned}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Action Steps */}
            <div>
              <h3 className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <Clock className="h-4 w-4 text-amber-400" />
                {t('plans.dispatchChecklist')}
              </h3>
              <div className="space-y-2">
                {activePlan.actionSteps.map((st) => (
                  <div
                    key={st.stepOrder}
                    className="flex items-start justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950/60 p-3"
                  >
                    <div className="space-y-0.5">
                      <p className="text-xs font-semibold text-white">
                        Step {st.stepOrder}: {st.targetTeam}
                      </p>
                      <p className="text-xs text-slate-300">{st.actionDescription}</p>
                    </div>
                    <span className="shrink-0 rounded-md bg-slate-800 px-2 py-1 font-mono text-[11px] text-amber-300">
                      T+{st.deadlineMinutes}m
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Regional SNS / SMS Alert Dispatch Log */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Languages className="h-4 w-4 text-cyan-400" />
              {t('plans.regionalAlertsTitle')}
            </h2>
            <p className="text-xs text-slate-400">{t('plans.regionalAlertsSubtitle')}</p>
          </div>
        </div>
        {alertLogs.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-800 p-4 text-xs text-slate-400">
            {t('plans.noAlertsYet')}
          </p>
        ) : (
          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {alertLogs.slice(0, 10).map((log) => (
              <div
                key={log.alert_id}
                className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 text-xs space-y-1"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-cyan-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-cyan-300">
                      {log.channel}
                    </span>
                    <span className="font-medium text-slate-200">{log.recipient}</span>
                  </div>
                  <span className="font-mono text-[11px] text-emerald-300">
                    {log.plan_id} • {log.status}
                  </span>
                </div>
                <p className="text-slate-200 leading-relaxed">{log.message}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
