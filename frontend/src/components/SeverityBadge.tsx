import React from 'react';
import { useTranslation } from 'react-i18next';
import type { IncidentStatus, PlanStatus, SeverityLevel } from '../types/winterops';

type BadgeVariant = SeverityLevel | PlanStatus | IncidentStatus;

const VARIANT_STYLES: Record<BadgeVariant, string> = {
  critical: 'bg-rose-500/15 text-rose-300 border-rose-500/40',
  high: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
  medium: 'bg-yellow-500/15 text-yellow-200 border-yellow-500/35',
  low: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
  AWAITING_APPROVAL: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
  APPROVED: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
  EXECUTED: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40',
  REJECTED: 'bg-slate-700/60 text-slate-300 border-slate-600',
  open: 'bg-rose-500/15 text-rose-300 border-rose-500/40',
  assigned: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40',
  resolved: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
};

export const SeverityBadge: React.FC<{ variant: BadgeVariant; className?: string }> = ({
  variant,
  className = '',
}) => {
  const { t } = useTranslation();
  const label = t(`status.${variant}`, { defaultValue: variant.toUpperCase() });
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide uppercase ${VARIANT_STYLES[variant]} ${className}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {label}
    </span>
  );
};
