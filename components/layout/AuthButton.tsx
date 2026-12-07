'use client';

// ==========================================
// Apex Suite: Math Lab - Google Auth Button / Account menu
// ==========================================

import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CreditCard,
  Flame,
  Loader2,
  LogOut,
  Settings2,
  UserRound,
  X,
} from 'lucide-react';

import { signInWithGoogleOAuth } from '@/lib/supabase/client';
import { isSupabaseNetworkError, SUPABASE_BOOTING_HINT } from '@/lib/supabase/config';
import { activateLocalDeveloperFallback } from '@/lib/auth/developerAccess';
import { useAuthSession } from '@/lib/auth/useAuthSession';
import { signOut } from '@/lib/supabase/authSync';
import { openApexCustomerPortal } from '@/lib/engine/subscriptionCheck';
import { useUserStore } from '@/lib/store/userStore';
import { useCloudSyncStore } from '@/lib/store/cloudSyncStore';

interface AuthButtonProps {
  onNotice?: (message: string) => void;
  onLogout?: () => Promise<void> | void;
}

export default function AuthButton({ onNotice, onLogout }: AuthButtonProps) {
  const [busy, setBusy] = useState(false);
  const [portalBusy, setPortalBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const subscriptionStatus = useUserStore((s) => s.subscriptionStatus);
  const accountEmail = useCloudSyncStore((s) => s.accountEmail);
  const { user } = useAuthSession({
    onNetworkHint: (message) => {
      if (onNotice) {
        onNotice(message);
        return;
      }
      setToast(message);
    },
  });

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 5200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointer = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const showNotice = (message: string) => {
    if (onNotice) {
      onNotice(message);
      return;
    }
    setToast(message);
  };

  const handleLogin = async () => {
    setBusy(true);
    try {
      const result = await signInWithGoogleOAuth();
      if (!result.ok) {
        showNotice(result.error);
        setBusy(false);
      }
    } catch (error) {
      console.error('[AuthButton] Google ログインに失敗しました', error);
      if (isSupabaseNetworkError(error)) {
        activateLocalDeveloperFallback();
        showNotice(SUPABASE_BOOTING_HINT);
      }
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    setBusy(true);
    setMenuOpen(false);
    try {
      if (onLogout) {
        await onLogout();
        return;
      }
      await signOut();
      window.location.assign('/');
    } finally {
      setBusy(false);
    }
  };

  const handleOpenPortal = async () => {
    const email = (accountEmail || user?.email || '').trim();
    if (!email) {
      showNotice('アカウントのメールアドレスを取得できませんでした。');
      return;
    }
    setPortalBusy(true);
    const result = await openApexCustomerPortal(email);
    if (result.ok) {
      window.open(result.url, '_blank', 'noopener,noreferrer');
      setMenuOpen(false);
    } else {
      showNotice(result.message);
    }
    setPortalBusy(false);
  };

  const toastNode = (
    <AnimatePresence>
      {toast && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 8 }}
          className="fixed bottom-24 left-1/2 z-[60] w-[min(92vw,26rem)] -translate-x-1/2 rounded-xl border border-amber-400/50 bg-[#0b0d14] px-4 py-3 shadow-xl md:bottom-5"
          role="status"
        >
          <div className="flex items-start gap-2">
            <p className="flex-1 text-sm leading-relaxed text-amber-100">{toast}</p>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="rounded-full p-1 text-zinc-400 transition-colors hover:text-zinc-100"
              aria-label="閉じる"
            >
              <X className="h-5 w-5 text-zinc-400 hover:text-zinc-100" />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  if (user) {
    const name =
      (typeof user.user_metadata?.full_name === 'string' && user.user_metadata.full_name) ||
      (typeof user.user_metadata?.name === 'string' && user.user_metadata.name) ||
      user.email ||
      'アカウント';
    const avatar =
      typeof user.user_metadata?.avatar_url === 'string' ? user.user_metadata.avatar_url : null;
    const showSubscriptionManage = subscriptionStatus === 'active';

    return (
      <>
        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            className="flex max-w-[9.5rem] items-center gap-1.5 rounded-full border border-cyan-400/40 bg-cyan-400/10 px-2 py-1 text-[11px] font-semibold text-cyan-800 transition hover:border-cyan-400/70 dark:text-cyan-200 sm:max-w-[14rem] sm:text-xs"
            title={name}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
          >
            {avatar ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={avatar} alt="" className="h-4 w-4 rounded-full" />
            ) : (
              <UserRound className="h-3.5 w-3.5" />
            )}
            <span className="hidden truncate sm:inline">{name}</span>
            <Settings2 className="h-3.5 w-3.5 opacity-70" />
          </button>

          <AnimatePresence>
            {menuOpen ? (
              <motion.div
                role="menu"
                initial={{ opacity: 0, y: -6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -4, scale: 0.98 }}
                transition={{ duration: 0.15 }}
                className="absolute right-0 z-50 mt-2 w-64 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-zinc-800 dark:bg-[#0b0d14]"
              >
                <div className="border-b border-slate-100 px-3 py-2.5 dark:border-zinc-800">
                  <p className="truncate text-xs font-semibold text-slate-800 dark:text-zinc-100">
                    {name}
                  </p>
                  {user.email ? (
                    <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-zinc-500">
                      {user.email}
                    </p>
                  ) : null}
                </div>

                {showSubscriptionManage ? (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void handleOpenPortal()}
                    disabled={portalBusy}
                    className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-xs font-medium text-slate-700 transition hover:bg-cyan-50 dark:text-zinc-200 dark:hover:bg-cyan-400/10"
                  >
                    {portalBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-500" />
                    ) : (
                      <CreditCard className="h-3.5 w-3.5 text-cyan-500" />
                    )}
                    サブスクリプション管理（解約・カード変更）
                  </button>
                ) : null}

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => void handleLogout()}
                  disabled={busy}
                  className="flex w-full items-center gap-2 border-t border-slate-100 px-3 py-2.5 text-left text-xs font-medium text-rose-600 transition hover:bg-rose-50 dark:border-zinc-800 dark:text-rose-300 dark:hover:bg-rose-500/10"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  ログアウト
                </button>
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>
        {toastNode}
      </>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          void handleLogin();
        }}
        disabled={busy}
        className="flex items-center gap-1.5 rounded-full border border-amber-400/70 bg-gradient-to-r from-amber-400/25 via-orange-400/15 to-cyan-400/20 px-3 py-1.5 text-[11px] font-bold tracking-tight text-amber-800 shadow-[0_0_18px_rgba(251,191,36,0.25)] transition hover:border-amber-300 dark:border-amber-400/50 dark:from-amber-400/20 dark:to-cyan-400/10 dark:text-amber-200 sm:text-xs"
      >
        <Flame className="h-3.5 w-3.5 text-orange-500 dark:text-orange-400" />
        <span className="hidden sm:inline">Googleで保存</span>
        <span className="sm:hidden">保存</span>
      </button>
      {toastNode}
    </>
  );
}
