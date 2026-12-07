// 5.250(#542) 복원·불러오기로 통째로 바꾼 구간의 증감은 '부동산 매도' 같은 사용자 행동으로 귀속하지 않는다(C220) — 홈이 증감·원인 줄을 숨긴다.
// 일반 삭제·매도(바꾸기 없음)는 종전처럼 원인을 그린다.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/app/(main)/_components/layout/navigation/navigation-context", () => ({
  useAssetNavigation: () => ({ navigate: () => {} }),
}));

import { NetAssetSummaryBox } from "@/app/(main)/_components/views/home/dashboard";
import {
  __resetStorageGuardsForTest, applyImportedPayload, buildExportPayload, hasReplacedSince, preserveLocalRawBeforeReplace,
  readArchivedRaw, replacedAfter, restoreArchivedEntry, saveAssetData,
} from "../asset/asset-storage";
import { kstTodayString, prevDateStr } from "../asset/import-inherit";
import { causeSentence, causeShortLabel } from "../report/asset-report";
import { cashItem, emptyData, g, memoryStorage } from "./physical-fixtures";

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const SELL = -400_000_000;
/** 홈 Hero 뷰모델(useHeaderNetChange와 같은 필드) — 시작 기록에 있던 부동산이 지금 없다 */
const change = (replaced?: boolean) => ({
  deltaNet: SELL, pct: -80, isBig: true, negligible: false, label: "전일 대비", estimated: false,
  sentence: causeSentence("sell:realEstate", SELL),
  causes: [{ key: "sell:realEstate" as const, label: causeShortLabel("sell:realEstate", SELL), sentence: causeSentence("sell:realEstate", SELL), amount: SELL, text: "−4.0억원" }],
  ...(replaced ? { replaced: true } : {}),
});
const renderHome = (c: ReturnType<typeof change>) => renderToStaticMarkup(<NetAssetSummaryBox netAsset={88_804_400} treemapData={[]} change={c} />);

beforeEach(() => {
  g.window = Object.assign(globalThis, { dispatchEvent: () => true }) as never;
  g.localStorage = memoryStorage();
});
afterEach(() => { __resetStorageGuardsForTest(); delete g.window; delete g.localStorage; });

describe("replacedAfter — 구간 시작일 뒤의 복원·불러오기 보관 항목", () => {
  const e = (at: string, reason?: string) => ({ at, reason });
  it("restore·import·share만, 시작일(KST) 뒤일 때만 true", () => {
    expect(replacedAfter([e("2026-12-07T03:00:00.000Z", "restore")], "2026-12-06")).toBe(true);
    expect(replacedAfter([e("2026-12-07T03:00:00.000Z", "import")], "2026-12-06")).toBe(true);
    // 5.251(#548): 공유 받기도 통째 교체
    expect(replacedAfter([e("2026-12-07T03:00:00.000Z", "share")], "2026-12-06")).toBe(true);
    expect(replacedAfter([e("2026-12-07T03:00:00.000Z", "share")], "2026-12-07")).toBe(false);
    // 시작일 당일·그 전에 바꾼 것은 시작 기록에 이미 반영 → 평소대로
    expect(replacedAfter([e("2026-12-07T03:00:00.000Z", "restore")], "2026-12-07")).toBe(false);
    expect(replacedAfter([e("2026-12-01T03:00:00.000Z", "import")], "2026-12-06")).toBe(false);
  });
  it("KST 날짜로 판정(UTC 15시 = 다음 날 0시)", () => {
    expect(replacedAfter([e("2026-12-06T15:00:00.000Z", "restore")], "2026-12-06")).toBe(true);
    expect(replacedAfter([e("2026-12-06T14:59:59.000Z", "restore")], "2026-12-06")).toBe(false);
  });
  it("동기화·마이그레이션 등 다른 이유, reason 없는 구 항목, 깨진 시각은 false", () => {
    for (const r of ["sync-remove", "sync-routine", "connect", "tab-merge", "migration", undefined])
      expect(replacedAfter([e("2026-12-07T03:00:00.000Z", r)], "2026-12-06")).toBe(false);
    expect(replacedAfter([e("x", "restore")], "2026-12-06")).toBe(false);
    expect(replacedAfter([], "2026-12-06")).toBe(false);
  });
});

describe("hasReplacedSince — 실제 바꾸기 경로가 남기는 보관 항목으로 판정", () => {
  const yesterday = () => prevDateStr(kstTodayString());
  const setCash = (list: [string, number][]) => saveAssetData({ ...emptyData(), cash: list.map(([id, b]) => cashItem(id, b)) });

  it("일반 수정·삭제(바꾸기 없음)는 false — 원인 표시 종전대로", () => {
    setCash([["a", 100], ["b", 200]]);
    setCash([["a", 100]]); // 사용자가 항목 삭제
    expect(hasReplacedSince(yesterday())).toBe(false);
  });
  it("보관본 복원 뒤 true, 오늘이 시작일이 되는 내일부터는 false", () => {
    setCash([["a", 100], ["b", 200]]);
    expect(preserveLocalRawBeforeReplace("risk", "sync-remove")).toBe(true);
    const at = readArchivedRaw()[0].at;
    expect(hasReplacedSince(yesterday())).toBe(false); // 동기화 보관만으로는 숨기지 않는다
    setCash([["a", 100]]);
    expect(restoreArchivedEntry(at).ok).toBe(true);
    expect(hasReplacedSince(yesterday())).toBe(true);
    expect(hasReplacedSince(kstTodayString())).toBe(false);
  });
  it("백업 파일 불러오기 뒤 true", () => {
    setCash([["a", 100]]);
    const file = JSON.parse(JSON.stringify(buildExportPayload()));
    setCash([["a", 100], ["re", 400]]);
    applyImportedPayload(file, { reason: "import" });
    expect(hasReplacedSince(yesterday())).toBe(true);
  });
});

describe("홈 Hero — 바꾼 구간은 증감·원인 줄 숨김, 순자산 유지", () => {
  it("평소(일반 삭제·매도): '부동산 매도' 원인과 증감을 그린다", () => {
    const t = text(renderHome(change()));
    expect(t).toContain("부동산 매도");
    expect(t).toContain("전일 대비");
    expect(t).toContain("88,804,400");
  });
  it("복원·불러오기 구간: '매도'·증감 줄 없음, 순자산 숫자는 그대로", () => {
    const html = renderHome(change(true));
    const t = text(html);
    expect(t).not.toContain("매도");
    expect(t).not.toContain("전일 대비");
    expect(html).not.toContain("home-cause-line");
    expect(t).toContain("88,804,400");
  });
});
