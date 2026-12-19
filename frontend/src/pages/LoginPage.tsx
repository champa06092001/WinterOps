import React, { useState } from 'react';
import {
  CloudSnow,
  Compass,
  Languages,
  Loader2,
  MapPin,
  ShieldCheck,
  User,
  Users,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useWinterOps } from '../context/WinterOpsContext';
import { SUPPORTED_LANGUAGES } from '../i18n';

type LoginTab = 'admin' | 'volunteer' | 'user';

export const LoginPage: React.FC = () => {
  const { i18n } = useTranslation();
  const { loginStaff, loginCitizen } = useWinterOps();

  const [tab, setTab] = useState<LoginTab>('admin');
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('admin123');

  // Citizen fields
  const [citizenName, setCitizenName] = useState('');
  const [citizenPhone, setCitizenPhone] = useState('');
  const [citizenEmail, setCitizenEmail] = useState('');
  const [citizenLocation, setCitizenLocation] = useState('');
  const [gpsCoords, setGpsCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const switchTab = (next: LoginTab) => {
    setTab(next);
    setError(null);
    if (next === 'admin') {
      setUsername('admin');
      setPassword('admin123');
    } else if (next === 'volunteer') {
      setUsername('volunteer');
      setPassword('volunteer123');
    }
  };

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setError('Browser geolocation is not supported. Please enter your city or district name.');
      return;
    }
    setLocating(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(4));
        const lng = Number(pos.coords.longitude.toFixed(4));
        setGpsCoords({ lat, lng });
        if (!citizenLocation.trim()) {
          setCitizenLocation(`GPS (${lat}, ${lng})`);
        }
        setLocating(false);
      },
      () => {
        setError('Could not access GPS location. Please type your city or district name.');
        setLocating(false);
      },
      { timeout: 8000 }
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (tab === 'admin' || tab === 'volunteer') {
        const res = await loginStaff(tab, username, password);
        if (!res.ok) setError(res.error ?? 'Login failed');
      } else {
        if (citizenName.trim().length < 2) {
          setError('Please enter your full name.');
          return;
        }
        if (!citizenLocation.trim() && !gpsCoords) {
          setError('Please enter your city/district or use GPS location.');
          return;
        }
        const res = await loginCitizen({
          name: citizenName.trim(),
          phone: citizenPhone.trim() || undefined,
          email: citizenEmail.trim() || undefined,
          locationName: citizenLocation.trim() || undefined,
          lat: gpsCoords?.lat,
          lng: gpsCoords?.lng,
        });
        if (!res.ok) setError(res.error ?? 'Login failed');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-950 px-4 py-10 text-slate-100">
      <div className="w-full max-w-md space-y-6 rounded-2xl border border-slate-800 bg-slate-900/90 p-6 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-400 ring-1 ring-cyan-500/30">
              <CloudSnow className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-white">WinterOps India</h1>
              <p className="text-[11px] uppercase tracking-wider text-cyan-400">
                Role-Based Access Portal
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1">
            <Languages className="h-3.5 w-3.5 text-cyan-400" />
            <select
              aria-label="Language"
              value={i18n.resolvedLanguage ?? 'en'}
              onChange={(e) => void i18n.changeLanguage(e.target.value)}
              className="bg-transparent text-xs text-slate-200 focus:outline-none"
            >
              {SUPPORTED_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code} className="bg-slate-900">
                  {lang.nativeLabel}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Role Selector Tabs */}
        <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-slate-800 bg-slate-950 p-1">
          <button
            type="button"
            onClick={() => switchTab('admin')}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-colors ${
              tab === 'admin'
                ? 'bg-cyan-500 text-slate-950'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            Admin
          </button>
          <button
            type="button"
            onClick={() => switchTab('volunteer')}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-colors ${
              tab === 'volunteer'
                ? 'bg-cyan-500 text-slate-950'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Compass className="h-3.5 w-3.5" />
            Volunteer
          </button>
          <button
            type="button"
            onClick={() => switchTab('user')}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-colors ${
              tab === 'user'
                ? 'bg-cyan-500 text-slate-950'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <User className="h-3.5 w-3.5" />
            Citizen
          </button>
        </div>

        <p className="rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs text-slate-400">
          {tab === 'admin' &&
            'Admin: Full command access — track all operations, approve/reject AI plans, and act on chatbot-escalated incidents.'}
          {tab === 'volunteer' &&
            'Volunteer: Track hazards, update field reports/stock, and find optimal relief routes via Open-Source OSRM.'}
          {tab === 'user' &&
            'Citizen: Enter your details and live location for real-time weather, alerts, Currents local news, and AI weather assistant.'}
        </p>

        {error && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {tab === 'admin' || tab === 'volunteer' ? (
            <>
              <label className="block space-y-1 text-xs">
                <span className="text-slate-300">Username</span>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-cyan-400 focus:outline-none"
                />
              </label>
              <label className="block space-y-1 text-xs">
                <span className="text-slate-300">Password</span>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-cyan-400 focus:outline-none"
                />
              </label>
              <p className="text-[11px] text-slate-500">
                Demo credentials prefilled ({tab === 'admin' ? 'admin / admin123' : 'volunteer / volunteer123'}).
              </p>
            </>
          ) : (
            <>
              <label className="block space-y-1 text-xs">
                <span className="text-slate-300">Full Name *</span>
                <input
                  type="text"
                  required
                  value={citizenName}
                  onChange={(e) => setCitizenName(e.target.value)}
                  placeholder="e.g., Asha Devi"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-cyan-400 focus:outline-none"
                />
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <label className="block space-y-1 text-xs">
                  <span className="text-slate-300">Phone Number</span>
                  <input
                    type="tel"
                    value={citizenPhone}
                    onChange={(e) => setCitizenPhone(e.target.value)}
                    placeholder="+91 98..."
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-cyan-400 focus:outline-none"
                  />
                </label>
                <label className="block space-y-1 text-xs">
                  <span className="text-slate-300">Email</span>
                  <input
                    type="email"
                    value={citizenEmail}
                    onChange={(e) => setCitizenEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-cyan-400 focus:outline-none"
                  />
                </label>
              </div>
              <div className="space-y-1 text-xs">
                <span className="text-slate-300">Your Live Location (City / District) *</span>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={citizenLocation}
                    onChange={(e) => {
                      setCitizenLocation(e.target.value);
                      setGpsCoords(null);
                    }}
                    placeholder="e.g., Shimla, Darjeeling, Delhi..."
                    className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-cyan-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={locating}
                    onClick={handleUseGps}
                    className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50"
                  >
                    {locating ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <MapPin className="h-3.5 w-3.5" />
                    )}
                    GPS
                  </button>
                </div>
              </div>
            </>
          )}

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-cyan-500 px-4 py-2.5 text-xs font-bold text-slate-950 transition-colors hover:bg-cyan-400 disabled:opacity-50"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Users className="h-4 w-4" />
            )}
            Sign In as {tab === 'admin' ? 'Admin' : tab === 'volunteer' ? 'Volunteer' : 'Citizen'}
          </button>
        </form>
      </div>
    </div>
  );
};
