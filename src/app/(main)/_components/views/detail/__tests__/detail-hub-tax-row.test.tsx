// 4.89 상세 허브 하단 세금 행 — 보조줄 분기(파생 일정 / 임박 주황 / 기본 문구)·진입·스크린샷 숨김
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const h = vi.hoisted(() => ({ target: "schedule" as "schedule" | "simulator", line: null as null | { dueLabel: string; title: string; imminent: boolean }, due: null as null | { dueLabel: string; title: string }, navigate: vi.fn() }));
vi.mock("@/contexts/asset-data-context", () => ({
  useAssetData: () => ({ assetData: { loans: [], stocks: [] }, exchangeRates: { USD: 1300, JPY: 900 }, getAssetSummary: () => ({}) }),
}));
vi.mock("@/lib/tax-utils", () => ({ taxEntryLine: () => h.line, taxEntryImminentLine: () => h.due, taxEntryTarget: () => h.target }));
vi.mock("../../../layout/navigation/navigation-context", () => ({ useAssetNavigation: () => ({ navigate: h.navigate }) }));
vi.mock("../../../layout/ui/hub-share-button", () => ({ HubShareButton: () => null }));
vi.mock("../../../layout/ui/kpi-card", () => ({ KpiCard: () => null }));

import { DetailHub } from "../detail-hub";

beforeEach(() => { h.target = "schedule"; h.line = null; h.due = null; h.navigate.mockClear(); });

describe("상세 허브 세금 행", () => {
  it("파생 일정 없으면 기본 문구, 주황 없음, 스크린샷 숨김·전폭 클래스", () => {
    const html = renderToStaticMarkup(<DetailHub />);
    expect(html).toContain('data-testid="detail-hub-tax-row"');
    expect(html).toContain("data-screenshot-hide");
    expect(html).toContain("lg:col-span-2");
    expect(html).toContain("세금 일정과 연말 절세 시뮬레이션");
    expect(html).not.toContain("text-orange-700");
  });
  it("임박이면 날짜만 주황, 아니면 muted", () => {
    h.line = { dueLabel: "12/1~12/15", title: "종합부동산세 신고·납부", imminent: true };
    const html = renderToStaticMarkup(<DetailHub />);
    expect(html).toContain("12/1~12/15");
    expect(html).toContain("종합부동산세 신고·납부");
    expect(html).toContain("text-orange-700");
    h.line = { dueLabel: "12/1~12/15", title: "종합부동산세 신고·납부", imminent: false };
    expect(renderToStaticMarkup(<DetailHub />)).not.toContain("text-orange-700");
  });
  it("5.211 시뮬 상태 C: 제목 연말 절세 시뮬레이션, 날짜 없는 보조줄", () => {
    h.target = "simulator";
    h.line = { dueLabel: "12/1~12/15", title: "종합부동산세 신고·납부", imminent: false };
    const html = renderToStaticMarkup(<DetailHub />);
    expect(html).toContain("연말 절세 시뮬레이션");
    expect(html).toContain("해외주식 · 세금 일정도 여기서");
    expect(html).not.toContain("종합부동산세");
    expect(html).not.toContain("text-orange-700");
    expect(html).not.toContain("세금 관리");
  });
  it("5.211 시뮬 상태 D: 임박 날짜만 주황, 제목은 시뮬", () => {
    h.target = "simulator";
    h.due = { dueLabel: "12/1~12/15", title: "종합부동산세 신고·납부" };
    const html = renderToStaticMarkup(<DetailHub />);
    expect(html).toContain("연말 절세 시뮬레이션");
    expect(html).toContain("해외주식 · ");
    expect(html).toContain("종합부동산세 신고·납부");
    expect(html).toContain('data-testid="detail-hub-tax-due"');
    expect(html).toContain("text-orange-700");
    expect(html).not.toContain("세금 일정도 여기서");
  });
  it("5.211 일정 상태 A·B: 제목 세금 관리", () => {
    expect(renderToStaticMarkup(<DetailHub />)).toContain(">세금 관리<");
  });
});
