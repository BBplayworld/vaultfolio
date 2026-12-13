// #577 데이터 안전(수용 기준 A2·A3·A7) — 저장 스키마·저장 키·동기화 payload diff 0.
// 구버전 기기는 동결 사본(fixtures/frozen-schema-5160)으로 재현한다. 새 기록은 기존 필드·기존 id 접두(`ctx_`·`ltx_`)만 쓴다.
// 마이그레이션 코드가 없는 근거: ① 새 기록이 구버전 zod parse를 통과 ② 백업 왕복에서 id·잔액 동일 ③ 4.58 형식 연결 데이터를 그대로 읽는다.
import { beforeEach, describe, expect, it } from "vitest";
import { applyImportedPayload, buildExportPayload, getAssetData, saveAssetData } from "../asset/asset-storage";
import { buildLinkWithSupply, applyFlowItems } from "../trade/flow-record";
import { findLinkedRecord, FLOW_ID, planRemoveLink, removeLink, type LinkTrade } from "../trade/linked-record";
import { frozenAssetDataSchema, frozenDevice } from "./fixtures/frozen-schema-5160/loose";
import { emptyData, g, memoryStorage } from "./physical-fixtures";
import type { AssetData } from "@/types/asset";

const NOW = new Date("2026-12-13T03:00:00Z");
const TODAY = "2026-12-13";
const seed = (): AssetData => ({
  ...emptyData(),
  cash: [{ id: "a", type: "bank", name: "주거래", balance: 1_000_000, currency: "KRW" }],
  loans: [{ id: "l", type: "credit", name: "신용대출", balance: 5_000_000, interestRate: 4, startDate: "2025-01-01" }],
});
const trade = (type: "buy" | "sell", o: Partial<LinkTrade> = {}): LinkTrade => ({ id: "tx_1", type, quantity: 1, price: 1_350_000, currency: "KRW", date: "2026-12-10", name: "삼성전자", ...o });
const built = () => {
  const r = buildLinkWithSupply(seed(), trade("buy"), { kind: "cash", cashId: "a" }, { today: TODAY, now: NOW, stamp: "1765594800000_abc", supply: { mode: "loan", loanId: "l" } });
  if (!r.ok) throw new Error(r.reason);
  const f = applyFlowItems(r.data, [{ kind: "stock", side: "sell", broker: "삼성증권", source: { t: "cash", cashId: "a" }, amount: 100_000 }], { today: TODAY, now: NOW });
  if (!f.ok) throw new Error(f.reason);
  return f.data;
};
const json = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

beforeEach(() => { g.window = g; g.localStorage = memoryStorage(); });

describe("A2/A7a 새 → 이전: 구버전(동결 사본)이 새 기록을 일반 기록으로 읽는다", () => {
  it("zod parse 통과, 레코드 키·값 동일(새 필드 0), 잔액·건수 동일", () => {
    const data = built();
    const old = frozenAssetDataSchema.parse(json(data));
    expect(old.cashTransactions).toEqual(json(data.cashTransactions));
    expect(old.loanTransactions).toEqual(json(data.loanTransactions));
    expect(old.cash).toEqual(json(data.cash));
    expect(old.loans).toEqual(json(data.loans));
    const keys = new Set(data.cashTransactions.flatMap((t) => Object.keys(t)));
    expect([...keys].every((k) => ["id", "cashId", "type", "amount", "currency", "date", "memo", "reflected", "reflectedAt", "reflectionId", "createdAt"].includes(k))).toBe(true);
  });
  it("구버전 기기에서 거래를 삭제해도 짝 1개만 원복(같은 removeLink 경로), 일반 기록·잔액은 남는다", () => {
    on();
    frozenDevice.save(frozenAssetDataSchema.parse(json(built())));
    const old = json(frozenDevice.read()) as unknown as AssetData;
    const del = removeLink(old, "tx_1");
    expect(del.plan).not.toBeNull();
    expect(findLinkedRecord(del.data, "tx_1")).toBeNull();
    expect(del.data.cashTransactions.some((t) => t.id.startsWith(FLOW_ID.supplyCash))).toBe(true);
    expect(del.data.loanTransactions.some((t) => t.id.startsWith(FLOW_ID.supplyLoan))).toBe(true);
  });
  function on() { g.localStorage = memoryStorage(); }
});

describe("A2/A7b 백업 내보내기 → 가져오기 → 다시 내보내기: id·잔액·기록 diff 0", () => {
  it("flow 기록 포함 왕복 후 assetData 직렬화가 같다", () => {
    expect(saveAssetData(built())).toBe(true);
    const first = json(buildExportPayload());
    const before = getAssetData();
    applyImportedPayload(first);
    const after = getAssetData();
    expect(after.cashTransactions.map((t) => t.id).sort()).toEqual(before.cashTransactions.map((t) => t.id).sort());
    expect(after.loanTransactions.map((t) => t.id).sort()).toEqual(before.loanTransactions.map((t) => t.id).sort());
    expect(after.cash).toEqual(before.cash);
    expect(after.loans).toEqual(before.loans);
    const second = json(buildExportPayload());
    const strip = (p: Record<string, unknown>) => ({ ...(p.assetData as Record<string, unknown>), lastUpdated: 0 }); // 저장 시각만 다르다
    expect(strip(second)).toEqual(strip(first));
  });
  it("저장 키·payload 최상위 키 추가 0 — 새 키는 만들지 않는다", () => {
    saveAssetData(built());
    const payloadKeys = Object.keys(buildExportPayload()).sort();
    saveAssetData(seed());
    expect(Object.keys(buildExportPayload()).sort()).toEqual(payloadKeys);
    expect(Object.keys(g.localStorage as Storage).filter((k) => /flow/i.test(k))).toEqual([]);
  });
});

describe("A7c 4.58 형식 연결 데이터를 그대로 읽는다", () => {
  const old458 = (): AssetData => ({
    ...seed(),
    cash: [{ id: "a", type: "bank", name: "주거래", balance: 4_000_000, currency: "KRW" }],
    cashTransactions: [{ id: "ctx_link_tx_old", cashId: "a", type: "withdrawal", amount: 1_000_000, currency: "KRW", date: "2026-12-02", memo: "삼성전자 매수", reflected: true, reflectedAt: "2026-12-02T01:00:00.000Z", reflectionId: "ref_1", createdAt: "2026-12-02T01:00:00.000Z" }],
  });
  it("저장 → 읽기 값 불변, 연결 조회·삭제 계획이 종전과 같다", () => {
    saveAssetData(old458());
    const d = getAssetData();
    expect(d.cashTransactions[0].id).toBe("ctx_link_tx_old");
    expect(findLinkedRecord(d, "tx_old")?.kind).toBe("cash");
    expect(planRemoveLink(d, "tx_old")).toMatchObject({ kind: "cash", delta: 1_000_000, clamped: false });
  });
  it("새 버전이 4.58 연결 거래 옆에 부족분을 얹어도 기존 짝은 그대로(중복 연결 거부)", () => {
    const r = buildLinkWithSupply(old458(), trade("buy", { id: "tx_old" }), { kind: "cash", cashId: "a" }, { today: TODAY, now: NOW, supply: { mode: "deposit" } });
    expect(r).toEqual({ ok: false, reason: "duplicate" });
  });
});
