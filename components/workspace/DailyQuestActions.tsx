'use client';

// ==========================================
// Apex Suite: Math Lab - デイリークエスト終了後の導線ボタン
// ==========================================
// 採点モーダルと提出後の画面下部で同じ並びを出す。
// 再挑戦はクライアント内の即時再生成（0 Energy・通信なし）、ホームは `/` へ即帰還する。

import { ArrowRight, Home, RefreshCw } from 'lucide-react';

interface DailyQuestActionsProps {
  onRegenerate: () => void;
  onGoHome: () => void;
  /** 未クリアのクエストが残っているときだけ渡す */
  onNextQuest?: (() => void) | null;
  nextQuestLabel?: string;
  className?: string;
}

export default function DailyQuestActions({
  onRegenerate,
  onGoHome,
  onNextQuest,
  nextQuestLabel,
  className = '',
}: DailyQuestActionsProps) {
  return (
    <div className={`flex flex-col gap-2 ${className}`} data-testid="daily-quest-actions">
      <button
        type="button"
        onClick={onRegenerate}
        className="flex w-full items-center justify-center gap-2 rounded-xl border border-cyan-400/60 bg-cyan-400/15 px-3 py-3 text-sm font-semibold tracking-tight text-cyan-800 transition-colors hover:bg-cyan-400/25 dark:text-cyan-100"
      >
        <RefreshCw className="h-4 w-4 shrink-0" />
        数値を変えて再挑戦 (0 Energy)
      </button>

      <div className="flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          onClick={onGoHome}
          className="flex min-w-0 flex-1 items-center justify-center gap-2 rounded-xl border border-slate-300 px-3 py-3 text-sm font-medium tracking-tight text-slate-700 transition-colors hover:bg-slate-200 dark:border-zinc-700 dark:text-slate-200 dark:hover:bg-zinc-800"
        >
          <Home className="h-4 w-4 shrink-0" />
          ホームに戻る
        </button>

        {onNextQuest && (
          <button
            type="button"
            onClick={onNextQuest}
            className="flex min-w-0 flex-1 items-center justify-center gap-2 rounded-xl border border-emerald-400/60 bg-emerald-400/15 px-3 py-3 text-sm font-semibold tracking-tight text-emerald-800 transition-colors hover:bg-emerald-400/25 dark:text-emerald-100"
            title={nextQuestLabel}
          >
            <ArrowRight className="h-4 w-4 shrink-0" />
            次のクエストへ
          </button>
        )}
      </div>
    </div>
  );
}
