'use client';

// アプリ全体に常駐するペイウォールのゲート。
// トライアル終了 / 同一端末のトライアル使用済み（未課金・非開発者）のときだけ全画面ロックを出す。

import TrialExpiredPaywall from '@/components/billing/TrialExpiredPaywall';
import { useAccessState } from '@/lib/hooks/useAccessState';
import { useUserStore } from '@/lib/store/userStore';

export default function SubscriptionGate() {
  const hasHydrated = useUserStore((s) => s.hasHydrated);
  const access = useAccessState();

  // ストア復元前は判定しない（ロック画面が一瞬だけ出るのを防ぐ）
  if (!hasHydrated || !access.isLocked || !access.lockReason) return null;
  return <TrialExpiredPaywall reason={access.lockReason} />;
}
