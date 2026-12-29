// ==========================================
// Apex Suite: Math Lab - /drill 決定論ソルバー統合
// ==========================================
// 20タグすべてをローカルソルバーで生成し、返却前に厳密ガードする。

import { DRILL_TAGS } from '@/lib/drill/drillConfig';
import { EXPLOG_SOLVERS } from '@/lib/drill/solvers/explogSolvers';
import { PROBABILITY_SOLVERS } from '@/lib/drill/solvers/probabilitySolvers';
import { SEQUENCE_SOLVERS } from '@/lib/drill/solvers/sequenceSolvers';
import type { GeneratedProblem } from '@/types/mathLab';

type DrillSolverFn = () => GeneratedProblem;

export const ALL_DRILL_SOLVERS: Record<string, DrillSolverFn[]> = {
  ...PROBABILITY_SOLVERS,
  ...SEQUENCE_SOLVERS,
  ...EXPLOG_SOLVERS,
};

const FORBIDDEN_TOKENS = ['NaN', 'undefined', '[object Object]', '{{'] as const;
const EXCLUDE_RETRY_LIMIT = 12;
const STEP_NUMBER_PREFIX = /^\d+\.\s/;

export function assertAllDrillSolversRegistered(): void {
  for (const tag of DRILL_TAGS) {
    const solvers = ALL_DRILL_SOLVERS[tag.id];
    if (!Array.isArray(solvers) || solvers.length < 1) {
      throw new Error(`ALL_DRILL_SOLVERS に ${tag.id} が未登録です`);
    }
  }
}

assertAllDrillSolversRegistered();

function stringifyAnswer(value: string | number): string {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return '';
    return String(value);
  }
  return typeof value === 'string' ? value.trim() : '';
}

function containsForbiddenToken(value: string): boolean {
  return FORBIDDEN_TOKENS.some((token) => value.includes(token));
}

function pickSolver(solvers: DrillSolverFn[]): DrillSolverFn {
  const index = Math.floor(Math.random() * solvers.length);
  const solver = solvers[index];
  if (!solver) {
    throw new Error('ソルバー関数の選択に失敗しました');
  }
  return solver;
}

function normalizeGeneratedProblem(problem: GeneratedProblem): GeneratedProblem {
  return {
    ...problem,
    questionText: problem.questionText.trim(),
    correctAnswer: stringifyAnswer(problem.correctAnswer),
    visualType: 'none',
    visualConfig: { type: 'none', params: {} },
    templateConfig: undefined,
    choices: problem.choices?.map((choice) => choice.trim()),
  };
}

export function verifyGeneratedDrillProblem(problem: GeneratedProblem): void {
  const questionText = typeof problem.questionText === 'string' ? problem.questionText.trim() : '';
  const correctAnswer = stringifyAnswer(problem.correctAnswer);
  if (!questionText) {
    throw new Error('questionText が空です');
  }
  if (!correctAnswer) {
    throw new Error('correctAnswer が空です');
  }
  if (problem.visualType !== 'none') {
    throw new Error('visualType は none である必要があります');
  }

  const guardedTexts = [questionText, correctAnswer, ...problem.explanation.stepByStep];
  for (const text of guardedTexts) {
    if (containsForbiddenToken(text)) {
      throw new Error(`禁止トークンを含む出力です: ${text}`);
    }
  }

  if (!Array.isArray(problem.explanation.stepByStep) || problem.explanation.stepByStep.length < 1) {
    throw new Error('stepByStep が空です');
  }
  for (const step of problem.explanation.stepByStep) {
    if (typeof step !== 'string' || !step.trim()) {
      throw new Error('stepByStep に空の要素があります');
    }
    if (STEP_NUMBER_PREFIX.test(step.trim())) {
      throw new Error(`stepByStep の先頭に番号があります: ${step}`);
    }
  }

  if (problem.format === 'choice') {
    const choices = problem.choices ?? [];
    if (choices.length !== 4) {
      throw new Error('choice 形式は選択肢が4件必要です');
    }
    const unique = new Set(choices.map((choice) => choice.trim()));
    if (unique.size !== 4 || choices.some((choice) => !choice.trim())) {
      throw new Error('選択肢が重複しているか空です');
    }
    if (!choices.some((choice) => choice.trim() === correctAnswer)) {
      throw new Error('correctAnswer が choices に含まれていません');
    }
  }
}

function generateOnce(tagId: string): GeneratedProblem {
  const solvers = ALL_DRILL_SOLVERS[tagId];
  if (!solvers || solvers.length < 1) {
    throw new Error(`未登録の tagId です: ${tagId}`);
  }
  const raw = pickSolver(solvers)();
  const problem = normalizeGeneratedProblem(raw);
  verifyGeneratedDrillProblem(problem);
  return problem;
}

export function generateVerifiedDrillProblem(tagId: string, excludeQuestion?: string): GeneratedProblem {
  assertAllDrillSolversRegistered();
  if (!ALL_DRILL_SOLVERS[tagId] || ALL_DRILL_SOLVERS[tagId].length < 1) {
    throw new Error(`未登録の tagId です: ${tagId}`);
  }

  const exclude = excludeQuestion?.trim() ?? '';
  const attempts = exclude ? EXCLUDE_RETRY_LIMIT : 1;
  let fallback: GeneratedProblem | null = null;
  let lastError: unknown;

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const problem = generateOnce(tagId);
      fallback = problem;
      if (!exclude || problem.questionText !== exclude) {
        return problem;
      }
    } catch (error) {
      lastError = error;
    }
  }

  if (fallback) return fallback;
  throw lastError instanceof Error ? lastError : new Error('問題生成に失敗しました');
}
