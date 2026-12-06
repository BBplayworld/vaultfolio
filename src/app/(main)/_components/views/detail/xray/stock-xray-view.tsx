"use client";

import { useMemo, useState } from "react";
import { useXrayClassifications } from "@/lib/xray/use-xray-classifications";
import { Microscope, Copy, Target, Tag, ChartPie, TrendingUp, Globe, CircleDollarSign, ClipboardList } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { useAssetData } from "@/contexts/asset-data-context";
import { CategoryScrollRow } from "../tabs/category-scroll-row";
import { InfoHint } from "../../../layout/ui/info-hint";
import { PromptPreviewDialog } from "../../../layout/ui/prompt-preview-dialog";
import { computeBreakdown, formatBreakdownPct, type XrayAxis, type BreakdownResult } from "@/lib/xray/stock-xray";
import { useXrayViewStore } from "@/stores/xray-view-store";
import { formatShortCurrency } from "@/lib/number-utils";
import { ASSET_THEME, MAIN_PALETTE, PAGE_TITLE } from "@/config/theme";
import { buildStockXrayPrompt } from "@/lib/xray/stock-xray-prompt";
import { groupStocksByTicker, mergeStockGroup, assignColors } from "../asset-detail-tabs";
import { truncateName } from "@/lib/utils";

const axisLabel = (Icon: typeof Target, text: string) => (
  <span className="inline-flex items-center gap-1"><Icon className="size-3.5 shrink-0" aria-hidden />{text}</span>
);
const AXIS_OPTIONS = [
  { value: "theme" as XrayAxis, label: axisLabel(Target, "핵심 분야") },
  { value: "stockType" as XrayAxis, label: axisLabel(Tag, "종목 유형") },
  { value: "marketCap" as XrayAxis, label: axisLabel(ChartPie, "시가총액") },
  { value: "index" as XrayAxis, label: axisLabel(TrendingUp, "지수") },
  { value: "region" as XrayAxis, label: axisLabel(Globe, "지역") },
  { value: "currency" as XrayAxis, label: axisLabel(CircleDollarSign, "통화") },
];

const CONCENTRATION_LABEL: Record<BreakdownResult["concentration"], { label: string; color: string }> = {
  high: { label: "집중도 높음", color: ASSET_THEME.warningText },
  medium: { label: "집중도 보통", color: "text-foreground" },
  low: { label: "분산", color: "text-emerald-600" },
};

function ConcentrationInfo() {
  return (
    <InfoHint side="bottom" summary="상위 1개 항목의 비중으로 집중도를 평가해요.">
      <p className="text-muted-foreground">60% 이상이면 집중도 높음, 35~60%는 보통, 35% 미만은 분산입니다.</p>
      <ul className="space-y-1 pt-1">
        <li><span className={`${ASSET_THEME.warningText} font-semibold`}>집중도 높음</span> <span className="text-muted-foreground">— 60% 이상. 단일 영역 의존도가 큼</span></li>
        <li><span className="text-foreground font-semibold">집중도 보통</span> <span className="text-muted-foreground">— 35~60%. 무난한 분산</span></li>
        <li><span className="text-emerald-600 font-semibold">분산</span> <span className="text-muted-foreground">— 35% 미만. 고르게 분산됨</span></li>
      </ul>
    </InfoHint>
  );
}

function BreakdownVisual({ result }: { result: BreakdownResult }) {
  if (result.total === 0) {
    return <p className="text-sm text-muted-foreground py-6 text-center">집계 가능한 종목이 없습니다.</p>;
  }
  // stock-tab 비중바와 동일한 분배 규칙: 최대값=MAIN_PALETTE[0], 나머지=1~9 순환
  const colors = assignColors(result.items.map((it) => ({ value: it.value })));
  return (
    <div className="space-y-3">
      {result.items.map((item, idx) => {
        const pct = formatBreakdownPct(item.ratio);
        const barPct = Math.min(100, Math.max(pct, 1));
        const color = colors[idx];
        return (
          <div key={item.key} className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-sm md:text-base font-semibold truncate">{item.label}</span>
              <span className="text-sm font-semibold tabular-nums text-foreground/80 shrink-0">
                {formatShortCurrency(Math.round(item.value))} · {pct}%
              </span>
            </div>
            <div className="h-2 rounded-full bg-muted/50 overflow-hidden">
              <div
                className="h-full rounded-full motion-safe:transition-[width]"
                style={{ width: `${barPct}%`, backgroundColor: color }}
              />
            </div>
            {item.topThemes && item.topThemes.length > 0 && (
              <div className="flex flex-wrap gap-1 pt-0.5">
                {item.topThemes.map((t) => (
                  <span
                    key={t}
                    className="inline-flex items-center px-1.5 py-0.5 rounded text-2xs bg-primary/10 text-indigo-700 dark:text-primary font-medium"
                  >
                    #{t}
                  </span>
                ))}
              </div>
            )}
            {item.contributions.length > 0 && (
              <div className="flex flex-wrap gap-1 pt-0.5">
                {item.contributions.map((c, ci) => (
                  <span
                    key={`${c.ticker}-${ci}`}
                    className="inline-flex items-center px-1.5 py-0.5 rounded text-2xs bg-muted/40 text-muted-foreground tabular-nums"
                    title={`${c.name} · ${formatShortCurrency(Math.round(c.value))}`}
                  >
                    {truncateName(c.displayLabel, 15)}
                  </span>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function StockXrayView() {
  const { assetData, exchangeRates } = useAssetData();
  // 상세·주식 X-Ray 타일이 지정한 축을 1회 소비(진입 후 즉시 clear). 직접 진입은 기본 축
  const [axis, setAxis] = useState<XrayAxis>(() => {
    const a = useXrayViewStore.getState().initialAxis;
    useXrayViewStore.getState().clear();
    return a ?? "theme";
  });
  const [promptOpen, setPromptOpen] = useState(false);

  // X-Ray 페이지 진입 시 분류 fetch (캐시 hit이면 no-op). 스트리밍 진행률로 % 표시 (공용 훅)
  const { tick, progress } = useXrayClassifications(assetData.stocks);

  const classifying = progress !== null && progress.total > 0 && progress.done < progress.total;
  const progressPct = classifying ? Math.round((progress!.done / progress!.total) * 100) : 0;

  // 증권사별로 나뉜 동일 ticker 항목을 1개로 병합 후 집계 (티커별 1회 노출 보장)
  const mergedStocks = useMemo(() => {
    const grouped = groupStocksByTicker(assetData.stocks);
    return Array.from(grouped.values()).map((g) => mergeStockGroup(g));
  }, [assetData.stocks]);

  const result = useMemo(
    () => computeBreakdown(axis, mergedStocks, exchangeRates),
    // tick: localStorage 분류 갱신 반영
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [axis, mergedStocks, exchangeRates, tick],
  );

  const incomplete = (axis === "theme" || axis === "marketCap" || axis === "index" || axis === "stockType") && result.unclassifiedRatio > 0;
  const unclassPct = formatBreakdownPct(result.unclassifiedRatio);
  const showWarning = unclassPct > 0;
  const conc = CONCENTRATION_LABEL[result.concentration];

  const buildXrayPromptText = () => buildStockXrayPrompt(mergedStocks, exchangeRates, [
    computeBreakdown("theme", mergedStocks, exchangeRates),
    computeBreakdown("stockType", mergedStocks, exchangeRates),
    computeBreakdown("marketCap", mergedStocks, exchangeRates),
    computeBreakdown("index", mergedStocks, exchangeRates),
    computeBreakdown("region", mergedStocks, exchangeRates),
    computeBreakdown("currency", mergedStocks, exchangeRates),
  ]);

  return (
    // min-w-0 chain: 부모 flex item(Card·CardContent)이 자식 max-content에 끌려 grow하지 않도록 차단 → wrapper가 부모 폭에 고정되어 가로 스크롤 정상 작동
    <Card className={`min-w-0 ${ASSET_THEME.contentCard}`}>
      <CardHeader className={ASSET_THEME.contentPad}>
        <CardTitle className={`flex items-center gap-2 ${PAGE_TITLE}`}>
          <Microscope className="size-5 text-primary" />
          주식 X-Ray
        </CardTitle>
        {/* 범위 명시 — 전체 자산 진단(자산 성적표)과 구분되게 '보유 주식 한정'임을 못박는다 */}
        <p className="text-sm text-muted-foreground mt-1">
          보유 주식만 대상으로 한 분포·집중도 진단이에요.
        </p>
      </CardHeader>
      <CardContent className={`space-y-4 min-w-0 ${ASSET_THEME.contentPad}`}>
        {/* 축 선택 — 상세 탭 카테고리 줄과 같은 CategoryScrollRow(5.206: 375 잘림·히트 40) */}
        <CategoryScrollRow
          value={axis}
          onChange={setAxis}
          options={AXIS_OPTIONS}
          ariaLabel="X-Ray 축 선택"
          testId="xray-axis-row"
        />

        {/* 분포 시각화 */}
        <div className="rounded-lg bg-muted/50 dark:bg-card dark:rounded-xl dark:shadow-sm p-4">
          <div className="flex items-center justify-between mb-3">
            <span className="text-sm font-bold text-muted-foreground tracking-wide">
              분포 분석
            </span>
            {result.total > 0 && (
              <span className="flex items-center gap-1">
                <ConcentrationInfo />
                <span className={`text-sm font-bold ${conc.color}`}>{conc.label}</span>
              </span>
            )}
          </div>
          {classifying ? (
            <div className="py-6 space-y-2">
              <Progress value={progressPct} />
              <p className="text-sm text-muted-foreground text-center tabular-nums">
                AI 분류 중… {progressPct}% · {progress!.done}/{progress!.total} 종목
              </p>
            </div>
          ) : incomplete && result.items.length <= 1 ? (
            <p className="text-sm text-muted-foreground py-6 text-center">
              분류 데이터를 준비 중입니다.
            </p>
          ) : (
            <BreakdownVisual result={result} />
          )}
          {incomplete && showWarning && result.items.length > 1 && (
            <p className="mt-3 text-2xs text-muted-foreground">
              ⓘ 미분류 종목 {unclassPct}%는 외부 분류 데이터 수집 후 갱신됩니다.
            </p>
          )}
        </div>

        {/* AI 진단 프롬프트 복사 — 주식 한정 */}
        <div className="rounded-lg bg-muted/50 dark:bg-card dark:rounded-xl dark:shadow-sm p-4 space-y-3">
          <div>
            <p className="text-base font-bold flex items-center gap-1.5"><ClipboardList className="size-4 text-primary" aria-hidden />주식 X-Ray AI 프롬프트</p>
            <p className="text-sm text-muted-foreground mt-1">
              주식 분포를 바탕으로 현재 상태를 진단하는 프롬프트입니다.
            </p>
          </div>
          <Button
            onClick={() => setPromptOpen(true)}
            disabled={assetData.stocks.length === 0}
            style={{ backgroundColor: MAIN_PALETTE[0] }}
            data-testid="xray-prompt-open"
            className="text-white hover:opacity-90 border-none w-full h-10"
          >
            <Copy className="mr-2 size-4" />
            주식 X-Ray 프롬프트 확인 · 복사
          </Button>
        </div>
      </CardContent>
      <PromptPreviewDialog
        open={promptOpen}
        onOpenChange={setPromptOpen}
        title={<><Microscope className="size-5 text-primary" />주식 X-Ray 진단 프롬프트</>}
        description="아래 프롬프트를 확인 후 복사하여 Grok·Gemini·GPT 등 AI에게 주식 분포 진단을 요청하세요."
        tabs={[{ id: "xray", label: "주식 X-Ray", getPrompt: buildXrayPromptText }]}
        copySuccessMessage="주식 X-Ray 진단 프롬프트가 복사되었습니다."
      />
    </Card>
  );
}
