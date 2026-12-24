// ==========================================
// Apex Suite: Math Lab - 再利用する calcLogicJS 断片
// ==========================================
// $x=\dfrac{\sqrt{a}+\sqrt{b}}{\sqrt{a}-\sqrt{b}}$ 型の $x^2+y^2$ を厳密に計算する本体。

/** Function 本体として `new Function('vars', …)` に埋め込む IIFE 風ブロック（return まで含む） */
export const SYMMETRIC_RATIONALIZATION_CALC = `
let a = vars.a, b = vars.b;
if (a < b) { const t = a; a = b; b = t; }
if (a === b) a = b + 1;
const den = a - b;
const sumNum = 2 * (a + b);
const num = sumNum * sumNum - 2 * den * den;
const den2 = den * den;
function __gcd(x, y) {
  x = Math.abs(x);
  y = Math.abs(y);
  while (y) { const t = y; y = x % y; x = t; }
  return x || 1;
}
const g = __gcd(num, den2);
const n = num / g;
const d = den2 / g;
const answer = d === 1 ? String(n) : n + '/' + d;
const sumDisp = den === 1 ? String(sumNum) : sumNum + '/' + den;
return {
  vars: { a, b },
  correctAnswer: answer,
  explanationSteps: [
    '分母を有理化すると $xy = 1$（$x$ と $y$ は互いに逆数）。',
    '$x+y = \\\\dfrac{2(' + a + '+' + b + ')}{' + a + '-' + b + '} = ' + sumDisp + '$。',
    '$x+y = ' + sumDisp + ',\\\\ xy = 1 \\\\Rightarrow x^2+y^2 = ' + sumDisp + '^2 - 2 = ' + answer + '$。',
  ],
};
`.trim();