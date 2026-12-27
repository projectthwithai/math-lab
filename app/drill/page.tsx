'use client';

// ==========================================
// Apex Suite: Math Lab - /drill メイン画面（3単元・ゼロプロンプト）
// ==========================================

import { useEffect, useRef, useState } from 'react';
import { Grid2X2, Loader2 } from 'lucide-react';

import DrillMiniChat from '@/components/drill/DrillMiniChat';
import DrillProgressGrid from '@/components/drill/DrillProgressGrid';
import KaTeXText from '@/components/workspace/KaTeXText';
import { useAuthSession } from '@/lib/auth/useAuthSession';
import { DRILL_TAG_MAP, DRILL_TAGS } from '@/lib/drill/drillConfig';
import {
  loadDrillProgress,
  pickNextDrillTag,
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

export default function DrillPage() {
  const { user } = useAuthSession();
  const userEmail = user?.email ?? undefined;

  const [progress, setProgress] = useState<DrillProgressMap>({});
  const [gridOpen, setGridOpen] = useState(false);
  const [currentTagId, setCurrentTagId] = useState<string | null>(null);
  const [problem, setProblem] = useState<GeneratedProblem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedChoice, setSelectedChoice] = useState('');
  const [inputValue, setInputValue] = useState('');
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [isCorrect, setIsCorrect] = useState(false);
  const [patternRevealed, setPatternRevealed] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);

  const requestSeq = useRef(0);
  const startedRef = useRef(false);
  const progressRef = useRef<DrillProgressMap>({});

  const resetAnswerState = () => {
    setSelectedChoice('');
    setInputValue('');
    setIsSubmitted(false);
    setIsCorrect(false);
    setPatternRevealed(false);
    setChatOpen(false);
  };

  const applyProblem = (tagId: string, next: GeneratedProblem) => {
    setCurrentTagId(tagId);
    setProblem(next);
    resetAnswerState();
    setError(null);
    saveCachedProblem(tagId, next);
  };

  const tryLocalFromCache = (tagId: string): GeneratedProblem | null => {
    const cached = loadDrillCache()[tagId];
    if (!cached || !hasUsableTemplate(cached)) return null;
    try {
      const regenerated = regenerateProblemInstantly(cached).problem;
      if (!regenerated.questionText.trim()) return null;
      return { ...regenerated, visualType: 'none', visualConfig: { type: 'none', params: {} } };
    } catch {
      return null;
    }
  };

  const generateForTag = async (tagId: string, excludeQuestion?: string, allowLocalFallback = true) => {
    const seq = requestSeq.current + 1;
    requestSeq.current = seq;
    setLoading(true);
    setError(null);
    setProblem(null);
    setCurrentTagId(tagId);
    resetAnswerState();
    setGridOpen(false);

    try {
      const response = await fetch('/api/drill/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tagId,
          userEmail,
          excludeQuestion: excludeQuestion || undefined,
        }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        problem?: GeneratedProblem;
        error?: string;
      };
      if (requestSeq.current !== seq) return;
      if (response.ok && body.problem?.questionText) {
        applyProblem(tagId, {
          ...body.problem,
          visualType: 'none',
          visualConfig: { type: 'none', params: {} },
        });
        setLoading(false);
        return;
      }
      throw new Error(body.error || GENERATE_ERROR);
    } catch {
      if (requestSeq.current !== seq) return;
      if (allowLocalFallback) {
        const local = tryLocalFromCache(tagId);
        if (local) {
          applyProblem(tagId, local);
          setLoading(false);
          return;
        }
      }
      setError(GENERATE_ERROR);
      setLoading(false);
    }
  };

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    const loaded = loadDrillProgress();
    progressRef.current = loaded;
    setProgress(loaded);
    const firstTag = pickNextDrillTag(loaded);
    void generateForTag(firstTag);
    // 初回マウントのみ。generateForTag はリクエスト連番で最新結果だけ採用する。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const tag = currentTagId ? DRILL_TAG_MAP[currentTagId] : undefined;
  const practiced = practicedCount(progress);
  const submittedAnswer = problem?.format === 'choice' ? selectedChoice : inputValue;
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
  };

  const handleNext = () => {
    const nextTag = pickNextDrillTag(progressRef.current, currentTagId ?? undefined);
    void generateForTag(nextTag);
  };

  const handleRetryNumbers = () => {
    if (!problem || !currentTagId || !hasUsableTemplate(problem)) return;
    try {
      const regenerated = regenerateProblemInstantly(problem).problem;
      applyProblem(currentTagId, {
        ...regenerated,
        visualType: 'none',
        visualConfig: { type: 'none', params: {} },
      });
    } catch {
      setError(GENERATE_ERROR);
    }
  };

  const handleSameTagNew = () => {
    if (!currentTagId || !problem) return;
    void generateForTag(currentTagId, problem.questionText);
  };

  const handleSelectTag = (tagId: string) => {
    void generateForTag(tagId);
  };

  return (
    <div className="min-h-screen bg-black text-zinc-100">
      <header className="border-b border-zinc-800/80 bg-[#0b0d14]">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3">
          <div className="flex items-baseline gap-2">
            <span className="text-sm font-semibold tracking-tight">Drill</span>
            <span className="text-[11px] text-zinc-500">確率・数列・指数対数</span>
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

      <main className="mx-auto max-w-3xl px-4 py-6">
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
                if (currentTagId) void generateForTag(currentTagId);
              }}
              className="mt-4 rounded-lg border border-zinc-700/60 bg-[#12141f] px-4 py-2 text-sm text-zinc-100 hover:border-cyan-400/40"
            >
              再試行
            </button>
          </div>
        ) : null}

        {!loading && !error && problem && tag ? (
          <article className="rounded-2xl border border-zinc-800/80 bg-[#0b0d14] p-5">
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
                {problem.format === 'choice' ? (
                  <div className="grid gap-2">
                    {(problem.choices ?? []).map((choice) => {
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
                ) : (
                  <div>
                    <input
                      type="text"
                      value={inputValue}
                      onChange={(event) => setInputValue(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault();
                          handleSubmit();
                        }
                      }}
                      className="w-full rounded-lg border border-zinc-700/60 bg-[#12141f] px-3 py-2 text-sm text-zinc-100 focus:border-cyan-400/50 focus:outline-none"
                      placeholder="解答を入力"
                    />
                    {inputValue.trim() ? (
                      <p className="mt-2 text-xs text-zinc-500">
                        <KaTeXText text={inputValue} />
                      </p>
                    ) : null}
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleSubmit}
                  disabled={!canSubmit}
                  className="mt-4 w-full rounded-lg bg-cyan-400 px-4 py-2.5 text-sm font-semibold text-slate-950 disabled:opacity-40"
                >
                  解答する
                </button>
              </div>
            ) : (
              <div className="mt-5 space-y-4">
                <p className={`text-sm font-semibold ${isCorrect ? 'text-emerald-300' : 'text-rose-300'}`}>
                  {isCorrect ? '正解' : '不正解'}
                </p>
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
                  <p className="text-sm text-zinc-300">
                    <KaTeXText text={problem.explanation.keyFormula} />
                  </p>
                ) : null}

                <div>
                  <button
                    type="button"
                    onClick={() => setChatOpen((open) => !open)}
                    className="text-xs text-zinc-400 underline-offset-2 hover:text-zinc-200 hover:underline"
                  >
                    この問題を質問する
                  </button>
                  {chatOpen ? (
                    <div className="mt-2">
                      <DrillMiniChat
                        tagId={tag.id}
                        questionText={problem.questionText}
                        userAnswer={submittedAnswer}
                        correctAnswer={stringifyCorrectAnswer(problem.correctAnswer)}
                        stepByStep={problem.explanation.stepByStep}
                        userEmail={userEmail}
                      />
                    </div>
                  ) : null}
                </div>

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
        ) : null}
      </main>
    </div>
  );
}