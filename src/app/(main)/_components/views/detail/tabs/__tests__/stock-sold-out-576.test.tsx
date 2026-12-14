// #576(5.258) 다 판 종목 — 목록·비중 바·범례 분리, 접힘 줄, 칩·빈 상태, 하위 행 필터와 묶음 삭제 개수, 펼친 행 진입·삭제, GA 1회(수용 1~6·9·11)
// jsdom 없음: 정적 렌더로 마크업을 보고, 클릭·펼침은 SoldOutSection이 돌려주는 엘리먼트 트리의 핸들러를 직접 호출한다.
import { beforeEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Stock } from "@/types/asset";

const state: { stocks: Stock[] } = { stocks: [] };
const RATES = { USD: 1400, JPY: 900 };
const spies = { navigate: vi.fn(), setTarget: vi.fn(), track: vi.fn(), preview: { on: false } };

vi.mock("@/contexts/asset-data-context", () => ({
  useAssetData: () => ({
    assetData: { stocks: state.stocks, transactions: [], loans: [], crypto: [], realEstate: [], physicalAssets: [], cryptoTransactions: [] },
    exchangeRates: RATES,
    getAssetSummary: () => ({ stockCurrencyGain: 0, totalValue: 1 }),
    dataResetVersion: 0,
    deleteStock: () => {}, deleteStocks: () => {}, saveData: () => {},
  }),
}));
vi.mock("@tanstack/react-query", () => ({ useQuery: () => ({ data: undefined, isError: false }), useQueryClient: () => ({}) }));
vi.mock("../../../../layout/navigation/navigation-context", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../../../../layout/navigation/navigation-context")>();
  return { ...mod, useAssetNavigation: () => ({ navigate: spies.navigate, view: { type: "detail", tab: "stocks" }, back: () => {}, slideDir: null }) };
});
vi.mock("@/stores/stock-page-store", () => ({ useStockPageStore: (sel: (s: unknown) => unknown) => sel({ setTarget: spies.setTarget, setTradesFromStockPage: () => {} }) }));
vi.mock("@/lib/analytics/ga", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/analytics/ga")>()), track: (...a: unknown[]) => spies.track(...a) }));
vi.mock("@/lib/cloud-sync/config", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/cloud-sync/config")>()), isPreviewEnv: () => spies.preview.on }));
vi.mock("@/hooks/use-price-history", () => ({ usePriceHistory: () => ({ data: undefined, isError: false, refetch: () => {} }) }));
vi.mock("@/lib/xray/use-xray-classifications", () => ({ useXrayClassifications: () => ({ tick: 0, progress: null }) }));
vi.mock("../../../activity/market-entry-line", () => ({
  useMarketEntryValue: () => ({ hasTickerStock: true, open: true }),
  MarketTileValue: () => <span />,
}));

import { SoldOutSection, StockCard, StockTab, __resetSoldOutOpenSent } from "../stock-tab";
import { computeStockMetrics } from "../../asset-detail-tabs";
import { visibleSubItems } from "@/lib/asset/sold-out";

const mk = (id: string, ticker: string, quantity: number, o: Partial<Stock> = {}): Stock => ({
  id, category: "domestic", name: `종목${id}`, ticker, quantity, averagePrice: 100, currentPrice: 200, currency: "KRW", purchaseDate: "2026-01-01", ...o,
} as Stock);
const html = (props: { showSoldOut?: boolean } = {}) => renderToStaticMarkup(<StockTab {...props} />);
const count = (h: string, re: RegExp) => (h.match(re) ?? []).length;

// 테스트에서 핸들러(onClick·onToggle)를 직접 부르므로 props 값은 any로 둔다
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type El = React.ReactElement<{ children?: React.ReactNode; [k: string]: any }>;
function find(node: React.ReactNode, pred: (e: El) => boolean, acc: El[] = []): El[] {
  if (Array.isArray(node)) node.forEach((n) => find(n, pred, acc));
  else if (React.isValidElement(node)) {
    const e = node as El;
    if (pred(e)) acc.push(e);
    find(e.props.children, pred, acc);
  }
  return acc;
}
const byId = (tree: React.ReactNode, id: string) => find(tree, (e) => e.props["data-testid"] === id)[0];

beforeEach(() => {
  state.stocks = [];
  spies.navigate.mockReset(); spies.setTarget.mockReset(); spies.track.mockReset();
  spies.preview.on = false;
  __resetSoldOutOpenSent();
});

describe("목록·비중 바·범례 (수용 1)", () => {
  it("다 판 종목은 목록 행·범례에서 0개, 줄은 `다 판 종목 1`", () => {
    state.stocks = [mk("a", "000001", 10), mk("b", "000002", 0)];
    const h = html();
    expect(h).toContain("종목a");
    expect(count(h, /data-testid="stock-legend-item"/g)).toBe(1);
    expect(h).toMatch(/data-testid="sold-out-section"/);
    expect(h).toMatch(/data-testid="sold-out-count"[^>]*>1</);
    // 다 판 행은 접힌 패널 안에 이름만 있다(목록 박스 안에는 종목b 카드가 없다)
    const list = h.slice(h.indexOf('data-testid="detail-list-box-stocks"'), h.indexOf('data-testid="sold-out-section"'));
    expect(list).not.toContain("종목b");
  });
  it("다 판 종목이 없으면 줄이 없다", () => {
    state.stocks = [mk("a", "000001", 10)];
    expect(html()).not.toContain('data-testid="sold-out-section"');
  });
  it("줄은 기본 접힘(aria-expanded false, 패널 inert)", () => {
    state.stocks = [mk("a", "000001", 10), mk("b", "000002", 0)];
    const h = html();
    expect(h).toMatch(/data-testid="sold-out-toggle"[^>]*aria-expanded="false"|aria-expanded="false"[^>]*data-testid="sold-out-toggle"/);
    expect(h).toMatch(/data-testid="sold-out-panel"[^>]*inert|inert[^>]*data-testid="sold-out-panel"/);
  });
});

describe("묶음 일부만 0주 (수용 4)", () => {
  const items = [mk("a", "000001", 5, { broker: "A증권" }), mk("b", "000001", 0, { broker: "B증권" })];
  it("목록에 남고(다 판 줄 없음), 펼침 하위 행에는 A만 있다", () => {
    state.stocks = items;
    expect(html()).not.toContain('data-testid="sold-out-section"');
    const rep = { ...items[0], quantity: 5 };
    const m = computeStockMetrics(rep, RATES, 1000, "KRW");
    const open = renderToStaticMarkup(
      <StockCard
        stock={rep} color="#5b6fbf" pct={m.pct} currentVal={m.currentVal} profit={m.profit} profitRate={m.profitRate}
        isForeign={m.isForeign} krwMul={m.krwMul} currencyGain={m.currencyGain} currencyGainRate={m.currencyGainRate}
        linkedLoans={[]} onDelete={() => {}} categoryLabels={["국내"]} defaultOpen exchangeRates={RATES} totalValue={1000}
        groupItems={items} subItems={visibleSubItems(items)}
      />,
    );
    expect(open).toContain("A증권");
    expect(open).not.toContain("B증권");
  });
  it("#580 수정: 0주를 뺀 보이는 하위 항목이 1개면 수정 버튼 활성(보이는 항목 id로 연다), 2개 이상이면 비활성", async () => {
    const card = (list: Stock[], rep: Stock) => {
      const m = computeStockMetrics(rep, RATES, 1000, "KRW");
      return renderToStaticMarkup(
        <StockCard
          stock={rep} color="#5b6fbf" pct={m.pct} currentVal={m.currentVal} profit={m.profit} profitRate={m.profitRate}
          isForeign={m.isForeign} krwMul={m.krwMul} currencyGain={m.currencyGain} currencyGainRate={m.currencyGainRate}
          linkedLoans={[]} onDelete={() => {}} categoryLabels={["국내"]} defaultOpen exchangeRates={RATES} totalValue={1000}
          groupItems={list} subItems={visibleSubItems(list)}
        />,
      );
    };
    const editBtn = (h: string) => /<button[^>]*title="수정"[^>]*>/.exec(h)?.[0] ?? "";
    expect(editBtn(card(items, items[0]))).not.toMatch(/ disabled=/);
    const two = [mk("a", "000001", 5, { broker: "A증권" }), mk("c", "000001", 3, { broker: "C증권" }), mk("b", "000001", 0, { broker: "B증권" })];
    expect(editBtn(card(two, two[0]))).toMatch(/ disabled=/);
    const { readFileSync } = await import("fs");
    const src = readFileSync("src/app/(main)/_components/views/detail/tabs/stock-tab.tsx", "utf8");
    expect(src).toContain("subItems![0].id : stock.id");
  });
  it("묶음 삭제·수정 비활성은 전체 항목 기준으로 남는다(소스 불변)", async () => {
    const { readFileSync } = await import("fs");
    const src = readFileSync("src/app/(main)/_components/views/detail/tabs/stock-tab.tsx", "utf8");
    expect(src).toMatch(/count: effectiveGroupItems\.length \}\)\)\) return;\n\s*if \(effectiveGroupItems\.length === 1\)/);
    expect(src).toContain("groupItems={groupItems}");
    expect(src).toContain("visibleSubItems(groupItems)");
  });
});

describe("칩·빈 상태 (수용 5)", () => {
  it("0주만 남은 분류는 칩이 없다", () => {
    state.stocks = [mk("a", "000001", 5), mk("b", "000002", 0, { category: "isa" })];
    const h = html();
    const row = h.slice(h.indexOf('data-testid="stock-category-row"'), h.indexOf('data-testid="broker-totals"') > 0 ? h.indexOf('data-testid="broker-totals"') : undefined);
    expect(row).toContain("국내");
    expect(row).not.toContain("ISA");
  });
  it("모두 0주면 '지금 가진 주식이 없어요'와 다 판 줄", () => {
    state.stocks = [mk("b", "000002", 0)];
    const h = html();
    expect(h).toContain("지금 가진 주식이 없어요");
    expect(h).toMatch(/data-testid="sold-out-count"[^>]*>1</);
    expect(count(h, /data-testid="stock-legend-item"/g)).toBe(0);
  });
  it("주식이 0개면 현행 문구", () => {
    state.stocks = [];
    const h = html();
    expect(h).toContain("등록된 주식이 없습니다.");
    expect(h).not.toContain('data-testid="sold-out-section"');
  });
});

describe("공유 받기·인증카드 (수용 6·9)", () => {
  it("showSoldOut=false면 줄이 DOM에 없고 빈 문구도 현행", () => {
    state.stocks = [mk("a", "000001", 5), mk("b", "000002", 0)];
    expect(html({ showSoldOut: false })).not.toContain("sold-out");
  });
  it("인증카드(share-card)는 StockCategorySection에 soldOutSlot을 넘기지 않는다", async () => {
    const { readFileSync } = await import("fs");
    const src = readFileSync("src/app/(main)/_components/header-menu/share/share-card.tsx", "utf8");
    expect(src).not.toContain("soldOutSlot");
    expect(src).not.toContain("SoldOutSection");
    expect(src).toContain('useFilteredStockData("all")');
  });
});

describe("펼친 행 진입·삭제 (수용 2·4·9)", () => {
  const group = [mk("a", "000001", 0, { broker: "A증권" }), mk("b", "000001", 0, { broker: "B증권" })];
  const single = mk("s", "000009", 0);
  const section = (items: Stock[], g: Map<string, Stock[]>, onDelete = vi.fn(), onDeleteGroup = vi.fn()) =>
    (SoldOutSection as unknown as (p: unknown) => React.ReactNode)({ items, groupedStocks: g, groupKeyOf: (s: Stock) => s.ticker || s.id, onDelete, onDeleteGroup });

  it("행을 누르면 묶음 전체 id로 종목 한 장이 열린다", () => {
    const tree = section([group[0]], new Map([["000001", group]]));
    byId(tree, "sold-out-open-a")!.props.onClick();
    expect(spies.setTarget).toHaveBeenCalledWith(expect.objectContaining({ groupStockIds: ["a", "b"], origin: "stocks", name: "종목a" }));
    expect(spies.navigate).toHaveBeenCalledWith({ type: "detail", tab: "stocks-item" });
  });
  it("단일 항목 삭제는 기존 확인 문구로 묻고 확인하면 onDelete", () => {
    const onDelete = vi.fn(); const onDeleteGroup = vi.fn();
    const confirmSpy = vi.fn(() => true);
    vi.stubGlobal("confirm", confirmSpy);
    const tree = section([single], new Map([["000009", [single]]]), onDelete, onDeleteGroup);
    byId(tree, "sold-out-delete-s")!.props.onClick();
    expect(confirmSpy).toHaveBeenCalledWith("'종목s' 삭제할까요?");
    expect(onDelete).toHaveBeenCalledWith("s");
    expect(onDeleteGroup).not.toHaveBeenCalled();
  });
  it("묶음이면 `N개 모두 삭제`로 묻고 전체 id를 지운다. 취소하면 아무것도 지우지 않는다", () => {
    const onDelete = vi.fn(); const onDeleteGroup = vi.fn();
    const confirmSpy = vi.fn(() => false);
    vi.stubGlobal("confirm", confirmSpy);
    const tree = section([group[0]], new Map([["000001", group]]), onDelete, onDeleteGroup);
    byId(tree, "sold-out-delete-a")!.props.onClick();
    expect(confirmSpy).toHaveBeenCalledWith("'종목a' 2개 모두 삭제할까요?");
    expect(onDeleteGroup).not.toHaveBeenCalled();
    confirmSpy.mockReturnValue(true);
    byId(tree, "sold-out-delete-a")!.props.onClick();
    expect(onDeleteGroup).toHaveBeenCalledWith(["a", "b"]);
    expect(onDelete).not.toHaveBeenCalled();
  });
  it("삭제 확인은 기존 deleteConfirmMessage를 재사용하고 새 문구가 없다", async () => {
    const { readFileSync } = await import("fs");
    const src = readFileSync("src/app/(main)/_components/views/detail/tabs/stock-tab.tsx", "utf8");
    const part = src.slice(src.indexOf("export function SoldOutSection"), src.indexOf("// `상세·주식·내 결정 보임`"));
    expect(part).toContain("deleteConfirmMessage(stock.name, { count: groupItems.length })");
  });
  it("항목이 0개면 구역이 DOM에 없다", () => {
    expect(section([], new Map())).toBeNull();
  });
});

describe("GA (수용 11)", () => {
  const tree = () => (SoldOutSection as unknown as (p: unknown) => React.ReactNode)({ items: [mk("s", "000009", 0)], groupedStocks: new Map(), groupKeyOf: (s: Stock) => s.id, onDelete: () => {}, onDeleteGroup: () => {} });
  const fold = (t: React.ReactNode) => find(t, (e) => typeof e.props.onToggle === "function")[0];
  it("처음 펼칠 때 1회만, 파라미터는 category·method뿐", () => {
    const t = tree();
    fold(t).props.onToggle(true);
    fold(t).props.onToggle(false);
    fold(t).props.onToggle(true);
    expect(spies.track).toHaveBeenCalledTimes(1);
    expect(spies.track).toHaveBeenCalledWith("feature_use", { category: "sold_out_list", method: "open" });
  });
  it("preview에서는 0회", () => {
    spies.preview.on = true;
    fold(tree()).props.onToggle(true);
    expect(spies.track).not.toHaveBeenCalled();
  });
});

describe("재매수 복귀 (수용 3)", () => {
  it("0주 항목에 1주가 쌓이면 같은 id로 목록에 돌아오고 다 판 줄이 사라진다", () => {
    state.stocks = [mk("a", "000001", 10), mk("b", "000002", 0)];
    expect(html()).toContain('data-testid="sold-out-section"');
    state.stocks = [mk("a", "000001", 10), mk("b", "000002", 1)];
    const h = html();
    expect(h).toContain("종목b");
    expect(h).not.toContain('data-testid="sold-out-section"');
    expect(count(h, /data-testid="stock-legend-item"/g)).toBe(2);
  });
});

describe("저장 데이터 불변 (수용 7①)", () => {
  it("목록 렌더·줄 펼침·행 진입 전후 localStorage 직렬화가 같다", () => {
    const store = new Map<string, string>([["secretasset_data", JSON.stringify({ stocks: [{ id: "b", quantity: 0 }] })]]);
    const writes = vi.fn();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { writes(k); store.set(k, v); },
      removeItem: (k: string) => store.delete(k),
    });
    const snap = () => JSON.stringify([...store.entries()]);
    const before = snap();
    state.stocks = [mk("a", "000001", 10), mk("b", "000002", 0)];
    html();
    const t = (SoldOutSection as unknown as (p: unknown) => React.ReactNode)({ items: [state.stocks[1]], groupedStocks: new Map(), groupKeyOf: (s: Stock) => s.id, onDelete: () => {}, onDeleteGroup: () => {} });
    find(t, (e) => typeof e.props.onToggle === "function")[0].props.onToggle(true);
    byId(t, "sold-out-open-b")!.props.onClick();
    expect(snap()).toBe(before);
    expect(writes).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

describe("삭제는 기존 거래 유지 규칙(keepTx) 그대로 (수용 9)", () => {
  it("0주 종목을 지워도 그 종목의 거래 기록은 남는다", async () => {
    const { planDeleteStocks } = await vi.importActual<typeof import("@/contexts/asset-data-context")>("@/contexts/asset-data-context");
    const tx = (id: string, stockId: string, type: "buy" | "sell") => ({ id, stockId, ticker: "000002", type, quantity: 5, price: 100, date: "2026-02-01", reflected: true });
    const data = {
      stocks: [mk("a", "000001", 10), mk("b", "000002", 0)], transactions: [tx("t1", "b", "buy"), tx("t2", "b", "sell"), tx("t3", "a", "buy")],
      loans: [], crypto: [], cash: [], realEstate: [], physicalAssets: [], cryptoTransactions: [],
    } as unknown as Parameters<typeof planDeleteStocks>[0];
    const next = planDeleteStocks(data, ["b"], RATES, "2026-12-13");
    expect(next.stocks.map((s) => s.id)).toEqual(["a"]);
    expect((next.transactions ?? []).map((t) => t.id).sort()).toEqual(["t1", "t2", "t3"]);
  });
});

describe("삭제 버튼 히트영역 40px 이상", () => {
  it("모바일 30px+5px×2, sm 34px+3px×2 — 이 행의 버튼에만 적용", async () => {
    const { readFileSync } = await import("fs");
    const src = readFileSync("src/app/(main)/_components/views/detail/tabs/stock-tab.tsx", "utf8");
    const part = src.slice(src.indexOf("export function SoldOutSection"), src.indexOf("// `상세·주식·내 결정 보임`"));
    expect(part).toContain("after:-inset-[5px] sm:after:-inset-[3px]");
    expect(src.match(/after:-inset-\[5px\]/g)).toHaveLength(1);
  });
});
