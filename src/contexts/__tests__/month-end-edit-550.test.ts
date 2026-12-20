// #550(5.253) 달·해 마지막 날 편집 → 이번 달 월 행·올해 '자동' 년도별 항목 반영
// 시계 고정: 12/31→1/2, 11/30→12/1, 23:59→00:01(월·연 경계), 일요일. 차단 조건·수동 항목 보호·편집 1회당 push 1회.
// 진입 저장(saveSnapshots)은 React 컨텍스트 안이라, 같은 수식(computeSnapshotRow)·같은 업서트 순서를 entrySave로 옮겨 재연한다.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  computeSnapshotRow, createEditDebouncer, refreshAfterEdit, refreshCurrentMonthRow, withCurrentYearAuto,
  SNAPSHOT_REFRESH_DEBOUNCE_MS,
} from "@/contexts/asset-data-context";
import { STORAGE_KEYS } from "@/lib/asset/asset-storage";
import { kstTodayString } from "@/lib/asset/import-inherit";
import { yearlyAutoCaption } from "@/lib/asset/yearly-auto";
import { pickYearEndSnapshot } from "@/lib/report/year-settlement";
import { pruneMonthlySnapshots } from "@/lib/report/settlement";
import type { AssetData, DailyAssetSnapshot, MonthlyAssetSnapshot, YearlyNetAsset } from "@/types/asset";
import type { ProfitRefResponse } from "@/app/api/finance/profit/route";

const RATES = { USD: 1400, JPY: 900 };
const REF: ProfitRefResponse = {} as ProfitRefResponse;
const DAILY = STORAGE_KEYS.dailySnapshots;
const MONTHLY = STORAGE_KEYS.monthlySnapshots;
const MAIN = STORAGE_KEYS.assetData;

function installStorage() {
  const m = new Map<string, string>();
  const ls = {
    getItem: vi.fn((k: string) => (m.has(k) ? m.get(k)! : null)),
    setItem: vi.fn((k: string, v: string) => { m.set(k, v); }),
    removeItem: (k: string) => { m.delete(k); },
    clear: () => m.clear(),
  };
  vi.stubGlobal("localStorage", ls);
  vi.stubGlobal("window", globalThis);
  return { m, ls };
}

const data = (cash: number, yearly: YearlyNetAsset[] = []): AssetData => ({
  realEstate: [], stocks: [], crypto: [],
  cash: [{ id: "c1", type: "bank", name: "계좌", balance: cash, currency: "KRW" }],
  loans: [{ id: "l1", type: "credit", name: "대출", balance: 3_000_000, interestRate: 4, startDate: "2025-01-01" }],
  yearlyNetAssets: yearly, transactions: [], cashTransactions: [], loanTransactions: [], cryptoTransactions: [], physicalAssets: [],
  lastUpdated: "2026-11-25T03:00:00.000Z", nickname: "",
} as unknown as AssetData);
const netOf = (d: AssetData) => computeSnapshotRow(d, RATES, REF).netAsset;

/** KST 시각으로 시계 고정 */
const clock = (kst: string) => vi.setSystemTime(new Date(`${kst}:00+09:00`));

describe("#550 편집 뒤 이번 달 월 행·올해 '자동' 항목", () => {
  let st: ReturnType<typeof installStorage>;
  /** 메모리의 자산 상태(React state 역할) */
  let state: AssetData;
  /** 이번 세션의 진입 저장 표지(lastSnapshotRef 역할) */
  let last: { date: string; refMap: ProfitRefResponse } | null;
  let assetSaves: number;

  const readDaily = (): DailyAssetSnapshot[] => JSON.parse(st.m.get(DAILY) ?? "[]");
  const readMonthly = (): MonthlyAssetSnapshot[] => JSON.parse(st.m.get(MONTHLY) ?? "[]");
  const monthRow = (month: string) => readMonthly().find((s) => s.month === month);
  const yearItem = (year: number) => state.yearlyNetAssets.find((y) => y.year === year);
  const persist = (next: AssetData) => { state = next; st.m.set(MAIN, JSON.stringify(next)); assetSaves++; };

  /** 진입 저장 — saveSnapshots의 일별·월별·년도별 업서트를 그대로 옮긴 것(일요일은 토요일 날짜로 일별 기록) */
  const entrySave = () => {
    const todayStr = kstTodayString();
    const month = todayStr.substring(0, 7);
    const year = Number(todayStr.substring(0, 4));
    const { netAsset, financialAsset, enrich } = computeSnapshotRow(state, RATES, REF);
    const sunday = new Date(`${todayStr}T00:00:00Z`).getUTCDay() === 0;
    const dailyDate = sunday ? new Date(Date.parse(`${todayStr}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10) : todayStr;
    st.m.set(DAILY, JSON.stringify([...readDaily().filter((s) => s.date !== dailyDate), { date: dailyDate, netAsset, financialAsset, ...enrich }]));
    const monthly = pruneMonthlySnapshots(readMonthly(), month).filter((s) => s.month !== month);
    monthly.push({ month, netAsset, financialAsset, ...enrich, date: todayStr } as MonthlyAssetSnapshot);
    st.m.set(MONTHLY, JSON.stringify(monthly.sort((a, b) => a.month.localeCompare(b.month))));
    persist({ ...state, yearlyNetAssets: [...state.yearlyNetAssets.filter((y) => y.year !== year), { year, netAsset, note: "자동" }].sort((a, b) => a.year - b.year) });
    last = { date: todayStr, refMap: REF };
  };
  /** 사용자 편집(현금 잔액 수정) — 저장만 한다. 디바운스 뒤 실행은 afterEdit */
  const editCash = (balance: number) => persist({ ...state, cash: [{ ...state.cash[0], balance }] });
  /** 편집 디바운스 실행 — 컨텍스트 effect와 같은 순서: refreshAfterEdit → 올해 '자동' 항목 */
  const afterEdit = (blocked = false) => {
    const todayStr = kstTodayString();
    const r = refreshAfterEdit({ last, blocked, todayStr, data: state, rates: RATES });
    if (r.monthNetAsset !== null) {
      const yearly = withCurrentYearAuto(state.yearlyNetAssets, Number(todayStr.substring(0, 4)), r.monthNetAsset);
      if (yearly) persist({ ...state, yearlyNetAssets: yearly });
    }
    return r;
  };
  const records = () => ({ daily: st.m.get(DAILY), monthly: st.m.get(MONTHLY), yearly: JSON.stringify(state.yearlyNetAssets) });

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    st = installStorage();
    state = data(10_000_000);
    last = null;
    assetSaves = 0;
    st.m.set(MAIN, JSON.stringify(state));
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it("12/31(목) 진입 → 현금 수정 → 종료 → 1/2 진입: 2026-12 월 행·2026 항목·닫힌 결산 끝값·캡션이 편집 뒤 값", () => {
    clock("2026-12-31T21:00");
    entrySave();
    const entryNet = netOf(state);
    editCash(25_000_000);
    const edited = netOf(state);
    expect(edited).not.toBe(entryNet);
    expect(afterEdit()).toEqual({ daily: true, monthNetAsset: edited });
    expect(monthRow("2026-12")).toMatchObject({ netAsset: edited, date: "2026-12-31" });
    expect(monthRow("2026-12")!.breakdown!.cash).toBe(25_000_000);
    expect(yearItem(2026)).toEqual({ year: 2026, netAsset: edited, note: "자동" });

    const decRow = JSON.stringify(monthRow("2026-12"));
    clock("2027-01-02T09:00");
    last = null; // 새 세션
    entrySave();
    expect(JSON.stringify(monthRow("2026-12"))).toBe(decRow); // 새해 진입 저장은 지난달 행을 건드리지 않는다
    expect(yearItem(2026)).toEqual({ year: 2026, netAsset: edited, note: "자동" });
    expect(pickYearEndSnapshot(readMonthly(), 2026)?.netAsset).toBe(edited);
    expect(yearlyAutoCaption(yearItem(2026)!, readMonthly())).toEqual({ year: 2026, date: "12/31" });
  });

  it("11/30(월) 진입 → 현금 수정 → 12/1 진입: 2026-11 월 행이 편집 뒤 값", () => {
    clock("2026-11-30T22:30");
    entrySave();
    editCash(7_000_000);
    const edited = netOf(state);
    expect(afterEdit().monthNetAsset).toBe(edited);
    const novRow = JSON.stringify(monthRow("2026-11"));
    expect(JSON.parse(novRow)).toMatchObject({ netAsset: edited, date: "2026-11-30" });
    clock("2026-12-01T08:00");
    last = null;
    entrySave();
    expect(JSON.stringify(monthRow("2026-11"))).toBe(novRow);
    expect(monthRow("2026-12")?.date).toBe("2026-12-01");
  });

  it.each([
    ["연 경계 12/31 23:59 → 1/1 00:01", "2026-12-31T23:59", "2027-01-01T00:01"],
    ["월 경계 11/30 23:59 → 12/1 00:01", "2026-11-30T23:59", "2026-12-01T00:01"],
    ["같은 달 안 자정 12/8 23:59 → 12/9 00:01", "2026-12-08T23:59", "2026-12-09T00:01"],
  ])("%s 편집: 일별·월 행·연도 항목 바이트 동일, assetData 추가 저장 0", (_n, enter, edit) => {
    clock(enter);
    entrySave();
    const before = records();
    clock(edit);
    editCash(99_000_000);
    const saves = assetSaves;
    expect(afterEdit()).toEqual({ daily: false, monthNetAsset: null });
    expect(records()).toEqual(before);
    expect(assetSaves).toBe(saves);
  });

  it("일요일(11/29) 편집(#557): 일별 행·assetData 바이트 동일, 월 행·올해 '자동' 항목만 편집 뒤 값(date=일요일, grade 보존)", () => {
    clock("2026-11-29T15:00");
    entrySave();
    const before = records();
    editCash(99_000_000);
    const edited = netOf(state);
    const r = afterEdit();
    expect(r).toEqual({ daily: false, monthNetAsset: edited });
    expect(records().daily).toBe(before.daily); // 토요일자 일별 행은 바이트 동일
    expect(monthRow("2026-11")).toMatchObject({ netAsset: edited, date: "2026-11-29" });
    expect(yearItem(2026)).toEqual({ year: 2026, netAsset: edited, note: "자동" });
  });

  it("말일이 일요일(2027-01-31) 편집 → 2/1 진입: 1월 결산 끝값·연 결산 '자동' 항목 = 편집값", () => {
    clock("2027-01-31T21:00");
    entrySave();
    editCash(41_000_000);
    const edited = netOf(state);
    expect(afterEdit().monthNetAsset).toBe(edited);
    const janRow = JSON.stringify(monthRow("2027-01"));
    expect(JSON.parse(janRow)).toMatchObject({ netAsset: edited, date: "2027-01-31" });
    clock("2027-02-02T09:00");
    last = null;
    entrySave();
    expect(JSON.stringify(monthRow("2027-01"))).toBe(janRow); // 다음 달 진입 저장은 지난달 행을 건드리지 않는다
    expect(yearItem(2027)?.note).toBe("자동");
  });

  it("일요일 편집도 차단·세션 저장 전·월 행 없음·수동 연 항목이면 쓰기 0(월 행 없으면 만들지 않음)", () => {
    clock("2026-11-29T15:00");
    entrySave();
    editCash(99_000_000);
    const before = records();
    expect(afterEdit(true)).toEqual({ daily: false, monthNetAsset: null });
    last = null;
    expect(afterEdit()).toEqual({ daily: false, monthNetAsset: null });
    expect(records()).toEqual(before);
    last = { date: "2026-11-29", refMap: REF };
    st.m.set(MONTHLY, JSON.stringify(readMonthly().filter((s) => s.month !== "2026-11")));
    const b2 = records();
    expect(afterEdit()).toEqual({ daily: false, monthNetAsset: null });
    expect(records()).toEqual(b2);
    // 수동 정정 항목은 덮지 않는다
    entrySave();
    persist({ ...state, yearlyNetAssets: [{ year: 2026, netAsset: 123, note: "직접 입력" }] });
    editCash(50_000_000);
    afterEdit();
    expect(state.yearlyNetAssets).toEqual([{ year: 2026, netAsset: 123, note: "직접 입력" }]);
  });

  it.each([
    ["차단(잠금·체험·preview·복원 직후)", () => afterEdit(true)],
    ["이번 세션 진입 저장 전(last 없음)", () => { last = null; return afterEdit(); }],
    ["보류 항목 있음(shouldSkipSnapshotWrites)", () => {
      st.m.set(MAIN, JSON.stringify({ ...state, realEstate: [{ id: "r1", type: "hotel" }] }));
      return afterEdit();
    }],
  ])("%s: 쓰기 0", (_n, run) => {
    clock("2026-12-31T21:00");
    entrySave();
    editCash(99_000_000);
    const before = records();
    expect(run()).toEqual({ daily: false, monthNetAsset: null });
    expect(records()).toEqual(before);
  });

  it("이번 달 월 행이 없으면 만들지 않는다(정본은 진입 저장) — 일별만 갱신, 연도 항목 불변", () => {
    clock("2026-12-31T21:00");
    entrySave();
    st.m.set(MONTHLY, JSON.stringify(readMonthly().filter((s) => s.month !== "2026-12")));
    editCash(99_000_000);
    const before = records();
    expect(afterEdit()).toEqual({ daily: true, monthNetAsset: null });
    expect(st.m.get(MONTHLY)).toBe(before.monthly);
    expect(JSON.stringify(state.yearlyNetAssets)).toBe(before.yearly);
  });

  it("올해 항목이 수동 정정(note가 '자동' 아님)이거나 없으면 덮지 않는다 — 월 행만 갱신", () => {
    clock("2026-12-31T21:00");
    entrySave();
    persist({ ...state, yearlyNetAssets: [{ year: 2025, netAsset: 1, note: "자동" }, { year: 2026, netAsset: 123, note: "직접 입력" }] });
    editCash(50_000_000);
    const saves = assetSaves;
    expect(afterEdit().monthNetAsset).toBe(netOf(state));
    expect(state.yearlyNetAssets).toEqual([{ year: 2025, netAsset: 1, note: "자동" }, { year: 2026, netAsset: 123, note: "직접 입력" }]);
    expect(assetSaves).toBe(saves);
    expect(withCurrentYearAuto([{ year: 2025, netAsset: 1, note: "자동" }], 2026, 5)).toBeNull(); // 항목 없음 → 생성 0
  });

  it("순자산이 바뀌지 않은 편집: assetData 추가 저장 0", () => {
    clock("2026-12-31T21:00");
    entrySave();
    persist({ ...state, nickname: "새 이름" });
    const saves = assetSaves;
    expect(afterEdit().daily).toBe(true);
    expect(assetSaves).toBe(saves);
  });

  it("다른 연도 항목·다른 달 행·다른 날 일별 행은 바이트 동일(편집 반영분만 달라진다, C143)", () => {
    clock("2026-11-30T10:00");
    entrySave();
    clock("2026-12-30T10:00");
    last = null;
    persist({ ...state, yearlyNetAssets: [{ year: 2025, netAsset: 77, note: "자동" }, ...state.yearlyNetAssets] });
    entrySave();
    clock("2026-12-31T21:00");
    last = null;
    entrySave();
    const nov = JSON.stringify(monthRow("2026-11"));
    const otherDaily = JSON.stringify(readDaily().filter((s) => s.date !== "2026-12-31"));
    editCash(31_000_000);
    afterEdit();
    expect(JSON.stringify(monthRow("2026-11"))).toBe(nov);
    expect(JSON.stringify(readDaily().filter((s) => s.date !== "2026-12-31"))).toBe(otherDaily);
    expect(yearItem(2025)).toEqual({ year: 2025, netAsset: 77, note: "자동" });
    expect(readMonthly().map((s) => s.month)).toEqual(["2026-11", "2026-12"]); // 행 수·순서 동일
  });

  it("월 행 grade 보존, 저장 형식(필드 집합)이 진입 저장과 같다(C218)", () => {
    clock("2026-12-31T21:00");
    entrySave();
    const grade = { overall: "A" } as unknown as MonthlyAssetSnapshot["grade"];
    st.m.set(MONTHLY, JSON.stringify(readMonthly().map((s) => ({ ...s, grade }))));
    const keysBefore = Object.keys(monthRow("2026-12")!).sort();
    editCash(31_000_000);
    afterEdit();
    expect(monthRow("2026-12")!.grade).toEqual(grade);
    expect(Object.keys(monthRow("2026-12")!).sort()).toEqual(keysBefore);
  });

  it("월 행 쓰기 예외: 월 행·연도 항목은 기존 값, 일별 행은 갱신된 값 그대로", () => {
    clock("2026-12-31T21:00");
    entrySave();
    editCash(31_000_000);
    const before = records();
    vi.spyOn(console, "error").mockImplementation(() => {});
    st.ls.setItem.mockImplementation((k: string, v: string) => { if (k === MONTHLY) throw new DOMException("full", "QuotaExceededError"); st.m.set(k, v); });
    expect(afterEdit()).toEqual({ daily: true, monthNetAsset: null });
    expect(st.m.get(MONTHLY)).toBe(before.monthly);
    expect(JSON.stringify(state.yearlyNetAssets)).toBe(before.yearly);
    expect(readDaily().find((s) => s.date === "2026-12-31")!.netAsset).toBe(netOf(state));
  });

  it("refreshCurrentMonthRow: 저장값 없음·파싱 불가 → null, 쓰기 0", () => {
    expect(refreshCurrentMonthRow(state, RATES, REF, "2026-12-31")).toBeNull();
    st.m.set(MONTHLY, "{broken");
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(refreshCurrentMonthRow(state, RATES, REF, "2026-12-31")).toBeNull();
    expect(st.m.get(MONTHLY)).toBe("{broken");
  });
});

describe("#550 편집 1회당 동기화 push 1회", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => vi.useRealTimers());
  const provider = readFileSync(path.resolve(__dirname, "../../lib/cloud-sync/cloud-sync-provider.tsx"), "utf8");
  const ctx = readFileSync(path.resolve(__dirname, "../asset-data-context.tsx"), "utf8");
  const PUSH_MS = Number(/AUTO_PUSH_DEBOUNCE_MS = (\d+)/.exec(provider)![1]);

  it("편집 → 800ms 뒤 연도 항목 저장(assetData 변경) → push 타이머가 다시 걸려 1회만 나간다", () => {
    // 동기화 provider의 자동 push effect와 같은 규칙: 편집 신호가 있을 때 assetData가 바뀌면 타이머를 지우고 다시 건다
    let pushes = 0;
    let editSignals = 0;
    let userEdit = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const onAssetDataChange = () => {
      if (!userEdit) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => { pushes++; userEdit = false; }, PUSH_MS);
    };
    const debouncer = createEditDebouncer(SNAPSHOT_REFRESH_DEBOUNCE_MS, () => { onAssetDataChange(); /* 연도 항목 저장 — 편집 신호 없음 */ });
    const userEdits = () => { editSignals++; userEdit = true; onAssetDataChange(); debouncer.onEdit(); };
    userEdits();
    vi.advanceTimersByTime(5000);
    expect(pushes).toBe(1);
    expect(editSignals).toBe(1);
    vi.advanceTimersByTime(10_000);
    expect(pushes).toBe(1);
  });

  it("자동 push는 편집 신호가 있을 때만, 타이머 1개를 지우고 다시 건다(provider 원문)", () => {
    expect(provider).toMatch(/if \(!userEditRef\.current\) return;\s*\n\s*if \(debounceRef\.current\) clearTimeout\(debounceRef\.current\);\s*\n\s*debounceRef\.current = setTimeout\(\(\) => \{ void runPush\(true\); \}, AUTO_PUSH_DEBOUNCE_MS\);/);
    expect(SNAPSHOT_REFRESH_DEBOUNCE_MS).toBeLessThan(PUSH_MS);
  });

  it("편집 디바운스 effect는 편집 신호를 다시 쏘지 않는다(재귀 0) — 연도 항목은 saveAssetDataNotify로만 저장", () => {
    const a = ctx.indexOf("const debouncer = createEditDebouncer(SNAPSHOT_REFRESH_DEBOUNCE_MS");
    const body = ctx.slice(a, ctx.indexOf("window.addEventListener(ASSET_USER_EDIT_EVENT, debouncer.onEdit)"));
    expect(a).toBeGreaterThan(0);
    expect(body).toContain("refreshAfterEdit(");
    expect(body).toContain("withCurrentYearAuto(");
    expect(body).toContain("saveAssetDataNotify(");
    for (const w of ["notifyAssetUserEdit", "dispatchEvent", "fetch(", "saveSnapshots("]) expect(body.includes(w)).toBe(false);
    const save = readFileSync(path.resolve(__dirname, "../../lib/asset/save-failure.ts"), "utf8");
    expect(save).not.toMatch(/notifyAssetUserEdit|ASSET_USER_EDIT_EVENT/);
  });
});
