// ==========================================
// Apex Suite: Math Lab - Portal subscription sync
// ==========================================
// apex-portal の verify-subscription API で課金状態を照会し、
// ローカルの subscriptionStatus / Energy を更新する。

import {
  buildApexCustomerPortalUrl,
  buildApexVerifySubscriptionUrl,
} from '@/lib/billing/apexPortal';
import { ENERGY_OVERCAP_MAX } from '@/lib/engine/energyCosts';
import {
  isTrialElapsed,
  PAID_DAILY_ENERGY,
  type SubscriptionStatus,
} from '@/lib/engine/subscription';
import { useUserStore } from '@/lib/store/userStore';

export type PortalVerifyPlan = 'math_lab' | 'study_route' | 'set' | 'none' | 'dev';

export interface PortalVerifyResult {
  active: boolean;
  plan: PortalVerifyPlan;
}

let inflight: Promise<PortalVerifyResult | null> | null = null;
let lastCheckedEmail: string | null = null;
let lastCheckedAt = 0;

const MIN_RECHECK_MS = 8_000;

function unlockPaidAccess(): void {
  const state = useUserStore.getState();
  // 有料確定: 毎日 300 Energy を下限に付与（上限 400 のオーバーキャップは維持）
  const nextEnergy = Math.min(
    ENERGY_OVERCAP_MAX,
    Math.max(state.energy, PAID_DAILY_ENERGY)
  );
  useUserStore.setState({
    subscriptionStatus: 'active',
    energy: nextEnergy,
    maxEnergy: PAID_DAILY_ENERGY,
    deviceTrialBlocked: false,
    progressUpdatedAt: new Date().toISOString(),
  });
  // 日次リフィル規則も有料上限に合わせて再適用
  useUserStore.getState().touchDailyStreakAndEnergy();
}

function applyUnpaidLocalStatus(): void {
  const state = useUserStore.getState();
  if (state.isDeveloper) return;

  const next: SubscriptionStatus = isTrialElapsed(state.trialStartedAt, Date.now())
    ? 'expired'
    : 'trial';

  if (state.subscriptionStatus === next) {
    if (next === 'expired' || state.subscriptionStatus === 'trial') {
      useUserStore.getState().refreshSubscriptionStatus();
    }
    return;
  }

  useUserStore.setState({
    subscriptionStatus: next,
    progressUpdatedAt: new Date().toISOString(),
  });
}

/** apex-portal へ課金照会（ネットワーク失敗時は null） */
export async function fetchPortalSubscription(
  email: string
): Promise<PortalVerifyResult | null> {
  try {
    const response = await fetch(buildApexVerifySubscriptionUrl(email, 'math_lab'), {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    const body = (await response.json().catch(() => ({}))) as {
      active?: boolean;
      plan?: string;
      error?: string;
    };
    if (!response.ok) {
      console.warn('[subscriptionCheck] verify failed', body.error ?? response.status);
      return null;
    }
    const plan = (body.plan ?? 'none') as PortalVerifyPlan;
    return {
      active: Boolean(body.active),
      plan:
        plan === 'math_lab' || plan === 'set' || plan === 'study_route' || plan === 'dev'
          ? plan
          : 'none',
    };
  } catch (error) {
    console.warn('[subscriptionCheck] verify unreachable', error);
    return null;
  }
}

/**
 * ログイン中ユーザーの課金状態を apex-portal と同期する。
 * - 開発者: 常に特権維持（API を呼ばない）→ { active: true, plan: 'dev' }
 * - active + math_lab|set: 全機能アンロック + 毎日 300 Energy（最大 400）
 * - active:false かつトライアル 7 日超: expired（ペイウォール）
 */
export async function syncSubscriptionFromPortal(options: {
  email?: string | null;
  isDeveloper?: boolean;
  force?: boolean;
}): Promise<PortalVerifyResult | null> {
  const isDeveloper =
    options.isDeveloper ??
    useUserStore.getState().isDeveloper;

  if (isDeveloper) {
    return { active: true, plan: 'dev' };
  }

  const email = options.email?.trim().toLowerCase() || null;
  if (!email) return null;

  const now = Date.now();
  if (
    !options.force &&
    lastCheckedEmail === email &&
    now - lastCheckedAt < MIN_RECHECK_MS &&
    inflight
  ) {
    return inflight;
  }

  if (
    !options.force &&
    lastCheckedEmail === email &&
    now - lastCheckedAt < MIN_RECHECK_MS &&
    !inflight
  ) {
    const status = useUserStore.getState().subscriptionStatus;
    return {
      active: status === 'active',
      plan: status === 'active' ? 'math_lab' : 'none',
    };
  }

  const run = (async () => {
    const result = await fetchPortalSubscription(email);
    lastCheckedEmail = email;
    lastCheckedAt = Date.now();
    if (!result) return null;

    if (result.active && (result.plan === 'math_lab' || result.plan === 'set')) {
      unlockPaidAccess();
      return result;
    }

    applyUnpaidLocalStatus();
    return result;
  })();

  inflight = run.finally(() => {
    if (inflight === run) inflight = null;
  });

  return inflight;
}

/**
 * Stripe カスタマーポータル URL。
 * ブラウザで開くと apex-portal が顧客セッションを作成し、Stripe Portal へ誘導する。
 * （Checkout と同じく GET + email。CORS を避けるため Math Lab 側では URL を組み立てるだけ）
 */
export async function openApexCustomerPortal(email: string): Promise<
  | { ok: true; url: string }
  | { ok: false; message: string }
> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) {
    return { ok: false, message: 'アカウントのメールアドレスを取得できませんでした。' };
  }
  return { ok: true, url: buildApexCustomerPortalUrl(normalized) };
}
