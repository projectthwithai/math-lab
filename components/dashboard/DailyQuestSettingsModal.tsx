'use client';

// ==========================================
// Math Lab - Daily Quest Settings Modal
// ==========================================
// 全画面フルスクリーンで、クエスト総数と各クエストの教科・単元・難易度を編集する。

import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Circle,
  History,
  SlidersHorizontal,
  Sparkles,
  Target,
  X,
} from 'lucide-react';

import type { CustomDailyQuest, DailyQuestAutoReason, DailyQuestMode, Subject } from '@/types/mathLab';
import { UNIT_CATEGORIES, UNITS_DATA } from '@/data/unitsData';
import { useUserStore } from '@/lib/store/userStore';
import { AUTO_CURRICULUM_ORDER, generateAutoQuestPicks } from '@/lib/engine/autoQuestGenerator';
import {
  MAX_DAILY_QUEST_COUNT,
  MIN_DAILY_QUEST_COUNT,
  SUBJECT_LABEL,
  buildQuestTitle,
  normalizeDailyQuests,
} from '@/data/dailyQuests';
import { DIFFICULTY_STAR_META, clampDifficulty, formatStarDifficulty } from '@/lib/engine/difficultyScale';

export interface DailyQuestSettingsPayload {
  mode: DailyQuestMode;
  questCount: number;
  quests: CustomDailyQuest[];
  excludedUnitIds: string[];
}

interface DailyQuestSettingsModalProps {
  questCount: number;
  quests: CustomDailyQuest[];
  mode: DailyQuestMode;
  excludedUnitIds: string[];
  onClose: () => void;
  onSave: (payload: DailyQuestSettingsPayload) => void;
}

const AUTO_REASON_META: Record<DailyQuestAutoReason, { label: string; className: string }> = {
  new: { label: '未着手', className: 'border-cyan-400/40 bg-cyan-400/10 text-cyan-200' },
  weak: { label: '弱点', className: 'border-amber-400/40 bg-amber-400/10 text-amber-200' },
  review: { label: '忘却復習', className: 'border-emerald-400/40 bg-emerald-400/10 text-emerald-200' },
};

const SUBJECTS: Subject[] = ['math', 'physics', 'chemistry'];

const SUBJECT_CHIP: Record<Subject, string> = {
  math: 'border-cyan-400/50 bg-cyan-400/15 text-cyan-200',
  physics: 'border-violet-400/50 bg-violet-400/15 text-violet-200',
  chemistry: 'border-emerald-400/50 bg-emerald-400/15 text-emerald-200',
};

export default function DailyQuestSettingsModal({
  questCount,
  quests,
  mode,
  excludedUnitIds,
  onClose,
  onSave,
}: DailyQuestSettingsModalProps) {
  const [mounted, setMounted] = useState(false);
  const [count, setCount] = useState(questCount);
  const [drafts, setDrafts] = useState<CustomDailyQuest[]>(() => normalizeDailyQuests(quests, questCount));
  const [openQuestNumber, setOpenQuestNumber] = useState(1);
  const [draftMode, setDraftMode] = useState<DailyQuestMode>(mode);
  const [draftExcluded, setDraftExcluded] = useState<string[]>(excludedUnitIds);

  const patternHistory = useUserStore((state) => state.patternHistory);
  const clearedPatternIds = useUserStore((state) => state.clearedPatternIds);
  const discoveredPatterns = useUserStore((state) => state.discoveredPatterns);
  const patternCustomNames = useUserStore((state) => state.patternCustomNames);

  const visibleQuests = useMemo(() => normalizeDailyQuests(drafts, count), [drafts, count]);
  const excludedSet = useMemo(() => new Set(draftExcluded), [draftExcluded]);
  const allUnitsExcluded = UNITS_DATA.every((unit) => excludedSet.has(unit.id));

  // 現在の設定で出題される内容のプレビュー（クライアント計算のみ）
  const autoPreview = useMemo(
    () =>
      draftMode === 'auto'
        ? generateAutoQuestPicks({
            count,
            excludedUnitIds: draftExcluded,
            patternHistory,
            clearedPatternIds,
            discoveredPatterns,
            patternCustomNames,
          })
        : [],
    [draftMode, count, draftExcluded, patternHistory, clearedPatternIds, discoveredPatterns, patternCustomNames]
  );

  const toggleUnitExcluded = (unitId: string) => {
    setDraftExcluded((current) =>
      current.includes(unitId) ? current.filter((id) => id !== unitId) : [...current, unitId]
    );
  };

  const toggleCategoryExcluded = (category: (typeof AUTO_CURRICULUM_ORDER)[number]) => {
    const ids = UNITS_DATA.filter((unit) => unit.category === category).map((unit) => unit.id);
    setDraftExcluded((current) => {
      const allExcluded = ids.every((id) => current.includes(id));
      if (allExcluded) return current.filter((id) => !ids.includes(id));
      return [...new Set([...current, ...ids])];
    });
  };

  useEffect(() => {
    setMounted(true);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  const updateQuest = (questNumber: number, patch: Partial<CustomDailyQuest>) => {
    setDrafts((current) =>
      normalizeDailyQuests(current, MAX_DAILY_QUEST_COUNT).map((quest) => {
        if (quest.questNumber !== questNumber) return quest;
        const next = { ...quest, ...patch };
        if (!patch.title) next.title = buildQuestTitle(next);
        return next;
      })
    );
  };

  const toggleSubject = (quest: CustomDailyQuest, subject: Subject) => {
    const subjects = quest.subjects.includes(subject)
      ? quest.subjects.filter((item) => item !== subject)
      : [...quest.subjects, subject];
    const allowed = new Set(
      UNITS_DATA.filter((unit) => subjects.includes(unit.subject)).map((unit) => unit.id)
    );
    const unitIds = quest.unitIds.filter((id) => allowed.has(id));
    updateQuest(quest.questNumber, { subjects, unitIds });
  };

  const toggleUnit = (quest: CustomDailyQuest, unitId: string) => {
    const unitIds = quest.unitIds.includes(unitId)
      ? quest.unitIds.filter((id) => id !== unitId)
      : [...quest.unitIds, unitId];
    updateQuest(quest.questNumber, { unitIds });
  };

  const handleDiscard = () => {
    setCount(questCount);
    setDrafts(normalizeDailyQuests(quests, questCount));
    setDraftMode(mode);
    setDraftExcluded(excludedUnitIds);
    onClose();
  };

  const canSave = draftMode === 'custom' || (!allUnitsExcluded && autoPreview.length > 0);

  const handleSave = () => {
    if (!canSave) return;
    // カスタム保存時は、自動出題で付いたパターン固定を外し、手動設定どおり単元からの出題に戻す。
    const manualQuests = visibleQuests.map((quest) => {
      const next = { ...quest };
      delete next.patternId;
      delete next.subtopicId;
      delete next.autoReason;
      return next;
    });
    onSave({
      mode: draftMode,
      questCount: count,
      quests: draftMode === 'custom' ? manualQuests : visibleQuests,
      excludedUnitIds: draftExcluded,
    });
    onClose();
  };

  if (!mounted) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 bg-black/95 backdrop-blur-xl overflow-y-auto">
      <div className="relative mx-auto flex min-h-full max-w-5xl flex-col p-6 md:p-10">
        <button
          type="button"
          onClick={handleDiscard}
          className="absolute right-6 top-6 rounded-full border border-zinc-800 bg-[#0b0d14] p-2 text-zinc-400 transition-colors hover:text-zinc-100 md:right-10 md:top-10"
          aria-label="保存せずに閉じる"
        >
          <X className="h-5 w-5 text-zinc-400 hover:text-zinc-100" />
        </button>

        <header className="pr-14">
          <h2 className="text-2xl font-semibold tracking-tight text-white md:text-3xl">
             デイリークエストを編集
          </h2>
          <p className="mt-2 text-sm text-slate-400">
            クエストはすべて問題を解く演習のみです。3問クリアでストリークが更新され、Energy報酬は1日最大3回まで受け取れます。
          </p>
        </header>

        <div
          role="tablist"
          aria-label="デイリークエストの出題モード"
          className="mt-6 grid grid-cols-1 gap-2 rounded-2xl border border-slate-800 bg-slate-950/80 p-1.5 sm:grid-cols-2"
        >
          <button
            type="button"
            role="tab"
            aria-selected={draftMode === 'auto'}
            onClick={() => setDraftMode('auto')}
            className={`flex items-center justify-center gap-2 rounded-xl px-4 py-3.5 text-sm font-semibold transition ${
              draftMode === 'auto'
                ? 'border border-cyan-400/60 bg-cyan-400/15 text-cyan-100 shadow-[0_0_24px_rgba(34,211,238,0.25)]'
                : 'border border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Sparkles className="h-4 w-4 shrink-0" />
            自動おまかせ (弱点・順番・忘却復習)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={draftMode === 'custom'}
            onClick={() => setDraftMode('custom')}
            className={`flex items-center justify-center gap-2 rounded-xl px-4 py-3.5 text-sm font-semibold transition ${
              draftMode === 'custom'
                ? 'border border-cyan-400/60 bg-cyan-400/15 text-cyan-100 shadow-[0_0_24px_rgba(34,211,238,0.25)]'
                : 'border border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <SlidersHorizontal className="h-4 w-4 shrink-0" />
            カスタム (1問ずつ手動設定)
          </button>
        </div>

        <section className="mt-8 rounded-2xl surface-panel p-6 md:p-8">
          <div className="mb-4 flex items-end justify-between gap-3">
            <p className="text-base font-semibold text-white">クエスト総数</p>
            <span className="text-2xl font-bold text-cyan-300">{count}問</span>
          </div>
          <input
            type="range"
            min={MIN_DAILY_QUEST_COUNT}
            max={MAX_DAILY_QUEST_COUNT}
            value={count}
            onChange={(event) => {
              const nextCount = Number(event.target.value);
              setCount(nextCount);
              if (openQuestNumber > nextCount) setOpenQuestNumber(1);
            }}
            className="w-full accent-cyan-400"
          />
          <div className="mt-4 flex flex-wrap gap-2">
            {Array.from({ length: MAX_DAILY_QUEST_COUNT - MIN_DAILY_QUEST_COUNT + 1 }, (_, index) => {
              const value = MIN_DAILY_QUEST_COUNT + index;
              return (
                <button
                  key={value}
                  type="button"
                  onClick={() => {
                    setCount(value);
                    if (openQuestNumber > value) setOpenQuestNumber(1);
                  }}
                  className={`min-w-11 rounded-full border px-3 py-1.5 text-sm font-semibold ${
                    count === value
                      ? 'border-cyan-400/60 bg-cyan-400/15 text-cyan-200'
                      : 'border-slate-700 text-slate-400 hover:border-slate-500 hover:text-slate-200'
                  }`}
                >
                  {value}
                </button>
              );
            })}
          </div>
        </section>

        {draftMode === 'auto' && (
          <div className="mt-8 flex flex-1 flex-col gap-8">
            <section className="rounded-2xl surface-panel p-6 md:p-8">
              <p className="flex items-center gap-2 text-base font-semibold text-white">
                <BookOpen className="h-4 w-4 text-cyan-300" />
                出題する単元・科目
              </p>
              <p className="mt-1 text-sm text-slate-400">
                まだ習っていない範囲はオフにしてください。オンの範囲を 数I → 数A → 数II → 数B → 数C → 数III → 物理 → 化学
                の順に走査し、未着手・弱点のパターンから出題します。一周したら、最も長く触れていないパターンを復習します。
              </p>
              <div className="mt-6 space-y-6">
                {AUTO_CURRICULUM_ORDER.map((category) => {
                  const units = UNITS_DATA.filter((unit) => unit.category === category);
                  if (units.length === 0) return null;
                  const categoryOn = units.some((unit) => !excludedSet.has(unit.id));
                  const categoryAllOn = units.every((unit) => !excludedSet.has(unit.id));
                  return (
                    <div key={category}>
                      <button
                        type="button"
                        onClick={() => toggleCategoryExcluded(category)}
                        className={`mb-3 flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-bold transition ${
                          categoryAllOn
                            ? 'border-cyan-400/60 bg-cyan-400/15 text-cyan-100'
                            : categoryOn
                              ? 'border-cyan-400/30 bg-cyan-400/5 text-cyan-200'
                              : 'border-zinc-700/60 bg-[#12141f] text-slate-500'
                        }`}
                      >
                        {categoryOn ? <CheckCircle2 className="h-4 w-4" /> : <Circle className="h-4 w-4" />}
                        {category}
                        <span className="text-xs font-medium opacity-80">
                          {units.filter((unit) => !excludedSet.has(unit.id)).length}/{units.length}
                        </span>
                      </button>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                        {units.map((unit) => {
                          const included = !excludedSet.has(unit.id);
                          return (
                            <button
                              key={unit.id}
                              type="button"
                              aria-pressed={included}
                              onClick={() => toggleUnitExcluded(unit.id)}
                              className={`flex min-h-14 items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm font-semibold leading-snug transition ${
                                included
                                  ? 'border-cyan-400/50 bg-cyan-400/10 text-cyan-100 shadow-[0_0_18px_rgba(34,211,238,0.12)]'
                                  : 'border-zinc-700/60 bg-[#12141f] text-slate-500 line-through decoration-slate-600'
                              }`}
                            >
                              {included ? (
                                <CheckCircle2 className="h-4 w-4 shrink-0 text-cyan-300" />
                              ) : (
                                <Circle className="h-4 w-4 shrink-0 text-slate-600" />
                              )}
                              {unit.title}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
              {allUnitsExcluded && (
                <p className="mt-5 flex items-center gap-2 rounded-xl border border-amber-400/40 bg-amber-400/10 px-4 py-3 text-sm text-amber-200">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  すべての単元がオフです。少なくとも1つの単元をオンにしてください。
                </p>
              )}
            </section>

            {autoPreview.length > 0 && (
              <section className="rounded-2xl surface-panel p-6 md:p-8">
                <p className="flex items-center gap-2 text-base font-semibold text-white">
                  <Target className="h-4 w-4 text-amber-300" />
                  今日の出題プレビュー
                </p>
                <p className="mt-1 text-sm text-slate-400">現在の設定で、保存するとこの順番で出題されます。</p>
                <ol className="mt-4 grid grid-cols-1 gap-2 md:grid-cols-2">
                  {autoPreview.map((pick, index) => {
                    const reason = AUTO_REASON_META[pick.reason];
                    const unit = UNITS_DATA.find((item) => item.id === pick.unitId);
                    return (
                      <li
                        key={`${pick.pattern.id}-${index}`}
                        className="flex items-start gap-3 rounded-xl border border-zinc-700/60 bg-[#12141f] px-4 py-3"
                      >
                        <span className="mt-0.5 text-xs font-bold tabular-nums text-slate-500">
                          {String(index + 1).padStart(2, '0')}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold text-slate-100">
                            {patternCustomNames[pick.pattern.id]?.trim() ||
                              pick.pattern.customName?.trim() ||
                              pick.pattern.patternName}
                          </span>
                          <span className="block truncate text-xs text-slate-500">
                            {unit ? `${unit.category} / ${unit.title}` : ''}
                          </span>
                        </span>
                        <span
                          className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${reason.className}`}
                        >
                          {pick.reason === 'review' ? <History className="h-3 w-3" /> : <Target className="h-3 w-3" />}
                          {reason.label}
                        </span>
                      </li>
                    );
                  })}
                </ol>
              </section>
            )}
          </div>
        )}

        {draftMode === 'custom' && (
        <ol className="mt-8 flex flex-1 flex-col gap-4">
          {visibleQuests.map((quest) => {
            const isOpen = openQuestNumber === quest.questNumber;
            const unitPool = UNITS_DATA.filter(
              (unit) => quest.subjects.length === 0 || quest.subjects.includes(unit.subject)
            );
            return (
              <li
                key={quest.id}
                className="overflow-hidden rounded-2xl surface-panel"
              >
                <button
                  type="button"
                  onClick={() => setOpenQuestNumber(isOpen ? 0 : quest.questNumber)}
                  className="flex w-full items-center justify-between gap-4 px-6 py-5 text-left md:px-8"
                  aria-expanded={isOpen}
                >
                  <span>
                    <span className="block text-lg font-semibold text-white">
                      クエスト {String(quest.questNumber).padStart(2, '0')}
                    </span>
                    <span className="mt-1 block text-sm text-slate-400">
                      {quest.subjects.map((subject) => SUBJECT_LABEL[subject]).join('・') || '教科未選択'}
                      {' / '}
                      {formatStarDifficulty(quest.difficulty)}
                      {' / '}
                      単元 {quest.unitIds.length}件
                    </span>
                  </span>
                  <ChevronDown
                    className={`h-5 w-5 shrink-0 text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                  />
                </button>

                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.22, ease: 'easeOut' }}
                      className="overflow-hidden"
                    >
                      <div className="space-y-8 border-t border-slate-800 px-6 py-6 md:px-8 md:py-8">
                        <div>
                          <p className="text-xs font-bold uppercase tracking-widest text-slate-500">教科</p>
                          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                            {SUBJECTS.map((subject) => {
                              const checked = quest.subjects.includes(subject);
                              return (
                                <label
                                  key={subject}
                                  className={`flex cursor-pointer items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-semibold transition ${
                                    checked
                                      ? SUBJECT_CHIP[subject]
                                      : 'border-zinc-700/60 bg-[#12141f] text-slate-400 shadow-lg shadow-black/40 hover:border-slate-500'
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggleSubject(quest, subject)}
                                    className="h-4 w-4 accent-cyan-400"
                                  />
                                  {SUBJECT_LABEL[subject]}
                                </label>
                              );
                            })}
                          </div>
                        </div>

                        <div>
                          <p className="text-xs font-bold uppercase tracking-widest text-slate-500">
                            単元（複数選択・ランダム出題）
                          </p>
                          <div className="mt-3 space-y-6">
                            {UNIT_CATEGORIES.map((category) => {
                              const units = unitPool.filter((unit) => unit.category === category);
                              if (units.length === 0) return null;
                              return (
                                <div key={category}>
                                  <p className="mb-3 text-sm font-bold text-slate-300">{category}</p>
                                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                                    {units.map((unit) => {
                                      const checked = quest.unitIds.includes(unit.id);
                                      return (
                                        <label
                                          key={unit.id}
                                          className={`flex cursor-pointer items-start gap-3 rounded-xl border px-4 py-3 text-sm leading-snug transition ${
                                            checked
                                              ? 'border-cyan-400/40 bg-cyan-400/10 text-cyan-100'
                                              : 'border-zinc-700/60 bg-[#12141f] text-slate-300 shadow-lg shadow-black/40 hover:border-slate-600'
                                          }`}
                                        >
                                          <input
                                            type="checkbox"
                                            checked={checked}
                                            onChange={() => toggleUnit(quest, unit.id)}
                                            className="mt-0.5 h-4 w-4 shrink-0 accent-cyan-400"
                                          />
                                          {unit.title}
                                        </label>
                                      );
                                    })}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        <div>
                          <p className="text-xs font-bold uppercase tracking-widest text-slate-500">難易度</p>
                          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
                            {DIFFICULTY_STAR_META.map((meta) => (
                              <button
                                key={meta.value}
                                type="button"
                                title={meta.hint}
                                onClick={() =>
                                  updateQuest(quest.questNumber, { difficulty: clampDifficulty(meta.value) })
                                }
                                className={`rounded-xl border px-3 py-3 text-sm font-semibold transition ${
                                  quest.difficulty === meta.value
                                    ? 'border-amber-400/70 bg-amber-400/15 text-amber-200 shadow-[0_0_20px_rgba(251,191,36,0.18)]'
                                    : 'border-zinc-700/60 bg-[#12141f] text-slate-400 shadow-lg shadow-black/40 hover:border-slate-600 hover:text-slate-200'
                                }`}
                              >
                                {meta.starLabel}
                                <span className="mt-1 block text-xs font-medium opacity-80">{meta.label}</span>
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </li>
            );
          })}
        </ol>
        )}

        <div className="sticky bottom-0 mt-10 grid grid-cols-2 gap-3 bg-gradient-to-t from-black via-black/95 to-transparent pt-6 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={handleDiscard}
            className="flex min-h-14 items-center justify-center gap-2 rounded-xl border border-slate-600 bg-slate-900 py-4 text-sm font-medium tracking-tight text-slate-200 transition hover:border-slate-400 hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
            保存せずに閉じる
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={!canSave}
            className="flex min-h-14 items-center justify-center gap-2 rounded-xl border border-cyan-400/60 bg-cyan-400/15 py-4 text-sm font-medium tracking-tight text-cyan-100 shadow-[0_0_32px_rgba(34,211,238,0.35)] transition hover:bg-cyan-400/25 disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none"
          >
            <Check className="h-4 w-4" />
            設定を保存して閉じる
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
