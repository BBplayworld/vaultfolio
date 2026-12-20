"use client";

import { Pencil, Trash2, Calendar, Clock, ChevronDown, ArrowLeftRight, History } from "lucide-react";
import { toast } from "sonner";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { InlineSelector } from "../../../layout/ui/inline-selector";
import { useAssetData } from "@/contexts/asset-data-context";
import { useAssetNavigation } from "../../../layout/navigation/navigation-context";
import { dispatchAddCryptoTx } from "../../../layout/navigation/asset-dispatch";
import { useCryptoTxViewStore } from "@/stores/crypto-tx-view-store";
import { formatCurrency, formatHoldingPeriod, formatPriceByMode } from "@/lib/number-utils";
import { deleteConfirmMessage } from "@/lib/delete-confirm";
import { ASSET_THEME, MAIN_PALETTE, PAGE_TITLE } from "@/config/theme";
import { assignColors, groupCryptoBySymbol, mergeCryptoGroup } from "../asset-detail-tabs";
import { DetailSummaryHeader, ProfitMetric, profitTone } from "../detail-summary-header";
import { Crypto } from "@/types/asset";
import { ShareBarLegend } from "../share-bar-legend";
import { ExchangeTotalsBlock } from "./exchange-totals-block";
import { DOT_WRAP_FIRST, DOT_WRAP_ROW, DotLead } from "../../../layout/ui/dot-wrap";

function computeCryptoMetrics(coin: Crypto) {
  const value = coin.quantity * coin.currentPrice;
  const cost = coin.quantity * coin.averagePrice;
  const profit = value - cost;
  const profitRate = cost > 0 ? (profit / cost) * 100 : 0;
  return { value, cost, profit, profitRate };
}

function SubCryptoCard({ coin, idx, onDelete }: { coin: Crypto; idx: number; onDelete: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const { value, cost, profit, profitRate } = computeCryptoMetrics(coin);
  const tone = profitTone(profit, profitRate);
  const label = coin.exchange || `항목 ${idx + 1}`;
  const { navigate } = useAssetNavigation();
  const setTxTarget = useCryptoTxViewStore((s) => s.setTarget);
  const openTxView = () => {
    setTxTarget({ cryptoId: coin.id, name: coin.name });
    navigate({ type: "detail", tab: "crypto-transactions" });
  };
  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <div data-testid="detail-sub-tile" className={ASSET_THEME.subCard}>
        <div className={`flex items-center gap-1 sm:gap-2 px-1.5 sm:px-3 py-2 ${ASSET_THEME.subCardHeader}`}>
          <CollapsibleTrigger asChild>
            <button className="tap-row flex items-center gap-2 sm:gap-3 flex-1 min-w-0 text-left">
              <ChevronDown className={`size-3.5 sm:size-4 text-muted-foreground flex-shrink-0 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
              {/* 5.180 #369 — 수량·금액 열이 shrink-0이라 좁은 폭에서 금액이 카드 밖으로 잘리고 거래소명이 폭 0이 됐다.
                  640 미만은 거래소명 위·수량 아래 2줄(카드 행의 이름/수량과 같은 구조). 수량은 자르지 않음 — 이 행이 거래소별 수량의 유일한 자리.
                  넘칠 때 줄이는 순서: ① 금액 열(shrink-[100], 고정 상한 0, 최소 = 금액 한 줄 → 수익률만 다음 줄) ② 수량 줄바꿈(금액 열이 최소인데도 모자랄 때만).
                  수량 폭 calc(100%+2px) = ①에서 왼쪽 묶음이 서브픽셀만큼 함께 줄어도 수량이 꺾이지 않게 하는 여유 */}
              <div className="flex flex-col sm:flex-row sm:items-center sm:gap-3">
                <span className="text-sm font-semibold text-foreground truncate">{label}</span>
                <span data-testid="sub-row-qty" className="w-[calc(100%+2px)] text-sm text-muted-foreground tabular-nums [overflow-wrap:anywhere] sm:w-auto">{coin.quantity.toLocaleString(undefined, { maximumFractionDigits: 10 })}개</span>
              </div>
              <div className="flex shrink-[100] flex-col items-end ml-auto mr-2 sm:mr-4 text-right">
                <span className="text-sm font-medium text-foreground tabular-nums whitespace-nowrap">{formatCurrency(Math.round(value))}</span>
                <span data-testid="profit-text" data-zero={tone.isZero} className={`flex flex-wrap justify-end gap-x-1 text-sm font-bold tabular-nums ${tone.colorClass}`}>
                  <span className="whitespace-nowrap">{tone.sign}{formatCurrency(Math.round(tone.amount))}</span>{" "}
                  <span className="whitespace-nowrap">({tone.sign}{tone.rate.toFixed(1)}%)</span>
                </span>
              </div>
            </button>
          </CollapsibleTrigger>
        </div>
        <CollapsibleContent>
          <div className={ASSET_THEME.cardExpandBox}>
            <div className={`grid grid-cols-2 sm:grid-cols-4 px-4 py-2.5 gap-4 ${ASSET_THEME.cardSection}`}>
              <div><p className={ASSET_THEME.cardDetailLabel}>매입가</p><p className={ASSET_THEME.cardDetailValue}>{formatCurrency(coin.averagePrice)}</p></div>
              <div><p className={ASSET_THEME.cardDetailLabel}>총 매입금액</p><p className={ASSET_THEME.cardDetailValue}>{formatCurrency(cost)}</p></div>
              <div><p className={ASSET_THEME.cardDetailLabel}>현재가</p><p className={ASSET_THEME.cardDetailValueBold} style={{ color: "var(--accent-teal)" }}>{formatCurrency(coin.currentPrice)}</p></div>
              <div><p className={ASSET_THEME.cardDetailLabel}>총 평가금액</p><p className={ASSET_THEME.cardDetailValueBold} style={{ color: "var(--accent-teal)" }}>{formatCurrency(value)}</p></div>
            </div>
            {/* 매수/매도 기록·내역 — 개별 거래소 항목은 실제 id를 가지므로 여기서 제공 */}
            <div className="px-3 dark:px-4 py-2 flex items-center gap-2 bg-muted/5 dark:bg-transparent">
              <Button variant="secondary" size="sm" className="h-8 flex-1 text-sm gap-1" onClick={() => dispatchAddCryptoTx(coin.id)}>
                <ArrowLeftRight className="size-3.5" /> 매수/매도 기록
              </Button>
              <Button variant="secondary" size="sm" className="h-8 flex-1 text-sm gap-1" onClick={openTxView}>
                <History className="size-3.5" /> 매수/매도 내역
              </Button>
            </div>
            <div className={ASSET_THEME.cardActions}>
              <Button size="icon" variant="secondary" className={`${ASSET_THEME.cardActionButton} relative after:absolute after:-inset-y-[5px] after:-left-[6px] after:-right-1`} title="수정" aria-label={`${coin.name} 수정`} data-testid={`crypto-edit-${coin.id}`} onClick={() => window.dispatchEvent(new CustomEvent("trigger-edit-crypto", { detail: { id: coin.id } }))}>
                <Pencil className="size-3.5" />
              </Button>
              <Button size="icon" variant="secondary" className={`${ASSET_THEME.cardActionButton} relative after:absolute after:-inset-y-[5px] after:-left-1 after:-right-[6px]`} title="삭제" aria-label={`${coin.name} 삭제`} data-testid={`crypto-delete-${coin.id}`} onClick={() => {
                if (!confirm(deleteConfirmMessage(coin.name))) return;
                onDelete(coin.id);
              }}>
                <Trash2 className="size-3.5" />
              </Button>
            </div>
            <div className="px-4 py-2 flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted-foreground bg-muted/5 dark:bg-transparent">
              <span className="flex items-center gap-1"><Clock className="size-3" /><span className={`font-medium ${ASSET_THEME.text.default}`}>{formatHoldingPeriod(coin.purchaseDate)} 보유</span></span>
              <span className="flex items-center gap-1"><Calendar className="size-3" /><span className={`font-medium ${ASSET_THEME.text.default}`}>{coin.purchaseDate} 매수</span></span>
              {coin.description && <span className="w-full text-primary truncate"># {coin.description}</span>}
            </div>
          </div>
        </CollapsibleContent>
      </div>
    </Collapsible>
  );
}

function CryptoCard({ coin, value, profit, profitRate, pct, color, onDelete, onDeleteGroup, groupItems, subItems }: {
  coin: { id: string; symbol?: string; name: string; quantity: number; averagePrice: number; currentPrice: number; purchaseDate: string; description?: string };
  value: number; profit: number; profitRate: number; pct: number; color: string;
  onDelete: (id: string) => void;
  onDeleteGroup?: (ids: string[]) => void;
  groupItems?: Crypto[];
  subItems?: Crypto[];
}) {
  const [open, setOpen] = useState(false);
  const tone = profitTone(profit, profitRate);
  const hasSubItems = !!subItems && subItems.length > 0;
  const effectiveGroupItems = groupItems ?? [];
  const { navigate } = useAssetNavigation();
  const setTxTarget = useCryptoTxViewStore((s) => s.setTarget);
  const openTxView = () => {
    setTxTarget({ cryptoId: coin.id, name: coin.name });
    navigate({ type: "detail", tab: "crypto-transactions" });
  };
  return (
    <Collapsible open={open} onOpenChange={setOpen} className={`mb-2 dark:mb-0 ${ASSET_THEME.cardOpenDivider}`}>
      <div className={ASSET_THEME.cardWrapper}>
        <div className={ASSET_THEME.cardHeader}>
          <CollapsibleTrigger asChild>
            <button className={ASSET_THEME.cardTriggerButton}>
              <div className="size-6 sm:size-7 rounded-full flex items-center justify-center flex-shrink-0" style={{ backgroundColor: color }}>
                <span className="text-[10px] font-bold text-white">{(coin.symbol || coin.name).replace(/[^A-Za-z]/g, "").slice(0, 2).toUpperCase() || "?"}</span>
              </div>
              {/* 5.180 #369 — 금액 열이 shrink-0(359 이하만 45% 상한)이라 360 이상에서 버튼이 넘쳐 `˅`·금액이 카드 밖으로 잘렸다.
                  넘칠 때 줄이는 순서: ① 금액 열(shrink-[100], 최소 = 금액 한 줄 폭 → 수익률만 다음 줄) ② 메타 줄(조각 사이에서만 꺾음, C152 DotLead)
                  ③ 수량 줄바꿈(금액 열이 최소이고 메타가 꺾여도 모자랄 때만, 30억대·320 다크 등). 수량은 자르지 않는다.
                  왼쪽 열 기준 폭은 메타 한 줄(flex-auto, 이름 줄은 w-0 min-w-full로 폭 계산에서 빠지고 남는 폭에서 2줄까지).
                  메타 줄 폭 = 왼쪽 열 + DOT_WRAP_ROW 당김 8px + 여유 2px — ①에서 왼쪽 열이 서브픽셀만큼 함께 줄어도 메타가 꺾이지 않게 */}
              <div data-testid="crypto-row-left" className="flex-auto">
                <div className={`${ASSET_THEME.cardInfoTitle} w-0 min-w-full`}>
                  <span className={ASSET_THEME.cardInfoName} title={coin.name.length > 10 ? coin.name : undefined}>{coin.name}</span>
                  {coin.symbol && <span className="text-2xs text-muted-foreground font-mono shrink-0">{coin.symbol}</span>}
                </div>
                <div data-testid="crypto-row-meta" className={`mt-0.5 flex w-[calc(100%+0.625rem)] flex-wrap items-center gap-1 ${DOT_WRAP_ROW}`}>
                  <span data-testid="crypto-row-qty" className={`${DOT_WRAP_FIRST} text-sm text-foreground [overflow-wrap:anywhere]`}>{coin.quantity.toLocaleString(undefined, { maximumFractionDigits: 10 })}개</span>
                  <span className="text-sm whitespace-nowrap"><DotLead /><span data-testid="row-share" className="font-semibold text-foreground tabular-nums">{pct.toFixed(1)}%</span></span>
                </div>
              </div>
              <div data-testid="crypto-row-right" className="shrink-[100] text-right">
                <p className={`${ASSET_THEME.cardAmountMain} ${ASSET_THEME.text.default} whitespace-nowrap`}>{formatPriceByMode(value)}</p>
                <div data-testid="profit-text" data-zero={tone.isZero} className={`${ASSET_THEME.cardAmountProfitRow} flex-wrap justify-end gap-y-0`}>
                  <p className={`${ASSET_THEME.cardAmountSub} ${tone.colorClass} whitespace-nowrap`}>{tone.sign}{formatPriceByMode(Math.round(tone.amount))}</p>
                  <p className={`${ASSET_THEME.cardAmountRate} ${tone.colorClass} whitespace-nowrap`}>({tone.sign}{tone.rate.toFixed(1)}%)</p>
                </div>
              </div>
              <ChevronDown className={`size-3.5 sm:size-4 text-muted-foreground flex-shrink-0 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
            </button>
          </CollapsibleTrigger>
        </div>
        <div className="h-0.5 w-full bg-muted dark:mx-4 dark:mb-3 dark:w-auto dark:rounded-full dark:overflow-hidden">
          <div className="h-full" style={{ width: `${pct}%`, backgroundColor: color }} />
        </div>
        {!open && <div className="h-1.5 bg-muted/20 dark:hidden" />}
        <CollapsibleContent>
          <div className={ASSET_THEME.cardExpandBox}>
            {/* 종합 — 거래소 분할 여부와 무관하게 병합 대표(coin)의 합산 상세를 항상 노출 (주식과 동일 형태) */}
            <div className={`flex items-start gap-2 px-4 py-2.5 ${ASSET_THEME.cardSection}`}>
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 min-w-0 flex-1">
                <span className="text-sm font-semibold text-foreground break-all">{coin.name}</span>
                {coin.symbol && <span className="text-sm font-mono font-medium text-muted-foreground">({coin.symbol})</span>}
              </div>
              <span className="text-sm text-foreground font-semibold shrink-0 whitespace-nowrap tabular-nums">총 {coin.quantity.toLocaleString(undefined, { maximumFractionDigits: 10 })}개</span>
            </div>
            <div className={`grid grid-cols-2 sm:grid-cols-4 px-4 py-2.5 gap-4 ${ASSET_THEME.cardSection}`}>
              <div><p className={ASSET_THEME.cardDetailLabel}>매입가</p><p className={ASSET_THEME.cardDetailValue}>{formatCurrency(coin.averagePrice)}</p></div>
              <div><p className={ASSET_THEME.cardDetailLabel}>총 매입금액</p><p className={ASSET_THEME.cardDetailValue}>{formatCurrency(coin.averagePrice * coin.quantity)}</p></div>
              <div><p className={ASSET_THEME.cardDetailLabel}>현재가</p><p className={ASSET_THEME.cardDetailValueBold} style={{ color: "var(--accent-teal)" }}>{formatCurrency(coin.currentPrice)}</p></div>
              <div><p className={ASSET_THEME.cardDetailLabel}>총 평가금액</p><p className={ASSET_THEME.cardDetailValueBold} style={{ color: "var(--accent-teal)" }}>{formatCurrency(coin.currentPrice * coin.quantity)}</p></div>
            </div>
            {/* 매수/매도 기록·내역 — 하위 항목(거래소)이 있으면 몇 개든 종합 레벨에서는 항상 숨기고
                아래 거래소별 항목에서만 개별 기록한다(주식 StockCard와 동일 규칙). */}
            {!hasSubItems && (
              <div className="px-3 dark:px-4 py-2 flex items-center gap-2 bg-muted/5 dark:bg-transparent">
                <Button variant="secondary" size="sm" className="h-8 flex-1 text-sm gap-1" onClick={() => dispatchAddCryptoTx(coin.id)}>
                  <ArrowLeftRight className="size-3.5" /> 매수/매도 기록
                </Button>
                <Button variant="secondary" size="sm" className="h-8 flex-1 text-sm gap-1" onClick={openTxView}>
                  <History className="size-3.5" /> 매수/매도 내역
                </Button>
              </div>
            )}
            <div className={ASSET_THEME.cardActions}>
              <Button size="icon" variant="secondary" className={`${ASSET_THEME.cardActionButton} relative after:absolute after:-inset-y-[5px] after:-left-[6px] after:-right-1${hasSubItems && effectiveGroupItems.length > 1 ? " !opacity-20 cursor-not-allowed" : ""}`} disabled={hasSubItems && effectiveGroupItems.length > 1} title="수정" aria-label={`${coin.name} 수정`} data-testid={`crypto-edit-${coin.id}`} onClick={() => window.dispatchEvent(new CustomEvent("trigger-edit-crypto", { detail: { id: coin.id } }))}>
                <Pencil className="size-3.5" />
              </Button>
              <Button size="icon" variant="secondary" className={`${ASSET_THEME.cardActionButton} relative after:absolute after:-inset-y-[5px] after:-left-1 after:-right-[6px]`} title="삭제" aria-label={`${coin.name} 삭제`} data-testid={`crypto-delete-${coin.id}`} onClick={() => {
                if (!confirm(deleteConfirmMessage(coin.name, { count: effectiveGroupItems.length }))) return;
                if (effectiveGroupItems.length <= 1) {
                  onDelete(coin.id);
                } else {
                  onDeleteGroup?.(effectiveGroupItems.map((c) => c.id));
                }
              }}>
                <Trash2 className="size-3.5" />
              </Button>
            </div>
            {!hasSubItems && (
              <div className={`px-4 py-2 flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted-foreground ${ASSET_THEME.cardSectionMeta}`}>
                <span className="flex items-center gap-1"><Clock className="size-3" /><span className={`font-medium ${ASSET_THEME.text.default}`}>{formatHoldingPeriod(coin.purchaseDate)} 보유</span></span>
                <span className="flex items-center gap-1"><Calendar className="size-3" /><span className={`font-medium ${ASSET_THEME.text.default}`}>{coin.purchaseDate} 매수</span></span>
                {coin.description && <span className="w-full text-primary truncate"># {coin.description}</span>}
              </div>
            )}
            {hasSubItems && (
              <div data-testid="detail-subitems" className={`px-3 py-2.5 space-y-1.5 ${ASSET_THEME.subItemsWell}`}>
                <p className="text-sm font-semibold text-muted-foreground px-1 pb-0.5">거래소별 항목</p>
                {subItems!.map((sub, idx) => (
                  <SubCryptoCard key={sub.id} coin={sub} idx={idx} onDelete={onDelete} />
                ))}
              </div>
            )}
          </div>
        </CollapsibleContent>
      </div>
    </Collapsible>
  );
}

export function CryptoTab() {
  const { assetData, deleteCrypto, deleteCryptos, getAssetSummary } = useAssetData();
  const summary = getAssetSummary();

  const handleDelete = (id: string) => {
    deleteCrypto(id);
    toast.success("삭제되었습니다.");
  };

  const handleDeleteGroup = (ids: string[]) => {
    deleteCryptos(ids);
    toast.success("삭제되었습니다.");
  };

  const groupedCrypto = Array.from(groupCryptoBySymbol(assetData.crypto).values());
  const sorted = groupedCrypto
    .map((groupItems) => {
      const coin = mergeCryptoGroup(groupItems);
      const value = coin.quantity * coin.currentPrice;
      const cost = coin.quantity * coin.averagePrice;
      const profit = value - cost;
      const profitRate = cost > 0 ? (profit / cost) * 100 : 0;
      const subItems = groupItems.length > 1 || (groupItems.length > 0 && !!groupItems[0]?.exchange) ? groupItems : undefined;
      return { coin, groupItems, subItems, value, cost, profit, profitRate };
    })
    .filter((d) => d.value > 0)
    .sort((a, b) => b.value - a.value);

  const totalValue = summary.cryptoValue;
  const totalProfit = summary.cryptoProfit;
  const totalCost = summary.cryptoCost;

  // 코인 묶음이 1개면 비중 바·범례·'전체' 칩을 숨긴다(5.221 UI3). 2개 이상은 현행
  const isSingle = sorted.length === 1;

  const cryptoColors = assignColors(sorted.map((d) => ({ value: d.value })));

  return (
    <Card className={ASSET_THEME.contentCard}>
      <CardHeader className={ASSET_THEME.contentPad}>
        <CardTitle className={PAGE_TITLE}>암호화폐</CardTitle>
      </CardHeader>
      <CardContent className={`space-y-4 ${ASSET_THEME.contentPad}`}>
        <DetailSummaryHeader
          label="총 암호화폐 평가금액"
          value={totalValue}
          countUp={{ id: "detail:crypto", snapshotKey: "crypto" }}
          valueClass={ASSET_THEME.text.default}
          inline={<ProfitMetric label="평가손익" profit={totalProfit} cost={totalCost} />}
        />

        {/* 카테고리 selector — 단일 옵션(전체)로 다른 탭과 시각 통일 */}
        {!isSingle && (
          <div className="flex justify-start">
            <InlineSelector
              value="all"
              onChange={() => { }}
              options={[{ value: "all", label: "전체" }]}
              ariaLabel="암호화폐 카테고리"
            />
          </div>
        )}

        {/* 거래소별 합계(#325) — 묶음 2개 이상·총 평가금>0일 때만, 접힘 기본·읽기 전용. 인증카드 DOM 0 */}
        <ExchangeTotalsBlock crypto={assetData.crypto} />

        {/* 비중 바·범례 — 분류가 '전체' 하나라 지금 탭 = 전체(#360 공용 범례) */}
        {!isSingle && (
          <ShareBarLegend
            scope="crypto"
            total={totalValue}
            items={sorted.map(({ coin, value }, idx) => ({ id: coin.id, name: coin.name, value, color: cryptoColors[idx] ?? MAIN_PALETTE[0] }))}
          />
        )}

        {sorted.length === 0 ? (
          <div className="flex h-36 items-center justify-center rounded-lg border border-dashed">
            <p className="text-muted-foreground text-sm">등록된 암호화폐가 없습니다.</p>
          </div>
        ) : (
          <div data-testid="detail-list-box-crypto" className={`space-y-2 ${ASSET_THEME.listBox}`}>
            {sorted.map(({ coin, groupItems, subItems, value, profit, profitRate }, idx) => {
              const pct = totalValue > 0 ? (value / totalValue) * 100 : 0;
              const color = cryptoColors[idx] ?? MAIN_PALETTE[0];
              return (
                <CryptoCard key={coin.id} coin={coin} value={value} profit={profit} profitRate={profitRate} pct={pct} color={color} onDelete={handleDelete} onDeleteGroup={handleDeleteGroup} groupItems={groupItems} subItems={subItems} />
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
