// ==========================================
// Apex Suite: Math Lab - Local Regeneration Engine
// ==========================================
// 「数字を変えて再生成（APIコスト0）」を実現する、100%クライアントサイドで
// 動作する再計算エンジン。`templateConfig` に保存されたテンプレートと計算ロジックを
// 使い、新しい乱数の組み合わせで問題を再生成する。

import type { GeneratedProblem } from '@/types/mathLab';
import { attachMathGraphVisual } from '@/lib/engine/mathGraphVisual';
import { attachGeometryVisual } from '@/lib/engine/geometryVisual';
import { attachChemistryVisual, attachPhysicsVisual } from '@/lib/engine/scienceVisual';
import { cleanGeneratedProblem, cleanLatexFormula } from '@/lib/utils/mathFormatter';
import { ensureProblemHasCorrectAnswer, hasUsableCorrectAnswer, computeSymmetricRadicalAnswer, parseRadicalPair, isSymmetricRadicalQuestion } from '@/lib/engine/correctAnswer';

/** [min, max]をstep刻みで取り得る値からランダムに1つ選ぶ */
function randomInRange(min: number, max: number, step: number): number {
  const effectiveStep = step > 0 ? step : 1;
  const stepCount = Math.floor((max - min) / effectiveStep);
  const chosenStep = Math.floor(Math.random() * (stepCount + 1));
  const value = min + chosenStep * effectiveStep;
  // 浮動小数点誤差対策
  return Math.round(value * 1000) / 1000;
}

interface CalcLogicResult {
  vars: Record<string, number | string>;
  correctAnswer: string | number;
  choices?: string[];
  explanationSteps?: string[];
}

/**
 * `calcLogicJS` 文字列（関数本体）を評価し、生成された変数から
 * 計算結果（正解・派生変数・任意で選択肢・解説ステップ）を得る。
 * このプロジェクト内で管理するテンプレートのみを評価するため、
 * 外部入力を評価することはない。
 */
function evaluateCalcLogic(
  calcLogicJS: string,
  vars: Record<string, number>
): CalcLogicResult {
  const fn = new Function('vars', calcLogicJS) as (
    vars: Record<string, number>
  ) => CalcLogicResult;
  return fn(vars);
}

/** `{{key}}` 形式のプレースホルダーを`vars`の値で置換する */
function fillTemplate(template: string, vars: Record<string, number | string>): string {
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, key: string) => {
    return key in vars ? String(vars[key]) : match;
  });
}

export interface InstantRegenerationResult {
  problem: GeneratedProblem;
  /** 問題文の数値が実際に入れ替わったか。テンプレートを持たない問題や変数範囲が1点のみの問題は false */
  changed: boolean;
}

/**
 * 「数値を変えて再挑戦」用の同期実行ラッパー。
 * 乱数が前回と同じ組になった場合は、数回だけ引き直して必ず見た目が変わるようにする。
 * すべてブラウザ内で完結し、ネットワーク通信・await・ローディング状態は一切持たない。
 */
export function regenerateProblemInstantly(
  problem: GeneratedProblem,
  maxAttempts = 8
): InstantRegenerationResult {
  if (!problem.templateConfig) {
    return { problem: regenerateProblemLocally(problem), changed: false };
  }

  let latest = regenerateProblemLocally(problem);
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    if (latest.questionText !== problem.questionText) {
      return { problem: latest, changed: true };
    }
    latest = regenerateProblemLocally(problem);
  }
  return { problem: latest, changed: latest.questionText !== problem.questionText };
}

/**
 * `templateConfig` を持つ問題を、新しいランダム値で再生成する。
 * APIコストは一切発生しない（ローカル計算のみ）。
 */
export function regenerateProblemLocally(problem: GeneratedProblem): GeneratedProblem {
  const templateConfig = problem.templateConfig;
  if (!templateConfig) {
    return ensureProblemHasCorrectAnswer(problem);
  }

  const rawVars: Record<string, number> = {};
  for (const [key, range] of Object.entries(templateConfig.variables)) {
    rawVars[key] = randomInRange(range.min, range.max, range.step);
  }

  let result: CalcLogicResult;
  try {
    result = evaluateCalcLogic(templateConfig.calcLogicJS, rawVars);
  } catch (error) {
    console.error('[localRegenerator] calcLogicJS の評価に失敗しました', error);
    return ensureProblemHasCorrectAnswer(problem);
  }

  const questionText = cleanLatexFormula(fillTemplate(templateConfig.templateText, result.vars));
  const visual =
    problem.subject === 'physics'
      ? attachPhysicsVisual(problem, result.vars)
      : problem.subject === 'chemistry'
        ? attachChemistryVisual(problem, result.vars)
        : (() => {
            const geometry = attachGeometryVisual(problem, result.vars);
            return geometry.visualType === 'geometry_svg'
              ? geometry
              : attachMathGraphVisual(problem, result.vars);
          })();

  const radicalPair = isSymmetricRadicalQuestion(questionText) ? parseRadicalPair(questionText) : null;
  const fromQuestion = radicalPair ? computeSymmetricRadicalAnswer(radicalPair.a, radicalPair.b) : null;
  const fromVars =
    !fromQuestion &&
    isSymmetricRadicalQuestion(questionText) &&
    typeof result.vars.a === 'number' &&
    typeof result.vars.b === 'number'
      ? computeSymmetricRadicalAnswer(Number(result.vars.a), Number(result.vars.b))
      : null;

  const syncedAnswer = fromQuestion ?? fromVars;
  const correctAnswer: string | number = syncedAnswer
    ? syncedAnswer
    : hasUsableCorrectAnswer(result.correctAnswer)
      ? typeof result.correctAnswer === 'string'
        ? cleanLatexFormula(result.correctAnswer).trim()
        : result.correctAnswer
      : '';

  return ensureProblemHasCorrectAnswer(
    cleanGeneratedProblem({
      ...problem,
      questionText,
      correctAnswer,
      choices: (result.choices ?? problem.choices)?.map((choice) => cleanLatexFormula(choice)),
      explanation: {
        ...problem.explanation,
        stepByStep: (result.explanationSteps ?? problem.explanation.stepByStep).map((step) =>
          cleanLatexFormula(step)
        ),
        keyFormula: cleanLatexFormula(problem.explanation.keyFormula),
        commonMistakes: cleanLatexFormula(problem.explanation.commonMistakes),
      },
      visualType: visual.visualType,
      visualConfig: visual.visualConfig,
    }),
    result.vars
  );
}
