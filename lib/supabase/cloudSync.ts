// ==========================================
// Apex Suite: Math Lab - Realtime cloud sync engine
// ==========================================
// Google ログイン中の学習データ正本は Supabase `user_app_data`。
// load はクラウドでストアを完全上書きし、save は 1 秒デバウンスで upsert する。
// Pull が完了して `isHydratedFromCloud` が true になるまで、save は一切実行しない（上書き消去の防止）。
// ユーザー ID は必ず supabase.auth.getUser() で確定し、RLS（auth.uid() = user_id）を通す。

import {
  USER_APP_DATA_TABLE,
  appDataRowToSnapshot,
  emptyDailyQuestSnapshot,
  levelFieldsFromXp,
  snapshotToAppDataRow,
  type UserAppDataRow,
  type UserProgressSnapshot,
} from '@/lib/supabase/progress';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { onProgressDirty } from '@/lib/supabase/progressDirty';
import { getAllCustomSolutionNotes, replaceAllCustomSolutionNotes } from '@/lib/storage/customSolutionNotesStore';
import { getAllPatternOverrides, replaceAllPatternOverrides } from '@/lib/storage/patternStrategyStore';
import {
  getAllSolvedProblemRecords,
  replaceAllSolvedProblemRecords,
} from '@/lib/storage/solvedProblemsStore';
import {
  mergePatternNoteMaps,
  mirrorPatternNotesToLegacyStores,
  patternNotesToOverrides,
} from '@/lib/storage/patternNotes';
import { useCatalogStore } from '@/lib/store/catalogStore';
import { useCloudSyncStore } from '@/lib/store/cloudSyncStore';
import { useDailyQuestStore } from '@/lib/store/dailyQuestStore';
import {
  normalizeDailyQuestMode,
  normalizeExcludedUnitIds,
  normalizePatternHistory,
} from '@/lib/engine/patternHistory';
import {
  earliestTrialStart,
  normalizeSubscriptionStatus,
  normalizeTrialStartedAt,
} from '@/lib/engine/subscription';
import { syncSubscriptionFromPortal } from '@/lib/engine/subscriptionCheck';
import { useAppToastStore } from '@/lib/store/appToastStore';
import { useUserStore } from '@/lib/store/userStore';

const PUSH_DEBOUNCE_MS = 1000;

let applyingRemote = false;
let signedInUserId: string | null = null;
let lastPushedAt: string | null = null;
let pushTimer: ReturnType<typeof setTimeout> | null = null;
let autoPushStarted = false;
let unsubscribeUserStore: (() => void) | null = null;
let unsubscribeQuestStore: (() => void) | null = null;
let unsubscribeDirty: (() => void) | null = null;

export function isApplyingCloudData(): boolean {
  return applyingRemote;
}

export function getLastCloudPushedAt(): string | null {
  return lastPushedAt;
}

export function setCloudSyncUserId(userId: string | null): void {
  const changed = signedInUserId !== userId;
  signedInUserId = userId;
  // サインアウト・別アカウントへの切替では、必ずロックを閉じて再度 Pull を完了させる。
  if (changed) {
    useCloudSyncStore.getState().setHydratedFromCloud(false);
  }
  if (!userId && pushTimer) {
    clearTimeout(pushTimer);
    pushTimer = null;
  }
}

export function collectUserDataSnapshot(): UserProgressSnapshot {
  const state = useUserStore.getState();
  const quests = useDailyQuestStore.getState();
  return {
    totalXp: state.totalXp,
    streakDays: state.streakDays,
    lastActiveDateISO: state.lastActiveDateISO,
    lastStreakGrantDateISO: state.lastStreakGrantDateISO,
    energy: state.energy,
    maxEnergy: state.maxEnergy,
    lastEnergyRefillDateISO: state.lastEnergyRefillDateISO,
    progressUpdatedAt: state.progressUpdatedAt ?? new Date().toISOString(),
    clearedPatternIds: [...new Set([...state.clearedPatternIds, ...state.masteredPatterns])],
    patternHistory: state.patternHistory,
    dailyQuestMode: state.dailyQuestMode,
    excludedUnitIds: state.excludedUnitIds,
    trialStartedAt: state.trialStartedAt,
    subscriptionStatus: state.subscriptionStatus,
    discoveredPatterns: state.discoveredPatterns,
    patternNotes: state.patternNotes,
    patternCustomNames: state.patternCustomNames,
    patternVariantCounts: state.patternVariantCounts,
    patternVariants: state.patternVariants,
    customFiles: state.customFiles,
    unlockedWeaponIds: state.unlockedWeaponIds,
    masteredWeaponIds: state.masteredWeaponIds,
    currentDifficulty: state.currentDifficulty,
    difficultyScaleVersion: state.difficultyScaleVersion,
    consecutiveCorrect: state.consecutiveCorrect,
    consecutiveIncorrect: state.consecutiveIncorrect,
    solutionNotes: getAllCustomSolutionNotes(),
    strategyOverrides: {
      ...getAllPatternOverrides(),
      ...patternNotesToOverrides(state.patternNotes),
    },
    dailyQuests: {
      dateISO: quests.dateISO,
      questCount: quests.questCount,
      quests: quests.quests,
      rewardsClaimedToday: quests.rewardsClaimedToday,
    },
    solvedProblems: getAllSolvedProblemRecords(),
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function snapshotFromState(state?: unknown): UserProgressSnapshot {
  const live = collectUserDataSnapshot();
  if (!state || typeof state !== 'object') return live;
  const source = asRecord(state);
  const daily = asRecord(source.dailyQuests);
  return {
    ...live,
    totalXp:
      typeof source.totalXp === 'number'
        ? source.totalXp
        : typeof source.xp === 'number'
          ? source.xp
          : live.totalXp,
    streakDays: typeof source.streakDays === 'number' ? source.streakDays : live.streakDays,
    lastActiveDateISO:
      typeof source.lastActiveDateISO === 'string' || source.lastActiveDateISO === null
        ? (source.lastActiveDateISO as string | null)
        : live.lastActiveDateISO,
    lastStreakGrantDateISO:
      typeof source.lastStreakGrantDateISO === 'string' || source.lastStreakGrantDateISO === null
        ? (source.lastStreakGrantDateISO as string | null)
        : live.lastStreakGrantDateISO,
    energy: typeof source.energy === 'number' ? source.energy : live.energy,
    maxEnergy: typeof source.maxEnergy === 'number' ? source.maxEnergy : live.maxEnergy,
    lastEnergyRefillDateISO:
      typeof source.lastEnergyRefillDateISO === 'string' || source.lastEnergyRefillDateISO === null
        ? (source.lastEnergyRefillDateISO as string | null)
        : live.lastEnergyRefillDateISO,
    progressUpdatedAt:
      typeof source.progressUpdatedAt === 'string' ? source.progressUpdatedAt : live.progressUpdatedAt,
    clearedPatternIds: Array.isArray(source.clearedPatternIds)
      ? (source.clearedPatternIds as string[])
      : Array.isArray(source.masteredPatterns)
        ? (source.masteredPatterns as string[])
        : live.clearedPatternIds,
    patternHistory: source.patternHistory
      ? normalizePatternHistory(source.patternHistory)
      : live.patternHistory,
    dailyQuestMode:
      source.dailyQuestMode !== undefined
        ? normalizeDailyQuestMode(source.dailyQuestMode)
        : live.dailyQuestMode,
    excludedUnitIds: Array.isArray(source.excludedUnitIds)
      ? normalizeExcludedUnitIds(source.excludedUnitIds)
      : live.excludedUnitIds,
    trialStartedAt:
      source.trialStartedAt !== undefined
        ? normalizeTrialStartedAt(source.trialStartedAt)
        : live.trialStartedAt,
    subscriptionStatus:
      source.subscriptionStatus !== undefined
        ? normalizeSubscriptionStatus(source.subscriptionStatus)
        : live.subscriptionStatus,
    discoveredPatterns: Array.isArray(source.discoveredPatterns)
      ? (source.discoveredPatterns as UserProgressSnapshot['discoveredPatterns'])
      : live.discoveredPatterns,
    patternNotes:
      source.patternNotes && typeof source.patternNotes === 'object'
        ? (source.patternNotes as UserProgressSnapshot['patternNotes'])
        : live.patternNotes,
    patternCustomNames:
      source.patternCustomNames && typeof source.patternCustomNames === 'object'
        ? (source.patternCustomNames as Record<string, string>)
        : live.patternCustomNames,
    patternVariantCounts:
      source.patternVariantCounts && typeof source.patternVariantCounts === 'object'
        ? (source.patternVariantCounts as Record<string, number>)
        : live.patternVariantCounts,
    patternVariants:
      source.patternVariants && typeof source.patternVariants === 'object'
        ? (source.patternVariants as UserProgressSnapshot['patternVariants'])
        : live.patternVariants,
    customFiles: Array.isArray(source.customFiles)
      ? (source.customFiles as UserProgressSnapshot['customFiles'])
      : live.customFiles,
    unlockedWeaponIds: Array.isArray(source.unlockedWeaponIds)
      ? (source.unlockedWeaponIds as string[])
      : live.unlockedWeaponIds,
    masteredWeaponIds: Array.isArray(source.masteredWeaponIds)
      ? (source.masteredWeaponIds as string[])
      : live.masteredWeaponIds,
    currentDifficulty:
      typeof source.currentDifficulty === 'number' ? source.currentDifficulty : live.currentDifficulty,
    consecutiveCorrect:
      typeof source.consecutiveCorrect === 'number' ? source.consecutiveCorrect : live.consecutiveCorrect,
    consecutiveIncorrect:
      typeof source.consecutiveIncorrect === 'number' ? source.consecutiveIncorrect : live.consecutiveIncorrect,
    solutionNotes:
      source.solutionNotes && typeof source.solutionNotes === 'object'
        ? (source.solutionNotes as UserProgressSnapshot['solutionNotes'])
        : live.solutionNotes,
    dailyQuests:
      source.dailyQuests && typeof source.dailyQuests === 'object'
        ? {
            dateISO: typeof daily.dateISO === 'string' ? daily.dateISO : live.dailyQuests.dateISO,
            questCount: typeof daily.questCount === 'number' ? daily.questCount : live.dailyQuests.questCount,
            quests: Array.isArray(daily.quests) ? (daily.quests as UserProgressSnapshot['dailyQuests']['quests']) : live.dailyQuests.quests,
            rewardsClaimedToday:
              typeof daily.rewardsClaimedToday === 'number'
                ? daily.rewardsClaimedToday
                : live.dailyQuests.rewardsClaimedToday,
          }
        : live.dailyQuests,
    solvedProblems: Array.isArray(source.solvedProblems)
      ? (source.solvedProblems as UserProgressSnapshot['solvedProblems'])
      : Array.isArray(source.mistakeHistory)
        ? (source.mistakeHistory as UserProgressSnapshot['solvedProblems'])
        : live.solvedProblems,
  };
}

export function hydrateStoresFromSnapshot(snapshot: UserProgressSnapshot, userId?: string | null): void {
  applyingRemote = true;
  try {
    const xp = levelFieldsFromXp(snapshot.totalXp);
    const mastered = snapshot.clearedPatternIds;
    // トライアル開始日は「クラウド」と「この端末」のうち早い方を採用（ログインのたびに 7 日が延長されないように）。
    // 課金状態はクラウドを正とするが、端末側で期限切れ判定済みなら expired を維持する。
    const liveUser = useUserStore.getState();
    const mergedTrialStartedAt = earliestTrialStart(snapshot.trialStartedAt, liveUser.trialStartedAt);
    const mergedSubscriptionStatus =
      snapshot.subscriptionStatus === 'active'
        ? 'active'
        : snapshot.subscriptionStatus === 'expired' || liveUser.subscriptionStatus === 'expired'
          ? 'expired'
          : 'trial';
    useUserStore.setState({
      ...xp,
      streakDays: snapshot.streakDays,
      lastActiveDateISO: snapshot.lastActiveDateISO,
      lastStreakGrantDateISO: snapshot.lastStreakGrantDateISO,
      energy: snapshot.energy,
      maxEnergy: snapshot.maxEnergy,
      lastEnergyRefillDateISO: snapshot.lastEnergyRefillDateISO,
      progressUpdatedAt: snapshot.progressUpdatedAt,
      clearedPatternIds: mastered,
      masteredPatterns: mastered,
      patternHistory: snapshot.patternHistory,
      dailyQuestMode: snapshot.dailyQuestMode,
      excludedUnitIds: snapshot.excludedUnitIds,
      trialStartedAt: mergedTrialStartedAt,
      subscriptionStatus: mergedSubscriptionStatus,
      discoveredPatterns: snapshot.discoveredPatterns,
      patternNotes: snapshot.patternNotes,
      patternCustomNames: snapshot.patternCustomNames,
      patternVariantCounts: snapshot.patternVariantCounts,
      patternVariants: snapshot.patternVariants,
      customFiles: snapshot.customFiles,
      unlockedWeaponIds: snapshot.unlockedWeaponIds,
      masteredWeaponIds: snapshot.masteredWeaponIds,
      currentDifficulty: snapshot.currentDifficulty,
      difficultyScaleVersion: snapshot.difficultyScaleVersion,
      consecutiveCorrect: snapshot.consecutiveCorrect,
      consecutiveIncorrect: snapshot.consecutiveIncorrect,
      isGuestDemo: false,
      // このストアの持ち主を明示（リロード後・別アカウントログイン時の汚染検知に使う）
      ...(userId ? { currentSyncedUserId: userId } : {}),
    });
    replaceAllCustomSolutionNotes(snapshot.solutionNotes);
    replaceAllPatternOverrides(snapshot.strategyOverrides);
    replaceAllSolvedProblemRecords(snapshot.solvedProblems);
    const mergedNotes = mergePatternNoteMaps(snapshot.patternNotes, useUserStore.getState().patternNotes);
    useUserStore.setState({ patternNotes: mergedNotes });
    mirrorPatternNotesToLegacyStores(mergedNotes);

    const daily = snapshot.dailyQuests ?? emptyDailyQuestSnapshot();
    useDailyQuestStore.setState({
      dateISO: daily.dateISO,
      questCount: daily.questCount,
      quests: daily.quests,
      rewardsClaimedToday: daily.rewardsClaimedToday,
    });
    useDailyQuestStore.getState().ensureToday();
    useUserStore.getState().applyDeviceEnergyLock(userId ?? null);
    useCatalogStore.getState().preload();
  } finally {
    applyingRemote = false;
  }
}

/**
 * 端末に残っている学習データを完全に消して、真っさらな初期値（XP=0 / Level=1 / 空配列）に戻す。
 * Zustand ストア・デイリークエスト・LocalStorage キャッシュ（解法ノート・戦略メモ・解答履歴・旧発掘パターン）が対象。
 * ログアウト時と、ログインユーザー ID が変わった瞬間に呼ぶ。
 */
export function resetAllLocalUserData(): void {
  const wasApplying = applyingRemote;
  applyingRemote = true; // リセット中の set が自動保存（Push）を予約しないように
  try {
    if (pushTimer) {
      clearTimeout(pushTimer);
      pushTimer = null;
    }
    useUserStore.getState().resetToDefault();
    useDailyQuestStore.getState().resetToDefault();
    replaceAllCustomSolutionNotes({});
    replaceAllPatternOverrides({});
    replaceAllSolvedProblemRecords([]);
    lastPushedAt = null;
  } finally {
    applyingRemote = wasApplying;
  }
}

/**
 * 認証セッション確立後、クラウド取得より前に呼ぶ。
 * ストアの持ち主（currentSyncedUserId）が今回の user.id と違えば（ゲスト領域・別アカウント含む）完全リセットし、
 * その後で今回の user.id を持ち主として記録する。
 * @returns リセットを行ったか
 */
export function bindStoresToUser(userId: string): boolean {
  const owner = useUserStore.getState().currentSyncedUserId;
  let didReset = false;
  if (owner !== userId) {
    console.info('[cloudSync] ストアの持ち主が変わったため、ローカルデータを初期化します', {
      from: owner ?? 'guest',
      to: userId,
    });
    resetAllLocalUserData();
    didReset = true;
  }
  useUserStore.getState().setCurrentSyncedUserId(userId);
  return didReset;
}

/** ログアウト時: 以前ログインしていた端末のデータだけを消す（ゲストの体験データはそのまま残す） */
export function resetLocalDataOnSignOut(): void {
  if (useUserStore.getState().currentSyncedUserId === null) return;
  resetAllLocalUserData();
}

function extractErrorMessage(error: unknown): string {
  if (typeof error === 'string' && error.trim()) return error.trim();
  if (error instanceof Error && error.message.trim()) return error.message.trim();
  if (error && typeof error === 'object') {
    const record = error as { message?: string; details?: string; hint?: string };
    if (typeof record.message === 'string' && record.message.trim()) return record.message.trim();
    if (typeof record.details === 'string' && record.details.trim()) return record.details.trim();
    if (typeof record.hint === 'string' && record.hint.trim()) return record.hint.trim();
  }
  return 'unknown error';
}

function isNoRowResult(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const record = error as { code?: string; message?: string; details?: string };
  const text = `${record.code ?? ''} ${record.message ?? ''} ${record.details ?? ''}`.toLowerCase();
  return (
    record.code === 'PGRST116' ||
    text.includes('0 rows') ||
    text.includes('no rows') ||
    text.includes('multiple (or no) rows')
  );
}

function markCloudSynced(): void {
  useCloudSyncStore.getState().setSynced();
  const toast = useAppToastStore.getState();
  // 前回の失敗通知だけを消す（手動同期の完了メッセージなどは消さない）
  if (toast.message?.startsWith('同期エラー')) {
    toast.clearToast();
  }
}

function extractErrorCode(error: unknown): string {
  if (error && typeof error === 'object') {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string' || typeof code === 'number') return String(code);
  }
  return 'n/a';
}

/** 同期失敗時は具体的な error.message と error.code を必ずコンソールへ出す */
function logSyncError(context: string, error: unknown): void {
  console.error(`[cloudSync] ${context}`, {
    message: extractErrorMessage(error),
    code: extractErrorCode(error),
    error,
  });
}

/** 1 回目の失敗。握りつぶさずコンソールへ出し、自動で 1 回だけ再試行する */
function notifyCloudSyncRetry(error: unknown, context: string): void {
  logSyncError(context, error);
  useCloudSyncStore.getState().setSyncing();
}

/** 再試行も失敗した最終エラー。画面に `同期エラー: ${error.message}` を出し、インジケーターも赤にする */
function reportCloudSyncFailure(error: unknown, context: string): void {
  logSyncError(context, error);
  const message = extractErrorMessage(error);
  useCloudSyncStore.getState().setError(message);
  useAppToastStore.getState().showToast(`同期エラー: ${message}`, 'error');
}

type BrowserSupabase = NonNullable<ReturnType<typeof getSupabaseBrowserClient>>;

/**
 * 同期に使うユーザー ID は必ず `supabase.auth.getUser()` で確定する。
 * RLS（auth.uid() = user_id）を確実に通すため、呼び出し側から渡された ID は信用せず、
 * サーバー検証済みのセッションのユーザー ID を使う。
 */
async function resolveAuthUserId(supabase: BrowserSupabase, hintUserId?: string): Promise<string> {
  const { data, error } = await supabase.auth.getUser();
  if (error) throw error;
  const authId = data.user?.id;
  useCloudSyncStore.getState().setAccountEmail(data.user?.email ?? null);
  if (!authId) throw new Error('認証セッションがありません（auth.getUser() がユーザーを返しませんでした）');
  if (hintUserId && hintUserId !== authId) {
    console.warn('[cloudSync] 渡されたユーザー ID と auth.getUser() の ID が異なるため、後者を使用します', {
      hintUserId,
      authId,
    });
  }
  return authId;
}

async function insertInitialUserRow(userId: string): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) throw new Error('Supabase クライアントを初期化できません');

  const snapshot = collectUserDataSnapshot();
  const updatedAt = new Date().toISOString();
  const row = snapshotToAppDataRow(userId, {
    ...snapshot,
    progressUpdatedAt: updatedAt,
  });
  const { error } = await supabase.from(USER_APP_DATA_TABLE).insert({
    ...row,
    user_id: userId,
    updated_at: updatedAt,
  });

  if (error) {
    const record = error as { code?: string };
    if (record.code === '23505') {
      const { data } = await supabase
        .from(USER_APP_DATA_TABLE)
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();
      if (data) {
        hydrateStoresFromSnapshot(appDataRowToSnapshot(data as UserAppDataRow), userId);
        lastPushedAt = (data as UserAppDataRow).updated_at ?? updatedAt;
        return;
      }
    }
    throw error;
  }
  lastPushedAt = updatedAt;
}

async function loadUserDataFromCloudOnce(hintUserId: string): Promise<boolean> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) throw new Error('Supabase クライアントを初期化できません');

  useCloudSyncStore.getState().setSyncing();
  const userId = await resolveAuthUserId(supabase, hintUserId);

  // ① 持ち主の記録と、別ユーザーならストア完全リセット（クラウド取得より前に必ず行う）
  bindStoresToUser(userId);

  // ② 該当 user_id のレコードを SELECT
  const { data, error } = await supabase
    .from(USER_APP_DATA_TABLE)
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  if (error && !isNoRowResult(error)) {
    throw error;
  }

  // ③ データがあればクラウドで完全上書き（LocalStorage には負けない）
  if (data) {
    hydrateStoresFromSnapshot(appDataRowToSnapshot(data as UserAppDataRow), userId);
    lastPushedAt = (data as UserAppDataRow).updated_at ?? null;
    // Pull → ストア反映が済んだ「後」にだけ自動保存のロックを解除する。
    useCloudSyncStore.getState().setHydratedFromCloud(true);
    markCloudSynced();
    // 同期タイミングでも中央決済APIへ非同期照会（失敗しても学習同期は成功扱い）
    const email = useCloudSyncStore.getState().accountEmail;
    void syncSubscriptionFromPortal({
      email,
      isDeveloper: useUserStore.getState().isDeveloper,
    });
    return true;
  }

  // ④ 行が無い（新規アカウント）場合。他アカウント・ゲストのデータは bindStoresToUser で消去済みなので、
  //    ストアは完全な初期値（XP=0 / Level=1 / 空ファイル）のまま新規 INSERT する。
  await insertInitialUserRow(userId);
  useCloudSyncStore.getState().setHydratedFromCloud(true);
  markCloudSynced();
  const email = useCloudSyncStore.getState().accountEmail;
  void syncSubscriptionFromPortal({
    email,
    isDeveloper: useUserStore.getState().isDeveloper,
  });
  return true;
}

/**
 * クラウドの学習データを端末へ完全復元する。
 * レコードがなければエラーにせず、現在のストア初期状態で INSERT する。
 */
export async function loadUserDataFromCloud(userId: string): Promise<boolean> {
  if (!userId || !isSupabaseConfigured()) return false;
  if (!getSupabaseBrowserClient()) {
    reportCloudSyncFailure(new Error('Supabase クライアントを初期化できません'), 'クラウド読込に失敗しました');
    return false;
  }

  try {
    return await loadUserDataFromCloudOnce(userId);
  } catch (error) {
    notifyCloudSyncRetry(error, 'user_app_data の読込に失敗しました');
    try {
      await new Promise((resolve) => window.setTimeout(resolve, 700));
      return await loadUserDataFromCloudOnce(userId);
    } catch (retryError) {
      // 読込に失敗している間は isHydratedFromCloud が false のままなので、自動保存はブロックされ続ける。
      reportCloudSyncFailure(retryError, 'user_app_data の読込（再試行）に失敗しました');
      return false;
    }
  }
}

/**
 * ストアの最新状態を `user_app_data` へ upsert する。
 */
export async function saveUserDataToCloud(hintUserId: string, state?: unknown): Promise<boolean> {
  if (!hintUserId || !isSupabaseConfigured()) return false;

  // 【レースコンディション防止ロック】
  // クラウドから Pull してストアへ反映し終えるまでは、どんな変更があっても Upsert を 100% ブロックする。
  // （空の新規端末の初期状態が、クラウド上の既存データを上書き消去するのを防ぐ）
  if (!useCloudSyncStore.getState().isHydratedFromCloud) {
    console.warn('[cloudSync] クラウドからの読み込みが完了するまで保存をブロックしました');
    return false;
  }

  const supabase = getSupabaseBrowserClient();
  if (!supabase) {
    reportCloudSyncFailure(new Error('Supabase クライアントを初期化できません'), 'クラウド保存に失敗しました');
    return false;
  }

  useCloudSyncStore.getState().setSyncing();

  let userId: string;
  try {
    userId = await resolveAuthUserId(supabase, hintUserId);
  } catch (error) {
    reportCloudSyncFailure(error, 'auth.getUser() によるセッション取得に失敗しました');
    return false;
  }

  // getUser() の待機中にロックが閉じられた（サインアウト・別ユーザー）場合は保存しない。
  if (!useCloudSyncStore.getState().isHydratedFromCloud) return false;

  // ストアの持ち主と認証ユーザーが違う場合は、他人のデータを書き込まないよう必ず止める。
  const owner = useUserStore.getState().currentSyncedUserId;
  if (owner !== userId) {
    console.error('[cloudSync] ストアの持ち主と認証ユーザーが一致しないため保存を中止しました', {
      owner,
      userId,
    });
    return false;
  }

  const snapshot = snapshotFromState(state);
  const updatedAt = new Date().toISOString();
  const row = snapshotToAppDataRow(userId, {
    ...snapshot,
    progressUpdatedAt: updatedAt,
  });

  try {
    const { error } = await supabase.from(USER_APP_DATA_TABLE).upsert(
      { ...row, user_id: userId, updated_at: updatedAt },
      { onConflict: 'user_id' }
    );
    if (error) throw error;
    lastPushedAt = updatedAt;
    markCloudSynced();
    return true;
  } catch (error) {
    notifyCloudSyncRetry(error, 'user_app_data の保存に失敗しました');
    try {
      await new Promise((resolve) => window.setTimeout(resolve, 700));
      const { error: retryError } = await supabase.from(USER_APP_DATA_TABLE).upsert(
        { ...row, user_id: userId, updated_at: new Date().toISOString() },
        { onConflict: 'user_id' }
      );
      if (retryError) throw retryError;
      lastPushedAt = updatedAt;
      markCloudSynced();
      return true;
    } catch (retryError) {
      reportCloudSyncFailure(retryError, 'user_app_data の保存（再試行）に失敗しました');
      return false;
    }
  }
}

export function applyRemoteAppDataRow(row: UserAppDataRow, userId: string): void {
  if (!row || typeof row !== 'object') return;
  if (row.updated_at && row.updated_at === lastPushedAt) return;
  hydrateStoresFromSnapshot(appDataRowToSnapshot(row), userId);
  lastPushedAt = row.updated_at ?? lastPushedAt;
  markCloudSynced();
}

export function scheduleCloudSave(): void {
  if (applyingRemote || !signedInUserId || !isSupabaseConfigured()) return;
  // Pull が完了するまで自動保存は予約もしない（isHydratedFromCloud === false のロック）。
  if (!useCloudSyncStore.getState().isHydratedFromCloud) return;
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => {
    pushTimer = null;
    if (applyingRemote || !signedInUserId) return;
    if (!useCloudSyncStore.getState().isHydratedFromCloud) return;
    void saveUserDataToCloud(signedInUserId, collectUserDataSnapshot());
  }, PUSH_DEBOUNCE_MS);
}

export async function flushCloudSave(): Promise<void> {
  if (pushTimer) {
    clearTimeout(pushTimer);
    pushTimer = null;
  }
  if (applyingRemote || !signedInUserId) return;
  if (!useCloudSyncStore.getState().isHydratedFromCloud) return;
  await saveUserDataToCloud(signedInUserId, collectUserDataSnapshot());
}

let manualSyncInflight: Promise<boolean> | null = null;

/**
 * 手動の強制同期。
 * - すでに Pull 済み: 先に未保存の変更を Push してから、最新を Pull（他端末の更新を取り込む）。
 * - まだ Pull 済みでない: まず Pull（成功するとロック解除）。ロック中の Push は行わない。
 * 連打されても同時に 1 本だけ実行する。
 */
export function syncNowWithCloud(): Promise<boolean> {
  if (manualSyncInflight) return manualSyncInflight;
  manualSyncInflight = (async () => {
    const userId = signedInUserId;
    if (!userId || !isSupabaseConfigured()) return false;
    if (pushTimer) {
      clearTimeout(pushTimer);
      pushTimer = null;
    }
    const toast = useAppToastStore.getState();
    if (useCloudSyncStore.getState().isHydratedFromCloud) {
      const pushed = await saveUserDataToCloud(userId, collectUserDataSnapshot());
      if (!pushed) {
        // 具体的な理由は reportCloudSyncFailure が `同期エラー: ○○` として表示済み。未表示の場合だけ補う。
        if (useCloudSyncStore.getState().status !== 'error') {
          toast.showToast('同期エラー: クラウドへ保存できませんでした', 'error');
        }
        return false;
      }
    }
    const pulled = await loadUserDataFromCloud(userId);
    if (!pulled) {
      if (useCloudSyncStore.getState().status !== 'error') {
        toast.showToast('同期エラー: クラウドから取得できませんでした', 'error');
      }
      return false;
    }
    const email = useCloudSyncStore.getState().accountEmail;
    toast.showToast(`クラウド同期完了${email ? ` (Account: ${email})` : ''}`, 'success');
    return true;
  })().finally(() => {
    manualSyncInflight = null;
  });
  return manualSyncInflight;
}

/** ログイン中のストア更新を 1 秒デバウンスでクラウドへ送る。 */
export function startCloudSyncAutoPush(): () => void {
  if (autoPushStarted) {
    return stopCloudSyncAutoPush;
  }
  autoPushStarted = true;
  unsubscribeUserStore = useUserStore.subscribe(() => {
    scheduleCloudSave();
  });
  unsubscribeQuestStore = useDailyQuestStore.subscribe(() => {
    scheduleCloudSave();
  });
  unsubscribeDirty = onProgressDirty(() => {
    scheduleCloudSave();
  });
  return stopCloudSyncAutoPush;
}

export function stopCloudSyncAutoPush(): void {
  if (pushTimer) {
    clearTimeout(pushTimer);
    pushTimer = null;
  }
  unsubscribeUserStore?.();
  unsubscribeQuestStore?.();
  unsubscribeDirty?.();
  unsubscribeUserStore = null;
  unsubscribeQuestStore = null;
  unsubscribeDirty = null;
  autoPushStarted = false;
}
