"use client";

import { createContext, useContext, useRef } from "react";

import { useStore, type StoreApi } from "zustand";

import { createPreferencesStore, PreferencesState } from "./preferences-store";

const PreferencesStoreContext = createContext<StoreApi<PreferencesState> | null>(null);

export const PreferencesStoreProvider = ({
  children,
  themeMode,
}: {
  children: React.ReactNode;
  themeMode: PreferencesState["themeMode"];
}) => {
  const storeRef = useRef<StoreApi<PreferencesState> | null>(null);

  storeRef.current ??= createPreferencesStore({ themeMode });

  return <PreferencesStoreContext.Provider value={storeRef.current}>{children}</PreferencesStoreContext.Provider>;
};

export const usePreferencesStore = <T,>(selector: (state: PreferencesState) => T): T => {
  const store = useContext(PreferencesStoreContext);
  if (!store) throw new Error("Missing PreferencesStoreProvider");
  return useStore(store, selector);
};

// Provider 밖(정적 마크업 테스트 등)에서도 쓰는 읽기 전용 — 쿠키 기본값과 같은 dark로 대신한다(5.198 웰컴 미리보기 이미지 1장 선택)
const FALLBACK_STORE = createPreferencesStore({ themeMode: "dark" });
export const useThemeModeOrDefault = (): PreferencesState["themeMode"] => {
  const store = useContext(PreferencesStoreContext);
  return useStore(store ?? FALLBACK_STORE, (s) => s.themeMode);
};
