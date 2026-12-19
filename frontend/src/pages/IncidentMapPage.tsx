import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Circle,
  CircleMarker,
  MapContainer,
  Polyline,
  Popup,
  TileLayer,
  useMap,
} from 'react-leaflet';
import { Layers, Loader2, MapPin, Navigation } from 'lucide-react';
import { SeverityBadge } from '../components/SeverityBadge';
import { useWinterOps } from '../context/WinterOpsContext';
import type { OptimizedRouteResult, SeverityLevel } from '../types/winterops';

const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:5000/api';

const RISK_COLORS: Record<SeverityLevel, string> = {
  critical: '#f43f5e',
  high: '#f59e0b',
  medium: '#eab308',
  low: '#10b981',
};

const MapViewportController: React.FC<{ lat: number; lng: number; zoom: number }> = ({
  lat,
  lng,
  zoom,
}) => {
  const map = useMap();
  useEffect(() => {
    map.flyTo([lat, lng], zoom, { duration: 0.8 });
  }, [map, lat, lng, zoom]);
  return null;
};

const RouteBoundsController: React.FC<{ route: OptimizedRouteResult | null }> = ({ route }) => {
  const map = useMap();
  useEffect(() => {
    if (route && route.coordinates.length >= 2) {
      map.fitBounds(route.coordinates, { padding: [45, 45], maxZoom: 13 });
    }
  }, [map, route]);
  return null;
};

export const IncidentMapPage: React.FC = () => {
  const { t } = useTranslation();
  const {
    authToken,
    selectedState,
    stateDistricts: districts,
    stateShelters: shelters,
    stateIncidents: incidents,
  } = useWinterOps();
  const [showZones, setShowZones] = useState(true);
  const [showShelters, setShowShelters] = useState(true);
  const [showDepots, setShowDepots] = useState(true);
  const [showIncidents, setShowIncidents] = useState(true);

  const shelterList = shelters.filter((s) => s.kind === 'shelter');
  const depotList = shelters.filter((s) => s.kind === 'depot');

  const [fromMode, setFromMode] = useState<'preset' | 'custom' | 'gps'>('preset');
  const [fromPresetId, setFromPresetId] = useState<string>('');
  const [fromCustomText, setFromCustomText] = useState<string>('');
  const [fromGpsCoords, setFromGpsCoords] = useState<{ lat: number; lng: number } | null>(null);

  const [toMode, setToMode] = useState<'preset' | 'custom'>('preset');
  const [toPresetId, setToPresetId] = useState<string>('');
  const [toCustomText, setToCustomText] = useState<string>('');

  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [activeRoute, setActiveRoute] = useState<OptimizedRouteResult | null>(null);

  useEffect(() => {
    setFromPresetId(depotList[0]?.shelterId ?? shelters[0]?.shelterId ?? '');
    setToPresetId(shelterList[0]?.shelterId ?? incidents[0]?.reportId ?? '');
    setActiveRoute(null);
    setRouteError(null);
  }, [selectedState.stateId, depotList.length, shelterList.length]);

  const handleUseMyGpsForFrom = () => {
    if (!navigator.geolocation) {
      setRouteError('Geolocation is not supported in this browser.');
      return;
    }
    setRouteError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setFromGpsCoords({
          lat: Number(pos.coords.latitude.toFixed(5)),
          lng: Number(pos.coords.longitude.toFixed(5)),
        });
        setFromMode('gps');
      },
      () => {
        setRouteError('Unable to access GPS. Please select or type a From location.');
      },
      { timeout: 8000 }
    );
  };

  const handleFindRoute = async () => {
    setRouteError(null);
    const params = new URLSearchParams();

    // Resolve Origin (From)
    if (fromMode === 'gps' && fromGpsCoords) {
      params.set('fromLat', String(fromGpsCoords.lat));
      params.set('fromLng', String(fromGpsCoords.lng));
      params.set('fromName', 'My Current GPS Location');
    } else if (fromMode === 'custom') {
      if (!fromCustomText.trim()) {
        setRouteError('Please enter a custom From location.');
        return;
      }
      params.set('fromLocation', fromCustomText.trim());
    } else {
      const originShelter =
        shelters.find((s) => s.shelterId === fromPresetId) ?? depotList[0] ?? shelters[0];
      const originDistrict = districts.find((d) => d.districtId === fromPresetId);
      if (originShelter) {
        params.set('fromLat', String(originShelter.coordinates.lat));
        params.set('fromLng', String(originShelter.coordinates.lng));
        params.set('fromName', originShelter.name);
      } else if (originDistrict) {
        params.set('fromLat', String(originDistrict.coordinates.lat));
        params.set('fromLng', String(originDistrict.coordinates.lng));
        params.set('fromName', originDistrict.name);
      } else {
        setRouteError('Please select a valid From location.');
        return;
      }
    }

    // Resolve Destination (To)
    if (toMode === 'custom') {
      if (!toCustomText.trim()) {
        setRouteError('Please enter a custom To location.');
        return;
      }
      params.set('toLocation', toCustomText.trim());
    } else {
      const destShelter = shelters.find((s) => s.shelterId === toPresetId);
      const destIncident = incidents.find((i) => i.reportId === toPresetId);
      const destDistrict = districts.find((d) => d.districtId === toPresetId);
      if (destShelter) {
        params.set('toLat', String(destShelter.coordinates.lat));
        params.set('toLng', String(destShelter.coordinates.lng));
        params.set('toName', destShelter.name);
      } else if (destIncident) {
        params.set('toLat', String(destIncident.coordinates.lat));
        params.set('toLng', String(destIncident.coordinates.lng));
        params.set('toName', `Incident ${destIncident.reportId}`);
      } else if (destDistrict) {
        params.set('toLat', String(destDistrict.coordinates.lat));
        params.set('toLng', String(destDistrict.coordinates.lng));
        params.set('toName', destDistrict.name);
      } else {
        setRouteError('Please select a valid To destination.');
        return;
      }
    }

    setRouteLoading(true);
    try {
      const res = await fetch(`${API_BASE}/routes/optimize?${params.toString()}`, {
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
      });
      if (res.ok) {
        setActiveRoute((await res.json()) as OptimizedRouteResult);
      } else {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        setRouteError(err.error ?? 'Could not compute route.');
      }
    } catch {
      setRouteError('Network error computing route.');
    } finally {
      setRouteLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            {t('map.title', { state: selectedState.name })}
          </h1>
          <p className="text-sm text-slate-400">
            {t('map.subtitle', {
              state: selectedState.name,
              districts: districts.length,
              shelters: shelters.length,
            })}
          </p>
        </div>

        {/* Layer Toggles */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-1 text-xs font-medium text-slate-400 mr-1">
            <Layers className="h-3.5 w-3.5" /> {t('map.layers')}
          </span>
          {[
            { label: t('map.riskZones'), active: showZones, toggle: () => setShowZones((v) => !v) },
            { label: t('map.shelters'), active: showShelters, toggle: () => setShowShelters((v) => !v) },
            { label: t('map.depots'), active: showDepots, toggle: () => setShowDepots((v) => !v) },
            { label: t('map.incidents'), active: showIncidents, toggle: () => setShowIncidents((v) => !v) },
          ].map((layer) => (
            <button
              key={layer.label}
              type="button"
              onClick={layer.toggle}
              className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                layer.active
                  ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-200'
                  : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
              }`}
            >
              {layer.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-4">
        {/* Map Canvas */}
        <div className="lg:col-span-3 h-[540px] overflow-hidden rounded-xl border border-slate-800 bg-slate-900">
          <MapContainer
            center={[selectedState.center.lat, selectedState.center.lng]}
            zoom={selectedState.defaultZoom}
            scrollWheelZoom
            className="h-full w-full"
          >
            <MapViewportController
              lat={selectedState.center.lat}
              lng={selectedState.center.lng}
              zoom={selectedState.defaultZoom}
            />
            <RouteBoundsController route={activeRoute} />
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />

            {/* Best Relief Route Polyline + Start/End Markers (OSRM Visual Format) */}
            {activeRoute && activeRoute.coordinates.length >= 2 && (
              <>
                <Polyline
                  positions={activeRoute.coordinates}
                  pathOptions={{ color: '#0f172a', weight: 8, opacity: 0.75 }}
                />
                <Polyline
                  positions={activeRoute.coordinates}
                  pathOptions={{ color: '#22d3ee', weight: 5, opacity: 0.95 }}
                />
                {activeRoute.from && (
                  <CircleMarker
                    center={[activeRoute.from.lat, activeRoute.from.lng]}
                    radius={9}
                    pathOptions={{
                      color: '#ffffff',
                      fillColor: '#10b981',
                      fillOpacity: 1,
                      weight: 3,
                    }}
                  >
                    <Popup>
                      <div className="text-xs">
                        <p className="font-bold text-emerald-700">FROM (Origin)</p>
                        <p>{activeRoute.from.name}</p>
                      </div>
                    </Popup>
                  </CircleMarker>
                )}
                {activeRoute.to && (
                  <CircleMarker
                    center={[activeRoute.to.lat, activeRoute.to.lng]}
                    radius={9}
                    pathOptions={{
                      color: '#ffffff',
                      fillColor: '#f43f5e',
                      fillOpacity: 1,
                      weight: 3,
                    }}
                  >
                    <Popup>
                      <div className="text-xs">
                        <p className="font-bold text-rose-700">TO (Relief Destination)</p>
                        <p>{activeRoute.to.name}</p>
                      </div>
                    </Popup>
                  </CircleMarker>
                )}
              </>
            )}

            {/* District Risk Zones */}
            {showZones &&
              districts.map((d) => (
                <Circle
                  key={d.districtId}
                  center={[d.coordinates.lat, d.coordinates.lng]}
                  radius={26000}
                  pathOptions={{
                    color: RISK_COLORS[d.riskLevel],
                    fillColor: RISK_COLORS[d.riskLevel],
                    fillOpacity: 0.18,
                    weight: 2,
                  }}
                >
                  <Popup>
                    <div className="space-y-1 text-xs">
                      <p className="font-bold text-white">{d.name} District</p>
                      <p>Risk: {d.riskLevel.toUpperCase()}</p>
                      <p>Temp: {d.currentWeather.temperatureC}°C</p>
                      <p>Visibility: {d.currentWeather.visibilityMeters}m</p>
                      <p>Vulnerable: {d.vulnerablePopulation.toLocaleString()}</p>
                    </div>
                  </Popup>
                </Circle>
              ))}

            {/* Shelters */}
            {showShelters &&
              shelterList.map((s) => {
                const occPct = s.capacity > 0 ? Math.round((s.currentOccupancy / s.capacity) * 100) : 0;
                return (
                  <CircleMarker
                    key={s.shelterId}
                    center={[s.coordinates.lat, s.coordinates.lng]}
                    radius={9}
                    pathOptions={{
                      color: '#22d3ee',
                      fillColor: '#0891b2',
                      fillOpacity: 0.9,
                      weight: 2,
                    }}
                  >
                    <Popup>
                      <div className="space-y-1 text-xs">
                        <p className="font-bold text-cyan-300">{s.name}</p>
                        <p>
                          Occupancy: {s.currentOccupancy}/{s.capacity} ({occPct}%)
                        </p>
                        <p>Blankets: {s.blanketsAvailable}</p>
                        <p>Food Kits: {s.foodPacketsAvailable}</p>
                        <p>Volunteers: {s.activeVolunteers}</p>
                      </div>
                    </Popup>
                  </CircleMarker>
                );
              })}

            {/* Supply Depots */}
            {showDepots &&
              depotList.map((d) => (
                <CircleMarker
                  key={d.shelterId}
                  center={[d.coordinates.lat, d.coordinates.lng]}
                  radius={10}
                  pathOptions={{
                    color: '#34d399',
                    fillColor: '#059669',
                    fillOpacity: 0.9,
                    weight: 2,
                  }}
                >
                  <Popup>
                    <div className="space-y-1 text-xs">
                      <p className="font-bold text-emerald-300">{d.name} (Depot)</p>
                      <p>Blankets Ready: {d.blanketsAvailable}</p>
                      <p>Food Kits Ready: {d.foodPacketsAvailable}</p>
                      <p>Reserve Volunteers: {d.activeVolunteers}</p>
                    </div>
                  </Popup>
                </CircleMarker>
              ))}

            {/* Field Incidents */}
            {showIncidents &&
              incidents.map((inc) => (
                <CircleMarker
                  key={inc.reportId}
                  center={[inc.coordinates.lat, inc.coordinates.lng]}
                  radius={7}
                  pathOptions={{
                    color: inc.status === 'resolved' ? '#94a3b8' : '#fb7185',
                    fillColor: inc.status === 'resolved' ? '#475569' : '#e11d48',
                    fillOpacity: 0.95,
                    weight: 2,
                  }}
                >
                  <Popup>
                    <div className="space-y-1 text-xs max-w-[220px]">
                      <p className="font-bold text-rose-300">
                        Incident {inc.reportId} ({inc.status.toUpperCase()})
                      </p>
                      <p>{inc.locationNote}</p>
                      <p>People affected: {inc.peopleAffected}</p>
                      <p>Needs: {inc.urgentNeeds.join(', ')}</p>
                    </div>
                  </Popup>
                </CircleMarker>
              ))}
          </MapContainer>
        </div>

        {/* Map Legend, OSRM Route Finder & Live Feed */}
        <aside className="rounded-xl border border-slate-800 bg-slate-900/75 p-4 space-y-4">
          {/* Open-Source OSRM Route Finder */}
          <div className="space-y-3 border-b border-slate-800 pb-4">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-cyan-300">
              <Navigation className="h-4 w-4" />
              Fastest & Safest Relief Route (OSRM)
            </h2>

            {/* FROM LOCATION (Modifiable) */}
            <div className="space-y-1.5 rounded-lg border border-slate-800 bg-slate-950/60 p-2.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-emerald-300">From Location</span>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => setFromMode('preset')}
                    className={`rounded px-1.5 py-0.5 text-[10px] ${
                      fromMode === 'preset' ? 'bg-cyan-500 text-slate-950 font-semibold' : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    List
                  </button>
                  <button
                    type="button"
                    onClick={() => setFromMode('custom')}
                    className={`rounded px-1.5 py-0.5 text-[10px] ${
                      fromMode === 'custom' ? 'bg-cyan-500 text-slate-950 font-semibold' : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    Custom
                  </button>
                  <button
                    type="button"
                    onClick={handleUseMyGpsForFrom}
                    className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] ${
                      fromMode === 'gps' ? 'bg-emerald-500 text-slate-950 font-semibold' : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    <MapPin className="h-2.5 w-2.5" /> GPS
                  </button>
                </div>
              </div>

              {fromMode === 'preset' && (
                <select
                  value={fromPresetId}
                  onChange={(e) => setFromPresetId(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                >
                  {depotList.map((d) => (
                    <option key={d.shelterId} value={d.shelterId}>
                      Depot: {d.name}
                    </option>
                  ))}
                  {shelterList.map((s) => (
                    <option key={s.shelterId} value={s.shelterId}>
                      Shelter: {s.name}
                    </option>
                  ))}
                  {districts.map((dist) => (
                    <option key={dist.districtId} value={dist.districtId}>
                      District: {dist.name}
                    </option>
                  ))}
                </select>
              )}

              {fromMode === 'custom' && (
                <input
                  type="text"
                  value={fromCustomText}
                  onChange={(e) => setFromCustomText(e.target.value)}
                  placeholder="Type starting city/hub (e.g., Siliguri)..."
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500"
                />
              )}

              {fromMode === 'gps' && fromGpsCoords && (
                <p className="text-[11px] text-emerald-300">
                  Using GPS: {fromGpsCoords.lat}, {fromGpsCoords.lng}
                </p>
              )}
            </div>

            {/* TO LOCATION (Relief Destination) */}
            <div className="space-y-1.5 rounded-lg border border-slate-800 bg-slate-950/60 p-2.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-rose-300">To Location (Relief Target)</span>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => setToMode('preset')}
                    className={`rounded px-1.5 py-0.5 text-[10px] ${
                      toMode === 'preset' ? 'bg-cyan-500 text-slate-950 font-semibold' : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    List
                  </button>
                  <button
                    type="button"
                    onClick={() => setToMode('custom')}
                    className={`rounded px-1.5 py-0.5 text-[10px] ${
                      toMode === 'custom' ? 'bg-cyan-500 text-slate-950 font-semibold' : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    Custom
                  </button>
                </div>
              </div>

              {toMode === 'preset' ? (
                <select
                  value={toPresetId}
                  onChange={(e) => setToPresetId(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                >
                  {shelterList.map((s) => (
                    <option key={s.shelterId} value={s.shelterId}>
                      Shelter: {s.name}
                    </option>
                  ))}
                  {incidents.map((inc) => (
                    <option key={inc.reportId} value={inc.reportId}>
                      Incident: {inc.reportId} ({inc.locationNote.slice(0, 26)})
                    </option>
                  ))}
                  {districts.map((dist) => (
                    <option key={dist.districtId} value={dist.districtId}>
                      District: {dist.name}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  value={toCustomText}
                  onChange={(e) => setToCustomText(e.target.value)}
                  placeholder="Type destination (e.g., Darjeeling)..."
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500"
                />
              )}
            </div>

            {routeError && (
              <p className="rounded bg-rose-500/10 px-2 py-1 text-[11px] text-rose-300">
                {routeError}
              </p>
            )}

            <button
              type="button"
              disabled={routeLoading}
              onClick={() => void handleFindRoute()}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-cyan-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
            >
              {routeLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Navigation className="h-3.5 w-3.5" />
              )}
              Find Fastest Route (Map + Text)
            </button>

            {activeRoute && (
              <div className="rounded-lg border border-cyan-500/30 bg-cyan-500/10 p-3 text-xs space-y-2">
                <div className="flex items-center justify-between font-bold text-cyan-200">
                  <span>{activeRoute.distanceKm} km</span>
                  <span>~{activeRoute.durationMinutes} min</span>
                </div>
                <p className="text-[11px] text-slate-200">
                  <span className="text-emerald-300 font-semibold">From:</span>{' '}
                  {activeRoute.from?.name ?? 'Origin'} →{' '}
                  <span className="text-rose-300 font-semibold">To:</span>{' '}
                  {activeRoute.to?.name ?? 'Destination'}
                </p>
                <p className="text-[10px] uppercase tracking-wider text-slate-400">
                  Engine: {activeRoute.source} • Visual path plotted on map
                </p>
                <div className="max-h-44 space-y-1.5 overflow-y-auto border-t border-cyan-500/20 pt-2 text-[11px] text-slate-200">
                  {activeRoute.steps.map((st, i) => (
                    <p key={i} className="leading-snug">
                      <span className="font-semibold text-cyan-300">{i + 1}.</span> {st.instruction}{' '}
                      <span className="text-slate-400">({st.distanceMeters}m)</span>
                    </p>
                  ))}
                </div>
              </div>
            )}
          </div>

          <h2 className="text-sm font-semibold text-white border-b border-slate-800 pb-2.5">
            Map Legend & Active Pins
          </h2>

          <div className="space-y-2 text-xs">
            <div className="flex items-center gap-2 text-slate-300">
              <span className="h-3 w-3 rounded-full bg-rose-500 ring-2 ring-rose-400/40" />
              Critical Risk Zone / Open Incident
            </div>
            <div className="flex items-center gap-2 text-slate-300">
              <span className="h-3 w-3 rounded-full bg-amber-500 ring-2 ring-amber-400/40" />
              High Risk District Zone
            </div>
            <div className="flex items-center gap-2 text-slate-300">
              <span className="h-3 w-3 rounded-full bg-cyan-500 ring-2 ring-cyan-400/40" />
              Night Shelter / Relief Camp
            </div>
            <div className="flex items-center gap-2 text-slate-300">
              <span className="h-3 w-3 rounded-full bg-emerald-500 ring-2 ring-emerald-400/40" />
              Regional Supply Depot
            </div>
          </div>

          <div className="border-t border-slate-800 pt-3 space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Open Field Incidents ({incidents.filter((i) => i.status !== 'resolved').length})
            </h3>
            {incidents.slice(0, 4).map((inc) => (
              <div
                key={inc.reportId}
                className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5 space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] text-slate-300">{inc.reportId}</span>
                  <SeverityBadge variant={inc.status} />
                </div>
                <p className="text-xs text-slate-200 line-clamp-2">{inc.locationNote}</p>
                <p className="text-[11px] text-slate-400">{inc.peopleAffected} people affected</p>
              </div>
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
};
