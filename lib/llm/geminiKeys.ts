// ==========================================
// Apex Suite: Math Lab - Gemini API key rotation
// ==========================================
// 開発テスト用: 無料枠の Gemini API キーを複数登録し、429 (Quota / Rate limit) が出たら
// 即座に次のキーへ切り替えて再試行する。テキスト／JSON 生成と画像解析の両方で共通利用する。
//
// 環境変数:
//   GEMINI_API_KEYS = key1,key2,key3,key4   (カンマ・改行・セミコロン区切り)
//   GEMINI_API_KEY / GOOGLE_GENERATIVE_AI_API_KEY   (従来の単一キー。上記と重複しても 1 回だけ使う)
//
// キーそのものはログに出さない（`#2/4` のような番号のみ）。

function splitKeys(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(/[\s,;]+/)
    .map((item) => item.trim().replace(/^['"]|['"]$/g, ''))
    .filter(Boolean);
}

/** 登録されている Gemini API キー（重複排除済み。GEMINI_API_KEYS → GEMINI_API_KEY → GOOGLE_GENERATIVE_AI_API_KEY の順） */
export function getGeminiApiKeys(): string[] {
  const all = [
    ...splitKeys(process.env.GEMINI_API_KEYS),
    ...splitKeys(process.env.GEMINI_API_KEY),
    ...splitKeys(process.env.GOOGLE_GENERATIVE_AI_API_KEY),
  ];
  return [...new Set(all)];
}

/** 先頭のキー（単一キー前提の旧コード向け） */
export function getGeminiApiKey(): string | undefined {
  return getGeminiApiKeys()[0];
}

export function hasGeminiApiKey(): boolean {
  return getGeminiApiKeys().length > 0;
}

// ---- ローテーション状態（サーバープロセス内） ----

/** リクエストごとに開始キーをずらし、無料枠を均等に使う */
let rotationCursor = 0;

/** `${keyIndex}:${model}` → この時刻まで休ませる（429 を返したキー × モデル） */
const cooldownUntil = new Map<string, number>();

/** 429 を受けたキー × モデルを休ませる時間。分間レート制限なら 1 分で回復する */
const DEFAULT_COOLDOWN_MS = 60_000;

function cooldownId(keyIndex: number, model: string): string {
  return `${keyIndex}:${model}`;
}

function isCoolingDown(keyIndex: number, model: string, now: number): boolean {
  const until = cooldownUntil.get(cooldownId(keyIndex, model));
  return until !== undefined && until > now;
}

function markCooldown(keyIndex: number, model: string, now: number): void {
  cooldownUntil.set(cooldownId(keyIndex, model), now + DEFAULT_COOLDOWN_MS);
}

/** テスト用: 状態を初期化する */
export function resetGeminiRotationState(): void {
  rotationCursor = 0;
  cooldownUntil.clear();
}

/** 今回のリクエストで試すキーの順番（開始位置はリクエストごとに 1 つ進む） */
export function planGeminiKeyOrder(keyCount: number): number[] {
  if (keyCount <= 0) return [];
  const start = rotationCursor % keyCount;
  rotationCursor = (rotationCursor + 1) % keyCount;
  return Array.from({ length: keyCount }, (_, offset) => (start + offset) % keyCount);
}

export function describeGeminiKey(keyIndex: number, keyCount: number): string {
  return `#${keyIndex + 1}/${keyCount}`;
}

// ---- 429 判定 ----

/** 429 / RESOURCE_EXHAUSTED / Quota exceeded */
export function isGeminiQuotaExceeded(status: number, body: string): boolean {
  if (status === 429) return true;
  const text = body.toLowerCase();
  return (
    text.includes('resource_exhausted') ||
    text.includes('quota exceeded') ||
    text.includes('quotaexceeded') ||
    /\blimit:\s*20\b/.test(text)
  );
}

/** キー自体が無効（別のキーなら通る可能性がある） */
export function isGeminiKeyRejected(status: number, body: string): boolean {
  if (status === 401 || status === 403) return true;
  const text = body.toLowerCase();
  return status === 400 && (text.includes('api key not valid') || text.includes('api_key_invalid'));
}

// ---- ローテーション実行 ----

export type GeminiAttemptResult<T> =
  /** 成功 */
  | { status: 'ok'; value: T }
  /** 429。次のキーで即再試行 */
  | { status: 'quota' }
  /** このキーは無効。次のキーで再試行 */
  | { status: 'key-rejected' }
  /** このモデルは使えない（404 / 503 / 空応答 / タイムアウトなど）。次のモデルへ */
  | { status: 'skip-model' }
  /** 回復不能なエラー。ローテーションを止めて呼び出し元へ投げる */
  | { status: 'abort'; error: unknown };

export interface GeminiRotationOutcome<T> {
  value: T | undefined;
  /** 実際に試した回数 */
  attempts: number;
  /** 試したすべてが 429 だった（全キー × 全モデルが上限） */
  allQuotaExceeded: boolean;
}

/**
 * モデルの優先順に、各モデルで「全キーを順に」試す。
 *   モデル A: キー1 → 429 → キー2 → 429 → キー3 → 成功 → 終了
 *   全キーが 429 → 次のフォールバックモデル B で同様に繰り返す
 * 429 を返したキー × モデルは一定時間スキップし、無駄な再試行を避ける
 * （全部休止中のモデルでは、休止を無視して試す）。
 */
export async function runGeminiKeyRotation<T>(options: {
  models: string[];
  keys: string[];
  attempt: (context: { apiKey: string; keyIndex: number; model: string }) => Promise<GeminiAttemptResult<T>>;
  /** false を返すと、以降の試行をやめる（全体の時間予算用） */
  canContinue?: () => boolean;
  logLabel?: string;
}): Promise<GeminiRotationOutcome<T>> {
  const { models, keys, attempt } = options;
  const label = options.logLabel ?? 'llm';
  const order = planGeminiKeyOrder(keys.length);
  let attempts = 0;
  let quotaHits = 0;

  for (const model of models) {
    const now = Date.now();
    const ready = order.filter((index) => !isCoolingDown(index, model, now));
    const candidates = ready.length > 0 ? ready : order;

    for (const keyIndex of candidates) {
      if (options.canContinue && !options.canContinue()) {
        return { value: undefined, attempts, allQuotaExceeded: attempts > 0 && quotaHits === attempts };
      }

      const result = await attempt({ apiKey: keys[keyIndex], keyIndex, model });
      attempts += 1;

      if (result.status === 'ok') {
        return { value: result.value, attempts, allQuotaExceeded: false };
      }
      if (result.status === 'abort') {
        throw result.error;
      }
      if (result.status === 'quota') {
        quotaHits += 1;
        markCooldown(keyIndex, model, Date.now());
        const hasNext = candidates.indexOf(keyIndex) < candidates.length - 1;
        console.info(
          `[${label}] Gemini キー ${describeGeminiKey(keyIndex, keys.length)} が 429 (${model}) ` +
            (hasNext ? '→ 次のキーへ切り替えて再試行します' : '→ このモデルの全キーが上限です。次のモデルへ')
        );
        continue;
      }
      if (result.status === 'key-rejected') {
        console.error(
          `[${label}] Gemini キー ${describeGeminiKey(keyIndex, keys.length)} は無効です。次のキーを試します`
        );
        continue;
      }
      // skip-model
      break;
    }
  }

  return { value: undefined, attempts, allQuotaExceeded: attempts > 0 && quotaHits === attempts };
}
