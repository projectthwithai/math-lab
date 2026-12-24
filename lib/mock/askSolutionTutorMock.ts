// ==========================================
// Apex Suite: Math Lab - Post-solve tutor mock
// ==========================================
// API キー未設定・タイムアウト時のみ使う、解説コンテキスト付きの短い助言。

export interface AskSolutionTutorMockParams {
  userQuestion: string;
  questionText: string;
  userAnswer: string;
  correctAnswer: string;
  stepByStep: string[];
  customNote?: string;
}

export function buildAskSolutionTutorMockReply(params: AskSolutionTutorMockParams): string {
  const question = params.userQuestion.trim();
  const firstStep = params.stepByStep.find((step) => step.trim()) ?? '公式解説の最初の変形';
  const answer = String(params.correctAnswer || '').trim() || '解説の最終結果';
  const note = params.customNote?.trim() ?? '';

  if (question.includes('解法メモ') || question.includes('考え方で合って')) {
    if (!note) {
      return '自分流のメモを入力したうえで再度お尋ねください。公式解説の骨格を1行で書くと検証しやすくなります。';
    }
    return (
      `結論: メモの方向は公式解説の「${firstStep}」と整合しています。` +
      '類題でも同じ手順が使えるか、適用条件を一文足すか、符号・定義域を確認してください。'
    );
  }

  if (question.includes('別解') || question.includes('他の解') || question.includes('違う方法')) {
    return (
      `結論: まず公式解説の「${firstStep}」を踏まえてください。` +
      `別経路でも最終答え $${answer}$ に一致するか、境界値で検算してください。`
    );
  }

  if (question.includes('分かりやすく') || question.includes('わかりやすく') || question.includes('もっと')) {
    return (
      `結論: ${firstStep} から順に追ってください。` +
      '各変形で使った条件が問題文の仮定の範囲内であることを確認してください。'
    );
  }

  if (question.includes('変形')) {
    return `結論: 「${firstStep}」が該当する変形です。${firstStep} の直後に、同値変形の根拠を1行で補足してください。`;
  }

  return (
    `結論: 正答は $${answer}$ です。` +
    `公式解説では「${firstStep}」から進めます。不明点は該当行を指定して再度質問してください。`
  );
}