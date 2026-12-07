'use client';

// ==========================================
// Apex Suite: Math Lab - Trial expired paywall
// ==========================================
// apex-portal 中央決済と連携。絵文字は使わず lucide-react のみ。

import { useState } from 'react';
import { motion } from 'framer-motion';
import {
  Check,
  Copy,
  CreditCard,
  FolderOpen,
  Layers,
  Loader2,
  Lock,
  LogOut,
  MessageCircle,
  NotebookPen,
  Share2,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';

import {
  buildLineShareUrl,
  buildParentShareText,
  copyToClipboard,
  MONTHLY_PRICE_YEN,
  requestCheckoutUrl,
  SET_PRICE_YEN,
} from '@/lib/billing/checkout';
import {
  DEVICE_TRIAL_USED_MESSAGE,
  PAID_DAILY_ENERGY,
  type AccessLockReason,
} from '@/lib/engine/subscription';
import { getAllCustomSolutionNotes } from '@/lib/storage/customSolutionNotesStore';
import { signOut } from '@/lib/supabase/authSync';
import { useUserStore } from '@/lib/store/userStore';

interface TrialExpiredPaywallProps {
  reason: AccessLockReason;
}

type Busy = 'checkout-math' | 'checkout-set' | 'share' | 'line' | 'copy' | null;
type Notice = { tone: 'ok' | 'info' | 'error'; text: string } | null;

export default function TrialExpiredPaywall({ reason }: TrialExpiredPaywallProps) {
  const totalXp = useUserStore((s) => s.totalXp);
  const patternNotes = useUserStore((s) => s.patternNotes);
  const customFileCount = useUserStore((s) => s.customFiles.length);
  const [localNoteCount] = useState(() => Object.keys(getAllCustomSolutionNotes()).length);
  const noteCount = Math.max(localNoteCount, Object.keys(patternNotes).length);

  const [busy, setBusy] = useState<Busy>(null);
  const [notice, setNotice] = useState<Notice>(null);

  const priceLabel = MONTHLY_PRICE_YEN.toLocaleString('ja-JP');
  const setPriceLabel = SET_PRICE_YEN.toLocaleString('ja-JP');

  const handleCheckout = async (plan: 'math_lab' | 'set') => {
    setBusy(plan === 'set' ? 'checkout-set' : 'checkout-math');
    setNotice(null);
    const result = await requestCheckoutUrl(plan);
    if (result.ok) {
      window.location.assign(result.url);
      return;
    }
    setNotice({
      tone: result.reason === 'unauthorized' ? 'info' : 'error',
      text: result.message,
    });
    setBusy(null);
  };

  const prepareShare = async (): Promise<
    { ok: true; text: string } | { ok: false; message: string }
  > => {
    const result = await requestCheckoutUrl('math_lab');
    if (!result.ok) return { ok: false, message: result.message };
    return { ok: true, text: buildParentShareText(result.url) };
  };

  const handleShare = async () => {
    setBusy('share');
    setNotice(null);
    const prepared = await prepareShare();
    if (!prepared.ok) {
      setNotice({ tone: 'error', text: prepared.message });
      setBusy(null);
      return;
    }
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({ title: 'Math Lab 月額プランのご案内', text: prepared.text });
        setNotice({ tone: 'ok', text: '保護者へ共有しました。' });
      } else if (await copyToClipboard(prepared.text)) {
        setNotice({
          tone: 'ok',
          text: '決済リンクと説明文をコピーしました。保護者へ貼り付けて送ってください。',
        });
      } else {
        setNotice({
          tone: 'error',
          text: 'コピーに失敗しました。下の「LINEで送る」をお試しください。',
        });
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        setNotice({
          tone: 'error',
          text: '共有に失敗しました。コピーしてお送りください。',
        });
      }
    }
    setBusy(null);
  };

  const handleLine = async () => {
    setBusy('line');
    setNotice(null);
    const prepared = await prepareShare();
    if (!prepared.ok) {
      setNotice({ tone: 'error', text: prepared.message });
      setBusy(null);
      return;
    }
    window.open(buildLineShareUrl(prepared.text), '_blank', 'noopener,noreferrer');
    setBusy(null);
  };

  const handleCopy = async () => {
    setBusy('copy');
    setNotice(null);
    const prepared = await prepareShare();
    if (!prepared.ok) {
      setNotice({ tone: 'error', text: prepared.message });
      setBusy(null);
      return;
    }
    const ok = await copyToClipboard(prepared.text);
    setNotice(
      ok
        ? { tone: 'ok', text: '決済リンクと説明文をコピーしました。' }
        : { tone: 'error', text: 'コピーに失敗しました。' }
    );
    setBusy(null);
  };

  const stats = [
    { icon: Zap, label: '獲得XP', value: totalXp.toLocaleString('ja-JP'), unit: 'XP' },
    { icon: NotebookPen, label: '保存した解答ノート', value: noteCount.toLocaleString('ja-JP'), unit: '件' },
    { icon: FolderOpen, label: '作成した問題ファイル', value: customFileCount.toLocaleString('ja-JP'), unit: '個' },
  ];

  const noticeClass =
    notice?.tone === 'ok'
      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
      : notice?.tone === 'error'
        ? 'border-rose-500/40 bg-rose-500/10 text-rose-300'
        : 'border-cyan-500/40 bg-cyan-500/10 text-cyan-200';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="paywall-title"
      className="fixed inset-0 z-[300] overflow-y-auto bg-black text-zinc-100"
    >
      <div
        aria-hidden
        className="pointer-events-none fixed inset-x-0 top-0 h-72 bg-[radial-gradient(ellipse_at_top,rgba(34,211,238,0.14),transparent_70%)]"
      />
      <div className="relative mx-auto flex min-h-full w-full max-w-xl flex-col items-center justify-center px-5 py-10">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: 'easeOut' }}
          className="w-full"
        >
          <div className="flex flex-col items-center text-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl border border-cyan-400/40 bg-cyan-400/10 text-cyan-400 shadow-[0_0_32px_rgba(34,211,238,0.25)]">
              <Lock className="h-7 w-7" aria-hidden />
            </span>
            <h1 id="paywall-title" className="mt-5 text-xl font-bold text-white sm:text-2xl">
              {reason === 'device-trial-used'
                ? '無料トライアルはご利用いただけません'
                : '7日間の無料体験が終了しました'}
            </h1>
            {reason === 'device-trial-used' ? (
              <p className="mt-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm font-semibold text-amber-300">
                {DEVICE_TRIAL_USED_MESSAGE}
              </p>
            ) : null}
          </div>

          <div className="mt-7 grid grid-cols-3 gap-2.5 sm:gap-3">
            {stats.map(({ icon: Icon, label, value, unit }) => (
              <div
                key={label}
                className="flex flex-col items-center rounded-xl border border-zinc-800 bg-zinc-950 px-2 py-4 text-center"
              >
                <Icon className="h-5 w-5 text-cyan-400" aria-hidden />
                <p className="mt-2 font-mono text-xl font-bold text-white tabular-nums sm:text-2xl">
                  {value}
                  <span className="ml-0.5 text-xs font-medium text-zinc-500">{unit}</span>
                </p>
                <p className="mt-1 text-[11px] leading-tight text-zinc-400">{label}</p>
              </div>
            ))}
          </div>

          <div className="mt-6 flex gap-3 rounded-xl border border-zinc-800 bg-zinc-950/80 p-4">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" aria-hidden />
            <p className="text-sm leading-relaxed text-zinc-300">
              あなたの努力の記録はクラウドに安全に保管されています。月額プランを有効化すると、すべての記録と機能（毎日
              {PAID_DAILY_ENERGY} Energy・最大400）がすぐに再開します。
            </p>
          </div>

          <div className="mt-6 space-y-3">
            <button
              type="button"
              onClick={() => void handleCheckout('math_lab')}
              disabled={busy !== null}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-400 px-4 py-3.5 text-sm font-bold text-slate-950 shadow-[0_0_24px_rgba(34,211,238,0.35)] transition hover:bg-cyan-300 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {busy === 'checkout-math' ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              ) : (
                <CreditCard className="h-4 w-4" aria-hidden />
              )}
              [ クレジットカードで再開する（月額{priceLabel}円） ]
            </button>

            <button
              type="button"
              onClick={() => void handleCheckout('set')}
              disabled={busy !== null}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-400/50 bg-emerald-400/10 px-4 py-3.5 text-sm font-semibold text-emerald-200 transition hover:bg-emerald-400/15 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {busy === 'checkout-set' ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              ) : (
                <Layers className="h-4 w-4" aria-hidden />
              )}
              [ お得なセットプランで再開（月額{setPriceLabel}円） ]
            </button>

            <button
              type="button"
              onClick={() => void handleShare()}
              disabled={busy !== null}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-3.5 text-sm font-semibold text-zinc-100 transition hover:border-cyan-400/60 hover:text-cyan-300 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {busy === 'share' ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              ) : (
                <Share2 className="h-4 w-4" aria-hidden />
              )}
              [ 保護者へ決済リンクを共有する ]
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void handleLine()}
                disabled={busy !== null}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs font-medium text-zinc-300 transition hover:border-emerald-500/50 hover:text-emerald-300 disabled:opacity-60"
              >
                {busy === 'line' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                ) : (
                  <MessageCircle className="h-3.5 w-3.5" aria-hidden />
                )}
                LINEで送る
              </button>
              <button
                type="button"
                onClick={() => void handleCopy()}
                disabled={busy !== null}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs font-medium text-zinc-300 transition hover:border-cyan-500/50 hover:text-cyan-300 disabled:opacity-60"
              >
                {busy === 'copy' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                ) : notice?.tone === 'ok' ? (
                  <Check className="h-3.5 w-3.5" aria-hidden />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden />
                )}
                リンクをコピー
              </button>
            </div>
          </div>

          {notice ? (
            <p
              role="status"
              className={`mt-4 rounded-lg border px-3 py-2 text-xs leading-relaxed ${noticeClass}`}
            >
              {notice.text}
            </p>
          ) : null}

          <div className="mt-8 flex items-center justify-center gap-4 text-xs text-zinc-500">
            <span className="inline-flex items-center gap-1">
              <Sparkles className="h-3.5 w-3.5" aria-hidden />
              お支払い後すぐに全機能が再開します
            </span>
            <button
              type="button"
              onClick={() => void signOut()}
              className="inline-flex items-center gap-1 text-zinc-400 underline-offset-2 hover:text-zinc-200 hover:underline"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden />
              ログアウト
            </button>
          </div>
        </motion.div>
      </div>
    </div>
  );
}
