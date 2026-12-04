// 스크린샷 일괄 온보딩 마법사 진행 상태(S-4.29) — tutorialStatus(스팟라이트 튜토리얼, 별개 기능)와
// 코드 패턴만 동일(단일 키 + step map)하게 재사용하고 값은 절대 공유하지 않는다.

import { STORAGE_KEYS } from "./local-storage";

export const WIZARD_CATEGORIES = ["stock", "crypto", "cash", "loan"] as const;
export type WizardCategory = typeof WIZARD_CATEGORIES[number];
export type WizardCategoryStatus = "pending" | "done" | "skipped";
export type WizardCategoryMap = Record<WizardCategory, WizardCategoryStatus>;

interface OnboardingWizardStatus {
  categories: WizardCategoryMap;
  dismissed: boolean; // 완료 또는 전체 건너뛰기 — true면 자동 재노출하지 않는다(AC2)
}

const DEFAULT_STATUS: OnboardingWizardStatus = {
  categories: { stock: "pending", crypto: "pending", cash: "pending", loan: "pending" },
  dismissed: false,
};

export function readOnboardingWizardStatus(): OnboardingWizardStatus {
  if (typeof window === "undefined") return { ...DEFAULT_STATUS, categories: { ...DEFAULT_STATUS.categories } };
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.onboardingWizardStatus);
    if (!raw) return { ...DEFAULT_STATUS, categories: { ...DEFAULT_STATUS.categories } };
    const parsed = JSON.parse(raw) as Partial<OnboardingWizardStatus>;
    const categories: WizardCategoryMap = { ...DEFAULT_STATUS.categories };
    for (const c of WIZARD_CATEGORIES) {
      const v = parsed.categories?.[c];
      if (v === "pending" || v === "done" || v === "skipped") categories[c] = v;
    }
    return { categories, dismissed: parsed.dismissed === true };
  } catch {
    return { ...DEFAULT_STATUS, categories: { ...DEFAULT_STATUS.categories } };
  }
}

export function writeOnboardingWizardStatus(status: OnboardingWizardStatus): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEYS.onboardingWizardStatus, JSON.stringify(status));
  } catch { /* 저장 실패 무시 */ }
}

export function markCategoryStatus(category: WizardCategory, status: WizardCategoryStatus): OnboardingWizardStatus {
  const current = readOnboardingWizardStatus();
  const next = { ...current, categories: { ...current.categories, [category]: status } };
  writeOnboardingWizardStatus(next);
  return next;
}

export function markWizardDismissed(): OnboardingWizardStatus {
  const next = { ...readOnboardingWizardStatus(), dismissed: true };
  writeOnboardingWizardStatus(next);
  return next;
}

/** 재실행 시 재개 지점(AC6) — 아직 pending인 첫 카테고리. 전부 처리됐으면 null(완료 화면으로) */
export function getResumeCategory(status: OnboardingWizardStatus): WizardCategory | null {
  return WIZARD_CATEGORIES.find((c) => status.categories[c] === "pending") ?? null;
}

/** 단계 처리 뒤 다음 단계(#249 단위 테스트용 추출, 동작 동일) — 뒤쪽 단계 중 pending인 첫 단계. 앞 단계는 보지 않는다 */
export function getNextCategory(status: OnboardingWizardStatus, from: WizardCategory): WizardCategory | null {
  const idx = WIZARD_CATEGORIES.indexOf(from);
  return WIZARD_CATEGORIES.slice(idx + 1).find((c) => status.categories[c] === "pending") ?? null;
}

/**
 * 마법사 시작 화면(#249) — 시작 단계가 주어지고 그 단계가 pending이면 그 단계, 아니면 현행 재개 규칙(pending 첫 단계, 없으면 인트로).
 * 앞 단계는 건드리지 않아 pending으로 남는다(다음 열기 때 거기서 재개). wizard_step 전송 없음.
 */
export function resolveWizardStart(status: OnboardingWizardStatus, start: WizardCategory | null | undefined): WizardCategory | "intro" {
  if (start && status.categories[start] === "pending") return start;
  return getResumeCategory(status) ?? "intro";
}


/**
 * 마법사 단계 완료 1회 가드(#99) — 스크린샷 저장은 onSaved와 건수 증가 감지가 둘 다 발화할 수 있어
 * 먼저 온 1번만 진행한다. base = 단계 진입 시점 그 자산군 건수(재개 시 이미 1건 이상이면 저장 전 자동 진행 0).
 * 상태 표시만 하고 저장 호출은 하지 않는다.
 */
export function createStepCompleter(base: number, onComplete: () => void) {
  let done = false;
  const fire = () => {
    if (done) return;
    done = true;
    onComplete();
  };
  return {
    /** 스크린샷 저장 콜백 */
    saved: fire,
    /** 렌더마다 현재 건수를 알린다 — 진입 대비 증가했을 때만 */
    observe: (count: number) => {
      if (count > base) fire();
    },
  };
}

// ── 진행 표시·저장 확인 줄(5.202 #420) — 표시 문구만, 저장 호출·키 변경 없음 ──

/** 단계 머리 진행 표시 — WIZARD_CATEGORIES 순서 기준(재개·체험 복귀로 중간에서 시작해도 그 위치 숫자) */
export function wizardProgress(category: WizardCategory): { visual: string; sr: string } {
  const n = WIZARD_CATEGORIES.indexOf(category) + 1;
  const total = WIZARD_CATEGORIES.length;
  return { visual: `${n} / ${total}`, sr: `${total}단계 중 ${n}단계` };
}

// 자산군 이름과 받침에 맞춘 목적격 — `을(를)`을 화면에 쓰지 않도록 자산군별 고정 문자열
const SAVED_SUBJECT: Record<WizardCategory, { label: string; object: string }> = {
  stock: { label: "주식", object: "주식을" },
  crypto: { label: "암호화폐", object: "암호화폐를" },
  cash: { label: "현금", object: "현금을" },
  loan: { label: "대출", object: "대출을" },
};

/**
 * 직전 단계 저장 확인 1줄 조각 — added = 현재 그 자산군 건수 − 단계 시작 건수(음수는 0).
 * n>0: `{자산군} {n}개를 저장했어요`(count만 강조), 0: `{자산군}을(를) 저장했어요`
 */
export function wizardSavedLine(category: WizardCategory, added: number): { lead: string; count: string | null; tail: string } {
  const s = SAVED_SUBJECT[category];
  const n = Math.max(0, Math.floor(added));
  if (n > 0) return { lead: `${s.label} `, count: `${n}개`, tail: "를 저장했어요" };
  return { lead: `${s.object} 저장했어요`, count: null, tail: "" };
}

/** 저장 확인 줄 전체 문장(테스트·접근성 확인용) */
export const wizardSavedText = (category: WizardCategory, added: number): string => {
  const p = wizardSavedLine(category, added);
  return `${p.lead}${p.count ?? ""}${p.tail}`;
};

/** 자산군별 현재 건수 — 단계 시작 기준 건수와 확인 줄 건수 계산이 같은 함수를 쓴다 */
export function wizardCategoryCount(data: { stocks: unknown[]; crypto: unknown[]; cash: unknown[]; loans: unknown[] }, category: WizardCategory): number {
  return { stock: data.stocks, crypto: data.crypto, cash: data.cash, loan: data.loans }[category].length;
}

/**
 * 단계 처리 뒤 확인 줄 상태 — 다음 단계가 있고 방금 단계에서 저장했을 때만 {저장한 자산군, 그 단계 시작 건수}.
 * 건너뜀·마지막 단계(완료 화면·닫기)는 null
 */
export function wizardSavedAfter(from: WizardCategory, next: WizardCategory | null, didSave: boolean, base: number): { category: WizardCategory; base: number } | null {
  return next && didSave ? { category: from, base } : null;
}
