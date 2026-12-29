// ==========================================
// Apex Suite: Math Lab - /drill 決定論ソルバー共通エンジン
// ==========================================
// 有理数・階乗・組合せは BigInt で厳密計算し、浮動小数点誤差を入れない。
// 既存 GeneratedProblem / drillConfig / LaTeXKeypad 入力形式に合わせる。
// tsconfig.target が ES2017 のため、BigInt リテラルではなく BigInt() を使う。

import { getDrillTagById, type DrillTag } from '@/lib/drill/drillConfig';
import type { GeneratedProblem } from '@/types/mathLab';

const BI0 = BigInt(0);
const BI1 = BigInt(1);
const BI2 = BigInt(2);
const BI_NEG1 = BigInt(-1);

// ------------------------------------------
// 型
// ------------------------------------------

/** 既約分数。常に d > 0 かつ gcd(|n|, d) = 1 */
export type Frac = { n: bigint; d: bigint };

export type DrillSolverFormat = 'input' | 'choice';

/** GeneratedProblem に完全適合し、/drill 制約を満たす問題 */
export type DrillSolverProblem = GeneratedProblem & {
  visualType: 'none';
  format: DrillSolverFormat;
};

/** タグ ID から 1 問を組み立てる決定論ソルバー */
export type DrillSolverProblemFn = (tagId: string) => DrillSolverProblem;

export type DrillProblemDraft = {
  tagId: string;
  id?: string;
  title?: string;
  difficulty?: number;
  format: DrillSolverFormat;
  questionText: string;
  correctAnswer: string | number;
  choices?: string[];
  unitSymbol?: string;
  templateConfig?: GeneratedProblem['templateConfig'];
  hints: [string, string, string];
  explanation: GeneratedProblem['explanation'];
};

export type ShuffleFn = <T>(arr: readonly T[]) => T[];

// ------------------------------------------
// 内部ヘルパー
// ------------------------------------------

function toBigIntStrict(value: bigint | number, label: string): bigint {
  if (typeof value === 'bigint') return value;
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    throw new RangeError(`${label}: 整数のみ受け付けます`);
  }
  return BigInt(value);
}

function assertSafeInt(value: number, label: string): void {
  if (!Number.isInteger(value) || !Number.isSafeInteger(value)) {
    throw new RangeError(`${label}: 安全な整数である必要があります`);
  }
}

function coeffString(value: number | bigint): string {
  return typeof value === 'bigint' ? value.toString() : String(value);
}

function isZeroCoeff(value: number | bigint): boolean {
  return typeof value === 'bigint' ? value === BI0 : value === 0;
}

function isOneCoeff(value: number | bigint): boolean {
  return typeof value === 'bigint' ? value === BI1 : value === 1;
}

function isNegOneCoeff(value: number | bigint): boolean {
  return typeof value === 'bigint' ? value === BI_NEG1 : value === -1;
}

function isNegativeCoeff(value: number | bigint): boolean {
  return typeof value === 'bigint' ? value < BI0 : value < 0;
}

function absCoeffString(value: number | bigint): string {
  if (typeof value === 'bigint') return (value < BI0 ? -value : value).toString();
  return String(Math.abs(value));
}

// ------------------------------------------
// 1. 厳密整数・組合せ演算
// ------------------------------------------

export function absBig(x: bigint): bigint {
  return x < BI0 ? -x : x;
}

/** 常に正の値。gcd(0, 0) は 1 */
export function gcdBig(a: bigint, b: bigint): bigint {
  let x = absBig(a);
  let y = absBig(b);
  if (x === BI0 && y === BI0) return BI1;
  while (y !== BI0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x;
}

export function lcmBig(a: bigint, b: bigint): bigint {
  if (a === BI0 || b === BI0) return BI0;
  return absBig((a / gcdBig(a, b)) * b);
}

export function powBig(base: bigint, exp: number): bigint {
  assertSafeInt(exp, 'powBig.exp');
  if (exp < 0) {
    throw new RangeError('powBig: exp < 0 は受け付けません');
  }
  let result = BI1;
  let b = base;
  let e = exp;
  while (e > 0) {
    if (e & 1) result *= b;
    b *= b;
    e >>= 1;
  }
  return result;
}

export function factBig(n: number): bigint {
  assertSafeInt(n, 'factBig.n');
  if (n < 0) {
    throw new RangeError('factBig: n < 0 は受け付けません');
  }
  let result = BI1;
  for (let i = 2; i <= n; i += 1) {
    result *= BigInt(i);
  }
  return result;
}

/** 範囲外（負・ r > n など）は 0 */
export function permBig(n: number, r: number): bigint {
  if (!Number.isInteger(n) || !Number.isInteger(r)) return BI0;
  if (n < 0 || r < 0 || r > n) return BI0;
  let result = BI1;
  for (let i = 0; i < r; i += 1) {
    result *= BigInt(n - i);
  }
  return result;
}

/** 範囲外（負・ r > n など）は 0 */
export function combBig(n: number, r: number): bigint {
  if (!Number.isInteger(n) || !Number.isInteger(r)) return BI0;
  if (n < 0 || r < 0 || r > n) return BI0;
  const k = r > n - r ? n - r : r;
  let result = BI1;
  for (let i = 1; i <= k; i += 1) {
    result = (result * BigInt(n - k + i)) / BigInt(i);
  }
  return result;
}

/** 非負整数 n の床平方根 */
export function isqrtBig(n: bigint): bigint {
  if (n < BI0) {
    throw new RangeError('isqrtBig: n < 0 は受け付けません');
  }
  if (n < BI2) return n;
  let x0 = n;
  let x1 = (x0 + BI1) >> BI1;
  while (x1 < x0) {
    x0 = x1;
    x1 = (x0 + n / x0) >> BI1;
  }
  return x0;
}

/** 平方数ならその非負平方根、そうでなければ null */
export function perfectSquareRoot(n: bigint): bigint | null {
  if (n < BI0) return null;
  const root = isqrtBig(n);
  return root * root === n ? root : null;
}

// ------------------------------------------
// 2. 厳密有理数
// ------------------------------------------

export function frac(n: bigint | number, d: bigint | number = 1): Frac {
  let num = toBigIntStrict(n, 'frac.n');
  let den = toBigIntStrict(d, 'frac.d');
  if (den === BI0) {
    throw new RangeError('frac: 分母 0 は受け付けません');
  }
  if (den < BI0) {
    num = -num;
    den = -den;
  }
  const g = gcdBig(num, den);
  return { n: num / g, d: den / g };
}

export function fracAdd(a: Frac, b: Frac): Frac {
  return frac(a.n * b.d + b.n * a.d, a.d * b.d);
}

export function fracSub(a: Frac, b: Frac): Frac {
  return frac(a.n * b.d - b.n * a.d, a.d * b.d);
}

export function fracMul(a: Frac, b: Frac): Frac {
  return frac(a.n * b.n, a.d * b.d);
}

export function fracDiv(a: Frac, b: Frac): Frac {
  if (b.n === BI0) {
    throw new RangeError('fracDiv: 0 では割れません');
  }
  return frac(a.n * b.d, a.d * b.n);
}

export function fracPow(a: Frac, exp: number): Frac {
  assertSafeInt(exp, 'fracPow.exp');
  if (exp === 0) return frac(1);
  if (exp < 0) {
    if (a.n === BI0) {
      throw new RangeError('fracPow: 0 の負べきは受け付けません');
    }
    return fracPow(frac(a.d, a.n), -exp);
  }
  return frac(powBig(a.n, exp), powBig(a.d, exp));
}

/** a < b なら負、等しければ 0、a > b なら正 */
export function fracCmp(a: Frac, b: Frac): number {
  const left = a.n * b.d;
  const right = b.n * a.d;
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

export function fracEq(a: Frac, b: Frac): boolean {
  return a.n === b.n && a.d === b.d;
}

export function isIntFrac(a: Frac): boolean {
  return a.d === BI1;
}

export function fracToLatex(a: Frac): string {
  if (a.d === BI1) return a.n.toString();
  const sign = a.n < BI0 ? '-' : '';
  const num = absBig(a.n).toString();
  return `${sign}\\frac{${num}}{${a.d.toString()}}`;
}

/** /drill の LaTeXKeypad・mathEvaluator と一致する入力文字列 */
export function fracToInputString(a: Frac): string {
  return fracToLatex(a);
}

// ------------------------------------------
// 3. 乱数・配列ユーティリティ
// ------------------------------------------

/** min 以上 max 以下の整数（両端含む） */
export function randInt(min: number, max: number): number {
  assertSafeInt(min, 'randInt.min');
  assertSafeInt(max, 'randInt.max');
  const lo = Math.min(min, max);
  const hi = Math.max(min, max);
  return lo + Math.floor(Math.random() * (hi - lo + 1));
}

export function pick<T>(arr: readonly T[]): T {
  if (arr.length === 0) {
    throw new RangeError('pick: 空配列からは選べません');
  }
  const index = Math.floor(Math.random() * arr.length);
  return arr[index] as T;
}

export function shuffle<T>(arr: readonly T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = copy[i] as T;
    copy[i] = copy[j] as T;
    copy[j] = tmp;
  }
  return copy;
}

// ------------------------------------------
// 4. LaTeX 整形ヘルパー
// ------------------------------------------

/**
 * 一次項を整形する。係数 0 は空文字。1 / -1 は 1 を省略。
 * 2 項目以降は + / - を付与する。
 */
export function fmtLinearTerm(
  coeff: number | bigint,
  variable: string,
  isFirst = true
): string {
  if (isZeroCoeff(coeff)) return '';
  const body = isOneCoeff(coeff) || isNegOneCoeff(coeff) ? variable : `${absCoeffString(coeff)}${variable}`;
  if (isNegativeCoeff(coeff)) return `-${body}`;
  return isFirst ? body : `+${body}`;
}

/** 定数項。0 は空文字。先行項があるときは + / - を付与する */
export function fmtConstTerm(value: number | bigint, hasPrev: boolean): string {
  if (isZeroCoeff(value)) return '';
  if (isNegativeCoeff(value)) return `-${absCoeffString(value)}`;
  const raw = coeffString(value);
  return hasPrev ? `+${raw}` : raw;
}

/** 負数を (-3) のように括弧で包む */
export function fmtSignedNum(value: number | bigint): string {
  if (isNegativeCoeff(value)) return `(${coeffString(value)})`;
  return coeffString(value);
}

/** 必ず波括弧付き下付き: `${base}_{${idx}}` */
export function sub(base: string, idx: number | string): string {
  return `${base}_{${idx}}`;
}

// ------------------------------------------
// 5. 4択重複なし生成
// ------------------------------------------

function normalizeChoiceText(value: string): string {
  return value.trim();
}

/**
 * 正解と重複しない誤答 3 つを選び、4 要素がすべて異なることを保証してシャッフルする。
 * 4 件未満しか作れない場合は例外。
 */
export function buildUniqueChoices(
  correct: string,
  distractors: string[],
  shuffleFn: ShuffleFn = shuffle
): { choices: string[]; correctAnswer: string } {
  const correctAnswer = normalizeChoiceText(correct);
  if (!correctAnswer) {
    throw new Error('buildUniqueChoices: 正解が空です');
  }

  const seen = new Set<string>([correctAnswer]);
  const uniqueDistractors: string[] = [];
  for (const raw of distractors) {
    const text = normalizeChoiceText(raw);
    if (!text || seen.has(text)) continue;
    seen.add(text);
    uniqueDistractors.push(text);
  }

  if (uniqueDistractors.length < 3) {
    throw new Error('buildUniqueChoices: 重複しない誤答が 3 件未満です');
  }

  const picked = shuffleFn(uniqueDistractors).slice(0, 3);
  const mixed = shuffleFn([correctAnswer, ...picked]);
  const unique = new Set(mixed);
  if (mixed.length !== 4 || unique.size !== 4 || !unique.has(correctAnswer)) {
    throw new Error('buildUniqueChoices: 4 択の一意性を保証できません');
  }

  return { choices: mixed, correctAnswer };
}

// ------------------------------------------
// 6. 問題組み立て・単純ガード
// ------------------------------------------

export function requireDrillTag(tagId: string): DrillTag {
  const tag = getDrillTagById(tagId);
  if (!tag) {
    throw new Error(`requireDrillTag: 未知の tagId です (${tagId})`);
  }
  return tag;
}

export function verifyFracBounds(f: Frac, min: Frac, max: Frac): void {
  if (fracCmp(min, max) > 0) {
    throw new Error('verifyFracBounds: min が max より大きいです');
  }
  if (fracCmp(f, min) < 0 || fracCmp(f, max) > 0) {
    throw new Error(
      `verifyFracBounds: ${fracToInputString(f)} が [${fracToInputString(min)}, ${fracToInputString(max)}] の範囲外です`
    );
  }
}

export function verifyIntBounds(value: number, min: number, max: number): void {
  assertSafeInt(value, 'verifyIntBounds.value');
  assertSafeInt(min, 'verifyIntBounds.min');
  assertSafeInt(max, 'verifyIntBounds.max');
  if (min > max) {
    throw new Error('verifyIntBounds: min が max より大きいです');
  }
  if (value < min || value > max) {
    throw new Error(`verifyIntBounds: ${value} が [${min}, ${max}] の範囲外です`);
  }
}

export function verifyNonZeroFrac(f: Frac): void {
  if (f.n === BI0) {
    throw new Error('verifyNonZeroFrac: 0 は受け付けません');
  }
}

function clampDifficulty(value: number | undefined): number {
  if (value === undefined) return 3;
  if (!Number.isFinite(value)) return 3;
  return Math.min(5, Math.max(1, Math.round(value)));
}

function assertChoiceIntegrity(correctAnswer: string | number, choices: string[] | undefined): string[] {
  if (!choices || choices.length !== 4) {
    throw new Error('assembleDrillProblem: choice 形式は選択肢 4 件が必要です');
  }
  const normalized = choices.map((choice) => choice.trim());
  if (normalized.some((choice) => !choice)) {
    throw new Error('assembleDrillProblem: 空の選択肢は受け付けません');
  }
  if (new Set(normalized).size !== 4) {
    throw new Error('assembleDrillProblem: 選択肢が重複しています');
  }
  const answerText = typeof correctAnswer === 'number' ? String(correctAnswer) : correctAnswer.trim();
  if (!normalized.includes(answerText)) {
    throw new Error('assembleDrillProblem: 正解が選択肢に含まれていません');
  }
  return normalized;
}

/** visualType: 'none' 固定、format は input | choice の GeneratedProblem を組み立てる */
export function assembleDrillProblem(draft: DrillProblemDraft): DrillSolverProblem {
  const tag = requireDrillTag(draft.tagId);
  const questionText = draft.questionText.trim();
  if (!questionText) {
    throw new Error('assembleDrillProblem: questionText が空です');
  }

  const format: DrillSolverFormat = draft.format === 'choice' ? 'choice' : 'input';
  let correctAnswer: string | number = draft.correctAnswer;
  if (typeof correctAnswer === 'string') {
    correctAnswer = correctAnswer.trim();
    if (!correctAnswer) {
      throw new Error('assembleDrillProblem: correctAnswer が空です');
    }
  } else if (typeof correctAnswer !== 'number' || !Number.isFinite(correctAnswer)) {
    throw new Error('assembleDrillProblem: correctAnswer が不正です');
  }

  const choices = format === 'choice' ? assertChoiceIntegrity(correctAnswer, draft.choices) : undefined;

  return {
    id: draft.id?.trim() || `drill-${tag.id}-${Date.now()}-${randInt(10000, 99999)}`,
    patternId: tag.id,
    subject: 'math',
    unit: tag.unitLabel,
    title: (draft.title ?? tag.label).trim() || tag.label,
    difficulty: clampDifficulty(draft.difficulty),
    format,
    questionText,
    visualType: 'none',
    visualConfig: { type: 'none', params: {} },
    correctAnswer,
    choices,
    unitSymbol: draft.unitSymbol,
    templateConfig: format === 'choice' ? undefined : draft.templateConfig,
    hints: draft.hints,
    explanation: draft.explanation,
  };
}
