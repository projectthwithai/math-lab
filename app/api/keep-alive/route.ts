// ==========================================
// Apex Suite: Math Lab - Supabase Keep-Alive
// ==========================================
// Supabase 無料プランは7日間アクティビティがないと自動 Pause される。
// GitHub Actions から毎日このエンドポイントを叩き、DB に超軽量クエリを1回流して休止を防ぐ。
// LLM / 画像 API は一切使わない（コスト 0）。

import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { getSupabasePublicEnv } from '@/lib/supabase/config';

export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' };

/** Cloudflare の HTML エラーページ等が丸ごと入らないよう、短いプレーンテキストにする */
function summarizeError(message: string): string {
  const titleMatch = message.match(/<title>([^<]*)<\/title>/i);
  const text = (titleMatch?.[1] ?? message).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  return text.slice(0, 200) || 'unknown error';
}

export async function GET() {
  const env = getSupabasePublicEnv();
  if (!env) {
    return NextResponse.json(
      { status: 'error', message: 'Supabase の環境変数が未設定です', timestamp: new Date().toISOString() },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }

  try {
    // セッションを持たない軽量クライアント。RLS で 0 件になっても DB へのリクエスト自体がアクティビティになる。
    const supabase = createClient(env.url, env.anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { error } = await supabase.from('user_app_data').select('user_id').limit(1);
    if (error) {
      const message = summarizeError(error.message);
      console.error('[keep-alive] Supabase クエリに失敗しました', message);
      return NextResponse.json(
        { status: 'error', message, timestamp: new Date().toISOString() },
        { status: 500, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      { status: 'alive', timestamp: new Date().toISOString() },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error('[keep-alive] Supabase への接続に失敗しました', error);
    return NextResponse.json(
      {
        status: 'error',
        message: summarizeError(error instanceof Error ? error.message : 'unknown error'),
        timestamp: new Date().toISOString(),
      },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
