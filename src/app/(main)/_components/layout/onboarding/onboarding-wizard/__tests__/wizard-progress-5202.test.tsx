// 5.202 #420 등록 마법사 진행 표시·저장 확인 줄 — node 환경: 순수 함수·정적 마크업·grep. 단계 전환 화면은 qa Playwright(ui.md §6)
import { describe, expect, it, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";

const assetState = { stocks: [] as unknown[], crypto: [] as unknown[], cash: [] as unknown[], loans: [] as unknown[] };
vi.mock("@/contexts/asset-data-context", () => ({ useAssetData: () => ({ assetData: assetState }) }));
vi.mock("../../../../forms/asset-update/screenshot/stock-screenshot-import", () => ({ StockScreenshotImport: () => null }));
vi.mock("../../../../forms/asset-update/screenshot/crypto-screenshot-import", () => ({ CryptoScreenshotImport: () => null }));
vi.mock("../../../../forms/asset-update/screenshot/cash-screenshot-import", () => ({ CashScreenshotImport: () => null }));
vi.mock("../../../../forms/asset-update/screenshot/loan-screenshot-import", () => ({ LoanScreenshotImport: () => null }));
vi.mock("../../../../views/home/dashboard", () => ({ Dashboard: () => null }));

import { OnboardingWizardFlow, WizardSavedLine } from "../onboarding-wizard-flow";
import { useOnboardingWizardStore } from "@/stores/onboarding-wizard-store";
import {
  WIZARD_CATEGORIES,
  wizardProgress,
  wizardSavedText,
  wizardSavedAfter,
  wizardCategoryCount,
  type WizardCategory,
} from "@/lib/onboarding-wizard-status";
import { STORAGE_KEYS } from "@/lib/local-storage";

const SRC = readFileSync(path.resolve(__dirname, "../onboarding-wizard-flow.tsx"), "utf8");

function installStorage(status?: Record<string, unknown>) {
  const m = new Map<string, string>();
  if (status) m.set(STORAGE_KEYS.onboardingWizardStatus, JSON.stringify(status));
  vi.stubGlobal("window", {});
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => { m.set(k, v); },
    removeItem: (k: string) => { m.delete(k); },
  });
  return m;
}

beforeEach(() => {
  assetState.stocks = []; assetState.crypto = []; assetState.cash = []; assetState.loans = [];
  useOnboardingWizardStore.setState({ isOpen: true, startCategory: null });
});

describe("진행 표시 n / 4", () => {
  it("WIZARD_CATEGORIES 순서 기준 숫자와 낭독 문장", () => {
    expect(WIZARD_CATEGORIES.map((c) => wizardProgress(c).visual)).toEqual(["1 / 4", "2 / 4", "3 / 4", "4 / 4"]);
    expect(wizardProgress("cash").sr).toBe("4단계 중 3단계");
  });
  it("현금 단계부터 재개하면 3 / 4, 확인 줄 없음·live 자리 있음", () => {
    installStorage({ categories: { stock: "done", crypto: "skipped", cash: "pending", loan: "pending" }, dismissed: false });
    const html = renderToStaticMarkup(<OnboardingWizardFlow />);
    expect(html).toMatch(/data-testid="wizard-progress"[^>]*class="[^"]*tabular-nums[^"]*"><span aria-hidden="true">3 \/ 4<\/span><span class="sr-only">4단계 중 3단계<\/span>/);
    expect(html).not.toContain("wizard-saved-line");
    expect(html).toMatch(/<div aria-live="polite" class="flex justify-center px-6 mt-2 min-h-8"><\/div>/);
    // 진행 표시는 제목 바로 위
    expect(html.indexOf("wizard-progress")).toBeLessThan(html.indexOf("현금 스크린샷 업로드"));
  });
  it("intro 화면엔 진행 표시·확인 줄·live 자리 0", () => {
    installStorage({ categories: { stock: "done", crypto: "done", cash: "done", loan: "done" }, dismissed: false });
    const html = renderToStaticMarkup(<OnboardingWizardFlow />);
    expect(html).toContain("시작하기");
    expect(html).not.toContain("wizard-progress");
    expect(html).not.toContain("wizard-saved-line");
    expect(html).not.toContain("aria-live");
  });
  it("완료 화면은 진행 표시·확인 줄 렌더 조건 밖(자산군 단계에서만)", () => {
    expect(SRC).toMatch(/\{isCategoryPhase && \(\s*<div aria-live="polite"/);
    expect(SRC).toMatch(/\{phase === "complete" && <CompleteScreen onFinish=\{finish\} \/>\}/);
    const complete = SRC.slice(SRC.indexOf("function CompleteScreen"), SRC.indexOf("export function OnboardingWizardFlow"));
    expect(complete).not.toMatch(/wizard-progress|WizardSavedLine/);
  });
});

describe("저장 확인 문구(자산군별 조사)", () => {
  it.each([
    ["stock", 3, "주식 3개를 저장했어요"],
    ["crypto", 12, "암호화폐 12개를 저장했어요"],
    ["cash", 1, "현금 1개를 저장했어요"],
    ["loan", 2, "대출 2개를 저장했어요"],
    ["stock", 0, "주식을 저장했어요"],
    ["crypto", 0, "암호화폐를 저장했어요"],
    ["cash", 0, "현금을 저장했어요"],
    ["loan", 0, "대출을 저장했어요"],
    ["stock", -2, "주식을 저장했어요"], // 음수(삭제 동반)는 0 문구
  ] as [WizardCategory, number, string][])("%s %d → %s", (c, n, want) => {
    expect(wizardSavedText(c, n)).toBe(want);
    expect(want).not.toContain("을(를)");
  });
  it("확인 줄 마크업: 건수만 강조·keep-all·aria-hidden 아이콘, 금액·새 색 0", () => {
    const html = renderToStaticMarkup(<WizardSavedLine category="stock" added={3} />);
    expect(html).toContain('data-testid="wizard-saved-line"');
    expect(html).toContain("break-keep");
    expect(html).toContain('<span class="font-semibold text-foreground tabular-nums whitespace-nowrap">3개</span>');
    expect(html).toMatch(/motion-safe:animate-in motion-safe:fade-in motion-safe:duration-300/);
    expect(html).not.toMatch(/원|emerald|border/);
    expect(html.replace(/<[^>]+>/g, "")).toBe("주식 3개를 저장했어요");
  });
});

describe("확인 줄 상태 전이", () => {
  it("저장 → 다음 단계 있음: 그 자산군·시작 건수", () => {
    expect(wizardSavedAfter("stock", "crypto", true, 1)).toEqual({ category: "stock", base: 1 });
    // 건너뛴 done 단계를 지나도 저장한 단계 이름
    expect(wizardSavedAfter("stock", "loan", true, 0)).toEqual({ category: "stock", base: 0 });
  });
  it("건너뜀·마지막(대출) 단계는 줄 없음", () => {
    expect(wizardSavedAfter("crypto", "cash", false, 0)).toBeNull();
    expect(wizardSavedAfter("loan", null, true, 0)).toBeNull();
  });
  it("건수 = 현재 건수 − 단계 시작 건수(기존 종목 갱신이면 0)", () => {
    const before = { stocks: [1], crypto: [], cash: [], loans: [] };
    const after = { stocks: [1, 2, 3, 4], crypto: [], cash: [], loans: [] };
    expect(wizardCategoryCount(after, "stock") - wizardCategoryCount(before, "stock")).toBe(3);
    expect(wizardSavedText("stock", wizardCategoryCount(before, "stock") - wizardCategoryCount(before, "stock"))).toBe("주식을 저장했어요");
  });
  it("배선: 저장은 true, 건너뛰기는 false, 기준 건수는 단계 진입 때", () => {
    expect(SRC).toContain("onDone={() => goToNextCategory(phase as WizardCategory, true)}");
    expect(SRC).toContain("onSkip={() => goToNextCategory(phase as WizardCategory, false)}");
    expect(SRC).toContain("setSaved(wizardSavedAfter(from, next, didSave, stepBase));");
    expect(SRC).toMatch(/added=\{wizardCategoryCount\(assetData, saved\.category\) - saved\.base\}/);
  });
});

describe("기존 문구 불변(ui §6-14)", () => {
  it("단계 제목·안내·버튼 2개·부동산 링크", () => {
    installStorage();
    useOnboardingWizardStore.setState({ isOpen: true, startCategory: "stock" });
    const html = renderToStaticMarkup(<OnboardingWizardFlow />);
    expect(html).toContain("1 / 4");
    expect(html).toContain("주식 스크린샷 업로드");
    expect(html).toContain("증권사 앱의 보유 종목 화면을 캡처해 올려주세요.");
    expect(html).toContain("이 카테고리는 없어요");
    expect(html).toContain("부동산은 직접 입력할게요");
    expect(html).toContain("pt-10 pb-16");
  });
});

describe("완료 화면 닫기 스크롤(C183)", () => {
  it("완료 화면에서 닫을 때만 맨 위로 즉시 스크롤한 뒤 닫는다", () => {
    const fin = SRC.slice(SRC.indexOf("const finish = () => {"), SRC.indexOf("const goToNextCategory"));
    expect(fin).toContain('if (phase === "complete") window.scrollTo({ top: 0, behavior: "auto" });');
    expect(fin.indexOf("window.scrollTo")).toBeLessThan(fin.indexOf("close();"));
    expect(fin.match(/scrollTo/g)?.length).toBe(1);
  });
});
