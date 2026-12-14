// #577 돈의 흐름 확인 카드·연결 행 — SSR 마크업 + 정적 규칙(문구·GA·저장 호출 위치). 수용 기준 A8~A13.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { buildRowModels, FlowConfirmCard } from "../flow-confirm-card";
import { LinkAccountRow, useLinkFlowState } from "../../../trade/link-account-row";
import type { AssetData } from "@/types/asset";
import type { FlowEstimate } from "@/lib/trade/flow-record";

const data: AssetData = {
  realEstate: [], stocks: [], crypto: [], yearlyNetAssets: [], transactions: [], cashTransactions: [], loanTransactions: [], cryptoTransactions: [],
  cash: [{ id: "a", type: "bank", name: "국민 CMA", balance: 1_200_000, currency: "KRW" }],
  loans: [{ id: "l", type: "credit", name: "신용대출", balance: 3_000_000, interestRate: 4, startDate: "2025-01-01" }],
  lastUpdated: "2026-01-01T00:00:00.000Z", nickname: "",
};
const row = (broker: string, side: "buy" | "sell", amountKrw: number): FlowEstimate => ({ kind: "stock", broker, side, amountKrw });
const props = { kind: "stock" as const, data, rates: { USD: 1400, JPY: 900 }, today: "2026-12-13", cashRefreshedAtIso: null as string | null, loanRefreshedAtIso: null as string | null, open: true, onApply: () => true, onSkip: () => {} };
const html = (rows: FlowEstimate[], o: Partial<typeof props> = {}) => renderToStaticMarkup(<FlowConfirmCard {...props} {...o} rows={rows} />);

describe("FlowConfirmCard — 행·기본값·경고", () => {
  it("C7 순매수 1행: 약 접두·금액 입력·반영·기록 안 함, 경고 없음, 기본 출처 = 현금 계좌", () => {
    const h = html([row("삼성증권", "buy", 1_000_000)]);
    expect(h).toContain('data-testid="flow-confirm-card"');
    expect(h).toContain('data-testid="flow-row-0"');
    expect(h).not.toContain('data-testid="flow-row-1"');
    expect(h).toContain("순매수");
    expect(h).toContain("1,000,000원");
    expect(h).toContain(">약<");
    expect(h).toContain('data-testid="flow-amount-input-0"');
    expect(h).toContain('data-testid="flow-apply"');
    expect(h).toContain('data-testid="flow-skip"');
    expect(h).not.toContain('data-testid="flow-warning"');
    expect(h).toContain("data-screenshot-hide");
    expect(h).toContain("국민 CMA 1,200,000원 → 200,000원"); // 미리보기: 전 → 후
    expect(h).toContain('aria-labelledby="flow-confirm-title"');
  });
  it("C8 순매도: 기본 `기록 안 함` + 경고 1줄, 반영 비활성", () => {
    const h = html([row("삼성증권", "sell", 1_250_000)]);
    expect(h).toContain("순매도");
    expect(h).toContain('data-testid="flow-warning"');
    expect(h).toContain("매도 대금으로 약 ");
    expect(h).toMatch(/data-testid="flow-apply"[^>]*disabled/);
  });
  it("C9 이중 차감(오늘 현금 맞춤): 기본 `기록 안 함` + 경고 문구", () => {
    const h = html([row("삼성증권", "buy", 500_000)], { cashRefreshedAtIso: "2026-12-13T01:00:00Z" });
    expect(h).toContain("이미 맞춘 현금 잔액에 들어간 금액일 수 있어요");
    expect(h).toMatch(/data-testid="flow-apply"[^>]*disabled/);
  });
  it("C12 3곳 이상은 합산 1행(flow-row-sum)·기본 기록 안 함, 2곳까지는 행 2개", () => {
    const three = html([row("A", "buy", 900_000), row("B", "buy", 800_000), row("C", "sell", 700_000)]);
    expect(three).toContain('data-testid="flow-row-sum"');
    expect(three).not.toContain('data-testid="flow-row-1"');
    expect(three).toContain("전체 3곳 합산");
    expect(three).toContain("A 외 2곳");
    const two = html([row("A", "buy", 900_000), row("B", "buy", 800_000)]);
    expect(two).toContain('data-testid="flow-row-0"');
    expect(two).toContain('data-testid="flow-row-1"');
    expect(two).not.toContain("flow-row-sum");
    expect(buildRowModels([row("A", "buy", 9), row("B", "sell", 4), row("C", "buy", 2)], "증권사")[0]).toMatchObject({ side: "buy", amountKrw: 7 });
  });
  it("접힘 상태(open=false)는 inert·aria-hidden — 마운트는 유지", () => {
    const h = html([row("삼성증권", "buy", 500_000)], { open: false });
    expect(h).toContain("grid-rows-[0fr]");
    expect(h).toContain('aria-hidden="true"');
  });
  it("A12 문구 전역 금지어 0: 자동·연동·동기화·유리·추천·권장", () => {
    const h = html([row("삼성증권", "buy", 1_250_000), row("키움증권", "sell", 400_000)]);
    expect(h.replace(/<[^>]+>/g, " ")).not.toMatch(/자동|연동|동기화|유리|추천|권장/);
  });
});

describe("LinkAccountRow — 미리 고름·부족분·상환 마크업", () => {
  function Row({ trade, ev, value = "cash:a" }: { trade: Parameters<typeof LinkAccountRow>[0]["trade"]; ev: Parameters<typeof LinkAccountRow>[0]["ev"]; value?: string }) {
    const flow = useLinkFlowState();
    return <LinkAccountRow data={data} trade={trade} reflected value={value} onChange={() => {}} ev={ev} flow={flow} />;
  }
  const trade = { type: "buy" as const, quantity: 1, price: 1_350_000, currency: "KRW" as const, date: "2026-12-10", name: "삼성전자" };
  it("부족하면 link-shortfall에 부족분 약 X원과 라디오 3개(대출 후보 있을 때 대출 포함)", async () => {
    const { evaluateLink } = await import("@/lib/trade/link-text");
    const { vi } = await import("vitest");
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-13T03:00:00Z"));
    const ev = evaluateLink(data, trade, "cash:a", true);
    const h = renderToStaticMarkup(<Row trade={trade} ev={ev} />);
    vi.useRealTimers();
    expect(h).toContain('data-testid="link-shortfall"');
    expect(h).toContain("부족분 약");
    expect(h).toContain("150,001원");
    for (const id of ["link-shortfall-deposit", "link-shortfall-loan", "link-shortfall-none"]) expect(h).toContain(`data-testid="${id}"`);
    expect(h).toContain('role="radiogroup"');
    expect(h).toContain('aria-label="부족분 처리"');
    expect(h).toContain("입금으로 함께 기록");
    expect(h.replace(/<[^>]+>/g, " ")).not.toMatch(/자동|연동|동기화|유리|추천|권장/);
  });
  it("대출 후보가 없으면 link-shortfall-loan DOM 0", async () => {
    const { evaluateLink } = await import("@/lib/trade/link-text");
    const { vi } = await import("vitest");
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-13T03:00:00Z"));
    const d2 = { ...data, loans: [] };
    const ev = evaluateLink(d2, trade, "cash:a", true);
    const h = renderToStaticMarkup(<LinkAccountRow data={d2} trade={trade} reflected value="cash:a" onChange={() => {}} ev={ev} flow={{ supply: { mode: "deposit" }, setSupply() {}, repayOn: false, setRepayOn() {}, repayLoanId: "", setRepayLoanId() {}, repayText: "", setRepayText() {}, reset() {} }} />);
    vi.useRealTimers();
    expect(h).toContain('data-testid="link-shortfall-deposit"');
    expect(h).not.toContain('data-testid="link-shortfall-loan"');
  });
  it("매도: `이 중 대출 상환` 토글(link-repay-toggle)", async () => {
    const { evaluateLink } = await import("@/lib/trade/link-text");
    const { vi } = await import("vitest");
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-13T03:00:00Z"));
    const sell = { ...trade, type: "sell" as const };
    const h = renderToStaticMarkup(<Row trade={sell} ev={evaluateLink(data, sell, "cash:a", true)} />);
    vi.useRealTimers();
    expect(h).toContain('data-testid="link-repay-toggle"');
    expect(h).toContain("이 중 대출 상환");
  });
});

describe("정적 규칙 — 저장 호출·GA·문구", () => {
  const read = (p: string) => readFileSync(path.resolve(__dirname, "../../../../../../..", p), "utf8");
  const files = ["app/(main)/_components/forms/asset-update/screenshot/flow-confirm-card.tsx", "app/(main)/_components/forms/trade/link-account-row.tsx", "lib/trade/flow-record.ts", "lib/trade/link-text.ts"];
  it("A12 화면 문구 소스에 자동·연동·동기화·유리·추천·권장 0건(주석 제외)", () => {
    for (const f of files) {
      const code = read(f).split("\n").filter((l) => !l.trim().startsWith("//") && !l.trim().startsWith("*") && !l.trim().startsWith("/*")).join("\n");
      const strings = [...code.matchAll(/["'`]([^"'`\n]*[가-힣][^"'`\n]*)["'`]/g)].map((m) => m[1]);
      expect(strings.filter((s) => /자동|연동|동기화|유리|추천|권장/.test(s)), f).toEqual([]);
    }
  });
  it("A13 GA: 반영·기록 안 함은 category만 보낸다(금액·티커·계좌명 0)", () => {
    const dlg = read("app/(main)/_components/forms/asset-update/screenshot/holdings-resync-dialog.tsx");
    expect(dlg).toMatch(/track\("feature_use", \{ category: "flow_confirm_apply" \}\)/);
    expect(dlg).toMatch(/track\("feature_use", \{ category: "flow_confirm_skip" \}\)/);
    expect(read("lib/trade/link-track.ts")).toMatch(/track\("feature_use", \{ category: "linked_trade" \}\)/);
  });
  it("flow 기록 생성 경로는 현금·대출 '맞춘 날'을 건드리지 않는다(순환 경고 방지)", () => {
    for (const f of ["lib/trade/flow-record.ts", "app/(main)/_components/forms/asset-update/screenshot/flow-confirm-card.tsx"]) expect(read(f)).not.toMatch(/markCategoryRefreshed/);
    const dlg = read("app/(main)/_components/forms/asset-update/screenshot/holdings-resync-dialog.tsx");
    expect(dlg).not.toMatch(/markCategoryRefreshed\("(cash|loan)"/);
  });
  it("종목 직접 수정(stock-input)은 돈의 흐름을 모른다(A11)", () => {
    expect(read("app/(main)/_components/forms/asset-update/input/stock-input.tsx")).not.toMatch(/flow-record|FlowConfirmCard|돈의 흐름/);
    expect(read("app/(main)/_components/forms/asset-update/input/crypto-input.tsx")).not.toMatch(/flow-record|FlowConfirmCard|돈의 흐름/);
  });
  it("A1 `기록 안 함`·닫기 경로는 saveData를 부르지 않는다 — handleFlowSkip은 상태·GA만", () => {
    const dlg = read("app/(main)/_components/forms/asset-update/screenshot/holdings-resync-dialog.tsx");
    const m = dlg.match(/const handleFlowSkip = \(\) => \{[\s\S]*?\n {2}\};/);
    expect(m).not.toBeNull();
    expect(m![0]).not.toMatch(/saveData|applyFlowItems/);
  });
});
