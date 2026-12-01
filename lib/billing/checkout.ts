// ==========================================
// Apex Suite: Math Lab - Billing client helpers
// ==========================================
// 決済 URL の取得と、保護者への共有（Web Share / LINE / クリップボード）。

import { MONTHLY_PRICE_YEN } from '@/lib/engine/subscription';

export type CheckoutUrlResult =
  | { ok: true; url: string }
  | { ok: false; reason: 'not_configured' | 'unauthorized' | 'error'; message: string };

/** `/api/billing/checkout` で Stripe Checkout の URL を発行する */
export async function requestCheckoutUrl(): Promise<CheckoutUrlResult> {
  try {
    const response = await fetch('/api/billing/checkout', { method: 'POST' });
    const body = (await response.json().catch(() => ({}))) as { url?: string; error?: string; message?: string };
    if (response.ok && body.url) return { ok: true, url: body.url };
    if (body.error === 'not_configured') {
      return { ok: false, reason: 'not_configured', message: body.message ?? '決済システムは現在準備中です。' };
    }
    if (body.error === 'unauthorized') {
      return { ok: false, reason: 'unauthorized', message: body.message ?? 'ログインしてから決済へ進んでください。' };
    }
    return { ok: false, reason: 'error', message: body.message ?? '決済ページを開けませんでした。' };
  } catch {
    return { ok: false, reason: 'error', message: '通信に失敗しました。ネットワークを確認してください。' };
  }
}

/** 保護者向けの説明文（決済 URL 付き） */
export function buildParentShareText(paymentUrl: string): string {
  return [
    'Math Lab（理数AI学習OS）の無料体験期間が終了しました。',
    `続けて学習するには、月額${MONTHLY_PRICE_YEN.toLocaleString('ja-JP')}円のプランが必要です。`,
    'これまでの学習記録はクラウドに保管されており、お支払い後すぐに再開できます（毎日300 Energy・全機能が利用可能）。',
    '',
    `お支払いはこちらから: ${paymentUrl}`,
  ].join('\n');
}

export function buildLineShareUrl(text: string): string {
  return `https://line.me/R/msg/text/?${encodeURIComponent(text)}`;
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(area);
      return ok;
    } catch {
      return false;
    }
  }
}
