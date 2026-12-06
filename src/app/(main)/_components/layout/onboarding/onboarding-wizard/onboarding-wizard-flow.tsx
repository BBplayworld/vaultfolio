"use client";

// 스크린샷 일괄 온보딩 마법사(S-4.29) — 주식→코인→현금→대출 4단계, 카테고리당 이미지 1장.
// 부동산은 인식 엔진이 없어(parse-screenshot API에 타입 자체 없음) 즉시 수동 입력으로 연결한다.
// 각 단계는 기존 *-screenshot-import.tsx(스크린샷 인식 다이얼로그)를 그대로 재사용한다 —
// 신규 인식 로직 없음, onSaved 콜백으로 단계 완료만 감지한다.

import { useEffect, useRef, useState } from "react";
import { track } from "@/lib/analytics/ga";
import { Building2, TrendingUp, Bitcoin, Wallet, CreditCard, ImageUp, ArrowRight, Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAssetData } from "@/contexts/asset-data-context";
import { ASSET_THEME } from "@/config/theme";
import { StockScreenshotImport } from "../../../forms/asset-update/screenshot/stock-screenshot-import";
import { CryptoScreenshotImport } from "../../../forms/asset-update/screenshot/crypto-screenshot-import";
import { CashScreenshotImport } from "../../../forms/asset-update/screenshot/cash-screenshot-import";
import { LoanScreenshotImport } from "../../../forms/asset-update/screenshot/loan-screenshot-import";
import { dispatchAddRealEstate } from "../../navigation/asset-dispatch";
import { useOnboardingWizardStore } from "@/stores/onboarding-wizard-store";
import {
  WIZARD_CATEGORIES,
  readOnboardingWizardStatus,
  markCategoryStatus,
  markWizardDismissed,
  resolveWizardStart,
  getNextCategory,
  createStepCompleter,
  wizardProgress,
  wizardSavedLine,
  wizardCategoryCount,
  wizardSavedAfter,
  type WizardCategory,
} from "@/lib/onboarding-wizard-status";
import { Dashboard } from "../../../views/home/dashboard";
import { hasAnyAssets } from "@/lib/asset/asset-storage";

const CATEGORY_META: Record<WizardCategory, { label: string; icon: typeof TrendingUp; guide: string }> = {
  stock: { label: "주식", icon: TrendingUp, guide: "증권사 앱의 보유 종목 화면을 캡처해 올려주세요." },
  crypto: { label: "암호화폐", icon: Bitcoin, guide: "거래소 앱의 보유 코인 화면을 캡처해 올려주세요." },
  cash: { label: "현금", icon: Wallet, guide: "은행 앱의 계좌 잔액 화면을 캡처해 올려주세요." },
  loan: { label: "대출", icon: CreditCard, guide: "대출 잔액이 보이는 화면을 캡처해 올려주세요." },
};

type Phase = "intro" | WizardCategory | "complete";

function WizardHeader({ onClose }: { onClose: () => void }) {
  return (
    <div className="flex items-center justify-end px-4 pt-3">
      <button type="button" onClick={onClose} aria-label="닫기" className="tap tap-icon -m-2 p-2 text-muted-foreground hover:text-foreground">
        <X className="size-5" />
      </button>
    </div>
  );
}

function IntroScreen({ onStart, onClose }: { onStart: () => void; onClose: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center gap-5 px-6 py-16 text-center">
      <ImageUp className={`size-12 ${ASSET_THEME.important}`} />
      <div>
        <h2 className="text-lg font-bold text-foreground">증권사/은행 앱 스크린샷을 올리면</h2>
        <p className="text-lg font-bold text-foreground">자동으로 정리해드려요</p>
      </div>
      <div className="flex flex-col gap-2 w-full max-w-xs">
        <Button variant="brand" size="lg" onClick={onStart}>시작하기</Button>
        <Button variant="secondary" size="lg" onClick={onClose}>나중에 할게요</Button>
      </div>
    </div>
  );
}

function CategoryStep({ category, onDone, onSkip }: { category: WizardCategory; onDone: () => void; onSkip: () => void }) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const meta = CATEGORY_META[category];
  const Icon = meta.icon;

  const { assetData } = useAssetData();
  const count = wizardCategoryCount(assetData, category);
  const progress = wizardProgress(category);

  const complete = () => {
    markCategoryStatus(category, "done");
    track("wizard_step", { step: category, result: "done" });
    onDone();
  };
  // 스크린샷 저장(onSaved)과 직접 입력 저장(건수 증가)을 한 단계 1회로 합친다. key={category}로 단계마다 초기화
  const latest = useRef(complete);
  latest.current = complete;
  const completer = useRef<ReturnType<typeof createStepCompleter> | null>(null);
  if (!completer.current) completer.current = createStepCompleter(count, () => latest.current());
  const handleSaved = () => completer.current?.saved();
  useEffect(() => {
    completer.current?.observe(count);
  }, [count]);

  const handleDialogChange = (open: boolean) => {
    setDialogOpen(open);
  };

  return (
    <div className="flex flex-col items-center justify-center gap-5 px-6 pt-10 pb-16 text-center">
      <Icon className={`size-12 ${ASSET_THEME.important}`} />
      <div>
        {/* 진행 표시(5.202 #420) — 제목 바로 위 눈썹 줄. 시각 숫자는 aria-hidden, 낭독은 문장 */}
        <p data-testid="wizard-progress" className="mb-1 text-sm font-medium text-muted-foreground tabular-nums">
          <span aria-hidden="true">{progress.visual}</span>
          <span className="sr-only">{progress.sr}</span>
        </p>
        <h2 className="text-lg font-bold text-foreground">{meta.label} 스크린샷 업로드</h2>
        <p className="text-sm text-muted-foreground mt-1">{meta.guide}</p>
      </div>
      <div className="flex flex-col gap-2 w-full max-w-xs">
        <Button variant="brand" size="lg" className="gap-2" onClick={() => setDialogOpen(true)}>
          <ImageUp className="size-4" /> 스크린샷 업로드
        </Button>
        <Button variant="secondary" size="lg" onClick={() => { markCategoryStatus(category, "skipped"); track("wizard_step", { step: category, result: "skipped" }); onSkip(); }}>
          이 카테고리는 없어요
        </Button>
      </div>

      {category === "stock" && <StockScreenshotImport open={dialogOpen} onOpenChange={handleDialogChange} onSaved={handleSaved} directInput="add" />}
      {category === "crypto" && <CryptoScreenshotImport open={dialogOpen} onOpenChange={handleDialogChange} onSaved={handleSaved} directInput="add" />}
      {category === "cash" && <CashScreenshotImport open={dialogOpen} onOpenChange={handleDialogChange} onSaved={handleSaved} directInput="add" />}
      {category === "loan" && <LoanScreenshotImport open={dialogOpen} onOpenChange={handleDialogChange} onSaved={handleSaved} directInput="add" />}
    </div>
  );
}

// 직전 단계 저장 확인 1줄(5.202 #420) — Flow에 상시 마운트된 aria-live 자리 안에서만 그린다(단계 재마운트와 무관).
// 높이는 min-h-8 + py-1로 32px 고정 — 1024 이상은 text-sm 줄 높이가 커져 py-1.5면 35px가 되어 아이콘이 3px 밀린다(375 이하 모양은 py-1.5와 같음)
export function WizardSavedLine({ category, added }: { category: WizardCategory; added: number }) {
  const line = wizardSavedLine(category, added);
  return (
    <p
      data-testid="wizard-saved-line"
      className="inline-flex min-h-8 items-center gap-1.5 rounded-full bg-muted/50 dark:bg-card dark:shadow-sm px-3 py-1 text-sm text-muted-foreground break-keep text-pretty motion-safe:animate-in motion-safe:fade-in motion-safe:duration-300"
    >
      <Check aria-hidden="true" className="size-4 shrink-0" />
      <span>
        {line.lead}
        {line.count && <span className="font-semibold text-foreground tabular-nums whitespace-nowrap">{line.count}</span>}
        {line.tail}
      </span>
    </p>
  );
}

function CompleteScreen({ onFinish }: { onFinish: () => void }) {
  return (
    <div className="flex flex-col gap-4 px-4 pb-6">
      <div className="text-center px-2 py-4">
        <h2 className="text-lg font-bold text-foreground">정리됐어요!</h2>
        <p className="text-sm text-muted-foreground mt-1">등록된 자산을 확인해 보세요</p>
      </div>
      <Dashboard />
      <Button variant="brand" size="lg" className="w-full gap-2" onClick={onFinish}>
        확인 완료 <ArrowRight className="size-4" />
      </Button>
    </div>
  );
}

export function OnboardingWizardFlow() {
  const { assetData } = useAssetData();
  const close = useOnboardingWizardStore((s) => s.close);
  const startCategory = useOnboardingWizardStore((s) => s.startCategory);
  // 재개(AC6) — 마지막 완료 단계 다음 미완료 카테고리부터 시작. 전부 처리됐으면 시작 화면부터.
  // 체험 복귀(#249): 넘겨받은 시작 단계가 pending이면 그 단계부터(resolveWizardStart)
  const [phase, setPhaseState] = useState<Phase>(() => resolveWizardStart(readOnboardingWizardStatus(), startCategory));
  // 단계 시작 건수(5.202 #420) — 저장 확인 줄 건수 = 현재 assetData 건수 − 이 값. complete() 시점 클로저 값은 컨텍스트 반영 전일 수 있어 다음 단계에서 계산한다
  const [stepBase, setStepBase] = useState<number>(() => (WIZARD_CATEGORIES.includes(phase as WizardCategory) ? wizardCategoryCount(assetData, phase as WizardCategory) : 0));
  // 직전 단계에서 저장했을 때만 {자산군, 시작 건수}. 건너뜀·첫 단계·재개 진입은 null
  const [saved, setSaved] = useState<{ category: WizardCategory; base: number } | null>(null);
  const setPhase = (next: Phase) => {
    if (WIZARD_CATEGORIES.includes(next as WizardCategory)) setStepBase(wizardCategoryCount(assetData, next as WizardCategory));
    setPhaseState(next);
  };

  const finish = () => {
    // 완료 화면 이후 닫기는 이탈이 아니므로 exit은 그 전 단계에서 닫을 때만 기록
    if (phase !== "complete") track("wizard_step", { step: "exit" });
    markWizardDismissed();
    // 완료 화면은 '확인 완료'까지 스크롤해야 해서(375) 그대로 닫으면 홈이 중간에서 열려 상단바·하단 '자산 업데이트' 바가 숨는다 — 맨 위로 즉시(5.202 #420, C183)
    if (phase === "complete") window.scrollTo({ top: 0, behavior: "auto" });
    close();
  };

  const goToNextCategory = (from: WizardCategory, didSave: boolean) => {
    const next = getNextCategory(readOnboardingWizardStatus(), from);
    setSaved(wizardSavedAfter(from, next, didSave, stepBase));
    if (next) { setPhase(next); return; }
    // 4개 카테고리 모두 처리됨. 아무것도 등록 안 됐으면(전부 건너뜀) 가짜 완료 화면 대신 그냥 닫아
    // 기존 WelcomeGuide(자산 0건 화면)로 돌아가게 한다(AC10) — 별도 안내 화면을 새로 만들지 않는다.
    if (hasAnyAssets(assetData)) { track("wizard_step", { step: "complete" }); setPhase("complete"); return; }
    finish();
  };

  const isCategoryPhase = WIZARD_CATEGORIES.includes(phase as WizardCategory);

  return (
    <div className="min-h-[70vh] flex flex-col">
      <WizardHeader onClose={finish} />
      {/* 저장 확인 자리(5.202 #420) — 자산군 단계에서 항상 마운트(낭독·32px 자리 유지), 줄은 직전 단계 저장 때만 */}
      {isCategoryPhase && (
        <div aria-live="polite" className="flex justify-center px-6 mt-2 min-h-8">
          {saved && <WizardSavedLine category={saved.category} added={wizardCategoryCount(assetData, saved.category) - saved.base} />}
        </div>
      )}
      {phase === "intro" && (
        <IntroScreen
          onStart={() => { track("wizard_step", { step: "start" }); setPhase(WIZARD_CATEGORIES[0]); }}
          onClose={finish}
        />
      )}
      {isCategoryPhase && (
        <CategoryStep
          key={phase}
          category={phase as WizardCategory}
          onDone={() => goToNextCategory(phase as WizardCategory, true)}
          onSkip={() => goToNextCategory(phase as WizardCategory, false)}
        />
      )}
      {phase === "complete" && <CompleteScreen onFinish={finish} />}
      {/* 부동산은 인식 엔진이 없어 항상 수동 입력으로 연결(AC4) — 시작 화면·카테고리 단계 어디서든 접근 가능 */}
      {phase !== "complete" && (
        <div className="text-center pb-6">
          <button
            type="button"
            className="tap-row inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
            onClick={() => dispatchAddRealEstate()}
          >
            <Building2 className="size-4" /> 부동산은 직접 입력할게요
          </button>
        </div>
      )}
    </div>
  );
}
