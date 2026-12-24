// ==========================================
// Apex Suite: Math Lab - Solution Chat API
// ==========================================
// 別解壁打ち。ハイブリッドAIルーター経由（指揮官は Gemini 永久固定）。
// 未設定・タイムアウト時のみローカル短文へフォールバック。

import { NextResponse } from 'next/server';
import type { GeneratedProblem } from '@/types/mathLab';
import { resolveRouterUserEmail, routeLlmJson } from '@/lib/engine/aiRouter';
import { buildChatSolutionMockReply } from '@/lib/mock/chatSolutionMock';

export const maxDuration = 30;

interface ChatTurn {
  role: 'user' | 'ai';
  content: string;
}

function readString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function parseHistory(raw: unknown): ChatTurn[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item): ChatTurn | null => {
      if (!item || typeof item !== 'object') return null;
      const source = item as Record<string, unknown>;
      const role = source.role === 'ai' || source.role === 'user' ? source.role : null;
      const content = readString(source.content);
      if (!role || !content) return null;
      return { role, content };
    })
    .filter((item): item is ChatTurn => item !== null)
    .slice(-8);
}

function parseProblem(raw: unknown): GeneratedProblem | null {
  if (!raw || typeof raw !== 'object') return null;
  const source = raw as Record<string, unknown>;
  const title = readString(source.title);
  const questionText = readString(source.questionText);
  if (!title || !questionText) return null;

  const explanation =
    source.explanation && typeof source.explanation === 'object'
      ? (source.explanation as Record<string, unknown>)
      : {};
  const hintsRaw = Array.isArray(source.hints)
    ? source.hints.filter((item): item is string => typeof item === 'string')
    : [];
  const steps = Array.isArray(explanation.stepByStep)
    ? explanation.stepByStep.filter((item): item is string => typeof item === 'string')
    : [];

  return {
    id: readString(source.id) || 'chat-problem',
    subject:
      source.subject === 'physics' || source.subject === 'chemistry' ? source.subject : 'math',
    unit: readString(source.unit) || '総合',
    title,
    difficulty: typeof source.difficulty === 'number' ? source.difficulty : 3,
    format: source.format === 'choice' || source.format === 'descriptive' ? source.format : 'input',
    questionText,
    visualType: 'none',
    visualConfig: { type: 'none', params: {} },
    correctAnswer:
      typeof source.correctAnswer === 'string' || typeof source.correctAnswer === 'number'
        ? source.correctAnswer
        : '',
    hints: [hintsRaw[0] ?? '', hintsRaw[1] ?? '', hintsRaw[2] ?? ''],
    explanation: {
      stepByStep: steps,
      keyFormula: typeof explanation.keyFormula === 'string' ? explanation.keyFormula : '',
      commonMistakes: typeof explanation.commonMistakes === 'string' ? explanation.commonMistakes : '',
    },
  };
}

function extractReply(parsed: unknown): string | null {
  if (!parsed || typeof parsed !== 'object') return null;
  const source = parsed as Record<string, unknown>;
  const reply = readString(source.reply) || readString(source.advice) || readString(source.message);
  return reply.length > 0 ? reply : null;
}

export async function POST(request: Request): Promise<Response> {
  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }

  const message = readString(body.message);
  const problem = parseProblem(body.problem);
  const history = parseHistory(body.history);
  const userEmail = await resolveRouterUserEmail(request, body.userEmail);

  if (!message || !problem) {
    return NextResponse.json({ error: 'メッセージと問題コンテキストが必要です。' }, { status: 400 });
  }

  const systemPrompt =
    'あなたは高校理数専用の論理的解説エンジンです。挨拶・励まし・雑談・一人称（先生・私等）・タメ口（〜だよね・〜だよ・ごめんね）・独り言（あれれ？・おっと・確認し直す等）・『算数』という表現はすべて禁止。必ず簡潔なです/ます調を用い、結論から先に最小限の行数で回答してください。数式はすべて厳密に $...$ / $$...$$ で囲むこと。問題データの正解が誤っていると判明した場合は、独り言を挟まず『提示された正答データに誤りがあります。正しい解は ○○ です。』と即座に訂正してください。' +
    '出力はJSONのみ。キーは reply のみ。reply は上記の口調で、別解の可否と直すべき一点を結論から述べる。';

  const userPrompt = JSON.stringify({
    userMessage: message,
    recentHistory: history,
    problem: {
      title: problem.title,
      unit: problem.unit,
      subject: problem.subject,
      difficulty: problem.difficulty,
      questionText: problem.questionText,
      keyFormula: problem.explanation?.keyFormula,
      stepByStep: problem.explanation?.stepByStep,
      commonMistakes: problem.explanation?.commonMistakes,
      hints: problem.hints,
      correctAnswer: problem.correctAnswer,
    },
    outputSchema: { reply: 'string (max 3 sentences, Japanese)' },
  });

  try {
    const routed = await routeLlmJson({
      systemPrompt,
      userPrompt,
      userEmail,
      temperature: 0.35,
      timeoutMs: 18000,
      maxGeminiAttempts: 3,
    });
    const reply = extractReply(routed?.data);
    if (reply) {
      return NextResponse.json({ reply, source: routed?.provider ?? 'gemini' });
    }
  } catch (error) {
    console.error('[chat-solution] AI 呼び出しに失敗', error);
  }

  return NextResponse.json({
    reply: buildChatSolutionMockReply(message, problem),
    source: 'fallback',
  });
}
