'use client';

// ==========================================
// Apex Suite: Math Lab - /drill メイン画面（3単元・ゼロプロンプト）
// ==========================================

import { useEffect, useRef, useState } from 'react';
import { Grid2X2, Loader2, MessageSquare } from 'lucide-react';

import DrillMiniChat from '@/components/drill/DrillMiniChat';
import DrillProgressGrid from '@/components/drill/DrillProgressGrid';
import KaTeXText from '@/components/workspace/KaTeXText';
import LaTeXKeypad from '@/components/workspace/LaTeXKeypad';
import { useAuthSession } from '@/lib/auth/useAuthSession';
import { DRILL_TAG_MAP, DRILL_TAGS } from '@/lib/drill/drillConfig';
import {
  dequeueDrillItemById,
  DRILL_QUEUE_MAX_SIZE,
  DRILL_QUEUE_TARGET_SIZE,
  enqueueDrillItem,
  loadDrillQueue,
  pickNextQueueTag,
  saveDrillQueue,
  type DrillQueuedItem,
} from '@/lib/drill/drillQueue';
import {
  loadDrillProgress,
  recordDrillAttempt,
  saveDrillProgress,
  type DrillProgressMap,
} from '@/lib/drill/drillScheduler';
import { formatCorrectAnswerForDisplay, stringifyCorrectAnswer } from '@/lib/engine/correctAnswer';
import { regenerateProblemInstantly } from '@/lib/engine/localRegenerator';
import { isMathAnswerEquivalent } from '@/lib/engine/mathEvaluator';
import type { GeneratedProblem } from '@/types/mathLab';

const DRILL_CACHE_KEY = 'math_lab_drill_cache_v1';
const GENERATE_ERROR = '問題生成に失敗しました。再試行してください。';

type DrillCacheMap = Record<string, GeneratedProblem>;

function practicedCount(progress: DrillProgressMap): number {
  return DRILL_TAGS.filter((tag) => (progress[tag.id]?.attempts ?? 0) > 0).length;
}

function hasUsableTemplate(problem: GeneratedProblem): boolean {
  const config = problem.templateConfig;
  return Boolean(
    config &&
      config.templateText &&
      config.calcLogicJS &&
      config.variables &&
      typeof config.variables === 'object' &&
      Object.keys(config.variables).length > 0
  );
}

function loadDrillCache(): DrillCacheMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(DRILL_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as DrillCacheMap;
  } catch {
    return {};
  }
}

function saveCachedProblem(tagId: string, problem: GeneratedProblem): void {
  if (typeof window === 'undefined') return;
  try {
    const cache = loadDrillCache();
    cache[tagId] = problem;
    window.localStorage.setItem(DRILL_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // quota / private mode
  }
}

function stripLeadingStepNumber(step: string): string {
  return step.replace(/^\d+\.\s*/, '');
}

function gradeAnswer(problem: GeneratedProblem, userAnswer: string): boolean {
  const trimmed = userAnswer.trim();
  if (!trimmed) return false;
  if (problem.format === 'choice') {
    return trimmed === stringifyCorrectAnswer(problem.correctAnswer);
  }
  return isMathAnswerEquivalent(trimmed, stringifyCorrectAnswer(problem.correctAnswer));
}

function normalizeProblem(problem: GeneratedProblem): GeneratedProblem {
  return {
    ...problem,
    visualType: 'none',
    visualConfig: { type: 'none', params: {} },
  };
}

function toQueuedItem(tagId: string, problem: GeneratedProblem): DrillQueuedItem {
  return {
    id: problem.id,
    tagId,
    problem,
    createdAt: new Date().toISOString(),
  };
}

function collectExcludeTagIds(currentTagId: string | null, queue: DrillQueuedItem[]): string[] {
  const ids = new Set<string>();
  if (currentTagId) ids.add(currentTagId);
  for (const item of queue) ids.add(item.tagId);
  return [...ids];
}

function moveQueuedItemToFront(queue: DrillQueuedItem[], itemId: string): DrillQueuedItem[] {
  const index = queue.findIndex((entry) => entry.id === itemId);
  if (index <= 0) return [...queue];
  const item = queue[index];
  if (!item) return [...queue];
  return [item, ...queue.filter((entry) => entry.id !== itemId)];
}

function putQueuedItemAtFront(queue: DrillQueuedItem[], item: DrillQueuedItem): DrillQueuedItem[] {
  const without = queue.filter(
    (entry) => entry.id !== item.id && entry.problem.questionText.trim() !== item.problem.questionText.trim()
  );
  const next = [item, ...without];
  return next.slice(0, DRILL_QUEUE_MAX_SIZE);
}

export default function DrillPage() {
  const { user } = useAuthSession();
  const userEmail = user?.email ?? undefined;

  const [progress, setProgress] = useState<DrillProgressMap>({});
  const [gridOpen, setGridOpen] = useState(false);
  const [currentTagId, setCurrentTagId] = useState<string | null>(null);
  const [problem, setProblem] = useState<GeneratedProblem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [stockCount, setStockCount] = useState(0);

  const [selectedChoice, setSelectedChoice] = useState('');
  const [inputValue, setInputValue] = useState('');
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [isCorrect, setIsCorrect] = useState(false);
  const [patternRevealed, setPatternRevealed] = useState(false);
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [inputSessionKey, setInputSessionKey] = useState(0);

  const requestSeq = useRef(0);
  const startedRef = useRef(false);
  const progressRef = useRef<DrillProgressMap>({});
  const queueRef = useRef<DrillQueuedItem[]>([]);
  const currentTagIdRef = useRef<string | null>(null);
  const displayedItemIdRef = useRef<string | null>(null);
  const isPrefetchingRef = useRef(false);
  const mountedRef = useRef(false);
  const userEmailRef = useRef<string | undefined>(userEmail);
  userEmailRef.current = userEmail;

  const persistQueue = (next: DrillQueuedItem[]) => {
    queueRef.current = next;
    saveDrillQueue(next);
    if (mountedRef.current) setStockCount(next.length);
  };

  const resetAnswerState = () => {
    setSelectedChoice('');
    setInputValue('');
    setIsSubmitted(false);
    setIsCorrect(false);
    setPatternRevealed(false);
    setIsChatOpen(false);
  };

  const applyProblem = (tagId: string, next: GeneratedProblem, queuedItemId: string | null) => {
    currentTagIdRef.current = tagId;
    displayedItemIdRef.current = queuedItemId;
    setCurrentTagId(tagId);
    setProblem(next);
    resetAnswerState();
    setInputSessionKey((key) => key + 1);
    setError(null);
    saveCachedProblem(tagId, next);
  };

  const showQueuedItem = (item: DrillQueuedItem) => {
    applyProblem(item.tagId, normalizeProblem(item.problem), item.id);
    setLoading(false);
    setGridOpen(false);
  };

  const tryLocalFromCache = (tagId: string): GeneratedProblem | null => {
    const cached = loadDrillCache()[tagId];
    if (!cached || !hasUsableTemplate(cached)) return null;
    try {
      const regenerated = regenerateProblemInstantly(cached).problem;
      if (!regenerated.questionText.trim()) return null;
      return normalizeProblem(regenerated);
    } catch {
      return null;
    }
  };

  const acquireGenerateLock = async (): Promise<boolean> => {
    while (mountedRef.current) {
      if (!isPrefetchingRef.current) {
        isPrefetchingRef.current = true;
        return true;
      }
      await new Promise((resolve) => {
        window.setTimeout(resolve, 40);
      });
    }
    return false;
  };

  const requestGeneratedProblem = async (
    tagId: string,
    excludeQuestion?: string
  ): Promise<{ ok: true; problem: GeneratedProblem } | { ok: false; status?: number }> => {
    try {
      const response = await fetch('/api/drill/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tagId,
          userEmail: userEmailRef.current,
          excludeQuestion: excludeQuestion || undefined,
        }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        problem?: GeneratedProblem;
        error?: string;
      };
      if (response.ok && body.problem?.questionText && body.problem.id) {
        return { ok: true, problem: normalizeProblem(body.problem) };
      }
      return { ok: false, status: response.status };
    } catch {
      return { ok: false };
    }
  };

  const prefetchQueue = async () => {
    if (isPrefetchingRef.current) return;
    isPrefetchingRef.current = true;
    try {
      while (mountedRef.current) {
        const latest = loadDrillQueue();
        queueRef.current = latest;
        if (mountedRef.current) setStockCount(latest.length);
        if (latest.length >= DRILL_QUEUE_TARGET_SIZE) break;
        if (latest.length >= DRILL_QUEUE_MAX_SIZE) break;

        const tagId = pickNextQueueTag(
          progressRef.current,
          collectExcludeTagIds(currentTagIdRef.current, latest)
        );
        const result = await requestGeneratedProblem(tagId);
        if (!mountedRef.current) break;
        if (!result.ok) break;

        const fresh = loadDrillQueue();
        const enqueued = enqueueDrillItem(fresh, toQueuedItem(tagId, result.problem));
        persistQueue(enqueued);
        saveCachedProblem(tagId, result.problem);
      }
    } finally {
      isPrefetchingRef.current = false;
    }
  };

  const generateForeground = async (
    tagId: string,
    excludeQuestion?: string,
    allowLocalFallback = true
  ) => {
    const seq = requestSeq.current + 1;
    requestSeq.current = seq;
    setLoading(true);
    setError(null);
    setProblem(null);
    currentTagIdRef.current = tagId;
    setCurrentTagId(tagId);
    resetAnswerState();
    setGridOpen(false);

    const locked = await acquireGenerateLock();
    if (!locked || requestSeq.current !== seq) {
      if (locked) isPrefetchingRef.current = false;
      return;
    }

    try {
      const result = await requestGeneratedProblem(tagId, excludeQuestion);
      if (requestSeq.current !== seq || !mountedRef.current) return;

      let nextProblem: GeneratedProblem | null = result.ok ? result.problem : null;
      if (!nextProblem && allowLocalFallback) {
        nextProblem = tryLocalFromCache(tagId);
      }
      if (!nextProblem) {
        setError(GENERATE_ERROR);
        setLoading(false);
        return;
      }

      const item = toQueuedItem(tagId, nextProblem);
      persistQueue(putQueuedItemAtFront(loadDrillQueue(), item));
      applyProblem(tagId, nextProblem, item.id);
      setLoading(false);
    } finally {
      isPrefetchingRef.current = false;
    }

    if (requestSeq.current === seq && mountedRef.current) {
      void prefetchQueue();
    }
  };

  const showNextFromQueueOrGenerate = (excludeTagId?: string | null) => {
    const latest = loadDrillQueue();
    persistQueue(latest);
    if (latest.length > 0) {
      const item = latest[0]!;
      persistQueue(moveQueuedItemToFront(latest, item.id));
      showQueuedItem(item);
      void prefetchQueue();
      return;
    }
    const nextTag = pickNextQueueTag(progressRef.current, excludeTagId ? [excludeTagId] : []);
    void generateForeground(nextTag);
  };

  useEffect(() => {
    mountedRef.current = true;

    if (!startedRef.current) {
      startedRef.current = true;
      const loaded = loadDrillProgress();
      progressRef.current = loaded;
      setProgress(loaded);

      const queued = loadDrillQueue();
      persistQueue(queued);

      if (queued.length > 0) {
        showQueuedItem(queued[0]!);
        void prefetchQueue();
      } else {
        const firstTag = pickNextQueueTag(loaded, []);
        void generateForeground(firstTag);
      }
    } else {
      void prefetchQueue();
    }

    return () => {
      mountedRef.current = false;
    };
    // 初回マウントのみ。StrictMode 再実行時は補充だけ再開する。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const tag = currentTagId ? DRILL_TAG_MAP[currentTagId] : undefined;
  const practiced = practicedCount(progress);
  const submittedAnswer = problem?.format === 'choice' ? selectedChoice : inputValue;
  const hasChoiceOptions = Boolean(
    problem &&
      problem.format === 'choice' &&
      Array.isArray(problem.choices) &&
      problem.choices.length > 0
  );
  const usesLaTeXKeypad = Boolean(
    problem && (problem.format === 'input' || problem.format === 'descriptive')
  );
  const canSubmit = Boolean(problem) && !isSubmitted && submittedAnswer.trim().length > 0;

  const handleSubmit = () => {
    if (!problem || !currentTagId || isSubmitted) return;
    const answer = submittedAnswer.trim();
    if (!answer) return;
    const correct = gradeAnswer(problem, answer);
    setIsCorrect(correct);
    setIsSubmitted(true);
    setPatternRevealed(true);
    const nextProgress = recordDrillAttempt(progressRef.current, currentTagId, correct);
    progressRef.current = nextProgress;
    setProgress(nextProgress);
    saveDrillProgress(nextProgress);

    const itemId = displayedItemIdRef.current ?? problem.id;
    persistQueue(dequeueDrillItemById(loadDrillQueue(), itemId));
    void prefetchQueue();
  };

  const handleNext = () => {
    showNextFromQueueOrGenerate(currentTagIdRef.current);
  };

  const handleRetryNumbers = () => {
    if (!problem || !currentTagId || !hasUsableTemplate(problem)) return;
    try {
      const regenerated = normalizeProblem(regenerateProblemInstantly(problem).problem);
      const item = toQueuedItem(currentTagId, regenerated);
      persistQueue(putQueuedItemAtFront(loadDrillQueue(), item));
      applyProblem(currentTagId, regenerated, item.id);
    } catch {
      setError(GENERATE_ERROR);
    }
  };

  const handleSameTagNew = () => {
    if (!currentTagId || !problem) return;
    void generateForeground(currentTagId, problem.questionText);
  };

  const handleSelectTag = (tagId: string) => {
    const latest = loadDrillQueue();
    const match = latest.find((entry) => entry.tagId === tagId);
    if (match) {
      persistQueue(moveQueuedItemToFront(latest, match.id));
      showQueuedItem(match);
      void prefetchQueue();
      return;
    }
    void generateForeground(tagId);
  };

  return (
    <div className="min-h-screen bg-black text-zinc-100">
      <header className="border-b border-zinc-800/80 bg-[#0b0d14]">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3">
          <div className="flex items-baseline gap-2">
            <span className="text-sm font-semibold tracking-tight">Drill</span>
            <span className="text-[11px] text-zinc-500">確率・数列・指数対数</span>
            <span className="text-[11px] text-zinc-600">ストック {stockCount}</span>
          </div>
          <button
            type="button"
            onClick={() => setGridOpen((open) => !open)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700/60 bg-[#12141f] px-2.5 py-1.5 text-xs text-zinc-300 hover:border-cyan-400/40"
          >
            <Grid2X2 className="h-3.5 w-3.5" />
            進捗 {practiced}/20
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-6 lg:max-w-6xl">
        {gridOpen ? (
          <div className="mb-5">
            <DrillProgressGrid
              progress={progress}
              activeTagId={currentTagId}
              onSelectTag={handleSelectTag}
            />
          </div>
        ) : null}

        {loading ? (
          <div className="flex flex-col items-center justify-center gap-3 py-24 text-zinc-400">
            <Loader2 className="h-6 w-6 animate-spin" />
            <p className="text-sm">問題を用意しています</p>
          </div>
        ) : null}

        {!loading && error ? (
          <div className="rounded-2xl border border-zinc-800/80 bg-[#0b0d14] p-6 text-center">
            <p className="text-sm text-zinc-300">{error}</p>
            <button
              type="button"
              onClick={() => {
                if (currentTagId) void generateForeground(currentTagId);
                else showNextFromQueueOrGenerate();
              }}
              className="mt-4 rounded-lg border border-zinc-700/60 bg-[#12141f] px-4 py-2 text-sm text-zinc-100 hover:border-cyan-400/40"
            >
              再試行
            </button>
          </div>
        ) : null}

        {!loading && !error && problem && tag ? (
          <div className="flex flex-col lg:flex-row lg:items-start lg:gap-4">
          <article className="min-w-0 flex-1 rounded-2xl border border-zinc-800/80 bg-[#0b0d14] p-5">
            <div className="flex items-center justify-between gap-3">
              <p className="text-[11px] font-medium text-zinc-500">{tag.unitLabel}</p>
              {patternRevealed || isSubmitted ? (
                <p className="text-xs text-zinc-300">{tag.label}</p>
              ) : (
                <button
                  type="button"
                  onClick={() => setPatternRevealed(true)}
                  className="text-xs text-zinc-500 underline-offset-2 hover:text-zinc-300 hover:underline"
                >
                  パターンを見る
                </button>
              )}
            </div>

            <div className="mt-4 text-sm leading-relaxed text-zinc-100">
              <KaTeXText text={problem.questionText} />
            </div>

            {!isSubmitted ? (
              <div className="mt-5">
                {hasChoiceOptions ? (
                  <div className="grid gap-2">
                    {problem.choices!.map((choice) => {
                      const selected = selectedChoice === choice;
                      return (
                        <button
                          key={choice}
                          type="button"
                          onClick={() => setSelectedChoice(choice)}
                          className={`rounded-xl border px-3 py-2.5 text-left text-sm ${
                            selected
                              ? 'border-cyan-400/60 bg-cyan-400/10 text-cyan-100'
                              : 'border-zinc-700/60 bg-[#12141f] text-zinc-200'
                          }`}
                        >
                          <KaTeXText text={choice} />
                        </button>
                      );
                    })}
                  </div>
                ) : usesLaTeXKeypad ? (
                  <LaTeXKeypad
                    key={`${problem.id}-${inputSessionKey}`}
                    value={inputValue}
                    onChange={setInputValue}
                  />
                ) : null}

                {hasChoiceOptions || usesLaTeXKeypad ? (
                  <button
                    type="button"
                    onClick={handleSubmit}
                    disabled={!canSubmit}
                    className="mt-4 w-full rounded-lg bg-cyan-400 px-4 py-2.5 text-sm font-semibold text-slate-950 disabled:opacity-40"
                  >
                    解答する
                  </button>
                ) : null}
              </div>
            ) : (
              <div className="mt-5 space-y-4">
                <p className={`text-sm font-semibold ${isCorrect ? 'text-emerald-300' : 'text-rose-300'}`}>
                  {isCorrect ? '正解' : '不正解'}
                </p>
                {submittedAnswer.trim() ? (
                  <div>
                    <p className="text-[11px] text-zinc-500">あなたの解答</p>
                    <p className="mt-1 text-sm text-zinc-200">
                      <KaTeXText text={submittedAnswer} />
                    </p>
                  </div>
                ) : null}
                <div>
                  <p className="text-[11px] text-zinc-500">正答</p>
                  <p className="mt-1 text-sm text-cyan-200">
                    <KaTeXText text={formatCorrectAnswerForDisplay(problem)} />
                  </p>
                </div>

                {problem.explanation.stepByStep.length > 0 ? (
                  <ol className="list-decimal space-y-1.5 pl-5 text-sm text-zinc-300">
                    {problem.explanation.stepByStep.map((step, index) => (
                      <li key={`${problem.id}-step-${index}`}>
                        <KaTeXText text={stripLeadingStepNumber(step)} />
                      </li>
                    ))}
                  </ol>
                ) : null}

                {problem.explanation.keyFormula ? (
                  <div className="text-sm text-zinc-300">
                    <KaTeXText text={problem.explanation.keyFormula} />
                  </div>
                ) : null}

                <div className="flex flex-col gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleNext}
                    className="w-full rounded-lg bg-cyan-400 px-4 py-2.5 text-sm font-semibold text-slate-950"
                  >
                    次の1問へ
                  </button>
                  {hasUsableTemplate(problem) ? (
                    <button
                      type="button"
                      onClick={handleRetryNumbers}
                      className="w-full rounded-lg border border-zinc-700/60 bg-[#12141f] px-4 py-2.5 text-sm text-zinc-200"
                    >
                      数値だけ変えて再挑戦
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={handleSameTagNew}
                    className="text-xs text-zinc-500 underline-offset-2 hover:text-zinc-300 hover:underline"
                  >
                    同タグで別問を作る
                  </button>
                </div>
              </div>
            )}
          </article>

          {!isChatOpen ? (
            <div className="mt-3 flex justify-end lg:mt-0 lg:w-14 lg:shrink-0 lg:justify-center">
              <button
                type="button"
                onClick={() => setIsChatOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700/60 bg-[#12141f] px-2.5 py-2 text-[11px] text-zinc-300 transition hover:border-cyan-400/40 hover:text-cyan-200 lg:flex-col lg:px-2 lg:py-3"
                aria-label="質問チャットを開く"
              >
                <MessageSquare className="h-4 w-4 shrink-0" />
                <span>質問</span>
              </button>
            </div>
          ) : (
            <aside className="mt-3 flex max-h-[420px] w-full min-h-0 flex-col lg:mt-0 lg:max-h-[calc(100vh-6rem)] lg:w-80 lg:shrink-0 lg:sticky lg:top-6">
              <DrillMiniChat
                key={`${problem.id}-${inputSessionKey}`}
                tagId={tag.id}
                questionText={problem.questionText}
                userEmail={userEmail}
                {...(isSubmitted
                  ? {
                      userAnswer: submittedAnswer,
                      correctAnswer: stringifyCorrectAnswer(problem.correctAnswer),
                      stepByStep: problem.explanation.stepByStep,
                    }
                  : {})}
                onClose={() => setIsChatOpen(false)}
              />
            </aside>
          )}
          </div>
        ) : null}
      </main>
    </div>
  );
}
