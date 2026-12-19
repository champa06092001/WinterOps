import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CloudSnow,
  Droplets,
  ExternalLink,
  Eye,
  Languages,
  Loader2,
  LogOut,
  MapPin,
  Newspaper,
  RefreshCw,
  Send,
  ShieldAlert,
  ThermometerSnowflake,
  Wind,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { SeverityBadge } from '../components/SeverityBadge';
import { useWinterOps } from '../context/WinterOpsContext';
import { SUPPORTED_LANGUAGES } from '../i18n';
import type { UserDashboardData } from '../types/winterops';

const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:5000/api';

interface ChatEntry {
  id: string;
  sender: 'user' | 'bot';
  text: string;
  escalated?: boolean;
  incidentId?: string;
}

export const UserPortalPage: React.FC = () => {
  const { i18n } = useTranslation();
  const { authUser, authToken, logout } = useWinterOps();
  const [dashboard, setDashboard] = useState<UserDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [chatInput, setChatInput] = useState('');
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState<ChatEntry[]>([
    {
      id: 'welcome',
      sender: 'bot',
      text: `Hello ${authUser?.name ?? 'Citizen'}! I am connected to live weather and alerts for ${
        authUser?.locationName ?? 'your location'
      }. Ask me about local weather or alerts—if you report a critical emergency (stranded, freezing, medical need, no shelter), I will automatically escalate it to Admin Command.`,
    },
  ]);

  const fetchDashboard = useCallback(async () => {
    if (!authToken) return;
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/user/dashboard`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        setDashboard((await res.json()) as UserDashboardData);
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void fetchDashboard();
  }, [fetchDashboard]);

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text || !authToken || sending) return;

    const userMsg: ChatEntry = { id: `u-${Date.now()}`, sender: 'user', text };
    setMessages((prev) => [...prev, userMsg]);
    setChatInput('');
    setSending(true);

    try {
      const res = await fetch(`${API_BASE}/user/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ message: text }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          reply: string;
          escalated: boolean;
          escalatedIncident?: { reportId: string };
        };
        setMessages((prev) => [
          ...prev,
          {
            id: `b-${Date.now()}`,
            sender: 'bot',
            text: data.reply,
            escalated: data.escalated,
            incidentId: data.escalatedIncident?.reportId,
          },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          { id: `b-${Date.now()}`, sender: 'bot', text: 'Unable to reach assistant right now.' },
        ]);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        { id: `b-${Date.now()}`, sender: 'bot', text: 'Network error reaching assistant.' },
      ]);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-950/90 px-4 py-3 backdrop-blur-md sm:px-6">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-cyan-500/15 text-cyan-400 ring-1 ring-cyan-500/30">
            <CloudSnow className="h-5 w-5" />
          </div>
          <div>
            <span className="text-base font-bold text-white">WinterOps Citizen Portal</span>
            <p className="flex items-center gap-1 text-xs text-cyan-300">
              <MapPin className="h-3 w-3" />
              {authUser?.name} • {authUser?.locationName}
              {authUser?.stateName ? `, ${authUser.stateName}` : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1">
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
          <button
            type="button"
            onClick={() => void fetchDashboard()}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={logout}
            className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-500/20"
          >
            <LogOut className="h-3.5 w-3.5" />
            Logout
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
        {/* Live Weather + Active Alerts */}
        <div className="grid gap-6 lg:grid-cols-5">
          {/* Weather Card */}
          <section className="lg:col-span-2 rounded-xl border border-slate-800 bg-slate-900/75 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-base font-semibold text-white">
                <ThermometerSnowflake className="h-4 w-4 text-cyan-400" />
                Live Local Weather
              </h2>
              <span className="rounded-full bg-cyan-500/15 px-2.5 py-0.5 text-[11px] font-medium text-cyan-300">
                {dashboard?.weather.source ?? 'open-meteo'}
              </span>
            </div>

            {dashboard ? (
              <>
                <div className="flex items-baseline justify-between border-b border-slate-800 pb-4">
                  <div>
                    <p className="text-4xl font-bold tabular-nums text-white">
                      {dashboard.weather.temperatureC}°C
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      Feels like {dashboard.weather.feelsLikeC}°C • {dashboard.weather.condition}
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5">
                    <p className="flex items-center gap-1 text-slate-400">
                      <Wind className="h-3 w-3" /> Wind
                    </p>
                    <p className="mt-1 font-semibold text-white">
                      {dashboard.weather.windSpeedKmh} km/h
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5">
                    <p className="flex items-center gap-1 text-slate-400">
                      <Eye className="h-3 w-3" /> Visibility
                    </p>
                    <p className="mt-1 font-semibold text-white">
                      {dashboard.weather.visibilityMeters}m
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5">
                    <p className="flex items-center gap-1 text-slate-400">
                      <Droplets className="h-3 w-3" /> Humidity
                    </p>
                    <p className="mt-1 font-semibold text-white">
                      {dashboard.weather.humidityPct}%
                    </p>
                  </div>
                </div>
              </>
            ) : (
              <div className="flex items-center gap-2 py-8 text-xs text-slate-400">
                <Loader2 className="h-4 w-4 animate-spin" /> Loading live weather...
              </div>
            )}
          </section>

          {/* Active Alerts */}
          <section className="lg:col-span-3 rounded-xl border border-slate-800 bg-slate-900/75 p-5 space-y-3">
            <h2 className="flex items-center gap-2 text-base font-semibold text-white">
              <ShieldAlert className="h-4 w-4 text-amber-400" />
              Active Alerts & Regional Advisories
            </h2>

            {dashboard && (dashboard.hazards.length > 0 || dashboard.alerts.length > 0) ? (
              <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
                {dashboard.hazards.map((hz) => (
                  <div
                    key={hz.id}
                    className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-white">{hz.districtName}</span>
                      <SeverityBadge variant={hz.severity} />
                    </div>
                    <p className="text-slate-300">{hz.summary}</p>
                  </div>
                ))}
                {dashboard.alerts.map((al) => (
                  <div
                    key={al.alert_id}
                    className="rounded-lg border border-cyan-500/30 bg-cyan-500/5 p-3 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between text-cyan-300">
                      <span className="font-mono font-semibold">{al.channel}</span>
                      <span>{al.status}</span>
                    </div>
                    <p className="text-slate-200">{al.message}</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="rounded-lg border border-dashed border-slate-800 p-6 text-center text-xs text-slate-400">
                No active emergency alerts for {authUser?.locationName} right now.
              </p>
            )}
          </section>
        </div>

        {/* Curated Local News (Currents API) + Weather-Aware AI Chatbot */}
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Currents API News */}
          <section className="rounded-xl border border-slate-800 bg-slate-900/75 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-base font-semibold text-white">
                <Newspaper className="h-4 w-4 text-cyan-400" />
                Local News ({authUser?.locationName})
              </h2>
              <span className="text-[11px] text-slate-400">
                Source: {dashboard?.newsSignal.source ?? 'currents-api'}
              </span>
            </div>
            <p className="text-xs text-slate-400">{dashboard?.newsSignal.summary}</p>
            <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
              {dashboard?.newsSignal.articles.length ? (
                dashboard.newsSignal.articles.map((art) => (
                  <a
                    key={art.id}
                    href={art.url}
                    target="_blank"
                    rel="noreferrer"
                    className="block rounded-lg border border-slate-800 bg-slate-950/60 p-3 hover:border-cyan-500/40 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-semibold text-white">{art.title}</p>
                      <ExternalLink className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
                    </div>
                    {art.description && (
                      <p className="mt-1 text-[11px] text-slate-400 line-clamp-2">
                        {art.description}
                      </p>
                    )}
                  </a>
                ))
              ) : (
                <p className="rounded-lg border border-dashed border-slate-800 p-6 text-center text-xs text-slate-400">
                  No recent winter/disaster news headlines matched for this location.
                </p>
              )}
            </div>
          </section>

          {/* Weather-Aware Chatbot with Automated Admin Escalation */}
          <section className="flex flex-col rounded-xl border border-slate-800 bg-slate-900/75 p-5 h-[440px]">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 className="flex items-center gap-2 text-base font-semibold text-white">
                <Bot className="h-4 w-4 text-cyan-400" />
                WinterOps Weather & Emergency Assistant
              </h2>
              <span className="text-[11px] text-emerald-300">Auto-Escalates Critical Issues</span>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto py-3 pr-1">
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex flex-col ${m.sender === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed ${
                      m.sender === 'user'
                        ? 'bg-cyan-500 text-slate-950 font-medium'
                        : m.escalated
                          ? 'border border-rose-500/50 bg-rose-500/10 text-rose-100'
                          : 'border border-slate-800 bg-slate-950 text-slate-200'
                    }`}
                  >
                    {m.escalated && (
                      <div className="mb-1.5 flex items-center gap-1.5 font-bold text-rose-300">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        AUTO-ESCALATED TO ADMIN ({m.incidentId})
                      </div>
                    )}
                    {m.text}
                  </div>
                </div>
              ))}
            </div>

            <form onSubmit={handleSendChat} className="mt-2 flex gap-2 border-t border-slate-800 pt-3">
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Ask about local weather, alerts, or report an emergency..."
                className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
              />
              <button
                type="submit"
                disabled={sending || !chatInput.trim()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
              >
                {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                Send
              </button>
            </form>
          </section>
        </div>
      </main>
    </div>
  );
};
