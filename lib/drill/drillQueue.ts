// ==========================================
// Apex Suite: Math Lab - /drill 先読み問題キュー
// ==========================================
// localStorage 永続化。SSR 安全・JSON 破損耐性。AI・乱数は使わない。

import { DRILL_TAGS, DRILL_TAG_MAP } from '@/lib/drill/drillConfig';
import {
  getAccuracyRate,
  type DrillProgressMap,
  type DrillTagStats,
} from '@/lib/drill/drillScheduler';
import type { GeneratedProblem } from '@/types/mathLab';

export const DRILL_QUEUE_STORAGE_KEY = 'math_lab_drill_queue_v1';
/** 目標先読み数 */
export const DRILL_QUEUE_TARGET_SIZE = 3;
/** キュー上限 */
export const DRILL_QUEUE_MAX_SIZE = 5;

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const DAYS_SINCE_CAP = 60;

export interface DrillQueuedItem {
  id: string;
  tagId: string;
  problem: GeneratedProblem;
  createdAt: string;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isGeneratedProblem(value: unknown): value is GeneratedProblem {
  if (!value || typeof value !== 'object') return false;
  const problem = value as Record<string, unknown>;
  if (!isNonEmptyString(problem.id)) return false;
  if (!isNonEmptyString(problem.questionText)) return false;
  if (problem.correctAnswer === undefined || problem.correctAnswer === null) return false;
  if (typeof problem.correctAnswer !== 'string' && typeof problem.correctAnswer !== 'number') {
    return false;
  }
  return true;
}

function normalizeQueuedItem(raw: unknown): DrillQueuedItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const source = raw as Record<string, unknown>;
  if (!isNonEmptyString(source.id)) return null;
  if (!isNonEmptyString(source.tagId)) return null;
  if (!DRILL_TAG_MAP[source.tagId]) return null;
  if (!isNonEmptyString(source.createdAt)) return null;
  if (!isGeneratedProblem(source.problem)) return null;
  return {
    id: source.id,
    tagId: source.tagId,
    problem: source.problem,
    createdAt: source.createdAt,
  };
}

function questionKey(problem: GeneratedProblem): string {
  return problem.questionText.trim();
}

/** SSR では空配列。ブラウザでは localStorage から復元（壊れた要素は除外） */
export function loadDrillQueue(): DrillQueuedItem[] {
  if (typeof window === 'undefined') return [];

  try {
    const raw = window.localStorage.getItem(DRILL_QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];

    const items: DrillQueuedItem[] = [];
    const seenQuestions = new Set<string>();
    for (const entry of parsed) {
      const item = normalizeQueuedItem(entry);
      if (!item) continue;
      const key = questionKey(item.problem);
      if (!key || seenQuestions.has(key)) continue;
      seenQuestions.add(key);
      items.push(item);
      if (items.length >= DRILL_QUEUE_MAX_SIZE) break;
    }
    return items;
  } catch {
    return [];
  }
}

export function saveDrillQueue(queue: DrillQueuedItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    const payload: DrillQueuedItem[] = [];
    const seenQuestions = new Set<string>();
    for (const entry of queue) {
      const item = normalizeQueuedItem(entry);
      if (!item) continue;
      const key = questionKey(item.problem);
      if (!key || seenQuestions.has(key)) continue;
      seenQuestions.add(key);
      payload.push(item);
      if (payload.length >= DRILL_QUEUE_MAX_SIZE) break;
    }
    window.localStorage.setItem(DRILL_QUEUE_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // quota / private mode 等は握りつぶす
  }
}

export function enqueueDrillItem(queue: DrillQueuedItem[], item: DrillQueuedItem): DrillQueuedItem[] {
  const normalized = normalizeQueuedItem(item);
  if (!normalized) return [...queue];
  if (queue.length >= DRILL_QUEUE_MAX_SIZE) return [...queue];

  const key = questionKey(normalized.problem);
  if (!key) return [...queue];
  if (queue.some((entry) => questionKey(entry.problem) === key)) return [...queue];
  if (queue.some((entry) => entry.id === normalized.id)) return [...queue];

  return [...queue, normalized];
}

export function dequeueDrillItemById(queue: DrillQueuedItem[], id: string): DrillQueuedItem[] {
  return queue.filter((entry) => entry.id !== id);
}

export function popNextDrillItem(
  queue: DrillQueuedItem[],
  preferredTagId?: string
): { item: DrillQueuedItem | null; rest: DrillQueuedItem[] } {
  if (queue.length === 0) return { item: null, rest: [] };

  let index = 0;
  if (preferredTagId) {
    const preferredIndex = queue.findIndex((entry) => entry.tagId === preferredTagId);
    if (preferredIndex >= 0) index = preferredIndex;
  }

  const item = queue[index] ?? null;
  if (!item) return { item: null, rest: [...queue] };
  const rest = queue.filter((_, i) => i !== index);
  return { item, rest };
}

function emptyStats(tagId: string): DrillTagStats {
  return { tagId, attempts: 0, correct: 0, lastPracticedAt: null };
}

function getStats(progress: DrillProgressMap, tagId: string): DrillTagStats {
  const raw = progress[tagId];
  if (!raw || typeof raw !== 'object') return emptyStats(tagId);
  const attempts = typeof raw.attempts === 'number' && raw.attempts >= 0 ? Math.floor(raw.attempts) : 0;
  const correct =
    typeof raw.correct === 'number' && raw.correct >= 0
      ? Math.min(Math.floor(raw.correct), attempts)
      : 0;
  const lastPracticedAt =
    typeof raw.lastPracticedAt === 'string' || raw.lastPracticedAt === null
      ? raw.lastPracticedAt
      : null;
  return { tagId, attempts, correct, lastPracticedAt };
}

function daysSinceLastPracticed(lastPracticedAt: string | null, nowMs: number): number {
  if (!lastPracticedAt) return DAYS_SINCE_CAP;
  const t = new Date(lastPracticedAt).getTime();
  if (Number.isNaN(t)) return 0;
  const days = Math.floor(Math.max(0, nowMs - t) / MS_PER_DAY);
  return Math.min(days, DAYS_SINCE_CAP);
}

function weaknessScore(stats: DrillTagStats, nowMs: number): number {
  // pickNextDrillTag と同じ生の正答率で比較する（getAccuracyRate の丸めは使わない）
  const accuracy = stats.attempts > 0 ? stats.correct / stats.attempts : 0;
  const days = daysSinceLastPracticed(stats.lastPracticedAt, nowMs);
  return (1 - accuracy) * 100 + days * 3;
}

function sortByTieBreak(
  a: (typeof DRILL_TAGS)[number],
  b: (typeof DRILL_TAGS)[number],
  progress: DrillProgressMap
): number {
  const sa = getStats(progress, a.id);
  const sb = getStats(progress, b.id);
  const ta = sa.lastPracticedAt ? new Date(sa.lastPracticedAt).getTime() : 0;
  const tb = sb.lastPracticedAt ? new Date(sb.lastPracticedAt).getTime() : 0;
  if (ta !== tb) return ta - tb;
  return a.order - b.order;
}

function pickFromCandidates(
  progress: DrillProgressMap,
  candidateIds: ReadonlySet<string> | null,
  nowMs: number
): string {
  const tags = [...DRILL_TAGS]
    .sort((a, b) => a.order - b.order)
    .filter((tag) => (candidateIds ? candidateIds.has(tag.id) : true));

  const pool = tags.length > 0 ? tags : [...DRILL_TAGS].sort((a, b) => a.order - b.order);

  const unpracticed = pool.filter((tag) => getAccuracyRate(getStats(progress, tag.id)) === null);
  if (unpracticed.length > 0) {
    return unpracticed[0]!.id;
  }

  const scored = pool.map((tag) => ({
    tag,
    score: weaknessScore(getStats(progress, tag.id), nowMs),
  }));
  const maxScore = Math.max(...scored.map((item) => item.score));
  const candidates = scored.filter((item) => item.score === maxScore).map((item) => item.tag);
  candidates.sort((a, b) => sortByTieBreak(a, b, progress));
  return candidates[0]!.id;
}

/**
 * キュー補充用の決定論的次タグ ID。
 * excludeTagIds は候補から除外する。全タグが除外されたときだけ除外を無視して再評価する。
 */
export function pickNextQueueTag(
  progress: DrillProgressMap,
  excludeTagIds: string[],
  nowMs?: number
): string {
  const now = nowMs ?? Date.now();
  const excluded = new Set(excludeTagIds.filter((id) => typeof id === 'string' && id.length > 0));
  const remaining = DRILL_TAGS.filter((tag) => !excluded.has(tag.id)).map((tag) => tag.id);

  if (remaining.length === 0) {
    return pickFromCandidates(progress, null, now);
  }
  return pickFromCandidates(progress, new Set(remaining), now);
}
