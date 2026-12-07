// #538(5.249) 복원 미리보기 순수 함수 — id 대응·입력 필드만 '값이 달라요'·입력값 기준 합계·비교 순서·읽기 상태 + 화면 문구 가드
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  buildRestorePreview, previewSideFromArchive, previewSideFromCurrent, previewSideFromPayload, summaryChips, inputAmount,
  formatArchiveTime, formatArchiveDay, formatRelativeTime, archiveAssetCount,
} from "../asset/archive-preview";
import { STORAGE_KEYS } from "../local-storage";
import { cashItem, emptyData } from "./physical-fixtures";
import type { AssetData } from "@/types/asset";

const rates = { USD: 1400, JPY: 900 };
const netOf = (d: AssetData) => (d.cash ?? []).reduce((s, c) => s + c.balance, 0) + (d.stocks ?? []).reduce((s, x) => s + x.quantity * x.currentPrice, 0);
const ctx = { rates, netOf };
const stock = (id: string, over: Record<string, unknown> = {}) => ({ id, category: "domestic", name: `종목${id}`, ticker: "005930", quantity: 10, averagePrice: 70000, currentPrice: 80000, currency: "KRW", purchaseDate: "2024-01-01", description: "", ...over });
const mainOf = (o: Record<string, unknown>) => JSON.stringify({ ...emptyData(), ...o });
const archiveEntry = (o: Record<string, unknown>, extras?: Record<string, string>) => ({ at: "2026-12-07T08:09:00.000Z", kind: "risk" as const, main: mainOf(o), physical: null, ...(extras ? { extras } : {}) });
const nowSide = (o: Record<string, unknown>, extras: Record<string, string> = {}) => previewSideFromCurrent({ ...emptyData(), ...o } as AssetData, 0, extras);

describe("buildRestorePreview", () => {
  it("사라짐 → 생김 → 값 다름 순, 종류 구분 없이 정렬", () => {
    const now = nowSide({ cash: [cashItem("c1", 100)], stocks: [stock("s1"), stock("s2")] });
    const then = previewSideFromArchive(archiveEntry({ cash: [cashItem("c2", 5)], stocks: [stock("s1", { quantity: 8 })] }))!;
    const p = buildRestorePreview(now, then, ctx);
    expect(p.items.map((i) => `${i.status}:${i.coll}`)).toEqual(["removed:stocks", "removed:cash", "added:cash", "changed:stocks"].sort((a, b) => ["removed", "added", "changed"].indexOf(a.split(":")[0]) - ["removed", "added", "changed"].indexOf(b.split(":")[0])).map((x) => x));
    expect(p.counts).toEqual({ removed: 2, added: 1, changed: 1 });
    expect(summaryChips(p).map((c) => c.label)).toEqual(["사라져요", "생겨요", "값이 달라요"]);
    const ch = p.items.find((i) => i.status === "changed")!;
    expect(ch.changes[0]).toMatchObject({ label: "수량", from: "10", to: "8" }); // 지금 값 → 그 상태 값
  });

  it("시세·환율만 다른 항목은 '값이 달라요'에 없다(자동 갱신 필드 제외 규칙 공유)", () => {
    const now = nowSide({ stocks: [stock("s1", { currentPrice: 80000, baseDate: "2026-12-07" })] });
    const then = previewSideFromArchive(archiveEntry({ stocks: [stock("s1", { currentPrice: 50000, baseDate: "2026-11-01", inactiveStatus: "halted" })] }))!;
    const p = buildRestorePreview(now, then, ctx);
    expect(p.counts.changed).toBe(0);
    expect(p.isSame).toBe(true);
  });

  it("종류별 합계는 입력값 기준(주식·코인 = 수량×매입가, 외화는 지금 환율) — 시세가 들어가지 않는다", () => {
    expect(inputAmount("stocks", stock("s", { quantity: 2, averagePrice: 10, currentPrice: 9999, currency: "USD" }), rates)).toBe(2 * 10 * 1400);
    expect(inputAmount("crypto", { quantity: 2, averagePrice: 100, currentPrice: 1 }, rates)).toBe(200);
    expect(inputAmount("cash", { balance: 500, currency: "JPY" }, rates)).toBe(500 * 9);
    expect(inputAmount("loans", { balance: 70 }, rates)).toBe(70);
    expect(inputAmount("realEstate", { currentValue: 1000, marketEstimate: 5 }, rates)).toBe(1000);
    const now = nowSide({ stocks: [stock("s1", { currentPrice: 1 })] });
    const then = previewSideFromArchive(archiveEntry({ stocks: [stock("s1", { currentPrice: 99999999 })], cash: [cashItem("c1", 300)] }))!;
    const p = buildRestorePreview(now, then, ctx);
    const row = Object.fromEntries(p.kindTotals.map((k) => [k.coll, k]));
    expect(row.stocks).toMatchObject({ now: 700000, then: 700000 });
    expect(row.cash).toMatchObject({ now: 0, then: 300 });
    expect(p.kindTotals.find((k) => k.coll === "loans")).toBeUndefined(); // 양쪽 0이면 숨김
    expect(p.hasForeign).toBe(false);
  });

  it("비교 방향은 '지금 → 그 상태': 순자산 두 값·거래 건수 행", () => {
    const now = nowSide({ cash: [cashItem("c1", 100)] });
    const then = previewSideFromArchive(archiveEntry({ cash: [cashItem("c1", 100)], cashTransactions: [{ id: "t1", cashId: "c1", type: "deposit", amount: 1, date: "2026-12-01", reflected: false, createdAt: "2026-12-01T00:00:00Z" }] }))!;
    const p = buildRestorePreview(now, then, ctx);
    expect(p.netNow).toBe(100);
    expect(p.txLines).toEqual([{ coll: "cashTransactions", label: "현금 거래", now: 0, then: 1 }]);
    expect(p.isSame).toBe(false);
  });

  it("읽기 상태: 일부만 읽힘(보류 건수) · 전체 읽기 실패 = null", () => {
    const e = archiveEntry({ cash: [cashItem("c1", 1)], cashTransactions: [{ id: "bad", type: "future-kind" }] });
    expect(previewSideFromArchive(e)!.heldCount).toBe(1);
    expect(previewSideFromArchive({ ...e, main: "{broken" })).toBeNull();
    expect(previewSideFromArchive({ ...e, main: null })).toBeNull();
    expect(archiveAssetCount(previewSideFromArchive(e)!)).toBe(1);
  });

  it("파일 payload: 실물 키가 없으면 지금 실물을 유지로 비교, 형식이 틀리면 null", () => {
    const cur = [{ id: "P1", name: "금", currentValue: 5 }];
    const side = previewSideFromPayload({ assetData: { ...emptyData(), cash: [cashItem("c1", 1)] } }, cur)!;
    expect(side.items.physicalAssets).toBe(cur);
    expect(previewSideFromPayload({ assetData: { ...emptyData(), cash: "x" } }, cur)).toBeNull();
  });

  it("함께 바뀌어요: 이름표·분류 표시·일별 기록이 다를 때만", () => {
    const extras = { [STORAGE_KEYS.stockLabels]: '{"A":"x"}', [STORAGE_KEYS.dailySnapshots]: JSON.stringify([{ date: "2099-01-01", netAsset: 1 }]) };
    const now = nowSide({}, extras);
    expect(buildRestorePreview(now, previewSideFromArchive(archiveEntry({}, extras))!, ctx).sideChanged).toBe(false);
    expect(buildRestorePreview(now, previewSideFromArchive(archiveEntry({}, { ...extras, [STORAGE_KEYS.stockLabels]: '{"A":"y"}' }))!, ctx).sideChanged).toBe(true);
    expect(buildRestorePreview(now, previewSideFromArchive(archiveEntry({}, { ...extras, [STORAGE_KEYS.dailySnapshots]: JSON.stringify([{ date: "2099-01-01", netAsset: 2 }]) }))!, ctx).sideChanged).toBe(true);
  });
});

describe("표기 도우미(KST)", () => {
  it("시각·날짜·상대 시각", () => {
    expect(formatArchiveTime("2026-12-07T08:09:00.000Z")).toBe("12월 7일 17:09");
    expect(formatArchiveDay("2026-12-07T08:09:00.000Z")).toBe("12월 7일");
    const t = Date.parse("2026-12-07T08:09:00.000Z");
    expect(formatRelativeTime("2026-12-07T08:08:30.000Z", t)).toBe("방금 전");
    expect(formatRelativeTime("2026-12-07T07:09:00.000Z", t)).toBe("1시간 전");
    expect(formatRelativeTime("2026-12-05T08:09:00.000Z", t)).toBe("2일 전");
  });
});

describe("문구·배선 가드(소스)", () => {
  const read = (p: string) => readFileSync(p, "utf8");
  const H = "src/app/(main)/_components/header-menu/";
  it("더보기 행 이름·부제 · 설정 화면 불변", () => {
    const tm = read(H + "tool-menu.tsx");
    expect(tm).toContain("백업 저장하기");
    expect(tm).toContain("불러오기·복원하기");
    expect(tm).toContain("백업 파일 또는 이 기기에 보관된 이전 상태");
    expect(tm).not.toContain("데이터 가져오기");
    expect(read(H + "settings-page.tsx")).not.toContain("불러오기·복원하기");
  });
  it("보안 문구 S-1은 1단계, S-2는 보관본 출처 2단계 출처 줄 아래에만 — 파일 출처·확인창·토스트에는 서버 문구 없음", () => {
    const rs = read(H + "restore-screens.tsx");
    expect(rs).toContain('SECURITY_LINE_SOURCE = "이 기기에만 보관돼요. 서버로 보내지 않고, 복원도 이 기기 안에서 해요."');
    expect(rs).toContain('SECURITY_LINE_PREVIEW = "서버를 거치지 않고 이 기기의 보관 상태에서 복원해요."');
    expect(rs).toMatch(/\{isArchive && <p data-testid="restore-security-preview"/);
    for (const f of [H + "import-confirm-host.tsx", "src/hooks/use-restore-apply.ts", H + "restore-entry-host.tsx"]) expect(read(f)).not.toMatch(/서버/);
  });
  it("'되돌릴 수 없으니' 문장 제거(가져오기·공유 확인창)", () => {
    expect(read(H + "import-confirm-host.tsx")).not.toContain("되돌릴 수 없으니");
  });
  it("토스트는 1개: 완료 토스트에 [되돌리기], 알림은 고정 id·8초·[보기]", () => {
    const h = read("src/hooks/use-restore-apply.ts");
    expect(h).toContain('"이 상태로 바꿨어요"');
    expect(h).toContain('"이 파일로 바꿨어요"');
    expect(h).toContain('label: "되돌리기"');
    expect(h).not.toMatch(/toast\.info/); // 파일 불러오기 때 추가 토스트(스냅샷·실물 안내) 금지
    const e = read(H + "restore-entry-host.tsx");
    expect(e).toContain("ARCHIVE_SAVED_TOAST_ID");
    expect(e).toContain("duration: 8000");
    expect(e).toContain('label: "보기"');
  });
  it("확인창은 조건부(armed·보류·밀림) — 그 밖에는 즉시 실행", () => {
    const h = read("src/hooks/use-restore-apply.ts");
    expect(h).toContain("confirmUnlinked: held || !!evictAt");
    expect(h).toContain('cs.status === "armed"');
  });
  it("확인 버튼은 brand, 비교 순서는 지금이 앞", () => {
    expect(read(H + "import-confirm-host.tsx")).toContain('buttonVariants({ variant: "brand", size: "lg" })');
    const rs = read(H + "restore-screens.tsx");
    expect(rs.indexOf("restore-networth-now")).toBeLessThan(rs.indexOf("restore-networth-then"));
    expect(rs.indexOf('<th scope="col" className="py-1 text-right font-medium">지금')).toBeLessThan(rs.indexOf(">그 상태</th>"));
  });
  it("ui-review: 상단바 뒤로 1개(화면 내 ‹ 제거)·history push 동기화·토스트 히트 40px·2단계 탭 숨김·확인창 여백", () => {
    const rs = read(H + "restore-screens.tsx");
    expect(rs).not.toContain("ChevronLeft");
    expect(rs).not.toContain("restore-back");
    const tb = read(H + "top-bar.tsx");
    expect(tb).toContain("restoreGoBack");
    expect(tb).toContain('"더보기"');
    const host = read(H + "restore-entry-host.tsx");
    expect(host).toContain("window.history.pushState");
    expect(host).toContain('addEventListener("popstate"');
    const css = read("src/app/globals.css");
    expect(css).toContain('[data-sonner-toast] [data-button]::after');
    expect(css).toContain('restore-step2');
    expect(read(H + "import-confirm-host.tsx")).toContain("mt-3 text-sm");
  });
});
