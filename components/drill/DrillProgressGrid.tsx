'use client';

// ==========================================
// Apex Suite: Math Lab - /drill 20タグ進捗グリッド
// ==========================================

import { DRILL_TAGS, DRILL_UNITS, type DrillTag } from '@/lib/drill/drillConfig';
import { getAccuracyRate, type DrillProgressMap, type DrillTagStats } from '@/lib/drill/drillScheduler';

interface DrillProgressGridProps {
  progress: DrillProgressMap;
  activeTagId?: string | null;
  onSelectTag: (tagId: string) => void;
}

function emptyStats(tagId: string): DrillTagStats {
  return { tagId, attempts: 0, correct: 0, lastPracticedAt: null };
}

function formatLastPracticed(iso: string | null): string {
  if (!iso) return '未演習';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '未演習';
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${month}/${day}`;
}

function cellTone(stats: DrillTagStats): string {
  const rate = getAccuracyRate(stats);
  if (rate === null) return 'bg-zinc-900/60 border-zinc-800 text-zinc-400';
  if (rate <= 49) return 'bg-rose-950/40 border-rose-500/40 text-rose-200';
  if (rate <= 79) return 'bg-amber-950/40 border-amber-500/40 text-amber-200';
  return 'bg-emerald-950/40 border-emerald-500/40 text-emerald-200';
}

function tagsForUnit(unitId: DrillTag['unit']): DrillTag[] {
  return DRILL_TAGS.filter((tag) => tag.unit === unitId).sort((a, b) => a.order - b.order);
}

export default function DrillProgressGrid({
  progress,
  activeTagId = null,
  onSelectTag,
}: DrillProgressGridProps) {
  const practicedCount = DRILL_TAGS.filter((tag) => (progress[tag.id]?.attempts ?? 0) > 0).length;

  return (
    <section className="rounded-2xl border border-zinc-800/80 bg-[#0b0d14] p-4 sm:p-5">
      <p className="text-xs text-zinc-400">
        演習済み {practicedCount} / {DRILL_TAGS.length} タグ
      </p>

      <div className="mt-4 space-y-5">
        {DRILL_UNITS.map((unit) => (
          <div key={unit.id}>
            <h3 className="mb-2 text-sm font-semibold text-zinc-200">{unit.label}</h3>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {tagsForUnit(unit.id).map((tag) => {
                const stats = progress[tag.id] ?? emptyStats(tag.id);
                const rate = getAccuracyRate(stats);
                const isActive = activeTagId === tag.id;
                return (
                  <button
                    key={tag.id}
                    type="button"
                    onClick={() => onSelectTag(tag.id)}
                    className={`rounded-xl border p-3 text-left transition-colors ${cellTone(stats)} ${
                      isActive ? 'ring-1 ring-cyan-400' : ''
                    }`}
                  >
                    <p className="text-xs font-semibold leading-snug">{tag.label}</p>
                    <p className="mt-1.5 text-[11px] opacity-90">
                      {rate === null ? '—' : `${rate}%  ${stats.correct}/${stats.attempts}`}
                    </p>
                    <p className="mt-0.5 text-[10px] opacity-70">{formatLastPracticed(stats.lastPracticedAt)}</p>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}