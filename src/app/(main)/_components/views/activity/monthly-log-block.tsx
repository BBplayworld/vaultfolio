"use client";

// 월별 기록(#127 → 5.191 월별 막대) — 월 탭 원인 아래 공용 기간 막대(PeriodBars). 달마다 1칸(높이 = 그 달 순자산, 숫자 = 앞 기록 대비),
// 칸 선택 = 결산 선택 달(Hero ‹ ›와 같은 상태). 선택 칸 상세 패널의 `종류별 보기`는 자산군별 금액·순자산 기여 변화(현행 패널 재사용).
// 줄 조립 buildMonthlyLog, 변화 buildMonthlyLogChanges(lib/report/monthly-log.ts). 읽기 전용 — 저장·서버 전송 없음.

import { hasHeldItems, replacedWithin } from "@/lib/asset/asset-storage";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { getProfitLossColor } from "@/config/theme";
import { recordVisit } from "@/lib/feature-usage";
import {
  buildMonthlyLogChanges, formatMonthlyLogAmount, formatMonthlyLogDelta, MONTHLY_LOG_DEBT_KEYS, MONTHLY_LOG_LABELS,
  type MonthlyLog, type MonthlyLogChange, type MonthlyLogRow,
} from "@/lib/report/monthly-log";
import { resolveSettlementWindow, settlementWindowName } from "@/lib/report/settlement";
import type { MonthlyAssetSnapshot } from "@/types/asset";
import { DETAIL_SURFACE, PeriodBars, type PeriodBar } from "./period-bars";

const NOTE = "text-sm text-muted-foreground text-pretty break-keep";
const MUTED = "text-sm text-muted-foreground";
const MONTH_BARS_HINT = "기록한 달마다 한 칸이에요. 막대 높이는 그 달 결산 순자산, 위 숫자는 앞 기록보다 늘거나 줄어든 금액이에요. 칸을 누르면 그 달 결산을 봐요";

type RecordedRow = Exclude<MonthlyLogRow, { kind: "gap" }>;
type FullRow = Extract<MonthlyLogRow, { kind: "full" }>;

/** 변화 금액 색 — 0은 muted(부호·손익색 없음) */
const deltaTone = (v: number) => (Math.round(v) === 0 ? "font-normal text-muted-foreground" : `font-semibold ${getProfitLossColor(v)}`);

/** 펼침 패널 — 자산군별 금액(부채 −+절댓값)과 순자산 기여 변화 */
function GroupPanel({ row, prev, change, columns }: {
  row: FullRow; prev?: RecordedRow; change?: MonthlyLogChange; columns: MonthlyLog["columns"];
}) {
  const prevFull = prev?.kind === "full" ? prev : undefined;
  const keys = columns.filter((k) => Math.round(row.values[k]) !== 0 || (prevFull && Math.round(prevFull.values[k]) !== 0));
  const groups = change?.groups ?? null;
  return (
    <div className={`space-y-2 ${DETAIL_SURFACE}`}>
      {keys.map((k) => {
        const d = groups?.[k];
        return (
          <div
            key={k}
            data-testid={`monthly-log-group-${row.month}-${k}`}
            data-delta={d}
            className="flex items-start justify-between gap-3"
          >
            <span className={`break-keep ${MUTED}`}>{MONTHLY_LOG_LABELS[k]}</span>
            <span className="flex flex-col items-end text-sm tabular-nums whitespace-nowrap sm:flex-row sm:items-baseline sm:gap-4">
              <span className="text-foreground sm:text-right">{formatMonthlyLogAmount(row.values[k], "full", MONTHLY_LOG_DEBT_KEYS.has(k))}</span>
              {/* sm↑ 한 줄 배치: 변화 열 최소 폭(+999,999,999원 ≈110px) → 금액·변화 우측 끝이 모든 줄에서 일치, 10억 이상 변화는 열이 늘어나 넘치지 않음(COO R3 F3). <sm 2줄 배치는 폭 고정 없음 */}
              {d !== undefined && <span className={`sm:min-w-28 sm:shrink-0 sm:text-right ${deltaTone(d)}`}>{formatMonthlyLogDelta(d)}</span>}
            </span>
          </div>
        );
      })}
      {change && !groups && (
        <p data-testid={`monthly-log-panel-note-${row.month}`} className={NOTE}>이전 기록에 종류별 값이 없어 금액만 보여요</p>
      )}
    </div>
  );
}

/**
 * 월별 막대 칸 — 기록된 달(gap 제외) 오래된 → 최근. 증감 = buildMonthlyLogChanges(표시값 차, 결산 Hero 증감과 같은 값 C65).
 * 상세 패널 이름 = 그 달 결산 Hero 이름(settlementWindowName 단일 출처, 5.193 #398 p2①) — 지난 달 `N월 결산`, 진행 중이면 `· 진행 중`, 첫 달 `N월`.
 * monthly·firstRecord는 결산 화면이 Hero 창을 만들 때 넘기는 값과 같다
 */
export function buildMonthlyBars(log: MonthlyLog, today: string, monthly: MonthlyAssetSnapshot[], firstRecord?: MonthlyAssetSnapshot | null, replaceDates: readonly string[] = []): PeriodBar[] {
  const changes = buildMonthlyLogChanges(log.rows);
  const recorded = log.rows.filter((r): r is RecordedRow => r.kind !== "gap").reverse();
  const byMonth = new Map(recorded.map((r) => [r.month, r]));
  return recorded.map((r, i) => {
    const change = changes.get(r.month);
    const prev = change ? byMonth.get(change.vsMonth) : undefined;
    const { name, inProgress } = settlementWindowName(resolveSettlementWindow(monthly, r.month, today, firstRecord), today);
    const crossYear = r.month.endsWith("-01") && i > 0;
    const vs = prev ? (prev.recordLabel.endsWith("기록") ? `${prev.recordLabel} 대비` : `${prev.recordLabel} 기록 대비`) : undefined;
    return {
      ...(change && replacedWithin(replaceDates, change.vsMonth, r.month) ? { replaced: true } : {}), // 앞 달 기록 뒤 ~ 이 달 안에 복원·불러오기(#545)
      id: r.month, label: `${Number(r.month.slice(5, 7))}월`, subLabel: crossYear ? r.month.slice(0, 4) : undefined,
      net: r.netAsset, diff: change ? change.net : null, current: r.current,
      name: inProgress ? `${name} · 진행 중` : name, vsLabel: vs, ariaName: name,
    };
  });
}

/** 상세 패널 셋째 줄 — `종류별 보기 ⌄`(펼침 = 현행 자산군 패널). 종류별 값이 없는 달은 안내 1줄 */
function KindsRow({ row, prev, change, columns }: { row: RecordedRow; prev?: RecordedRow; change?: MonthlyLogChange; columns: MonthlyLog["columns"] }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  if (row.kind !== "full") return <p data-testid="period-detail-kinds" data-kind="net-only" className={`mt-1 flex min-h-10 items-center ${MUTED}`}>종류별 기록 없음</p>;
  return (
    <div className="mt-1">
      <button
        type="button"
        data-testid="period-detail-kinds"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
        className="tap-row -mx-2 flex min-h-10 w-[calc(100%+1rem)] items-center justify-between gap-2 rounded-lg px-2 text-left text-sm text-muted-foreground outline-none hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring/50 motion-safe:transition-[background-color] motion-safe:duration-150"
      >
        종류별 보기
        <ChevronDown aria-hidden className={`size-4 motion-safe:transition-transform motion-safe:duration-200 ${open ? "rotate-180" : ""}`} />
      </button>
      <div
        id={panelId}
        data-testid={`monthly-log-panel-${row.month}`}
        {...(open ? {} : { inert: true, "aria-hidden": true })}
        className={`grid ease-out motion-safe:transition-[grid-template-rows] motion-safe:duration-200 ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="pb-1 pt-1">
            <GroupPanel row={row} prev={prev} change={change} columns={columns} />
          </div>
        </div>
      </div>
    </div>
  );
}

export function MonthlyLogBlock({ log, today, month, onSelect, monthly, firstRecord, replaceDates }: {
  log: MonthlyLog; today: string; month: string; onSelect: (month: string) => void;
  monthly: MonthlyAssetSnapshot[]; firstRecord?: MonthlyAssetSnapshot | null; // 결산 Hero 창과 같은 입력(상세 패널 이름)
  replaceDates?: readonly string[]; // 복원·불러오기 날짜 — 그 구간 달은 증감·종류별 변화 숨김(#545)
}) {
  const { rows, columns } = log;
  const changes = useMemo(() => {
    if (hasHeldItems()) return new Map<string, MonthlyLogChange>(); // 보류 중: 종류별 변화 숨김(#534 M2)
    const all = buildMonthlyLogChanges(rows);
    for (const [m, c] of all) if (replaceDates && replacedWithin(replaceDates, c.vsMonth, m)) all.delete(m); // 바꾼 구간 달(#545)
    return all;
  }, [rows, replaceDates]);
  const bars = useMemo(() => buildMonthlyBars(log, today, monthly, firstRecord, replaceDates), [log, today, monthly, firstRecord, replaceDates]);
  const byMonth = useMemo(() => new Map(rows.filter((r): r is RecordedRow => r.kind !== "gap").map((r) => [r.month, r])), [rows]);
  // 월별 기록 방문(4.83) — 카드가 50% 이상 처음 보일 때 화면 진입당 1회(홈 팁·`새` 표시가 읽는 visitKey `monthly-log`)
  const sectionRef = useRef<HTMLElement>(null);
  const hasRows = bars.length > 0;
  useEffect(() => {
    const el = sectionRef.current;
    if (!hasRows || !el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting && e.intersectionRatio >= 0.5)) {
        recordVisit("monthly-log");
        io.disconnect();
      }
    }, { threshold: [0.5] });
    io.observe(el);
    return () => io.disconnect();
  }, [hasRows]);
  if (!hasRows) return null;
  const selectedId = byMonth.has(month) ? month : bars[bars.length - 1].id;
  return (
    <PeriodBars
      id="monthly-log-block"
      sectionRef={sectionRef}
      period="month"
      title="월별 기록"
      hint={MONTH_BARS_HINT}
      bars={bars}
      selectedId={selectedId}
      onSelect={onSelect}
      detail={(b) => {
        const row = byMonth.get(b.id);
        if (!row) return null;
        const change = changes.get(row.month);
        const prev = change ? byMonth.get(change.vsMonth) : undefined;
        return <KindsRow key={row.month} row={row} prev={prev} change={change} columns={columns} />;
      }}
    />
  );
}
