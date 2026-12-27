// ==========================================
// Apex Suite: Math Lab - /drill 1問ピンポイント深掘り解説チャット API
// ==========================================
// 現在の1問に限定した解説のみ。モック・定型文へのフォールバックはしない。

import { NextResponse } from 'next/server';
import { DRILL_TAG_MAP } from '@/lib/drill/drillConfig';
import {
  extractModelTextReply,
  hasRoutedProviderKey,
  resolveRouterUserEmail,
  routeLlmText,
} from '@/lib/engine/aiRouter';
import { cleanLatexFormula } from '@/lib/utils/mathFormatter';

export const maxDuration = 30;
export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' };

const PUBLIC_ERROR = '回答の取得に失敗しました。再試行してください。';

const MAX_QUESTION_CHARS = 500;
const MAX_HISTORY_TURNS = 6;
const MAX_HISTORY_TURN_CHARS = 500;

const DRILL_EXPLAIN_SYSTEM_PROMPT = [
  'あなたは高校数学（確率・数列・指数対数）の論理的解説エンジンです。挨拶・励まし・雑談・一人称（先生・私など）・タメ口（〜だよね・〜だよ・ごめんね等）・独り言（あれれ？・おっと・確認し直す等）・『算数』という表現・絵文字はすべて禁止します。',
  '必ず簡潔なです/ます調を用い、結論から先に最小限の行数（原則3〜6行以内。式変形の詳細を求められた場合のみ必要最小限のステップを追加）で回答してください。',
  'すべての数式・変数は厳密に $...$ または $$...$$ で囲み、2桁以上の添字・指数は波括弧（例: S_{14}, a_{n+1}）を使ってください。',
  '回答前に内部で検算を行い、提示された正答データに数学的誤りがある場合は、独り言を挟まず『提示された正答データに誤りがあります。正しい解は ○○ です。』と即座に訂正してください。',
  '現在の1問に直接関係のない話題には『この問題の解説のみに対応しています。』と1行で返してください。',
].join('\n');

type HistoryTurn = { role: 'user' | 'assistant'; content: string };

function readString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function readAnswer(value: unknown): string {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return readString(value);
}

function parseStepByStep(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
}

function parseHistory(raw: unknown): HistoryTurn[] {
  if (!Array.isArray(raw)) return [];
  const turns: HistoryTurn[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const source = item as Record<string, unknown>;
    const role = source.role === 'user' || source.role === 'assistant' ? source.role : null;
    const content = readString(source.content).slice(0, MAX_HISTORY_TURN_CHARS);
    if (!role || !content) continue;
    turns.push({ role, content });
  }
  return turns.slice(-MAX_HISTORY_TURNS);
}

function badRequest(message: string): NextResponse {
  return NextResponse.json({ error: message }, { status: 400, headers: NO_STORE_HEADERS });
}

function failResponse(status: 500 | 502, cause: unknown): NextResponse {
  console.error('[drill/explain-chat] 回答の取得に失敗しました', cause);
  return NextResponse.json({ error: PUBLIC_ERROR }, { status, headers: NO_STORE_HEADERS });
}

export async function POST(request: Request): Promise<Response> {
  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return badRequest('問題文と質問テキストが必要です。');
  }

  const questionText = readString(body.questionText);
  const question = readString(body.question);
  if (!questionText || !question) {
    return badRequest('問題文と質問テキストが必要です。');
  }
  if (question.length > MAX_QUESTION_CHARS) {
    return badRequest('質問は500文字以内にしてください。');
  }

  const tagId = readString(body.tagId);
  const tag = tagId ? DRILL_TAG_MAP[tagId] : undefined;
  const userAnswer = readAnswer(body.userAnswer);
  const correctAnswer = readAnswer(body.correctAnswer);
  const stepByStep = parseStepByStep(body.stepByStep);
  const history = parseHistory(body.history);
  const userEmail = await resolveRouterUserEmail(request, body.userEmail);

  if (!hasRoutedProviderKey(userEmail)) {
    return failResponse(500, new Error('利用可能な LLM キーがありません'));
  }

  const userPrompt = [
    '以下のコンテキストだけを使い、質問に答えてください。',
    '結論を先に、必要最小限の行数で書いてください。数式は $...$ または $$...$$ で囲んでください。',
    '',
    tag ? `【出題タグ】${tag.unitLabel} / ${tag.label}（${tag.description}）` : '',
    `【問題文】\n${questionText}`,
    `【学習者の解答】\n${userAnswer || '（未入力）'}`,
    `【提示された正答】\n${correctAnswer || '（未記載）'}`,
    `【解説ステップ】\n${stepByStep.map((step, index) => `${index + 1}. ${step}`).join('\n') || '（なし）'}`,
    history.length > 0
      ? `【直前のやり取り】\n${history.map((turn) => `${turn.role === 'user' ? '学習者' : '解説'}: ${turn.content}`).join('\n')}`
      : '',
    `【質問】\n${question}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  try {
    const routed = await routeLlmText({
      systemPrompt: DRILL_EXPLAIN_SYSTEM_PROMPT,
      userPrompt,
      userEmail,
      temperature: 0.35,
      timeoutMs: 18000,
      maxGeminiAttempts: 3,
    });
    const rawReply = routed ? extractModelTextReply(routed.text) : '';
    const reply = cleanLatexFormula(rawReply).trim();
    if (!reply) {
      return failResponse(502, new Error('LLM が空の応答を返しました'));
    }
    return NextResponse.json({ reply }, { status: 200, headers: NO_STORE_HEADERS });
  } catch (error) {
    return failResponse(500, error);
  }
}