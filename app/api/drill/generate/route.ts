// ==========================================
// Apex Suite: Math Lab - /drill 1問生成 API（3単元・20タグ・決定論ソルバー）
// ==========================================
// ユーザー自由記述プロンプトは受け付けない。tagId のみで出題を決定する。
// 問題生成はローカルの BigInt ソルバーのみを使い、LLM API は呼ばない。

import { NextResponse } from 'next/server';
import { DRILL_TAG_MAP } from '@/lib/drill/drillConfig';
import { generateVerifiedDrillProblem } from '@/lib/drill/solvers';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' };

const PUBLIC_ERROR = '問題生成に失敗しました。再試行してください。';
const VERIFICATION_CALC = 'deterministic-bigint-solver';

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

function serverError(cause: unknown): NextResponse {
  console.error('[drill/generate] 問題生成に失敗しました', cause);
  return NextResponse.json({ error: PUBLIC_ERROR }, { status: 500, headers: NO_STORE_HEADERS });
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

  try {
    const problem = generateVerifiedDrillProblem(body.tagId, body.excludeQuestion);
    return NextResponse.json(
      {
        tagId: body.tagId,
        verificationCalc: VERIFICATION_CALC,
        verified: true,
        problem,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    return serverError(error);
  }
}
