// ==========================================
// Apex Suite: Math Lab - Billing client helpers
// ==========================================
// apex-portal 中央決済への Checkout / 保護者共有。

import {
  buildApexCheckoutUrl,
  type ApexCheckoutPlan,
} from '@/lib/billing/apexPortal';
import { MONTHLY_PRICE_YEN, SET_PRICE_YEN } from '@/lib/engine/subscription';
import { useCloudSyncStore } from '@/lib/store/cloudSyncStore';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';

export type CheckoutUrlResult =
  | { ok: true; url: string }
  | { ok: false; reason: 'unauthorized' | 'error'; message: string };

async function resolveAccountEmail(): Promise<string | null> {
  const cached = useCloudSyncStore.getState().accountEmail?.trim();
  if (cached) return cached.toLowerCase();

  const supabase = getSupabaseBrowserClient();
  if (!supabase) return null;
  const { data } = await supabase.auth.getUser();
  const email = data.user?.email?.trim().toLowerCase() ?? null;
  if (email) useCloudSyncStore.getState().setAccountEmail(email);
  return email;
}

/** apex-portal の Stripe Checkout URL（GET リダイレクト）を返す */
export async function requestCheckoutUrl(
  plan: ApexCheckoutPlan = 'math_lab'
): Promise<CheckoutUrlResult> {
  const email = await resolveAccountEmail();
  if (!email) {
    return {
      ok: false,
      reason: 'unauthorized',
      message: 'ログインしてから決済へ進んでください。',
    };
  }
  return { ok: true, url: buildApexCheckoutUrl(plan, email) };
}

/** 保護者向けの説明文（Math Lab 単体 Checkout URL 付き）。文面は apex-portal 連携の指定どおり */
export function buildParentShareText(paymentUrl: string): string {
  return `【Math Lab】7日間の無料体験が終わったよ！解法ノートや問題集ファイルが保存されているから、月額プランを有効化して継続したいです！ここから決済をお願いします👉 ${paymentUrl}`;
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

export { MONTHLY_PRICE_YEN, SET_PRICE_YEN };
