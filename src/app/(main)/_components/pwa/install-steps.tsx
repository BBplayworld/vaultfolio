import { Share, SquarePlus } from "lucide-react";

/** 설치(이관) 대화·첫 실행 화면 문구 단일 출처(#584). 문구·순서만 담고 로직은 없다. */
export const INSTALL_COPY = {
  summary: "앱으로 복사해요. 브라우저 기록은 그대로예요.",
  steps: ["코드 만들기", "공유 → 홈 화면에 추가", "앱에서 붙여넣기"],
  pinLabel: "코드용 PIN",
  pinNote: "앱에서 코드를 열 때 한 번 입력해요.",
  ttlNote: "코드는 1시간 안에 앱에서 열어 주세요.", // 서버 once 토큰 TTL(api/share/route.ts 1시간)과 일치
  launchPlain: "복사한 코드를 붙여넣고 PIN 4자리를 입력해요.",
  codeCopied: "코드가 복사됐어요",
  more: "자세히",
  iosHead: "iOS는 공유 메뉴에서 홈 화면에 추가해요", // G1 대화 머리 한 줄(#589, 대안: 공유 메뉴의 '홈 화면에 추가'로 설치해요)
  moreFirst: "공유 버튼이 안 보이면 주소창 ⋯을 눌러요",
  welcomeIosWhy: "앱으로 쓰면 바로 열리고, 자산을 옮길 일이 없어요.",
  welcomeAndroid: "앱으로 설치하면 바로 열려요",
  welcomeAndroidBtn: "앱 설치",
  barText: "앱으로 바로 열어요",
  barIosBtn: "추가",
  barAndroidBtn: "설치",
  barClose: "닫기",
  launchSync: "복사한 코드를 붙여넣고 금고 암호를 입력해요.",
} as const;

/** `[공유] 공유 → [＋] 홈 화면에 추가` 한 줄 — G1 가이드·웰컴 iOS 카드 공용(문구는 INSTALL_COPY.steps[1], 아이콘 칩만 더한다) */
export function InstallLine({ testId, className = "" }: { testId?: string; className?: string }) {
  const [shareLabel, addLabel] = INSTALL_COPY.steps[1].split(" → ");
  const chip = "inline-flex size-[26px] items-center justify-center rounded-md bg-white/8 align-middle";
  return (
    <p data-testid={testId} className={`text-base font-bold leading-loose break-keep ${className}`}>
      <span aria-hidden className={chip}><Share className="size-4" /></span> {shareLabel} <span aria-hidden>→</span>{" "}
      <span aria-hidden className={chip}><SquarePlus className="size-4" /></span> {addLabel}
    </p>
  );
}

/** 설치 대화 첫 화면 3단계 미리보기 — 1단계(코드 만들기)가 지금 단계 */
export function InstallStepsPreview() {
  return (
    <ol data-testid="install-steps" className="flex flex-col gap-1">
      {INSTALL_COPY.steps.map((label, i) => (
        <li
          key={label}
          data-current={i === 0 ? "true" : undefined}
          className={`flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm font-semibold ${i === 0 ? "bg-primary/10 ring-1 ring-primary/30" : ""}`}
        >
          <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold tabular-nums text-indigo-700 dark:text-primary">{i + 1}</span>
          <span className="flex-1 break-keep">{label}</span>
          {i === 0 && <span className="text-xs font-semibold text-primary">지금</span>}
        </li>
      ))}
    </ol>
  );
}
