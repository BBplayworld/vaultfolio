"use client";

import { useLayoutEffect, useRef, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { SEGMENT_TRACK_DARK, SEGMENT_ON_DARK, SEGMENT_PRESS } from "@/config/theme";

// 5.238 #516 — 새로 선택된 칸의 글자 span에만 pop 1회(.9→1.1→1, 240ms). 첫 렌더·reduced-motion은 모션 0.
// (5.239 #518: 선택 하단 brand 언더라인은 제거 — 선택 표시는 면(SEGMENT_ON_DARK)이 맡는다)
function useSegmentPop(groupRef: RefObject<HTMLDivElement>, activeKey: string | null) {
  const prevKey = useRef<string | null | undefined>(undefined);
  useLayoutEffect(() => {
    const first = prevKey.current === undefined;
    const changed = prevKey.current !== activeKey;
    prevKey.current = activeKey;
    if (first || !changed) return;
    const b = groupRef.current?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]');
    if (!b || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    (b.querySelector<HTMLElement>('[data-slot="label"]') ?? b).animate?.([{ transform: "scale(0.9)" }, { transform: "scale(1.1)", offset: 0.5 }, { transform: "none" }], { duration: 240, easing: "cubic-bezier(0.3, 0.9, 0.4, 1)" });
  });
}

type Option<T extends string> = { value: T; label: ReactNode; dataTutorial?: string; testId?: string };

// 카드 내부·페이지 컨텍스트 selector (segmented control). 모든 탭 UI의 공용 컴포넌트.
// size: sm(보조), md(기본), lg(1차 탭 등 강조). PC(lg)에서 한 단계씩 ↑
export function InlineSelector<T extends string>({
  value,
  onChange,
  options,
  size = "md",
  className,
  ariaLabel,
  disabledValues,
  disabledTitle,
  fullWidth = false,
  tight = false,
  currentPage = false,
}: {
  // null = 아직 고른 칸 없음(#239 이름표·점검 주기) — 썸 없이 그리고 첫 활성 칸이 Tab 순서에 들어간다
  value: T | null;
  onChange: (v: T) => void;
  options: readonly Option<T>[];
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
  ariaLabel?: string;
  disabledValues?: readonly T[];
  disabledTitle?: string;
  // 같은 폭 칸 + 미끄러지는 썸 + 화살표 키 이동(#32 r2). 기본 경로(false)는 변경 없음
  fullWidth?: boolean;
  // fullWidth 칸 좌우 padding 8→4px — 4칸 좁은 폭에서 `1개월`이 잘리지 않게(#4.78). 기본 false = 기존 그대로
  tight?: boolean;
  // 선택 칸에 aria-current="page"(화면 이동 내비로 쓸 때, #406). 기본 false = 기존 그대로
  currentPage?: boolean;
}) {
  if (fullWidth) return <FullWidthSelector value={value} onChange={onChange} options={options} className={className} ariaLabel={ariaLabel} disabledValues={disabledValues} disabledTitle={disabledTitle} tight={tight} />;
  const base =
    size === "sm" ? "text-xs px-1.5 py-1"
      // xl은 현재 top-bar.tsx 홈 화면 좌측(로고 옆 상세/성과)에서만 쓴다 — 로고와 박스 사이
      // 여백이 붙어 보인다는 피드백으로 px-4→px-3 축소(2026-09). 다른 소비처 생기면 영향 확인할 것.
      // 히트영역 40px(#580, C203): 보이는 높이 36(lg 32)는 그대로, 세로만 의사요소로 40까지(lg 실측 높이 35~38 → 3px씩). 가로는 칸 간격 2px뿐이라 확장하지 않는다
      : size === "xl" ? "relative text-lg md:text-xl font-bold px-3 py-1 lg:py-0.5 after:absolute after:inset-x-0 after:-inset-y-0.5 lg:after:-inset-y-[3px] after:content-['']"
        : size === "lg" ? "text-sm md:text-base px-3 py-2"
          : "text-sm px-2 py-1.5";
  return (
    <BasicSelector value={value} ariaLabel={ariaLabel} className={className}>
      {options.map((o, i) => {
        const active = value === o.value;
        const disabled = disabledValues?.includes(o.value) ?? false;
        return (
          <button
            key={`${o.value}-${i}`}
            type="button"
            role="radio"
            aria-checked={active}
            aria-current={currentPage && active ? "page" : undefined}
            disabled={disabled}
            title={disabled ? disabledTitle : undefined}
            data-tutorial={o.dataTutorial}
            data-testid={o.testId}
            onClick={() => onChange(o.value)}
            className={`${base} ${SEGMENT_PRESS} whitespace-nowrap shrink-0 rounded dark:rounded-md ${disabled
              ? "text-muted-foreground/40 cursor-not-allowed"
              : active
                ? `bg-background ${SEGMENT_ON_DARK} text-foreground font-semibold shadow-sm`
                : "text-muted-foreground hover:text-foreground"
              }`}
          >
            <span data-slot="label" className="inline-block">{o.label}</span>
          </button>
        );
      })}
    </BasicSelector>
  );
}

// 기본 경로 컨테이너 — 이동 언더라인 훅을 쓰려고 분리(자식 칸은 위 map 그대로)
function BasicSelector({ value, ariaLabel, className, children }: { value: string | null; ariaLabel?: string; className?: string; children: ReactNode }) {
  const groupRef = useRef<HTMLDivElement>(null);
  useSegmentPop(groupRef, value);
  return (
    <div
      ref={groupRef}
      role="radiogroup"
      aria-label={ariaLabel}
      className={`inline-flex items-center gap-0.5 rounded-md dark:rounded-lg bg-muted/60 ${SEGMENT_TRACK_DARK} p-0.5 ${className ?? ""}`}
    >
      {children}
    </div>
  );
}

// fullWidth 키 이동 — 비활성 칸은 건너뛰고 끝에서는 멈춘다(순환 없음). 대상이 없으면 현재 위치 유지
export function nextEnabledIndex(idx: number, key: string, disabled: readonly boolean[]): number {
  const enabled = disabled.map((d, i) => (d ? -1 : i)).filter((i) => i >= 0);
  if (enabled.length === 0) return idx;
  if (key === "Home") return enabled[0];
  if (key === "End") return enabled[enabled.length - 1];
  if (key === "ArrowRight" || key === "ArrowDown") return enabled.find((i) => i > idx) ?? idx;
  if (key === "ArrowLeft" || key === "ArrowUp") return [...enabled].reverse().find((i) => i < idx) ?? idx;
  return idx;
}

// 썸 위치 — 자기 폭(한 칸) 기준 translateX라 JS 측정이 필요 없다
export function thumbStyle(index: number, count: number): { width: string; transform: string } {
  return { width: `calc((100% - 0.25rem) / ${count})`, transform: `translateX(${index * 100}%)` };
}

function FullWidthSelector<T extends string>({ value, onChange, options, className, ariaLabel, disabledValues, disabledTitle, tight }: {
  value: T | null;
  onChange: (v: T) => void;
  options: readonly Option<T>[];
  className?: string;
  ariaLabel?: string;
  disabledValues?: readonly T[];
  disabledTitle?: string;
  tight?: boolean;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const groupRef = useRef<HTMLDivElement>(null);
  const disabled = options.map((o) => disabledValues?.includes(o.value) ?? false);
  const activeIdx = options.findIndex((o) => o.value === value);
  // 로빙 tabindex — 선택 칸(없으면 첫 활성 칸)만 Tab 순서에 들어간다
  const focusIdx = activeIdx >= 0 && !disabled[activeIdx] ? activeIdx : disabled.indexOf(false);
  useSegmentPop(groupRef, activeIdx >= 0 ? String(activeIdx) : null);
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    const next = nextEnabledIndex(focusIdx, e.key, disabled);
    if (next === focusIdx || next < 0) return;
    onChange(options[next].value);
    refs.current[next]?.focus();
  };
  return (
    <div
      ref={groupRef}
      role="radiogroup"
      aria-label={ariaLabel}
      onKeyDown={onKeyDown}
      className={`relative grid rounded-lg bg-muted/70 ${SEGMENT_TRACK_DARK} p-0.5 ${className ?? ""}`}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {activeIdx >= 0 && (
        <span
          aria-hidden
          data-slot="thumb"
          className={`pointer-events-none absolute inset-y-0.5 left-0.5 rounded-md bg-card ${SEGMENT_ON_DARK} shadow-sm motion-safe:transition-[transform] motion-safe:duration-200 motion-safe:ease-[cubic-bezier(0.2,0.8,0.2,1)]`}
          style={thumbStyle(activeIdx, options.length)}
        />
      )}
      {options.map((o, i) => {
        const active = i === activeIdx;
        return (
          <button
            key={`${o.value}-${i}`}
            ref={(el) => { refs.current[i] = el; }}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={i === focusIdx ? 0 : -1}
            disabled={disabled[i]}
            title={disabled[i] ? disabledTitle : undefined}
            data-tutorial={o.dataTutorial}
            data-testid={o.testId}
            onClick={() => onChange(o.value)}
            className={`relative min-h-10 min-w-0 truncate rounded-md ${tight ? "px-1" : "px-2"} text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50 ${SEGMENT_PRESS} ${disabled[i]
              ? "text-muted-foreground/40 cursor-not-allowed"
              : active
                ? "text-foreground font-semibold"
                : "text-muted-foreground hover:text-foreground"
              }`}
          >
            <span data-slot="label" className="inline-block max-w-full truncate align-middle">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}
