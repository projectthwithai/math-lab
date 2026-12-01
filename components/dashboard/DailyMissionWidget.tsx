'use client';

// ==========================================
// Apex Suite: Math Lab - Daily Mission Widget
// ==========================================
// ホームのデイリークエスト。設定した教科・単元・★1〜★5でワークスペースへ直行する。

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import { CheckCircle2, Flame, Gift, History, Sparkles, Target, Zap } from 'lucide-react';

import { useDailyQuestStore } from '@/lib/store/dailyQuestStore';
import { useUserStore, isQuestStreakGrantedToday } from '@/lib/store/userStore';
import {
  MAX_DAILY_QUEST_REWARDS_PER_DAY,
  STREAK_QUEST_GOAL,
  SUBJECT_LABEL,
  buildQuestWorkspaceHref,
} from '@/data/dailyQuests';
import type { DailyQuestAutoReason } from '@/types/mathLab';
import { formatStarDifficulty } from '@/lib/engine/difficultyScale';
import { getUnitById } from '@/data/unitsData';
import { DAILY_QUEST_ENERGY_REWARD } from '@/lib/engine/energyCosts';
import DailyQuestSettingsModal, { type DailyQuestSettingsPayload } from './DailyQuestSettingsModal';

const AUTO_REASON_BADGE: Record<DailyQuestAutoReason, { label: string; className: string }> = {
  new: {
    label: '未着手',
    className: 'border-cyan-400/40 bg-cyan-400/10 text-cyan-700 dark:text-cyan-200',
  },
  weak: {
    label: '弱点克服',
    className: 'border-amber-400/40 bg-amber-400/10 text-amber-700 dark:text-amber-200',
  },
  review: {
    label: '忘却復習',
    className: 'border-emerald-400/40 bg-emerald-400/10 text-emerald-700 dark:text-emerald-200',
  },
};

function AutoReasonBadge({ reason }: { reason: DailyQuestAutoReason }) {
  const meta = AUTO_REASON_BADGE[reason];
  return (
    <span
      className={`mt-1.5 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${meta.className}`}
    >
      {reason === 'review' ? <History className="h-3 w-3" /> : <Target className="h-3 w-3" />}
      {meta.label}
    </span>
  );
}

export default function DailyMissionWidget() {

  const hasHydrated = useDailyQuestStore((state) => state.hasHydrated);
  const quests = useDailyQuestStore((state) => state.quests);
  const rewardsClaimedToday = useDailyQuestStore((state) => state.rewardsClaimedToday);
  const claimQuest = useDailyQuestStore((state) => state.claimQuest);
  const saveQuestSettings = useDailyQuestStore((state) => state.saveQuestSettings);
  const applyAutoQuests = useDailyQuestStore((state) => state.applyAutoQuests);
  const dailyQuestMode = useUserStore((state) => state.dailyQuestMode);
  const excludedUnitIds = useUserStore((state) => state.excludedUnitIds);
  const setDailyQuestPrefs = useUserStore((state) => state.setDailyQuestPrefs);
  const ensureToday = useDailyQuestStore((state) => state.ensureToday);
  const questCount = useDailyQuestStore((state) => state.questCount);
  const streakDays = useUserStore((state) => state.streakDays);
  const lastStreakGrantDateISO = useUserStore((state) => state.lastStreakGrantDateISO);
  const pendingStreakCelebration = useUserStore((state) => state.pendingStreakCelebration);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [flash, setFlash] = useState<{ id: string; label: string } | null>(null);

  useEffect(() => {
    if (hasHydrated) ensureToday();
  }, [hasHydrated, ensureToday]);

  const completedCount = quests.filter((quest) => quest.isCompleted).length;
  const canClaimMore = rewardsClaimedToday < MAX_DAILY_QUEST_REWARDS_PER_DAY;
  const streakGrantedToday = isQuestStreakGrantedToday(lastStreakGrantDateISO);
  const questsUntilStreak = Math.max(0, STREAK_QUEST_GOAL - completedCount);

  /** 設定を保存し、即座にホームのデイリークエストへ反映する（自動モードも API 不使用） */
  const handleSaveSettings = (payload: DailyQuestSettingsPayload) => {
    setDailyQuestPrefs({ mode: payload.mode, excludedUnitIds: payload.excludedUnitIds });
    if (payload.mode === 'auto' && applyAutoQuests(payload.questCount)) return;
    saveQuestSettings(payload.questCount, payload.quests);
  };

  const handleClaim = (id: string) => {
    const result = claimQuest(id);
    if (!result) return;
    setFlash({ id, label: `Energy +${result.energyAmount}` });
    window.setTimeout(() => setFlash(null), 2200);
  };

  return (
    <section className="relative overflow-hidden rounded-2xl surface-panel p-4 backdrop-blur-md sm:p-5">
      <div className="relative mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-widest text-slate-500">
            Daily Quest
            <span className="inline-flex items-center gap-1 rounded-full border border-cyan-400/40 bg-cyan-400/10 px-2 py-0.5 text-[10px] font-bold normal-case tracking-normal text-cyan-700 dark:text-cyan-200">
              <Sparkles className="h-3 w-3" />
              {dailyQuestMode === 'auto' ? '自動おまかせ' : 'カスタム'}
            </span>
          </p>
          <h2 className="mt-1 flex items-center gap-2 text-lg font-semibold tracking-tight text-slate-900 dark:text-zinc-100 sm:text-xl">
            <Target className="h-5 w-5 text-amber-500 dark:text-amber-400" />
            本日のデイリークエスト
            <span className="text-lg font-medium text-slate-400">
              ({completedCount}/{quests.length})
            </span>
          </h2>
          <p className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-400/10 px-3 py-1 text-xs font-semibold text-amber-800 dark:text-amber-200">
            <Zap className="h-3.5 w-3.5" />
             本日のエネルギー報酬受取枠: {rewardsClaimedToday}/{MAX_DAILY_QUEST_REWARDS_PER_DAY}
          </p>
          <p
            className={`mt-2 inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
              streakGrantedToday
                ? 'border-orange-400/50 bg-orange-400/15 text-orange-800 dark:text-orange-200'
                : 'border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400'
            }`}
          >
            <Flame className={`h-3.5 w-3.5 ${streakGrantedToday ? 'text-orange-500' : 'opacity-50'}`} />
            {streakGrantedToday
              ? `本日のストリーク更新済み（${streakDays}日連続）`
              : `あと${questsUntilStreak}問でストリーク更新`}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          className="flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-cyan-400/60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        >
           クエストを編集
        </button>
      </div>

      <AnimatePresence>
        {pendingStreakCelebration != null && (
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8 }}
            className="relative mb-4 overflow-hidden rounded-xl border border-orange-400/50 bg-orange-400/15 px-4 py-3 text-center"
          >
            <motion.p
              initial={{ scale: 0.9 }}
              animate={{ scale: [0.9, 1.06, 1] }}
              transition={{ duration: 0.55 }}
              className="text-sm font-bold text-orange-800 dark:text-orange-100 sm:text-base"
            >
              本日の目標達成！ストリーク更新（{pendingStreakCelebration}日連続！）
            </motion.p>
          </motion.div>
        )}
      </AnimatePresence>

      <ol className="relative grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {quests.map((quest) => {
          const canClaim = quest.isCompleted && !quest.isRewardClaimed && canClaimMore;
          const unitSummary = quest.unitIds
            .map((id) => getUnitById(id)?.title)
            .filter(Boolean)
            .slice(0, 2)
            .join(' / ');

          return (
            <li
              key={quest.id}
              className={`group relative flex flex-col rounded-xl p-4 backdrop-blur-md transition-colors ${
                quest.isRewardClaimed
                  ? 'border border-emerald-400/30 bg-emerald-50/70 dark:bg-emerald-950/40'
                  : 'surface-card'
              }`}
            >
            {!quest.isCompleted ? (
              <Link href={buildQuestWorkspaceHref(quest)} className="flex h-full flex-col">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold tabular-nums text-slate-400">
                    {String(quest.questNumber).padStart(2, '0')}
                  </span>
                  <span className="rounded-full border border-amber-400/40 bg-amber-400/10 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-200">
                    {formatStarDifficulty(quest.difficulty)}
                  </span>
                </div>
                <h3 className="text-sm font-semibold tracking-tight text-slate-900 dark:text-white">{quest.title}</h3>
                {quest.autoReason && <AutoReasonBadge reason={quest.autoReason} />}
                <p className="mt-1 text-xs text-slate-500">
                  {quest.subjects.map((subject) => SUBJECT_LABEL[subject]).join('・') || '理数'}
                  {unitSummary ? ` ／ ${unitSummary}${quest.unitIds.length > 2 ? ' 他' : ''}` : ''}
                </p>
                <span className="mt-4 flex w-full items-center justify-center rounded-lg border border-slate-300 py-2 text-xs font-semibold text-slate-700 transition-colors group-hover:border-cyan-400/60 group-hover:text-cyan-700 dark:border-slate-600 dark:text-slate-300">
                  問題を解く（0 Energy）
                </span>
              </Link>
            ) : (
              <>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold tabular-nums text-slate-400">
                    {String(quest.questNumber).padStart(2, '0')}
                  </span>
                  <span className="rounded-full border border-amber-400/40 bg-amber-400/10 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-200">
                    {formatStarDifficulty(quest.difficulty)}
                  </span>
                </div>
                <h3 className="text-sm font-semibold tracking-tight text-slate-900 dark:text-white">{quest.title}</h3>
                {quest.autoReason && <AutoReasonBadge reason={quest.autoReason} />}
                <p className="mt-1 flex-1 text-xs text-slate-500">
                  {quest.subjects.map((subject) => SUBJECT_LABEL[subject]).join('・') || '理数'}
                  {unitSummary ? ` ／ ${unitSummary}${quest.unitIds.length > 2 ? ' 他' : ''}` : ''}
                </p>
                <div className="mt-4">
                  {quest.isRewardClaimed ? (
                    <p className="flex items-center justify-center gap-1.5 rounded-lg border border-emerald-400/40 py-2 text-xs font-bold text-emerald-600 dark:text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      報酬受け取り済み
                    </p>
                  ) : canClaim ? (
                    <button
                      type="button"
                      onClick={() => handleClaim(quest.id)}
                      className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-900 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 dark:border-slate-700 dark:bg-slate-100 dark:text-slate-950"
                    >
                      <Gift className="h-3.5 w-3.5" />
                      報酬を受け取る（Energy +{DAILY_QUEST_ENERGY_REWARD}）
                    </button>
                  ) : (
                    <p className="rounded-lg border border-slate-300 py-2 text-center text-[11px] font-semibold text-slate-500 dark:border-slate-700">
                      本日の報酬枠は使い切りました
                    </p>
                  )}
                </div>
              </>
            )}

              <AnimatePresence>
                {flash?.id === quest.id && (
                  <motion.p
                    initial={{ opacity: 0, y: 8, scale: 0.92 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -8 }}
                    className="absolute inset-x-3 top-2 z-10 flex items-center justify-center gap-1 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold tracking-tight text-slate-900 shadow-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    {flash.label} 獲得！
                  </motion.p>
                )}
              </AnimatePresence>
            </li>
          );
        })}
      </ol>

      {settingsOpen && (
        <DailyQuestSettingsModal
          questCount={questCount}
          quests={quests}
          mode={dailyQuestMode}
          excludedUnitIds={excludedUnitIds}
          onClose={() => setSettingsOpen(false)}
          onSave={handleSaveSettings}
        />
      )}
    </section>
  );
}
