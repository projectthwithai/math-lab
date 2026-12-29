// ==========================================
// Apex Suite: Math Lab - /drill 確率7タグ決定論ソルバー
// ==========================================
// 確率・期待値は mathCore の BigInt / Frac だけで厳密計算する。
// tsconfig.target が ES2017 のため、BigInt リテラルではなく BigInt() を使う。

import type { GeneratedProblem } from '@/types/mathLab';
import {
  assembleDrillProblem,
  combBig,
  factBig,
  frac,
  fracAdd,
  fracCmp,
  fracDiv,
  fracEq,
  fracMul,
  fracPow,
  fracSub,
  fracToInputString,
  fracToLatex,
  pick,
  randInt,
  sub,
  verifyFracBounds,
  type Frac,
} from '@/lib/drill/solvers/mathCore';

const BI0 = BigInt(0);
const ZERO = frac(0);
const ONE = frac(1);
const HALF = frac(1, 2);

function verifyOpenProbability(ans: Frac): void {
  verifyFracBounds(ans, ZERO, ONE);
  if (fracCmp(ans, ZERO) <= 0 || fracCmp(ans, ONE) >= 0) {
    throw new Error(`確率は 0 より大きく 1 より小さい必要があります: ${fracToInputString(ans)}`);
  }
}

function verifyPositiveValue(ans: Frac): void {
  if (fracCmp(ans, ZERO) <= 0) {
    throw new Error(`正の値である必要があります: ${fracToInputString(ans)}`);
  }
}

function answerText(value: Frac): string {
  return fracToInputString(value);
}

function binomProb(n: number, k: number, p: Frac): Frac {
  const q = fracSub(ONE, p);
  return fracMul(frac(combBig(n, k)), fracMul(fracPow(p, k), fracPow(q, n - k)));
}

function generateUntil(build: () => GeneratedProblem, maxAttempts = 120): GeneratedProblem {
  let lastError: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      return build();
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error('probability solver: 生成に失敗しました');
}

function uniqueBinomialModeByRatio(n: number, p: Frac): number | null {
  if (fracCmp(p, ZERO) <= 0 || fracCmp(p, ONE) >= 0) return null;

  let k = 0;
  while (k < n) {
    const current = binomProb(n, k, p);
    const next = binomProb(n, k + 1, p);
    if (current.n === BI0) return null;
    const ratio = fracDiv(next, current);
    const cmp = fracCmp(ratio, ONE);
    if (cmp > 0) {
      k += 1;
      continue;
    }
    if (cmp === 0) return null;
    break;
  }

  const maxP = binomProb(n, k, p);
  let hits = 0;
  let found = -1;
  for (let i = 0; i <= n; i += 1) {
    if (fracEq(binomProb(n, i, p), maxP)) {
      hits += 1;
      found = i;
    }
  }
  if (hits !== 1 || found < 0) return null;
  return found;
}

function countPairs(n: number, pred: (a: number, b: number) => boolean): number {
  let count = 0;
  for (let a = 1; a <= n; a += 1) {
    for (let b = a + 1; b <= n; b += 1) {
      if (pred(a, b)) count += 1;
    }
  }
  return count;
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
  unitSymbol?: string;
}): GeneratedProblem {
  return assembleDrillProblem({
    tagId: params.tagId,
    title: params.title,
    difficulty: params.difficulty,
    format: 'input',
    questionText: params.questionText,
    correctAnswer: params.correctAnswer,
    unitSymbol: params.unitSymbol,
    templateConfig: undefined,
    hints: params.hints,
    explanation: {
      stepByStep: params.stepByStep,
      keyFormula: params.keyFormula,
      commonMistakes: params.commonMistakes,
    },
  });
}

// ------------------------------------------
// 1. prob_counting_comp
// ------------------------------------------

function solveCountingNoAdjacentGirls(): GeneratedProblem {
  const candidates: Array<{ n: number; m: number }> = [];
  for (let n = 3; n <= 5; n += 1) {
    for (let m = 2; m <= n; m += 1) {
      if (n + m <= 8) candidates.push({ n, m });
    }
  }
  const { n, m } = pick(candidates);
  const favorable = factBig(n) * combBig(n + 1, m) * factBig(m);
  const total = factBig(n + m);
  const ans = frac(favorable, total);
  verifyOpenProbability(ans);

  const nM = n + m;
  return assembleInput({
    tagId: 'prob_counting_comp',
    title: '隣り合わない並びの確率',
    difficulty: 3,
    questionText: `男子 $${n}$ 人と女子 $${m}$ 人が無作為に1列に並びます。どの女子どうしも隣り合わない確率を求めなさい。`,
    correctAnswer: answerText(ans),
    hints: [
      `全体の並び方は $${nM}$ 人の順列 $${nM}!$ 通りです。`,
      `まず男子を並べ、男子の両端を含むすき間に女子を入れます。`,
      `男子の並べ方は $${n}!$ 通り、女子を入れるすき間の選び方は $\\mathrm{C}_{${n + 1}}^{${m}}$ を使います。`,
    ],
    stepByStep: [
      `$${nM}$ 人の並び方の総数は $${nM}! = ${total.toString()}$ 通りです。`,
      `まず男子 $${n}$ 人を1列に並べると、その並び方は $${n}! = ${factBig(n).toString()}$ 通りです。`,
      `男子の両端を含むすき間は $${n + 1}$ 箇所あり、女子が隣り合わないためには異なるすき間に1人ずつ入ります。すき間の選び方は $\\mathrm{C}_{${n + 1}}^{${m}} = ${combBig(n + 1, m).toString()}$ 通りです。`,
      `選んだすき間に女子 $${m}$ 人が並ぶ方法は $${m}! = ${factBig(m).toString()}$ 通りです。`,
      `したがって求める確率は $\\dfrac{${factBig(n).toString()} \\times ${combBig(n + 1, m).toString()} \\times ${factBig(m).toString()}}{${total.toString()}} = ${fracToLatex(ans)}$ です。`,
    ],
    keyFormula: `$\\dfrac{${n}! \\cdot \\mathrm{C}_{${n + 1}}^{${m}} \\cdot ${m}!}{${nM}!}$`,
    commonMistakes: `女子をひとまとめにして隣り合う場合を数えると、余事象の取り違えが起きます。すき間は男子の人数より1つ多い点に注意します。`,
  });
}

function solveCountingAtLeastOneRed(): GeneratedProblem {
  const candidates: Array<{ r: number; w: number; k: number }> = [];
  for (let r = 3; r <= 5; r += 1) {
    for (let w = 3; w <= 6; w += 1) {
      for (const k of [3, 4]) {
        if (k <= w && k <= r + w) candidates.push({ r, w, k });
      }
    }
  }
  const { r, w, k } = pick(candidates);
  const totalBalls = r + w;
  const allWhite = frac(combBig(w, k), combBig(totalBalls, k));
  const ans = fracSub(ONE, allWhite);
  verifyOpenProbability(ans);

  return assembleInput({
    tagId: 'prob_counting_comp',
    title: '少なくとも1個の余事象',
    difficulty: 3,
    questionText: `赤玉 $${r}$ 個と白玉 $${w}$ 個が入った袋から、同時に $${k}$ 個の玉を取り出します。少なくとも1個は赤玉である確率を求めなさい。`,
    correctAnswer: answerText(ans),
    hints: [
      `「少なくとも1個赤玉」の余事象は「すべて白玉」です。`,
      `同時に取り出すので組合せ $\\mathrm{C}$ で数えます。`,
      `全体は $\\mathrm{C}_{${totalBalls}}^{${k}}$、すべて白は $\\mathrm{C}_{${w}}^{${k}}$ です。`,
    ],
    stepByStep: [
      `玉は全部で $${totalBalls}$ 個あり、$${k}$ 個を同時に取り出す方法は $\\mathrm{C}_{${totalBalls}}^{${k}} = ${combBig(totalBalls, k).toString()}$ 通りです。`,
      `余事象は「取り出した $${k}$ 個がすべて白玉」であり、その方法は $\\mathrm{C}_{${w}}^{${k}} = ${combBig(w, k).toString()}$ 通りです。`,
      `すべて白玉である確率は $${fracToLatex(allWhite)}$ です。`,
      `したがって少なくとも1個赤玉である確率は $1 - ${fracToLatex(allWhite)} = ${fracToLatex(ans)}$ です。`,
    ],
    keyFormula: `$1 - \\dfrac{\\mathrm{C}_{${w}}^{${k}}}{\\mathrm{C}_{${totalBalls}}^{${k}}}$`,
    commonMistakes: `「少なくとも1個」を直接場合分けすると計算が長くなります。余事象の「すべて白玉」を使うと簡潔です。`,
  });
}

// ------------------------------------------
// 2. prob_repeated_trial
// ------------------------------------------

function solveRepeatedExactK(): GeneratedProblem {
  const b = pick([3, 4, 5, 6] as const);
  const a = randInt(1, b - 1);
  const n = randInt(4, 6);
  const k = randInt(1, n - 1);
  const p = frac(a, b);
  const q = fracSub(ONE, p);
  const ans = binomProb(n, k, p);
  verifyOpenProbability(ans);

  return assembleInput({
    tagId: 'prob_repeated_trial',
    title: '反復試行でちょうど k 回',
    difficulty: 3,
    questionText: `ある事象の起こる確率が $${fracToLatex(p)}$ です。この試行を独立に $${n}$ 回行うとき、ちょうど $${k}$ 回起こる確率を求めなさい。`,
    correctAnswer: answerText(ans),
    hints: [
      `反復試行の確率は $\\mathrm{C}_{n}^{k} p^{k} (1-p)^{n-k}$ です。`,
      `起こらない確率は $1 - ${fracToLatex(p)} = ${fracToLatex(q)}$ です。`,
      `組合せ $\\mathrm{C}_{${n}}^{${k}}$ を忘れずに掛けます。`,
    ],
    stepByStep: [
      `1回の試行で事象が起こる確率は $p = ${fracToLatex(p)}$、起こらない確率は $1-p = ${fracToLatex(q)}$ です。`,
      `$${n}$ 回中ちょうど $${k}$ 回起こる組合せは $\\mathrm{C}_{${n}}^{${k}} = ${combBig(n, k).toString()}$ 通りです。`,
      `したがって求める確率は $\\mathrm{C}_{${n}}^{${k}} \\left(${fracToLatex(p)}\\right)^{${k}} \\left(${fracToLatex(q)}\\right)^{${n - k}} = ${fracToLatex(ans)}$ です。`,
    ],
    keyFormula: `$\\mathrm{C}_{${n}}^{${k}} p^{${k}} (1-p)^{${n - k}}$`,
    commonMistakes: `組合せを掛け忘れる、または $1-p$ を取り違える誤りが多いです。ちょうど $${k}$ 回なので余事象ではありません。`,
  });
}

function solveDiceAtLeastM(): GeneratedProblem {
  const n = randInt(3, 5);
  const k = randInt(1, n - 1);
  const m = pick([4, 5] as const);
  const successFaces = 7 - m;
  const p = frac(successFaces, 6);
  const q = fracSub(ONE, p);
  const ans = binomProb(n, k, p);
  verifyOpenProbability(ans);

  return assembleInput({
    tagId: 'prob_repeated_trial',
    title: 'さいころの反復試行',
    difficulty: 3,
    questionText: `1個のさいころを $${n}$ 回投げます。$${m}$ 以上の目がちょうど $${k}$ 回出る確率を求めなさい。`,
    correctAnswer: answerText(ans),
    hints: [
      `$${m}$ 以上の目は $${successFaces}$ 通りなので、1回あたりの確率は $${fracToLatex(p)}$ です。`,
      `各回は独立なので反復試行の公式を使います。`,
      `ちょうど $${k}$ 回なので $\\mathrm{C}_{${n}}^{${k}}$ を掛けます。`,
    ],
    stepByStep: [
      `$${m}$ 以上の目は $${m}$ から $6$ までの $${successFaces}$ 通りなので、1回でその目が出る確率は $${fracToLatex(p)}$ です。`,
      `出ない確率は $${fracToLatex(q)}$ です。`,
      `$${n}$ 回中ちょうど $${k}$ 回出る確率は $\\mathrm{C}_{${n}}^{${k}} \\left(${fracToLatex(p)}\\right)^{${k}} \\left(${fracToLatex(q)}\\right)^{${n - k}} = ${fracToLatex(ans)}$ です。`,
    ],
    keyFormula: `$\\mathrm{C}_{${n}}^{${k}} \\left(\\dfrac{${successFaces}}{6}\\right)^{${k}} \\left(\\dfrac{${6 - successFaces}}{6}\\right)^{${n - k}}$`,
    commonMistakes: `「$${m}$ 以上」の目の個数を $${m}$ 通りと数える誤りがあります。また、少なくとも $${k}$ 回とちょうど $${k}$ 回を混同しないようにします。`,
  });
}

// ------------------------------------------
// 3. prob_conditional
// ------------------------------------------

function solveBayesTwoBags(): GeneratedProblem {
  const r1 = randInt(2, 5);
  const w1 = randInt(2, 5);
  const r2 = randInt(2, 5);
  const w2 = randInt(2, 5);
  const pRedA = frac(r1, r1 + w1);
  const pRedB = frac(r2, r2 + w2);
  const pRed = fracMul(HALF, fracAdd(pRedA, pRedB));
  const ans = fracDiv(fracMul(HALF, pRedA), pRed);
  verifyOpenProbability(ans);

  return assembleInput({
    tagId: 'prob_conditional',
    title: '袋の条件付き確率',
    difficulty: 4,
    questionText: `袋Aには赤玉 $${r1}$ 個と白玉 $${w1}$ 個、袋Bには赤玉 $${r2}$ 個と白玉 $${w2}$ 個が入っています。まず袋を等確率で1つ選び、その袋から玉を1個取り出したところ赤玉でした。このとき、選んだ袋がAである条件付き確率を求めなさい。`,
    correctAnswer: answerText(ans),
    hints: [
      `求めるのは $P(A \\mid \\text{赤})$ です。`,
      `ベイズの公式 $P(A \\mid \\text{赤}) = \\dfrac{P(\\text{赤} \\mid A) P(A)}{P(\\text{赤})}$ を使います。`,
      `袋は等確率なので $P(A) = P(B) = \\dfrac{1}{2}$ です。`,
    ],
    stepByStep: [
      `袋Aを選ぶ確率も袋Bを選ぶ確率も $\\dfrac{1}{2}$ です。`,
      `袋Aから赤玉が出る確率は $${fracToLatex(pRedA)}$、袋Bから赤玉が出る確率は $${fracToLatex(pRedB)}$ です。`,
      `赤玉が出る確率は $P(\\text{赤}) = \\dfrac{1}{2} \\cdot ${fracToLatex(pRedA)} + \\dfrac{1}{2} \\cdot ${fracToLatex(pRedB)} = ${fracToLatex(pRed)}$ です。`,
      `したがって $P(A \\mid \\text{赤}) = \\dfrac{\\frac{1}{2} \\cdot ${fracToLatex(pRedA)}}{${fracToLatex(pRed)}} = ${fracToLatex(ans)}$ です。`,
    ],
    keyFormula: `$P(A \\mid \\text{赤}) = \\dfrac{P(\\text{赤} \\mid A) P(A)}{P(\\text{赤})}$`,
    commonMistakes: `赤玉が出たあとに袋Aの赤玉の割合だけを答えると、事前確率と全確率を無視したことになります。`,
  });
}

function solveFactoryDefectBayes(): GeneratedProblem {
  const cases: Array<{ pA: Frac; dA: Frac; dB: Frac }> = [
    { pA: frac(3, 5), dA: frac(1, 20), dB: frac(1, 10) },
    { pA: frac(2, 5), dA: frac(1, 25), dB: frac(2, 25) },
    { pA: frac(1, 2), dA: frac(1, 10), dB: frac(1, 20) },
    { pA: frac(3, 4), dA: frac(1, 50), dB: frac(1, 25) },
    { pA: frac(2, 3), dA: frac(1, 15), dB: frac(1, 10) },
    { pA: frac(1, 3), dA: frac(1, 8), dB: frac(1, 12) },
    { pA: frac(3, 5), dA: frac(1, 25), dB: frac(2, 25) },
    { pA: frac(4, 5), dA: frac(1, 40), dB: frac(1, 20) },
  ];
  const chosen = pick(cases);
  const pB = fracSub(ONE, chosen.pA);
  const pDefect = fracAdd(fracMul(chosen.pA, chosen.dA), fracMul(pB, chosen.dB));
  const ans = fracDiv(fracMul(chosen.pA, chosen.dA), pDefect);
  verifyOpenProbability(ans);

  return assembleInput({
    tagId: 'prob_conditional',
    title: '不良品と原因の確率',
    difficulty: 4,
    questionText: `ある製品は工場Aが全体の $${fracToLatex(chosen.pA)}$ を生産し、残りを工場Bが生産します。工場Aの不良率は $${fracToLatex(chosen.dA)}$、工場Bの不良率は $${fracToLatex(chosen.dB)}$ です。製品を1個取り出したところ不良品でした。この製品が工場A製である確率を求めなさい。`,
    correctAnswer: answerText(ans),
    hints: [
      `工場Bの生産割合は $1 - ${fracToLatex(chosen.pA)} = ${fracToLatex(pB)}$ です。`,
      `まず不良品である確率を全確率の公式で求めます。`,
      `原因の確率は「工場Aかつ不良」を「不良」で割ります。`,
    ],
    stepByStep: [
      `工場Bの生産割合は $${fracToLatex(pB)}$ です。`,
      `不良品である確率は $${fracToLatex(chosen.pA)} \\cdot ${fracToLatex(chosen.dA)} + ${fracToLatex(pB)} \\cdot ${fracToLatex(chosen.dB)} = ${fracToLatex(pDefect)}$ です。`,
      `工場A製かつ不良品である確率は $${fracToLatex(chosen.pA)} \\cdot ${fracToLatex(chosen.dA)} = ${fracToLatex(fracMul(chosen.pA, chosen.dA))}$ です。`,
      `したがって求める条件付き確率は $\\dfrac{${fracToLatex(fracMul(chosen.pA, chosen.dA))}}{${fracToLatex(pDefect)}} = ${fracToLatex(ans)}$ です。`,
    ],
    keyFormula: `$P(A \\mid D) = \\dfrac{p_A d_A}{p_A d_A + (1-p_A) d_B}$`,
    commonMistakes: `不良率そのものを答えたり、生産割合を掛け忘れたりする誤りがあります。分母は不良品全体の確率です。`,
  });
}

// ------------------------------------------
// 4. prob_max_ratio
// ------------------------------------------

function diceSuccessProbMultipleOrAtLeast5(m: 2 | 3): Frac {
  let faces = 0;
  for (let face = 1; face <= 6; face += 1) {
    if (face % m === 0 || face >= 5) faces += 1;
  }
  return frac(faces, 6);
}

function solveMaxRatioDice(): GeneratedProblem {
  return generateUntil(() => {
    const n = randInt(5, 12);
    const m = pick([2, 3] as const);
    const p = diceSuccessProbMultipleOrAtLeast5(m);
    const k = uniqueBinomialModeByRatio(n, p);
    if (k === null || k <= 0) {
      throw new Error('最大確率の k が1点に定まりません');
    }
    verifyPositiveValue(frac(k));

    const eventLabel =
      m === 2 ? `$2$ の倍数または $5$ 以上` : `$3$ の倍数または $5$ 以上`;
    const pLatex = fracToLatex(p);
    const q = fracSub(ONE, p);

    return assembleInput({
      tagId: 'prob_max_ratio',
      title: 'さいころ反復の最大確率',
      difficulty: 4,
      questionText: `1個のさいころを $${n}$ 回投げます。${eventLabel} の目が出る回数を $X$ とするとき、$P(X = k)$ が最大となる $k$ の値を求めなさい。`,
      correctAnswer: k,
      hints: [
        `1回あたりの成功確率は $${pLatex}$ の二項分布です。`,
        `隣り合う確率の比 $\\dfrac{P_{k+1}}{P_k}$ と $1$ を比較します。`,
        `比が $1$ 以上なら $k$ を増やし、$1$ 未満になったところが最大です。`,
      ],
      stepByStep: [
        `${eventLabel} の目は1回あたり確率 $${pLatex}$ で出ます。したがって $P_k = \\mathrm{C}_{${n}}^{k} \\left(${pLatex}\\right)^{k} \\left(${fracToLatex(q)}\\right)^{${n}-k}$ です。`,
        `比は $\\dfrac{P_{k+1}}{P_k} = \\dfrac{${n}-k}{k+1} \\cdot \\dfrac{${pLatex}}{${fracToLatex(q)}}$ です。`,
        `この比が $1$ 以上となるあいだ $P_k$ は増加し、$1$ 未満になった直後の $k$ で最大になります。`,
        `比を順に判定すると、最大となる $k$ は $${k}$ ただ1つです。`,
      ],
      keyFormula: `$\\dfrac{P_{k+1}}{P_k} = \\dfrac{n-k}{k+1} \\cdot \\dfrac{p}{1-p}$`,
      commonMistakes: `期待値 $np$ を四捨五入するだけでは、比がちょうど $1$ になる場合の最大判定を誤ります。`,
    });
  });
}

function solveMaxRatioBinomial(): GeneratedProblem {
  return generateUntil(() => {
    const b = pick([3, 4, 5, 6] as const);
    const a = randInt(1, b - 1);
    const n = randInt(6, 11);
    const p = frac(a, b);
    const k = uniqueBinomialModeByRatio(n, p);
    if (k === null || k <= 0) {
      throw new Error('最大確率の k が1点に定まりません');
    }
    verifyPositiveValue(frac(k));
    const q = fracSub(ONE, p);

    return assembleInput({
      tagId: 'prob_max_ratio',
      title: '当たり回数の最大確率',
      difficulty: 4,
      questionText: `当たりの確率が $${fracToLatex(p)}$ のくじを独立に $${n}$ 回引きます。ちょうど $k$ 回当たる確率が最大となる $k$ の値を求めなさい。`,
      correctAnswer: k,
      hints: [
        `ちょうど $k$ 回当たる確率は二項分布です。`,
        `$\\dfrac{P_{k+1}}{P_k}$ と $1$ の大小を比較します。`,
        `最大が2点ある場合はこの問題では扱いません。今回は1点に定まります。`,
      ],
      stepByStep: [
        `1回あたり当たる確率は $${fracToLatex(p)}$、外れる確率は $${fracToLatex(q)}$ です。`,
        `$P_k = \\mathrm{C}_{${n}}^{k} \\left(${fracToLatex(p)}\\right)^{k} \\left(${fracToLatex(q)}\\right)^{${n}-k}$ です。`,
        `比 $\\dfrac{P_{k+1}}{P_k} = \\dfrac{${n}-k}{k+1} \\cdot \\dfrac{${fracToLatex(p)}}{${fracToLatex(q)}}$ を $1$ と比較します。`,
        `比が $1$ より小さくなる直前まで調べると、最大となる $k$ は $${k}$ です。`,
      ],
      keyFormula: `$\\dfrac{P_{k+1}}{P_k} \\geqq 1$ のあいだ $P_k$ は増加する`,
      commonMistakes: `$np$ の整数部分だけで決めると、境界で $P_k = P_{k+1}$ となる場合を見落とします。`,
    });
  });
}

// ------------------------------------------
// 5. prob_expectation
// ------------------------------------------

function solveExpectationHypergeometric(): GeneratedProblem {
  const r = randInt(2, 6);
  const w = randInt(2, 6);
  const total = r + w;
  const denom = combBig(total, 2);
  const p0 = w >= 2 ? frac(combBig(w, 2), denom) : ZERO;
  const p2 = r >= 2 ? frac(combBig(r, 2), denom) : ZERO;
  const p1 = frac(BigInt(r) * BigInt(w), denom);
  const byDefinition = fracAdd(fracMul(frac(1), p1), fracMul(frac(2), p2));
  const closed = frac(2 * r, total);
  if (!fracEq(byDefinition, closed)) {
    throw new Error('期待値の定義和と公式が一致しません');
  }
  if (!fracEq(fracAdd(p0, fracAdd(p1, p2)), ONE)) {
    throw new Error('超幾何分布の確率和が 1 ではありません');
  }
  verifyPositiveValue(closed);

  return assembleInput({
    tagId: 'prob_expectation',
    title: '同時抽出の期待値',
    difficulty: 3,
    questionText: `赤玉 $${r}$ 個と白玉 $${w}$ 個が入った袋から、同時に玉を2個取り出します。取り出した赤玉の個数の期待値を求めなさい。`,
    correctAnswer: answerText(closed),
    hints: [
      `赤玉の個数を $X$ とすると、$X$ は $0,1,2$ のいずれかです。`,
      `期待値は $\\sum k P(X=k)$ で求められます。`,
      `同時に2個なので、組合せで確率を計算します。`,
    ],
    stepByStep: [
      `玉は全部で $${total}$ 個あり、2個取る方法は $\\mathrm{C}_{${total}}^{2} = ${denom.toString()}$ 通りです。`,
      `$P(X=0) = ${fracToLatex(p0)}$、$P(X=1) = ${fracToLatex(p1)}$、$P(X=2) = ${fracToLatex(p2)}$ です。`,
      `定義より $E(X) = 0 \\cdot ${fracToLatex(p0)} + 1 \\cdot ${fracToLatex(p1)} + 2 \\cdot ${fracToLatex(p2)} = ${fracToLatex(closed)}$ です。`,
      `同時抽出の期待値は $2 \\cdot \\dfrac{${r}}{${total}} = ${fracToLatex(closed)}$ とも一致します。`,
    ],
    keyFormula: `$E(X) = \\sum k P(X=k) = 2 \\cdot \\dfrac{r}{r+w}$`,
    commonMistakes: `復元抽出と混同して毎回の確率を独立に扱うと、同時抽出の組合せ確率とずれます。`,
  });
}

function solveExpectationDicePrize(): GeneratedProblem {
  const tables: Array<{
    label: string;
    prizes: [number, number, number, number, number, number];
  }> = [
    { label: `$6$ の目が出たら $600$ 円、それ以外は $0$ 円`, prizes: [0, 0, 0, 0, 0, 600] },
    { label: `$5$ 以上の目が出たら $300$ 円、それ以外は $0$ 円`, prizes: [0, 0, 0, 0, 300, 300] },
    { label: `偶数の目が出たら $200$ 円、奇数の目が出たら $40$ 円`, prizes: [40, 200, 40, 200, 40, 200] },
    { label: `$6$ の目で $500$ 円、$4$ または $5$ の目で $200$ 円、それ以外は $100$ 円`, prizes: [100, 100, 100, 200, 200, 500] },
    { label: `$1$ の目で $60$ 円、$2$ または $3$ の目で $120$ 円、それ以外は $180$ 円`, prizes: [60, 120, 120, 180, 180, 180] },
    { label: `$3$ の倍数の目で $240$ 円、それ以外は $60$ 円`, prizes: [60, 60, 240, 60, 60, 240] },
  ];
  const table = pick(tables);
  let weighted = ZERO;
  for (const prize of table.prizes) {
    weighted = fracAdd(weighted, frac(prize, 6));
  }
  verifyPositiveValue(weighted);
  const prizeLines = table.prizes
    .map((prize, index) => `$${index + 1}$ の目で $${prize}$ 円`)
    .join('、');

  return assembleInput({
    tagId: 'prob_expectation',
    title: 'さいころ賞金の期待値',
    difficulty: 3,
    questionText: `1個のさいころを1回投げます。出た目に応じて賞金が ${table.label} です。賞金の期待値を求めなさい。`,
    correctAnswer: answerText(weighted),
    unitSymbol: '円',
    hints: [
      `各目の出る確率はすべて $\\dfrac{1}{6}$ です。`,
      `期待値は（賞金）×（確率）の和です。`,
      `同じ賞金の目をまとめて計算しても構いません。`,
    ],
    stepByStep: [
      `さいころの各目は同様に確からしく、確率は $\\dfrac{1}{6}$ です。`,
      `賞金の対応は ${prizeLines} です。`,
      `期待値は $\\dfrac{${table.prizes.join(' + ')}}{6} = ${fracToLatex(weighted)}$ 円です。`,
    ],
    keyFormula: `$E = \\sum x_i p_i$`,
    commonMistakes: `賞金の平均を目の種類数で割るのではなく、各目の確率 $\\dfrac{1}{6}$ で重み付けします。`,
  });
}

// ------------------------------------------
// 6. prob_recurrence
// ------------------------------------------

function triangleStayProb(n: number): Frac {
  let p = ONE;
  for (let i = 0; i < n; i += 1) {
    p = fracMul(HALF, fracSub(ONE, p));
  }
  return p;
}

function triangleClosedForm(n: number): Frac {
  return fracMul(frac(1, 3), fracAdd(ONE, fracMul(frac(2), fracPow(frac(-1, 2), n))));
}

function solveTriangleRecurrence(): GeneratedProblem {
  const n = randInt(3, 6);
  const ans = triangleStayProb(n);
  const closed = triangleClosedForm(n);
  if (!fracEq(ans, closed)) {
    throw new Error('正三角形の漸化式と閉じた公式が一致しません');
  }
  verifyOpenProbability(ans);

  const p1 = triangleStayProb(1);
  const p2 = triangleStayProb(2);

  return assembleInput({
    tagId: 'prob_recurrence',
    title: '正三角形上の確率漸化式',
    difficulty: 4,
    questionText: `正三角形 $ABC$ の頂点 $A$ に点 $P$ があります。点 $P$ は毎秒、隣り合う2頂点のどちらかへ等確率 $\\dfrac{1}{2}$ で移動します。$${n}$ 秒後に点 $P$ が頂点 $A$ にいる確率を求めなさい。`,
    correctAnswer: answerText(ans),
    hints: [
      `$${sub('p', n)}$ を $n$ 秒後に $A$ にいる確率とします。`,
      `$A$ にいるとき次の瞬間は必ず $A$ 以外へ移るので、$${sub('p', n + 1)} = \\dfrac{1}{2}(1 - ${sub('p', n)})$ です。`,
      `$${sub('p', 0)} = 1$ から順に計算します。`,
    ],
    stepByStep: [
      `$n$ 秒後に頂点 $A$ にいる確率を $${sub('p', n)}$ とすると、$${sub('p', 0)} = 1$ です。`,
      `$A$ 以外にいる確率は $1 - ${sub('p', n)}$ であり、そこから $A$ へ戻る確率は $\\dfrac{1}{2}$ なので、$${sub('p', n + 1)} = \\dfrac{1}{2}(1 - ${sub('p', n)})$ です。`,
      `順に計算すると $${sub('p', 1)} = ${fracToLatex(p1)}$、$${sub('p', 2)} = ${fracToLatex(p2)}$ となり、$${sub('p', n)} = ${fracToLatex(ans)}$ です。`,
      `閉じた式 $\\dfrac{1}{3}\\left(1 + 2\\left(-\\dfrac{1}{2}\\right)^{${n}}\\right)$ とも一致します。`,
    ],
    keyFormula: `$${sub('p', n + 1)} = \\dfrac{1}{2}(1 - ${sub('p', n)})$`,
    commonMistakes: `$A$ にいるときに $A$ へ留まる遷移はないので、$${sub('p', n + 1)}$ に $${sub('p', n)}$ 自身を足してはいけません。`,
  });
}

function markovStayProb(u: Frac, v: Frac, n: number): Frac {
  let p = ONE;
  for (let i = 0; i < n; i += 1) {
    p = fracAdd(fracMul(u, p), fracMul(v, fracSub(ONE, p)));
  }
  return p;
}

function solveMarkovTwoState(): GeneratedProblem {
  const transitions: Array<{ u: Frac; v: Frac }> = [
    { u: frac(1, 2), v: frac(1, 3) },
    { u: frac(2, 3), v: frac(1, 4) },
    { u: frac(1, 3), v: frac(1, 2) },
    { u: frac(3, 4), v: frac(1, 2) },
    { u: frac(2, 5), v: frac(3, 5) },
    { u: frac(1, 4), v: frac(2, 3) },
    { u: frac(3, 5), v: frac(1, 5) },
    { u: frac(1, 2), v: frac(2, 5) },
  ];
  const { u, v } = pick(transitions);
  if (fracEq(u, v)) {
    throw new Error('遷移確率 u と v は異なる必要があります');
  }
  const n = randInt(3, 5);
  const ans = markovStayProb(u, v, n);
  verifyOpenProbability(ans);
  const p1 = markovStayProb(u, v, 1);

  return assembleInput({
    tagId: 'prob_recurrence',
    title: '2状態マルコフ連鎖',
    difficulty: 4,
    questionText: `状態 $A$ と状態 $B$ があり、最初は状態 $A$ にいます。1回ごとに、状態 $A$ からは確率 $${fracToLatex(u)}$ で状態 $A$ に留まり、状態 $B$ からは確率 $${fracToLatex(v)}$ で状態 $A$ へ移ります。$${n}$ 回後に状態 $A$ にいる確率を求めなさい。`,
    correctAnswer: answerText(ans),
    hints: [
      `$n$ 回後に $A$ にいる確率を $${sub('p', n)}$ とします。`,
      `$${sub('p', n + 1)} = ${fracToLatex(u)} ${sub('p', n)} + ${fracToLatex(v)}(1 - ${sub('p', n)})$ です。`,
      `$${sub('p', 0)} = 1$ から順に計算します。`,
    ],
    stepByStep: [
      `$${sub('p', 0)} = 1$ です。`,
      `漸化式は $${sub('p', n + 1)} = ${fracToLatex(u)} ${sub('p', n)} + ${fracToLatex(v)} \\left(1 - ${sub('p', n)}\\right)$ です。`,
      `まず $${sub('p', 1)} = ${fracToLatex(p1)}$ です。`,
      `同じ関係を繰り返すと、$${n}$ 回後の確率は $${sub('p', n)} = ${fracToLatex(ans)}$ です。`,
    ],
    keyFormula: `$${sub('p', n + 1)} = u ${sub('p', n)} + v (1 - ${sub('p', n)})$`,
    commonMistakes: `状態 $B$ から $A$ へ移る確率を $1-u$ と置くと、問題の $v$ と一致しません。2つの遷移確率は別物です。`,
  });
}

// ------------------------------------------
// 7. prob_number_condition
// ------------------------------------------

function solveSumOrProductEven(): GeneratedProblem {
  const nCards = randInt(8, 15);
  const askSumEven = pick([true, false] as const);
  const total = combBig(nCards, 2);
  const evenCount = Math.floor(nCards / 2);
  const oddCount = nCards - evenCount;

  let counted: number;
  let formulaCount: bigint;
  if (askSumEven) {
    counted = countPairs(nCards, (a, b) => (a + b) % 2 === 0);
    formulaCount = combBig(evenCount, 2) + combBig(oddCount, 2);
  } else {
    counted = countPairs(nCards, (a, b) => (a * b) % 2 === 0);
    formulaCount = total - combBig(oddCount, 2);
  }
  if (BigInt(counted) !== formulaCount) {
    throw new Error('整数条件の数え上げと公式が一致しません');
  }
  const ans = frac(formulaCount, total);
  verifyOpenProbability(ans);

  const condition = askSumEven ? `2数の和が偶数` : `2数の積が偶数`;
  const reason = askSumEven
    ? `和が偶数になるのは、2枚とも偶数または2枚とも奇数のときです。`
    : `積が偶数になる余事象は、2枚とも奇数のときです。`;

  return assembleInput({
    tagId: 'prob_number_condition',
    title: '和と積の偶奇条件',
    difficulty: 3,
    questionText: `$1$ から $${nCards}$ までの整数が1つずつ書かれたカードから、同時に2枚引きます。${condition}になる確率を求めなさい。`,
    correctAnswer: answerText(ans),
    hints: [
      `$1$ から $${nCards}$ までの偶数は $${evenCount}$ 枚、奇数は $${oddCount}$ 枚です。`,
      reason,
      `全体の取り方は $\\mathrm{C}_{${nCards}}^{2}$ です。`,
    ],
    stepByStep: [
      `カードは $${nCards}$ 枚あり、2枚の取り方は $\\mathrm{C}_{${nCards}}^{2} = ${total.toString()}$ 通りです。`,
      `偶数は $${evenCount}$ 枚、奇数は $${oddCount}$ 枚です。`,
      reason,
      `条件を満たす取り方は $${formulaCount.toString()}$ 通りなので、確率は $\\dfrac{${formulaCount.toString()}}{${total.toString()}} = ${fracToLatex(ans)}$ です。`,
    ],
    keyFormula: askSumEven
      ? `$\\dfrac{\\mathrm{C}_{${evenCount}}^{2} + \\mathrm{C}_{${oddCount}}^{2}}{\\mathrm{C}_{${nCards}}^{2}}$`
      : `$1 - \\dfrac{\\mathrm{C}_{${oddCount}}^{2}}{\\mathrm{C}_{${nCards}}^{2}}$`,
    commonMistakes: `和が偶数を「片方が偶数」と数えると、偶奇の組合せを取り違えます。積が偶数は余事象のほうが速いです。`,
  });
}

function solveProductMultipleOfThree(): GeneratedProblem {
  const nCards = randInt(9, 15);
  const total = combBig(nCards, 2);
  const multiples = Math.floor(nCards / 3);
  const nonMultiples = nCards - multiples;
  const counted = countPairs(nCards, (a, b) => (a * b) % 3 === 0);
  const byComplement = total - combBig(nonMultiples, 2);
  if (BigInt(counted) !== byComplement) {
    throw new Error('3の倍数条件の二重ループと余事象が一致しません');
  }
  const ans = frac(byComplement, total);
  verifyOpenProbability(ans);

  return assembleInput({
    tagId: 'prob_number_condition',
    title: '積が3の倍数になる確率',
    difficulty: 3,
    questionText: `$1$ から $${nCards}$ までの整数が1つずつ書かれたカードから、同時に2枚引きます。2枚のカードの数の積が $3$ の倍数になる確率を求めなさい。`,
    correctAnswer: answerText(ans),
    hints: [
      `積が $3$ の倍数になる余事象は、2枚とも $3$ の倍数ではないときです。`,
      `$1$ から $${nCards}$ までで $3$ の倍数は $${multiples}$ 枚です。`,
      `全体は $\\mathrm{C}_{${nCards}}^{2}$ です。`,
    ],
    stepByStep: [
      `2枚の取り方の総数は $\\mathrm{C}_{${nCards}}^{2} = ${total.toString()}$ 通りです。`,
      `$3$ の倍数ではないカードは $${nonMultiples}$ 枚です。`,
      `積が $3$ の倍数にならないのは2枚とも $3$ の倍数でないときで、その取り方は $\\mathrm{C}_{${nonMultiples}}^{2} = ${combBig(nonMultiples, 2).toString()}$ 通りです。`,
      `したがって求める確率は $1 - \\dfrac{${combBig(nonMultiples, 2).toString()}}{${total.toString()}} = ${fracToLatex(ans)}$ です。`,
    ],
    keyFormula: `$1 - \\dfrac{\\mathrm{C}_{${nonMultiples}}^{2}}{\\mathrm{C}_{${nCards}}^{2}}$`,
    commonMistakes: `「少なくとも1枚が3の倍数」と「ちょうど1枚が3の倍数」を混同すると、両方とも3の倍数の場合を落とします。`,
  });
}

export const PROBABILITY_SOLVERS: Record<string, (() => GeneratedProblem)[]> = {
  prob_counting_comp: [solveCountingNoAdjacentGirls, solveCountingAtLeastOneRed],
  prob_repeated_trial: [solveRepeatedExactK, solveDiceAtLeastM],
  prob_conditional: [solveBayesTwoBags, solveFactoryDefectBayes],
  prob_max_ratio: [solveMaxRatioDice, solveMaxRatioBinomial],
  prob_expectation: [solveExpectationHypergeometric, solveExpectationDicePrize],
  prob_recurrence: [solveTriangleRecurrence, solveMarkovTwoState],
  prob_number_condition: [solveSumOrProductEven, solveProductMultipleOfThree],
};
