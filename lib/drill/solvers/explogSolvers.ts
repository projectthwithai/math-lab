// ==========================================
// Apex Suite: Math Lab - /drill 指数・対数6タグ決定論ソルバー
// ==========================================
// 指数・対数の値は mathCore の BigInt / Frac で計算する。
// 常用対数の近似は 10000 倍した整数 BigInt で扱い、真値と一致するパラメータだけ採用する。
// tsconfig.target が ES2017 のため、BigInt リテラルではなく BigInt() を使う。

import type { GeneratedProblem } from '@/types/mathLab';
import {
  assembleDrillProblem,
  buildUniqueChoices,
  frac,
  fracCmp,
  fracToInputString,
  perfectSquareRoot,
  pick,
  powBig,
  randInt,
  type Frac,
} from '@/lib/drill/solvers/mathCore';

const BI0 = BigInt(0);
const BI1 = BigInt(1);
const BI2 = BigInt(2);
const BI10 = BigInt(10);
const LOG2 = BigInt(3010);
const LOG3 = BigInt(4771);
const SCALE = BigInt(10000);

function assertTrue(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

function latexPow(base: string | number, exp: number | string): string {
  return `${base}^{${exp}}`;
}

function powDisplay(base: string | number, exp: number): string {
  if (exp === 0) return '1';
  if (exp === 1) return String(base);
  return latexPow(base, exp);
}

function signedTimes(coeff: number, atom: string): string {
  if (coeff === 0) return '';
  if (coeff > 0) return ` + ${coeff} \\cdot ${atom}`;
  return ` - ${-coeff} \\cdot ${atom}`;
}

function logLatex(base: string | number, arg: string | number): string {
  return `\\log_{${base}} ${arg}`;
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

function generateUntil(build: () => GeneratedProblem, maxAttempts = 160): GeneratedProblem {
  let lastError: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      return build();
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('explog solver: 生成に失敗しました');
}

function digitCount(value: bigint): number {
  assertTrue(value > BI0, '桁数対象は正の整数です');
  return value.toString().length;
}

function firstNonZeroDecimalPlace(numer: bigint, denom: bigint): number {
  assertTrue(numer > BI0 && denom > BI0 && numer < denom, '小数首位の対象は 0 より大きく 1 未満です');
  let place = 1;
  let scale = BI10;
  while (numer * scale < denom) {
    place += 1;
    scale *= BI10;
    assertTrue(place <= 80, '小数首位の探索が長すぎます');
  }
  return place;
}

function ceilDivPositive(numer: bigint, denom: bigint): bigint {
  return (numer + denom - BI1) / denom;
}

// ------------------------------------------
// 1. explog_laws
// ------------------------------------------

function solveSymmetricPowerSum(): GeneratedProblem {
  const s = randInt(3, 6);
  const askCubic = pick([true, false] as const);
  const square = s * s - 2;
  const cube = s * s * s - 3 * s;
  const answer = askCubic ? cube : square;
  const target = askCubic
    ? `${latexPow('a', '3x')} + ${latexPow('a', '-3x')}`
    : `${latexPow('a', '2x')} + ${latexPow('a', '-2x')}`;

  return assembleInput({
    tagId: 'explog_laws',
    title: '指数の対称式',
    difficulty: 3,
    questionText: `$a > 0$ で $${latexPow('a', 'x')} + ${latexPow('a', '-x')} = ${s}$ のとき、$${target}$ の値を求めなさい。`,
    correctAnswer: answer,
    hints: [
      `$${latexPow('a', 'x')} + ${latexPow('a', '-x')}$ を2乗または3乗します。`,
      `$${latexPow('a', 'x')} \\cdot ${latexPow('a', '-x')} = 1$ を使います。`,
      askCubic
        ? `$u^{3} = ${latexPow('a', '3x')} + ${latexPow('a', '-3x')} + 3u$ です。`
        : `$u^{2} = ${latexPow('a', '2x')} + ${latexPow('a', '-2x')} + 2$ です。`,
    ],
    stepByStep: [
      `$u = ${latexPow('a', 'x')} + ${latexPow('a', '-x')} = ${s}$ とおきます。`,
      askCubic
        ? `$u^{3} = ${latexPow('a', '3x')} + ${latexPow('a', '-3x')} + 3u$ なので、$${target} = ${s}^{3} - 3 \\cdot ${s} = ${cube}$ です。`
        : `$u^{2} = ${latexPow('a', '2x')} + ${latexPow('a', '-2x')} + 2$ なので、$${target} = ${s}^{2} - 2 = ${square}$ です。`,
    ],
    keyFormula: askCubic
      ? `$${latexPow('a', '3x')} + ${latexPow('a', '-3x')} = s^{3} - 3s$`
      : `$${latexPow('a', '2x')} + ${latexPow('a', '-2x')} = s^{2} - 2$`,
    commonMistakes: `2乗したときに交差項 $2$ を引き忘れると、値が $2$ だけ大きくなります。`,
  });
}

function solveLogLawsCombination(): GeneratedProblem {
  if (pick([true, false] as const)) {
    const p = pick([2, 3, 5] as const);
    const m = pick([4, 8, 9, 16, 25, 27] as const);
    const a = pick([2, 3, 5, 7] as const);
    const r = randInt(2, 5);
    const answer = m + r;
    return assembleInput({
      tagId: 'explog_laws',
      title: '対数法則の組合せ',
      difficulty: 3,
      questionText: `$${latexPow(p, `${logLatex(p, m)}`)} + ${logLatex(a, `(${latexPow(a, r)})`)}$ の値を求めなさい。`,
      correctAnswer: answer,
      hints: [
        `$a^{${logLatex('a', 'M')}} = M$ です。`,
        `$${logLatex('a', `${latexPow('a', 'r')}`)} = r$ です。`,
        `それぞれ整数になることを確認して足します。`,
      ],
      stepByStep: [
        `$${latexPow(p, `${logLatex(p, m)}`)} = ${m}$ です。`,
        `$${logLatex(a, `${latexPow(a, r)}`)} = ${r}$ です。`,
        `したがって和は $${m} + ${r} = ${answer}$ です。`,
      ],
      keyFormula: `$p^{${logLatex('p', 'm')}} = m,\\ ${logLatex('a', `${latexPow('a', 'r')}`)} = r$`,
      commonMistakes: `$${latexPow(p, `${logLatex(p, m)}`)}$ を $${logLatex(p, m)}$ のまま残すと値が変わります。`,
    });
  }

  const a = 2;
  const b = 4;
  const t = randInt(2, 5);
  const c = powBig(BigInt(a), t);
  const d = pick([3, 5, 7] as const);
  const k = randInt(2, 4);
  const answer = t + k;
  return assembleInput({
    tagId: 'explog_laws',
    title: '底の変換と対数の積',
    difficulty: 3,
    questionText: `$${logLatex(a, b)} \\cdot ${logLatex(b, c.toString())} + ${logLatex(d, `${latexPow(d, k)}`)}$ の値を求めなさい。`,
    correctAnswer: answer,
    hints: [
      `底の変換より $${logLatex('a', 'b')} \\cdot ${logLatex('b', 'c')} = ${logLatex('a', 'c')}$ です。`,
      `$${c.toString()} = ${latexPow(a, t)}$ です。`,
      `$${logLatex(d, `${latexPow(d, k)}`)} = ${k}$ です。`,
    ],
    stepByStep: [
      `$${logLatex(a, b)} \\cdot ${logLatex(b, c.toString())} = ${logLatex(a, c.toString())}$ です。`,
      `$${c.toString()} = ${latexPow(a, t)}$ なので、$${logLatex(a, c.toString())} = ${t}$ です。`,
      `$${logLatex(d, `${latexPow(d, k)}`)} = ${k}$ なので、和は $${t} + ${k} = ${answer}$ です。`,
    ],
    keyFormula: `$${logLatex('a', 'b')} \\cdot ${logLatex('b', 'c')} = ${logLatex('a', 'c')}$`,
    commonMistakes: `対数の積を和に直さず、真数同士を掛けてしまう誤りがあります。`,
  });
}

// ------------------------------------------
// 2. explog_sub_eq
// ------------------------------------------

function solveExponentialSubstitution(): GeneratedProblem {
  const b = pick([2, 3] as const);
  if (pick([true, false] as const)) {
    const r = randInt(1, 5);
    const t1 = Number(powBig(BigInt(b), r));
    const t2 = -pick([1, 2, 4, b] as const);
    assertTrue(t2 < 0, '負の置換解が必要です');
    const sum = t1 + t2;
    const prod = t1 * t2;
    const prodTerm = prod >= 0 ? ` + ${prod}` : ` - ${-prod}`;
    return assembleInput({
      tagId: 'explog_sub_eq',
      title: '指数方程式と置換',
      difficulty: 4,
      questionText: `方程式 $${latexPow(b, '2x')}${signedTimes(-sum, latexPow(b, 'x'))}${prodTerm} = 0$ を満たす実数 $x$ を求めなさい。`,
      correctAnswer: r,
      hints: [
        `$t = ${latexPow(b, 'x')} > 0$ とおきます。`,
        `$t$ の2次方程式の解のうち、正のものだけを採用します。`,
        `$${latexPow(b, 'x')} = ${t1}$ から $x$ を求めます。`,
      ],
      stepByStep: [
        `$t = ${latexPow(b, 'x')}$ とおくと、$t^{2} - (${sum})t + (${prod}) = 0$ です。`,
        `因数分解すると $(t - ${t1})(t - (${t2})) = 0$ なので、$t = ${t1}$ または $t = ${t2}$ です。`,
        `$t > 0$ より $t = ${t2}$ は捨て、$t = ${t1} = ${latexPow(b, r)}$ です。`,
        `したがって $x = ${r}$ です。`,
      ],
      keyFormula: `$t = ${latexPow(b, 'x')} > 0$`,
      commonMistakes: `置換後の負の解をそのまま $x$ の解にすると、実数解を誤ります。`,
    });
  }

  const r1 = randInt(1, 3);
  const r2 = randInt(r1 + 1, 5);
  const t1 = Number(powBig(BigInt(b), r1));
  const t2 = Number(powBig(BigInt(b), r2));
  const sum = t1 + t2;
  const prod = t1 * t2;
  const answer = r1 + r2;
  return assembleInput({
    tagId: 'explog_sub_eq',
    title: '指数方程式の解の和',
    difficulty: 4,
    questionText: `方程式 $${latexPow(b, '2x')} - ${sum} \\cdot ${latexPow(b, 'x')} + ${prod} = 0$ の2つの実数解の和を求めなさい。`,
    correctAnswer: answer,
    hints: [
      `$t = ${latexPow(b, 'x')} > 0$ とおきます。`,
      `$(t - ${t1})(t - ${t2}) = 0$ です。`,
      `$t = ${latexPow(b, r1)}$ と $t = ${latexPow(b, r2)}$ から解の和を求めます。`,
    ],
    stepByStep: [
      `$t = ${latexPow(b, 'x')}$ とおくと、$(t - ${t1})(t - ${t2}) = 0$ です。`,
      `$t > 0$ なので $t = ${t1} = ${latexPow(b, r1)}$、$t = ${t2} = ${latexPow(b, r2)}$ がともに適します。`,
      `解は $x = ${r1}$ と $x = ${r2}$ なので、和は $${answer}$ です。`,
    ],
    keyFormula: `$${latexPow(b, 'x')} = ${latexPow(b, 'r')} \\Rightarrow x = r$`,
    commonMistakes: `置換後の $t$ の和をそのまま答えると、指数の解の和と一致しません。`,
  });
}

function solveLogEquationDomain(): GeneratedProblem {
  const b = pick([2, 3] as const);
  const k1 = randInt(1, 3);
  const k2 = randInt(1, 3);
  const d1 = Number(powBig(BigInt(b), k1));
  const d2 = Number(powBig(BigInt(b), k2));
  const q = randInt(2, 6);
  const xBig = q + d2;
  const p = xBig - d1;
  const k = k1 + k2;
  const xSmall = p + q - xBig;
  const maxPQ = Math.max(p, q);
  assertTrue(xBig > maxPQ, '大きい解が真数条件を満たしません');
  assertTrue(xSmall <= maxPQ, '小さい解が真数条件で落ちません');
  assertTrue((xBig - p) * (xBig - q) === Number(powBig(BigInt(b), k)), '対数方程式の大きい解が一致しません');
  assertTrue(xBig - p > 0 && xBig - q > 0, '大きい解の真数が正ではありません');
  assertTrue(xSmall - p <= 0 || xSmall - q <= 0, '小さい解の真数条件違反を確認できません');

  const leftP = p >= 0 ? `x - ${p}` : `x + ${-p}`;
  const leftQ = q >= 0 ? `x - ${q}` : `x + ${-q}`;

  return assembleInput({
    tagId: 'explog_sub_eq',
    title: '真数条件つき対数方程式',
    difficulty: 4,
    questionText: `方程式 $${logLatex(b, `(${leftP})`)} + ${logLatex(b, `(${leftQ})`)} = ${k}$ を満たす実数 $x$ を求めなさい。`,
    correctAnswer: xBig,
    hints: [
      `真数条件は $${leftP} > 0$ かつ $${leftQ} > 0$、すなわち $x > ${maxPQ}$ です。`,
      `対数の和は真数の積の対数になります。`,
      `2次方程式の2解のうち、真数条件を満たす方だけを採用します。`,
    ],
    stepByStep: [
      `真数条件より $x > ${maxPQ}$ です。`,
      `$${logLatex(b, `(${leftP})(${leftQ})`)} = ${k}$ なので、$(${leftP})(${leftQ}) = ${Number(powBig(BigInt(b), k))}$ です。`,
      `整理すると2解は $x = ${xSmall}$ と $x = ${xBig}$ です。`,
      `$x = ${xSmall}$ は $x > ${maxPQ}$ を満たさないので捨て、$x = ${xBig}$ だけが解です。`,
    ],
    keyFormula: `$${logLatex('b', 'M')} + ${logLatex('b', 'N')} = ${logLatex('b', 'MN')}$`,
    commonMistakes: `2次方程式の解をすべて採用すると、真数が正でない解を残してしまいます。`,
  });
}

// ------------------------------------------
// 3. explog_base_case
// ------------------------------------------

function solveBaseCaseInequalityRanges(): GeneratedProblem {
  const p = randInt(1, 4);
  const gap = pick([4, 6, 8] as const);
  const q = p + gap;
  const mid = (p + q) / 2;
  assertTrue(Number.isInteger(mid), '中点が整数ではありません');
  const correct = `$0 < a < 1$ のとき $${mid} < x < ${q}$、$a > 1$ のとき $${p} < x < ${mid}$`;
  const distractors = [
    `$0 < a < 1$ のとき $${p} < x < ${mid}$、$a > 1$ のとき $${mid} < x < ${q}$`,
    `$0 < a < 1$ のとき $${mid} \\leqq x < ${q}$、$a > 1$ のとき $${p} < x \\leqq ${mid}$`,
    `$0 < a < 1$ のとき $${p} < x < ${q}$、$a > 1$ のとき $${p} < x < ${q}$`,
    `$0 < a < 1$ のとき $x < ${q}$、$a > 1$ のとき $x > ${p}$`,
    `$0 < a < 1$ のとき $${mid} < x \\leqq ${q}$、$a > 1$ のとき $${p} \\leqq x < ${mid}$`,
  ];

  return assembleChoice({
    tagId: 'explog_base_case',
    title: '文字底の対数不等式',
    difficulty: 4,
    questionText: `不等式 $${logLatex('a', `(x - ${p})`)} < ${logLatex('a', `(${q} - x)`)}$ の解として正しい組を選びなさい。ただし $a > 0$、$a \\neq 1$ です。`,
    correct,
    distractors,
    hints: [
      `真数条件は $${p} < x < ${q}$ です。`,
      `$0 < a < 1$ では不等号の向きが逆になります。`,
      `真数条件と合わせた共通部分を取ります。`,
    ],
    stepByStep: [
      `真数条件より $${p} < x < ${q}$ です。`,
      `$a > 1$ のときは $x - ${p} < ${q} - x$、すなわち $x < ${mid}$ です。共通部分は $${p} < x < ${mid}$ です。`,
      `$0 < a < 1$ のときは不等号が逆になり、$x > ${mid}$ です。共通部分は $${mid} < x < ${q}$ です。`,
    ],
    keyFormula: `$0 < a < 1$ では対数の大小と真数の大小が逆になる`,
    commonMistakes: `真数条件を落とす、または $0 < a < 1$ で不等号をそのままにすると解を誤ります。端点は真数が $0$ になるため含みません。`,
  });
}

function solveBaseCaseEquivalence(): GeneratedProblem {
  const m = randInt(2, 6);
  let n = randInt(3, 9);
  if (n === m) n = m + 1;
  const mLess = m < n;
  const correct = mLess ? `$a > 1$` : `$0 < a < 1$`;
  const distractors = [
    mLess ? `$0 < a < 1$` : `$a > 1$`,
    `$a > 0,\\ a \\neq 1$`,
    `$a > ${Math.max(m, n)}$`,
    `$a < 1$`,
    `$a \\neq 1$`,
  ];

  return assembleChoice({
    tagId: 'explog_base_case',
    title: '対数の大小と底の条件',
    difficulty: 4,
    questionText: `$${logLatex('a', m)} < ${logLatex('a', n)}$ が成り立つための $a$ の条件として正しいものを選びなさい。ただし $a > 0$、$a \\neq 1$ です。`,
    correct,
    distractors,
    hints: [
      `真数 $${m}$ と $${n}$ の大小を先に比べます。`,
      `$a > 1$ では対数の大小と真数の大小が一致します。`,
      `$0 < a < 1$ では大小が逆になります。`,
    ],
    stepByStep: [
      `真数は $${m}$ と $${n}$ で、$${mLess ? `${m} < ${n}` : `${m} > ${n}`}$ です。`,
      mLess
        ? `$a > 1$ のとき $${logLatex('a', m)} < ${logLatex('a', n)}$ が成り立ち、$0 < a < 1$ のときは不等号が逆になります。`
        : `$0 < a < 1$ のとき真数の大小が逆転し、$${logLatex('a', m)} < ${logLatex('a', n)}$ が成り立ちます。`,
      `したがって条件は ${correct} です。`,
    ],
    keyFormula: `$a > 1$ なら真数の大小と対数の大小は一致する`,
    commonMistakes: `底の範囲を場合分けせず、$a > 1$ の結論だけを使うと条件を誤ります。`,
  });
}

// ------------------------------------------
// 4. explog_max_min
// ------------------------------------------

function solveAmgmMinimum(): GeneratedProblem {
  const b = pick([2, 3] as const);
  const cRoot = randInt(1, 4);
  const dRoot = randInt(1, 4);
  const c = cRoot * cRoot;
  const d = dRoot * dRoot;
  const product = BigInt(c * d);
  const root = perfectSquareRoot(product);
  if (root === null) throw new Error('cd が平方数ではありません');
  const minValue = Number(BI2 * root);
  const ratio = frac(d, c);
  assertTrue(fracCmp(ratio, frac(0)) > 0, '等号成立条件の比が正ではありません');

  return assembleInput({
    tagId: 'explog_max_min',
    title: '相加相乗による最小値',
    difficulty: 4,
    questionText: `$x$ が実数全体を動くとき、$f(x) = ${c === 1 ? '' : `${c} \\cdot `}${latexPow(b, 'x')} + ${d === 1 ? '' : `${d} \\cdot `}${latexPow(b, '-x')}$ の最小値を求めなさい。`,
    correctAnswer: minValue,
    hints: [
      `$${c} \\cdot ${latexPow(b, 'x')} > 0$、$${d} \\cdot ${latexPow(b, '-x')} > 0$ です。`,
      `相加平均と相乗平均の関係を使います。`,
      `等号は $${c} \\cdot ${latexPow(b, 'x')} = ${d} \\cdot ${latexPow(b, '-x')}$ のとき成り立ちます。`,
    ],
    stepByStep: [
      `相加相乗平均より $f(x) \\geqq 2\\sqrt{${c} \\cdot ${d}} = 2\\sqrt{${c * d}} = ${minValue}$ です。`,
      `等号は $${c} \\cdot ${latexPow(b, 'x')} = ${d} \\cdot ${latexPow(b, '-x')}$、すなわち $${latexPow(b, '2x')} = ${fracToInputString(ratio)}$ のとき成り立ちます。`,
      `この方程式は実数解をもつので、最小値は $${minValue}$ です。`,
    ],
    keyFormula: `$u + v \\geqq 2\\sqrt{uv}\\ (u > 0,\\ v > 0)$`,
    commonMistakes: `相乗平均を $\\sqrt{c+d}$ と誤ると最小値が変わります。等号成立の確認も必要です。`,
  });
}

function quadraticLogValue(t: number, k: number, c: number): Frac {
  return frac(t * t - 2 * k * t + c);
}

function solveQuadraticLogExtrema(): GeneratedProblem {
  const b = pick([2, 3] as const);
  const alpha = randInt(0, 2);
  const beta = randInt(alpha + 2, alpha + 5);
  const k = randInt(alpha, beta);
  const c = randInt(-2, 4);
  const askMax = pick([true, false] as const);
  const candidates = [alpha, beta];
  if (k > alpha && k < beta) candidates.push(k);
  let bestT = candidates[0] as number;
  let best = quadraticLogValue(bestT, k, c);
  for (const t of candidates) {
    const value = quadraticLogValue(t, k, c);
    const cmp = fracCmp(value, best);
    if (askMax ? cmp > 0 : cmp < 0) {
      best = value;
      bestT = t;
    }
  }
  const endpointAlpha = quadraticLogValue(alpha, k, c);
  const endpointBeta = quadraticLogValue(beta, k, c);
  const vertex = quadraticLogValue(k, k, c);
  assertTrue(fracCmp(best, askMax ? endpointAlpha : best) >= 0, '候補比較に失敗しました');

  return assembleInput({
    tagId: 'explog_max_min',
    title: '対数の2次関数帰着',
    difficulty: 4,
    questionText: `$${powDisplay(b, alpha)} \\leqq x \\leqq ${powDisplay(b, beta)}$ のとき、$y = (${logLatex(b, 'x')})^{2} - ${2 * k}${logLatex(b, 'x')} + (${c})$ の${askMax ? '最大値' : '最小値'}を求めなさい。`,
    correctAnswer: Number(best.n),
    hints: [
      `$t = ${logLatex(b, 'x')}$ とおくと、$${alpha} \\leqq t \\leqq ${beta}$ です。`,
      `$y = t^{2} - ${2 * k}t + (${c})$ は下に凸の2次関数です。`,
      `頂点と区間の端点を比較します。`,
    ],
    stepByStep: [
      `$t = ${logLatex(b, 'x')}$ とおくと、$y = (t - ${k})^{2} + (${c - k * k})$ です。`,
      `区間は $${alpha} \\leqq t \\leqq ${beta}$ で、頂点は $t = ${k}$ です。`,
      `候補は端点 $t = ${alpha}$（値 $${endpointAlpha.n.toString()}$）、$t = ${beta}$（値 $${endpointBeta.n.toString()}$）、頂点（値 $${vertex.n.toString()}$）です。`,
      `これらを比較すると、${askMax ? '最大値' : '最小値'}は $${best.n.toString()}$（$t = ${bestT}$）です。`,
    ],
    keyFormula: `$t = ${logLatex('b', 'x')}$ とおいて2次関数の最大・最小に帰着する`,
    commonMistakes: `頂点が区間内にあるとき、端点だけを比べると最大・最小を取り違えます。`,
  });
}

// ------------------------------------------
// 5. explog_common_digits
// ------------------------------------------

function approxLogScaledForPowerProduct(p: number, q: number): bigint {
  return BigInt(p) * LOG2 + BigInt(q) * LOG3;
}

function digitsFromApprox(scaledLog: bigint): number {
  return Number(scaledLog / SCALE) + 1;
}

function solveCommonLogDigits(): GeneratedProblem {
  return generateUntil(() => {
    const kind = pick(['product', 'six', 'twelve'] as const);
    let p = 0;
    let q = 0;
    let label = '';
    if (kind === 'product') {
      p = randInt(8, 18);
      q = randInt(6, 14);
      label = `${latexPow(2, p)} \\cdot ${latexPow(3, q)}`;
    } else if (kind === 'six') {
      p = randInt(8, 16);
      q = p;
      label = latexPow(6, p);
    } else {
      const e = randInt(6, 12);
      p = 2 * e;
      q = e;
      label = latexPow(12, e);
    }
    const value = powBig(BI2, p) * powBig(BigInt(3), q);
    const trueDigits = digitCount(value);
    const approxDigits = digitsFromApprox(approxLogScaledForPowerProduct(p, q));
    assertTrue(trueDigits === approxDigits, '近似桁数と真の桁数が一致しません');

    return assembleInput({
      tagId: 'explog_common_digits',
      title: '常用対数と桁数',
      difficulty: 4,
      questionText: `$${label}$ は何桁の整数ですか。ただし $${logLatex(10, 2)} = 0.3010$、$\\log_{10} 3 = 0.4771$ とします。`,
      correctAnswer: trueDigits,
      hints: [
        `正の整数 $N$ の桁数は、$\\log_{10} N$ の整数部分に $1$ を足した値です。`,
        `$${logLatex(10, `(${label})`)}$ を $${logLatex(10, 2)}$ と $\\log_{10} 3$ で表します。`,
        `与えられた近似値を代入して整数部分を求めます。`,
      ],
      stepByStep: [
        `$${logLatex(10, `(${label})`)} = ${p}${logLatex(10, 2)} + ${q}\\log_{10} 3$ です。`,
        `近似値を代入すると、この常用対数の整数部分から桁数は $${trueDigits}$ と判定できます。`,
        `実際に累乗を計算した桁数も $${trueDigits}$ で一致します。`,
      ],
      keyFormula: `$N$ が $n$ 桁 $\\Leftrightarrow n-1 \\leqq ${logLatex(10, 'N')} < n$`,
      commonMistakes: `整数部分そのものを桁数にすると、$1$ だけ小さくなります。`,
    });
  });
}

function solveCommonLogLeadingDecimal(): GeneratedProblem {
  return generateUntil(() => {
    const useTwoThirds = pick([true, false] as const);
    const p = randInt(5, 16);
    const numer = useTwoThirds ? powBig(BI2, p) : BI1;
    const denom = useTwoThirds ? powBig(BigInt(3), p) : powBig(BI2, p);
    const truePlace = firstNonZeroDecimalPlace(numer, denom);
    const scaledNegLog = useTwoThirds ? BigInt(p) * (LOG3 - LOG2) : BigInt(p) * LOG2;
    const approxPlace = Number(ceilDivPositive(scaledNegLog, SCALE));
    assertTrue(truePlace === approxPlace, '近似の小数首位と真の小数首位が一致しません');
    const label = useTwoThirds
      ? `\\left(\\dfrac{2}{3}\\right)^{${p}}`
      : `\\left(\\dfrac{1}{2}\\right)^{${p}}`;

    return assembleInput({
      tagId: 'explog_common_digits',
      title: '小数首位の位置',
      difficulty: 4,
      questionText: `$${label}$ を小数で表すとき、初めて $0$ でない数字が現れるのは小数第何位ですか。ただし $${logLatex(10, 2)} = 0.3010$、$\\log_{10} 3 = 0.4771$ とします。`,
      correctAnswer: truePlace,
      hints: [
        `$0$ でない数字が初めて現れる位は、$-\\log_{10} N$ の切り上げで判定できます。`,
        `$${logLatex(10, `(${label})`)}$ を近似値で計算します。`,
        `求めた位について、$10^{m}$ 倍が $1$ 以上になるかも確認します。`,
      ],
      stepByStep: [
        `$${logLatex(10, `(${label})`)}$ を近似計算すると、初めて $0$ でない数字は小数第 $${truePlace}$ 位と判定できます。`,
        `実際に分子・分母を比較しても、小数第 $${truePlace}$ 位で初めて $1$ 以上の位に達します。`,
      ],
      keyFormula: `$10^{-m} \\leqq N < 10^{1-m}$ なら小数第 $m$ 位が初めて $0$ でない`,
      commonMistakes: `$-\\log_{10} N$ の整数部分をそのまま答えると、ちょうど境界でない限り $1$ だけ小さくなります。`,
    });
  });
}

// ------------------------------------------
// 6. explog_mixed_model
// ------------------------------------------

function solveBothSidesLog(): GeneratedProblem {
  const b = pick([2, 3, 10] as const);
  const t1 = pick([-1, 1, 2] as const);
  const t2 = randInt(Math.max(t1 + 1, 2), 4);
  const m = t1 + t2;
  const k = -(t1 * t2);
  const productExp = t1 + t2;
  assertTrue(m >= 1 && t2 > t1, '両辺対数の整数解が不正です');
  const product = Number(powBig(BigInt(b), productExp));
  const askLarger = pick([true, false] as const);
  const larger = Number(powBig(BigInt(b), t2));
  const answer = askLarger ? larger : product;
  const xPow = m === 1 ? 'x' : latexPow('x', m);
  const rhs =
    k === 0
      ? xPow
      : k > 0
        ? `${latexPow(b, k)} ${xPow}`
        : `\\dfrac{${xPow}}{${latexPow(b, -k)}}`;
  const quadratic =
    k === 0
      ? `t^{2} - (${m})t = 0`
      : k > 0
        ? `t^{2} - (${m})t - ${k} = 0`
        : `t^{2} - (${m})t + ${-k} = 0`;

  return assembleInput({
    tagId: 'explog_mixed_model',
    title: '両辺に対数をとる方程式',
    difficulty: 4,
    questionText: `方程式 $x^{${logLatex(b, 'x')}} = ${rhs}$ を満たす正の解について、${askLarger ? '大きい方の解' : '2つの解の積'}を求めなさい。`,
    correctAnswer: answer,
    hints: [
      `両辺の底 $${b}$ の対数をとり、$t = ${logLatex(b, 'x')}$ とおきます。`,
      `$t$ の2次方程式の整数解を求めます。`,
      askLarger ? `$x = ${latexPow(b, 't')}$ のうち大きい方を答えます。` : `解の積は $${latexPow(b, 't_1+t_2')}$ です。`,
    ],
    stepByStep: [
      `両辺の底 $${b}$ の対数をとり、$t = ${logLatex(b, 'x')}$ とおくと $${quadratic}$ です。`,
      `解は $t = ${t1}$ と $t = ${t2}$ です。`,
      `正の解は $x = ${latexPow(b, t1)}$ と $x = ${latexPow(b, t2)}$ です。`,
      askLarger
        ? `大きい方の解は $${larger}$ です。`
        : `2解の積は $${latexPow(b, `${t1}+${t2}`)} = ${product}$ です。`,
    ],
    keyFormula: `$${logLatex('b', `x^{${logLatex('b', 'x')}}`)} = (${logLatex('b', 'x')})^{2}$`,
    commonMistakes: `$x^{${logLatex(b, 'x')}}$ の対数を $${logLatex(b, 'x')} \\cdot x$ と誤ると方程式が変わります。`,
  });
}

function minYearsExactPower(base: number, target: bigint): number {
  let n = 1;
  while (powBig(BigInt(base), n) < target) {
    n += 1;
    assertTrue(n <= 40, '最小回数の探索が長すぎます');
  }
  return n;
}

function minYearsApprox(logBaseScaled: bigint, logTargetScaled: bigint): number {
  let n = 1;
  while (BigInt(n) * logBaseScaled < logTargetScaled) {
    n += 1;
    assertTrue(n <= 40, '近似による最小回数の探索が長すぎます');
  }
  return n;
}

function solveGrowthOrHalfLife(): GeneratedProblem {
  return generateUntil(() => {
    const halfLife = pick([true, false] as const);
    if (halfLife) {
      const exp10 = pick([1, 2, 3, 4] as const);
      const target = powBig(BI10, exp10);
      const exact = minYearsExactPower(2, target);
      const approx = minYearsApprox(LOG2, BigInt(exp10) * SCALE);
      assertTrue(exact === approx, '半減モデルで近似と真値が一致しません');
      return assembleInput({
        tagId: 'explog_mixed_model',
        title: '半減モデルの最小回数',
        difficulty: 4,
        questionText: `ある量が操作1回ごとに半分になります。元の量の $\\dfrac{1}{${target.toString()}}$ 以下になる最小の回数を求めなさい。ただし $${logLatex(10, 2)} = 0.3010$ とします。`,
        correctAnswer: exact,
        hints: [
          `$n$ 回後の量は元の $\\left(\\dfrac{1}{2}\\right)^{n}$ 倍です。`,
          `$2^{n} \\geqq ${target.toString()}$ となる最小の $n$ を求めます。`,
          `両辺の常用対数をとり、近似値で評価します。`,
        ],
        stepByStep: [
          `$n$ 回後に $\\left(\\dfrac{1}{2}\\right)^{n} \\leqq \\dfrac{1}{${target.toString()}}$、すなわち $2^{n} \\geqq ${target.toString()}$ です。`,
          `常用対数をとると $n ${logLatex(10, 2)} \\geqq ${exp10}$ です。`,
          `近似値と実際の累乗比較の両方で、最小の整数は $${exact}$ です。`,
        ],
        keyFormula: `$2^{n} \\geqq M \\Leftrightarrow n ${logLatex(10, 2)} \\geqq ${logLatex(10, 'M')}$`,
        commonMistakes: `不等式を満たす実数の境界を切り捨てると、最小の整数回数を1回少なく見積もります。`,
      });
    }

    const base = pick([2, 3] as const);
    const exp10 = pick([2, 3, 4] as const);
    const target = powBig(BI10, exp10);
    const exact = minYearsExactPower(base, target);
    const logBase = base === 2 ? LOG2 : LOG3;
    const approx = minYearsApprox(logBase, BigInt(exp10) * SCALE);
    assertTrue(exact === approx, '増加モデルで近似と真値が一致しません');
    return assembleInput({
      tagId: 'explog_mixed_model',
      title: '増加率モデルの最小年数',
      difficulty: 4,
      questionText: `ある量が毎年 $${base}$ 倍になります。元の量の $${target.toString()}$ 倍以上になる最小の年数を求めなさい。ただし $${logLatex(10, 2)} = 0.3010$、$\\log_{10} 3 = 0.4771$ とします。`,
      correctAnswer: exact,
      hints: [
        `$n$ 年後は元の $${latexPow(base, 'n')}$ 倍です。`,
        `$${latexPow(base, 'n')} \\geqq ${target.toString()}$ となる最小の $n$ を求めます。`,
        `両辺の常用対数をとります。`,
      ],
      stepByStep: [
        `$n$ 年後に $${latexPow(base, 'n')} \\geqq ${target.toString()}$ です。`,
        `常用対数をとると $n ${logLatex(10, base)} \\geqq ${exp10}$ です。`,
        `近似値と実際の累乗比較の両方で、最小の整数年数は $${exact}$ です。`,
      ],
      keyFormula: `$${latexPow('r', 'n')} \\geqq K \\Leftrightarrow n ${logLatex(10, 'r')} \\geqq ${logLatex(10, 'K')}$`,
      commonMistakes: `対数の不等式を小数のまま四捨五入すると、最小年数がずれることがあります。`,
    });
  });
}

export const EXPLOG_SOLVERS: Record<string, (() => GeneratedProblem)[]> = {
  explog_laws: [solveSymmetricPowerSum, solveLogLawsCombination],
  explog_sub_eq: [solveExponentialSubstitution, solveLogEquationDomain],
  explog_base_case: [solveBaseCaseInequalityRanges, solveBaseCaseEquivalence],
  explog_max_min: [solveAmgmMinimum, solveQuadraticLogExtrema],
  explog_common_digits: [solveCommonLogDigits, solveCommonLogLeadingDecimal],
  explog_mixed_model: [solveBothSidesLog, solveGrowthOrHalfLife],
};
