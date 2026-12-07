// ==========================================
// Apex Suite: Math Lab - Central billing portal (apex-portal)
// ==========================================

export const APEX_PORTAL_ORIGIN = 'https://apex-portal-iota.vercel.app';

export type ApexCheckoutPlan = 'math_lab' | 'study_route' | 'set';

/** Stripe Checkout（GET でセッション作成 → リダイレクト） */
export function buildApexCheckoutUrl(
  plan: ApexCheckoutPlan,
  email: string
): string {
  const params = new URLSearchParams({
    plan,
    email: email.trim().toLowerCase(),
  });
  return `${APEX_PORTAL_ORIGIN}/api/stripe/checkout?${params.toString()}`;
}

export function buildApexVerifySubscriptionUrl(
  email: string,
  app: 'math_lab' | 'study_route' = 'math_lab'
): string {
  const params = new URLSearchParams({
    email: email.trim().toLowerCase(),
    app,
  });
  return `${APEX_PORTAL_ORIGIN}/api/verify-subscription?${params.toString()}`;
}

export const APEX_PORTAL_PORTAL_URL = `${APEX_PORTAL_ORIGIN}/api/stripe/portal`;

/** Stripe カスタマーポータル（GET。顧客が無ければ portal 側がエラー JSON を返す） */
export function buildApexCustomerPortalUrl(email: string): string {
  const params = new URLSearchParams({
    email: email.trim().toLowerCase(),
  });
  return `${APEX_PORTAL_PORTAL_URL}?${params.toString()}`;
}
