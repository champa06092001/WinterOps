import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  CloudSnow,
  Languages,
  LayoutDashboard,
  Loader2,
  LogOut,
  MapPin,
  Menu,
  Package,
  Radio,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import { useWinterOps } from '../context/WinterOpsContext';
import { SUPPORTED_LANGUAGES } from '../i18n';

const NAV_ITEMS = [
  { to: '/', labelKey: 'nav.overview', icon: LayoutDashboard },
  { to: '/weather', labelKey: 'nav.weather', icon: CloudSnow },
  { to: '/map', labelKey: 'nav.map', icon: MapPin },
  { to: '/resources', labelKey: 'nav.resources', icon: Package },
  { to: '/plans', labelKey: 'nav.plans', icon: ClipboardList },
  { to: '/reports', labelKey: 'nav.reports', icon: AlertTriangle },
];

export const Layout: React.FC = () => {
  const { t, i18n } = useTranslation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const {
    authUser,
    logout,
    states,
    selectedStateId,
    selectedState,
    stateLoading,
    statePlans,
    stateIncidents,
    apiConnected,
    selectState,
    runStatePipeline,
    resetDemoData,
    lastActionToast,
    clearToast,
  } = useWinterOps();
  const navigate = useNavigate();

  const pendingPlansCount = statePlans.filter((p) => p.status === 'AWAITING_APPROVAL').length;
  const openIncidentsCount = stateIncidents.filter((i) => i.status === 'open').length;

  const indianStates = states.filter((s) => s.kind === 'state');
  const indianUTs = states.filter((s) => s.kind === 'ut');

  const handlePlanState = async (simulateColdWaveFlag: boolean) => {
    await runStatePipeline(selectedStateId, simulateColdWaveFlag);
    navigate('/plans');
  };

  return (
    <div className="flex min-h-screen bg-slate-950 text-slate-100">
      {/* Mobile Sidebar Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-slate-800 bg-slate-900/95 backdrop-blur transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-800 px-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-cyan-500/15 text-cyan-400 ring-1 ring-cyan-500/30">
              <CloudSnow className="h-5 w-5" />
            </div>
            <div>
              <span className="text-base font-bold tracking-tight text-white">WinterOps</span>
              <p className="text-[10px] uppercase tracking-widest text-cyan-400">
                {t('nav.brandSubtitle')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {NAV_ITEMS.filter((item) => authUser?.role === 'admin' || item.to !== '/plans').map(
            ({ to, labelKey, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-cyan-500/15 text-cyan-300 ring-1 ring-cyan-500/30'
                    : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                }`
              }
            >
              <span className="flex items-center gap-3">
                <Icon className="h-4 w-4" />
                {t(labelKey)}
              </span>
              {to === '/plans' && pendingPlansCount > 0 && (
                <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[11px] font-semibold text-amber-300">
                  {pendingPlansCount}
                </span>
              )}
              {to === '/reports' && openIncidentsCount > 0 && (
                <span className="rounded-full bg-rose-500/20 px-2 py-0.5 text-[11px] font-semibold text-rose-300">
                  {openIncidentsCount}
                </span>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-slate-800 p-4 space-y-3">
          <div className="rounded-lg border border-amber-500/25 bg-amber-500/5 p-3 text-xs">
            <div className="flex items-center gap-1.5 font-semibold text-amber-300">
              <ShieldAlert className="h-3.5 w-3.5" />
              {t('nav.hitlTitle')}
            </div>
            <p className="mt-1 leading-relaxed text-slate-400">
              {t('nav.hitlDesc')}
            </p>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-white truncate">{authUser?.name}</span>
              <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 text-[10px] font-bold uppercase text-cyan-300">
                {authUser?.role}
              </span>
            </div>
            <button
              type="button"
              onClick={logout}
              className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-md border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-medium text-rose-200 hover:bg-rose-500/20"
            >
              <LogOut className="h-3.5 w-3.5" />
              Logout
            </button>
          </div>
          {authUser?.role === 'admin' && (
            <button
              type="button"
              onClick={resetDemoData}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/70 px-3 py-2 text-xs font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {t('nav.resetDemo')}
            </button>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex min-h-16 flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-950/90 px-4 py-2 backdrop-blur-md sm:px-6">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <Radio className="h-3.5 w-3.5 animate-pulse text-emerald-400" />
              <span className="font-medium text-slate-200">{t('header.indiaOps')}</span>
              {!apiConnected && (
                <>
                  <span className="hidden sm:inline text-slate-600">•</span>
                  <span className="hidden md:inline text-amber-300">{t('header.mockMode')}</span>
                </>
              )}
            </div>

            {/* Pan-India 36 States & UTs Selector */}
            <div className="flex items-center gap-2">
              <label htmlFor="india-state-select" className="text-[11px] font-medium text-slate-400">
                {t('header.stateUt')}
              </label>
              <select
                id="india-state-select"
                value={selectedStateId}
                disabled={stateLoading}
                onChange={(e) => void selectState(e.target.value)}
                className="rounded-lg border border-cyan-500/40 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-cyan-200 focus:border-cyan-400 focus:outline-none disabled:opacity-60"
              >
                <optgroup label={t('header.statesGroup', { count: indianStates.length })}>
                  {indianStates.map((s) => (
                    <option key={s.stateId} value={s.stateId}>
                      {s.name} ({t('header.districtsCount', { count: s.totalDistrictCount || s.catalogDistrictCount })})
                    </option>
                  ))}
                </optgroup>
                {indianUTs.length > 0 && (
                  <optgroup label={t('header.utsGroup', { count: indianUTs.length })}>
                    {indianUTs.map((s) => (
                      <option key={s.stateId} value={s.stateId}>
                        {s.name} ({t('header.districtsCount', { count: s.totalDistrictCount || s.catalogDistrictCount })})
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
              {stateLoading && <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-400" />}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Frontend i18n Language Switcher */}
            <div className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1">
              <Languages className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
              <select
                aria-label={t('header.language')}
                value={i18n.resolvedLanguage ?? 'en'}
                onChange={(e) => void i18n.changeLanguage(e.target.value)}
                className="bg-transparent text-xs font-medium text-slate-200 focus:outline-none"
              >
                {SUPPORTED_LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code} className="bg-slate-900 text-slate-100">
                    {lang.nativeLabel} ({lang.label})
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              disabled={stateLoading}
              onClick={() => void handlePlanState(false)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-200 transition-colors hover:bg-cyan-500/25 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {t('header.planState', { state: selectedState.name })}
            </button>
            <button
              type="button"
              disabled={stateLoading}
              onClick={() => void handlePlanState(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-semibold text-slate-950 shadow-sm transition-colors hover:bg-cyan-400 disabled:opacity-50"
            >
              <Zap className="h-3.5 w-3.5" />
              {t('header.simulateColdWave')}
            </button>
          </div>
        </header>

        {lastActionToast && (
          <div className="mx-4 mt-4 flex items-center justify-between gap-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-200 sm:mx-6">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              <span>{lastActionToast}</span>
            </div>
            <button
              type="button"
              onClick={clearToast}
              className="rounded p-1 text-emerald-300 hover:bg-emerald-500/20"
              aria-label="Dismiss notification"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
