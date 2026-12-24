// ==========================================
// Apex Suite: Math Lab - Solution Chat Mock
// ==========================================
// GEMINI_API_KEY 未設定・タイムアウト時のみ使う短いフォールバック。

import type { GeneratedProblem } from '@/types/mathLab';

export function buildChatSolutionMockReply(userMessage: string, problem: GeneratedProblem): string {
  const message = userMessage.toLowerCase();
  const trap = problem.explanation.commonMistakes || '定義域・符号・場合分けの漏れ';

  if (message.includes('別解') || message.includes('他の解き方') || message.includes('違う方法')) {
    return (
      `結論: 別解の骨格は成立し得ますが、「${trap}」が反例になり得ます。` +
      '同じ結論になるか、境界の値で一度検算してから答案に記載してください。'
    );
  }
  if (message.includes('公式') || message.includes('formula')) {
    return `結論: 中核は ${problem.explanation.keyFormula || '問題条件に合う公式'} です。適用条件を先に明示してから代入してください。`;
  }
  if (message.includes('わからない') || message.includes('ヒント') || message.includes('分からない')) {
    return `${problem.hints[0]} そのうえで、答えだけでなく変形の根拠が条件内で成り立つかを確認してください。`;
  }

  return (
    `結論: 提示の方針で進めて構いませんが、「${trap}」の点で論理の飛躍がないか確認してください。` +
    '各変形で仮定した条件が維持されているかを逐行で見直してください。'
  );
}