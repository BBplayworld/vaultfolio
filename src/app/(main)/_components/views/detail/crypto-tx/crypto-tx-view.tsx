"use client";

import { periodPresetFrom, type PeriodPreset } from "@/lib/asset/kst-period";
import { useMemo, useState } from "react";
import { ArrowLeftRight, Trash2, TrendingUp, TrendingDown, Plus } from "lucide-react";
import { toast } from "sonner";
import { COIN_DELETE_ZERO_FAIL_TOAST, TRADE_DELETE_FAIL_TOAST } from "@/lib/trade/trade-form";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { InlineSelector } from "../../../layout/ui/inline-selector";
import { useAssetData } from "@/contexts/asset-data-context";
import { useCryptoTxViewStore } from "@/stores/crypto-tx-view-store";
import { dispatchAddCryptoTx } from "../../../layout/navigation/asset-dispatch";
import { formatCurrency } from "@/lib/number-utils";
import { rollbackTransaction, type PositionLike } from "@/lib/trade/trade-utils";
import { applyRollbackAvgInput, needsRollbackAvgInput } from "@/lib/trade/trade-form";
import { NumberInput } from "@/components/ui/number-input";
import { WON_MAX } from "@/lib/number-input-guard";
import { RelinkEntry } from "../../../forms/asset-update/relink/relink-entry";
import { planRemoveLink } from "@/lib/trade/linked-record";
import { FLOW_KEEP_NOTE, revertNoteText, revertToastSuffix } from "@/lib/trade/link-text";
import { flowNoteApplies } from "@/lib/trade/flow-record";
import { ASSET_THEME, PAGE_TITLE } from "@/config/theme";
import type { Crypto, CryptoTransaction } from "@/types/asset";
import { TxMemo } from "../tx-memo";

type DatePreset = PeriodPreset;
type TypeFilter = "all" | "buy" | "sell";

const DATE_PRESETS = [
  { value: "1m" as DatePreset, label: "1개월" },
  { value: "3m" as DatePreset, label: "3개월" },
  { value: "1y" as DatePreset, label: "1년" },
  { value: "all" as DatePreset, label: "전체" },
];
const TYPE_FILTERS = [
  { value: "all" as TypeFilter, label: "전체" },
  { value: "buy" as TypeFilter, label: "매수" },
  { value: "sell" as TypeFilter, label: "매도" },
];

interface CryptoPosition extends PositionLike {
  cryptoId: string;
}

function getCryptoPosition(coin: Crypto): CryptoPosition {
  return {
    cryptoId: coin.id,
    quantity: coin.quantity,
    avgPrice: coin.averagePrice,
    avgExchangeRate: 0,
    source: coin.positionSource ?? "manual",
    effectiveDate: coin.positionEffectiveDate ?? coin.purchaseDate,
    lockedByManual: false,
  };
}

export function CryptoTxView() {
  const { assetData, deleteCryptoTransaction, deleteCryptoTransactionWithPosition } = useAssetData();
  const target = useCryptoTxViewStore((s) => s.target);
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [datePreset, setDatePreset] = useState<DatePreset>("all");
  const [deleteTarget, setDeleteTarget] = useState<{ tx: CryptoTransaction; preview: { quantity: number; avgPrice: number } } | null>(null);

  const coin = assetData.crypto.find((c) => c.id === target?.cryptoId);

  const fromDate = periodPresetFrom(datePreset);
  const list = useMemo(() => {
    return (assetData.cryptoTransactions || [])
      .filter((t) => t.cryptoId === target?.cryptoId)
      .filter((t) => (typeFilter === "all" ? true : t.type === typeFilter))
      .filter((t) => t.date >= fromDate)
      .sort((a, b) => (a.date === b.date ? b.createdAt.localeCompare(a.createdAt) : b.date.localeCompare(a.date)));
  }, [assetData.cryptoTransactions, target?.cryptoId, typeFilter, fromDate]);

  // 통계 — 필터 범위 기준
  const stats = useMemo(() => {
    let buyQty = 0, buyAmt = 0, sellQty = 0, sellAmt = 0;
    for (const t of list) {
      const amt = t.price * t.quantity;
      if (t.type === "buy") { buyQty += t.quantity; buyAmt += amt; }
      else { sellQty += t.quantity; sellAmt += amt; }
    }
    return { buyQty, buyAmt, sellQty, sellAmt };
  }, [list]);

  const [avgInput, setAvgInput] = useState(0); // 롤백 결과 평단 미상일 때 입력받는 평단(5.246 #533)
  const [recordOnlyTarget, setRecordOnlyTarget] = useState<CryptoTransaction | null>(null);

  const confirmDelete = (tx: CryptoTransaction) => {
    if (!tx.reflected || !coin) {
      setRecordOnlyTarget(tx); // 기록만 — 보유 수량 변화 없음
      return;
    }
    // 가중평균 포지션이라 단순 산술 역가감이 아니라 거래로그 전체를 재적용해 롤백해야 정확하다.
    const pos = getCryptoPosition(coin);
    const allTx = (assetData.cryptoTransactions || []).filter((t) => t.cryptoId === coin.id);
    const rolledBack = rollbackTransaction(pos, allTx, tx.id);
    setAvgInput(0);
    setDeleteTarget({ tx, preview: { quantity: rolledBack.quantity, avgPrice: rolledBack.avgPrice } });
  };

  const runReflectedDelete = () => {
    if (!deleteTarget || !coin) return;
    const { tx } = deleteTarget;
    const preview = applyRollbackAvgInput(deleteTarget.preview, needsRollbackAvgInput(deleteTarget.preview) ? avgInput : undefined);
    if (!preview) return; // 평단 미상인데 입력 전 — 저장 차단
    const linkPlan = planRemoveLink(assetData, tx.id);
    if (deleteCryptoTransactionWithPosition(tx.id, coin.id, {
      quantity: preview.quantity,
      averagePrice: preview.avgPrice,
      positionSource: "computed",
    }, linkPlan ? { revertLink: true } : undefined)) {
      toast.success(`삭제하고 포지션을 되돌렸어요.${linkPlan ? revertToastSuffix(linkPlan.kind) : ""}`);
    } else {
      // 저장 관문 거부 — 창을 유지하고 알린다(무음 실패 0, #357). 결과 0개면 그 이유를 말한다
      toast.error(preview.quantity <= 0 ? COIN_DELETE_ZERO_FAIL_TOAST : TRADE_DELETE_FAIL_TOAST, { className: "break-keep text-balance" });
      return;
    }
    setDeleteTarget(null);
  };

  if (!target || !coin) {
    return (
      <Card className={`min-w-0 ${ASSET_THEME.contentCard}`}>
        <CardContent className={`py-10 text-center text-sm text-muted-foreground ${ASSET_THEME.contentPad}`}>
          코인을 선택하면 매수/매도 내역이 표시돼요.
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className={`min-w-0 ${ASSET_THEME.contentCard}`}>
      <CardHeader className={ASSET_THEME.contentPad}>
        <CardTitle className={`flex items-center gap-2 ${PAGE_TITLE}`}>
          <ArrowLeftRight className="size-5 text-primary" />
          {target.name} · 매수/매도 내역
        </CardTitle>
      </CardHeader>
      <CardContent className={`space-y-4 min-w-0 ${ASSET_THEME.contentPad}`}>
        {/* 요약 */}
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-xl bg-red-500/5 px-3 py-2">
            <p className={`flex items-center gap-1 text-sm ${ASSET_THEME.profit}`}><TrendingUp className="size-3" /> 매수</p>
            <p className="font-bold tabular-nums">{stats.buyQty.toLocaleString(undefined, { maximumFractionDigits: 10 })}개</p>
            <p className="text-sm text-muted-foreground tabular-nums">{formatCurrency(Math.round(stats.buyAmt))}</p>
          </div>
          <div className="rounded-xl bg-blue-500/5 px-3 py-2">
            <p className={`flex items-center gap-1 text-sm ${ASSET_THEME.loss}`}><TrendingDown className="size-3" /> 매도</p>
            <p className="font-bold tabular-nums">{stats.sellQty.toLocaleString(undefined, { maximumFractionDigits: 10 })}개</p>
            <p className="text-sm text-muted-foreground tabular-nums">{formatCurrency(Math.round(stats.sellAmt))}</p>
          </div>
        </div>

        {/* 필터 */}
        <div className="flex flex-col gap-2">
          <InlineSelector value={typeFilter} onChange={(v) => setTypeFilter(v as TypeFilter)} options={TYPE_FILTERS} ariaLabel="유형 필터" />
          <InlineSelector value={datePreset} onChange={(v) => setDatePreset(v as DatePreset)} options={DATE_PRESETS} ariaLabel="기간 필터" />
        </div>

        {/* 기록 버튼 */}
        <Button variant="brand" className="w-full gap-1" onClick={() => dispatchAddCryptoTx(coin.id)}>
          <Plus className="size-4" /> 매수/매도 기록
        </Button>

        {/* 끊긴 거래 다시 잇기 안내(#147) — 후보 있을 때만 */}
        <RelinkEntry />

        {/* 목록 */}
        {list.length > 0 ? (
          <div className="divide-y divide-border dark:divide-border/40 dark:rounded-xl dark:bg-card dark:shadow-sm dark:px-4">
            {list.map((t) => {
              const isBuy = t.type === "buy";
              return (
                <div key={t.id} className="flex items-center gap-3 py-2.5 max-[360px]:flex-wrap max-[360px]:gap-y-0.5">
                  <span className={`text-xs font-bold shrink-0 w-8 ${isBuy ? ASSET_THEME.profit : ASSET_THEME.loss}`}>
                    {isBuy ? "매수" : "매도"}
                  </span>
                  <div className="min-w-0 flex-1 max-[360px]:order-last max-[360px]:basis-full max-[360px]:pl-11">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-sm tabular-nums max-[360px]:whitespace-nowrap">{t.quantity.toLocaleString(undefined, { maximumFractionDigits: 10 })}개 · {formatCurrency(t.price)}</span>
                      {!t.reflected && <Badge data-testid="tx-record-only-badge" variant="outline" className="text-2xs px-1 py-0 leading-tight text-muted-foreground">기록만</Badge>}
                    </div>
                    <p className="text-sm max-[360px]:text-xs text-muted-foreground tabular-nums"><span className="whitespace-nowrap">{t.date}</span></p>
                    {t.memo && <TxMemo memo={t.memo} />}
                  </div>
                  <span className={`text-sm font-bold tabular-nums shrink-0 max-[360px]:ml-auto ${isBuy ? ASSET_THEME.profit : ASSET_THEME.loss}`}>
                    {isBuy ? "+" : "−"}{formatCurrency(t.price * t.quantity)}
                  </span>
                  <Button size="icon" variant="secondary" className="relative size-7.5 shrink-0 after:absolute after:-inset-[5px] after:content-['']" title="삭제" aria-label="거래 삭제" onClick={() => confirmDelete(t)}>
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="py-8 text-center text-sm text-muted-foreground">
            {(assetData.cryptoTransactions || []).some((t) => t.cryptoId === target?.cryptoId) ? "이 조건에 맞는 기록이 없어요" : "아직 매수/매도 기록이 없어요"}
          </p>
        )}
      </CardContent>

      {/* 반영 거래 삭제 확인 (포지션 롤백) */}
      {deleteTarget && (
        <Dialog open onOpenChange={(o) => { if (!o) setDeleteTarget(null); }}>
          <DialogContent data-testid="tx-reflected-delete-confirm" className="sm:max-w-md touch-pan-y">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-destructive">
                <Trash2 className="size-5" />
                반영된 기록 삭제
              </DialogTitle>
            </DialogHeader>
            <p className="text-sm text-muted-foreground break-keep text-pretty">
              이 기록은 보유 수량·평단에 반영돼 있어요. 삭제하면 포지션이 되돌아가요.
            </p>
            <div className="text-sm tabular-nums rounded-lg bg-muted/40 p-3 space-y-1">
              <p>
                {coin.quantity.toLocaleString(undefined, { maximumFractionDigits: 10 })}개
                <span className="text-muted-foreground/60"> → </span>
                <span className="font-semibold">{deleteTarget.preview.quantity.toLocaleString(undefined, { maximumFractionDigits: 10 })}개</span>
              </p>
              <p>
                {formatCurrency(coin.averagePrice)}
                <span className="text-muted-foreground/60"> → </span>
                <span className="font-semibold">{needsRollbackAvgInput(deleteTarget.preview) && !(avgInput > 0) ? "?" : formatCurrency(needsRollbackAvgInput(deleteTarget.preview) ? avgInput : deleteTarget.preview.avgPrice)}</span>
              </p>
            </div>
            {needsRollbackAvgInput(deleteTarget.preview) && (
              <div className="space-y-2">
                <label id="rollback-avg-unknown-label" htmlFor="rollback-avg-input" data-testid="rollback-avg-unknown" className="block text-sm font-medium text-foreground break-keep">
                  평단을 알 수 없어요
                </label>
                <NumberInput
                  id="rollback-avg-input"
                  data-testid="rollback-avg-input"
                  placeholder="평단가 입력 (원)"
                  className="tabular-nums"
                  value={avgInput}
                  onChange={setAvgInput}
                  max={WON_MAX}
                  unit="원"
                  quickButtons={[]}
                />
              </div>
            )}
            {(() => {
              const p = planRemoveLink(assetData, deleteTarget.tx.id);
              return p ? (
                <p data-testid="delete-linked-record-note" className="text-sm text-muted-foreground break-keep text-pretty tabular-nums">{revertNoteText(p)}</p>
              ) : null;
            })()}
            {planRemoveLink(assetData, deleteTarget.tx.id) && flowNoteApplies(assetData, { date: deleteTarget.tx.date, name: deleteTarget.tx.name }) && (
              <p data-testid="delete-flow-keep-note" className="text-xs text-muted-foreground break-keep text-pretty">{FLOW_KEEP_NOTE}</p>
            )}
            <DialogFooter className="flex flex-col gap-2 sm:flex-row sm:justify-end">
              <Button data-testid="tx-reflected-delete-ok" size="lg" variant="destructive" onClick={runReflectedDelete} disabled={needsRollbackAvgInput(deleteTarget.preview) && !(avgInput > 0)} aria-describedby={needsRollbackAvgInput(deleteTarget.preview) ? "rollback-avg-unknown-label" : undefined} className="flex-1 min-h-10 sm:flex-initial">삭제</Button>
              <Button data-testid="tx-reflected-delete-cancel" size="lg" variant="secondary" autoFocus onClick={() => setDeleteTarget(null)} className="flex-1 min-h-10 sm:flex-initial">취소</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
      {/* 기록만 거래 삭제 확인 (잔액·수량 변화 없음) */}
      {recordOnlyTarget && (
        <Dialog open onOpenChange={(o) => { if (!o) setRecordOnlyTarget(null); }}>
          <DialogContent data-testid="tx-delete-confirm" className="sm:max-w-md touch-pan-y">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-destructive">
                <Trash2 className="size-5" />
                기록 삭제
              </DialogTitle>
            </DialogHeader>
            <p className="text-sm text-muted-foreground text-pretty break-keep">이 기록만 지워요. 보유 수량은 그대로예요</p>
            <DialogFooter className="flex flex-col gap-2 sm:flex-row sm:justify-end">
              <Button data-testid="tx-delete-confirm-ok" size="lg" variant="destructive" onClick={() => { if (deleteCryptoTransaction(recordOnlyTarget.id)) toast.success("삭제했어요."); setRecordOnlyTarget(null); }} className="flex-1 min-h-10 sm:flex-initial">삭제</Button>
              <Button data-testid="tx-delete-confirm-cancel" size="lg" variant="secondary" autoFocus onClick={() => setRecordOnlyTarget(null)} className="flex-1 min-h-10 sm:flex-initial">취소</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </Card>
  );
}
