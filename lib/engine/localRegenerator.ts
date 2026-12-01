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
import { cleanGeneratedProblem, cleanLatexFormula, stripStepNumber } from '@/lib/utils/mathFormatter';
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

type TemplateVars = Record<string, number | string>;

/**
 * 置換に使える値だけを取り出す。
 * `{ min, max, step }` のようなオブジェクト・配列・関数・NaN は捨てる（`[object Object]` の防止）。
 * 真偽値は文字列化、有限な数値と文字列はそのまま通す。
 */
function pickPrimitiveVars(source: unknown): TemplateVars {
  const picked: TemplateVars = {};
  if (!source || typeof source !== 'object' || Array.isArray(source)) return picked;
  for (const [key, value] of Object.entries(source as Record<string, unknown>)) {
    if (typeof value === 'number') {
      if (Number.isFinite(value)) picked[key] = value;
    } else if (typeof value === 'string') {
      picked[key] = value;
    } else if (typeof value === 'boolean') {
      picked[key] = String(value);
    }
  }
  return picked;
}

/**
 * LLM が calcLogicJS で作り忘れがちな a,b 由来の派生変数（和・積・差）を補う。
 * 例: テンプレート `x^2 + {{sum}}x + {{prod}}` が参照しているのに vars に無いとき、
 * `a + b` / `a * b` から計算する。`{{a}}{{b}}` のような連結（"2" と "2" → "22"）を避けるための保険。
 */
function withAutoDerivedVars(template: string, vars: TemplateVars): TemplateVars {
  const a = vars.a;
  const b = vars.b;
  if (typeof a !== 'number' || typeof b !== 'number') return vars;
  const derived: TemplateVars = { ...vars };
  const referenced = (key: string) => new RegExp(`\\{\\{?\\s*${key}\\s*\\}\\}?`).test(template);
  if (!('sum' in derived) && referenced('sum')) derived.sum = a + b;
  if (!('prod' in derived) && referenced('prod')) derived.prod = a * b;
  if (!('diff' in derived) && referenced('diff')) derived.diff = a - b;
  return derived;
}

/** 文字列配列へ正規化する。オブジェクトが混入しても `[object Object]` にはせず text/label/value を拾う */
function toTextList(source: unknown): string[] | undefined {
  if (!Array.isArray(source)) return undefined;
  const list: string[] = [];
  for (const item of source) {
    if (typeof item === 'string') list.push(item);
    else if (typeof item === 'number' && Number.isFinite(item)) list.push(String(item));
    else if (item && typeof item === 'object') {
      const record = item as Record<string, unknown>;
      const text = [record.text, record.label, record.value, record.content].find(
        (candidate): candidate is string | number =>
          typeof candidate === 'string' || typeof candidate === 'number'
      );
      if (text !== undefined) list.push(String(text));
    }
  }
  return list;
}

function stringifyVar(value: number | string): string {
  return typeof value === 'number' ? String(Math.round(value * 1e9) / 1e9) : value;
}

/**
 * `{{key}}` と `{key}` の両方のプレースホルダーを`vars`の純粋な数値・文字列で置換する。
 * - `{{key}}` を先に処理するので `{{a}}` の内側だけが `{a}` として二重に置換されることはない。
 * - `{key}` は vars に存在するキーのみ置換する。`^{2}` `_{14}` のような LaTeX の波括弧、
 *   および `x^{n}` `_{k}` のように `^` `_` の直後にある `{n}` はそのまま残す。
 */
function fillTemplate(
  template: string,
  vars: TemplateVars,
  options: { allowSingleBrace?: boolean } = { allowSingleBrace: true }
): string {
  const doubleFilled = template.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, key: string) =>
    Object.prototype.hasOwnProperty.call(vars, key) ? stringifyVar(vars[key]) : match
  );
  if (!options.allowSingleBrace) return doubleFilled;
  return doubleFilled.replace(
    /(?<![\^_\w\\{])\{\s*(\w+)\s*\}(?!\})/g,
    (match, key: string) =>
      Object.prototype.hasOwnProperty.call(vars, key) ? stringifyVar(vars[key]) : match
  );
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

  // 乱数で引いた値を土台に、calcLogicJS が返した派生変数（sum, prod など）で上書きする。
  // `{ min, max, step }` のようなオブジェクトは取り除き、純粋な数値・文字列だけを置換に使う。
  const filledVars = withAutoDerivedVars(templateConfig.templateText, {
    ...rawVars,
    ...pickPrimitiveVars(result.vars),
  });
  const questionText = cleanLatexFormula(fillTemplate(templateConfig.templateText, filledVars));
  const visualVars = filledVars;
  const visual =
    problem.subject === 'physics'
      ? attachPhysicsVisual(problem, visualVars)
      : problem.subject === 'chemistry'
        ? attachChemistryVisual(problem, visualVars)
        : (() => {
            const geometry = attachGeometryVisual(problem, visualVars);
            return geometry.visualType === 'geometry_svg'
              ? geometry
              : attachMathGraphVisual(problem, visualVars);
          })();

  const radicalPair = isSymmetricRadicalQuestion(questionText) ? parseRadicalPair(questionText) : null;
  const fromQuestion = radicalPair ? computeSymmetricRadicalAnswer(radicalPair.a, radicalPair.b) : null;
  const fromVars =
    !fromQuestion &&
    isSymmetricRadicalQuestion(questionText) &&
    typeof filledVars.a === 'number' &&
    typeof filledVars.b === 'number'
      ? computeSymmetricRadicalAnswer(Number(filledVars.a), Number(filledVars.b))
      : null;

  const syncedAnswer = fromQuestion ?? fromVars;
  const correctAnswer: string | number = syncedAnswer
    ? syncedAnswer
    : hasUsableCorrectAnswer(result.correctAnswer)
      ? typeof result.correctAnswer === 'string'
        ? cleanLatexFormula(result.correctAnswer).trim()
        : result.correctAnswer
      : '';

  // 選択肢・解説は `{{key}}` のみ置換する（LaTeX の `\frac{a}{b}` 等を壊さないため）。
  const fillSecondary = (text: string) =>
    cleanLatexFormula(fillTemplate(text, filledVars, { allowSingleBrace: false }));

  return ensureProblemHasCorrectAnswer(
    cleanGeneratedProblem({
      ...problem,
      questionText,
      correctAnswer,
      choices: toTextList(result.choices ?? problem.choices)?.map(fillSecondary),
      explanation: {
        ...problem.explanation,
        stepByStep: (toTextList(result.explanationSteps) ?? problem.explanation.stepByStep).map(
          (step) => stripStepNumber(fillSecondary(step))
        ),
        keyFormula: fillSecondary(problem.explanation.keyFormula),
        commonMistakes: fillSecondary(problem.explanation.commonMistakes),
      },
      visualType: visual.visualType,
      visualConfig: visual.visualConfig,
    }),
    filledVars
  );
}
