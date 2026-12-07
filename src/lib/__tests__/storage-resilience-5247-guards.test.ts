// #534(5.247) 커밋 ③ — T8 스냅샷·올해 자동 기록 보호(G3), 가져오기 보관(G4·C9), 안내 문구 S1~S6 정본 일치.
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { refreshTodayDailyRow } from "@/contexts/asset-data-context";
import {
  __resetStorageGuardsForTest, applyImportedPayload, getAssetData, getAssetReadStatus, localNeedsPreserve, saveAssetData,
  shouldSkipSnapshotWrites,
} from "../asset/asset-storage";
import * as copy from "../asset/storage-copy";
import { STORAGE_KEYS } from "../local-storage";
import { cashItem, emptyData, g, memoryStorage } from "./physical-fixtures";

const MAIN = STORAGE_KEYS.assetData;
const COPY = STORAGE_KEYS.assetDataUnreadable;
const TODAY = "2026-12-07"; // 월
const HOTEL = { id: "r1", type: "hotel", name: "호텔", purchasePrice: 1, currentValue: 1, purchaseDate: "2020-01-01" };
const BAD_CASH = { id: "cX", name: "", type: "bank", balance: 0, currency: "KRW" };
const ROW = { date: TODAY, netAsset: 123_456, financialAsset: 100_000 };

beforeEach(() => {
  g.window = Object.assign(globalThis, { dispatchEvent: () => true }) as never;
  g.localStorage = memoryStorage();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-07T03:00:00Z"));
});
afterEach(() => {
  __resetStorageGuardsForTest();
  vi.useRealTimers();
  delete g.window; delete g.localStorage;
});

const seed = (o: unknown) => localStorage.setItem(MAIN, typeof o === "string" ? o : JSON.stringify(o));
const dailyRaw = () => localStorage.getItem(STORAGE_KEYS.dailySnapshots);
const tryRefresh = () => refreshTodayDailyRow({ ...getAssetData(), cash: [cashItem("c9", 1)] }, { USD: 1400, JPY: 900 }, {} as never, TODAY);

describe("T8 스냅샷·올해 자동 기록 보호 (G3)", () => {
  it("정상(보류 0)이면 오늘 일별 행을 평소처럼 다시 쓴다(회귀 기준)", () => {
    seed({ ...emptyData(), cash: [cashItem("c1", 1000)] });
    localStorage.setItem(STORAGE_KEYS.dailySnapshots, JSON.stringify([ROW]));
    expect(shouldSkipSnapshotWrites()).toBe(false);
    expect(tryRefresh()).toBe(true);
    expect(dailyRaw()).not.toBe(JSON.stringify([ROW]));
  });

  it("보류 ≥1: 오늘 행 재계산이 쓰지 않고 기존 값이 그대로다", () => {
    seed({ ...emptyData(), cash: [cashItem("c1", 1000)], realEstate: [HOTEL] });
    localStorage.setItem(STORAGE_KEYS.dailySnapshots, JSON.stringify([ROW]));
    expect(shouldSkipSnapshotWrites()).toBe(true);
    expect(tryRefresh()).toBe(false);
    expect(dailyRaw()).toBe(JSON.stringify([ROW]));
  });

  it("전체 읽기 실패: 기록 0·기존 값 유지, 편집은 거부돼 0 → 1건 전환 자체가 생기지 않는다", () => {
    seed("{broken");
    localStorage.setItem(STORAGE_KEYS.dailySnapshots, JSON.stringify([ROW]));
    expect(shouldSkipSnapshotWrites()).toBe(true);
    expect(saveAssetData({ ...emptyData(), cash: [cashItem("c9", 1)] })).toBe(false);
    expect(getAssetData().cash).toEqual([]);
    expect(tryRefresh()).toBe(false);
    expect(dailyRaw()).toBe(JSON.stringify([ROW]));
  });

  it("보류만 있고 유효 항목이 0건인 상태에서 1건을 추가해도(0 → 1 전환) 기록은 건너뛴다", () => {
    seed({ ...emptyData(), realEstate: [HOTEL] });
    localStorage.setItem(STORAGE_KEYS.dailySnapshots, JSON.stringify([ROW]));
    saveAssetData({ ...getAssetData(), cash: [cashItem("c1", 5)] });
    expect(shouldSkipSnapshotWrites()).toBe(true);
    expect(tryRefresh()).toBe(false);
    expect(dailyRaw()).toBe(JSON.stringify([ROW]));
  });

  it("saveSnapshots(일별·월별·올해 자동 기록 쓰기 진입부)가 같은 가드를 쓴다", () => {
    const src = readFileSync(path.resolve(__dirname, "../../contexts/asset-data-context.tsx"), "utf8");
    const body = src.slice(src.indexOf("const saveSnapshots = useCallback("));
    expect(body.indexOf("shouldSkipSnapshotWrites()")).toBeGreaterThan(0);
    expect(body.indexOf("shouldSkipSnapshotWrites()")).toBeLessThan(body.indexOf("localStorage.setItem(STORAGE_KEYS.dailySnapshots"));
  });
});

describe("G4·C9 가져오기: 복사 후 교체", () => {
  it("로컬에 보류가 있으면 교체 전에 본 키 원문을 보관본에 복사하고, 새 데이터로 교체한다", () => {
    seed({ ...emptyData(), cash: [cashItem("c1", 1000), BAD_CASH], realEstate: [HOTEL] });
    const before = localStorage.getItem(MAIN)!;
    expect(localNeedsPreserve()).toBe(true);
    applyImportedPayload({ assetData: { ...emptyData(), cash: [cashItem("n1", 5)] } });
    expect(localStorage.getItem(COPY)).toBe(before);
    expect(getAssetData().cash.map((c) => c.id)).toEqual(["n1"]);
    expect(getAssetReadStatus().pendingCount).toBe(0); // 로컬 보류는 교체되고, 원문은 보관본에 남는다
  });

  it("가져오는 백업 안의 읽지 못하는 항목은 거부하지 않고 보류로 들어온다", () => {
    seed({ ...emptyData(), cash: [cashItem("c1", 1000)] });
    applyImportedPayload({ assetData: { ...emptyData(), cash: [cashItem("n1", 5)], realEstate: [HOTEL] } });
    expect(getAssetReadStatus().pendingCount).toBe(1);
    expect(JSON.parse(localStorage.getItem(MAIN)!).realEstate).toEqual([HOTEL]);
    expect(localStorage.getItem(COPY)).toBeNull(); // 로컬에 보류가 없었으므로 복사 불필요
  });

  it("보류도 읽기 실패도 없으면 복사하지 않는다(회귀 0)", () => {
    seed({ ...emptyData(), cash: [cashItem("c1", 1000)] });
    expect(localNeedsPreserve()).toBe(false);
    applyImportedPayload({ assetData: { ...emptyData(), cash: [cashItem("n1", 5)] } });
    expect(localStorage.getItem(COPY)).toBeNull();
  });

  it("공유 반영(replace 저장): 읽기 전용 원문은 교체되고 현재 보류는 붙지 않는다", () => {
    seed({ ...emptyData(), cash: [cashItem("c1", 1000)], realEstate: [HOTEL] });
    expect(saveAssetData({ ...emptyData(), cash: [cashItem("s1", 5)] }, { replace: true })).toBe(true);
    expect(JSON.parse(localStorage.getItem(MAIN)!).realEstate).toEqual([]);
    seed("{broken");
    expect(saveAssetData({ ...emptyData(), cash: [cashItem("s1", 5)] })).toBe(false); // 일반 저장은 거부
    expect(saveAssetData({ ...emptyData(), cash: [cashItem("s1", 5)] }, { replace: true })).toBe(true);
    expect(getAssetData().cash.map((c) => c.id)).toEqual(["s1"]);
  });

  it("이상 형식 payload(객체 아님·배열 필드 이상)는 거부하고 로컬을 건드리지 않는다", () => {
    seed({ ...emptyData(), cash: [cashItem("c1", 1000)] });
    const before = localStorage.getItem(MAIN);
    expect(() => applyImportedPayload({ assetData: { ...emptyData(), cash: "oops" } })).toThrow();
    expect(() => applyImportedPayload({ assetData: [1, 2] })).toThrow();
    expect(localStorage.getItem(MAIN)).toBe(before);
  });
});

describe("안내 문구 S1~S6 — 대표 확정본(5.247-copy.md)과 글자 단위 일치", () => {
  it("S1~S6", () => {
    expect(copy.S1_TITLE).toBe("일부 자산은 안전하게 보관 중이에요");
    expect(copy.s1Body(3)).toBe("이 앱에서 아직 볼 수 없는 자산 3건이 있어요. 새로고침하면 다시 보일 수 있어요.");
    expect(copy.S2_TITLE).toBe("자산은 안전하게 보관하고 있어요");
    expect(copy.S2_BODY).toBe("지금은 화면에 불러오지 못했어요. 새로고침하면 대부분 바로 해결돼요.");
    expect(copy.S2_SECONDARY).toBe("백업 파일에서 불러오기");
    expect(copy.S2_FOOT).toBe("새로고침으로 해결되지 않으면 '데이터 가져오기'로 백업 파일을 불러올 수 있어요. 지금 보관 중인 자산은 지우지 않아요.");
    expect(copy.S3_TITLE).toBe("동기화를 잠시 쉬고 있어요");
    expect(copy.S3_BODY).toBe("이 기기의 자산은 그대로 안전해요. 다른 기기의 자산을 보호하려고 보내기를 멈췄어요. 새로고침하면 이어져요.");
    expect(copy.s4Body(2)).toBe("이 앱에서 볼 수 없는 자산 2건은 따로 안전하게 보관해 둘게요. 백업을 가져온 뒤에도 지우지 않아요.");
    expect(copy.S5_TITLE).toBe("다른 기기의 자산이 비어 있어요");
    expect(copy.S5_BODY).toBe("이 기기의 자산은 아직 바꾸지 않았어요. 정말 그렇게 맞춰도 되는지 확인해 주세요. 맞추기 전에 지금 자산은 따로 보관해 둘게요.");
    expect([copy.S5_KEEP, copy.S5_APPLY]).toEqual(["이 기기 자산 유지", "비운 상태로 맞추기"]);
    expect(copy.S6_TITLE).toBe("보관본을 만들지 못했어요");
    expect(copy.S6_BODY).toBe("자산은 그대로 두었어요. 먼저 지금 데이터를 파일로 내려받아 두면 안전하게 이어갈 수 있어요.");
    expect([copy.S6_ACTION, copy.S6_CLOSE]).toEqual(["지금 데이터 내려받기", "닫기"]);
  });
});
