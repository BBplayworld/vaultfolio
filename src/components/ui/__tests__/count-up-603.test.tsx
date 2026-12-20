// #603(5.271) 핵심 금액 카운트업 — 기준값 없음·같음·마스크·reduced-motion·캡처는 최종값 즉시, 펼침 상수, 제거 항목
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CountUp, COUNT_UP_MS, countUpEase, lerpCount, resolveCountFrom } from "../count-up";
import { FOLD_CLOSE_MS, FOLD_OPEN_MS, foldMotion } from "@/lib/fold-motion";
import { countFromSession, snapshotCountFrom } from "@/lib/count-from";
import type { DailyAssetSnapshot } from "@/types/asset";

const V = "app/(main)/_components/views";
const src = (f: string) => readFileSync(path.join(process.cwd(), "src", f), "utf8");
const fmt = (v: number) => `${Math.round(v).toLocaleString("en-US")}원`;

describe("resolveCountFrom — 실제 기준값이 있고 끝값과 다를 때만", () => {
  it("없음·NaN·Infinity·같음 → null(모션 0)", () => {
    expect(resolveCountFrom(null, 100)).toBeNull();
    expect(resolveCountFrom(undefined, 100)).toBeNull();
    expect(resolveCountFrom(NaN, 100)).toBeNull();
    expect(resolveCountFrom(Infinity, 100)).toBeNull();
    expect(resolveCountFrom(100, 100)).toBeNull();
    expect(resolveCountFrom(100.2, 100)).toBeNull(); // 표시 단위(원)로 같음
  });
  it("다르면 그 값 — 0도 실제 기준값이면 허용(연출용 90% 같은 가짜 값은 만들지 않는다)", () => {
    expect(resolveCountFrom(90, 100)).toBe(90);
    expect(resolveCountFrom(0, 100)).toBe(0);
    expect(src("components/ui/count-up.tsx")).not.toMatch(/\* ?0\.9\b/);
  });
});

describe("countUpEase·lerpCount", () => {
  it("0→0, 1→1, 단조 증가, 중간부터 빠르게 올라 감속", () => {
    expect(countUpEase(0)).toBe(0);
    expect(countUpEase(1)).toBe(1);
    let prev = 0;
    for (let t = 0.05; t <= 1; t += 0.05) { const v = countUpEase(t); expect(v).toBeGreaterThanOrEqual(prev); prev = v; }
    expect(countUpEase(0.3)).toBeGreaterThan(0.6); // ease-out(.16,1,.3,1)
  });
  it("lerpCount 양끝은 정확히 from·to, 길이 0.8s", () => {
    expect(lerpCount(10, 110, 0)).toBe(10);
    expect(lerpCount(10, 110, 1)).toBe(110);
    expect(COUNT_UP_MS).toBe(800);
  });
});

describe("<CountUp> 첫 렌더 = 최종값 (hydration·캡처·마스크·비활성)", () => {
  it("기준값 있어도 첫 렌더(서버·캡처)는 최종 문자열만, 래퍼 0", () => {
    expect(renderToStaticMarkup(<CountUp value={1000} from={900} playKey="t1" format={fmt} />)).toBe("1,000원");
  });
  it("enabled=false(캡처·금액 숨김·공유 카드)·기준값 없음·같음도 최종 문자열 그대로", () => {
    expect(renderToStaticMarkup(<CountUp value={1000} from={900} enabled={false} playKey="t2" format={fmt} />)).toBe("1,000원");
    expect(renderToStaticMarkup(<CountUp value={1000} from={null} playKey="t3" format={fmt} />)).toBe("1,000원");
    expect(renderToStaticMarkup(<CountUp value={1000} from={1000} playKey="t4" format={fmt} />)).toBe("1,000원");
  });
  it("className을 주면 span 1개만", () => {
    expect(renderToStaticMarkup(<CountUp value={5} className="x" playKey="t5" format={fmt} />)).toBe('<span class="x">5원</span>');
  });
  it("소스: reduced-motion이면 굴리지 않고, 접근성 sr-only 최종값·aria-hidden 굴림·폭 고정 invisible", () => {
    const s = src("components/ui/count-up.tsx");
    expect(s).toContain("prefersReducedMotion()");
    expect(s).toContain("sr-only");
    expect(s).toContain("invisible");
    expect(s).toContain("aria-hidden");
    expect(s).not.toContain("aria-live");
  });
});

describe("snapshotCountFrom — 오늘 이전 마지막 일별 스냅샷의 같은 항목", () => {
  const snap = (date: string, stocks: number, physical?: number): DailyAssetSnapshot => ({
    date, netAsset: 0, financialAsset: 0, breakdown: { realEstate: 1, stocks, crypto: 2, cash: 3, loans: 4, ...(physical !== undefined ? { physical } : {}) },
  });
  it("오늘 날짜 행은 제외하고 가장 최근 이전 행", () => {
    const rows = [snap("2026-12-17", 10), snap("2026-12-19", 30), snap("2026-12-20", 99), snap("2026-12-18", 20)];
    expect(snapshotCountFrom(rows, "stocks", "2026-12-20")).toBe(30);
    expect(snapshotCountFrom(rows, "loans", "2026-12-20")).toBe(4);
  });
  it("breakdown 없음·항목 없음(과거 실물)·행 없음 → null", () => {
    expect(snapshotCountFrom([{ date: "2026-12-19", netAsset: 1, financialAsset: 1 }], "stocks", "2026-12-20")).toBeNull();
    expect(snapshotCountFrom([snap("2026-12-19", 5)], "physical", "2026-12-20")).toBeNull();
    expect(snapshotCountFrom([], "cash", "2026-12-20")).toBeNull();
  });
  it("세션 직전 값(④)은 모듈 메모리", () => {
    countFromSession.reset();
    expect(countFromSession.get("a")).toBeUndefined();
    countFromSession.set("a", 7);
    expect(countFromSession.get("a")).toBe(7);
    countFromSession.reset();
  });
});

describe("foldMotion — 열림 240 / 닫힘 180", () => {
  it("열림은 240ms (.2,.8,.2,1), 닫힘은 더 짧은 180ms (.4,0,.6,1), motion-safe 한정", () => {
    expect(FOLD_OPEN_MS).toBe(240);
    expect(FOLD_CLOSE_MS).toBe(180);
    expect(foldMotion(true)).toContain("duration-[240ms]");
    expect(foldMotion(true)).toContain("cubic-bezier(.2,.8,.2,1)");
    expect(foldMotion(false)).toContain("duration-[180ms]");
    expect(foldMotion(false)).toContain("cubic-bezier(.4,0,.6,1)");
    expect(foldMotion(true)).not.toContain("transition-all");
    for (const c of foldMotion(true).split(" ")) expect(c.startsWith("motion-safe:")).toBe(true);
  });
  it("단일 패널 5곳이 상수를 쓰고 옛 길이(200·300)·ease-out 전환은 남지 않는다. 목록 카드(Radix)는 즉시 유지", () => {
    for (const f of [`${V}/home/dashboard.tsx`, `${V}/detail/tabs/broker-totals-block.tsx`, `${V}/detail/tabs/exchange-totals-block.tsx`, `${V}/home/trial-banner.tsx`, `${V}/activity/asset-report-view.tsx`]) {
      const s = src(f);
      expect(s, f).toContain("foldMotion(");
    }
    expect(src(`${V}/home/dashboard.tsx`)).not.toMatch(/grid-template-rows[^"]*\] motion-safe:duration-200 ease-out/);
    expect(src(`${V}/detail/tabs/broker-totals-block.tsx`)).not.toContain("motion-safe:duration-300");
    expect(src(`${V}/home/trial-banner.tsx`)).not.toContain("motion-safe:duration-300");
  });
});

describe("제거·통일 항목", () => {
  const TABS = ["stock-tab", "cash-tab", "crypto-tab", "loan-tab", "real-estate-tab", "physical-tab"].map((n) => `${V}/detail/tabs/${n}.tsx`);
  it("첫 방문 막대 animate-pulse 0, 비중 막대 transition-[width] 0(상세 탭·범례·홈 지분 바·구성 막대)", () => {
    expect(src(`${V}/detail/tabs/stock-tab.tsx`)).not.toContain("animate-pulse");
    for (const f of [...TABS, `${V}/detail/share-bar-legend.tsx`, `${V}/home/dashboard.tsx`, `${V}/activity/composition-block.tsx`]) {
      expect(src(f), f).not.toContain("transition-[width]");
    }
  });
  it("홈 팁 박스 이중 진입(자체 slide-in)·내 종목 줄 글자별 fade 0, 쉐브론 tap-chev 통일", () => {
    expect(src(`${V}/home/home-tip-box.tsx`)).not.toContain("slide-in-from-bottom-2");
    const d = src(`${V}/home/dashboard.tsx`);
    expect(d.match(/motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200/g) ?? []).toHaveLength(0);
    expect(d).toContain("tap-chev");
    expect(src(`${V}/detail/tabs/stock-tab.tsx`)).toContain("tap-chev");
  });
});

describe("적용 범위 — 카운트업은 Hero 8곳만, 캡처·공유·마스크 0", () => {
  it("상세 6화면 + 종목 + 홈만 CountUp 사용", () => {
    const users = ["cash", "crypto", "loan", "real-estate", "physical", "stock"].map((n) => src(`${V}/detail/tabs/${n}-tab.tsx`));
    for (const s of users) expect(s).toContain("countUp={{");
    expect(src(`${V}/detail/stock-page/stock-page-view.tsx`)).toContain("<CountUp");
    expect(src(`${V}/home/dashboard.tsx`)).toContain("<CountUp");
    expect(src("app/(main)/_components/header-menu/share/share-card.tsx")).not.toContain("countUp=");
  });
  it("DetailSummaryHeader: 캡처(screenshotMode)·금액 숨김(•)이면 모션 끔", () => {
    const s = src(`${V}/detail/detail-summary-header.tsx`);
    expect(s).toContain("const countOn = !!countUp && !screenshotMode && !masked");
    expect(s).toContain('includes("•")');
  });
  it("홈 Hero: 첫 홈 1회(countUpNet=staggerPlay)·캡처 제외·변동 없음이면 기준값 null", () => {
    const d = src(`${V}/home/dashboard.tsx`);
    expect(d).toContain("countUpNet={staggerPlay}");
    expect(d).toContain("enabled={!!countUpNet && !screenshotMode}");
    expect(d).toContain("change && !change.negligible ? netAsset - change.deltaNet : null");
  });
  it("필터 중 상세 Hero·실물은 스냅샷 대신 직전 값(④)", () => {
    expect(src(`${V}/detail/tabs/cash-tab.tsx`)).toContain('snapshotKey: activeCategory === "all" ? "cash" : undefined');
    expect(src(`${V}/detail/tabs/physical-tab.tsx`)).not.toContain("snapshotKey");
    expect(src(`${V}/detail/tabs/stock-tab.tsx`)).toContain('snapshotKey: currency === "KRW" ? "stocks" : undefined');
  });
});

describe("시세 갱신 완료 신호 연동 · 값 변경 opacity · 변동 줄 정착(5.271 수정)", () => {
  it("withinSettleWindow — 마운트 뒤 1.5s 이내 완료만 굴림, 넘기면 생략", async () => {
    const { withinSettleWindow, COUNT_UP_SETTLE_MS } = await import("../count-up");
    expect(COUNT_UP_SETTLE_MS).toBe(1500);
    expect(withinSettleWindow(1000, 1000)).toBe(true);
    expect(withinSettleWindow(1000, 2500)).toBe(true);
    expect(withinSettleWindow(1000, 2501)).toBe(false);
  });
  it("armed=false(시세 완료 전)이면 기준값이 있어도 첫 렌더·이후 모두 저장값 정적 표시", () => {
    expect(renderToStaticMarkup(<CountUp value={1000} from={900} armed={false} playKey="t6" format={fmt} />)).toBe("1,000원");
  });
  it("소스: 훅은 armed·창 판정 전에는 굴리지 않고, 굴림 중 값이 바뀌어도 끝값만 따라간다(굴림 이후 값 변화 0)", () => {
    const s = src("components/ui/count-up.tsx");
    expect(s).toContain("if (!enabled || !armed) return;");
    expect(s).toContain("withinSettleWindow(mountedAt.current, performance.now())");
    expect(s).toContain("toRef.current");
  });
  it("소스: 굴림이 아닌 값 변경·재진입은 opacity 150ms(motion-safe), 숫자 즉시 교체 0", () => {
    const s = src("components/ui/count-up.tsx");
    expect(s).toContain("motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150");
    expect(s).toContain("prevValue.current !== value");
  });
  it("컨텍스트: 기존 시세 사슬 종료(priceChainBusyRef 0)에서만 priceSyncSettled=true, 저장 0", () => {
    const c = src("contexts/asset-data-context.tsx");
    expect(c.match(/if \(priceChainBusyRef\.current === 0\) setPriceSyncSettled\(true\)/g)).toHaveLength(2);
    expect(c).toContain("priceSyncSettled,");
  });
  it("홈 Hero: armed=priceSyncSettled, 변동 줄은 굴림 중 opacity-0(레이아웃 유지)·종료 시 180ms, 캡처·첫 홈 외에는 클래스 0", () => {
    const d = src(`${V}/home/dashboard.tsx`);
    expect(d).toContain("armed={countUpArmed}");
    expect(d).toContain("countUpArmed={priceSyncSettled}");
    expect(d).toContain("onPlaying={setCounting}");
    expect(d).toContain('counting ? "opacity-0" : "opacity-100"');
    expect(d).toContain("motion-safe:transition-opacity motion-safe:duration-[180ms]");
    expect(d).toContain("countUpNet && !screenshotMode ?");
  });
});
