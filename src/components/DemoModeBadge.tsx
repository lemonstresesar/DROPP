import React from 'react';
import { FlaskConical } from 'lucide-react';
import { DEMO_MODE } from '../demo/config';
import type { LanguageCode } from '../types/dropp';

interface DemoModeBadgeProps {
  lang?: LanguageCode;
  compact?: boolean;
  className?: string;
}

export const DemoModeBadge: React.FC<DemoModeBadgeProps> = ({
  lang = 'fr',
  compact = false,
  className = '',
}) => {
  if (!DEMO_MODE) return null;

  const text = compact
    ? lang === 'en'
      ? 'Demo mode'
      : 'Mode démo'
    : lang === 'en'
      ? 'Demo mode: sample data, no real payments'
      : 'Mode démo : données fictives, aucun paiement réel';

  return (
    <span
      data-testid="demo-mode-badge"
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-700 dark:text-amber-300 text-[11px] font-semibold leading-none ${className}`}
    >
      <FlaskConical className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{text}</span>
    </span>
  );
};
