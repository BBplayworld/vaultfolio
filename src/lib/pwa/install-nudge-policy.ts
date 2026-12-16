/**
 * pwa/install-nudge-policy.ts — 첫 저장 직후 설치 안내 노출 판정(순수 함수, #78).
 * 튜토리얼 진행 여부는 조건에 넣지 않는다(#4.85) — 튜토리얼을 끝내지 않은 첫 저장 세션에서 안내가 영영 안 뜨던 문제.
 * 말풍선과 동시에 노출하지 않는 것은 안내가 보이는 동안 TutorialOverlay가 양보해서 보장한다(first-save-signal nudgeVisible).
 */
export interface InstallNudgeInput {
  firstSave: boolean;
  dismissed: boolean;
  trial: boolean;
  inApp: boolean;
  isMobile: boolean | undefined;
  isIOS: boolean;
  isInstallable: boolean;
  isHome: boolean;
  assetCount: number;
  wizardOpen: boolean;
  dialogOpen: boolean;
  /** 홈 상단 설치 바(#586)가 보이는 동안은 중복 노출하지 않는다 */
  barVisible?: boolean;
}

export function shouldShowInstallNudge(i: InstallNudgeInput): boolean {
  return (
    i.firstSave &&
    !i.dismissed &&
    !i.trial &&
    !i.inApp &&
    i.isMobile === true &&
    (i.isIOS || i.isInstallable) &&
    i.isHome &&
    i.assetCount > 0 &&
    !i.wizardOpen &&
    !i.dialogOpen &&
    !i.barVisible
  );
}

/** 홈 상단 설치 바(#586) 노출 판정 — 홈·자산 있음·모바일 웹 미설치(iOS 또는 설치창 신호 있는 Android)·체험/인앱 아님·마법사/대화 없음·이번 방문에 닫지 않음 */
export interface InstallBarInput {
  trial: boolean;
  inApp: boolean;
  isMobile: boolean | undefined;
  isIOS: boolean;
  /** Android 모바일 + beforeinstallprompt 신호 */
  androidInstallable: boolean;
  isHome: boolean;
  assetCount: number;
  wizardOpen: boolean;
  dialogOpen: boolean;
  closed: boolean;
}

export function shouldShowInstallBar(i: InstallBarInput): boolean {
  return (
    !i.closed &&
    !i.trial &&
    !i.inApp &&
    i.isMobile === true &&
    (i.isIOS || i.androidInstallable) &&
    i.isHome &&
    i.assetCount > 0 &&
    !i.wizardOpen &&
    !i.dialogOpen
  );
}

/** 재방문 설치 안내(#418) 기기당 평생 1회 기록 id — 기존 feature_usage.dismissedTipIds에 넣는다(새 저장 키·필드 0) */
export const INSTALL_REVISIT_TIP_ID = "install-revisit";

export type InstallNudgeVariant = "first-save" | "revisit";

export interface InstallNudgeVariantInput {
  /** 첫 저장 세션 신호(first-save-signal) */
  firstSave: boolean;
  /** 지난 접속일(secretasset_last_visit_date, 마운트 시 캡처) */
  previousVisitDate: string | null;
  /** 오늘(KST YYYY-MM-DD) */
  today: string;
  /** 마운트 시점에 읽은 install-revisit 기록 여부 — 보이는 순간 기록해도 이번 노출은 유지 */
  revisitDone: boolean;
  /** 이번 방문에 홈 설치 바를 닫았는가(#589) — 닫은 방문에는 재방문 카드를 띄우지 않고 평생 1회 기록도 쓰지 않아 다음 방문으로 미룬다 */
  barClosed?: boolean;
}

/**
 * 어떤 설치 안내 카드인지 판정(#418). 첫 저장 세션이면 기존 카드, 아니면 두 번째 이후 방문(지난 접속일 < 오늘)에서 재방문 카드 1회.
 * 나머지 노출 조건(모바일·홈·자산·체험·인앱·마법사·다이얼로그)은 shouldShowInstallNudge가 그대로 판정한다.
 */
export function pickInstallNudgeVariant(i: InstallNudgeVariantInput): InstallNudgeVariant | null {
  if (i.firstSave) return "first-save";
  if (i.previousVisitDate && i.previousVisitDate < i.today && !i.revisitDone && !i.barClosed) return "revisit";
  return null;
}
