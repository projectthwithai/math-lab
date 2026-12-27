// ==========================================
// Apex Suite: Math Lab - /drill 解説チャット API
// ==========================================
// モック・定型文へのフォールバックはしない。

import { NextResponse } from 'next/server';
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

  const userAnswer = readAnswer(body.userAnswer);
  const correctAnswer = readAnswer(body.correctAnswer);
  const stepByStep = parseStepByStep(body.stepByStep);
  const history = parseHistory(body.history);
  const userEmail = await resolveRouterUserEmail(request, body.userEmail);

  if (!hasRoutedProviderKey(userEmail)) {
    return failResponse(500, new Error('利用可能な LLM キーがありません'));
  }

  const userPrompt = [
    `【問題文】\n${questionText}`,
    userAnswer ? `【学習者の解答】\n${userAnswer}` : '',
    correctAnswer ? `【正答】\n${correctAnswer}` : '',
    stepByStep.length > 0
      ? `【解説ステップ】\n${stepByStep.map((step, index) => `${index + 1}. ${step}`).join('\n')}`
      : '',
    history.length > 0
      ? `【直前のやり取り】\n${history.map((turn) => `${turn.role === 'user' ? 'user' : 'assistant'}: ${turn.content}`).join('\n')}`
      : '',
    `【質問】\n${question}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  try {
    const routed = await routeLlmText({
      systemPrompt: '',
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
