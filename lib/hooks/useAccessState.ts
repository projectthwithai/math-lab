'use client';

// 現在のプラン（開発者 / 有料 / トライアル / 期限切れ）を購読するフック。
// 時刻は 1 分刻みで更新する（レンダー中に Date.now() を直接呼ばないため useSyncExternalStore 経由）。

import { useMemo, useSyncExternalStore } from 'react';

import { resolveAccessState, type AccessState } from '@/lib/engine/subscription';
import { useUserStore } from '@/lib/store/userStore';

const TICK_MS = 60_000;

function subscribeToClock(onChange: () => void): () => void {
  const id = window.setInterval(onChange, TICK_MS);
  return () => window.clearInterval(id);
}

function getClockSnapshot(): number {
  return Math.floor(Date.now() / TICK_MS) * TICK_MS;
}

function getServerClockSnapshot(): number {
  return 0;
}

export function useAccessState(): AccessState {
  const isDeveloper = useUserStore((s) => s.isDeveloper);
  const subscriptionStatus = useUserStore((s) => s.subscriptionStatus);
  const trialStartedAt = useUserStore((s) => s.trialStartedAt);
  const deviceTrialBlocked = useUserStore((s) => s.deviceTrialBlocked);
  const now = useSyncExternalStore(subscribeToClock, getClockSnapshot, getServerClockSnapshot);

  return useMemo(
    () => resolveAccessState({ isDeveloper, subscriptionStatus, trialStartedAt, deviceTrialBlocked, now }),
    [isDeveloper, subscriptionStatus, trialStartedAt, deviceTrialBlocked, now]
  );
}
