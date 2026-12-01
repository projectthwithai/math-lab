// ==========================================
// Apex Suite: Math Lab - Auto Daily Quest Generator
// ==========================================
// デイリークエスト「自動おまかせ」モードの出題リスト生成エンジン（100% クライアントサイド・API コストゼロ）。
//
// 優先順位:
//   ① 除外フィルタ     : excludedUnitIds に含まれる単元のパターンを出題対象から外す
//   ② カリキュラム順   : 数I → 数A → 数II → 数B → 数C → 数III → 物理 → 化学 を順に走査し、
//                        未着手のパターン／攻略できていない弱点パターンを順番にピックアップ
//   ③ 最古復習ローテ   : 対象範囲を一周（全パターン制覇）したら、patternHistory の lastPracticedAt が
//                        最も古い（最近手を付けていない）パターンから順に出題する

import type {
  CustomDailyQuest,
  DailyQuestAutoReason,
  PatternHistoryEntry,
  SolutionPattern,
} from '@/types/mathLab';
import { collectPatternCatalog, getPatternStarDifficulty, resolveMasteredPatternIds } from '@/data/patternsData';
import { UNITS_DATA, type UnitCategory } from '@/data/unitsData';
import { clampDifficulty } from '@/lib/engine/difficultyScale';
import { MAX_DAILY_QUEST_COUNT, clampQuestCount, createQuestSlot } from '@/data/dailyQuests';

/** 自動おまかせの走査順（UNIT_CATEGORIES とは異なり、数C が数III より先） */
export const AUTO_CURRICULUM_ORDER: UnitCategory[] = ['数I', '数A', '数II', '数B', '数C', '数III', '物理', '化学'];

export interface AutoQuestInput {
  /** クエスト総数（3〜10） */
  count: number;
  excludedUnitIds: string[];
  patternHistory: Record<string, PatternHistoryEntry>;
  clearedPatternIds: string[];
  discoveredPatterns: SolutionPattern[];
  patternCustomNames?: Record<string, string>;
  /** 既にキープ済みのクエスト（完了済みなど）のパターン。重複出題しない */
  skipPatternIds?: string[];
  /** 「今日」の判定に使う現在時刻（テスト・純粋性のため引数化） */
  now?: Date;
}

export interface AutoQuestPick {
  pattern: SolutionPattern;
  unitId: string;
  reason: DailyQuestAutoReason;
}

function sameLocalDay(iso: string, now: Date): boolean {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return false;
  return (
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  );
}

/** カリキュラム順（数I → … → 化学）に並べた、出題対象（除外フィルタ適用後）のパターン一覧 */
export function listCurriculumPatterns(
  discoveredPatterns: SolutionPattern[],
  excludedUnitIds: string[]
): Array<{ pattern: SolutionPattern; unitId: string }> {
  const excluded = new Set(excludedUnitIds);
  const catalog = collectPatternCatalog(discoveredPatterns);
  const byUnit = new Map<string, SolutionPattern[]>();
  for (const pattern of catalog) {
    if (!pattern.unitId) continue;
    const list = byUnit.get(pattern.unitId);
    if (list) list.push(pattern);
    else byUnit.set(pattern.unitId, [pattern]);
  }

  const ordered: Array<{ pattern: SolutionPattern; unitId: string }> = [];
  for (const category of AUTO_CURRICULUM_ORDER) {
    for (const unit of UNITS_DATA) {
      if (unit.category !== category || excluded.has(unit.id)) continue;
      for (const pattern of byUnit.get(unit.id) ?? []) {
        ordered.push({ pattern, unitId: unit.id });
      }
    }
  }
  return ordered;
}

/** 自動おまかせの出題リストを生成する。出題対象が 1 件もなければ空配列を返す。 */
export function generateAutoQuestPicks(input: AutoQuestInput): AutoQuestPick[] {
  // 達成済みスロットを残す場合は 3 未満の枠数もあり得るため、ここでは 1〜10 に丸めるだけにする
  const count = Math.min(MAX_DAILY_QUEST_COUNT, Math.max(1, Math.round(input.count)));
  const now = input.now ?? new Date();
  const skip = new Set(input.skipPatternIds ?? []);
  const mastered = resolveMasteredPatternIds(input.clearedPatternIds);

  // ① 除外フィルタ + カリキュラム順
  const pool = listCurriculumPatterns(input.discoveredPatterns, input.excludedUnitIds);
  if (pool.length === 0) return [];

  const isMastered = (patternId: string) =>
    mastered.has(patternId) || input.patternHistory[patternId]?.isMastered === true;

  const picks: AutoQuestPick[] = [];
  const picked = new Set<string>(skip);
  const take = (entry: { pattern: SolutionPattern; unitId: string }, reason: DailyQuestAutoReason) => {
    picks.push({ pattern: entry.pattern, unitId: entry.unitId, reason });
    picked.add(entry.pattern.id);
  };

  // ② カリキュラム順の未習得・弱点抽出
  //    弱点（実施済みなのに未攻略）が先頭の単元を占領し続けないよう、弱点枠は半分までにする。
  const weakCap = Math.ceil(count / 2);
  let weakTaken = 0;
  const deferredWeak: Array<{ pattern: SolutionPattern; unitId: string }> = [];
  for (const entry of pool) {
    if (picks.length >= count) break;
    const id = entry.pattern.id;
    if (picked.has(id) || isMastered(id)) continue;
    const history = input.patternHistory[id];
    if (!history) {
      take(entry, 'new');
      continue;
    }
    // 今日すでに演習したパターンは、同じ日に重複して出さない
    if (sameLocalDay(history.lastPracticedAt, now)) continue;
    if (weakTaken < weakCap) {
      take(entry, 'weak');
      weakTaken += 1;
    } else {
      deferredWeak.push(entry);
    }
  }
  for (const entry of deferredWeak) {
    if (picks.length >= count) break;
    if (picked.has(entry.pattern.id)) continue;
    take(entry, 'weak');
  }

  // ③ 一周後の最古復習ローテーション（lastPracticedAt が古い順。履歴なしの制覇済みは最古扱い）
  if (picks.length < count) {
    const order = new Map(pool.map((entry, index) => [entry.pattern.id, index] as const));
    const byOldest = pool
      .filter((entry) => !picked.has(entry.pattern.id))
      .sort((left, right) => {
        const a = input.patternHistory[left.pattern.id]?.lastPracticedAt ?? '';
        const b = input.patternHistory[right.pattern.id]?.lastPracticedAt ?? '';
        if (a !== b) return a < b ? -1 : 1;
        return (order.get(left.pattern.id) ?? 0) - (order.get(right.pattern.id) ?? 0);
      });
    for (const entry of byOldest) {
      if (picks.length >= count) break;
      take(entry, 'review');
    }
  }

  // 対象範囲が総数より小さい場合は、最古順のまま周回して枠を埋める
  if (picks.length > 0 && picks.length < count) {
    const cycle = [...picks];
    let index = 0;
    while (picks.length < count) {
      picks.push({ ...cycle[index % cycle.length], reason: 'review' });
      index += 1;
    }
  }

  return picks;
}

function displayName(pattern: SolutionPattern, customNames?: Record<string, string>): string {
  return customNames?.[pattern.id]?.trim() || pattern.customName?.trim() || pattern.patternName;
}

/** 出題リストを CustomDailyQuest へ変換する。questNumber は startNumber から連番 */
export function picksToDailyQuests(
  picks: AutoQuestPick[],
  options?: { startNumber?: number; patternCustomNames?: Record<string, string> }
): CustomDailyQuest[] {
  const startNumber = options?.startNumber ?? 1;
  return picks.map((pick, index) => {
    const questNumber = startNumber + index;
    const unit = UNITS_DATA.find((item) => item.id === pick.unitId);
    const difficulty = clampDifficulty(getPatternStarDifficulty(pick.pattern));
    const title = `クエスト${questNumber}: ${displayName(pick.pattern, options?.patternCustomNames)}を解く ★${difficulty}`;
    return createQuestSlot(questNumber, {
      title,
      subjects: [unit?.subject ?? pick.pattern.subject],
      unitIds: [pick.unitId],
      difficulty,
      patternId: pick.pattern.id,
      subtopicId: pick.pattern.subtopicId,
      autoReason: pick.reason,
    });
  });
}

/**
 * 当日のクエスト一覧を自動おまかせで組み直す。
 * `keepCompleted` が true なら、達成済みのクエストはそのまま残し、未達成枠だけを入れ替える
 * （設定を保存し直しても達成状況が消えないようにする）。
 */
export function buildAutoDailyQuests(
  input: Omit<AutoQuestInput, 'skipPatternIds'> & { currentQuests?: CustomDailyQuest[]; keepCompleted?: boolean }
): CustomDailyQuest[] {
  const count = clampQuestCount(input.count);
  const kept = new Map<number, CustomDailyQuest>();
  if (input.keepCompleted) {
    for (const quest of input.currentQuests ?? []) {
      if (quest.questNumber <= count && quest.isCompleted) kept.set(quest.questNumber, quest);
    }
  }

  const needed = count - kept.size;
  if (needed <= 0) {
    return Array.from({ length: count }, (_, index) => kept.get(index + 1) as CustomDailyQuest);
  }

  const picks = generateAutoQuestPicks({
    ...input,
    count: needed,
    skipPatternIds: [...kept.values()].map((quest) => quest.patternId).filter((id): id is string => Boolean(id)),
  });
  if (picks.length === 0) return [];

  const fresh = picksToDailyQuests(picks, { patternCustomNames: input.patternCustomNames });
  const result: CustomDailyQuest[] = [];
  let freshIndex = 0;
  for (let questNumber = 1; questNumber <= count; questNumber += 1) {
    const existing = kept.get(questNumber);
    if (existing) {
      result.push(existing);
      continue;
    }
    const source = fresh[freshIndex % fresh.length];
    freshIndex += 1;
    result.push(
      createQuestSlot(questNumber, {
        ...source,
        title: source.title.replace(/^クエスト\d+:/, `クエスト${questNumber}:`),
        id: `daily-quest-${questNumber}`,
        isCompleted: false,
        isRewardClaimed: false,
      })
    );
  }
  return result;
}
