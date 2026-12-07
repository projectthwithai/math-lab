// ==========================================
// Apex Suite: Math Lab - Auth + realtime cloud sync
// ==========================================
// Google ログイン中だけ Supabase `user_app_data` と双方向同期する。
// 未ログイン時は通信せず、Zustand / LocalStorage のみで動く。

import type { RealtimeChannel, User } from '@supabase/supabase-js';

import { getSupabaseBrowserClient, completeOAuthRedirectIfNeeded, signInWithGoogleOAuth } from '@/lib/supabase/client';
import { isSupabaseConfigured, isSupabaseNetworkError } from '@/lib/supabase/config';
import { USER_APP_DATA_TABLE, type UserAppDataRow } from '@/lib/supabase/progress';
import {
  applyRemoteAppDataRow,
  bindStoresToUser,
  flushCloudSave,
  loadUserDataFromCloud,
  resetLocalDataOnSignOut,
  setCloudSyncUserId,
} from '@/lib/supabase/cloudSync';
import { useUserStore } from '@/lib/store/userStore';
import { useCloudSyncStore } from '@/lib/store/cloudSyncStore';
import { activateLocalDeveloperFallback, syncDeveloperSession } from '@/lib/auth/developerAccess';
import { claimDeviceTrial, isDeviceTrialUsedByOtherAccount } from '@/lib/engine/deviceLock';
import { syncSubscriptionFromPortal } from '@/lib/engine/subscriptionCheck';

const RESYNC_ON_VISIBLE_MS = 8_000;

let started = false;
let signedInUser: User | null = null;
let unsubscribeAuth: { data: { subscription: { unsubscribe: () => void } } } | null = null;
let realtimeChannel: RealtimeChannel | null = null;
let visibilityHandler: (() => void) | null = null;
let lastPullAt = 0;
let lastHydratedUserId: string | null = null;
let pullInflight: Promise<void> | null = null;

function applyLocalDeveloperFallback(): void {
  if (activateLocalDeveloperFallback()) {
    useUserStore.setState({ isDeveloper: true });
  }
}

function applyDeveloperFromUser(user: User | null | undefined): void {
  const allowed = syncDeveloperSession(user?.email);
  useUserStore.setState({ isDeveloper: allowed });
}

function detachRealtime(): void {
  if (!realtimeChannel) return;
  const supabase = getSupabaseBrowserClient();
  void supabase?.removeChannel(realtimeChannel);
  realtimeChannel = null;
}

function attachRealtime(user: User): void {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return;
  detachRealtime();

  realtimeChannel = supabase
    .channel(`user-app-data:${user.id}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: USER_APP_DATA_TABLE,
        filter: `user_id=eq.${user.id}`,
      },
      (payload) => {
        if (!signedInUser) return;
        const row = payload.new as UserAppDataRow | undefined;
        if (!row || typeof row !== 'object') return;
        applyRemoteAppDataRow(row, signedInUser.id);
      }
    )
    .subscribe();
}

/**
 * クラウド取得（Pull）後に呼ぶ。トライアル開始・期限判定・同一端末の無限トライアル防止を行う。
 * - 開発者: 何もしない（常にロックなし）
 * - 有料会員: 端末ロック対象外
 * - それ以外: 別アカウントがこの端末でトライアル済みなら deviceTrialBlocked = true（ペイウォールへ）
 *            そうでなければ端末にトライアルの持ち主を記録し、未開始ならトライアルを開始する
 */
function applyTrialAndDeviceLock(user: User): void {
  if (signedInUser?.id !== user.id) return;
  const store = useUserStore.getState();
  if (store.isDeveloper) {
    store.setDeviceTrialBlocked(false);
    return;
  }

  store.refreshSubscriptionStatus();
  const isActiveSubscriber = useUserStore.getState().subscriptionStatus === 'active';

  const blocked = isDeviceTrialUsedByOtherAccount({
    userId: user.id,
    isDeveloper: false,
    isActiveSubscriber,
  });
  useUserStore.getState().setDeviceTrialBlocked(blocked);
  if (blocked || isActiveSubscriber) return;

  claimDeviceTrial(user.id);
  useUserStore.getState().startTrialIfNeeded();
  useUserStore.getState().refreshSubscriptionStatus();
}

/** apex-portal 課金照会 → 端末トライアル判定の順で適用する */
async function syncBillingThenApplyLocks(user: User): Promise<void> {
  if (signedInUser?.id !== user.id) return;
  try {
    await syncSubscriptionFromPortal({
      email: user.email,
      isDeveloper: useUserStore.getState().isDeveloper,
      force: true,
    });
  } catch (error) {
    console.warn('[authSync] apex-portal 課金照会をスキップしました', error);
  }
  if (signedInUser?.id !== user.id) return;
  applyTrialAndDeviceLock(user);
}

async function hydrateFromCloud(user: User): Promise<void> {
  lastPullAt = Date.now();
  await loadUserDataFromCloud(user.id);
}

async function handleSignedIn(user: User): Promise<void> {
  const sameUser = signedInUser?.id === user.id;
  signedInUser = user;
  setCloudSyncUserId(user.id);
  // ① セッション確立（user.id 取得）の直後、クラウド取得より前に持ち主を記録する。
  //    前回と別のユーザー（ゲスト領域を含む）ならここで学習データを完全リセットし、アカウント汚染を防ぐ。
  bindStoresToUser(user.id);
  useCloudSyncStore.getState().setAuthenticated(true);
  applyDeveloperFromUser(user);
  if (!sameUser) attachRealtime(user);
  if (lastHydratedUserId === user.id && Date.now() - lastPullAt < 2500 && pullInflight) {
    return pullInflight;
  }
  lastHydratedUserId = user.id;
  pullInflight = hydrateFromCloud(user).finally(() => {
    pullInflight = null;
  });
  try {
    await pullInflight;
  } finally {
    // Pull 後（失敗時も含む）に中央決済APIへ照会し、続けて端末ロック判定を行う
    await syncBillingThenApplyLocks(user);
  }
}

function handleSignedOut(): void {
  signedInUser = null;
  lastHydratedUserId = null;
  pullInflight = null;
  setCloudSyncUserId(null);
  // ログアウト時は、そのアカウントのデータを端末に残さない（次に使う人・別アカウントへの汚染防止）。
  // 一度もログインしていないゲストの体験データは消さない。
  resetLocalDataOnSignOut();
  detachRealtime();
  applyDeveloperFromUser(null);
  useUserStore.setState({ isGuestDemo: false, isDeveloper: false, deviceTrialBlocked: false });
  useCloudSyncStore.getState().setLocal();
}

export async function signInWithGoogle(): Promise<{ error?: string }> {
  const result = await signInWithGoogleOAuth();
  if (result.ok) return {};
  return { error: result.error };
}

export async function signOut(): Promise<void> {
  if (signedInUser) {
    await flushCloudSave();
  }
  const supabase = getSupabaseBrowserClient();
  if (supabase) {
    try {
      const globalResult = await supabase.auth.signOut({ scope: 'global' });
      if (globalResult.error) {
        console.error('[authSync] グローバルログアウトに失敗したため、この端末のセッションのみ解除します', globalResult.error);
        const localResult = await supabase.auth.signOut({ scope: 'local' });
        if (localResult.error) {
          console.error('[authSync] ログアウトに失敗しました', localResult.error);
        }
      }
    } catch (error) {
      console.warn('[authSync] ログアウトをスキップしました（DNS/ネットワーク）', error);
      try {
        await supabase.auth.signOut({ scope: 'local' });
      } catch (localError) {
        console.warn('[authSync] ローカルセッション解除にも失敗しました', localError);
      }
    }
  }
  handleSignedOut();
}

export function startAuthSync(): void {
  if (started || typeof window === 'undefined') return;
  started = true;

  if (!isSupabaseConfigured()) {
    applyDeveloperFromUser(null);
    useCloudSyncStore.getState().setLocal();
    return;
  }

  const supabase = getSupabaseBrowserClient();
  if (!supabase) {
    applyDeveloperFromUser(null);
    useCloudSyncStore.getState().setLocal();
    return;
  }

  visibilityHandler = () => {
    if (document.visibilityState !== 'visible' || !signedInUser) return;
    if (Date.now() - lastPullAt < RESYNC_ON_VISIBLE_MS) return;
    const user = signedInUser;
    void flushCloudSave()
      .then(() => loadUserDataFromCloud(user!.id))
      .then(() => syncBillingThenApplyLocks(user!))
      .catch((error) => {
        console.warn('[authSync] 再同期をスキップしました', error);
      });
  };
  document.addEventListener('visibilitychange', visibilityHandler);

  void completeOAuthRedirectIfNeeded()
    .then(() =>
      supabase.auth.getUser().then(({ data, error }) => {
        if (error && isSupabaseNetworkError(error)) {
          applyLocalDeveloperFallback();
          return;
        }
        if (data.user) {
          void handleSignedIn(data.user);
          return;
        }
        applyDeveloperFromUser(null);
        useCloudSyncStore.getState().setLocal();
      })
    )
    .catch((error) => {
      console.warn('[authSync] 初期セッション確認をスキップしました（DNS/ネットワーク）', error);
      if (isSupabaseNetworkError(error)) {
        applyLocalDeveloperFallback();
      }
    });

  try {
    unsubscribeAuth = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT' || !session?.user) {
        handleSignedOut();
        return;
      }
      if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION' || event === 'TOKEN_REFRESHED') {
        if (event === 'TOKEN_REFRESHED' && signedInUser?.id === session.user.id) {
          signedInUser = session.user;
          setCloudSyncUserId(session.user.id);
          applyDeveloperFromUser(session.user);
          return;
        }
        void handleSignedIn(session.user).catch((error) => {
          console.warn('[authSync] 進捗同期をスキップしました', error);
        });
      }
    });
  } catch (error) {
    console.warn('[authSync] Auth 購読をスキップしました', error);
    if (isSupabaseNetworkError(error)) {
      applyLocalDeveloperFallback();
    }
  }
}

export function stopAuthSync(): void {
  if (visibilityHandler) {
    document.removeEventListener('visibilitychange', visibilityHandler);
    visibilityHandler = null;
  }
  detachRealtime();
  unsubscribeAuth?.data.subscription.unsubscribe();
  unsubscribeAuth = null;
  started = false;
  signedInUser = null;
  setCloudSyncUserId(null);
  applyDeveloperFromUser(null);
  useCloudSyncStore.getState().setLocal();
}

/** 互換用。ストア更新の自動保存は cloudSync の 1 秒デバウンスへ委譲する。 */
export { scheduleCloudSave as scheduleAuthProgressPush } from '@/lib/supabase/cloudSync';
