// ==========================================
// Apex Suite: Math Lab - 全国統一 AI実践模試
// ==========================================
// 設定・共通テスト型への整形・正答率と到達評価。
// 本番の出題は `app/api/mock-exam` が Gemini 直通で生成し、
// 本モジュールの `buildMockExamProblems` は通信エラー時の高校レベルフォールバック。

import type { GeneratedProblem, ProblemFormat } from '@/types/mathLab';
import { generateMockProblem } from '@/lib/mock/generateMockProblem';
import { checkProblemAnswer } from '@/lib/engine/answerChecker';
import { cleanGeneratedProblem, cleanLatexFormula } from '@/lib/utils/mathFormatter';
import { isLowQualityDummyQuestion } from '@/lib/llm/examPrompts';

export type MockExamDifficultyPreset = 1 | 2 | 3 | 4 | 5;
export type MockExamStyle = 'common_test' | 'descriptive' | 'mixed';

export const MOCK_EXAM_STORAGE_KEY = 'math-lab.mock-exam.config';

/** ★帯ごとの1問あたり適正時間（分） */
export const MINUTES_PER_QUESTION: Record<MockExamDifficultyPreset, number> = {
  1: 2,
  2: 3,
  3: 5,
  4: 8,
  5: 12,
};

export function recommendedExamMinutes(
  difficulty: MockExamDifficultyPreset,
  questionCount: number
): number {
  const per = MINUTES_PER_QUESTION[difficulty] ?? MINUTES_PER_QUESTION[2];
  const count = Math.min(12, Math.max(1, Math.round(questionCount) || 1));
  return per * count;
}

export const MOCK_EXAM_DEFAULTS = {
  difficulty: 2 as MockExamDifficultyPreset,
  minutes: recommendedExamMinutes(2, 5),
  questionCount: 5,
  style: 'common_test' as MockExamStyle,
};

export interface MockExamConfig {
  unitIds: string[];
  difficulty: MockExamDifficultyPreset;
  minutes: number;
  questionCount: number;
  style: MockExamStyle;
  /** 単元総復習など、特定パターンを均等に出題するとき */
  patternIds?: string[];
}

export interface MockExamQuestionResult {
  index: number;
  problem: GeneratedProblem;
  userAnswer: string;
  isCorrect: boolean;
}

export type MockExamAttainment = 'S' | 'A' | 'B' | 'C';

export interface MockExamReport {
  accuracyPercent: number;
  attainment: MockExamAttainment;
  attainmentLabel: string;
  difficulty: MockExamDifficultyPreset;
  correctCount: number;
  totalCount: number;
  elapsedSeconds: number;
  timeLimitSeconds: number;
  questions: MockExamQuestionResult[];
  weakPatterns: Array<{ title: string; unit: string; advice: string }>;
}

export function difficultyPresetToNumber(preset: MockExamDifficultyPreset): number {
  return preset;
}

function parseMockExamDifficulty(raw: unknown): MockExamDifficultyPreset {
  if (raw === 1 || raw === 2 || raw === 3 || raw === 4 || raw === 5) return raw;
  if (raw === 'basic') return 1;
  if (raw === 'standard') return 2;
  if (raw === 'advanced') return 3;
  if (raw === 'hard') return 5;
  const parsed = Number(raw);
  if (parsed === 1 || parsed === 2 || parsed === 3 || parsed === 4 || parsed === 5) return parsed;
  return MOCK_EXAM_DEFAULTS.difficulty;
}

export function parseMockExamConfigFromUnknown(raw: unknown): MockExamConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  const parsed = raw as MockExamConfig & { difficulty?: unknown };
  if (!Array.isArray(parsed.unitIds) || parsed.unitIds.length === 0) return null;
  const unitIds = parsed.unitIds.filter((id): id is string => typeof id === 'string' && id.length > 0);
  if (unitIds.length === 0) return null;
  const questionCountRaw = Number(parsed.questionCount);
  const minutesRaw = Number(parsed.minutes);
  const style =
    parsed.style === 'common_test' || parsed.style === 'descriptive' || parsed.style === 'mixed'
      ? parsed.style
      : MOCK_EXAM_DEFAULTS.style;
  const patternIds = Array.isArray(parsed.patternIds)
    ? parsed.patternIds.filter((id): id is string => typeof id === 'string' && id.length > 0)
    : undefined;
  return {
    unitIds,
    difficulty: parseMockExamDifficulty(parsed.difficulty),
    minutes: Number.isFinite(minutesRaw) && minutesRaw > 0 ? Math.min(180, Math.round(minutesRaw)) : MOCK_EXAM_DEFAULTS.minutes,
    questionCount:
      Number.isFinite(questionCountRaw) && questionCountRaw > 0
        ? Math.min(12, Math.max(1, Math.round(questionCountRaw)))
        : MOCK_EXAM_DEFAULTS.questionCount,
    style,
    patternIds: patternIds && patternIds.length > 0 ? patternIds : undefined,
  };
}

export function saveMockExamConfig(config: MockExamConfig): void {
  if (typeof window === 'undefined') return;
  sessionStorage.setItem(MOCK_EXAM_STORAGE_KEY, JSON.stringify(config));
}

export function loadMockExamConfig(): MockExamConfig | null {
  if (typeof window === 'undefined') return null;
  const raw = sessionStorage.getItem(MOCK_EXAM_STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as MockExamConfig & { difficulty?: unknown };
    return parseMockExamConfigFromUnknown(parsed);
  } catch {
    return null;
  }
}

function shuffle<T>(items: T[], seed: string): T[] {
  const copy = [...items];
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  for (let i = copy.length - 1; i > 0; i -= 1) {
    hash = (hash * 1664525 + 1013904223) >>> 0;
    const j = hash % (i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function formatChoiceValue(value: string | number): string {
  if (typeof value === 'number') {
    const rounded = Math.round(value * 100) / 100;
    return cleanLatexFormula(String(Object.is(rounded, -0) ? 0 : rounded));
  }
  return cleanLatexFormula(value);
}

const DESCRIPTIVE_ASK = /述べよ|示せ|証明せよ|説明せよ|論じよ|答えよ/;

/** 記述・証明を、数値の当てずっぽう4択にしない */
function descriptiveChoiceProblem(problem: GeneratedProblem): GeneratedProblem {
  const text = problem.questionText;
  if (/対偶/.test(text)) {
    const proposition = text
      .replace(/次の命題の対偶を述べよ。?/g, '')
      .replace(/対偶を述べよ。?/g, '')
      .replace(/対偶を示せ。?/g, '')
      .trim();
    const stored = formatChoiceValue(problem.correctAnswer);
    const answer = stored === '偽' ? '偽' : '真';
    return cleanGeneratedProblem({
      ...problem,
      format: 'choice',
      questionText: `次の命題の対偶の真偽を判定せよ。\n\n${proposition || text}`,
      choices: ['真', '偽'],
      correctAnswer: answer,
    });
  }
  return cleanGeneratedProblem({
    ...problem,
    format: problem.format === 'choice' ? 'descriptive' : problem.format,
    choices: undefined,
  });
}

/** 共通テスト型: 正解を含む4択に整形する。記述・証明は数値4択にしない */
export function toCommonTestProblem(problem: GeneratedProblem): GeneratedProblem {
  if (DESCRIPTIVE_ASK.test(problem.questionText)) {
    return descriptiveChoiceProblem(problem);
  }
  const correct = formatChoiceValue(problem.correctAnswer);
  const numeric = typeof problem.correctAnswer === 'number' ? problem.correctAnswer : Number(correct);
  let options: string[];

  if (Number.isFinite(numeric)) {
    const deltas = [1, -1, 2, -2, 0.5, -0.5, numeric === 0 ? 3 : numeric];
    const unique = new Set<string>([correct]);
    for (const delta of deltas) {
      const candidate = formatChoiceValue(Math.round((numeric + delta) * 100) / 100);
      if (candidate !== correct) unique.add(candidate);
      if (unique.size >= 4) break;
    }
    let extra = numeric + 3;
    while (unique.size < 4) {
      unique.add(formatChoiceValue(Math.round(extra * 100) / 100));
      extra += 1;
    }
    options = [...unique].slice(0, 4);
  } else {
    const extras = problem.choices?.map((choice) => formatChoiceValue(choice)) ?? [
      `${correct} ではない`,
      '0',
      '存在しない',
    ];
    const unique = new Set<string>([correct, ...extras]);
    options = [...unique].slice(0, 4);
    while (options.length < 4) options.push(`選択肢${options.length + 1}`);
  }

  const shuffled = shuffle(options, problem.id);
  const stem = problem.questionText.includes('選べ')
    ? problem.questionText
    : `${problem.questionText}\n\n次の①〜④のうち、正しいものを1つ選べ。`;

  return cleanGeneratedProblem({
    ...problem,
    format: 'choice' as ProblemFormat,
    questionText: stem,
    choices: shuffled,
    correctAnswer: correct,
  });
}

export function applyMockExamStyle(
  problem: GeneratedProblem,
  config: MockExamConfig,
  index: number
): GeneratedProblem {
  if (config.style === 'common_test' || (config.style === 'mixed' && index % 2 === 0)) {
    return toCommonTestProblem(problem);
  }
  return problem;
}

export function buildMockExamProblems(config: MockExamConfig): GeneratedProblem[] {
  const difficulty = difficultyPresetToNumber(config.difficulty);
  const problems: GeneratedProblem[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < config.questionCount; i += 1) {
    const unitId = config.unitIds[i % config.unitIds.length];
    const patternId = config.patternIds?.[i % config.patternIds.length];
    let problem = cleanGeneratedProblem(
      generateMockProblem({
        unitId,
        patternId,
        difficulty,
        examQuality: true,
      })
    );
    if (seen.has(problem.questionText) || isLowQualityDummyQuestion(problem.questionText, difficulty)) {
      problem = cleanGeneratedProblem(
        generateMockProblem({ unitId, difficulty, examQuality: true })
      );
    }
    seen.add(problem.questionText);
    problem = applyMockExamStyle(problem, config, i);

    problems.push({
      ...problem,
      id: `mock-exam-${i}-${problem.id}`,
    });
  }

  return problems;
}

function attainmentFromRate(rate: number, difficulty: MockExamDifficultyPreset): {
  attainment: MockExamAttainment;
  attainmentLabel: string;
} {
  const band = `★${difficulty}帯`;
  if (rate >= 0.9) return { attainment: 'S', attainmentLabel: `${band}に対する評価: S` };
  if (rate >= 0.7) return { attainment: 'A', attainmentLabel: `${band}に対する評価: A` };
  if (rate >= 0.5) return { attainment: 'B', attainmentLabel: `${band}に対する評価: B` };
  return { attainment: 'C', attainmentLabel: `${band}に対する評価: C` };
}

export function buildMockExamReport(params: {
  problems: GeneratedProblem[];
  answers: string[];
  elapsedSeconds: number;
  timeLimitSeconds: number;
  difficulty: MockExamDifficultyPreset;
}): MockExamReport {
  const questions: MockExamQuestionResult[] = params.problems.map((problem, index) => {
    const userAnswer = params.answers[index] ?? '';
    return {
      index,
      problem,
      userAnswer,
      isCorrect: userAnswer.length > 0 && checkProblemAnswer(userAnswer, problem),
    };
  });

  const correctCount = questions.filter((item) => item.isCorrect).length;
  const totalCount = questions.length || 1;
  const rate = correctCount / totalCount;
  const accuracyPercent = Math.round(rate * 100);
  const { attainment, attainmentLabel } = attainmentFromRate(rate, params.difficulty);

  const weakPatterns = questions
    .filter((item) => !item.isCorrect)
    .map((item) => ({
      title: item.problem.title,
      unit: item.problem.unit,
      advice:
        item.problem.explanation.commonMistakes ||
        item.problem.explanation.keyFormula ||
        '定義・公式の適用条件をもう一度確認しよう。',
    }));

  return {
    accuracyPercent,
    attainment,
    attainmentLabel,
    difficulty: params.difficulty,
    correctCount,
    totalCount: questions.length,
    elapsedSeconds: params.elapsedSeconds,
    timeLimitSeconds: params.timeLimitSeconds,
    questions,
    weakPatterns,
  };
}

export function formatExamClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const minutes = String(Math.floor(safe / 60)).padStart(2, '0');
  const seconds = String(safe % 60).padStart(2, '0');
  return `${minutes}:${seconds}`;
}
