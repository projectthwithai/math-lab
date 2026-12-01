// ==========================================
// Apex Suite: Math Lab - Billing checkout (Stripe Checkout placeholder)
// ==========================================
// 月額 2,980 円プランの Stripe Checkout セッションを作成し、決済 URL を返す。
// 本人のブラウザでそのまま開く / 保護者へ URL を共有する、の両方に同じ URL を使える。
//
// 必要な環境変数（未設定なら 503 "not_configured" を返し、画面側は「準備中」と表示する）:
//   STRIPE_SECRET_KEY : Stripe のシークレットキー
//   STRIPE_PRICE_ID   : 月額 2,980 円（JPY / recurring monthly）の Price ID
//
// 注意: このルートは「決済 URL の発行」までを担当する。決済完了後に subscriptionStatus を
// 'active' にする処理（Stripe Webhook → Supabase 更新）は未実装。LLM・画像 API は一切使わない。

import { NextResponse } from 'next/server';

import { createSupabaseServerClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' };

export async function POST(request: Request) {
  const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
  const priceId = process.env.STRIPE_PRICE_ID?.trim();
  if (!secretKey || !priceId) {
    return NextResponse.json(
      { error: 'not_configured', message: '決済システムは現在準備中です。' },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  const supabase = await createSupabaseServerClient();
  const { data } = supabase ? await supabase.auth.getUser() : { data: { user: null } };
  const user = data.user;
  if (!user) {
    return NextResponse.json(
      { error: 'unauthorized', message: 'ログインしてから決済へ進んでください。' },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  const origin = request.headers.get('origin') ?? new URL(request.url).origin;
  const params = new URLSearchParams();
  params.set('mode', 'subscription');
  params.set('line_items[0][price]', priceId);
  params.set('line_items[0][quantity]', '1');
  params.set('success_url', `${origin}/?billing=success`);
  params.set('cancel_url', `${origin}/?billing=cancel`);
  // Webhook 側でどのアカウントを有効化するかを特定するための ID
  params.set('client_reference_id', user.id);
  params.set('metadata[user_id]', user.id);
  params.set('subscription_data[metadata][user_id]', user.id);

  try {
    const response = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params.toString(),
    });
    const body = (await response.json().catch(() => ({}))) as { url?: string; error?: { message?: string } };
    if (!response.ok || !body.url) {
      console.error('[billing/checkout] Stripe セッション作成に失敗しました', body.error?.message ?? response.status);
      return NextResponse.json(
        { error: 'stripe_error', message: '決済ページの作成に失敗しました。時間をおいて再度お試しください。' },
        { status: 502, headers: NO_STORE_HEADERS }
      );
    }
    return NextResponse.json({ url: body.url }, { status: 200, headers: NO_STORE_HEADERS });
  } catch (error) {
    console.error('[billing/checkout] Stripe への接続に失敗しました', error);
    return NextResponse.json(
      { error: 'stripe_unreachable', message: '決済サーバーに接続できませんでした。' },
      { status: 502, headers: NO_STORE_HEADERS }
    );
  }
}
