// ==========================================
// Apex Suite: Math Lab - Pattern History helpers
// ==========================================
// patternHistory / dailyQuestMode / excludedUnitIds の正規化と、既習印の表示用ヘルパー。
// ストア・クラウド同期（app_state）・UI のどこからでも使える純粋関数のみ。

import type { DailyQuestMode, PatternHistoryEntry } from '@/types/mathLab';

/** patternHistory を安全に正規化する（壊れたエントリは捨てる） */
export function normalizePatternHistory(value: unknown): Record<string, PatternHistoryEntry> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const next: Record<string, PatternHistoryEntry> = {};
  for (const [patternId, item] of Object.entries(value as Record<string, unknown>)) {
    if (!patternId || !item || typeof item !== 'object') continue;
    const entry = item as Record<string, unknown>;
    if (typeof entry.lastPracticedAt !== 'string' || !entry.lastPracticedAt) continue;
    const count = typeof entry.practiceCount === 'number' ? Math.max(0, Math.round(entry.practiceCount)) : 1;
    const incorrect =
      typeof entry.incorrectCount === 'number' ? Math.max(0, Math.round(entry.incorrectCount)) : undefined;
    next[patternId] = {
      lastPracticedAt: entry.lastPracticedAt,
      practiceCount: count,
      isMastered: entry.isMastered === true,
      ...(incorrect !== undefined ? { incorrectCount: incorrect } : {}),
    };
  }
  return next;
}

export function normalizeDailyQuestMode(value: unknown): DailyQuestMode {
  return value === 'custom' ? 'custom' : 'auto';
}

export function normalizeExcludedUnitIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((item): item is string => typeof item === 'string' && item.length > 0))];
}

/** ISO 日時 → `MM/DD`（ローカル時間）。不正な値は空文字 */
export function formatPracticeDate(iso: string | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${month}/${day}`;
}
