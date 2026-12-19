import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CloudFog, Droplets, Eye, PlusCircle, RefreshCw, ThermometerSnowflake, Wind, Zap } from 'lucide-react';
import { SeverityBadge } from '../components/SeverityBadge';
import { useWinterOps } from '../context/WinterOpsContext';

export const LiveWeatherPage: React.FC = () => {
  const { t } = useTranslation();
  const {
    selectedState,
    stateDistricts: districts,
    stateLoading,
    simulateColdWave,
    refreshLiveWeather,
    addDistrictToState,
  } = useWinterOps();
  const [refreshing, setRefreshing] = useState(false);
  const [newDistrictName, setNewDistrictName] = useState('');
  const [districtSearch, setDistrictSearch] = useState('');
  const [addingDistrict, setAddingDistrict] = useState(false);
  const [syncingName, setSyncingName] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string>(districts[0]?.districtId ?? 'darjeeling');

  useEffect(() => {
    if (!districts.some((d) => d.districtId === selectedId) && districts[0]) {
      setSelectedId(districts[0].districtId);
    }
  }, [districts, selectedId]);

  const selected = districts.find((d) => d.districtId === selectedId) ?? districts[0];
  const cw = selected.currentWeather;
  const tempDropFromNormal = Number((selected.normalMinTempC - cw.temperatureC).toFixed(1));
  const coldWaveTriggered = cw.temperatureC <= 4 || tempDropFromNormal >= 5;
  const denseFogTriggered = cw.visibilityMeters <= 200;

  // Build SVG polyline coordinates for 24h temperature trend
  const temps = selected.hourlyForecast.map((h) => h.temperatureC);
  const minT = Math.min(...temps, -2);
  const maxT = Math.max(...temps, 18);
  const spanT = Math.max(1, maxT - minT);

  const svgPoints = selected.hourlyForecast
    .map((pt, idx) => {
      const x = 36 + (idx / Math.max(1, selected.hourlyForecast.length - 1)) * 528;
      const y = 140 - ((pt.temperatureC - minT) / spanT) * 105;
      return `${x},${y}`;
    })
    .join(' ');

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            {t('weather.title', { state: selectedState.name })}
          </h1>
          <p className="text-sm text-slate-400">
            {t('weather.subtitle', { state: selectedState.name })}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newDistrictName.trim()) return;
              setAddingDistrict(true);
              const added = await addDistrictToState(selectedState.stateId, newDistrictName.trim());
              if (added) {
                setNewDistrictName('');
                setSelectedId(added.districtId);
              }
              setAddingDistrict(false);
            }}
            className="flex items-center gap-1.5"
          >
            <input
              type="text"
              value={newDistrictName}
              onChange={(e) => setNewDistrictName(e.target.value)}
              placeholder={t('weather.addDistrictPlaceholder', { state: selectedState.name })}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
            />
            <button
              type="submit"
              disabled={addingDistrict || newDistrictName.trim().length < 2}
              className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50"
            >
              <PlusCircle className="h-3.5 w-3.5" />
              {addingDistrict ? t('weather.adding') : t('weather.add')}
            </button>
          </form>
          <button
            type="button"
            disabled={refreshing}
            onClick={async () => {
              setRefreshing(true);
              await refreshLiveWeather();
              setRefreshing(false);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            {refreshing ? t('weather.fetching') : t('weather.refreshLive')}
          </button>
          <button
            type="button"
            disabled={stateLoading}
            onClick={() => void simulateColdWave(selected.districtId)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
          >
            <Zap className="h-3.5 w-3.5" />
            {stateLoading ? t('weather.simulating') : t('weather.simulateIn', { district: selected.name })}
          </button>
        </div>
      </div>

      {/* District Selector Strip (Active Live Districts) */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {districts.map((d) => {
          const active = d.districtId === selected.districtId;
          return (
            <button
              key={d.districtId}
              type="button"
              onClick={() => setSelectedId(d.districtId)}
              className={`rounded-xl border p-3.5 text-left transition-all ${
                active
                  ? 'border-cyan-400 bg-cyan-500/10 ring-1 ring-cyan-400/40'
                  : 'border-slate-800 bg-slate-900/75 hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-white">{d.name}</span>
                <SeverityBadge variant={d.riskLevel} />
              </div>
              <div className="mt-2 flex items-baseline justify-between">
                <span className="text-2xl font-bold tabular-nums text-cyan-200">
                  {d.currentWeather.temperatureC}°C
                </span>
                <span className="text-xs text-slate-400 tabular-nums">
                  Vis {d.currentWeather.visibilityMeters}m
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Complete State District Directory (All Districts in State) */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-4 space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-white">
              All Districts in {selectedState.name} ({selectedState.allDistrictNames.length})
            </h2>
            <p className="text-xs text-slate-400">
              Select any district in {selectedState.name} to view or load live Open-Meteo telemetry.
            </p>
          </div>
          <input
            type="text"
            value={districtSearch}
            onChange={(e) => setDistrictSearch(e.target.value)}
            placeholder={`Filter ${selectedState.name} districts...`}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none sm:w-60"
          />
        </div>
        <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto pr-1">
          {selectedState.allDistrictNames
            .filter((name) => name.toLowerCase().includes(districtSearch.trim().toLowerCase()))
            .map((name) => {
              const liveMatch = districts.find((d) => {
                const base = d.name.split(' (')[0].toLowerCase();
                return base === name.toLowerCase() || d.name.toLowerCase() === name.toLowerCase();
              });
              const isSelected = liveMatch?.districtId === selected.districtId;
              const isSyncing = syncingName === name;
              return (
                <button
                  key={name}
                  type="button"
                  disabled={isSyncing}
                  onClick={async () => {
                    if (liveMatch) {
                      setSelectedId(liveMatch.districtId);
                      return;
                    }
                    setSyncingName(name);
                    const added = await addDistrictToState(selectedState.stateId, name);
                    if (added) setSelectedId(added.districtId);
                    setSyncingName(null);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition-colors ${
                    isSelected
                      ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200 font-semibold'
                      : liveMatch
                        ? 'border-cyan-500/30 bg-cyan-500/10 text-slate-200 hover:border-cyan-400'
                        : 'border-slate-800 bg-slate-950/70 text-slate-400 hover:border-slate-600 hover:text-white'
                  } disabled:opacity-50`}
                >
                  <span>{name}</span>
                  {liveMatch ? (
                    <span className="font-mono text-[10px] text-cyan-300">
                      {liveMatch.currentWeather.temperatureC}°C
                    </span>
                  ) : (
                    <span className="text-[10px] text-slate-500">
                      {isSyncing ? '...' : '+ Load'}
                    </span>
                  )}
                </button>
              );
            })}
        </div>
      </div>

      {/* Selected District Telemetry & Thresholds */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 rounded-xl border border-slate-800 bg-slate-900/75 p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <div>
              <h2 className="text-lg font-semibold text-white">
                {selected.name}, {selected.state}
              </h2>
              <p className="text-xs text-slate-400">{cw.condition}</p>
            </div>
            <SeverityBadge variant={selected.riskLevel} />
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
              <div className="flex items-center gap-1.5 text-xs text-slate-400">
                <ThermometerSnowflake className="h-3.5 w-3.5 text-cyan-400" />
                Temperature
              </div>
              <p className="mt-1.5 text-xl font-bold tabular-nums text-white">{cw.temperatureC}°C</p>
              <p className="text-[11px] text-slate-400">Feels like {cw.feelsLikeC}°C</p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
              <div className="flex items-center gap-1.5 text-xs text-slate-400">
                <Wind className="h-3.5 w-3.5 text-cyan-400" />
                Wind Speed
              </div>
              <p className="mt-1.5 text-xl font-bold tabular-nums text-white">{cw.windSpeedKmh} km/h</p>
              <p className="text-[11px] text-slate-400">Normal min {selected.normalMinTempC}°C</p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
              <div className="flex items-center gap-1.5 text-xs text-slate-400">
                <Droplets className="h-3.5 w-3.5 text-cyan-400" />
                Humidity
              </div>
              <p className="mt-1.5 text-xl font-bold tabular-nums text-white">{cw.humidityPct}%</p>
              <p className="text-[11px] text-slate-400">Dew risk elevated</p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
              <div className="flex items-center gap-1.5 text-xs text-slate-400">
                <Eye className="h-3.5 w-3.5 text-cyan-400" />
                Visibility
              </div>
              <p className="mt-1.5 text-xl font-bold tabular-nums text-white">
                {cw.visibilityMeters} m
              </p>
              <p className="text-[11px] text-slate-400">Fog limit: 200 m</p>
            </div>
          </div>

          {/* 24h Forecast Chart */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                24-Hour Temperature Trajectory (°C)
              </h3>
              <span className="text-[11px] text-slate-400">Dashed line = 4°C Cold Wave Threshold</span>
            </div>
            <div className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-950/70 p-3">
              <svg viewBox="0 0 600 175" className="h-44 w-full min-w-110">
                {/* 4C threshold reference line */}
                {(() => {
                  const y4 = 140 - ((4 - minT) / spanT) * 105;
                  return (
                    <line
                      x1="28"
                      y1={y4}
                      x2="575"
                      y2={y4}
                      stroke="#f59e0b"
                      strokeDasharray="5 5"
                      strokeOpacity="0.65"
                    />
                  );
                })()}
                <polyline
                  fill="none"
                  stroke="#22d3ee"
                  strokeWidth="2.5"
                  points={svgPoints}
                />
                {selected.hourlyForecast.map((pt, idx) => {
                  const x = 36 + (idx / Math.max(1, selected.hourlyForecast.length - 1)) * 528;
                  const y = 140 - ((pt.temperatureC - minT) / spanT) * 105;
                  return (
                    <g key={pt.time}>
                      <circle cx={x} cy={y} r="4" fill="#06b6d4" stroke="#0f172a" strokeWidth="1.5" />
                      <text x={x} y={y - 10} textAnchor="middle" fill="#e2e8f0" fontSize="11">
                        {pt.temperatureC}°
                      </text>
                      <text x={x} y="164" textAnchor="middle" fill="#94a3b8" fontSize="10">
                        {pt.time}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          </div>
        </div>

        {/* Threshold Indicators Panel */}
        <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-5 space-y-4">
          <h2 className="text-base font-semibold text-white border-b border-slate-800 pb-3">
            Meteorological Thresholds
          </h2>

          <div
            className={`rounded-lg border p-3.5 ${
              coldWaveTriggered
                ? 'border-rose-500/40 bg-rose-500/10'
                : 'border-slate-800 bg-slate-950/60'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-white">Cold Wave Rule</span>
              <span
                className={`text-xs font-bold ${
                  coldWaveTriggered ? 'text-rose-300' : 'text-emerald-400'
                }`}
              >
                {coldWaveTriggered ? 'TRIGGERED' : 'NORMAL'}
              </span>
            </div>
            <p className="mt-1.5 text-xs text-slate-300">
              Triggers when Temp &le; 4°C or drops &ge; 5°C below seasonal normal ({selected.normalMinTempC}°C).
            </p>
            <p className="mt-2 text-xs font-mono text-slate-400">
              Current departure: {tempDropFromNormal > 0 ? `-${tempDropFromNormal}°C` : `+${Math.abs(tempDropFromNormal)}°C`}
            </p>
          </div>

          <div
            className={`rounded-lg border p-3.5 ${
              denseFogTriggered
                ? 'border-amber-500/40 bg-amber-500/10'
                : 'border-slate-800 bg-slate-950/60'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-sm font-semibold text-white">
                <CloudFog className="h-4 w-4 text-amber-300" />
                Dense Fog Rule
              </span>
              <span
                className={`text-xs font-bold ${
                  denseFogTriggered ? 'text-amber-300' : 'text-emerald-400'
                }`}
              >
                {denseFogTriggered ? 'TRIGGERED' : 'CLEAR'}
              </span>
            </div>
            <p className="mt-1.5 text-xs text-slate-300">
              Triggers when surface visibility drops &le; 200m on transit corridors.
            </p>
            <p className="mt-2 text-xs font-mono text-slate-400">
              Current visibility: {cw.visibilityMeters}m
            </p>
          </div>

          <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5">
            <p className="text-xs font-semibold text-slate-200">Hourly Visibility Window</p>
            <div className="mt-2 space-y-1.5">
              {selected.hourlyForecast.slice(0, 5).map((pt) => (
                <div key={pt.time} className="flex items-center justify-between text-xs">
                  <span className="font-mono text-slate-400">{pt.time}</span>
                  <span
                    className={`tabular-nums font-medium ${
                      pt.visibilityMeters <= 200 ? 'text-amber-300' : 'text-slate-300'
                    }`}
                  >
                    {pt.visibilityMeters} m ({pt.humidityPct}% RH)
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
