"use client";

import { useEffect, type RefObject } from "react";
import { clampScroll, decidePillShrink, isKeyboardResize, PILL_IDLE_MS } from "@/lib/pwa/pill-shrink";

// 5.240 #520 — 스크롤 중 하단 알약 축소. React 상태 없이 ref 속성(data-shrunk)만 토글(리렌더 0). 저장·금액 무관.
export function usePillShrink(ref: RefObject<HTMLElement | null>, enabled: boolean) {
  useEffect(() => {
    const el = ref.current;
    if (!enabled || !el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return; // reduced-motion: 기능 끔
    let lastY = window.scrollY;
    let raf = 0;
    let idle: ReturnType<typeof setTimeout> | undefined;
    const set = (on: boolean) => {
      if (on) el.setAttribute("data-shrunk", "");
      else el.removeAttribute("data-shrunk");
    };
    const restore = () => {
      clearTimeout(idle);
      set(false);
    };
    const blocked = () => {
      const a = document.activeElement;
      const typing = !!a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.tagName === "SELECT" || (a as HTMLElement).isContentEditable);
      return typing || !!document.querySelector('[role="dialog"][data-state="open"]');
    };
    const frame = () => {
      raf = 0;
      const rawMax = src ? src.scrollHeight - src.clientHeight : document.documentElement.scrollHeight - window.innerHeight;
      const max = Math.max(rawMax, 0);
      const y = clampScroll(src ? src.scrollTop : window.scrollY, max);
      const r = decidePillShrink({ y, lastY, max, blocked: blocked() });
      lastY = y;
      if (r === "restore") return restore();
      if (r === "keep") return;
      set(true);
      clearTimeout(idle);
      idle = setTimeout(restore, PILL_IDLE_MS);
    };
    // iOS 설치 앱은 window 대신 내부 컨테이너가 스크롤될 수 있어 capture로 둘 다 받는다(스크롤 이벤트는 버블링하지 않음)
    let src: Element | null = null;
    let lastTop = 0; // 내부 컨테이너 직전 scrollTop — 가로 스크롤(scrollTop 불변)은 무시
    const onScroll = (e: Event) => {
      const t = e.target;
      src = t instanceof Element && t !== document.documentElement && t !== document.body ? t : null;
      if (src) {
        if (src.scrollTop === lastTop) return;
        lastTop = src.scrollTop;
      }
      if (!raf) raf = requestAnimationFrame(frame);
    };
    const vv = window.visualViewport;
    window.addEventListener("scroll", onScroll, { passive: true, capture: true });
    const onVv = () => { if (vv && isKeyboardResize(window.innerHeight, vv.height)) restore(); };
    el.addEventListener("pointerdown", restore);
    document.addEventListener("focusin", restore);
    window.addEventListener("open-add-asset-sheet", restore);
    vv?.addEventListener("resize", onVv);
    return () => {
      window.removeEventListener("scroll", onScroll, { capture: true });
      el.removeEventListener("pointerdown", restore);
      document.removeEventListener("focusin", restore);
      window.removeEventListener("open-add-asset-sheet", restore);
      vv?.removeEventListener("resize", onVv);
      if (raf) cancelAnimationFrame(raf);
      clearTimeout(idle);
    };
  }, [ref, enabled]);
}
