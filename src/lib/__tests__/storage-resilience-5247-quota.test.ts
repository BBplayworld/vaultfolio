// #534(5.247) 의심3 — 보관 키(최대 1.5M자)가 정상 저장(본 키·스냅샷)을 Quota로 막지 않는다 + M2 보류 중 Hero 증감·원인 숨김.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getAssetData, preserveLocalRawBeforeReplace, readArchivedRaw, saveAssetData, setItemRelievingArchive } from "../asset/asset-storage";
import { STORAGE_KEYS } from "../local-storage";
import { CauseBars, ChangeHero } from "@/app/(main)/_components/views/activity/change-hero";
import { cashItem, emptyData, g, memoryStorage } from "./physical-fixtures";

const MAIN = STORAGE_KEYS.assetData;
const CAP = 2_500_000; // 한도 모의(약 250만 자)

/** 값 길이 합이 CAP을 넘으면 setItem이 QuotaExceededError */
function cappedStorage(): Storage {
  const real = memoryStorage();
  return new Proxy(real, {
    get: (t, p) => {
      if (p !== "setItem") return Reflect.get(t, p);
      return (k: string, v: string) => {
        const total = Object.keys(t).reduce((n, key) => n + (key === k ? 0 : (t.getItem(key) ?? "").length), 0) + v.length;
        if (total > CAP) throw new DOMException("full", "QuotaExceededError");
        t.setItem(k, v);
      };
    },
  });
}

/** n자쯤 되는 현금 데이터(설명 필드로 부풀림) */
const bigData = (chars: number, tag: string) => ({
  ...emptyData(),
  cash: [{ ...cashItem(`c_${tag}`, 1), description: "x".repeat(chars) }],
});

beforeEach(() => { g.window = Object.assign(globalThis, { dispatchEvent: () => true }) as never; g.localStorage = cappedStorage(); });
afterEach(() => { delete g.window; delete g.localStorage; });

describe("의심3 보관 키가 정상 저장을 막지 않는다", () => {
  for (const size of [400_000, 800_000, 1_200_000]) {
    it(`본 키 ${size.toLocaleString()}자 + 제거 pull 3회분 보관 뒤에도 saveAssetData·스냅샷 쓰기가 성공한다`, () => {
      for (const n of [1, 2, 3]) {
        saveAssetData(bigData(size, `a${n}`));
        expect(preserveLocalRawBeforeReplace()).toBe(true); // 제거 pull 직전 보관 3회
      }
      expect(readArchivedRaw().length).toBeGreaterThan(0);
      // 편집(본 키 갱신) — 실패하면 안 된다
      expect(saveAssetData(bigData(size, "edit"))).toBe(true);
      // 스냅샷 쓰기(300k자) — 보관 키를 줄여서라도 성공해야 한다
      const snap = JSON.stringify([{ date: "2026-12-07", netAsset: 1, financialAsset: 1, pad: "y".repeat(300_000) }]);
      expect(() => setItemRelievingArchive(STORAGE_KEYS.dailySnapshots, snap)).not.toThrow();
      expect(localStorage.getItem(STORAGE_KEYS.dailySnapshots)).toBe(snap);
      expect(getAssetData().cash[0].id).toBe("c_edit");
    });
  }

  it("보관 없이도 한도를 넘는 쓰기는 그대로 실패한다(보관 키만 줄이고 거짓 성공 없음)", () => {
    expect(() => setItemRelievingArchive(STORAGE_KEYS.dailySnapshots, "z".repeat(CAP + 1))).toThrow();
  });
});

describe("M2 보류 중 Hero 증감·원인 숨김", () => {
  const hero = () => renderToStaticMarkup(createElement(ChangeHero, { title: "이번 달", delta: 1_000_000, pct: 10, start: 10_000_000, end: 11_000_000 }));
  const causes = () => renderToStaticMarkup(createElement(CauseBars, { period: "month", rows: [{ key: "income", label: "순유입", amount: 1, estimated: false }], total: 1 }));

  it("보류 0이면 증감·원인이 그대로 나온다(main과 동일)", () => {
    saveAssetData({ ...emptyData(), cash: [cashItem("c1", 1)] });
    expect(hero()).toContain("change-hero-delta");
    expect(causes()).toContain("cause-bars");
  });

  it("보류 ≥1이면 순자산 숫자만 남기고 증감·변화 원인 줄을 숨긴다", () => {
    localStorage.setItem(MAIN, JSON.stringify({ ...emptyData(), cash: [cashItem("c1", 1)], realEstate: [{ id: "r1", type: "hotel" }] }));
    const h = hero();
    expect(h).not.toContain("change-hero-delta");
    expect(h).not.toContain("change-hero-start");
    expect(h).toContain("change-hero-end");
    expect(causes()).toBe("");
  });
});

describe("2-a 정상 저장이 보관을 줄이는 순서", () => {
  it("일상 보관 → 오래된 위험 보관 순으로 줄이고 가장 최근 위험 보관은 남긴다", () => {
    const mk = (kind: "risk" | "routine", n: number) => ({ at: `2026-12-0${n}T00:00:00Z`, kind, main: "m".repeat(400_000) + n, physical: null });
    localStorage.setItem(STORAGE_KEYS.assetDataArchive, JSON.stringify({ v: 1, entries: [mk("risk", 1), mk("risk", 2), mk("risk", 3), mk("routine", 4)] }));
    // 1.6M 보관 + 새 쓰기 1.4M > 2.5M → 일상(40만)만 줄여도 부족, 오래된 위험 1건까지 줄어야 한다
    const big = "z".repeat(1_400_000);
    expect(() => setItemRelievingArchive(STORAGE_KEYS.dailySnapshots, big)).not.toThrow();
    const left = JSON.parse(localStorage.getItem(STORAGE_KEYS.assetDataArchive) ?? '{"entries":[]}').entries as { kind: string; main: string }[];
    expect(left.some((e) => e.kind === "routine")).toBe(false);
    expect(left.length).toBeGreaterThan(0);
    expect(left[left.length - 1].main.endsWith("3")).toBe(true); // 가장 최근 위험 보관 유지
    expect(left.some((e) => e.main.endsWith("1"))).toBe(false); // 가장 오래된 위험 보관이 먼저 사라짐
  });
});
