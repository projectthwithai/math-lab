'use client';

// ヘッダー用の控えめな無料体験バッジ「無料体験: 残り〇日」。トライアル中のみ表示する。

import { Timer } from 'lucide-react';

import { useAccessState } from '@/lib/hooks/useAccessState';

export default function TrialBadge({ className = 'inline-flex' }: { className?: string }) {
  const access = useAccessState();
  if (access.plan !== 'trial' || access.trialDaysLeft === null) return null;

  return (
    <span
      title="7日間の無料体験中です"
      className={`${className} shrink-0 items-center gap-1 rounded-full border border-slate-300 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-400`}
    >
      <Timer className="h-3 w-3" aria-hidden />
      無料体験: 残り{access.trialDaysLeft}日
    </span>
  );
}
