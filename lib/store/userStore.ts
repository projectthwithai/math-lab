// ==========================================
// Apex Suite: Math Lab - Global User Store (Zustand)
// ==========================================
// アプリ全体で共有する「ユーザー状態」の単一の情報源（Single Source of Truth）。
// - 獲得XP・プレイヤーレベル
// - 連続学習ストリーク（日数）
// - Energy（スタミナ。1日1回リフィル。同一端末での無料300の二重付与は deviceLock で防止）
// - クリアした解法パターンIDリスト（パターン図鑑・デイリーミッションが参照する）
// - 発掘パターン（discoveredPatterns。図鑑保存 → 単元演習の出題プール）
// - 解法メモ（patternNotes。patternId をキーに図鑑・ワークスペースで共有）
// - アダプティブ出題エンジンの難易度状態
//
// `zustand/middleware` の `persist` でlocalStorageに自動保存される。
// Next.js App RouterでのSSR/クライアント間のハイドレーションミスマッチを防ぐため
// `skipHydration: true` にし、`components/layout/UserStoreHydrator.tsx` が
// マウント後（クライアントのみ）に明示的に`rehydrate()`を呼び出す設計。

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type {
  CustomProblemFile,
  DailyQuestMode,
  GeneratedProblem,
  PatternHistoryEntry,
  PatternNotesMap,
  PatternVariant,
  SolutionPattern,
} from '@/types/mathLab';
import {
  collectLegacyPatternNotes,
  mergePatternNoteMaps,
  mirrorPatternNotesToLegacyStores,
  normalizePatternNotes,
} from '@/lib/storage/patternNotes';
import {
  advanceAdaptiveDifficulty,
  applyXpGain,
  computeXpReward,
  type XpGainResult,
} from '@/lib/engine/adaptiveEngine';
import {
  DEFAULT_MAX_ENERGY,
  DAILY_QUEST_ENERGY_REWARD,
  ENERGY_OVERCAP_MAX,
  LEGACY_MAX_ENERGY,
  applyEnergyReward,
} from '@/lib/engine/energyCosts';
import {
  resolveDeviceLockedDailyEnergy,
  syncDeviceEnergyRemaining,
} from '@/lib/engine/deviceLock';
import { clampDifficulty, DEFAULT_DIFFICULTY, DIFFICULTY_SCALE_VERSION, migrateStoredDifficulty } from '@/lib/engine/difficultyScale';
import { isProblemPracticedFromLogs } from '@/lib/engine/customFileProblem';
import { hasDeveloperPrivileges } from '@/lib/auth/developerAccess';
import { normalizeDailyQuestMode, normalizeExcludedUnitIds, normalizePatternHistory } from '@/lib/engine/patternHistory';
import {
  PAID_DAILY_ENERGY,
  normalizeSubscriptionStatus,
  normalizeTrialStartedAt,
  resolveAccessState,
  resolveSubscriptionStatus,
  type SubscriptionStatus,
} from '@/lib/engine/subscription';
import {
  findSolutionPatternById,
  getCompletionSummary,
  getWeaknessRadarData,
  type PatternCompletionSummary,
  type WeaknessRadarAxis,
} from '@/data/patternsData';

export { DEFAULT_MAX_ENERGY, DAILY_QUEST_ENERGY_REWARD, ENERGY_OVERCAP_MAX };
export type { CustomDailyQuest } from '@/types/mathLab';

function nextMasteredIds(ids: string[]): { clearedPatternIds: string[]; masteredPatterns: string[] } {
  return { clearedPatternIds: ids, masteredPatterns: ids };
}

function stampProgress(): string {
  return new Date().toISOString();
}

/** プラン別の 1 日あたり Energy（トライアル 150 / 有料 300）。開発者は別途バイパスされるので 300 を返す */
function dailyEnergyAllowance(state: {
  isDeveloper: boolean;
  subscriptionStatus: SubscriptionStatus;
  trialStartedAt: string | null;
  deviceTrialBlocked: boolean;
}): number {
  return (
    resolveAccessState({
      isDeveloper: state.isDeveloper || hasDeveloperPrivileges(),
      subscriptionStatus: state.subscriptionStatus,
      trialStartedAt: state.trialStartedAt,
      deviceTrialBlocked: state.deviceTrialBlocked,
      now: Date.now(),
    }).dailyEnergy ?? DEFAULT_MAX_ENERGY
  );
}

/** ペイウォールでロック中か（ロック中は Energy を消費する操作を拒否する） */
function isAccessLocked(state: {
  isDeveloper: boolean;
  subscriptionStatus: SubscriptionStatus;
  trialStartedAt: string | null;
  deviceTrialBlocked: boolean;
}): boolean {
  return resolveAccessState({
    isDeveloper: state.isDeveloper || hasDeveloperPrivileges(),
    subscriptionStatus: state.subscriptionStatus,
    trialStartedAt: state.trialStartedAt,
    deviceTrialBlocked: state.deviceTrialBlocked,
    now: Date.now(),
  }).isLocked;
}

/** 既に履歴があるパターンだけ isMastered を更新する（手動トグルでは演習日時を捏造しない） */
function withMasteredFlag(
  history: Record<string, PatternHistoryEntry>,
  patternId: string,
  isMastered: boolean
): Record<string, PatternHistoryEntry> {
  const entry = history[patternId];
  if (!entry || entry.isMastered === isMastered) return history;
  return { ...history, [patternId]: { ...entry, isMastered } };
}

export const LEGACY_DISCOVERED_PATTERNS_KEY = 'math-lab:discovered-patterns';

function isSolutionPatternLike(value: unknown): value is SolutionPattern {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.id === 'string' &&
    typeof candidate.patternName === 'string' &&
    typeof candidate.strategyText === 'string' &&
    (candidate.subject === 'math' || candidate.subject === 'physics' || candidate.subject === 'chemistry')
  );
}

function readLegacyDiscoveredPatterns(): SolutionPattern[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LEGACY_DISCOVERED_PATTERNS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) return parsed.filter(isSolutionPatternLike);
    if (parsed && typeof parsed === 'object') {
      return Object.values(parsed as Record<string, unknown>)
        .flat()
        .filter(isSolutionPatternLike);
    }
  } catch (error) {
    console.error('[userStore] 旧発掘パターンの読み込みに失敗しました', error);
  }
  return [];
}

function normalizeStringRecord(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object') return {};
  const next: Record<string, string> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (typeof item === 'string' && item.trim()) next[key] = item.trim();
  }
  return next;
}

function normalizeNumberRecord(value: unknown): Record<string, number> {
  if (!value || typeof value !== 'object') return {};
  const next: Record<string, number> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    const parsed = typeof item === 'number' ? item : Number(item);
    if (Number.isFinite(parsed) && parsed > 0) next[key] = Math.round(parsed);
  }
  return next;
}

function isGeneratedProblemLike(value: unknown): value is PatternVariant['problem'] {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return typeof candidate.id === 'string' && typeof candidate.questionText === 'string';
}

function normalizePatternVariants(value: unknown): Record<string, PatternVariant[]> {
  if (!value || typeof value !== 'object') return {};
  const next: Record<string, PatternVariant[]> = {};
  for (const [patternId, items] of Object.entries(value as Record<string, unknown>)) {
    if (!Array.isArray(items)) continue;
    const variants = items.filter((item): item is PatternVariant => {
      if (!item || typeof item !== 'object') return false;
      const candidate = item as Record<string, unknown>;
      return (
        typeof candidate.id === 'string' &&
        typeof candidate.patternId === 'string' &&
        typeof candidate.label === 'string' &&
        typeof candidate.styleLabel === 'string' &&
        isGeneratedProblemLike(candidate.problem)
      );
    });
    if (variants.length > 0) next[patternId] = variants;
  }
  return next;
}

function cloneGeneratedProblem(problem: GeneratedProblem): GeneratedProblem {
  return JSON.parse(JSON.stringify(problem)) as GeneratedProblem;
}

function isCustomProblemFileLike(value: unknown): value is CustomProblemFile {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return typeof candidate.id === 'string' && typeof candidate.title === 'string' && Array.isArray(candidate.problems);
}

export function nextCustomFileTitle(files: CustomProblemFile[]): string {
  const used = new Set(files.map((file) => file.title));
  let index = 1;
  while (used.has(`ファイル${index}`)) index += 1;
  return `ファイル${index}`;
}

function newFileId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `file-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function normalizeCustomFiles(value: unknown): CustomProblemFile[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isCustomProblemFileLike).map((file) => {
    const problems = file.problems.filter(isGeneratedProblemLike);
    const problemIds = problems.map((problem) => problem.id);
    return {
      id: file.id,
      title: file.title.trim() || '無題のファイル',
      description: typeof file.description === 'string' ? file.description : undefined,
      createdAt: typeof file.createdAt === 'string' ? file.createdAt : stampProgress(),
      updatedAt: typeof file.updatedAt === 'string' ? file.updatedAt : stampProgress(),
      problemIds,
      problems,
    };
  });
}

function mergeDiscoveredPatterns(
  current: SolutionPattern[],
  incoming: SolutionPattern[]
): { next: SolutionPattern[]; added: SolutionPattern[] } {
  const existingIds = new Set(current.map((pattern) => pattern.id));
  const existingKeys = new Set(current.map((pattern) => `${pattern.unitId ?? ''}::${pattern.patternName}`));
  const added = incoming
    .filter(isSolutionPatternLike)
    .map((pattern) => ({ ...pattern, discovered: true as const }))
    .filter((pattern) => {
      const key = `${pattern.unitId ?? ''}::${pattern.patternName}`;
      if (existingIds.has(pattern.id) || existingKeys.has(key)) return false;
      existingIds.add(pattern.id);
      existingKeys.add(key);
      return true;
    });
  return { next: [...added, ...current], added };
}


function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function toISODate(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function getTodayISODate(): string {
  return toISODate(new Date());
}

function getYesterdayISODate(): string {
  const date = new Date();
  date.setDate(date.getDate() - 1);
  return toISODate(date);
}

export interface RecordAnswerParams {
  isCorrect: boolean;
  /** 解いた問題の難易度（1〜5） */
  difficulty: number;
  hintsUsed?: number;
  /** 正解時、この解法パターンを「攻略済み」として記録する */
  patternId?: string | null;
}

interface UserStoreState {
  // --- XP・レベル ---
  totalXp: number;
  level: number;
  xpIntoCurrentLevel: number;
  xpRequiredForNextLevel: number;

  // --- 連続学習ストリーク（デイリークエスト3問達成で +1） ---
  streakDays: number;
  lastActiveDateISO: string | null;
  /** ストリークを実際に加算した日。アプリ起動では更新しない */
  lastStreakGrantDateISO: string | null;
  /** 3問達成で付与した直後のトースト用。永続化しない */
  pendingStreakCelebration: number | null;

  // --- Energy（スタミナ。標準上限 300。デイリークエスト報酬で最大 400 まで限界突破可） ---
  energy: number;
  maxEnergy: number;
  lastEnergyRefillDateISO: string | null;

  /** 管理者メールでログイン中のみ true。localStorage には保存せず、Auth から再計算する */
  isDeveloper: boolean;

  /** 未ログインの1問お試し体験中。ホームをダッシュボードに切り替える */
  isGuestDemo: boolean;

  /** ローカル進捗の最終更新時刻（Energy の last-write 同期に使う） */
  progressUpdatedAt: string | null;

  // --- パターン図鑑の攻略状況 ---
  /** 制覇済みパターンID（user_pattern_progress / masteredPatterns の正本） */
  clearedPatternIds: string[];
  /** 制覇済みパターンID。clearedPatternIds と同一 */
  masteredPatterns: string[];

  /** パターンごとの最終演習日時・実施回数（図鑑の既習印と自動おまかせ出題が参照する） */
  patternHistory: Record<string, PatternHistoryEntry>;

  // --- デイリークエスト設定（app_state でクラウド同期） ---
  /** auto = 弱点・順番・最古復習の自動おまかせ / custom = 1問ずつ手動設定 */
  dailyQuestMode: DailyQuestMode;
  /** 自動モードで出題対象外にする単元ID */
  excludedUnitIds: string[];
  setDailyQuestPrefs: (prefs: { mode: DailyQuestMode; excludedUnitIds: string[] }) => void;

  // --- 無料トライアル / サブスクリプション（trialStartedAt・subscriptionStatus は app_state でクラウド同期） ---
  /** 初回 Google ログイン時に記録する 7 日間トライアルの開始日時（ISO）。未開始は null */
  trialStartedAt: string | null;
  subscriptionStatus: SubscriptionStatus;
  /** 別アカウントが同じ端末でトライアル済み（端末ローカルの判定。保存・同期しない） */
  deviceTrialBlocked: boolean;
  setDeviceTrialBlocked: (blocked: boolean) => void;
  /** 未開始ならトライアルを今から開始する。開始したら true（有料会員・開発者は何もしない） */
  startTrialIfNeeded: () => boolean;
  /** 7 日経過・未課金なら subscriptionStatus を 'expired' に自動更新する */
  refreshSubscriptionStatus: () => void;
  /** 課金状態の更新（決済確認後・サーバー同期用）。active にすると当日分の Energy を 300 まで補充する */
  setSubscriptionStatus: (status: SubscriptionStatus) => void;

  // --- 発掘パターン（図鑑 → 単元演習の出題プール） ---
  discoveredPatterns: SolutionPattern[];

  // --- 解法メモ（patternId がプライマリキー。図鑑・ワークスペースで共有） ---
  patternNotes: PatternNotesMap;

  /** パターンの自由リネーム。未設定なら図鑑の defaultName（patternName）を表示 */
  patternCustomNames: Record<string, string>;
  /** 既存パターンに分類した形式違い類題の加算数 */
  patternVariantCounts: Record<string, number>;
  /** 新バリエーション解析で蓄積した変装問題（patternId 傘下） */
  patternVariants: Record<string, PatternVariant[]>;

  /** 自分専用の問題ファイル（プレイリスト） */
  customFiles: CustomProblemFile[];

  // --- 解放した武器（閲覧で収集。空でも図鑑は全公開） ---
  unlockedWeaponIds: string[];
  /** 成り立ち試練に正解した武器（MASTERED） */
  masteredWeaponIds: string[];

  // --- アダプティブ出題エンジン（難易度） ---
  currentDifficulty: number;
  /** 難易度スケール版。未保存なら旧 1〜10 から写像する */
  difficultyScaleVersion: number;
  consecutiveCorrect: number;
  consecutiveIncorrect: number;

  // --- ハイドレーション状態（SSRとの不一致防止用） ---
  hasHydrated: boolean;
  setHasHydrated: (value: boolean) => void;

  // --- アクション ---
  /** ウェルカム画面から「1問だけ体験」を開始する */
  startGuestDemo: () => void;
  /** アプリ起動時: Energy 日次リフィルと、未達成日のストリーク失効。加算はしない */
  touchDailyStreakAndEnergy: () => void;
  /** デイリークエストを当日3つ完了したときだけストリークを +1 */
  grantQuestStreakIfEligible: () => { granted: boolean; streakDays: number };
  clearStreakCelebration: () => void;
  /** ログイン後など、端末ロックをユーザーID付きで再適用する */
  applyDeviceEnergyLock: (userId?: string | null) => void;

  /** このストア（と localStorage キャッシュ）の持ち主の Google アカウント ID。null はゲスト領域 */
  currentSyncedUserId: string | null;
  setCurrentSyncedUserId: (userId: string | null) => void;
  /** 学習データを完全初期化（XP=0, Level=1, 空配列）し、localStorage キャッシュも消す */
  resetToDefault: () => void;
  /** 1問解答した結果を反映する（XP付与・難易度適応・パターン攻略記録。Energyは消費しない） */
  recordAnswer: (params: RecordAnswerParams) => XpGainResult;
  /** 明示的にパターンを攻略済みにする（recordAnswerを経由しないケース用） */
  markPatternCleared: (patternId: string) => void;
  /** パターン図鑑からの手動トグル（攻略済み⇔未攻略を切り替える） */
  toggleClearedPattern: (patternId: string) => void;
  /** Energyが足りるか確認しつつ消費する。消費できた場合はtrueを返す */
  consumeEnergy: (amount?: number) => boolean;
  /** consumeEnergy のエイリアス（新パターン解析など） */
  useEnergy: (amount?: number) => boolean;
  /** 開発者モードまたはコスト0なら常に true */
  canAffordEnergy: (amount?: number) => boolean;
  /** 消費に失敗したアクションの払い戻し。Dev Mode / 0消費では何もしない */
  refundEnergy: (amount?: number) => void;
  /** デイリークエスト等から XP を直接付与する */
  grantXp: (amount: number) => XpGainResult;
  /** デイリークエスト等から Energy を回復する（最大 400 までの限界突破を許可） */
  restoreEnergy: (amount?: number) => void;
  /** デイリークエスト達成時の標準 Energy 回復（+30） */
  restoreDailyQuestEnergy: () => void;
  /** 武器を解放済みとして記録する（閲覧時） */
  unlockWeapon: (weaponId: string) => void;
  /** 成り立ち試練の正解で MASTER にする */
  markWeaponMastered: (weaponId: string) => void;
  /** 成り立ち試練の MASTER を解除し、未習得に戻す */
  unmasterWeapon: (weaponId: string) => void;
  /** 図鑑で発掘した新パターンを出題プールへ追加（重複はスキップ。件数上限なし） */
  appendDiscoveredPatterns: (incoming: SolutionPattern[]) => SolutionPattern[];
  /** 発掘パターンの方針文を更新する */
  updateDiscoveredPatternStrategy: (patternId: string, strategyText: string) => void;
  /** パターン名を自由にリネームする。空文字で既定名に戻す */
  renamePattern: (patternId: string, newName: string) => void;
  /** 既存パターンのバリエーションとして 1 件加算する */
  incrementPatternVariants: (patternId: string) => void;
  /** 変装バリエーションをパターン傘下へ追加保存する */
  appendPatternVariant: (patternId: string, variant: PatternVariant) => PatternVariant;
  /** 表示用パターン名（カスタム名優先） */
  getPatternDisplayName: (patternId: string) => string;
  /** パターンIDをキーに自分流解法メモを保存する（図鑑と双方向同期） */
  upsertPatternNote: (patternId: string, customText: string, aiFeedback?: string) => void;
  /** 保存済みの自分流解法メモ本文を返す */
  getPatternNote: (patternId: string) => string;
  /** 解法メモへの AI 添削コメントだけを更新する */
  setPatternNoteFeedback: (patternId: string, aiFeedback: string) => void;
  /** 自分流メモを消して公式方針に戻す */
  clearPatternNote: (patternId: string) => void;
  /** 旧問題IDノート / 図鑑オーバーライドを patternNotes へ統合する */
  importLegacyPatternNotes: () => void;
  /** 旧 LocalStorage キーから発掘パターンを取り込み、Zustand へ統合する */
  importLegacyDiscoveredPatterns: () => void;
  /** マイファイルを新規作成し、id を返す。空タイトルなら「ファイル〇」を自動採番 */
  createCustomFile: (title?: string) => string;
  /** 問題スナップショットをファイルへ追加。同一 id はスキップ */
  addProblemToFile: (fileId: string, problem: GeneratedProblem) => boolean;
  removeProblemFromFile: (fileId: string, problemId: string) => void;
  renameCustomFile: (fileId: string, newTitle: string) => void;
  deleteCustomFile: (fileId: string) => void;
  /** 解答履歴・攻略パターンから、その問題（または同一パターン）を既に解いたか判定する */
  isProblemPracticed: (problemId: string) => boolean;
}

/**
 * 学習データの完全な初期値（XP=0 / Level=1 / 空配列・空オブジェクト）。
 * 初期 state と `resetToDefault()` の両方がこの関数を使い、常に同じ「真っさらな状態」になる。
 * `isDeveloper`（Auth から再計算）と `hasHydrated` は学習データではないので含めない。
 */
function createDefaultUserData() {
  return {
    totalXp: 0,
    level: 1,
    xpIntoCurrentLevel: 0,
    xpRequiredForNextLevel: 80,

    streakDays: 0,
    lastActiveDateISO: null as string | null,
    lastStreakGrantDateISO: null as string | null,
    pendingStreakCelebration: null as number | null,

    energy: DEFAULT_MAX_ENERGY,
    maxEnergy: DEFAULT_MAX_ENERGY,
    lastEnergyRefillDateISO: null as string | null,
    isGuestDemo: false,
    progressUpdatedAt: null as string | null,

    clearedPatternIds: [] as string[],
    masteredPatterns: [] as string[],
    trialStartedAt: null as string | null,
    subscriptionStatus: 'trial' as SubscriptionStatus,
    deviceTrialBlocked: false,
    patternHistory: {} as Record<string, PatternHistoryEntry>,
    dailyQuestMode: 'auto' as DailyQuestMode,
    excludedUnitIds: [] as string[],
    discoveredPatterns: [] as SolutionPattern[],
    patternNotes: {} as PatternNotesMap,
    patternCustomNames: {} as Record<string, string>,
    patternVariantCounts: {} as Record<string, number>,
    patternVariants: {} as Record<string, PatternVariant[]>,
    customFiles: [] as CustomProblemFile[],
    unlockedWeaponIds: [] as string[],
    masteredWeaponIds: [] as string[],

    currentDifficulty: DEFAULT_DIFFICULTY,
    difficultyScaleVersion: DIFFICULTY_SCALE_VERSION,
    consecutiveCorrect: 0,
    consecutiveIncorrect: 0,
  };
}

/** localStorage 上のこのストアのキャッシュ。アカウントを跨いで使い回さないよう、切替時に必ず消す */
export const USER_STORE_STORAGE_KEY = 'math-lab:user-store';

export const useUserStore = create<UserStoreState>()(
  persist(
    (set, get) => ({
      ...createDefaultUserData(),
      isDeveloper: false,

      // このストアの中身が「どの Google アカウントのデータか」。null はゲスト（未ログイン）領域。
      // localStorage にも永続化され、リロード後・別アカウントでのログイン時に汚染を検知するのに使う。
      currentSyncedUserId: null,
      setCurrentSyncedUserId: (userId) => set({ currentSyncedUserId: userId }),

      setDeviceTrialBlocked: (blocked) => set({ deviceTrialBlocked: blocked }),

      startTrialIfNeeded: () => {
        const state = get();
        if (state.isDeveloper || hasDeveloperPrivileges()) return false;
        if (state.subscriptionStatus === 'active' || state.trialStartedAt) return false;
        set({
          trialStartedAt: stampProgress(),
          subscriptionStatus: 'trial',
          progressUpdatedAt: stampProgress(),
        });
        return true;
      },

      refreshSubscriptionStatus: () => {
        const state = get();
        if (state.isDeveloper || hasDeveloperPrivileges()) return;
        const next = resolveSubscriptionStatus({
          subscriptionStatus: state.subscriptionStatus,
          trialStartedAt: state.trialStartedAt,
          now: Date.now(),
        });
        if (next !== state.subscriptionStatus) {
          set({ subscriptionStatus: next, progressUpdatedAt: stampProgress() });
        }
      },

      setSubscriptionStatus: (status) => {
        const state = get();
        if (state.subscriptionStatus === status) return;
        set({
          subscriptionStatus: status,
          ...(status === 'active' ? { energy: Math.max(state.energy, PAID_DAILY_ENERGY) } : {}),
          progressUpdatedAt: stampProgress(),
        });
      },

      setDailyQuestPrefs: ({ mode, excludedUnitIds }) =>
        set({
          dailyQuestMode: normalizeDailyQuestMode(mode),
          excludedUnitIds: normalizeExcludedUnitIds(excludedUnitIds),
          progressUpdatedAt: stampProgress(),
        }),

      resetToDefault: () => {
        set({ ...createDefaultUserData(), currentSyncedUserId: null });
        // localStorage キャッシュも完全初期化する（直後の set で初期値が書き直される）。
        try {
          useUserStore.persist.clearStorage();
          if (typeof window !== 'undefined') {
            window.localStorage.removeItem(LEGACY_DISCOVERED_PATTERNS_KEY);
          }
        } catch (error) {
          console.error('[userStore] localStorage キャッシュの初期化に失敗しました', error);
        }
      },

      hasHydrated: false,
      setHasHydrated: (value) => set({ hasHydrated: value }),

      startGuestDemo: () => set({ isGuestDemo: true }),

      touchDailyStreakAndEnergy: () => {
        const today = getTodayISODate();
        const yesterday = getYesterdayISODate();
        const state = get();
        const bypassLock = hasDeveloperPrivileges() || state.isDeveloper;
        const resolved = resolveDeviceLockedDailyEnergy({
          energy: state.energy,
          lastEnergyRefillDateISO: state.lastEnergyRefillDateISO,
          maxEnergy: dailyEnergyAllowance(state),
          isDeveloper: bypassLock,
          today,
        });

        set((current) => {
          const lastGrant = current.lastStreakGrantDateISO ?? current.lastActiveDateISO;
          let streakDays = current.streakDays;
          if (lastGrant && lastGrant !== today && lastGrant !== yesterday) {
            streakDays = 0;
          }

          return {
            streakDays,
            energy: resolved.energy,
            maxEnergy: DEFAULT_MAX_ENERGY,
            lastEnergyRefillDateISO: resolved.lastEnergyRefillDateISO,
            progressUpdatedAt: stampProgress(),
          };
        });
      },

      grantQuestStreakIfEligible: () => {
        const today = getTodayISODate();
        const yesterday = getYesterdayISODate();
        const current = get();
        if (current.lastStreakGrantDateISO === today) {
          return { granted: false, streakDays: current.streakDays };
        }

        const streakDays =
          current.lastStreakGrantDateISO === yesterday ? current.streakDays + 1 : 1;

        set({
          streakDays,
          lastStreakGrantDateISO: today,
          lastActiveDateISO: today,
          pendingStreakCelebration: streakDays,
          progressUpdatedAt: stampProgress(),
        });
        return { granted: true, streakDays };
      },

      clearStreakCelebration: () => set({ pendingStreakCelebration: null }),

      applyDeviceEnergyLock: (userId = null) => {
        const state = get();
        if (hasDeveloperPrivileges() || state.isDeveloper) return;

        const resolved = resolveDeviceLockedDailyEnergy({
          energy: state.energy,
          lastEnergyRefillDateISO: state.lastEnergyRefillDateISO,
          maxEnergy: dailyEnergyAllowance(state),
          isDeveloper: false,
          userId,
        });

        if (
          resolved.energy === state.energy &&
          resolved.lastEnergyRefillDateISO === state.lastEnergyRefillDateISO
        ) {
          syncDeviceEnergyRemaining(state.energy, userId);
          return;
        }

        set({
          energy: resolved.energy,
          lastEnergyRefillDateISO: resolved.lastEnergyRefillDateISO,
          maxEnergy: DEFAULT_MAX_ENERGY,
          progressUpdatedAt: stampProgress(),
        });
      },

      recordAnswer: ({ isCorrect, difficulty, hintsUsed = 0, patternId }) => {
        const state = get();

        const xpEarned = computeXpReward({ difficulty, isCorrect, hintsUsed });
        const xpResult = applyXpGain(state.totalXp, xpEarned);

        const nextAdaptive = advanceAdaptiveDifficulty(
          {
            difficulty: state.currentDifficulty,
            consecutiveCorrect: state.consecutiveCorrect,
            consecutiveIncorrect: state.consecutiveIncorrect,
          },
          isCorrect
        );

        const shouldClearPattern = Boolean(
          isCorrect && patternId && !state.clearedPatternIds.includes(patternId)
        );

        const nextCleared = shouldClearPattern
          ? [...state.clearedPatternIds, patternId as string]
          : state.clearedPatternIds;

        // 解答したパターンの最終演習日時・実施回数を記録（正誤を問わず「実施済み」）
        const historyId = patternId?.trim();
        let nextHistory = state.patternHistory;
        if (historyId) {
          const previous = state.patternHistory[historyId];
          nextHistory = {
            ...state.patternHistory,
            [historyId]: {
              lastPracticedAt: stampProgress(),
              practiceCount: (previous?.practiceCount ?? 0) + 1,
              isMastered: nextCleared.includes(historyId),
              incorrectCount: (previous?.incorrectCount ?? 0) + (isCorrect ? 0 : 1),
            },
          };
        }

        set({
          patternHistory: nextHistory,
          totalXp: xpResult.totalXp,
          level: xpResult.newLevel,
          xpIntoCurrentLevel: xpResult.xpIntoCurrentLevel,
          xpRequiredForNextLevel: xpResult.xpRequiredForNextLevel,
          currentDifficulty: clampDifficulty(nextAdaptive.difficulty),
          consecutiveCorrect: nextAdaptive.consecutiveCorrect,
          consecutiveIncorrect: nextAdaptive.consecutiveIncorrect,
          ...nextMasteredIds(nextCleared),
          progressUpdatedAt: stampProgress(),
        });

        return xpResult;
      },

      markPatternCleared: (patternId) => {
        set((state) =>
          state.clearedPatternIds.includes(patternId)
            ? state
            : {
                ...nextMasteredIds([...state.clearedPatternIds, patternId]),
                patternHistory: withMasteredFlag(state.patternHistory, patternId, true),
              }
        );
      },

      toggleClearedPattern: (patternId) => {
        set((state) => {
          const willClear = !state.clearedPatternIds.includes(patternId);
          return {
            ...nextMasteredIds(
              willClear
                ? [...state.clearedPatternIds, patternId]
                : state.clearedPatternIds.filter((id) => id !== patternId)
            ),
            patternHistory: withMasteredFlag(state.patternHistory, patternId, willClear),
          };
        });
      },

      consumeEnergy: (amount = 1) => {
        const state = get();
        if (hasDeveloperPrivileges() || amount <= 0) return true;
        if (isAccessLocked(state)) return false;
        if (state.energy < amount) return false;
        const energy = state.energy - amount;
        set({ energy, progressUpdatedAt: stampProgress() });
        syncDeviceEnergyRemaining(energy);
        return true;
      },

      useEnergy: (amount = 1) => get().consumeEnergy(amount),

      canAffordEnergy: (amount = 1) => {
        if (hasDeveloperPrivileges() || amount <= 0) return true;
        if (isAccessLocked(get())) return false;
        return get().energy >= amount;
      },

      refundEnergy: (amount = 1) => {
        if (hasDeveloperPrivileges() || amount <= 0) return;
        get().restoreEnergy(amount);
      },

      grantXp: (amount) => {
        const xpResult = applyXpGain(get().totalXp, amount);
        set({
          totalXp: xpResult.totalXp,
          level: xpResult.newLevel,
          xpIntoCurrentLevel: xpResult.xpIntoCurrentLevel,
          xpRequiredForNextLevel: xpResult.xpRequiredForNextLevel,
          progressUpdatedAt: stampProgress(),
        });
        return xpResult;
      },

      restoreEnergy: (amount = 1) => {
        if (hasDeveloperPrivileges()) return;
        const energy = applyEnergyReward(get().energy, amount);
        set({ energy, progressUpdatedAt: stampProgress() });
        syncDeviceEnergyRemaining(energy);
      },

      restoreDailyQuestEnergy: () => {
        get().restoreEnergy(DAILY_QUEST_ENERGY_REWARD);
      },

      unlockWeapon: (weaponId) => {
        if (!weaponId) return;
        set((state) =>
          state.unlockedWeaponIds.includes(weaponId)
            ? state
            : { unlockedWeaponIds: [...state.unlockedWeaponIds, weaponId], progressUpdatedAt: stampProgress() }
        );
      },

      markWeaponMastered: (weaponId) => {
        if (!weaponId) return;
        set((state) => {
          const unlockedWeaponIds = state.unlockedWeaponIds.includes(weaponId)
            ? state.unlockedWeaponIds
            : [...state.unlockedWeaponIds, weaponId];
          if (state.masteredWeaponIds.includes(weaponId)) {
            return unlockedWeaponIds === state.unlockedWeaponIds
              ? state
              : { unlockedWeaponIds, progressUpdatedAt: stampProgress() };
          }
          return {
            unlockedWeaponIds,
            masteredWeaponIds: [...state.masteredWeaponIds, weaponId],
            progressUpdatedAt: stampProgress(),
          };
        });
      },

      unmasterWeapon: (weaponId) => {
        if (!weaponId) return;
        set((state) => {
          if (!state.masteredWeaponIds.includes(weaponId)) return state;
          return {
            masteredWeaponIds: state.masteredWeaponIds.filter((id) => id !== weaponId),
            progressUpdatedAt: stampProgress(),
          };
        });
      },

      appendDiscoveredPatterns: (incoming) => {
        const { next, added } = mergeDiscoveredPatterns(get().discoveredPatterns, incoming);
        if (added.length > 0) {
          set({ discoveredPatterns: next, progressUpdatedAt: stampProgress() });
        }
        return added;
      },

      updateDiscoveredPatternStrategy: (patternId, strategyText) => {
        set((state) => ({
          discoveredPatterns: state.discoveredPatterns.map((pattern) =>
            pattern.id === patternId ? { ...pattern, strategyText } : pattern
          ),
          progressUpdatedAt: stampProgress(),
        }));
      },

      renamePattern: (patternId, newName) => {
        const id = patternId.trim();
        if (!id) return;
        const trimmed = newName.trim();
        const patternCustomNames = { ...get().patternCustomNames };
        if (!trimmed) {
          delete patternCustomNames[id];
        } else {
          patternCustomNames[id] = trimmed;
        }
        set({
          patternCustomNames,
          discoveredPatterns: get().discoveredPatterns.map((pattern) =>
            pattern.id === id ? { ...pattern, customName: trimmed || undefined } : pattern
          ),
          progressUpdatedAt: stampProgress(),
        });
      },

      incrementPatternVariants: (patternId) => {
        const id = patternId.trim();
        if (!id) return;
        set((state) => ({
          patternVariantCounts: {
            ...state.patternVariantCounts,
            [id]: (state.patternVariantCounts[id] ?? 0) + 1,
          },
          discoveredPatterns: state.discoveredPatterns.map((pattern) =>
            pattern.id === id
              ? { ...pattern, variantsCount: (pattern.variantsCount ?? 1) + 1 }
              : pattern
          ),
          progressUpdatedAt: stampProgress(),
        }));
      },

      appendPatternVariant: (patternId, variant) => {
        const id = patternId.trim();
        const stored: PatternVariant = {
          ...variant,
          patternId: id || variant.patternId,
        };
        if (!id) return stored;
        set((state) => {
          const existing = state.patternVariants[id] ?? [];
          const nextList = [...existing, stored];
          const nextCount = Math.max(state.patternVariantCounts[id] ?? 0, nextList.length);
          return {
            patternVariants: { ...state.patternVariants, [id]: nextList },
            patternVariantCounts: { ...state.patternVariantCounts, [id]: nextCount },
            discoveredPatterns: state.discoveredPatterns.map((pattern) =>
              pattern.id === id ? { ...pattern, variantsCount: nextCount } : pattern
            ),
            progressUpdatedAt: stampProgress(),
          };
        });
        return stored;
      },

      getPatternDisplayName: (patternId) => {
        const id = patternId.trim();
        if (!id) return '';
        const custom = get().patternCustomNames[id]?.trim();
        if (custom) return custom;
        const discovered = get().discoveredPatterns.find((pattern) => pattern.id === id);
        if (discovered) return discovered.customName?.trim() || discovered.patternName;
        return findSolutionPatternById(id)?.patternName ?? '';
      },

      upsertPatternNote: (patternId, customText, aiFeedback) => {
        const id = patternId.trim();
        if (!id) return;
        const trimmed = customText.trim();
        if (!trimmed) {
          get().clearPatternNote(id);
          return;
        }
        const existing = get().patternNotes[id];
        const nextNote = {
          customText: customText,
          updatedAt: new Date().toISOString(),
          ...(aiFeedback?.trim()
            ? { aiFeedback: aiFeedback.trim() }
            : existing?.aiFeedback
              ? { aiFeedback: existing.aiFeedback }
              : {}),
        };
        const patternNotes = { ...get().patternNotes, [id]: nextNote };
        set({ patternNotes, progressUpdatedAt: stampProgress() });
        mirrorPatternNotesToLegacyStores(patternNotes);
      },

      getPatternNote: (patternId) => {
        const id = patternId.trim();
        if (!id) return '';
        return get().patternNotes[id]?.customText ?? '';
      },

      setPatternNoteFeedback: (patternId, aiFeedback) => {
        const id = patternId.trim();
        const existing = get().patternNotes[id];
        if (!id || !existing) return;
        const patternNotes = {
          ...get().patternNotes,
          [id]: {
            ...existing,
            aiFeedback: aiFeedback.trim(),
            updatedAt: new Date().toISOString(),
          },
        };
        set({ patternNotes, progressUpdatedAt: stampProgress() });
        mirrorPatternNotesToLegacyStores(patternNotes);
      },

      clearPatternNote: (patternId) => {
        const id = patternId.trim();
        if (!id || !get().patternNotes[id]) return;
        const patternNotes = { ...get().patternNotes };
        delete patternNotes[id];
        set({ patternNotes, progressUpdatedAt: stampProgress() });
        mirrorPatternNotesToLegacyStores(patternNotes);
      },

      importLegacyPatternNotes: () => {
        const merged = mergePatternNoteMaps(collectLegacyPatternNotes(), get().patternNotes);
        set({ patternNotes: merged });
        mirrorPatternNotesToLegacyStores(merged);
      },

      importLegacyDiscoveredPatterns: () => {
        const legacy = readLegacyDiscoveredPatterns();
        if (legacy.length === 0) return;
        const { next, added } = mergeDiscoveredPatterns(get().discoveredPatterns, legacy);
        if (added.length > 0) {
          set({ discoveredPatterns: next, progressUpdatedAt: stampProgress() });
        }
      },

      createCustomFile: (title) => {
        const now = stampProgress();
        const files = get().customFiles;
        const resolvedTitle = title?.trim() || nextCustomFileTitle(files);
        const file: CustomProblemFile = {
          id: newFileId(),
          title: resolvedTitle,
          createdAt: now,
          updatedAt: now,
          problemIds: [],
          problems: [],
        };
        set({ customFiles: [file, ...files], progressUpdatedAt: now });
        return file.id;
      },

      addProblemToFile: (fileId, problem) => {
        if (!isGeneratedProblemLike(problem)) return false;
        let added = false;
        const now = stampProgress();
        set((state) => ({
          customFiles: state.customFiles.map((file) => {
            if (file.id !== fileId) return file;
            if (file.problems.some((item) => item.id === problem.id)) return file;
            const snapshot = cloneGeneratedProblem(problem);
            const problems = [...file.problems, snapshot];
            added = true;
            return {
              ...file,
              problems,
              problemIds: problems.map((item) => item.id),
              updatedAt: now,
            };
          }),
          progressUpdatedAt: now,
        }));
        return added;
      },

      removeProblemFromFile: (fileId, problemId) => {
        const now = stampProgress();
        set((state) => ({
          customFiles: state.customFiles.map((file) => {
            if (file.id !== fileId) return file;
            const problems = file.problems.filter((item) => item.id !== problemId);
            return {
              ...file,
              problems,
              problemIds: problems.map((item) => item.id),
              updatedAt: now,
            };
          }),
          progressUpdatedAt: now,
        }));
      },

      renameCustomFile: (fileId, newTitle) => {
        const title = newTitle.trim();
        if (!title) return;
        const now = stampProgress();
        set((state) => ({
          customFiles: state.customFiles.map((file) =>
            file.id === fileId ? { ...file, title, updatedAt: now } : file
          ),
          progressUpdatedAt: now,
        }));
      },

      deleteCustomFile: (fileId) => {
        set((state) => ({
          customFiles: state.customFiles.filter((file) => file.id !== fileId),
          progressUpdatedAt: stampProgress(),
        }));
      },

      isProblemPracticed: (problemId) => {
        const state = get();
        return isProblemPracticedFromLogs({
          problemId,
          customFiles: state.customFiles,
          clearedPatternIds: state.clearedPatternIds,
          masteredPatterns: state.masteredPatterns,
        });
      },
    }),
    {
      name: USER_STORE_STORAGE_KEY,
      storage: createJSONStorage(() => localStorage),
      // SSR時にlocalStorageへアクセスしないよう、自動ハイドレーションを無効化。
      // `UserStoreHydrator`がマウント後に明示的に`rehydrate()`する。
      skipHydration: true,
      partialize: (state) => {
        const {
          isDeveloper: _isDeveloper,
          hasHydrated: _hasHydrated,
          pendingStreakCelebration: _pendingStreakCelebration,
          deviceTrialBlocked: _deviceTrialBlocked,
          ...persisted
        } = state;
        return persisted;
      },
      merge: (persisted, current) => {
        const incoming =
          typeof persisted === 'object' && persisted ? (persisted as Partial<UserStoreState>) : {};
        const energy = typeof incoming.energy === 'number' ? incoming.energy : current.energy;
        const incomingMax =
          typeof incoming.maxEnergy === 'number' && incoming.maxEnergy > 0
            ? incoming.maxEnergy
            : LEGACY_MAX_ENERGY;
        const migratedEnergy = Math.min(
          ENERGY_OVERCAP_MAX,
          incomingMax < DEFAULT_MAX_ENERGY && energy === incomingMax ? DEFAULT_MAX_ENERGY : energy
        );
        const incomingScale =
          typeof (incoming as { difficultyScaleVersion?: number }).difficultyScaleVersion === 'number'
            ? (incoming as { difficultyScaleVersion?: number }).difficultyScaleVersion
            : 0;
        const incomingDifficulty =
          typeof incoming.currentDifficulty === 'number' ? incoming.currentDifficulty : current.currentDifficulty;
        const incomingCleared = Array.isArray(incoming.clearedPatternIds)
          ? incoming.clearedPatternIds
          : Array.isArray(incoming.masteredPatterns)
            ? incoming.masteredPatterns
            : current.clearedPatternIds;
        return {
          ...current,
          ...incoming,
          maxEnergy: DEFAULT_MAX_ENERGY,
          energy: migratedEnergy,
          currentDifficulty: migrateStoredDifficulty(incomingDifficulty, incomingScale),
          difficultyScaleVersion: DIFFICULTY_SCALE_VERSION,
          // 開発者フラグは Auth メール判定のみ。localStorage 改ざんは無効化する。
          isDeveloper: false,
          isGuestDemo: incoming.isGuestDemo === true,
          currentSyncedUserId:
            typeof incoming.currentSyncedUserId === 'string' && incoming.currentSyncedUserId.length > 0
              ? incoming.currentSyncedUserId
              : null,
          unlockedWeaponIds: Array.isArray(incoming.unlockedWeaponIds)
            ? incoming.unlockedWeaponIds
            : current.unlockedWeaponIds,
          masteredWeaponIds: Array.isArray(incoming.masteredWeaponIds)
            ? incoming.masteredWeaponIds
            : current.masteredWeaponIds,
          ...nextMasteredIds(incomingCleared),
          trialStartedAt: normalizeTrialStartedAt(incoming.trialStartedAt),
          subscriptionStatus: normalizeSubscriptionStatus(incoming.subscriptionStatus),
          deviceTrialBlocked: false,
          patternHistory: normalizePatternHistory(incoming.patternHistory),
          dailyQuestMode: normalizeDailyQuestMode(incoming.dailyQuestMode),
          excludedUnitIds: normalizeExcludedUnitIds(incoming.excludedUnitIds),
          patternNotes: normalizePatternNotes(incoming.patternNotes ?? current.patternNotes),
          patternCustomNames: normalizeStringRecord(incoming.patternCustomNames ?? current.patternCustomNames),
          patternVariantCounts: normalizeNumberRecord(
            incoming.patternVariantCounts ?? current.patternVariantCounts
          ),
          patternVariants: normalizePatternVariants(incoming.patternVariants ?? current.patternVariants),
          customFiles: normalizeCustomFiles(incoming.customFiles ?? current.customFiles),
          lastStreakGrantDateISO:
            typeof incoming.lastStreakGrantDateISO === 'string'
              ? incoming.lastStreakGrantDateISO
              : incoming.lastStreakGrantDateISO === null
                ? null
                : (current.lastStreakGrantDateISO ?? null),
          pendingStreakCelebration: null,
          hasHydrated: false,
        };
      },
    }
  )
);

export interface LivePatternProgress {
  masteredPatterns: string[];
  summary: PatternCompletionSummary;
  radarAxes: WeaknessRadarAxis[];
}

/** 当日すでにデイリークエスト3問でストリーク加算済みか */
export function isQuestStreakGrantedToday(lastStreakGrantDateISO: string | null): boolean {
  return lastStreakGrantDateISO === getTodayISODate();
}

/** レーダー・進捗バー用。静的図鑑 + 発掘 + 制覇IDからリアルタイム集計する */
export function selectLivePatternProgress(state: {
  clearedPatternIds: string[];
  masteredPatterns?: string[];
  discoveredPatterns: SolutionPattern[];
}): LivePatternProgress {
  const masteredPatterns = state.masteredPatterns ?? state.clearedPatternIds;
  return {
    masteredPatterns,
    summary: getCompletionSummary(masteredPatterns, state.discoveredPatterns),
    radarAxes: getWeaknessRadarData(masteredPatterns, state.discoveredPatterns),
  };
}
