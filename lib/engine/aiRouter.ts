// ==========================================
// Apex Suite: Math Lab - Hybrid AI Model Router
// ==========================================
// 全ての AI エンドポイント（問題生成・模試・画像解析・手書き添削・チャット等）の
// 共通ルーター。
//
// ルーティングルール:
//   指揮官（NEXT_PUBLIC_ADMIN_EMAIL）: 常に Gemini（GEMINI_API_KEYS の複数キー自動ローテーション）。
//       有料プロバイダには絶対に落とさない（API 代 0 円の維持）。
//   一般ユーザー: 商用の最安・高コスパ枠を優先。
//       OPENAI_API_KEY    → gpt-6-luna        （OPENAI_MODEL で変更可）
//       ANTHROPIC_API_KEY → claude-haiku-5.5  （ANTHROPIC_MODEL で変更可）
//       どちらも無い／失敗した場合は Gemini（複数キーローテーション）へフォールバック。
//       COMMERCIAL_AI_PROVIDER=anthropic で Anthropic を先に試せる。

import { isAdminEmail } from '@/lib/auth/developerAccess';
import { callGeminiVisionJson } from '@/lib/engine/geminiVisionCaller';
import {
  completeLlmJson,
  completeLlmText,
  describeProviderModel,
  getCommercialProviderOrder,
  hasProviderKey,
  type CompleteJsonParams,
  type LlmImagePart,
  type LlmProvider,
} from '@/lib/llm/completeJson';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export type AiProvider = LlmProvider;

export interface AiRouterParams extends CompleteJsonParams {
  /** リクエスト元ユーザーのメール。指揮官判定に使う */
  userEmail?: string | null;
}

export interface AiJsonResult {
  data: unknown;
  provider: AiProvider;
}

export interface AiTextResult {
  text: string;
  provider: AiProvider;
}

function normalizeEmail(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

/** 指揮官（NEXT_PUBLIC_ADMIN_EMAIL）なら true。 */
export function isCommanderUser(userEmail?: string | null): boolean {
  return isAdminEmail(userEmail);
}

/**
 * このユーザーに対して試すプロバイダの順番（キーが設定されているものだけ）。
 * - 指揮官: ['gemini']（キー未設定なら空）
 * - 一般: [有料（OpenAI / Anthropic）..., 'gemini']
 */
export function resolveAiProviderChain(userEmail?: string | null): AiProvider[] {
  if (isCommanderUser(userEmail)) {
    return hasProviderKey('gemini') ? ['gemini'] : [];
  }
  const chain: AiProvider[] = [...getCommercialProviderOrder()];
  if (hasProviderKey('gemini')) chain.push('gemini');
  return chain;
}

/** 最優先のプロバイダ。使えるキーが無ければ 'gemini'（呼び出し側がモックへ落とす）。 */
export function resolveAiProvider(userEmail?: string | null): AiProvider {
  return resolveAiProviderChain(userEmail)[0] ?? 'gemini';
}

export function hasRoutedProviderKey(userEmail?: string | null): boolean {
  return resolveAiProviderChain(userEmail).length > 0;
}
function firstEmail(candidates: unknown[]): string | undefined {
  for (const candidate of candidates) {
    const email = normalizeEmail(candidate);
    if (email) return email;
  }
  return undefined;
}

/**
 * セッション → ボディ → ヘッダーの順でメールを解決する。
 * いずれかが指揮官メールならそれを優先し、開発者を Gemini 永久固定する。
 */
export async function resolveRouterUserEmail(
  request: Request,
  bodyEmail?: unknown
): Promise<string | undefined> {
  const headerEmail = request.headers.get('x-user-email');
  const queryEmail = (() => {
    try {
      return new URL(request.url).searchParams.get('userEmail');
    } catch {
      return null;
    }
  })();

  let sessionEmail = '';
  try {
    const supabase = await createSupabaseServerClient();
    if (supabase) {
      const { data } = await supabase.auth.getUser();
      sessionEmail = data.user?.email ?? '';
    }
  } catch (error) {
    console.warn('[aiRouter] セッションメールの取得をスキップしました', error);
  }

  const candidates = [sessionEmail, bodyEmail, headerEmail, queryEmail];
  for (const candidate of candidates) {
    const email = normalizeEmail(candidate);
    if (isAdminEmail(email)) return email;
  }
  return firstEmail(candidates);
}

function logRoute(chain: AiProvider[], userEmail?: string | null): void {
  const label = chain.map((provider) => describeProviderModel(provider)).join(' → ') || '利用可能なキーなし';
  console.info(
    `[aiRouter] ${label} を使用します` + (isCommanderUser(userEmail) ? '（指揮官アカウント: Gemini 固定）' : '')
  );
}

function withForcedProvider(params: AiRouterParams, provider: AiProvider): CompleteJsonParams {
  return {
    ...params,
    forceProvider: provider,
    geminiOnly: provider === 'gemini',
  };
}

/** JSON 応答。指揮官は Gemini のみ。一般ユーザーは 有料 → Gemini の順に試す。 */
export async function routeLlmJson(params: AiRouterParams): Promise<AiJsonResult | null> {
  const chain = resolveAiProviderChain(params.userEmail);
  logRoute(chain, params.userEmail);

  for (const provider of chain) {
    const data = await completeLlmJson(withForcedProvider(params, provider));
    if (data !== null) return { data, provider };
  }
  return null;
}

/** テキスト応答。指揮官は Gemini のみ。一般ユーザーは 有料 → Gemini の順に試す。 */
export async function routeLlmText(params: AiRouterParams): Promise<AiTextResult | null> {
  const chain = resolveAiProviderChain(params.userEmail);
  logRoute(chain, params.userEmail);

  for (const provider of chain) {
    const text = await completeLlmText(withForcedProvider(params, provider));
    if (text) return { text, provider };
  }
  return null;
}

/** 有料プロバイダで画像を読むときの待ち時間。失敗しても Gemini に 55 秒残すため短めにする */
const PAID_VISION_TIMEOUT_MS = 30_000;

/**
 * 画像解析・手書き添削用。一般ユーザーは有料プロバイダ（gpt-6-luna / claude-haiku-5.5）で読み、
 * 失敗したら Gemini 3 世代（複数キー × 全モデルの 429 自動フォールバック）へ。指揮官は Gemini のみ。
 * 全プロバイダが失敗した場合は最後のエラーを throw する（既存の Vision ルートと同じ挙動）。
 */
export async function routeLlmVisionJson(params: {
  systemPrompt: string;
  userPrompt: string;
  image: LlmImagePart;
  temperature?: number;
  timeoutMs?: number;
  userEmail?: string | null;
}): Promise<unknown> {
  const chain = resolveAiProviderChain(params.userEmail);
  logRoute(chain, params.userEmail);
  if (chain.length === 0) {
    throw new Error('AI の API キー（GEMINI_API_KEYS / OPENAI_API_KEY / ANTHROPIC_API_KEY）が設定されていません');
  }

  let lastError: unknown = null;
  for (const provider of chain) {
    if (provider === 'gemini') {
      try {
        return await callGeminiVisionJson({
          systemPrompt: params.systemPrompt,
          userPrompt: params.userPrompt,
          image: params.image,
          temperature: params.temperature,
          timeoutMs: params.timeoutMs,
        });
      } catch (error) {
        lastError = error;
        continue;
      }
    }

    const data = await completeLlmJson({
      systemPrompt: params.systemPrompt,
      userPrompt: params.userPrompt,
      image: params.image,
      temperature: params.temperature ?? 0.2,
      forceProvider: provider,
      timeoutMs: Math.min(params.timeoutMs ?? PAID_VISION_TIMEOUT_MS, PAID_VISION_TIMEOUT_MS),
    });
    if (data !== null && typeof data === 'object') return data;
    lastError = new Error(`${describeProviderModel(provider)} で画像を解析できませんでした`);
  }

  throw lastError instanceof Error ? lastError : new Error('AI 解析サーバーとの通信に失敗しました');
}
export function extractModelTextReply(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';

  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced?.[1]?.trim() ?? trimmed;

  try {
    const parsed = JSON.parse(candidate) as unknown;
    if (parsed && typeof parsed === 'object') {
      const source = parsed as Record<string, unknown>;
      for (const key of ['reply', 'advice', 'message', 'text', 'answer']) {
        const value = source[key];
        if (typeof value === 'string' && value.trim()) return value.trim();
      }
    }
  } catch {
    // プレーンテキストのまま返す
  }

  return candidate;
}
