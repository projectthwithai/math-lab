// ==========================================
// Apex Suite: Math Lab - LLM JSON / text completion
// ==========================================
// 低レベル呼び出し。プロバイダ選択は `lib/engine/aiRouter.ts` が行う。
//
// - Gemini  : 開発テスト用（無料枠）。GEMINI_API_KEYS の複数キーを 429 で自動ローテーションし、
//             全キーが上限ならフォールバックモデルへ切り替える。
// - OpenAI  : 商用の最安・高コスパ枠。既定 `gpt-6-luna`（OPENAI_MODEL で変更可）。
// - Anthropic: 商用の最安・高コスパ枠。既定 `claude-haiku-5.5`（ANTHROPIC_MODEL で変更可）。

import { parseLlmJsonObject } from '@/lib/llm/parseLlmJson';
import { callGeminiVisionJson } from '@/lib/engine/geminiVisionCaller';
import {
  getGeminiApiKey,
  getGeminiApiKeys,
  hasGeminiApiKey,
  isGeminiKeyRejected,
  isGeminiQuotaExceeded,
  runGeminiKeyRotation,
  type GeminiAttemptResult,
} from '@/lib/llm/geminiKeys';

export { getGeminiApiKey, hasGeminiApiKey };

export interface LlmImagePart {
  mimeType: string;
  base64: string;
}

export type LlmProvider = 'gemini' | 'openai' | 'anthropic';

export interface CompleteJsonParams {
  systemPrompt: string;
  userPrompt: string;
  image?: LlmImagePart;
  temperature?: number;
  /** true のとき有料プロバイダへ落とさず Gemini のみ */
  geminiOnly?: boolean;
  /** ルーター指定。そのプロバイダのみを呼ぶ */
  forceProvider?: LlmProvider;
  /** 1リクエストあたりの待ち時間（ms） */
  timeoutMs?: number;
  /** 試す Gemini モデル数の上限 */
  maxGeminiAttempts?: number;
}

// ---- モデル設定 ----

/** Gemini のフォールバック順。先頭が最優先（gemini-3.8-flash → gemini-3.5-flash-lite → …） */
const GEMINI_MODEL_CANDIDATES = [
  'gemini-3.8-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-flash-latest',
  'gemini-2.5-flash',
  'gemini-3.5-flash',
  'gemini-2.5-flash-lite',
];

export const DEFAULT_OPENAI_MODEL = 'gpt-6-luna';
export const DEFAULT_ANTHROPIC_MODEL = 'claude-haiku-5.5';
const ANTHROPIC_API_VERSION = '2023-06-01';
const ANTHROPIC_MAX_TOKENS = 4096;

let cachedGeminiModel: string | null | undefined;

export function getOpenAiApiKey(): string | undefined {
  const key = process.env.OPENAI_API_KEY?.trim();
  return key || undefined;
}

export function getAnthropicApiKey(): string | undefined {
  const key = process.env.ANTHROPIC_API_KEY?.trim();
  return key || undefined;
}

export function getOpenAiModel(): string {
  return process.env.OPENAI_MODEL?.trim() || DEFAULT_OPENAI_MODEL;
}

export function getAnthropicModel(): string {
  return process.env.ANTHROPIC_MODEL?.trim() || DEFAULT_ANTHROPIC_MODEL;
}

export function hasProviderKey(provider: LlmProvider): boolean {
  switch (provider) {
    case 'gemini':
      return hasGeminiApiKey();
    case 'openai':
      return Boolean(getOpenAiApiKey());
    case 'anthropic':
      return Boolean(getAnthropicApiKey());
  }
}

export function hasAnyLlmKey(): boolean {
  return hasProviderKey('gemini') || hasProviderKey('openai') || hasProviderKey('anthropic');
}

/** ログ表示用のモデル名 */
export function describeProviderModel(provider: LlmProvider): string {
  switch (provider) {
    case 'gemini':
      return `Gemini (${GEMINI_MODEL_CANDIDATES[0]} → ${GEMINI_MODEL_CANDIDATES[1]}, キー ${getGeminiApiKeys().length} 個)`;
    case 'openai':
      return getOpenAiModel();
    case 'anthropic':
      return getAnthropicModel();
  }
}

/**
 * 商用（有料）プロバイダの優先順。キーが設定されているものだけ返す。
 * 既定は OpenAI → Anthropic。`COMMERCIAL_AI_PROVIDER=anthropic` で Anthropic を先頭にできる。
 */
export function getCommercialProviderOrder(): Array<'openai' | 'anthropic'> {
  const preferred = process.env.COMMERCIAL_AI_PROVIDER?.trim().toLowerCase();
  const order: Array<'openai' | 'anthropic'> =
    preferred === 'anthropic' ? ['anthropic', 'openai'] : ['openai', 'anthropic'];
  return order.filter((provider) => hasProviderKey(provider));
}

// ---- 共通ユーティリティ ----

function parseJsonObject(raw: string): unknown | null {
  return parseLlmJsonObject(raw);
}

function stripMarkdownFence(raw: string): string {
  return raw
    .replace(/^\s*```(?:json)?\s*/i, '')
    .replace(/\s*```\s*$/i, '')
    .trim();
}

export function parseGeminiJsonText(raw: string): unknown | null {
  const withoutFence = stripMarkdownFence(raw);
  return parseJsonObject(withoutFence) ?? parseJsonObject(raw);
}

function geminiHeaders(apiKey: string): HeadersInit {
  return {
    'Content-Type': 'application/json',
    'x-goog-api-key': apiKey,
  };
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

// ---- Gemini（複数キー自動ローテーション） ----

async function listGeminiFlashModel(apiKey: string, timeoutMs: number): Promise<string | null> {
  try {
    const response = await fetchWithTimeout(
      'https://generativelanguage.googleapis.com/v1beta/models',
      { headers: geminiHeaders(apiKey) },
      Math.min(8000, timeoutMs)
    );
    if (!response.ok) return null;
    const data = (await response.json()) as { models?: Array<{ name?: string }> };
    const names = (data.models ?? [])
      .map((model) => (model.name ?? '').replace(/^models\//, ''))
      .filter(Boolean);
    for (const candidate of GEMINI_MODEL_CANDIDATES) {
      if (names.includes(candidate)) return candidate;
    }
    return (
      names.find(
        (name) =>
          name.includes('flash') &&
          !name.includes('image') &&
          !name.includes('tts') &&
          !name.includes('embed')
      ) ?? null
    );
  } catch {
    return null;
  }
}

async function requestGeminiModelText(
  apiKey: string,
  model: string,
  body: Record<string, unknown>,
  timeoutMs: number
): Promise<GeminiAttemptResult<string>> {
  let response: Response;
  try {
    response = await fetchWithTimeout(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: 'POST',
        headers: geminiHeaders(apiKey),
        body: JSON.stringify(body),
      },
      timeoutMs
    );
  } catch (error) {
    console.error(`[llm] Gemini (${model}) 呼び出しに失敗`, error);
    return { status: 'skip-model' };
  }

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    // 429 は「次のキー」で即再試行する（エラーにはしない）
    if (isGeminiQuotaExceeded(response.status, detail)) return { status: 'quota' };
    if (isGeminiKeyRejected(response.status, detail)) return { status: 'key-rejected' };
    console.error(`[llm] Gemini (${model}) HTTP ${response.status}`, detail.slice(0, 400));
    return { status: 'skip-model' };
  }

  const data = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = (data.candidates?.[0]?.content?.parts ?? [])
    .map((part) => part.text ?? '')
    .join('')
    .trim();
  return text ? { status: 'ok', value: text } : { status: 'skip-model' };
}

function buildGeminiBody(params: CompleteJsonParams, jsonMode: boolean): Record<string, unknown> {
  const parts: Array<Record<string, unknown>> = [];
  if (params.image?.base64) {
    parts.push({
      inlineData: {
        mimeType: params.image.mimeType || 'image/jpeg',
        data: params.image.base64,
      },
    });
  }
  parts.push({ text: params.userPrompt });

  const generationConfig: Record<string, unknown> = {
    temperature: params.temperature ?? 0.4,
  };
  if (jsonMode) {
    generationConfig.responseMimeType = 'application/json';
  }

  return {
    systemInstruction: { parts: [{ text: params.systemPrompt }] },
    contents: [{ role: 'user', parts }],
    generationConfig,
  };
}

/**
 * 各モデル（gemini-3.8-flash → gemini-3.5-flash-lite → …）で、登録した全キーを順に試す。
 * あるキーが 429 なら次のキーへ即切り替え。全キー × 全モデルが上限のときだけ null（失敗）を返す。
 */
async function generateGeminiContent(
  params: CompleteJsonParams,
  jsonMode: boolean
): Promise<string | null> {
  const keys = getGeminiApiKeys();
  if (keys.length === 0) return null;
  const timeoutMs = params.timeoutMs ?? 25000;
  const maxAttempts = params.maxGeminiAttempts ?? GEMINI_MODEL_CANDIDATES.length;
  const body = buildGeminiBody(params, jsonMode);

  const listed = cachedGeminiModel ?? (await listGeminiFlashModel(keys[0], timeoutMs));
  const models = [
    ...(listed ? [listed] : []),
    ...GEMINI_MODEL_CANDIDATES.filter((model) => model !== listed),
  ].slice(0, Math.max(1, maxAttempts));

  const rotation = await runGeminiKeyRotation<{ text: string; model: string }>({
    models,
    keys,
    logLabel: 'llm',
    attempt: async ({ apiKey, model }) => {
      const result = await requestGeminiModelText(apiKey, model, body, timeoutMs);
      return result.status === 'ok' ? { status: 'ok', value: { text: result.value, model } } : result;
    },
  });

  if (rotation.value) {
    cachedGeminiModel = rotation.value.model;
    console.info(
      `[llm] Gemini (${rotation.value.model}) で ${jsonMode ? 'JSON' : 'テキスト'} を生成しました`
    );
    return rotation.value.text;
  }

  if (rotation.allQuotaExceeded) {
    console.error(
      `[llm] Gemini の全 ${keys.length} キー × 全モデルが 429（上限）に達しました。時間をおいて再試行してください`
    );
  }
  return null;
}

async function completeViaGemini(params: CompleteJsonParams): Promise<unknown | null> {
  const text = await generateGeminiContent(params, true);
  if (!text) return null;
  const parsed = parseJsonObject(text);
  return parsed && typeof parsed === 'object' ? parsed : null;
}

async function completeViaGeminiText(params: CompleteJsonParams): Promise<string | null> {
  return generateGeminiContent(params, false);
}

// ---- OpenAI（gpt-6-luna） ----

function buildOpenAiUserContent(params: CompleteJsonParams): unknown {
  return params.image
    ? [
        { type: 'text', text: params.userPrompt },
        {
          type: 'image_url',
          image_url: { url: `data:${params.image.mimeType};base64,${params.image.base64}` },
        },
      ]
    : params.userPrompt;
}

async function completeViaOpenAiText(params: CompleteJsonParams, jsonMode: boolean): Promise<string | null> {
  const apiKey = getOpenAiApiKey();
  if (!apiKey) return null;
  const timeoutMs = params.timeoutMs ?? 25000;
  const model = getOpenAiModel();

  const send = async (withTemperature: boolean): Promise<Response> =>
    fetchWithTimeout(
      'https://api.openai.com/v1/chat/completions',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
          ...(withTemperature ? { temperature: params.temperature ?? 0.4 } : {}),
          messages: [
            { role: 'system', content: params.systemPrompt },
            { role: 'user', content: buildOpenAiUserContent(params) },
          ],
        }),
      },
      timeoutMs
    );

  try {
    let response = await send(true);
    if (response.status === 400) {
      // 一部のモデルは temperature の指定を受け付けない。指定なしで 1 回だけ再試行する。
      const detail = await response.text().catch(() => '');
      if (!detail.toLowerCase().includes('temperature')) {
        console.error(`[llm] OpenAI (${model}) HTTP 400`, detail.slice(0, 400));
        return null;
      }
      response = await send(false);
    }
    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      console.error(`[llm] OpenAI (${model}) HTTP ${response.status}`, detail.slice(0, 400));
      return null;
    }
    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content;
    if (typeof content === 'string' && content.trim()) {
      console.info(`[llm] OpenAI (${model}) で ${jsonMode ? 'JSON' : 'テキスト'} を生成しました`);
      return content.trim();
    }
    return null;
  } catch (error) {
    console.error('[llm] OpenAI 呼び出しに失敗', error);
    return null;
  }
}

async function completeViaOpenAi(params: CompleteJsonParams): Promise<unknown | null> {
  const content = await completeViaOpenAiText(params, true);
  if (!content) return null;
  return parseJsonObject(stripMarkdownFence(content)) ?? parseJsonObject(content);
}

// ---- Anthropic（claude-haiku-5.5） ----

const ANTHROPIC_JSON_INSTRUCTION =
  '\n\n【出力形式】有効な JSON オブジェクトを 1 つだけ出力すること。前置き・解説・コードフェンスは一切付けない。';

function buildAnthropicUserContent(params: CompleteJsonParams): unknown {
  if (!params.image?.base64) return params.userPrompt;
  return [
    {
      type: 'image',
      source: {
        type: 'base64',
        media_type: params.image.mimeType || 'image/jpeg',
        data: params.image.base64,
      },
    },
    { type: 'text', text: params.userPrompt },
  ];
}

async function completeViaAnthropicText(params: CompleteJsonParams, jsonMode: boolean): Promise<string | null> {
  const apiKey = getAnthropicApiKey();
  if (!apiKey) return null;
  const timeoutMs = params.timeoutMs ?? 25000;
  const model = getAnthropicModel();

  try {
    const response = await fetchWithTimeout(
      'https://api.anthropic.com/v1/messages',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': ANTHROPIC_API_VERSION,
        },
        body: JSON.stringify({
          model,
          max_tokens: ANTHROPIC_MAX_TOKENS,
          temperature: params.temperature ?? 0.4,
          system: jsonMode ? `${params.systemPrompt}${ANTHROPIC_JSON_INSTRUCTION}` : params.systemPrompt,
          messages: [{ role: 'user', content: buildAnthropicUserContent(params) }],
        }),
      },
      timeoutMs
    );
    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      console.error(`[llm] Anthropic (${model}) HTTP ${response.status}`, detail.slice(0, 400));
      return null;
    }
    const data = (await response.json()) as {
      content?: Array<{ type?: string; text?: string }>;
    };
    const text = (data.content ?? [])
      .filter((part) => part.type === 'text' || part.type === undefined)
      .map((part) => part.text ?? '')
      .join('')
      .trim();
    if (text) {
      console.info(`[llm] Anthropic (${model}) で ${jsonMode ? 'JSON' : 'テキスト'} を生成しました`);
      return text;
    }
    return null;
  } catch (error) {
    console.error('[llm] Anthropic 呼び出しに失敗', error);
    return null;
  }
}

async function completeViaAnthropic(params: CompleteJsonParams): Promise<unknown | null> {
  const content = await completeViaAnthropicText(params, true);
  if (!content) return null;
  return parseJsonObject(stripMarkdownFence(content)) ?? parseJsonObject(content);
}

// ---- プロバイダ別ディスパッチ ----

async function completeJsonVia(provider: LlmProvider, params: CompleteJsonParams): Promise<unknown | null> {
  switch (provider) {
    case 'gemini':
      return completeViaGemini(params);
    case 'openai':
      return completeViaOpenAi(params);
    case 'anthropic':
      return completeViaAnthropic(params);
  }
}

async function completeTextVia(provider: LlmProvider, params: CompleteJsonParams): Promise<string | null> {
  switch (provider) {
    case 'gemini':
      return completeViaGeminiText(params);
    case 'openai':
      return completeViaOpenAiText(params, false);
    case 'anthropic':
      return completeViaAnthropicText(params, false);
  }
}

/** forceProvider 未指定時の試行順: Gemini（複数キー）→ 有料プロバイダ。geminiOnly なら Gemini のみ。 */
function defaultProviderChain(params: CompleteJsonParams): LlmProvider[] {
  const chain: LlmProvider[] = ['gemini'];
  if (!params.geminiOnly) chain.push(...getCommercialProviderOrder());
  return chain.filter((provider) => hasProviderKey(provider));
}

/** ルーター指定があればそのプロバイダのみ。未指定時は Gemini → 有料プロバイダ。 */
export async function completeLlmJson(params: CompleteJsonParams): Promise<unknown | null> {
  if (!hasAnyLlmKey()) return null;

  if (params.forceProvider) {
    return completeJsonVia(params.forceProvider, params);
  }

  for (const provider of defaultProviderChain(params)) {
    const result = await completeJsonVia(provider, params);
    if (result !== null) return result;
    console.error(`[llm] ${provider} で生成できませんでした。次のフォールバックを試します`);
  }
  return null;
}

/** JSON ではなくプレーンテキスト（チューターチャット等）を返す。 */
export async function completeLlmText(params: CompleteJsonParams): Promise<string | null> {
  if (!hasAnyLlmKey()) return null;

  if (params.forceProvider) {
    return completeTextVia(params.forceProvider, params);
  }

  for (const provider of defaultProviderChain(params)) {
    const result = await completeTextVia(provider, params);
    if (result) return result;
  }
  return null;
}

/** 模試など Gemini 直通専用。失敗時は null（呼び出し元が高品質ローカル模試へ）。 */
export async function completeGeminiJson(params: CompleteJsonParams): Promise<unknown | null> {
  return completeLlmJson({ ...params, geminiOnly: true, forceProvider: 'gemini' });
}

/**
 * 画像解析専用。Gemini 3 世代を、全キー × 全モデルで 429 自動フォールバックする。
 */
export async function completeGeminiVisionJson(params: CompleteJsonParams): Promise<unknown> {
  if (!params.image?.base64) {
    throw new Error('画像データが空です');
  }
  return callGeminiVisionJson({
    systemPrompt: params.systemPrompt,
    userPrompt: params.userPrompt,
    image: params.image,
    temperature: params.temperature,
    timeoutMs: params.timeoutMs ?? 55_000,
  });
}
