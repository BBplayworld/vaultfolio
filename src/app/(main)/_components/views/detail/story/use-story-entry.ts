"use client";

// 이야기 홈 진입 표식(5.280 ui v8 §4) — 소개 줄 닫음(story_promo_seen)·첫 진입 여부(story_visited). 값은 "1" 하나, 자산 데이터 아님.
// TopBar 아이콘과 홈 소개 줄이 같은 값을 보도록 window 이벤트로 동기화한다. SSR·hydration 일치를 위해 마운트 뒤에 읽는다(ready 전에는 아무것도 그리지 않는다).
import { useCallback, useEffect, useState } from "react";
import { STORAGE_KEYS } from "@/lib/local-storage";

const EVT = "story-entry-flags";
const read = (k: string): boolean => { try { return localStorage.getItem(k) === "1"; } catch { return false; } };
const write = (k: string) => { try { localStorage.setItem(k, "1"); } catch { /* 저장 실패해도 화면 상태는 이벤트로 반영 */ } window.dispatchEvent(new Event(EVT)); };

/** 홈에서 이야기로 들어왔는지(뒤로 라벨 `홈`용, 메모리 상태 — 저장 0). 상세·주식 타일 진입 때 false로 돌린다 */
let enteredFromHome = false;
export const markStoryFromHome = (v: boolean): void => { enteredFromHome = v; };
export const storyEnteredFromHome = (): boolean => enteredFromHome;

export function markStoryVisited(): void { write(STORAGE_KEYS.storyVisited); write(STORAGE_KEYS.storyPromoSeen); }

export function useStoryEntryFlags() {
  const [s, setS] = useState({ ready: false, promoSeen: true, visited: true });
  useEffect(() => {
    const on = () => setS({ ready: true, promoSeen: read(STORAGE_KEYS.storyPromoSeen), visited: read(STORAGE_KEYS.storyVisited) });
    on(); window.addEventListener(EVT, on); window.addEventListener("storage", on);
    return () => { window.removeEventListener(EVT, on); window.removeEventListener("storage", on); };
  }, []);
  const dismissPromo = useCallback(() => write(STORAGE_KEYS.storyPromoSeen), []);
  return { ...s, dismissPromo };
}
