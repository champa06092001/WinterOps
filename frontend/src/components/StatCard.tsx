import React from 'react';
import type { LucideIcon } from 'lucide-react';

interface StatCardProps {
  title: string;
  value: string | number;
  subtitle: string;
  icon: LucideIcon;
  accent?: 'cyan' | 'rose' | 'amber' | 'emerald';
}

const ACCENT_MAP = {
  cyan: 'text-cyan-400 bg-cyan-500/10 border-cyan-500/25',
  rose: 'text-rose-400 bg-rose-500/10 border-rose-500/25',
  amber: 'text-amber-400 bg-amber-500/10 border-amber-500/25',
  emerald: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/25',
};

export const StatCard: React.FC<StatCardProps> = ({
  title,
  value,
  subtitle,
  icon: Icon,
  accent = 'cyan',
}) => {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-4 shadow-sm transition-colors hover:border-slate-700">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-slate-400">{title}</p>
          <p className="mt-2 text-2xl font-bold tabular-nums text-slate-50">{value}</p>
          <p className="mt-1 text-xs text-slate-400">{subtitle}</p>
        </div>
        <div className={`rounded-lg border p-2.5 ${ACCENT_MAP[accent]}`}>
          <Icon className="h-5 w-5" />
        </div>
      </div>
    </div>
  );
};
