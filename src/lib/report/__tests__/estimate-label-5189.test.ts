// 5.189 P2 — 이미 지난 변화를 어림한 원인 배지 문구 '예측'→'추정' 1:1(계산 무변경).
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { computeSettlementCauses } from "@/app/(main)/_components/views/activity/change-hero";
import { buildSettlementPrompt } from "@/lib/ai-prompts";
import type { AssetData } from "@/types/asset";

const A = "src/app/(main)/_components/views/activity";
const FILES = [`${A}/change-hero.tsx`, `${A}/settlement-view.tsx`, `${A}/asset-change-view.tsx`, `${A}/net-asset-chart.tsx`, "src/app/(main)/_components/views/home/dashboard.tsx", "src/lib/ai-prompts.ts"];

describe("원인 배지 문구 — 추정", () => {
  it("화면·프롬프트 소스에 배지용 '예측' 글자가 없다", () => {
    for (const f of FILES) {
      const src = readFileSync(f, "utf8");
      expect(src, f).not.toMatch(/"(일부 )?예측"|>예측</);
    }
  });
  it("시작 기록이 없으면(분해 불가) 전액 기록 안 된 변화 + 배지 '추정'", () => {
    const data = { stocks: [], crypto: [], cash: [], loans: [], realEstate: [], transactions: [], cashTransactions: [], loanTransactions: [], cryptoTransactions: [], yearlyNetAssets: [] } as unknown as AssetData;
    const r = computeSettlementCauses({
      start: null, end: null, live: {} as never, deltaNet: 1000, startDate: null, endDate: "2026-11-30",
      liveCash: 0, exchangeHistory: {}, assetData: data, rates: { USD: 1430, JPY: 925 },
    });
    expect(r.estimatedLabel).toBe("추정");
    expect(r.mapped.causes).toEqual([{ key: "unrecorded", amount: 1000, estimated: true }]);
  });
  it("결산 AI 질문 프롬프트의 원인 줄도 '(추정)'", () => {
    const p = buildSettlementPrompt({
      name: "9월", rangeLabel: "8/31 → 9/28", kind: "settled", longGap: false, gapDays: 28, prevValue: 100, currValue: 90, delta: -10, pct: -10,
      causes: [{ key: "unrecorded", amount: -10, estimated: true }], estimatedLabel: "추정",
    });
    expect(p).toContain("(추정)");
    expect(p).not.toContain("(예측)");
  });
});

describe("5.189 sr 공백 — '산 값' 꼬리표 앞 글자 공백", () => {
  it("꼬리표 span 앞에 공백 글자가 있고 ml-1 여백만으로 붙이지 않는다(DOM `…원 산 값`)", () => {
    const src = readFileSync(`${A}/profit-chart.tsx`, "utf8");
    expect(src).toContain(`{" "}<span data-testid="profit-stock-from-purchase" className="whitespace-nowrap">산 값`);
  });
});
