// ==========================================
// Apex Suite: Math Lab - Cloud sync status
// ==========================================
// ヘッダーの接続インジケーターと、読み込み完了前の自動保存ブロック用。
// 学習データ自体は持たない。

import { create } from 'zustand';

export type CloudSyncStatus = 'local' | 'syncing' | 'synced' | 'error';

interface CloudSyncState {
  status: CloudSyncStatus;
  lastSyncedAt: string | null;
  errorMessage: string | null;
  isAuthenticated: boolean;
  /**
   * クラウドから最新データを Pull してストアへ反映し終えたか（初期値 false）。
   * false の間は saveUserDataToCloud（Upsert）を一切実行しない。
   * 空の新規端末がクラウド上の既存データを上書き消去するのを防ぐロック。
   */
  isHydratedFromCloud: boolean;
  /** 同期に使っているアカウントのメールアドレス（auth.getUser() 由来。表示専用） */
  accountEmail: string | null;
  setAccountEmail: (email: string | null) => void;
  setAuthenticated: (value: boolean) => void;
  setHydratedFromCloud: (value: boolean) => void;
  setLocal: () => void;
  setSyncing: () => void;
  setSynced: () => void;
  setError: (message: string) => void;
}

export const useCloudSyncStore = create<CloudSyncState>((set) => ({
  status: 'local',
  lastSyncedAt: null,
  errorMessage: null,
  isAuthenticated: false,
  isHydratedFromCloud: false,
  accountEmail: null,
  setAccountEmail: (email) => set({ accountEmail: email }),
  setAuthenticated: (value) =>
    set((state) => ({
      isAuthenticated: value,
      status: value ? state.status : 'local',
      errorMessage: value ? state.errorMessage : null,
      isHydratedFromCloud: value ? state.isHydratedFromCloud : false,
      accountEmail: value ? state.accountEmail : null,
    })),
  setHydratedFromCloud: (value) => set({ isHydratedFromCloud: value }),
  setLocal: () =>
    set({
      status: 'local',
      isAuthenticated: false,
      errorMessage: null,
      isHydratedFromCloud: false,
      accountEmail: null,
    }),
  setSyncing: () => set({ status: 'syncing', errorMessage: null }),
  setSynced: () =>
    set({
      status: 'synced',
      lastSyncedAt: new Date().toISOString(),
      errorMessage: null,
    }),
  setError: (message) => set({ status: 'error', errorMessage: message }),
}));

export function isCloudHydrated(): boolean {
  return useCloudSyncStore.getState().isHydratedFromCloud;
}
