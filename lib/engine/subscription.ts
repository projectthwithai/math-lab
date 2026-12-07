// ==========================================
// Apex Suite: Math Lab - Subscription / Trial access rules
// ==========================================
// 7 日間無料トライアル・有料会員・期限切れ（ペイウォール）の判定を 1 か所に集約した純粋ロジック。
//
//   開発者            : 常にロックなし・無制限 Energy
//   有料会員 (active) : ロックなし・毎日 300 Energy
//   トライアル中      : trialStartedAt から 7 日 (168 時間) 以内。ロックなし・毎日 150 Energy
//   7 日経過・未課金  : subscriptionStatus が 'expired' になり、ペイウォールでロック
//   端末トライアル使用済み: 別アカウントが同じ端末でトライアル済み（未課金）。即ロック

export type SubscriptionStatus = 'trial' | 'active' | 'expired';

export const TRIAL_DURATION_DAYS = 7;
export const TRIAL_DURATION_MS = TRIAL_DURATION_DAYS * 24 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** トライアル中の 1 日あたり Energy */
export const TRIAL_DAILY_ENERGY = 150;
/** 有料会員の 1 日あたり Energy */
export const PAID_DAILY_ENERGY = 300;
/** Math Lab 単体の月額（円） */
export const MONTHLY_PRICE_YEN = 2980;
/** StudyRoute AI + Math Lab セットの月額（円） */
export const SET_PRICE_YEN = 3980;

export const DEVICE_TRIAL_USED_MESSAGE = 'この端末の無料トライアル期間はすでに使用されています';

export function normalizeSubscriptionStatus(value: unknown): SubscriptionStatus {
  return value === 'active' || value === 'expired' ? value : 'trial';
}

/** ISO 日時として解釈できる文字列だけを通す */
export function normalizeTrialStartedAt(value: unknown): string | null {
  if (typeof value !== 'string' || !value) return null;
  return Number.isNaN(new Date(value).getTime()) ? null : value;
}

export type AccessLockReason = 'trial-expired' | 'device-trial-used';

export interface AccessState {
  plan: 'developer' | 'active' | 'trial' | 'expired';
  isLocked: boolean;
  lockReason: AccessLockReason | null;
  /** トライアル残り日数（切り上げ）。トライアル中以外は null */
  trialDaysLeft: number | null;
  trialEndsAt: string | null;
  /** 1 日あたりの Energy。null は無制限（開発者） */
  dailyEnergy: number | null;
}

export interface AccessInput {
  isDeveloper: boolean;
  subscriptionStatus: SubscriptionStatus;
  trialStartedAt: string | null;
  /** 別アカウントが同じ端末でトライアル済み（端末ロック）。端末ローカルの判定結果 */
  deviceTrialBlocked: boolean;
  /** 現在時刻（ms）。呼び出し側で渡す（純粋性のため） */
  now: number;
}

/** トライアル開始から 7 日 (168 時間) を過ぎているか */
export function isTrialElapsed(trialStartedAt: string | null, now: number): boolean {
  if (!trialStartedAt) return false;
  const start = new Date(trialStartedAt).getTime();
  if (Number.isNaN(start)) return false;
  return now - start > TRIAL_DURATION_MS;
}

/**
 * 保存すべき subscriptionStatus を返す。
 * - active は維持（解約などはサーバー側の更新でのみ変える）
 * - トライアル 7 日経過・未課金なら 'expired'
 * - 一度 expired になったら、課金されるまで戻さない（時計の巻き戻し対策）
 */
export function resolveSubscriptionStatus(input: {
  subscriptionStatus: SubscriptionStatus;
  trialStartedAt: string | null;
  now: number;
}): SubscriptionStatus {
  if (input.subscriptionStatus === 'active') return 'active';
  if (input.subscriptionStatus === 'expired') return 'expired';
  return isTrialElapsed(input.trialStartedAt, input.now) ? 'expired' : 'trial';
}

export function resolveAccessState(input: AccessInput): AccessState {
  if (input.isDeveloper) {
    return {
      plan: 'developer',
      isLocked: false,
      lockReason: null,
      trialDaysLeft: null,
      trialEndsAt: null,
      dailyEnergy: null,
    };
  }

  if (input.subscriptionStatus === 'active') {
    return {
      plan: 'active',
      isLocked: false,
      lockReason: null,
      trialDaysLeft: null,
      trialEndsAt: null,
      dailyEnergy: PAID_DAILY_ENERGY,
    };
  }

  if (input.deviceTrialBlocked) {
    return {
      plan: 'expired',
      isLocked: true,
      lockReason: 'device-trial-used',
      trialDaysLeft: null,
      trialEndsAt: null,
      dailyEnergy: TRIAL_DAILY_ENERGY,
    };
  }

  const status = resolveSubscriptionStatus({
    subscriptionStatus: input.subscriptionStatus,
    trialStartedAt: input.trialStartedAt,
    now: input.now,
  });

  if (status === 'expired') {
    return {
      plan: 'expired',
      isLocked: true,
      lockReason: 'trial-expired',
      trialDaysLeft: null,
      trialEndsAt: input.trialStartedAt
        ? new Date(new Date(input.trialStartedAt).getTime() + TRIAL_DURATION_MS).toISOString()
        : null,
      dailyEnergy: TRIAL_DAILY_ENERGY,
    };
  }

  // トライアル中（未ログインのゲスト体験で trialStartedAt が無い場合も、ロックなし・バッジなし）
  if (!input.trialStartedAt) {
    return {
      plan: 'trial',
      isLocked: false,
      lockReason: null,
      trialDaysLeft: null,
      trialEndsAt: null,
      dailyEnergy: TRIAL_DAILY_ENERGY,
    };
  }

  const endsAtMs = new Date(input.trialStartedAt).getTime() + TRIAL_DURATION_MS;
  return {
    plan: 'trial',
    isLocked: false,
    lockReason: null,
    trialDaysLeft: Math.max(1, Math.ceil((endsAtMs - input.now) / DAY_MS)),
    trialEndsAt: new Date(endsAtMs).toISOString(),
    dailyEnergy: TRIAL_DAILY_ENERGY,
  };
}

/** 端末間マージ。トライアル開始は最も早い日時を採用（再開始による延長を防ぐ） */
export function earliestTrialStart(a: string | null, b: string | null): string | null {
  if (!a) return b;
  if (!b) return a;
  return new Date(a).getTime() <= new Date(b).getTime() ? a : b;
}

/** 端末間マージ。active > expired > trial */
export function mergeSubscriptionStatus(a: SubscriptionStatus, b: SubscriptionStatus): SubscriptionStatus {
  if (a === 'active' || b === 'active') return 'active';
  if (a === 'expired' || b === 'expired') return 'expired';
  return 'trial';
}
