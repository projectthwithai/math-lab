// ==========================================
// Apex Suite: Math Lab - /drill 進捗と次タグ選択（決定論的）
// ==========================================
// localStorage 永続化・弱点優先の出題順。AI・乱数は使わない。

import { DRILL_TAGS, type DrillTag } from '@/lib/drill/drillConfig';

export const DRILL_PROGRESS_STORAGE_KEY = 'math_lab_drill_progress_v1';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
/** daysSinceLastPracticed に掛ける係数への日数キャップ */
const DAYS_SINCE_CAP = 60;

export interface DrillTagStats {
  tagId: string;
  attempts: number;
  correct: number;
  lastPracticedAt: string | null;
}

export type DrillProgressMap = Record<string, DrillTagStats>;

function emptyStats(tagId: string): DrillTagStats {
  return { tagId, attempts: 0, correct: 0, lastPracticedAt: null };
}

function normalizeStatsEntry(raw: unknown, tagId: string): DrillTagStats {
  if (!raw || typeof raw !== 'object') return emptyStats(tagId);
  const source = raw as Record<string, unknown>;
  const attempts = typeof source.attempts === 'number' && source.attempts >= 0 ? Math.floor(source.attempts) : 0;
  const correct =
    typeof source.correct === 'number' && source.correct >= 0
      ? Math.min(Math.floor(source.correct), attempts)
      : 0;
  const lastPracticedAt =
    typeof source.lastPracticedAt === 'string' || source.lastPracticedAt === null
      ? (source.lastPracticedAt as string | null)
      : null;
  return { tagId, attempts, correct, lastPracticedAt };
}

export function createEmptyDrillProgress(): DrillProgressMap {
  const map: DrillProgressMap = {};
  for (const tag of DRILL_TAGS) {
    map[tag.id] = emptyStats(tag.id);
  }
  return map;
}

/** SSR では空マップ。ブラウザでは localStorage から復元（壊れていればタグ分を初期化してマージ） */
export function loadDrillProgress(): DrillProgressMap {
  const base = createEmptyDrillProgress();
  if (typeof window === 'undefined') return base;

  try {
    const raw = window.localStorage.getItem(DRILL_PROGRESS_STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return base;
    const record = parsed as Record<string, unknown>;
    for (const tag of DRILL_TAGS) {
      base[tag.id] = normalizeStatsEntry(record[tag.id], tag.id);
    }
    return base;
  } catch {
    return base;
  }
}

export function saveDrillProgress(progress: DrillProgressMap): void {
  if (typeof window === 'undefined') return;
  try {
    const payload: DrillProgressMap = {};
    for (const tag of DRILL_TAGS) {
      payload[tag.id] = normalizeStatsEntry(progress[tag.id], tag.id);
    }
    window.localStorage.setItem(DRILL_PROGRESS_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // quota / private mode 等は握りつぶす（呼び出し側はメモリ上の progress を維持できる）
  }
}

export function recordDrillAttempt(
  progress: DrillProgressMap,
  tagId: string,
  isCorrect: boolean,
  nowIso?: string
): DrillProgressMap {
  const stamped = nowIso ?? new Date().toISOString();
  const prev = normalizeStatsEntry(progress[tagId], tagId);
  const next: DrillTagStats = {
    tagId,
    attempts: prev.attempts + 1,
    correct: prev.correct + (isCorrect ? 1 : 0),
    lastPracticedAt: stamped,
  };
  return { ...progress, [tagId]: next };
}

/** 未演習は null。演習済みは 0〜100 の整数パーセント */
export function getAccuracyRate(stats: DrillTagStats): number | null {
  if (stats.attempts <= 0) return null;
  const rate = stats.correct / stats.attempts;
  return Math.max(0, Math.min(100, Math.round(rate * 100)));
}

function getStats(progress: DrillProgressMap, tagId: string): DrillTagStats {
  return normalizeStatsEntry(progress[tagId], tagId);
}

function daysSinceLastPracticed(lastPracticedAt: string | null, nowMs: number): number {
  if (!lastPracticedAt) return DAYS_SINCE_CAP;
  const t = new Date(lastPracticedAt).getTime();
  if (Number.isNaN(t)) return 0;
  const days = Math.floor(Math.max(0, nowMs - t) / MS_PER_DAY);
  return Math.min(days, DAYS_SINCE_CAP);
}

function weaknessScore(stats: DrillTagStats, nowMs: number): number {
  const accuracy = stats.attempts > 0 ? stats.correct / stats.attempts : 0;
  const days = daysSinceLastPracticed(stats.lastPracticedAt, nowMs);
  return (1 - accuracy) * 100 + days * 3;
}

function sortByTieBreak(a: DrillTag, b: DrillTag, progress: DrillProgressMap): number {
  const sa = getStats(progress, a.id);
  const sb = getStats(progress, b.id);
  const ta = sa.lastPracticedAt ? new Date(sa.lastPracticedAt).getTime() : 0;
  const tb = sb.lastPracticedAt ? new Date(sb.lastPracticedAt).getTime() : 0;
  if (ta !== tb) return ta - tb;
  return a.order - b.order;
}

/**
 * 決定論的に次の1タグ ID を返す（必ず DRILL_TAGS のいずれか）。
 * @param excludeTagId 直前出題タグ。候補が2つ以上あるときだけ後回しにする。
 */
export function pickNextDrillTag(
  progress: DrillProgressMap,
  excludeTagId?: string,
  nowMs?: number
): string {
  const now = nowMs ?? Date.now();
  const tags = [...DRILL_TAGS].sort((a, b) => a.order - b.order);

  const unpracticed = tags.filter((tag) => getStats(progress, tag.id).attempts === 0);
  if (unpracticed.length > 0) {
    return unpracticed[0]!.id;
  }

  const scored = tags.map((tag) => ({
    tag,
    score: weaknessScore(getStats(progress, tag.id), now),
  }));
  const maxScore = Math.max(...scored.map((item) => item.score));
  let candidates = scored.filter((item) => item.score === maxScore).map((item) => item.tag);

  if (excludeTagId && candidates.length > 1) {
    const filtered = candidates.filter((tag) => tag.id !== excludeTagId);
    if (filtered.length > 0) candidates = filtered;
  }

  candidates.sort((a, b) => sortByTieBreak(a, b, progress));
  return candidates[0]!.id;
}