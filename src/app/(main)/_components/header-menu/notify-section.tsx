"use client";

import { useEffect, useRef, useState } from "react";
import { Bell, BellOff, ChevronRight, Send, SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";
import { track } from "@/lib/analytics/ga";
import { SKELETON_FILL } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { isPreviewEnv } from "@/lib/cloud-sync/config";
import { isTrialMode } from "@/lib/trial/trial-mode";
import { getPushTopic, normalizePushTopics } from "@/lib/push/catalog";
import {
  VAPID_PUBLIC_KEY,
  detectPushEnv,
  readPushState,
  sendTestPush,
  unsubscribePush,
} from "@/lib/push/client";
import { readPushPrefs, summarizePushPrefs, type PushPrefs } from "@/lib/push/prefs";
import { NotifyDialogs, type NotifyDialogMode, type NotifySeed } from "./notify-dialogs";
import { PwaInstallFlow } from "../pwa/pwa-install-flow";
import { MENU_DESC, MENU_ICON, MENU_LABEL, MENU_ROW, MENU_SECTION_LABEL, menuBadge } from "./menu-styles";
import { ASSET_THEME } from "@/config/theme";

// 설정 '알림' 섹션(#179, 4.91) — 아침 시장 요약·국내 장 마감·월 결산 열림·세금 마감 알림 + 시장 알림 받는 날(매일·큰 움직임 있는 날만). 서버에는 endpoint·keys·알림 종류 ID만 저장(보유 정보 0).
// 켜기 안내(종류를 직접 고름, 미리 체크 없음) → 권한 → 구독 → 종류 Dialog. 체험 모드·Push 미지원 기기에서는 섹션 전체를 그리지 않는다.

type RowState = "loading" | "off" | "on" | "denied";

export { CondRadios } from "./notify-dialogs"; // 기존 import 경로 유지(5.261 분리)

const ANIM_FADE = "motion-safe:animate-in motion-safe:fade-in duration-150";
const labelOf = (id: string) => getPushTopic(id)?.label ?? id;

export function NotifySection() {
  const [env] = useState(detectPushEnv);
  const trial = isTrialMode();
  const unready = !VAPID_PUBLIC_KEY;
  const [state, setState] = useState<RowState>("loading");
  const [prefs, setPrefs] = useState<PushPrefs>(() => readPushPrefs());
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<NotifyDialogMode>(null);
  const [seed, setSeed] = useState<NotifySeed>({ key: 0, sel: [], cond: "daily" }); // 켜기 안내·종류 대화 공용 — 켜기 안내를 열 때 빈 선택으로 시작
  const [testing, setTesting] = useState(false);
  const busyRef = useRef(false);

  useEffect(() => {
    if (env !== "ready" || unready || trial) return;
    let alive = true;
    readPushState().then((s) => {
      if (!alive) return;
      setPrefs(readPushPrefs());
      setState(s);
    });
    return () => {
      alive = false;
    };
  }, [env, unready, trial]);

  // 체험 모드·미지원 기기·(운영에서) 키 미설정은 섹션 자체를 그리지 않는다. preview에서 키가 없으면 '준비 중'
  if (trial || env === "unsupported" || (unready && !isPreviewEnv())) return null;

  const on = state === "on";
  const summary = summarizePushPrefs(prefs, labelOf);

  const handleRow = async () => {
    if (busyRef.current || state === "loading") return;
    if (state === "denied") return setDialog("denied");
    if (state === "off") {
      setSeed((s) => ({ key: s.key + 1, sel: [], cond: "daily" }));
      return setDialog("enable");
    }
    busyRef.current = true;
    setBusy(true);
    await unsubscribePush(true);
    setState("off");
    toast.success("알림을 껐어요");
    track("feature_use", { category: "push_off" });
    busyRef.current = false;
    setBusy(false);
  };

  const openTargets = () => {
    const p = readPushPrefs();
    setSeed((s) => ({ key: s.key + 1, sel: normalizePushTopics(p.topics), cond: p.cond }));
    setDialog("targets");
  };

  const handleTest = async () => {
    if (testing) return;
    setTesting(true);
    const r = await sendTestPush();
    setTesting(false);
    if (r === "ok") toast.success("테스트 알림을 보냈어요");
    else if (r === "empty") toast.message("지금 보낼 내용이 없어요(시세 조회 실패 등)");
    else toast.error("잠시 후 다시 시도해 주세요");
  };

  const rowIcon = state === "denied" ? BellOff : Bell;
  const RowIcon = rowIcon;

  const rowBody = (
    <>
      <RowIcon className={MENU_ICON} aria-hidden />
      <div className="flex-1 min-w-0">
        <span className={MENU_LABEL}>알림</span>
        {state === "loading" && env === "ready" && !unready ? (
          <div className="mt-1.5 space-y-1.5" aria-hidden>
            <div className={`h-3.5 w-4/5 rounded ${SKELETON_FILL}`} />
            <div className={`h-3.5 w-2/5 rounded ${SKELETON_FILL}`} />
          </div>
        ) : (
          <p className={`${MENU_DESC} ${state === "denied" ? ASSET_THEME.warningText : ""}`}>
            {unready
              ? "준비 중이에요"
              : env === "needs-install"
                ? "홈 화면에 추가한 앱에서 쓸 수 있어요"
                : state === "on"
                  ? summary
                  : state === "denied"
                    ? "알림이 차단돼 있어요. 기기 설정에서 허용해 주세요"
                    : "아침 시장·국내 장 마감·월 결산·세금 일정을 골라 받아요"}
          </p>
        )}
      </div>
    </>
  );

  return (
    <section id="settings-section-notify" data-testid="settings-section-notify" className="scroll-mt-16">
      <p className={MENU_SECTION_LABEL}>알림</p>
      <div className="flex flex-col">
        {env === "needs-install" && !unready ? (
          <PwaInstallFlow>
            {({ onClick }) => (
              <button type="button" data-testid="settings-row-notify" data-state="ios" className={MENU_ROW} onClick={onClick}>
                {rowBody}
                <ChevronRight className={MENU_ICON} aria-hidden />
              </button>
            )}
          </PwaInstallFlow>
        ) : (
          <button
            type="button"
            data-testid="settings-row-notify"
            data-state={unready ? "unready" : state}
            className={MENU_ROW}
            aria-pressed={on}
            aria-busy={busy || state === "loading"}
            disabled={unready}
            onClick={handleRow}
          >
            {rowBody}
            {state !== "loading" && !unready && (
              <span key={state} className={`${menuBadge(on)} ${ANIM_FADE}`}>
                {on ? "ON" : "OFF"}
              </span>
            )}
            {state === "loading" && !unready && <span className={`h-6 w-10 rounded ${SKELETON_FILL}`} aria-hidden />}
          </button>
        )}

        {/* 행 2·3 — 항상 마운트, 펼침 전환(재마운트 없음) */}
        <div
          className={`grid ease-out motion-safe:transition-[grid-template-rows] motion-safe:duration-300 ${on ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
          inert={!on}
        >
          <div className="min-h-0 overflow-hidden">
            <div className="flex flex-col gap-2 pt-2">
              <button type="button" data-testid="settings-row-notify-targets" className={MENU_ROW} aria-haspopup="dialog" onClick={openTargets}>
                <SlidersHorizontal className={MENU_ICON} aria-hidden />
                <span className={`${MENU_LABEL} flex-1`}>알림 받을 종류</span>
                <ChevronRight className={MENU_ICON} aria-hidden />
              </button>
              {isPreviewEnv() && (
                <button type="button" data-testid="settings-row-notify-test" className={MENU_ROW} onClick={handleTest} disabled={testing}>
                  <Send className={MENU_ICON} aria-hidden />
                  <div className="flex-1 min-w-0">
                    <span className={MENU_LABEL}>{testing ? "보내는 중…" : "테스트 알림 받기 (고른 종류 실제 내용)"}</span>
                    <p className={MENU_DESC}>미리보기 환경에서만 보여요</p>
                  </div>
                  {testing && <Spinner className="shrink-0" />}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      <NotifyDialogs
        mode={dialog}
        seed={seed}
        onModeChange={setDialog}
        onEnabled={() => {
          setPrefs(readPushPrefs());
          setState("on");
        }}
        onDenied={() => setState("denied")}
        onSaved={() => setPrefs(readPushPrefs())}
      />
    </section>
  );
}
