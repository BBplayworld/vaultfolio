"use client";

import { useState, useEffect, useCallback, useRef, type ReactNode } from "react";
import { track } from "@/lib/analytics/ga";
import { Lock, AlertTriangle, Delete } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Z_LAYER, ASSET_THEME } from "@/config/theme";
import { useAssetData } from "@/contexts/asset-data-context";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import { emitPwaUnlocked, isPwaLocked, markPwaAuthenticated, verifyPwaAuthPin, APP_LOCK_FORGOT_HELP } from "@/lib/pwa/app-lock";

const PIN_LENGTH = 4;
const KEYPAD_DIGITS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"] as const;

/**
 * 키패드 키 — 누르는 순간(pointerdown) 반영한다.
 * `click`은 pointerup 이후에 오므로 손가락을 뗄 때 입력돼 굼뜨게 느껴진다.
 * 접근성을 위해 click도 받되, 키보드·보조기술 활성화(detail===0)이면서
 * 직전 pointerdown이 없을 때만 통과시켜 중복 입력을 막는다.
 */
function KeypadKey({
  label,
  onPress,
  className,
  children,
}: {
  label: string;
  onPress: () => void;
  className?: string;
  children: ReactNode;
}) {
  const pressedAt = useRef(0);
  return (
    <Button
      type="button"
      variant="ghost"
      static
      aria-label={label}
      className={cn(
        // 테두리·배경 없는 72px 숫자 — 눌린 순간만 bg-muted 원형 하이라이트(hover 제거: 터치 sticky hover 방지).
        // touch-none: 세로 팬을 허용하면 iOS가 "탭 vs 스크롤"을 판별하느라 pointerdown을 늦춘다.
        // 잠금화면은 스크롤할 것이 없으므로 모호성을 없애 즉시 발화시킨다.
        "h-[72px] w-[72px] rounded-full bg-transparent text-2xl font-medium tabular-nums text-foreground hover:bg-transparent active:bg-muted transition-[background-color] duration-50 select-none touch-none [-webkit-tap-highlight-color:transparent] [@media(max-height:620px)]:size-16",
        className,
      )}
      onPointerDown={() => { pressedAt.current = Date.now(); onPress(); }}
      onClick={(e) => { if (e.detail === 0 && Date.now() - pressedAt.current > 500) onPress(); }}
    >
      {children}
    </Button>
  );
}

/**
 * 앱 잠금 화면.
 *
 * **소프트 키보드를 쓰지 않는다 — 포커스 가능한 입력 요소를 두지 않는 것이 이 화면의 규약이다.**
 * iOS standalone에서 소프트 키보드는 포커스 강탈·present/dismiss 경합에 취약해 앱 코드로
 * 결정론적 제어가 불가능했고(키패드가 열리려다 닫히는 반복), `focus()`/`blur()` 개입과
 * 오버레이 스크롤 컨테이너화로 오히려 고정 회귀를 만든 이력이 있다.
 * 자체 숫자패드는 원인이 무엇이든 그 경합 자체가 성립하지 않게 한다. 물리 키보드는 window keydown으로 받는다.
 */
// 입력된 PIN 점 색(다크 한정 장식) — 파랑·노랑·빨강·하늘, 값은 globals.css --accent-*
const PIN_DOT_COLORS = ["dark:bg-[var(--accent-blue)]", "dark:bg-[var(--accent-yellow)]", "dark:bg-[var(--accent-red)]", "dark:bg-[var(--accent-sky)]"];

export function PwaLockScreen() {
  const { unlockAndLoad } = useAssetData();
  const [locked, setLocked] = useState(false);
  const [pin, setPin] = useState("");
  const [failCount, setFailCount] = useState(0);
  const [checking, setChecking] = useState(false);
  const [mounted, setMounted] = useState(false);
  // PC는 물리 키보드로 네이티브 input에 직접 입력 — 소프트 키보드 금지 규약(위 주석)은
  // iOS standalone 포커스 강탈 버그가 원인이라 데스크톱에는 해당하지 않는다(2026-08).
  const isMobile = useIsMobile();
  const isPC = mounted && isMobile === false;
  // 검증 중 중복 실행 가드
  const checkingRef = useRef(false);
  // unlockAndLoad는 비메모 context value에서 와 식별자가 흔들린다 → deps에 넣지 않고 최신 참조만 유지
  const unlockRef = useRef(unlockAndLoad);
  useEffect(() => { unlockRef.current = unlockAndLoad; }, [unlockAndLoad]);

  useEffect(() => {
    setMounted(true);
    if (typeof window === "undefined") return;

    // 잠금 판정은 isPwaLocked() 단일 소스 (웹·PWA 모두 동작)
    if (isPwaLocked()) setLocked(true);
  }, []);

  const push = useCallback((d: string) => {
    if (checkingRef.current) return;
    setPin((p) => (p.length >= PIN_LENGTH ? p : p + d));
  }, []);

  const pop = useCallback(() => {
    if (checkingRef.current) return;
    setPin((p) => p.slice(0, -1));
  }, []);

  // 자동 제출은 별도 effect로 — 상태 updater 안에서 검증하면 StrictMode 이중 실행에 노출된다
  useEffect(() => {
    if (pin.length !== PIN_LENGTH || checkingRef.current) return;
    checkingRef.current = true;
    setChecking(true);
    void (async () => {
      const ok = await verifyPwaAuthPin(pin);
      setChecking(false);
      checkingRef.current = false;
      if (ok) {
        // ① 세션 인증부터 기록 — 이게 없으면 unlockAndLoad가 백그라운드 가드에 스스로 막힌다
        markPwaAuthenticated();
        setLocked(false);
        track("app_lock", { method: "unlock", result: "success" });
        // ② 로컬 로드를 먼저 끝내고 ③ 해제 이벤트로 원격 pull을 트리거한다.
        // 병렬로 두면 pull(clearAssetData→전체 교체)과 구 데이터 기준 시세·스냅샷 저장이
        // 동시에 진행돼 서로를 덮어쓴다. finally로 감싸야 unlockAndLoad가 throw해도
        // (스토리지 차단 환경에서 실제 가능) 해제 알림이 유실되지 않는다.
        try {
          await unlockRef.current();
        } finally {
          emitPwaUnlocked();
        }
      } else {
        setFailCount((c) => c + 1);
        track("app_lock", { method: "unlock", result: "pin_mismatch" });
        setPin("");
      }
    })();
  }, [pin]);

  // 물리 키보드(모바일 자체 숫자패드 화면 한정) — 포커스 대상이 없으므로 window에서 직접 받는다.
  // PC(isPC)는 네이티브 input이 포커스를 갖고 자체적으로 키 입력을 받으므로 중복 입력 방지를 위해 끈다.
  useEffect(() => {
    if (!locked || isPC) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key >= "0" && e.key <= "9") push(e.key);
      else if (e.key === "Backspace") pop();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [locked, isPC, push, pop]);

  if (!mounted || !locked) return null;

  return (
    <div className="fixed inset-0 bg-background flex flex-col items-center px-6 overflow-y-auto" style={{ zIndex: Z_LAYER.lock }}>
      {/* my-auto: 여유가 있으면 세로 중앙, 넘치면 위쪽이 잘리지 않고 아래로 스크롤(safe center) */}
      <div data-testid="lock-content" className="my-auto flex shrink-0 flex-col items-center gap-8 pt-6 pb-8 [@media(max-height:620px)]:gap-4 [@media(max-height:620px)]:pb-6">
      <div className="flex flex-col items-center gap-3">
        {/* 다크: 44px 그릇에 단색 링(파랑·노랑·빨강 각 1/3, 장식). 라이트는 현행 그대로(32px 아이콘만) */}
        <span data-testid="lock-ring" aria-hidden className="relative grid size-8 place-items-center dark:size-11">
          <svg viewBox="0 0 44 44" className="absolute inset-0 hidden -rotate-90 dark:block" fill="none" strokeWidth={2}>
            <circle cx="22" cy="22" r="21" strokeDasharray="43.98 87.96" strokeDashoffset="0" stroke="var(--accent-blue)" />
            <circle cx="22" cy="22" r="21" strokeDasharray="43.98 87.96" strokeDashoffset="-43.98" stroke="var(--accent-yellow)" />
            <circle cx="22" cy="22" r="21" strokeDasharray="43.98 87.96" strokeDashoffset="-87.96" stroke="var(--accent-red)" />
          </svg>
          <Lock data-testid="lock-icon" className="size-8 text-foreground" strokeWidth={1.75} />
        </span>
        <h1 className="text-lg font-bold">시크릿에셋</h1>
        <p className="text-sm text-muted-foreground">PIN을 입력해주세요</p>
      </div>

      {/* 입력 자릿수 표시 — 값을 담는 input이 아니라 순수 표시용 */}
      <div className="flex items-center gap-4" role="status" aria-label={`${pin.length}자리 입력됨`}>
        {Array.from({ length: PIN_LENGTH }, (_, i) => (
          <span
            key={i}
            className={cn(
              // 전환 없음 — 누르는 즉시 채워져야 반응이 빠르게 읽힌다
              "size-3.5 rounded-full",
              i < pin.length ? cn("bg-foreground", PIN_DOT_COLORS[i]) : "bg-muted-foreground/30",
            )}
          />
        ))}
      </div>

      {/* 오류 문구 슬롯 — 항상 마운트해 문구 유무로 레이아웃이 움직이지 않게 한다 */}
      <div data-testid="lock-error" className="min-h-5 -mt-4 flex shrink-0 items-center justify-center" role="alert" aria-live="polite">
        {failCount >= 3 ? (
          <div className="flex flex-col items-center gap-2">
            <div className={`flex items-center gap-1.5 text-sm ${ASSET_THEME.warningText}`}>
              <AlertTriangle className="size-3.5" />
              <span>PIN을 다시 확인해주세요</span>
            </div>
            <p data-testid="lock-forgot-help" className="max-w-xs text-center text-sm text-muted-foreground text-pretty break-keep [@media(max-height:620px)]:max-w-[18rem] [@media(max-height:620px)]:text-xs">{APP_LOCK_FORGOT_HELP}</p>
          </div>
        ) : failCount > 0 ? (
          <p className="text-sm text-muted-foreground">
            PIN이 일치하지 않습니다
          </p>
        ) : null}
      </div>

      {isPC ? (
        // PC: 물리 키보드로 직접 입력 — 소프트 키보드 포커스 강탈 버그는 iOS standalone 한정이라
        // 데스크톱에서는 네이티브 input을 막을 이유가 없다.
        <Input
          type="password"
          inputMode="numeric"
          autoComplete="off"
          autoFocus
          maxLength={PIN_LENGTH}
          value={pin}
          disabled={checking}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, PIN_LENGTH))}
          // 공용 Input은 다크모드에서 미포커스 시 border-0(배경 채움만)이라 어두운 배경 위에서
          // 잠금화면 input 위치를 찾기 어려움 — 이 화면에서만 포커스 때와 같은 border-ring을
          // 항상 노출(공용 input.tsx는 다른 화면에 영향 없게 그대로 두고 여기서만 오버라이드).
          className="h-12 w-48 rounded-xl text-center text-2xl tracking-[0.6em] tabular-nums dark:border dark:border-ring"
          aria-label="PIN 4자리"
        />
      ) : (
        <div role="group" aria-label="PIN 숫자 키패드" data-testid="lock-keypad" className={cn("grid grid-cols-3 gap-x-5 gap-y-2 w-fit", checking && "pointer-events-none opacity-60")}>
          {KEYPAD_DIGITS.map((d) => (
            <KeypadKey key={d} label={`숫자 ${d}`} onPress={() => push(d)}>
              {d}
            </KeypadKey>
          ))}
          <span aria-hidden className="size-[72px] [@media(max-height:620px)]:size-16" />
          <KeypadKey label="숫자 0" onPress={() => push("0")}>
            0
          </KeypadKey>
          <KeypadKey label="한 자리 지우기" onPress={pop}>
            <Delete className="size-6" />
          </KeypadKey>
        </div>
      )}
      </div>
    </div>
  );
}
