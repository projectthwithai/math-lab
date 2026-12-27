// ==========================================
// Apex Suite: Math Lab - /drill 1問生成 API（3単元・20タグ・ゼロプロンプト）
// ==========================================
// ユーザー自由記述プロンプトは受け付けない。tagId のみで出題を決定する。

import { NextResponse } from 'next/server';
import type { GeneratedProblem, ProblemFormat } from '@/types/mathLab';
import { DRILL_TAG_MAP } from '@/lib/drill/drillConfig';
import { hasRoutedProviderKey, resolveRouterUserEmail, routeLlmJson } from '@/lib/engine/aiRouter';
import { regenerateProblemLocally } from '@/lib/engine/localRegenerator';
import { hasUsableCorrectAnswer, stringifyCorrectAnswer } from '@/lib/engine/correctAnswer';
import { parseLlmJsonObject } from '@/lib/llm/parseLlmJson';
import { cleanGeneratedProblem } from '@/lib/utils/mathFormatter';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' };

const PUBLIC_ERROR = '問題生成に失敗しました。再試行してください。';

const DRILL_SYSTEM_PROMPT = [
  'あなたは高校数学（確率・数列・指数対数）の入試問題作成エンジンです。',
  '【難易度】共通テスト〜標準的な国公立大学入試レベル。1行暗算・中学レベルの簡単すぎる問題は禁止。',
  '【出題形式】テキストとLaTeX数式のみ。図形・グラフ・SVG・表の描画前提の問題は禁止。visualType は常に none 相当。',
  '整数・簡潔な分数・短い単一式で答えやすい場合のみ format を input とする。',
  '複雑な文字式・複数項の式・数学的帰納法・論証が絡む場合は必ず format を choice とし、数学的に意味の通る4択（重複なし）とする。',
  'correctAnswer は choices のうち1つと完全一致させる。無意味な数値ダミーや「述べよ」「証明せよ」と書いて数値選択させる矛盾は禁止。',
  '【正答ミス防止】JSON では verificationCalc を correctAnswer の直前に必須で書き、問題文の数値を使った検算を完了してから correctAnswer を確定する。',
  '【数式】すべての数式・変数を $...$ / $$...$$ で囲む。2桁以上の添字・指数は波括弧（S_{14}, a_{n+1}）。JSON 内のバックスラッシュは正しくエスケープする。',
  '【解説】挨拶・励まし・タメ口・一人称・独り言・絵文字は禁止。簡潔なです/ます調で結論と各ステップの根拠のみ、最小行数。',
  '【templateConfig】変数の単純な線形・多項式だけを {{var}} と calcLogicJS（sum=a+b 等を明示計算）で安全に再生成できる場合のみ出力。曖昧な文章題・choice の複雑問では templateConfig を null または省略。',
  '出力は JSON オブジェクト1つのみ。余計な説明文は付けない。',
].join('\n');

type DrillRequestBody = {
  tagId: string;
  userEmail?: string;
  excludeQuestion?: string;
};

function readString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function parseRequestBody(raw: unknown): DrillRequestBody | null {
  if (!raw || typeof raw !== 'object') return null;
  const source = raw as Record<string, unknown>;
  const tagId = readString(source.tagId);
  if (!tagId) return null;
  return {
    tagId,
    userEmail: readString(source.userEmail) || undefined,
    excludeQuestion: readString(source.excludeQuestion) || undefined,
  };
}

function normalizeLlmRecord(data: unknown): Record<string, unknown> | null {
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    return data as Record<string, unknown>;
  }
  if (typeof data === 'string') {
    const parsed = parseLlmJsonObject(data);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  }
  return null;
}

function readHints(raw: unknown): [string, string, string] {
  if (!Array.isArray(raw)) return ['条件を整理する。', '使う公式を特定する。', '最後に検算する。'];
  const strings = raw.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
  return [strings[0] ?? '条件を整理する。', strings[1] ?? '使う公式を特定する。', strings[2] ?? '最後に検算する。'];
}

function readStepByStep(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
}

function isProblemFormat(value: unknown): value is ProblemFormat {
  return value === 'input' || value === 'choice' || value === 'descriptive';
}

function choiceContainsAnswer(choices: string[], correct: string): boolean {
  const normalized = correct.trim();
  return choices.some((choice) => choice.trim() === normalized);
}

function readTemplateConfig(
  raw: unknown
): GeneratedProblem['templateConfig'] | undefined {
  if (raw === null || raw === undefined) return undefined;
  if (!raw || typeof raw !== 'object') return undefined;
  const source = raw as Record<string, unknown>;
  const variables = source.variables;
  const templateText = readString(source.templateText);
  const calcLogicJS = readString(source.calcLogicJS);
  if (!variables || typeof variables !== 'object' || !templateText || !calcLogicJS) return undefined;
  return {
    variables: variables as NonNullable<GeneratedProblem['templateConfig']>['variables'],
    templateText,
    calcLogicJS,
  };
}

function buildUserPrompt(tag: (typeof DRILL_TAG_MAP)[string], excludeQuestion?: string): string {
  const forceChoice = tag.id === 'seq_induction';
  return JSON.stringify({
    tag: {
      id: tag.id,
      unit: tag.unit,
      unitLabel: tag.unitLabel,
      label: tag.label,
      description: tag.description,
    },
    excludeQuestion: excludeQuestion || null,
    rules: {
      forceFormatChoice: forceChoice,
      avoidDuplicateOfExcludeQuestion: Boolean(excludeQuestion),
    },
    outputSchema: {
      verificationCalc: 'string（correctAnswer 確定前の必須検算。問題文の数値を使用）',
      title: 'string（短い題名）',
      unit: `string（${tag.unitLabel}）`,
      format: forceChoice ? 'choice' : 'input | choice',
      questionText: 'string（完成問題文。$...$ 必須）',
      correctAnswer: 'string | number',
      choices: 'format=choice のとき必須・4件・重複なし',
      hints: '[string, string, string]',
      explanation: {
        stepByStep: 'string[]',
        keyFormula: 'string（$...$）',
        commonMistakes: 'string',
      },
      templateConfig:
        'null | { variables, templateText, calcLogicJS }（安全な数値替えのみ。不要なら null）',
    },
  });
}

function validationError(reason: string): NextResponse {
  console.error('[drill/generate] 不正な LLM 出力:', reason);
  return NextResponse.json({ error: PUBLIC_ERROR }, { status: 502, headers: NO_STORE_HEADERS });
}

function serverError(cause: unknown): NextResponse {
  console.error('[drill/generate] 問題生成に失敗しました', cause);
  return NextResponse.json({ error: PUBLIC_ERROR }, { status: 500, headers: NO_STORE_HEADERS });
}

function toGeneratedProblem(
  tagId: string,
  tag: (typeof DRILL_TAG_MAP)[string],
  record: Record<string, unknown>
): { problem: GeneratedProblem; verificationCalc: string } | null {
  const verificationCalc = readString(record.verificationCalc);
  if (!verificationCalc) return null;

  const questionText = readString(record.questionText);
  if (!questionText) return null;

  const formatRaw = record.format;
  let format: ProblemFormat = isProblemFormat(formatRaw) ? formatRaw : 'input';
  if (tagId === 'seq_induction') format = 'choice';
  if (format === 'descriptive') format = 'choice';
  if (format !== 'input' && format !== 'choice') format = 'input';

  const explanation =
    record.explanation && typeof record.explanation === 'object'
      ? (record.explanation as Record<string, unknown>)
      : {};

  let correctAnswer: string | number = '';
  if (typeof record.correctAnswer === 'number' && Number.isFinite(record.correctAnswer)) {
    correctAnswer = record.correctAnswer;
  } else if (typeof record.correctAnswer === 'string') {
    correctAnswer = record.correctAnswer.trim();
  }
  if (!hasUsableCorrectAnswer(correctAnswer)) return null;

  let choices: string[] | undefined;
  if (format === 'choice') {
    const rawChoices = Array.isArray(record.choices)
      ? record.choices.filter((item): item is string => typeof item === 'string')
      : [];
    const unique = [...new Set(rawChoices.map((c) => c.trim()).filter(Boolean))];
    if (unique.length < 4) return null;
    choices = unique.slice(0, 4);
    if (!choiceContainsAnswer(choices, stringifyCorrectAnswer(correctAnswer))) return null;
  }

  let templateConfig =
    readTemplateConfig(record.templateConfig) ??
    (readString(record.templateText) && readString(record.calcLogicJS) && record.variables
      ? readTemplateConfig({
          variables: record.variables,
          templateText: record.templateText,
          calcLogicJS: record.calcLogicJS,
        })
      : undefined);

  let base: GeneratedProblem = {
    id: `drill-${tagId}-${Date.now()}-${Math.floor(Math.random() * 100000)}`,
    patternId: tagId,
    subject: 'math',
    unit: readString(record.unit) || tag.unitLabel,
    title: readString(record.title) || tag.label,
    difficulty: 3,
    format,
    questionText,
    visualType: 'none',
    visualConfig: { type: 'none', params: {} },
    correctAnswer,
    choices,
    hints: readHints(record.hints),
    explanation: {
      stepByStep: readStepByStep(explanation.stepByStep),
      keyFormula: readString(explanation.keyFormula),
      commonMistakes: readString(explanation.commonMistakes),
    },
    templateConfig: format === 'choice' ? undefined : templateConfig,
  };

  if (base.templateConfig) {
    try {
      base = regenerateProblemLocally({
        ...base,
        questionText: base.templateConfig.templateText,
      });
    } catch (error) {
      console.error('[drill/generate] templateConfig 評価失敗', error);
      base = { ...base, templateConfig: undefined, questionText };
    }
  }

  if (!readString(base.questionText)) return null;
  if (!hasUsableCorrectAnswer(base.correctAnswer)) return null;
  if (base.format === 'choice') {
    const finalChoices = base.choices ?? [];
    if (finalChoices.length < 4) return null;
    if (!choiceContainsAnswer(finalChoices, stringifyCorrectAnswer(base.correctAnswer))) return null;
  }

  return {
    problem: cleanGeneratedProblem({ ...base, visualType: 'none', visualConfig: { type: 'none', params: {} } }),
    verificationCalc,
  };
}

export async function POST(request: Request): Promise<Response> {
  let bodyRaw: unknown;
  try {
    bodyRaw = await request.json();
  } catch {
    return NextResponse.json({ error: 'tagId が必要です。' }, { status: 400, headers: NO_STORE_HEADERS });
  }

  const body = parseRequestBody(bodyRaw);
  if (!body) {
    return NextResponse.json({ error: 'tagId が必要です。' }, { status: 400, headers: NO_STORE_HEADERS });
  }

  const tag = DRILL_TAG_MAP[body.tagId];
  if (!tag) {
    return NextResponse.json(
      { error: '指定されたタグは /drill の対象外です。' },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const userEmail = await resolveRouterUserEmail(request, body.userEmail);
  if (!hasRoutedProviderKey(userEmail)) {
    return serverError(new Error('利用可能な LLM キーがありません'));
  }

  try {
    const routed = await routeLlmJson({
      systemPrompt: DRILL_SYSTEM_PROMPT,
      userPrompt: buildUserPrompt(tag, body.excludeQuestion),
      userEmail,
      temperature: 0.35,
      timeoutMs: 22000,
      maxGeminiAttempts: 3,
    });

    if (!routed?.data) {
      return validationError('LLM が空の応答を返しました');
    }

    const record = normalizeLlmRecord(routed.data);
    if (!record) {
      return validationError('JSON のパースに失敗しました');
    }

    const built = toGeneratedProblem(body.tagId, tag, record);
    if (!built) {
      return validationError('必須フィールドまたは選択肢の整合性が不足しています');
    }

    return NextResponse.json(
      {
        tagId: body.tagId,
        verificationCalc: built.verificationCalc,
        verified: true,
        problem: built.problem,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    return serverError(error);
  }
}