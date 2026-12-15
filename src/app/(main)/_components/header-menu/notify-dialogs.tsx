"use client";

import { useState } from "react";
import { Bell, BellOff, SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";
import { track } from "@/lib/analytics/ga";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { PUSH_CATALOG } from "@/lib/push/catalog";
import { enablePush, updatePushTargets } from "@/lib/push/client";
import { buildSettleMessage, expectedCloseDate, formatMonthDay } from "@/lib/push/message";
import { PUSH_COND_TOPICS } from "@/lib/push/prefs";
import { kstTodayString } from "@/lib/asset/import-inherit";
import type { PushCond } from "@/lib/push/types";
import { ASSET_THEME, LAYER_ACTION_DARK } from "@/config/theme";

// 알림 켜기·종류 변경 대화(#179 → #582 S1 분리) — 설정 `NotifySection`과 화면 입구(결산·세금)가 같이 쓴다. 상태 전환·토스트·GA는 설정 화면 때 그대로.
// 켜기 안내(종류를 직접 고름, 미리 체크 없음 — 화면 입구는 그 종류 1개만 미리 선택하는 예외) → 권한 → 구독. 서버에는 endpoint·keys·종류·조건만 보낸다.

export type NotifyDialogMode = null | "enable" | "denied" | "targets";
export type NotifySeed = { key: number; sel: string[]; cond: PushCond };

const ANIM_FADE = "motion-safe:animate-in motion-safe:fade-in duration-150";

function NotifyPreview({ title, body }: { title: string; body: string }) {
  return (
    <div data-testid="notify-preview-card" className="flex items-start gap-2.5 rounded-lg bg-card p-2.5 dark:bg-accent dark:shadow-sm">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icons/icon-192x192.png" alt="" className="size-9 shrink-0 rounded-[9px]" />
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2 text-2xs text-muted-foreground">
          <span>시크릿에셋</span>
          <span>지금</span>
        </div>
        <p className="text-sm font-semibold break-keep tabular-nums">{title}</p>
        <p className="text-sm break-keep text-muted-foreground tabular-nums">{body}</p>
      </div>
    </div>
  );
}

function TopicChecks({ sel, onToggle }: { sel: string[]; onToggle: (id: string, checked: boolean) => void }) {
  return (
    <div>
      {PUSH_CATALOG.map((t) => (
        <label key={t.id} htmlFor={`notify-target-${t.id}`} className="flex min-h-10 cursor-pointer items-center gap-3 px-1 py-1">
          <Checkbox
            id={`notify-target-${t.id}`}
            data-testid={`notify-target-${t.id}`}
            checked={sel.includes(t.id)}
            onCheckedChange={(c) => onToggle(t.id, c === true)}
          />
          <span className="flex-1 min-w-0">
            <span className="block text-sm break-keep">{t.label}</span>
            <span className="block text-2xs text-muted-foreground break-keep">{t.desc}</span>
          </span>
        </label>
      ))}
    </div>
  );
}

// 시장 알림(아침 요약·국내 장 마감)을 받는 빈도 — 시장 알림이 하나 이상 선택됐을 때만 표시. 결산·세금과 무관(#4.91 대표 피드백)
const COND_OPTIONS: { value: PushCond; label: string }[] = [
  { value: "daily", label: "매일" },
  { value: "pm2", label: "큰 움직임 있는 날만 (지수 ±2%·환율 ±1%)" },
];

export function CondRadios({ cond, sel, onChange }: { cond: PushCond; sel: string[]; onChange: (c: PushCond) => void }) {
  if (!sel.some((id) => PUSH_COND_TOPICS.includes(id))) return null;
  return (
    <div role="radiogroup" aria-label="시장 알림 받는 날" data-testid="notify-cond" className="mt-2">
      <p className="px-1 pb-1 text-sm font-semibold text-muted-foreground">시장 알림 받는 날</p>
      {COND_OPTIONS.map((o) => (
        <label key={o.value} className="flex min-h-10 cursor-pointer items-center gap-3 px-1 py-1">
          <input
            type="radio"
            name="notify-cond"
            data-testid={`notify-cond-${o.value}`}
            value={o.value}
            checked={cond === o.value}
            onChange={() => onChange(o.value)}
            className="size-4 shrink-0 accent-[var(--brand)]"
          />
          <span className="min-w-0 flex-1 text-sm break-keep">{o.label}</span>
        </label>
      ))}
    </div>
  );
}

function NotifyDialogsInner({ mode, seed, gaMethod, onModeChange, onEnabled, onDenied, onSaved }: {
  mode: NotifyDialogMode;
  seed: NotifySeed;
  gaMethod?: "context_settle" | "context_tax";
  onModeChange: (m: NotifyDialogMode) => void;
  onEnabled: () => void;
  onDenied: () => void;
  onSaved: () => void;
}) {
  const [sel, setSel] = useState<string[]>(seed.sel);
  const [cond, setCond] = useState<PushCond>(seed.cond);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const setDialog = onModeChange;
  const today = kstTodayString();
  const mdToday = formatMonthDay(today);
  const settlePreview = buildSettleMessage(today);

  // 화면 입구에서 켠 경우만 method를 더한다(설정 경로 push_on은 그대로)
  const trackOn = () => track("feature_use", gaMethod ? { category: "push_on", method: gaMethod } : { category: "push_on" });

  const handleEnable = async () => {
    if (busy || sel.length === 0) return;
    setBusy(true);
    const r = await enablePush(sel, cond); // 첫 await = 권한 요청(제스처 유지)
    setBusy(false);
    if (r === "ok") {
      onEnabled();
      setDialog(null);
      toast.success("알림을 켰어요");
      trackOn();
    } else if (r === "denied") {
      onDenied();
      setDialog("denied");
      track("feature_use", { category: "push_denied" });
    } else {
      toast.error("잠시 후 다시 시도해 주세요");
    }
  };

  const handleSave = async () => {
    if (saving || sel.length === 0) return;
    setSaving(true);
    const ok = await updatePushTargets(sel, cond);
    setSaving(false);
    if (!ok) return toast.error("잠시 후 다시 시도해 주세요");
    onSaved();
    setDialog(null);
    toast.success("알림 종류를 저장했어요");
    if (gaMethod) trackOn();
  };

  const toggleTopic = (id: string, checked: boolean) =>
    setSel((cur) => (checked ? PUSH_CATALOG.filter((t) => t.id === id || cur.includes(t.id)).map((t) => t.id) : cur.filter((x) => x !== id)));

  return (
    <>
      {/* 켜기 안내 / 권한 거부 */}
      <Dialog open={mode === "enable" || mode === "denied"} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="sm:max-w-md touch-pan-y max-h-[calc(100dvh-2rem)] overflow-y-auto" data-testid={mode === "denied" ? "notify-denied-dialog" : "notify-enable-dialog"}>
          {mode === "denied" ? (
            <div className={`grid gap-4 ${ANIM_FADE}`}>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <BellOff className="size-5 text-primary" />
                  알림이 차단돼 있어요
                </DialogTitle>
                <DialogDescription>기기 설정 &gt; 알림 &gt; 시크릿에셋에서 허용한 뒤 다시 켜 주세요.</DialogDescription>
              </DialogHeader>
              <DialogFooter className="flex-col gap-2">
                <Button variant="brand" onClick={() => setDialog(null)}>
                  확인
                </Button>
              </DialogFooter>
            </div>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <Bell className="size-5 text-primary" />
                  알림 켜기
                </DialogTitle>
                <DialogDescription className="sr-only">아침 시장 요약, 국내 장 마감, 월 결산 열림, 세금 일정을 알림으로 받아요. 받을 종류를 직접 골라요.</DialogDescription>
              </DialogHeader>
              <div>
                <p className="px-1 pb-1 text-2xs text-muted-foreground">예시 알림</p>
                {/* 팝업 안 박스 = 다크 bg-muted(5.186 규칙, 5.192 F3). 안의 알림 카드는 그보다 위 accent로 역전 방지 */}
                <div className={`flex flex-col gap-1.5 rounded-xl bg-background p-2 ${LAYER_ACTION_DARK}`}>
                  <NotifyPreview title={`${mdToday} 아침 시장 · 나스닥 +1.1%`} body={`미국 ${formatMonthDay(expectedCloseDate(today))} 종가 S&P 500 +0.8% · 나스닥 +1.1% | 환율 1,385원\u2060(+0.4%)`} />
                  <NotifyPreview title={settlePreview.t} body={settlePreview.b} />
                </div>
              </div>
              <div>
                <p className="px-1 pb-1 text-sm font-semibold text-muted-foreground">받을 알림을 골라 주세요</p>
                <TopicChecks sel={sel} onToggle={toggleTopic} />
                <CondRadios cond={cond} sel={sel} onChange={setCond} />
              </div>
              <p className="text-sm font-medium text-pretty break-keep">알림에는 공개 시장 정보와 날짜 안내만 담겨요. 자산 정보는 서버로 보내지 않아요.</p>
              <p className="text-sm text-muted-foreground text-pretty break-keep">결산 알림은 결산 창이 열리는 날 오전 9시에 도착해요.</p>
              <DialogFooter className="flex-col gap-2">
                <Button variant="brand" data-testid="notify-enable-confirm" onClick={handleEnable} disabled={busy || sel.length === 0}>
                  {busy ? (
                    <>
                      <Spinner /> 켜는 중…
                    </>
                  ) : (
                    "알림 켜기"
                  )}
                </Button>
                <Button variant="secondary" onClick={() => setDialog(null)}>
                  취소
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* 알림 종류 */}
      <Dialog open={mode === "targets"} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent data-testid="notify-targets-dialog" className="sm:max-w-md touch-pan-y max-h-[calc(100dvh-2rem)] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <SlidersHorizontal className="size-5 text-primary" />
              알림 받을 종류
            </DialogTitle>
            <DialogDescription className="sr-only">알림으로 받을 종류를 고릅니다.</DialogDescription>
          </DialogHeader>
          <div role="status" className="h-5 text-sm">
            {sel.length === 0 ? (
              <span className={ASSET_THEME.warningText}>1개 이상 골라 주세요</span>
            ) : (
              <span data-testid="notify-target-count" className="text-muted-foreground tabular-nums">
                {sel.length}개 선택
              </span>
            )}
          </div>
          <TopicChecks sel={sel} onToggle={toggleTopic} />
          <CondRadios cond={cond} sel={sel} onChange={setCond} />
          <p className="text-sm text-muted-foreground text-pretty break-keep">이 설정은 이 기기에서만 적용돼요.</p>
          <DialogFooter className="flex-col gap-2">
            <Button variant="brand" data-testid="notify-targets-save" onClick={handleSave} disabled={sel.length === 0 || saving}>
              {saving ? "저장 중…" : "저장"}
            </Button>
            <Button variant="secondary" onClick={() => setDialog(null)}>
              취소
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** 켜기·종류 대화 모음 — mode는 부모가 쥔다. 열 때마다 seed.key를 바꿔 선택·조건을 새로 시작한다(닫힘 애니메이션을 위해 항상 마운트) */
export function NotifyDialogs(props: {
  mode: NotifyDialogMode;
  seed: NotifySeed;
  gaMethod?: "context_settle" | "context_tax";
  onModeChange: (m: NotifyDialogMode) => void;
  onEnabled: () => void;
  onDenied: () => void;
  onSaved: () => void;
}) {
  return <NotifyDialogsInner key={props.seed.key} {...props} />;
}
