// #582 M2 — 제목 항목(C117 8시나리오·경계·금지 어휘)·합쳐짐 중복 0
import { describe, expect, it } from "vitest";
import { buildKrCloseMessage, buildMorningMessage, buildSettleMessage, marketTitleItem, mergePushPayloads, pushDueOn } from "../message";
import type { PushQuote } from "../quotes";

const idx = (label: string, rate: number): PushQuote => ({ label, kind: "index", rate, price: 100 });
const fx = (rate: number, price = 1385): PushQuote => ({ label: "환율", kind: "fx", rate, price });
const FORBID = /(급락|폭락|주의|기회|내 |보유|원(?!\())/;

describe("marketTitleItem — 선택 규칙", () => {
  it("큰 지수 중 절댓값 최대", () => expect(marketTitleItem([idx("S&P 500", -1.6), idx("나스닥", -2.4), fx(0.4)])).toBe("나스닥 -2.4%"));
  it("둘 다 큰 날(지수 2.0 · 환율 1.2) = 지수 우선", () => expect(marketTitleItem([idx("나스닥", 2.0), fx(1.2)])).toBe("나스닥 +2.0%"));
  it("환율만 큰 날 = 환율 등락률만(금액 0)", () => expect(marketTitleItem([idx("S&P 500", 0.3), idx("나스닥", 0.5), fx(1.2, 1402)])).toBe("환율 +1.2%"));
  it("큰 움직임 없음 = 등락 절댓값 최대 지수", () => expect(marketTitleItem([idx("S&P 500", -0.5), idx("나스닥", -0.8), fx(0.4)])).toBe("나스닥 -0.8%"));
  it("경계 1.9% 지수는 큰 움직임 아님(환율 1.0이 우선), 2.0%는 큰 움직임", () => {
    expect(marketTitleItem([idx("나스닥", 1.9), fx(1.0)])).toBe("환율 +1.0%");
    expect(marketTitleItem([idx("나스닥", 2.0), fx(1.0)])).toBe("나스닥 +2.0%");
  });
  it("최대가 0.0%이거나 지수가 없고 큰 환율도 없으면 null", () => {
    expect(marketTitleItem([idx("나스닥", 0.04), idx("S&P 500", -0.04)])).toBeNull();
    expect(marketTitleItem([fx(0.4)])).toBeNull();
    expect(marketTitleItem([])).toBeNull();
  });
});

describe("C117 표 8행(글자 단위)", () => {
  const us = [idx("S&P 500", -0.5), idx("나스닥", -0.8)];
  it("1 아침 매일, 평범", () => {
    const m = buildMorningMessage("2026-12-16", us, [fx(0.4)], "daily")!;
    expect(m.t).toBe("12/16 아침 시장 · 나스닥 -0.8%");
    expect(m.b).toBe("미국 12/15 종가 S&P 500 -0.5% · 나스닥 -0.8% | 환율 1,385원(+0.4%)");
  });
  it("2 아침 큰 날(지수)", () => {
    const m = buildMorningMessage("2026-12-16", [idx("S&P 500", -1.6), idx("나스닥", -2.4)], [fx(0.4)], "daily")!;
    expect(m.t).toBe("12/16 아침 시장 · 나스닥 -2.4%");
    expect(m.b).toBe("미국 12/15 종가 나스닥 -2.4% · S&P 500 -1.6% | 환율 1,385원(+0.4%)");
  });
  it("3 아침 큰 날(환율만)", () => {
    const m = buildMorningMessage("2026-12-16", [idx("S&P 500", 0.3), idx("나스닥", 0.5)], [fx(1.2, 1402)], "daily")!;
    expect(m.t).toBe("12/16 아침 시장 · 환율 +1.2%");
    expect(m.b).toBe("환율 1,402원(+1.2%) | 미국 12/15 종가 S&P 500 +0.3% · 나스닥 +0.5%");
  });
  it("4 지수 없음(미국 반복 거래일) = 현행 제목", () => {
    const m = buildMorningMessage("2026-11-27", [], [fx(0.4)], "daily")!;
    expect(m.t).toBe("11/27 아침 시장");
    expect(m.b).toBe("환율 1,385원(+0.4%) | 미국 11/26 휴장");
  });
  it("5 국내 16시", () => {
    const m = buildKrCloseMessage("2026-12-16", [idx("코스피", -0.4), idx("코스닥", -1.1), fx(0.3)], "daily")!;
    expect(m.t).toBe("12/16 국내 종가 · 코스닥 -1.1%");
    expect(m.b).toBe("코스피 -0.4% · 코스닥 -1.1% · 환율 1,385원(+0.3%)");
  });
  it("6·7 합쳐짐(head 결산·세금) = 제목 현행, 시장 줄 접미 중복 0", () => {
    const big = buildMorningMessage("2026-12-28", [idx("S&P 500", -1.6), idx("나스닥", -2.4)], [fx(0.4)], "daily")!;
    expect(big.t).toBe("12/28 아침 시장 · 나스닥 -2.4%");
    const settle = buildSettleMessage("2026-12-28");
    const merged = mergePushPayloads([big, settle])!;
    expect(merged.t).toBe("12월 결산이 열렸어요");
    expect(merged.b).toBe(`${settle.b}\n아침 시장 · ${big.b}`);
    expect(merged.b.match(/나스닥 -2\.4%/g)).toHaveLength(1);
    const tax = pushDueOn("2026-12-01")[0].payload;
    const mt = mergePushPayloads([big, tax])!;
    expect(mt.t).toBe("12월 세금 일정");
    expect(mt.b.split("\n")[1]).toBe(`아침 시장 · ${big.b}`);
    const kr = buildKrCloseMessage("2026-12-16", [idx("코스피", -2.2), fx(0.3)], "daily")!;
    expect(mergePushPayloads([kr, tax])!.b.split("\n")[1]).toBe(`국내 종가 · ${kr.b}`);
  });
  it("8 국내 휴장 = 시세 없음이면 null(발송 없음)", () => expect(buildKrCloseMessage("2026-12-16", [], "daily")).toBeNull());
  it("제목에 금지 어휘·원화 금액·쉼표 숫자 0", () => {
    const titles = [
      buildMorningMessage("2026-12-16", us, [fx(1.2, 1402)], "daily")!.t,
      buildMorningMessage("2026-12-16", [idx("S&P 500", -1.6), idx("나스닥", -2.4)], [fx(0.4)], "daily")!.t,
      buildKrCloseMessage("2026-12-16", [idx("코스피", -0.4), idx("코스닥", -1.1), fx(1.3, 1402)], "daily")!.t,
    ];
    for (const t of titles) {
      // 기존 제목 `국내 종가`가 `내 `에 걸리므로 금지 어휘는 새로 붙는 접미(` · ` 뒤)에만 적용한다
      expect(t.split(" · ").slice(1).join(" · ")).not.toMatch(FORBID);
      expect(t).not.toMatch(/\d,\d{3}/);
    }
  });
  it("pm2 발송 게이트는 제목 항목 기준과 별개(기존 20/10 그대로)", () => {
    expect(buildMorningMessage("2026-12-16", [idx("나스닥", 1.9)], [fx(0.9)], "pm2")).toBeNull();
    expect(buildMorningMessage("2026-12-16", [idx("나스닥", 2.0)], [], "pm2")?.t).toBe("12/16 아침 시장 · 나스닥 +2.0%");
  });
});

describe("M2 코드 판독 — 병합 라벨은 상수(r.t 미참조)", () => {
  it("message.ts에 제목 정규식 제거가 없다", async () => {
    const { readFileSync } = await import("fs");
    const src = readFileSync("src/lib/push/message.ts", "utf8");
    expect(src).toContain("MARKET_LINE_LABEL[r.m]");
    expect(src).not.toMatch(/r\.t\.replace/);
  });
});
