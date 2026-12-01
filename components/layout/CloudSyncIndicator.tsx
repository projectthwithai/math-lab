'use client';

// ==========================================
// Apex Suite: Math Lab - Cloud sync indicator / manual sync button
// ==========================================
// ログイン中のみ、アカウント横に控えめな同期アイコンと最終同期時刻を出す。
// クリックでクラウドとの同期（Pull & Push）を強制実行し、結果（成功 / `同期エラー: ○○`）を通知する。
// 失敗時はアイコンが赤の CloudOff になり、ツールチップに具体的なエラー内容を出す。

import { useState } from 'react';
import { Cloud, CloudCheck, CloudOff, RefreshCw } from 'lucide-react';

import { useAuthSession } from '@/lib/auth/useAuthSession';
import { useCloudSyncStore } from '@/lib/store/cloudSyncStore';
import { syncNowWithCloud } from '@/lib/supabase/cloudSync';

function formatTime(iso: string | null): string | null {
  if (!iso) return null;
  return new Date(iso).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' });
}

export default function CloudSyncIndicator() {
  const { isAuthenticated: sessionAuth } = useAuthSession();
  const storeAuth = useCloudSyncStore((state) => state.isAuthenticated);
  const status = useCloudSyncStore((state) => state.status);
  const lastSyncedAt = useCloudSyncStore((state) => state.lastSyncedAt);
  const errorMessage = useCloudSyncStore((state) => state.errorMessage);
  const accountEmail = useCloudSyncStore((state) => state.accountEmail);
  const isHydrated = useCloudSyncStore((state) => state.isHydratedFromCloud);
  const [isManualSyncing, setIsManualSyncing] = useState(false);

  const isAuthenticated = sessionAuth || storeAuth;
  if (!isAuthenticated) return null;

  const time = formatTime(lastSyncedAt);
  const hasError = status === 'error' && !isManualSyncing;
  const isBusy = isManualSyncing || status === 'syncing';
  const isReady = isHydrated && status === 'synced' && !isManualSyncing;
  const account = accountEmail ? ` / ${accountEmail}` : '';

  const title = isManualSyncing
    ? 'クラウドと同期中'
    : hasError
      ? `同期エラー: ${errorMessage ?? '不明なエラー'}（クリックで再試行）`
      : !isHydrated
        ? 'クラウドから読み込み中（クリックで再取得）'
        : isReady
          ? `同期完了${time ? ` ${time}` : ''}${account}（クリックで今すぐ同期）`
          : 'クラウドへ保存中（クリックで今すぐ同期）';

  const handleClick = async () => {
    if (isManualSyncing) return;
    setIsManualSyncing(true);
    try {
      await syncNowWithCloud();
    } finally {
      setIsManualSyncing(false);
    }
  };

  const tone = hasError
    ? 'border-red-400/50 bg-red-400/10 text-red-600 dark:text-red-300'
    : isReady
      ? 'border-emerald-400/45 bg-emerald-400/10 text-emerald-600 dark:text-emerald-300'
      : 'border-cyan-400/30 bg-cyan-400/5 text-cyan-700 dark:text-cyan-200';

  return (
    <span className="inline-flex items-center gap-1">
      <button
        type="button"
        onClick={() => {
          void handleClick();
        }}
        disabled={isManualSyncing}
        title={title}
        aria-label={title}
        className={`inline-flex h-6 w-6 items-center justify-center rounded-full border transition-colors hover:brightness-110 disabled:cursor-wait ${tone}`}
      >
        {isBusy ? (
          <RefreshCw className="h-3.5 w-3.5 animate-spin" />
        ) : hasError ? (
          <CloudOff className="h-3.5 w-3.5" />
        ) : isReady ? (
          <CloudCheck className="h-3.5 w-3.5" />
        ) : (
          <Cloud className="h-3.5 w-3.5" />
        )}
      </button>
      {time && isReady && (
        <span className="hidden text-[10px] tabular-nums text-slate-400 lg:inline" aria-hidden>
          {time}
        </span>
      )}
    </span>
  );
}
