// #603(5.271) 핵심 금액 카운트업 — 기준값 없음·같음·마스크·reduced-motion·캡처는 최종값 즉시, 펼침 상수, 제거 항목
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ROLL_FIRST_MS } from "@/lib/count-roller";
import { CountUp, stillText, countUpEase, lerpCount, resolveCountFrom } from "../count-up";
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
    expect(ROLL_FIRST_MS).toBe(800);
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
  it("홈 Hero(5.272 #607): 항상 켜짐(홈 이탈·재진입·복귀 모두 같은 경로)·캡처 제외, 마운트는 저장값 정적(진입 굴림 from 없음)", () => {
    const d = src(`${V}/home/dashboard.tsx`);
    expect(d).toContain("const rollOn = !!countUpNet && !screenshotMode;");
    expect(d).toContain("<CountUp value={netAsset} enabled={rollOn} instant={offscreen} defKey={activeTab} flushSeq={countUpSeq}");
    expect(d).not.toContain("from={");
    expect(d).toContain("countUpSeq={priceSyncSeq}");
  });
  it("필터 중 상세 Hero·실물은 스냅샷 대신 직전 값(④)", () => {
    expect(src(`${V}/detail/tabs/cash-tab.tsx`)).toContain('snapshotKey: activeCategory === "all" ? "cash" : undefined');
    expect(src(`${V}/detail/tabs/physical-tab.tsx`)).not.toContain("snapshotKey");
    expect(src(`${V}/detail/tabs/stock-tab.tsx`)).toContain('snapshotKey: currency === "KRW" && (countKey ?? "all") === "all" ? "stocks" : undefined');
  });
});

describe("CountUp(5.272) — 소스 가드: opacity 갱신 폐지·진입 판정 1회·즉시 교체", () => {
  it("Hero 숫자 opacity 갱신(fade)·armed·10초 창이 없다", () => {
    const s = src("components/ui/count-up.tsx");
    expect(s).not.toContain("animate-in");
    expect(s).not.toContain("armed");
    expect(s).not.toContain("HOME_SETTLE_MS");
    expect(src("lib/count-roller.ts")).not.toContain("opacity");
  });
  it("진입 판정은 마운트 1회, 정의 전환·instant는 즉시 교체(R7)", () => {
    const s = src("components/ui/count-up.tsx");
    expect(s).toContain("r.rollFrom(from)");
    expect(s).toContain("r.defSwitch()");
    expect(s).toContain("r.setInstant(off)");
    expect(s).toContain("prefersReducedMotion()");
  });
  it("D1/R6 홈: 변동 줄·도넛은 확정(committed) 기준, 굴림 중 변동 줄 opacity-0·종료 180ms", () => {
    const d = src(`${V}/home/dashboard.tsx`);
    expect(d).toContain("const changeSrc = rollOn ? committed.change : changeProp;");
    expect(d).toContain("netAsset={rollOn ? committed.net : netAsset}");
    expect(d).toContain('rolling ? "opacity-0" : "opacity-100"');
    expect(d).toContain("motion-safe:duration-[180ms]");
  });
  it("R8: 숨김은 소진하지 않는다(visibility 복귀 시 대기→flush), 복귀·재갱신 사슬 종료도 신호", () => {
    expect(src("components/ui/count-up.tsx")).toContain("r.visible()");
    const c = src("contexts/asset-data-context.tsx");
    expect(c).toContain("try { await resumePriceSyncInner(); } finally { setPriceSyncSeq((n) => n + 1); }");
    expect(c).toContain("if (!hasAssets) { setPriceSyncSeq((n) => n + 1); return; }");
  });
});

describe("F1 수정 — 대기(pending) 중 표시값 불변(렌더 레벨)", () => {
  it("활성 상태에서 목표가 먼저 바뀌어도(value=새 목표) 표시는 엔진 표시값(직전 확정값) 그대로", () => {
    expect(stillText({ enabled: true, shown: 1000, value: 1300, format: fmt })).toBe("1,000원");
    expect(stillText({ enabled: true, shown: 1000, value: 1500, format: fmt })).toBe("1,000원");
  });
  it("비활성(캡처·마스크·공유)은 목표값 그대로", () => {
    expect(stillText({ enabled: false, shown: 1000, value: 1300, format: fmt })).toBe("1,300원");
  });
  it("정적(대기 아님)에서는 shown===value라 같은 문자열", () => {
    expect(stillText({ enabled: true, shown: 1300, value: 1300, format: fmt })).toBe("1,300원");
  });
  it("소스: useRoller는 rolling일 때만 shown을 쓰던 분기를 갖지 않는다(대기 중에도 엔진 값)", () => {
    const s = src("components/ui/count-up.tsx");
    expect(s).not.toContain("shown: rolling ? shown : o.to");
    expect(s).toContain("shown: o.enabled ? shown : o.to");
    expect(s).toContain("stillText({ enabled, shown, value, format })");
  });
});

describe("F2 수정 — 주식 분류 칩은 정의 키(5.272 R7)", () => {
  it("소스: 상세·주식 Hero id에 분류 칩이 들어가고(전체일 때만 스냅샷 기준), defKey 전환은 defSwitch", () => {
    const t = src(`${V}/detail/tabs/stock-tab.tsx`);
    expect(t).toContain('id: `detail:stocks:${countKey ?? "all"}:${currency}`');
    expect(t).toContain("countKey={activeCategory}");
    expect(src("components/ui/count-up.tsx")).toContain("r.defSwitch()");
  });
});
