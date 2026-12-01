'use client';

// ==========================================
// Apex Suite: Math Lab - User Store Hydrator
// ==========================================
// 全ページの layout に常駐し、次を順に行う:
// 1. LocalStorage から Zustand を復元
// 2. ログイン中ならクラウドの学習データを Pull して復元（完了後に isHydratedFromCloud = true）
// 3. Pull 完了後に限り、ストア変更を 1 秒デバウンスで user_app_data へ自動保存

import { useEffect } from 'react';

import { useDailyQuestStore } from '@/lib/store/dailyQuestStore';
import { useUserStore } from '@/lib/store/userStore';
import { useCloudSyncStore } from '@/lib/store/cloudSyncStore';
import { startAuthSync } from '@/lib/supabase/authSync';
import { startCloudSyncAutoPush } from '@/lib/supabase/cloudSync';

export default function UserStoreHydrator() {
  useEffect(() => {
    let cancelled = false;

    const hydrate = async () => {
      await useUserStore.persist.rehydrate();
      useUserStore.getState().importLegacyDiscoveredPatterns();
      useUserStore.getState().importLegacyPatternNotes();
      useUserStore.getState().refreshSubscriptionStatus();
      useUserStore.getState().touchDailyStreakAndEnergy();
      useUserStore.getState().setHasHydrated(true);

      await useDailyQuestStore.persist.rehydrate();
      useDailyQuestStore.getState().setHasHydrated(true);
      useDailyQuestStore.getState().ensureToday();

      if (cancelled) return;
      // 起動時は必ず「未 Pull」から始める。loadUserDataFromCloud が成功して
      // isHydratedFromCloud が true になるまで、自動保存（Upsert）は cloudSync 側で 100% ブロックされる。
      useCloudSyncStore.getState().setHydratedFromCloud(false);
      startCloudSyncAutoPush();
      startAuthSync();
    };

    void hydrate();
    // 7 日経過した瞬間にロックへ切り替えるため、トライアル期限を 1 分ごとに再判定する
    const trialTimer = window.setInterval(() => {
      useUserStore.getState().refreshSubscriptionStatus();
    }, 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(trialTimer);
    };
  }, []);

  return null;
}
