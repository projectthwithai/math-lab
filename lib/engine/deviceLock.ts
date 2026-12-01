// ==========================================
// Apex Suite: Math Lab - Anti-Abuse Device Lock
// ==========================================
// 同一端末・同一ブラウザ（LocalStorage / Cookie）での
// 無料初期 Energy (200) の日次二重付与を防ぐ。
// アカウントを切り替えても、本日すでに付与済みなら新しい 200 は出さない。
// 開発者アカウント（isDeveloper）はこの制限を完全バイパスする。

import { applyDailyEnergyRefill, DEFAULT_MAX_ENERGY } from '@/lib/engine/energyCosts';

export const DEVICE_ENERGY_GRANT_DATE_KEY = 'device_energy_grant_date';
export const DEVICE_ENERGY_REMAINING_KEY = 'device_energy_remaining';
export const DEVICE_ENERGY_GRANT_SUBJECT_KEY = 'device_energy_grant_subject';

const ANONYMOUS_SUBJECT = 'anonymous';
const COOKIE_MAX_AGE_SECONDS = 60 * 60 * 48;

/** この端末で無料トライアルを開始した Google アカウント ID（アカウントを切り替えても残る） */
export const DEVICE_TRIAL_ACCOUNT_KEY = 'device_trial_account_id';
/** トライアル記録は 1 年保持（Cookie は localStorage が消えた場合の保険） */
const DEVICE_TRIAL_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function getDeviceTodayISODate(): string {
  const date = new Date();
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export interface DeviceEnergyGrantRecord {
  grantDate: string | null;
  remaining: number | null;
  subject: string | null;
}

export interface ResolveDeviceEnergyInput {
  energy: number;
  lastEnergyRefillDateISO: string | null;
  maxEnergy?: number;
  isDeveloper?: boolean;
  userId?: string | null;
  today?: string;
}

export interface ResolveDeviceEnergyResult {
  energy: number;
  lastEnergyRefillDateISO: string | null;
  didGrantFreeEnergy: boolean;
}

function canUseDom(): boolean {
  return typeof window !== 'undefined';
}

function readCookie(name: string): string | null {
  if (!canUseDom()) return null;
  const prefix = `${name}=`;
  const parts = document.cookie.split(';');
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      return decodeURIComponent(trimmed.slice(prefix.length));
    }
  }
  return null;
}

function writeCookie(name: string, value: string, maxAgeSeconds = COOKIE_MAX_AGE_SECONDS): void {
  if (!canUseDom()) return;
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAgeSeconds}; SameSite=Lax${secure}`;
}

function readStorage(key: string): string | null {
  if (!canUseDom()) return null;
  try {
    const fromLocal = window.localStorage.getItem(key);
    if (fromLocal != null && fromLocal.length > 0) return fromLocal;
  } catch {
    // localStorage が使えない環境では Cookie のみ
  }
  return readCookie(key);
}

function writeStorage(key: string, value: string, cookieMaxAgeSeconds?: number): void {
  if (!canUseDom()) return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // ignore quota / private mode
  }
  writeCookie(key, value, cookieMaxAgeSeconds);
}

function parseRemaining(raw: string | null): number | null {
  if (raw == null || raw === '') return null;
  const value = Number(raw);
  if (!Number.isFinite(value)) return null;
  return Math.max(0, value);
}

function normalizeSubject(userId?: string | null): string {
  const trimmed = typeof userId === 'string' ? userId.trim() : '';
  return trimmed.length > 0 ? trimmed : ANONYMOUS_SUBJECT;
}

export function readDeviceEnergyGrant(): DeviceEnergyGrantRecord {
  return {
    grantDate: readStorage(DEVICE_ENERGY_GRANT_DATE_KEY),
    remaining: parseRemaining(readStorage(DEVICE_ENERGY_REMAINING_KEY)),
    subject: readStorage(DEVICE_ENERGY_GRANT_SUBJECT_KEY),
  };
}

export function writeDeviceEnergyGrant(grantDate: string, remaining: number, subject?: string | null): void {
  const safeRemaining = Math.max(0, Number.isFinite(remaining) ? remaining : 0);
  writeStorage(DEVICE_ENERGY_GRANT_DATE_KEY, grantDate);
  writeStorage(DEVICE_ENERGY_REMAINING_KEY, String(safeRemaining));
  writeStorage(DEVICE_ENERGY_GRANT_SUBJECT_KEY, normalizeSubject(subject));
}

/** 消費・回復後に、本日分の端末残り Energy を同期する */
export function syncDeviceEnergyRemaining(remaining: number, userId?: string | null): void {
  const today = getDeviceTodayISODate();
  const lock = readDeviceEnergyGrant();
  if (lock.grantDate !== today) return;
  writeDeviceEnergyGrant(today, remaining, userId ?? lock.subject);
}

/**
 * 日次の無料 Energy 付与を端末ロック付きで解決する。
 * - 開発者: 制限なし（記録も更新しない）
 * - この端末で本日未付与: 通常リフィルし、日付と残りを記録
 * - この端末で本日付与済み + 別アカウント: 二重の日次付与は出さず、残り Energy を引き継ぐ
 */
export function resolveDeviceLockedDailyEnergy(
  input: ResolveDeviceEnergyInput
): ResolveDeviceEnergyResult {
  const today = input.today ?? getDeviceTodayISODate();
  const maxEnergy = input.maxEnergy ?? DEFAULT_MAX_ENERGY;
  const currentEnergy = Number.isFinite(input.energy) ? input.energy : 0;
  const lastRefill = input.lastEnergyRefillDateISO;
  const subject = normalizeSubject(input.userId);

  if (input.isDeveloper) {
    return {
      energy: currentEnergy,
      lastEnergyRefillDateISO: lastRefill,
      didGrantFreeEnergy: false,
    };
  }

  const lock = readDeviceEnergyGrant();
  const deviceGrantedToday = lock.grantDate === today;
  const sameSubject = deviceGrantedToday && normalizeSubject(lock.subject) === subject;

  if (lastRefill === today) {
    if (!deviceGrantedToday) {
      writeDeviceEnergyGrant(today, currentEnergy, subject);
    } else if (sameSubject) {
      writeDeviceEnergyGrant(today, currentEnergy, subject);
    }
    return {
      energy: currentEnergy,
      lastEnergyRefillDateISO: today,
      didGrantFreeEnergy: false,
    };
  }

  if (deviceGrantedToday) {
    const inherited = Math.max(0, lock.remaining ?? 0);
    writeDeviceEnergyGrant(today, inherited, subject);
    return {
      energy: inherited,
      lastEnergyRefillDateISO: today,
      didGrantFreeEnergy: false,
    };
  }

  const granted = applyDailyEnergyRefill(currentEnergy, maxEnergy);
  writeDeviceEnergyGrant(today, granted, subject);
  return {
    energy: granted,
    lastEnergyRefillDateISO: today,
    didGrantFreeEnergy: granted !== currentEnergy || lastRefill !== today,
  };
}

// ==========================================
// 同一端末での無限 7 日間トライアル防止
// ==========================================
// 端末（localStorage / Cookie）に「トライアルを開始したアカウント ID」を 1 つだけ記録する。
// 別の Google アカウントでログインしても、同じ端末で既に別アカウントがトライアルを開始していて、
// ログインした側が有料会員でなければ「この端末のトライアルは使用済み」としてロックする。
// 開発者アカウントは除外。※ ブラウザのデータ消去までは防げない（端末識別の限界）。

/** この端末でトライアルを開始したアカウント ID。未記録なら null */
export function readDeviceTrialAccountId(): string | null {
  const raw = readStorage(DEVICE_TRIAL_ACCOUNT_KEY);
  const trimmed = raw?.trim();
  return trimmed ? trimmed : null;
}

/**
 * この端末のトライアルを `userId` のものとして記録する（既に別アカウントが記録済みなら上書きしない）。
 * @returns 記録後の持ち主アカウント ID
 */
export function claimDeviceTrial(userId: string): string {
  const existing = readDeviceTrialAccountId();
  if (existing) return existing;
  writeStorage(DEVICE_TRIAL_ACCOUNT_KEY, userId, DEVICE_TRIAL_COOKIE_MAX_AGE_SECONDS);
  return userId;
}

/** 別アカウントがこの端末でトライアル済みで、このアカウントが開発者でも有料会員でもなければ true */
export function isDeviceTrialUsedByOtherAccount(input: {
  userId: string;
  isDeveloper: boolean;
  isActiveSubscriber: boolean;
}): boolean {
  if (input.isDeveloper || input.isActiveSubscriber) return false;
  const owner = readDeviceTrialAccountId();
  return owner !== null && owner !== input.userId;
}