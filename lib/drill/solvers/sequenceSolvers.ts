// ==========================================
// Apex Suite: Math Lab - /drill 数列7タグ決定論ソルバー
// ==========================================
// 一般項・和・漸化式は mathCore の BigInt / Frac だけで厳密計算する。
// tsconfig.target が ES2017 のため、BigInt リテラルではなく BigInt() を使う。

import type { GeneratedProblem } from '@/types/mathLab';
import {
  assembleDrillProblem,
  buildUniqueChoices,
  fmtConstTerm,
  fmtLinearTerm,
  frac,
  fracAdd,
  fracDiv,
  fracEq,
  fracMul,
  fracSub,
  fracToInputString,
  fracToLatex,
  isIntFrac,
  pick,
  powBig,
  randInt,
  sub,
  type Frac,
} from '@/lib/drill/solvers/mathCore';

const BI0 = BigInt(0);
const BI1 = BigInt(1);
const ZERO = frac(0);
const ONE = frac(1);

function assertTrue(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

function assertBigEq(actual: bigint, expected: bigint, message: string): void {
  if (actual !== expected) {
    throw new Error(`${message}: ${actual.toString()} !== ${expected.toString()}`);
  }
}

function assertFracEq(actual: Frac, expected: Frac, message: string): void {
  if (!fracEq(actual, expected)) {
    throw new Error(`${message}: ${fracToInputString(actual)} !== ${fracToInputString(expected)}`);
  }
}

function asInt(value: Frac, message: string): bigint {
  if (!isIntFrac(value)) throw new Error(`${message}: 整数ではありません (${fracToInputString(value)})`);
  return value.n;
}

function powInt(base: number, exp: number): bigint {
  return powBig(BigInt(base), exp);
}

function latexPow(base: string | number, exp: number | string): string {
  return `${base}^{${exp}}`;
}

function arithTerm(a1: number, d: number, n: number): number {
  return a1 + (n - 1) * d;
}

function arithSumLoop(a1: number, d: number, n: number): bigint {
  let sum = BI0;
  for (let i = 1; i <= n; i += 1) {
    sum += BigInt(arithTerm(a1, d, i));
  }
  return sum;
}

function arithSumFormula(a1: number, d: number, n: number): bigint {
  return asInt(frac(n * (2 * a1 + (n - 1) * d), 2), '等差数列の和');
}

function sigmaQuadraticFormula(n: number, p: number, q: number, r: number): bigint {
  const sumK2 = asInt(frac(n * (n + 1) * (2 * n + 1), 6), 'Σk^2');
  const sumK = asInt(frac(n * (n + 1), 2), 'Σk');
  return BigInt(p) * sumK2 + BigInt(q) * sumK + BigInt(r) * BigInt(n);
}

function sigmaQuadraticLoop(n: number, p: number, q: number, r: number): bigint {
  let sum = BI0;
  for (let k = 1; k <= n; k += 1) {
    sum += BigInt(p * k * k + q * k + r);
  }
  return sum;
}

function assembleInput(params: {
  tagId: string;
  title: string;
  difficulty: number;
  questionText: string;
  correctAnswer: string | number;
  hints: [string, string, string];
  stepByStep: string[];
  keyFormula: string;
  commonMistakes: string;
}): GeneratedProblem {
  return assembleDrillProblem({
    tagId: params.tagId,
    title: params.title,
    difficulty: params.difficulty,
    format: 'input',
    questionText: params.questionText,
    correctAnswer: params.correctAnswer,
    templateConfig: undefined,
    hints: params.hints,
    explanation: {
      stepByStep: params.stepByStep,
      keyFormula: params.keyFormula,
      commonMistakes: params.commonMistakes,
    },
  });
}

function assembleChoice(params: {
  tagId: string;
  title: string;
  difficulty: number;
  questionText: string;
  correct: string;
  distractors: string[];
  hints: [string, string, string];
  stepByStep: string[];
  keyFormula: string;
  commonMistakes: string;
}): GeneratedProblem {
  const built = buildUniqueChoices(params.correct, params.distractors);
  return assembleDrillProblem({
    tagId: params.tagId,
    title: params.title,
    difficulty: params.difficulty,
    format: 'choice',
    questionText: params.questionText,
    correctAnswer: built.correctAnswer,
    choices: built.choices,
    templateConfig: undefined,
    hints: params.hints,
    explanation: {
      stepByStep: params.stepByStep,
      keyFormula: params.keyFormula,
      commonMistakes: params.commonMistakes,
    },
  });
}

function generateUntil(build: () => GeneratedProblem, maxAttempts = 80): GeneratedProblem {
  let lastError: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      return build();
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('sequence solver: 生成に失敗しました');
}

function linearExpr(coeff: number, constant: number): string {
  const head = fmtLinearTerm(coeff, 'x', true);
  const tail = fmtConstTerm(constant, head.length > 0);
  const body = `${head}${tail}`;
  return body.length > 0 ? body : '0';
}

// ------------------------------------------
// 1. seq_ap_gp_cond
// ------------------------------------------

function solveApSumFromTwoTerms(): GeneratedProblem {
  return generateUntil(() => {
    const a1 = randInt(-10, 10);
    let d = randInt(-5, 6);
    if (d === 0) d = 1;
    const p = randInt(1, 8);
    const q = randInt(p + 1, 12);
    const n = randInt(Math.max(8, q), 20);
    const ap = arithTerm(a1, d, p);
    const aq = arithTerm(a1, d, q);
    const recoveredD = frac(aq - ap, q - p);
    assertTrue(isIntFrac(recoveredD) && recoveredD.n === BigInt(d), '公差の復元に失敗しました');
    const recoveredA1 = ap - (p - 1) * d;
    assertTrue(recoveredA1 === a1, '初項の復元に失敗しました');
    const formula = arithSumFormula(a1, d, n);
    const loop = arithSumLoop(a1, d, n);
    assertBigEq(formula, loop, '等差数列の公式和とループ和');

    return assembleInput({
      tagId: 'seq_ap_gp_cond',
      title: '等差数列の和',
      difficulty: 3,
      questionText: `等差数列 $\\{${sub('a', 'n')}\\}$ において、$${sub('a', p)} = ${ap}$、$${sub('a', q)} = ${aq}$ です。初項から第 $${n}$ 項までの和 $${sub('S', n)}$ を求めなさい。`,
      correctAnswer: Number(formula),
      hints: [
        `$${sub('a', q)} - ${sub('a', p)} = (${q} - ${p}) d$ から公差を求めます。`,
        `初項は $${sub('a', p)} = ${sub('a', 1)} + (${p} - 1)d$ から求めます。`,
        `和の公式は $${sub('S', n)} = \\dfrac{n}{2}\\bigl(2${sub('a', 1)} + (n-1)d\\bigr)$ です。`,
      ],
      stepByStep: [
        `公差は $d = \\dfrac{${aq} - (${ap})}{${q} - ${p}} = ${d}$ です。`,
        `初項は $${sub('a', 1)} = ${ap} - (${p} - 1) \\cdot ${d} = ${a1}$ です。`,
        `公式より $${sub('S', n)} = \\dfrac{${n}}{2} \\bigl(2 \\cdot ${a1} + (${n} - 1) \\cdot ${d}\\bigr) = ${formula.toString()}$ です。`,
        `初項から第 $${n}$ 項までを順に足しても同じ値になります。`,
      ],
      keyFormula: `$${sub('S', 'n')} = \\dfrac{n}{2}\\bigl(2${sub('a', 1)} + (n-1)d\\bigr)$`,
      commonMistakes: `第 $${p}$ 項と第 $${q}$ 項の差を $d$ そのものとみなすと、項番号の差で割り忘れます。`,
    });
  });
}

function solveApGpThreeTerms(): GeneratedProblem {
  return generateUntil(() => {
    if (pick([true, false] as const)) {
      const x = randInt(2, 9);
      const t1 = randInt(3, 12);
      const d = randInt(1, 4);
      const t2 = t1 + d;
      const t3 = t2 + d;
      const p = t1 - x;
      const q = 2;
      const r = t2 - 2 * x;
      const s = 5;
      const t = t3 - 5 * x;
      const denom = 2 * q - 1 - s;
      const solved = (p + t - 2 * r) / denom;
      assertTrue(solved === x, '等差条件から x が一意に復元できません');
      assertTrue(2 * t2 === t1 + t3, '等差条件を満たしません');
      const askSum = pick([true, false] as const);
      const answer = askSum ? t1 + t2 + t3 : x;
      const askText = askSum ? `このときの3数の和` : `$x$ の値`;

      return assembleInput({
        tagId: 'seq_ap_gp_cond',
        title: '等差数列をなす条件',
        difficulty: 3,
        questionText: `3つの式 $${linearExpr(1, p)}$、$${linearExpr(q, r)}$、$${linearExpr(s, t)}$ がこの順で等差数列をなすとき、${askText}を求めなさい。`,
        correctAnswer: answer,
        hints: [
          `等差数列の条件は $2 \\times$ (中央) $=$ (両端の和) です。`,
          `方程式を立てて $x$ を求めます。`,
          askSum ? `求めた $x$ を3式に代入して和を計算します。` : `整理すると $x$ の1次方程式になります。`,
        ],
        stepByStep: [
          `等差数列の条件より $2(${linearExpr(q, r)}) = (${linearExpr(1, p)}) + (${linearExpr(s, t)})$ です。`,
          `これを整理すると $x = ${x}$ です。`,
          askSum
            ? `3数は $${t1},\\ ${t2},\\ ${t3}$ なので、和は $${answer}$ です。`
            : `したがって求める値は $x = ${x}$ です。`,
        ],
        keyFormula: `$2b = a + c$`,
        commonMistakes: `中央の項を2倍せずに両端の和と比べると、等差の条件を誤ります。`,
      });
    }

    const left = pick([2, 3, 4, 5, 6, 8] as const);
    const ratio = randInt(2, 4);
    const root = left * ratio;
    const right = root * ratio;
    assertTrue(root * root === left * right, '等比中項の条件を満たしません');

    return assembleInput({
      tagId: 'seq_ap_gp_cond',
      title: '等比数列をなす条件',
      difficulty: 3,
      questionText: `正の数 $${left}$、$x$、$${right}$ がこの順で等比数列をなすとき、$x$ の値を求めなさい。`,
      correctAnswer: root,
      hints: [
        `等比数列の条件は $x^{2} = ${left} \\times ${right}$ です。`,
        `$x > 0$ であることに注意します。`,
        `$${left} \\times ${right} = ${left * right}$ の正の平方根を求めます。`,
      ],
      stepByStep: [
        `等比数列の条件より $x^{2} = ${left} \\times ${right} = ${left * right}$ です。`,
        `$x > 0$ なので $x = ${root}$ です。`,
      ],
      keyFormula: `$b^{2} = ac$`,
      commonMistakes: `負の平方根まで含めると、正の数という条件に反します。`,
    });
  });
}

// ------------------------------------------
// 2. seq_sigma_sn
// ------------------------------------------

function solveSigmaQuadratic(): GeneratedProblem {
  const n = randInt(5, 12);
  const p = randInt(1, 3);
  const q = randInt(-4, 5);
  const r = randInt(-5, 5);
  const formula = sigmaQuadraticFormula(n, p, q, r);
  const loop = sigmaQuadraticLoop(n, p, q, r);
  assertBigEq(formula, loop, 'Σ公式とループ合計');

  const general = `${fmtLinearTerm(p, 'k^{2}', true)}${fmtLinearTerm(q, 'k', p === 0)}${fmtConstTerm(r, p !== 0 || q !== 0)}`;

  return assembleInput({
    tagId: 'seq_sigma_sn',
    title: '2次式の総和',
    difficulty: 3,
    questionText: `$\\displaystyle\\sum_{k=1}^{${n}} \\bigl(${general}\\bigr)$ の値を求めなさい。`,
    correctAnswer: Number(formula),
    hints: [
      `$\\sum k^{2} = \\dfrac{n(n+1)(2n+1)}{6}$、$\\sum k = \\dfrac{n(n+1)}{2}$ を使います。`,
      `定数項の和は $${r} \\times ${n}$ です。`,
      `$n = ${n}$ を代入します。`,
    ],
    stepByStep: [
      `$\\sum_{k=1}^{${n}} k^{2} = ${asInt(frac(n * (n + 1) * (2 * n + 1), 6), 'Σk2').toString()}$、$\\sum_{k=1}^{${n}} k = ${asInt(frac(n * (n + 1), 2), 'Σk').toString()}$ です。`,
      `したがって和は $${p} \\cdot ${asInt(frac(n * (n + 1) * (2 * n + 1), 6), 'Σk2').toString()} + (${q}) \\cdot ${asInt(frac(n * (n + 1), 2), 'Σk').toString()} + (${r}) \\cdot ${n} = ${formula.toString()}$ です。`,
      `$k = 1$ から $${n}$ まで直接足しても同じ値になります。`,
    ],
    keyFormula: `$\\sum_{k=1}^{n} k^{2} = \\dfrac{n(n+1)(2n+1)}{6},\\ \\sum_{k=1}^{n} k = \\dfrac{n(n+1)}{2}$`,
    commonMistakes: `定数 $r$ の和を $r$ のままにして、$n$ を掛け忘れる誤りがあります。`,
  });
}

function snValue(n: number, p: number, q: number, r: number): number {
  return p * n * n + q * n + r;
}

function solveSnAndAnTrap(): GeneratedProblem {
  const p = randInt(1, 3);
  const q = randInt(-3, 4);
  let r = randInt(-5, 5);
  if (r === 0) r = 2;
  const nMax = randInt(8, 12);
  const m = randInt(3, 8);
  const s1 = snValue(1, p, q, r);
  const am = snValue(m, p, q, r) - snValue(m - 1, p, q, r);
  const wrongA1 = 2 * p * 1 + (q - p);
  assertTrue(s1 !== wrongA1, 'n=1 の例外トラップが成立していません');
  const answer = s1 + am;

  let loopA1 = snValue(1, p, q, r);
  let loopAm = 0;
  for (let i = 2; i <= m; i += 1) {
    const ai = snValue(i, p, q, r) - snValue(i - 1, p, q, r);
    if (i === m) loopAm = ai;
  }
  assertTrue(loopA1 === s1 && loopAm === am, 'S_n からの復元が一致しません');

  const snPoly = `${fmtLinearTerm(p, 'n^{2}', true)}${fmtLinearTerm(q, 'n', p === 0)}${fmtConstTerm(r, true)}`;

  return assembleInput({
    tagId: 'seq_sigma_sn',
    title: '和から一般項を復元',
    difficulty: 4,
    questionText: `数列 $\\{${sub('a', 'n')}\\}$ の初項から第 $n$ 項までの和が $${sub('S', 'n')} = ${snPoly}$ です。$${sub('a', 1)} + ${sub('a', m)}$ の値を求めなさい。`,
    correctAnswer: answer,
    hints: [
      `初項は $${sub('a', 1)} = ${sub('S', 1)}$ です。$${sub('S', 'n')} - ${sub('S', 'n-1')}$ を $n = 1$ に使ってはいけません。`,
      `$n \\geqq 2$ では $${sub('a', 'n')} = ${sub('S', 'n')} - ${sub('S', 'n-1')}$ です。`,
      `$${sub('a', m)} = ${sub('S', m)} - ${sub('S', m - 1)}$ を計算します。`,
    ],
    stepByStep: [
      `$${sub('S', 1)} = ${p} + (${q}) + (${r}) = ${s1}$ なので、$${sub('a', 1)} = ${s1}$ です。`,
      `$n \\geqq 2$ のとき $${sub('a', 'n')} = ${sub('S', 'n')} - ${sub('S', 'n-1')} = ${2 * p}n + (${q - p})$ です。`,
      `$${sub('a', m)} = ${snValue(m, p, q, r)} - (${snValue(m - 1, p, q, r)}) = ${am}$ です。`,
      `したがって $${sub('a', 1)} + ${sub('a', m)} = ${s1} + (${am}) = ${answer}$ です。`,
    ],
    keyFormula: `$${sub('a', 1)} = ${sub('S', 1)},\\ ${sub('a', 'n')} = ${sub('S', 'n')} - ${sub('S', 'n-1')}\\ (n \\geqq 2)$`,
    commonMistakes: `$${sub('a', 'n')} = ${sub('S', 'n')} - ${sub('S', 'n-1')}$ を $n = 1$ にも適用すると、定数項 $r$ が落ちて初項を誤ります。`,
  });
}

// ------------------------------------------
// 3. seq_telescope_agp
// ------------------------------------------

function telescopeTerm(a: number, b: number, k: number): Frac {
  const left = a * k + b;
  const right = a * (k + 1) + b;
  return frac(1, left * right);
}

function solveTelescopePartialFractions(): GeneratedProblem {
  const a = pick([1, 2] as const);
  const b = pick([0, 1, 2] as const);
  const n = randInt(6, 15);
  let loop = ZERO;
  for (let k = 1; k <= n; k += 1) {
    loop = fracAdd(loop, telescopeTerm(a, b, k));
  }
  const first = a * 1 + b;
  const last = a * (n + 1) + b;
  const formula = fracMul(frac(1, a), fracSub(frac(1, first), frac(1, last)));
  assertFracEq(loop, formula, '部分分数の公式和とループ和');

  const denomLeft = b === 0 ? `${a === 1 ? 'k' : `${a}k`}` : `${a === 1 ? 'k' : `${a}k`}+${b}`;
  const denomRight =
    b === 0 ? `${a === 1 ? '(k+1)' : `${a}(k+1)`}` : `${a === 1 ? '(k+1)' : `${a}(k+1)`}+${b}`;

  return assembleInput({
    tagId: 'seq_telescope_agp',
    title: '部分分数分解による和',
    difficulty: 4,
    questionText: `$\\displaystyle\\sum_{k=1}^{${n}} \\dfrac{1}{(${denomLeft})(${denomRight})}$ の値を求めなさい。`,
    correctAnswer: fracToInputString(formula),
    hints: [
      `分母の差は $${a}$ なので、$\\dfrac{1}{${a}}\\left(\\dfrac{1}{${denomLeft}} - \\dfrac{1}{${denomRight}}\\right)$ に分解できます。`,
      `途中の項が打ち消し合う望遠鏡和になります。`,
      `残るのは最初と最後の項だけです。`,
    ],
    stepByStep: [
      `$\\dfrac{1}{(${denomLeft})(${denomRight})} = \\dfrac{1}{${a}}\\left(\\dfrac{1}{${first === a + b ? denomLeft : denomLeft}} - \\dfrac{1}{${denomRight}}\\right)$ です。`,
      `和をとると途中が消え、$\\dfrac{1}{${a}}\\left(\\dfrac{1}{${first}} - \\dfrac{1}{${last}}\\right) = ${fracToLatex(formula)}$ です。`,
      `各項を既約分数のまま足しても同じ値になります。`,
    ],
    keyFormula: `$\\sum_{k=1}^{n} \\dfrac{1}{(ak+b)(a(k+1)+b)} = \\dfrac{1}{a}\\left(\\dfrac{1}{a+b} - \\dfrac{1}{a(n+1)+b}\\right)$`,
    commonMistakes: `部分分数の係数 $\\dfrac{1}{a}$ を忘れると、和が $a$ 倍ずれます。`,
  });
}

function arithGeoLoop(n: number, r: number): bigint {
  let sum = BI0;
  for (let k = 1; k <= n; k += 1) {
    sum += BigInt(k) * powInt(r, k - 1);
  }
  return sum;
}

function arithGeoFormula(n: number, r: number): bigint {
  const rn = powInt(r, n);
  const rn1 = powInt(r, n + 1);
  const numer = BI1 - BigInt(n + 1) * rn + BigInt(n) * rn1;
  const denom = BigInt((1 - r) * (1 - r));
  assertTrue(numer % denom === BI0, 'S-rS の公式値が整数ではありません');
  return numer / denom;
}

function solveArithGeoSum(): GeneratedProblem {
  const r = pick([2, 3] as const);
  const n = randInt(4, 7);
  const formula = arithGeoFormula(n, r);
  const loop = arithGeoLoop(n, r);
  assertBigEq(formula, loop, 'S-rS 公式とループ和');

  return assembleInput({
    tagId: 'seq_telescope_agp',
    title: '等差×等比の和',
    difficulty: 4,
    questionText: `$\\displaystyle\\sum_{k=1}^{${n}} k \\cdot ${latexPow(r, 'k-1')}$ の値を求めなさい。`,
    correctAnswer: Number(formula),
    hints: [
      `$S = \\sum_{k=1}^{${n}} k \\cdot ${latexPow(r, 'k-1')}$ とおき、$S - ${r}S$ を計算します。`,
      `等比数列の和 $\\sum_{k=0}^{${n - 1}} ${latexPow(r, 'k')}$ が現れます。`,
      `最後に $${r} - 1 = ${r - 1}$ で割ります。`,
    ],
    stepByStep: [
      `$S = 1 + 2\\cdot${r} + 3\\cdot${latexPow(r, 2)} + \\cdots + ${n}\\cdot${latexPow(r, `${n}-1`)}$ とおきます。`,
      `$${r}S = ${r} + 2\\cdot${latexPow(r, 2)} + \\cdots + ${n}\\cdot${latexPow(r, n)}$ です。`,
      `$S - ${r}S = \\dfrac{1 - ${latexPow(r, n)}}{1 - ${r}} - ${n}\\cdot${latexPow(r, n)}$ より、$S = ${formula.toString()}$ です。`,
      `各項を直接足しても同じ値になります。`,
    ],
    keyFormula: `$\\sum_{k=1}^{n} k r^{k-1} = \\dfrac{1 - (n+1)r^{n} + n r^{n+1}}{(1-r)^{2}}$`,
    commonMistakes: `$S - rS$ の最後の項 $-n r^{n}$ を落とすと、和が大きくずれます。`,
  });
}

// ------------------------------------------
// 4. seq_group
// ------------------------------------------

function groupSizeK(k: number, oddMode: boolean): number {
  return oddMode ? 2 * k - 1 : k;
}

function termsBeforeGroup(g: number, oddMode: boolean): number {
  let count = 0;
  for (let k = 1; k < g; k += 1) count += groupSizeK(k, oddMode);
  return count;
}

function firstTermOfGroup(g: number, oddMode: boolean): number {
  return termsBeforeGroup(g, oddMode) + 1;
}

function lastTermOfGroup(g: number, oddMode: boolean): number {
  return termsBeforeGroup(g, oddMode) + groupSizeK(g, oddMode);
}

function sumOfGroup(g: number, oddMode: boolean): number {
  const first = firstTermOfGroup(g, oddMode);
  const last = lastTermOfGroup(g, oddMode);
  let sum = 0;
  for (let x = first; x <= last; x += 1) sum += x;
  return sum;
}

function locateInKGroups(m: number): { g: number; pos: number } {
  let g = 1;
  let start = 1;
  while (start + g - 1 < m) {
    start += g;
    g += 1;
  }
  return { g, pos: m - start + 1 };
}

function solveGroupFirstOrSum(): GeneratedProblem {
  const g = randInt(5, 12);
  const oddMode = pick([true, false] as const);
  const firstLoop = firstTermOfGroup(g, oddMode);
  const firstFormula = oddMode ? (g - 1) * (g - 1) + 1 : ((g - 1) * g) / 2 + 1;
  assertTrue(firstLoop === firstFormula, '群の先頭項が公式と一致しません');
  const askSum = pick([true, false] as const);
  const last = lastTermOfGroup(g, oddMode);
  const lastFormula = oddMode ? g * g : (g * (g + 1)) / 2;
  assertTrue(last === lastFormula, '群の末項が公式と一致しません');
  const sumLoop = sumOfGroup(g, oddMode);
  const size = groupSizeK(g, oddMode);
  const sumFormula = (size * (firstLoop + last)) / 2;
  assertTrue(sumLoop === sumFormula, '群の総和が公式と一致しません');
  const answer = askSum ? sumLoop : firstLoop;
  const grouping = oddMode ? `第 $k$ 群に $2k-1$ 個` : `第 $k$ 群に $k$ 個`;
  const ask = askSum ? `第 $${g}$ 群の総和` : `第 $${g}$ 群の最初の項`;

  return assembleInput({
    tagId: 'seq_group',
    title: '群数列の先頭項と総和',
    difficulty: 3,
    questionText: `自然数の列 $1,2,3,\\ldots$ を、${grouping}ずつ区切ります。${ask}を求めなさい。`,
    correctAnswer: answer,
    hints: [
      `第 $${g}$ 群の直前までに含まれる項数を求めます。`,
      oddMode
        ? `第 $1$ 群から第 $${g - 1}$ 群までの項数は $(${g}-1)^{2}$ です。`
        : `第 $1$ 群から第 $${g - 1}$ 群までの項数は $\\dfrac{${g - 1} \\cdot ${g}}{2}$ です。`,
      askSum ? `群の中は連続する自然数なので、等差数列の和で求めます。` : `先頭項は「直前までの項数 $+ 1$」です。`,
    ],
    stepByStep: [
      `第 $${g}$ 群の直前までの項数は $${firstLoop - 1}$ です。`,
      `したがって第 $${g}$ 群の最初の項は $${firstLoop}$、末項は $${last}$ です。`,
      askSum
        ? `第 $${g}$ 群は $${size}$ 項の等差数列なので、総和は $${sumLoop}$ です。`
        : `したがって求める最初の項は $${firstLoop}$ です。`,
    ],
    keyFormula: oddMode
      ? `$\\text{第}g\\text{群の先頭} = (g-1)^{2} + 1$`
      : `$\\text{第}g\\text{群の先頭} = \\dfrac{(g-1)g}{2} + 1$`,
    commonMistakes: `直前までの項数そのものを先頭項にすると、$1$ だけ小さくなります。`,
  });
}

function solveGroupLocateOrLast(): GeneratedProblem {
  return generateUntil(() => {
    if (pick([true, false] as const)) {
      const m = randInt(20, 120);
      const located = locateInKGroups(m);
      const triangular = (located.g * (located.g + 1)) / 2;
      const prev = ((located.g - 1) * located.g) / 2;
      assertTrue(prev < m && m <= triangular, '群の位置判定が公式と一致しません');
      assertTrue(located.pos === m - prev, '群内位置が一致しません');
      const correct = `第${located.g}群の${located.pos}番目`;
      const distractors = [
        `第${located.g}群の${located.pos + 1}番目`,
        `第${located.g + 1}群の${located.pos}番目`,
        `第${Math.max(1, located.g - 1)}群の${located.pos}番目`,
        `第${located.g}群の${Math.max(1, located.pos - 1)}番目`,
        `第${located.g + 1}群の1番目`,
      ];

      return assembleChoice({
        tagId: 'seq_group',
        title: '指定項の群と位置',
        difficulty: 3,
        questionText: `自然数の列 $1,2,3,\\ldots$ を、第 $k$ 群に $k$ 個ずつ区切ります。$${m}$ は第何群の何番目にあるか、正しいものを選びなさい。`,
        correct,
        distractors,
        hints: [
          `第 $g$ 群までの末項は $\\dfrac{g(g+1)}{2}$ です。`,
          `$\\dfrac{g(g+1)}{2} \\geqq ${m}$ となる最小の $g$ が群番号です。`,
          `群内の位置は $${m}$ から直前の群の末項を引いて求めます。`,
        ],
        stepByStep: [
          `第 $${located.g - 1}$ 群までの末項は $${prev}$、第 $${located.g}$ 群の末項は $${triangular}$ です。`,
          `$${prev} < ${m} \\leqq ${triangular}$ なので、$${m}$ は第 $${located.g}$ 群にあります。`,
          `群内の位置は $${m} - ${prev} = ${located.pos}$ 番目です。`,
        ],
        keyFormula: `$\\dfrac{(g-1)g}{2} < M \\leqq \\dfrac{g(g+1)}{2}$`,
        commonMistakes: `末項の不等式で等号を落とすと、ちょうど群の末項のときに群番号を1つ大きくします。`,
      });
    }

    const g = randInt(5, 12);
    const lastLoop = lastTermOfGroup(g, false);
    const lastFormula = (g * (g + 1)) / 2;
    assertTrue(lastLoop === lastFormula, '末項のループと公式が一致しません');

    return assembleInput({
      tagId: 'seq_group',
      title: '群の末項',
      difficulty: 3,
      questionText: `自然数の列 $1,2,3,\\ldots$ を、第 $k$ 群に $k$ 個ずつ区切ります。第 $${g}$ 群の末項を求めなさい。`,
      correctAnswer: lastLoop,
      hints: [
        `第 $1$ 群から第 $${g}$ 群までの項数の合計が末項です。`,
        `その合計は $\\dfrac{${g}(${g}+1)}{2}$ です。`,
        `ループで区切っても同じ末項になります。`,
      ],
      stepByStep: [
        `第 $${g}$ 群の末項は、初項 $1$ から数えて第 $\\dfrac{${g}(${g}+1)}{2}$ 項です。`,
        `したがって末項は $${lastLoop}$ です。`,
      ],
      keyFormula: `$\\text{第}g\\text{群の末項} = \\dfrac{g(g+1)}{2}$`,
      commonMistakes: `第 $g$ 群の項数 $g$ だけを答えると、末項ではなく群のサイズになります。`,
    });
  });
}

// ------------------------------------------
// 5. seq_rec_standard
// ------------------------------------------

function linearRecurrenceLoop(c: number, p: number, q: number, m: number): bigint {
  let a = BigInt(c);
  for (let n = 1; n < m; n += 1) {
    a = BigInt(p) * a + BigInt(q);
  }
  return a;
}

function linearRecurrenceFormula(c: number, p: number, alpha: number, m: number): bigint {
  return BigInt(alpha) + powInt(p, m - 1) * BigInt(c - alpha);
}

function solveCharacteristicRecurrence(): GeneratedProblem {
  return generateUntil(() => {
    const p = pick([2, 3, -2] as const);
    const alpha = randInt(-3, 5);
    const q = (1 - p) * alpha;
    let c = randInt(-4, 6);
    if (c === alpha) c = alpha + 1;
    const m = randInt(4, 7);
    const formula = linearRecurrenceFormula(c, p, alpha, m);
    const loop = linearRecurrenceLoop(c, p, q, m);
    assertBigEq(formula, loop, '特性方程式の一般項と漸化ループ');

    return assembleInput({
      tagId: 'seq_rec_standard',
      title: '特性方程式型の漸化式',
      difficulty: 4,
      questionText: `数列 $\\{${sub('a', 'n')}\\}$ が $${sub('a', 1)} = ${c}$、$${sub('a', 'n+1')} = ${p}${sub('a', 'n')} + (${q})$ を満たすとき、$${sub('a', m)}$ を求めなさい。`,
      correctAnswer: Number(formula),
      hints: [
        `特性方程式 $\\alpha = ${p}\\alpha + (${q})$ を解きます。`,
        `$${sub('a', 'n')} - \\alpha = ${p}^{n-1}(${sub('a', 1)} - \\alpha)$ です。`,
        `$n = ${m}$ を代入します。`,
      ],
      stepByStep: [
        `特性方程式より $\\alpha = ${alpha}$ です。`,
        `$${sub('a', 'n')} - (${alpha}) = ${latexPow(p, 'n-1')}\\bigl(${c} - (${alpha})\\bigr)$ です。`,
        `したがって $${sub('a', m)} = ${alpha} + ${latexPow(p, m - 1)} \\cdot (${c - alpha}) = ${formula.toString()}$ です。`,
        `漸化式を直接繰り返しても同じ値になります。`,
      ],
      keyFormula: `$${sub('a', 'n')} = \\alpha + p^{n-1}(${sub('a', 1)} - \\alpha)$`,
      commonMistakes: `指数を $n$ にしてしまうと、初項との対応が1つずれます。`,
    });
  });
}

function reciprocalLoop(c: number, k: number, m: number): Frac {
  let a = frac(c);
  for (let n = 1; n < m; n += 1) {
    a = fracDiv(a, fracAdd(fracMul(frac(k), a), ONE));
  }
  return a;
}

function solveReciprocalRecurrence(): GeneratedProblem {
  return generateUntil(() => {
    if (pick([true, false] as const)) {
      const c = randInt(1, 5);
      const k = randInt(1, 3);
      const m = randInt(4, 7);
      const formula = frac(c, 1 + (m - 1) * k * c);
      const loop = reciprocalLoop(c, k, m);
      assertFracEq(formula, loop, '逆数型の一般項と漸化ループ');

      return assembleInput({
        tagId: 'seq_rec_standard',
        title: '逆数型の漸化式',
        difficulty: 4,
        questionText: `数列 $\\{${sub('a', 'n')}\\}$ が $${sub('a', 1)} = ${c}$、$${sub('a', 'n+1')} = \\dfrac{${sub('a', 'n')}}{${k}${sub('a', 'n')} + 1}$ を満たすとき、$${sub('a', m)}$ を求めなさい。`,
        correctAnswer: fracToInputString(formula),
        hints: [
          `両辺の逆数をとると $\\dfrac{1}{${sub('a', 'n+1')}} = ${k} + \\dfrac{1}{${sub('a', 'n')}}$ です。`,
          `数列 $\\bigl\\{\\dfrac{1}{${sub('a', 'n')}}\\bigr\\}$ は公差 $${k}$ の等差数列です。`,
          `$n = ${m}$ を代入して逆数を戻します。`,
        ],
        stepByStep: [
          `逆数をとると $\\dfrac{1}{${sub('a', 'n+1')}} - \\dfrac{1}{${sub('a', 'n')}} = ${k}$ です。`,
          `よって $\\dfrac{1}{${sub('a', m)}} = \\dfrac{1}{${c}} + ${m - 1} \\cdot ${k} = ${fracToLatex(frac(1 + (m - 1) * k * c, c))}$ です。`,
          `したがって $${sub('a', m)} = ${fracToLatex(formula)}$ です。`,
          `漸化式を分数のまま繰り返しても同じ値になります。`,
        ],
        keyFormula: `$\\dfrac{1}{${sub('a', 'n')}} = \\dfrac{1}{${sub('a', 1)}} + (n-1)k$`,
        commonMistakes: `逆数を等差数列にしたあと、最後に逆数へ戻し忘れる誤りがあります。`,
      });
    }

    const p = pick([2, 3] as const);
    const r = randInt(1, 3);
    const c = randInt(1, 4);
    const m = randInt(4, 7);
    let loop = BigInt(c);
    for (let n = 1; n < m; n += 1) {
      loop = BigInt(p) * loop + BigInt(r) * powInt(p, n + 1);
    }
    const b1 = frac(c, p);
    const bm = fracAdd(b1, frac((m - 1) * r));
    const formula = asInt(fracMul(frac(powInt(p, m)), bm), '指数除算型');
    assertBigEq(formula, loop, 'p^{n+1} 除算型の一般項と漸化ループ');

    return assembleInput({
      tagId: 'seq_rec_standard',
      title: '指数で割る漸化式',
      difficulty: 4,
      questionText: `数列 $\\{${sub('a', 'n')}\\}$ が $${sub('a', 1)} = ${c}$、$${sub('a', 'n+1')} = ${p}${sub('a', 'n')} + ${r} \\cdot ${latexPow(p, 'n+1')}$ を満たすとき、$${sub('a', m)}$ を求めなさい。`,
      correctAnswer: Number(formula),
      hints: [
        `両辺を $${latexPow(p, 'n+1')}$ で割ります。`,
        `$b_n = \\dfrac{${sub('a', 'n')}}{${latexPow(p, 'n')}}$ とおくと、$b_{n+1} = b_n + ${r}$ です。`,
        `$${sub('a', m)} = ${latexPow(p, m)} b_{${m}}$ です。`,
      ],
      stepByStep: [
        `$b_n = \\dfrac{${sub('a', 'n')}}{${latexPow(p, 'n')}}$ とおくと、$b_{n+1} = b_n + ${r}$ です。`,
        `$b_1 = \\dfrac{${c}}{${p}}$ なので、$b_{${m}} = ${fracToLatex(bm)}$ です。`,
        `したがって $${sub('a', m)} = ${latexPow(p, m)} \\cdot ${fracToLatex(bm)} = ${formula.toString()}$ です。`,
        `漸化式を直接繰り返しても同じ値になります。`,
      ],
      keyFormula: `$\\dfrac{${sub('a', 'n+1')}}{p^{n+1}} = \\dfrac{${sub('a', 'n')}}{p^{n}} + r$`,
      commonMistakes: `割る指数を $n$ のままにすると、$b_n$ の漸化式が定数差になりません。`,
    });
  });
}

// ------------------------------------------
// 6. seq_rec_system
// ------------------------------------------

function threeTermLoop(a1: number, a2: number, r1: number, r2: number, m: number): bigint {
  if (m === 1) return BigInt(a1);
  let prev = BigInt(a1);
  let curr = BigInt(a2);
  for (let n = 2; n < m; n += 1) {
    const next = BigInt(r1 + r2) * curr - BigInt(r1 * r2) * prev;
    prev = curr;
    curr = next;
  }
  return curr;
}

function threeTermFormula(a1: number, a2: number, r1: number, r2: number, m: number): bigint {
  const A = frac(a2 - a1 * r2, r1 * (r1 - r2));
  const B = fracSub(frac(a1, r2), fracMul(A, frac(r1, r2)));
  const am = fracAdd(fracMul(A, frac(powInt(r1, m))), fracMul(B, frac(powInt(r2, m))));
  return asInt(am, '3項間漸化式の一般項');
}

function solveThreeTermRecurrence(): GeneratedProblem {
  return generateUntil(() => {
    const roots = [-2, -1, 2, 3] as const;
    const r1 = pick(roots);
    let r2 = pick(roots);
    if (r1 === r2) throw new Error('特性根が重なっています');
    const a1 = randInt(-3, 4);
    const a2 = randInt(-4, 5);
    const m = randInt(5, 7);
    const formula = threeTermFormula(a1, a2, r1, r2, m);
    const loop = threeTermLoop(a1, a2, r1, r2, m);
    assertBigEq(formula, loop, '3項間の一般項と直接ループ');
    const s = r1 + r2;
    const prod = r1 * r2;

    return assembleInput({
      tagId: 'seq_rec_system',
      title: '3項間漸化式',
      difficulty: 4,
      questionText: `数列 $\\{${sub('a', 'n')}\\}$ が $${sub('a', 1)} = ${a1}$、$${sub('a', 2)} = ${a2}$、$${sub('a', 'n+2')} - (${s})${sub('a', 'n+1')} + (${prod})${sub('a', 'n')} = 0$ を満たすとき、$${sub('a', m)}$ を求めなさい。`,
      correctAnswer: Number(formula),
      hints: [
        `特性方程式 $x^{2} - (${s})x + (${prod}) = 0$ の解は $${r1}$ と $${r2}$ です。`,
        `一般項は $${sub('a', 'n')} = A \\cdot ${r1}^{n} + B \\cdot ${r2}^{n}$ の形です。`,
        `$${sub('a', 1)}$ と $${sub('a', 2)}$ から $A, B$ を決めます。`,
      ],
      stepByStep: [
        `特性方程式の解は $${r1}$ と $${r2}$ です。`,
        `$${sub('a', 1)}$ と $${sub('a', 2)}$ を代入して係数を決めると、$${sub('a', m)} = ${formula.toString()}$ です。`,
        `漸化式を $${sub('a', 3)}$ から順に計算しても同じ値になります。`,
      ],
      keyFormula: `$${sub('a', 'n+2')} = (${s})${sub('a', 'n+1')} - (${prod})${sub('a', 'n')}$`,
      commonMistakes: `特性根が負のときに符号を落とすと、偶数項と奇数項の値が入れ替わります。`,
    });
  });
}

function coupledLoop(a1: number, b1: number, p: number, q: number, m: number): { a: bigint; b: bigint } {
  let a = BigInt(a1);
  let b = BigInt(b1);
  for (let n = 1; n < m; n += 1) {
    const nextA = BigInt(p) * a + BigInt(q) * b;
    const nextB = BigInt(q) * a + BigInt(p) * b;
    a = nextA;
    b = nextB;
  }
  return { a, b };
}

function solveCoupledRecurrence(): GeneratedProblem {
  return generateUntil(() => {
    const p = randInt(1, 3);
    let q = randInt(1, 3);
    if (p === q) q = p === 3 ? 1 : p + 1;
    const a1 = randInt(1, 4);
    let b1 = randInt(1, 4);
    if ((a1 + b1) % 2 !== 0) b1 += 1;
    const m = randInt(3, 5);
    const loop = coupledLoop(a1, b1, p, q, m);
    const sum = powInt(p + q, m - 1) * BigInt(a1 + b1);
    const diff = powInt(p - q, m - 1) * BigInt(a1 - b1);
    const formulaA = asInt(frac(sum + diff, 2), '連立の a_m');
    const formulaDiff = diff;
    assertBigEq(formulaA, loop.a, '連立漸化式の a_m');
    assertBigEq(formulaDiff, loop.a - loop.b, '連立漸化式の差');
    const askDiff = pick([true, false] as const);
    const answer = askDiff ? Number(formulaDiff) : Number(formulaA);
    const ask = askDiff ? `$${sub('a', m)} - ${sub('b', m)}$` : `$${sub('a', m)}$`;

    return assembleInput({
      tagId: 'seq_rec_system',
      title: '対称な連立漸化式',
      difficulty: 4,
      questionText: `数列 $\\{${sub('a', 'n')}\\}$、$\\{${sub('b', 'n')}\\}$ が $${sub('a', 1)} = ${a1}$、$${sub('b', 1)} = ${b1}$、$${sub('a', 'n+1')} = ${p}${sub('a', 'n')} + ${q}${sub('b', 'n')}$、$${sub('b', 'n+1')} = ${q}${sub('a', 'n')} + ${p}${sub('b', 'n')}$ を満たすとき、${ask} を求めなさい。`,
      correctAnswer: answer,
      hints: [
        `和 $${sub('a', 'n')} + ${sub('b', 'n')}$ と差 $${sub('a', 'n')} - ${sub('b', 'n')}$ に分けます。`,
        `和は公比 $${p + q}$、差は公比 $${p - q}$ の等比数列です。`,
        askDiff ? `差の一般項を使います。` : `$${sub('a', 'n')} = \\dfrac{(\\text{和}) + (\\text{差})}{2}$ です。`,
      ],
      stepByStep: [
        `$${sub('a', 'n+1')} + ${sub('b', 'n+1')} = ${p + q}(${sub('a', 'n')} + ${sub('b', 'n')})$ です。`,
        `$${sub('a', 'n+1')} - ${sub('b', 'n+1')} = ${p - q}(${sub('a', 'n')} - ${sub('b', 'n')})$ です。`,
        `よって和は $${sum.toString()}$、差は $${diff.toString()}$ です。`,
        askDiff
          ? `したがって $${sub('a', m)} - ${sub('b', m)} = ${formulaDiff.toString()}$ です。`
          : `したがって $${sub('a', m)} = \\dfrac{${sum.toString()} + (${diff.toString()})}{2} = ${formulaA.toString()}$ です。`,
      ],
      keyFormula: `$${sub('a', 'n')} + ${sub('b', 'n')} = (p+q)^{n-1}(${sub('a', 1)} + ${sub('b', 1)})$`,
      commonMistakes: `和と差の公比を取り違えると、$${sub('a', 'n')}$ の復元で符号が逆になります。`,
    });
  });
}

// ------------------------------------------
// 7. seq_induction
// ------------------------------------------

function verifyLinearSumFormula(a: number, b: number): void {
  for (let n = 1; n <= 10; n += 1) {
    const loop = sigmaQuadraticLoop(n, 0, a, b);
    const formula = asInt(frac(n * (a * (n + 1) + 2 * b), 2), '等差和の公式');
    assertBigEq(loop, formula, `帰納法の等式が n=${n} で不成立`);
  }
}

function solveInductionEquality(): GeneratedProblem {
  const a = randInt(1, 3);
  const b = randInt(0, 4);
  verifyLinearSumFormula(a, b);
  const general = `${fmtLinearTerm(a, 'k', true)}${fmtConstTerm(b, a !== 0)}`;
  const correct = `$\\dfrac{(k+1)\\bigl(${a}(k+2) + ${2 * b}\\bigr)}{2}$`;
  const distractors = [
    `$\\dfrac{k\\bigl(${a}(k+1) + ${2 * b}\\bigr)}{2}$`,
    `$\\dfrac{(k+1)\\bigl(${a}(k+1) + ${2 * b}\\bigr)}{2}$`,
    `$\\dfrac{(k+1)\\bigl(${a}(k+2) + ${b}\\bigr)}{2}$`,
    `$\\dfrac{k\\bigl(${a}(k+2) + ${2 * b}\\bigr)}{2} + ${a}(k+1) + ${b}$`,
    `$(k+1)\\bigl(${a}(k+2) + ${2 * b}\\bigr)$`,
  ];

  return assembleChoice({
    tagId: 'seq_induction',
    title: '等式の帰納法の変形',
    difficulty: 4,
    questionText: `等式 $\\displaystyle\\sum_{i=1}^{n} \\bigl(${general.replace(/k/g, 'i')}\\bigr) = \\dfrac{n\\bigl(${a}(n+1) + ${2 * b}\\bigr)}{2}$ を数学的帰納法で示します。$n = k$ での成立を仮定するとき、$n = k+1$ の左辺を変形して得られる右辺として正しいものを選びなさい。`,
    correct,
    distractors,
    hints: [
      `$n = k+1$ の左辺は、$n = k$ までの和に第 $k+1$ 項を加えたものです。`,
      `仮定より、$n = k$ までの和を公式の右辺で置き換えます。`,
      `通分して因数 $k+1$ をくくり出します。`,
    ],
    stepByStep: [
      `$n = k+1$ の左辺は $\\dfrac{k\\bigl(${a}(k+1) + ${2 * b}\\bigr)}{2} + ${a}(k+1) + ${b}$ です。`,
      `通分すると分子は $k\\bigl(${a}(k+1) + ${2 * b}\\bigr) + 2${a}(k+1) + ${2 * b}$ です。`,
      `整理すると $(k+1)\\bigl(${a}(k+2) + ${2 * b}\\bigr)$ となり、右辺は ${correct} です。`,
    ],
    keyFormula: `$\\sum_{i=1}^{k+1} (${general.replace(/k/g, 'i')}) = \\sum_{i=1}^{k} (${general.replace(/k/g, 'i')}) + ${a}(k+1) + ${b}$`,
    commonMistakes: `仮定の右辺に第 $k+1$ 項を足したあと、因数分解せずに終えると $n = k+1$ の公式形になりません。`,
  });
}

type MultipleCase = {
  statement: string;
  check: (n: number) => bigint;
  divisor: number;
  correct: string;
  distractors: string[];
  hint: string;
  steps: string[];
  keyFormula: string;
};

function assertDivisibleForRange(check: (n: number) => bigint, divisor: number): void {
  for (let n = 1; n <= 10; n += 1) {
    const value = check(n);
    if (value % BigInt(divisor) !== BI0) {
      throw new Error(`n=${n} で ${divisor} の倍数になっていません`);
    }
  }
}

function solveInductionMultiple(): GeneratedProblem {
  const cases: MultipleCase[] = [
    {
      statement: `$n^{3} + 2n$ は $3$ の倍数である`,
      check: (n) => BigInt(n) * BigInt(n) * BigInt(n) + BigInt(2 * n),
      divisor: 3,
      correct: `$k^{3} + 2k + 3(k^{2} + k + 1)$`,
      distractors: [
        `$k^{3} + 2k + 3(k^{2} + k)$`,
        `$k^{3} + 2k + (k^{2} + k + 1)$`,
        `$k^{3} + 2k + 2(k^{2} + k + 1)$`,
        `$(k+1)^{3} + 2k$`,
        `$k^{3} + 3k^{2} + 3k + 1$`,
      ],
      hint: `$(k+1)^{3} + 2(k+1)$ を展開し、$k^{3} + 2k$ をくくり出します。`,
      steps: [
        `$(k+1)^{3} + 2(k+1) = k^{3} + 3k^{2} + 3k + 1 + 2k + 2$ です。`,
        `これは $(k^{3} + 2k) + 3k^{2} + 3k + 3 = k^{3} + 2k + 3(k^{2} + k + 1)$ と変形できます。`,
        `仮定より $k^{3} + 2k$ は $3$ の倍数なので、$n = k+1$ でも $3$ の倍数です。`,
      ],
      keyFormula: `$(k+1)^{3} + 2(k+1) = (k^{3} + 2k) + 3(k^{2} + k + 1)$`,
    },
    {
      statement: `$n^{3} - n$ は $6$ の倍数である`,
      check: (n) => BigInt(n) * BigInt(n) * BigInt(n) - BigInt(n),
      divisor: 6,
      correct: `$(k^{3} - k) + 3k(k+1)$`,
      distractors: [
        `$(k^{3} - k) + 3k(k-1)$`,
        `$(k^{3} - k) + k(k+1)$`,
        `$(k^{3} - k) + 6k$`,
        `$(k+1)^{3} - k$`,
        `$k^{3} + 3k^{2} + 2k$`,
      ],
      hint: `$(k+1)^{3} - (k+1)$ を展開し、$k^{3} - k$ を取り出します。`,
      steps: [
        `$(k+1)^{3} - (k+1) = k^{3} + 3k^{2} + 3k + 1 - k - 1 = (k^{3} - k) + 3k(k+1)$ です。`,
        `$k(k+1)$ は連続2整数の積なので偶数です。`,
        `よって $3k(k+1)$ は $6$ の倍数であり、仮定と合わせて $n = k+1$ でも $6$ の倍数です。`,
      ],
      keyFormula: `$(k+1)^{3} - (k+1) = (k^{3} - k) + 3k(k+1)$`,
    },
    {
      statement: `$4^{n} + 2$ は $3$ の倍数である`,
      check: (n) => powInt(4, n) + BigInt(2),
      divisor: 3,
      correct: `$4(4^{k} + 2) - 6$`,
      distractors: [
        `$4(4^{k} + 2) - 2$`,
        `$4(4^{k} + 2) + 6$`,
        `$4^{k} + 2 + 4$`,
        `$4^{k+1} + 4$`,
        `$3(4^{k} + 2) - 4$`,
      ],
      hint: `$4^{k+1} + 2 = 4 \\cdot 4^{k} + 2$ から、$4(4^{k} + 2)$ を作ります。`,
      steps: [
        `$4^{k+1} + 2 = 4 \\cdot 4^{k} + 2 = 4(4^{k} + 2) - 8 + 2 = 4(4^{k} + 2) - 6$ です。`,
        `仮定より $4^{k} + 2$ は $3$ の倍数なので、$4(4^{k} + 2)$ も $3$ の倍数です。`,
        `$6$ も $3$ の倍数なので、$n = k+1$ でも $3$ の倍数です。`,
      ],
      keyFormula: `$4^{k+1} + 2 = 4(4^{k} + 2) - 6$`,
    },
  ];

  const chosen = pick(cases);
  assertDivisibleForRange(chosen.check, chosen.divisor);

  return assembleChoice({
    tagId: 'seq_induction',
    title: '倍数の帰納法の分解',
    difficulty: 4,
    questionText: `「すべての自然数 $n$ について、${chosen.statement}」ことを数学的帰納法で示します。$n = k$ での成立を仮定するとき、$n = k+1$ の式から仮定を使うための正しい分解式を選びなさい。`,
    correct: chosen.correct,
    distractors: chosen.distractors,
    hints: [
      `$n = k+1$ の式を展開します。`,
      chosen.hint,
      `仮定の式と、約数の倍数になる項に分けます。`,
    ],
    stepByStep: chosen.steps,
    keyFormula: chosen.keyFormula,
    commonMistakes: `展開後に仮定の式が現れない変形を選ぶと、帰納法の仮定を使えません。`,
  });
}

export const SEQUENCE_SOLVERS: Record<string, (() => GeneratedProblem)[]> = {
  seq_ap_gp_cond: [solveApSumFromTwoTerms, solveApGpThreeTerms],
  seq_sigma_sn: [solveSigmaQuadratic, solveSnAndAnTrap],
  seq_telescope_agp: [solveTelescopePartialFractions, solveArithGeoSum],
  seq_group: [solveGroupFirstOrSum, solveGroupLocateOrLast],
  seq_rec_standard: [solveCharacteristicRecurrence, solveReciprocalRecurrence],
  seq_rec_system: [solveThreeTermRecurrence, solveCoupledRecurrence],
  seq_induction: [solveInductionEquality, solveInductionMultiple],
};
