"use client";

import { periodPresetFrom, type PeriodPreset } from "@/lib/asset/kst-period";
import { useMemo, useState } from "react";
import { ArrowLeftRight, Trash2, ArrowDownLeft, ArrowUpRight, Plus } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { InlineSelector } from "../../../layout/ui/inline-selector";
import { useAssetData } from "@/contexts/asset-data-context";
import { useCashTxViewStore } from "@/stores/cash-tx-view-store";
import { dispatchAddCashTx } from "../../../layout/navigation/asset-dispatch";
import { formatCurrencyDisplay } from "../asset-detail-tabs";
import { ASSET_THEME, getProfitLossColor, PAGE_TITLE } from "@/config/theme";
import { reflectedDeleteBalance, cashBalanceFloor } from "@/lib/trade/cash-tx-utils";
import type { CashTransaction } from "@/types/asset";
import { TxMemo } from "../tx-memo";
import { useDividendTags } from "@/hooks/use-cash-tx-tags";

type DatePreset = PeriodPreset;
type TypeFilter = "all" | "deposit" | "withdrawal";

const DATE_PRESETS = [
  { value: "1m" as DatePreset, label: "1개월" },
  { value: "3m" as DatePreset, label: "3개월" },
  { value: "1y" as DatePreset, label: "1년" },
  { value: "all" as DatePreset, label: "전체" },
];
const TYPE_FILTERS = [
  { value: "all" as TypeFilter, label: "전체" },
  { value: "deposit" as TypeFilter, label: "입금" },
  { value: "withdrawal" as TypeFilter, label: "출금" },
];

export function CashTxView() {
  const { assetData, deleteCashTransaction, deleteCashTransactionWithBalance } = useAssetData();
  const target = useCashTxViewStore((s) => s.target);
  // 배당으로 적은 입금(#329) — 분류 표시는 분리 키에서 읽는다(거래 레코드에는 없다)
  const dividendTags = useDividendTags();
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [datePreset, setDatePreset] = useState<DatePreset>("all");
  const [deleteTarget, setDeleteTarget] = useState<CashTransaction | null>(null);

  const cash = assetData.cash.find((c) => c.id === target?.cashId);
  const currency = cash?.currency || "KRW";

  const fromDate = periodPresetFrom(datePreset);
  const list = useMemo(() => {
    return (assetData.cashTransactions || [])
      .filter((t) => t.cashId === target?.cashId)
      .filter((t) => (typeFilter === "all" ? true : t.type === typeFilter))
      .filter((t) => t.date >= fromDate)
      .sort((a, b) => (a.date === b.date ? b.createdAt.localeCompare(a.createdAt) : b.date.localeCompare(a.date)));
  }, [assetData.cashTransactions, target?.cashId, typeFilter, fromDate]);

  // 통계 — 필터 범위 기준
  const stats = useMemo(() => {
    let dep = 0, wd = 0;
    for (const t of list) {
      if (t.type === "deposit") dep += t.amount;
      else wd += t.amount;
    }
    return { dep, wd, net: dep - wd };
  }, [list]);

  const [recordOnlyTarget, setRecordOnlyTarget] = useState<CashTransaction | null>(null);

  const confirmDelete = (tx: CashTransaction) => {
    if (tx.reflected) {
      setDeleteTarget(tx); // 잔액 역가감 확인
    } else {
      setRecordOnlyTarget(tx); // 기록만 — 잔액 변화 없음
    }
  };

  const runReflectedDelete = () => {
    const tx = deleteTarget;
    if (!tx || !cash) return;
    // 반영 역가감: 입금 삭제=−amount / 출금 삭제=+amount
    const newBalance = reflectedDeleteBalance(cash.balance, tx, currency);
    if (deleteCashTransactionWithBalance(tx.id, cash.id, { balance: newBalance })) {
      const diff = newBalance - cash.balance;
      toast.success(`삭제하고 잔액을 되돌렸어요. (${diff >= 0 ? "+" : "−"}${formatCurrencyDisplay(Math.abs(diff), currency)})`);
    } else {
      toast.error("삭제하지 못했어요. 잠시 후 다시 시도해 주세요.");
    }
    setDeleteTarget(null);
  };

  const deleteNext = deleteTarget && cash ? reflectedDeleteBalance(cash.balance, deleteTarget, currency) : 0;
  const deleteFloored = !!deleteTarget && !!cash && deleteNext === cashBalanceFloor(currency) && cash.balance + (deleteTarget.type === "deposit" ? -deleteTarget.amount : deleteTarget.amount) < deleteNext;

  if (!target || !cash) {
    return (
      <Card className={`min-w-0 ${ASSET_THEME.contentCard}`}>
        <CardContent className={`py-10 text-center text-sm text-muted-foreground ${ASSET_THEME.contentPad}`}>
          현금 계좌를 선택하면 입출금 내역이 표시됩니다.
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className={`min-w-0 ${ASSET_THEME.contentCard}`}>
      <CardHeader className={ASSET_THEME.contentPad}>
        <CardTitle className={`flex items-center gap-2 ${PAGE_TITLE}`}>
          <ArrowLeftRight className="size-5 text-primary" />
          {target.name} · 입출금 내역
        </CardTitle>
      </CardHeader>
      <CardContent className={`space-y-4 min-w-0 ${ASSET_THEME.contentPad}`}>
        {/* 요약 */}
        <div className="flex flex-wrap justify-between gap-x-3 gap-y-2 rounded-lg bg-muted/30 dark:bg-card dark:rounded-xl dark:shadow-sm px-3 py-3">
          <div>
            <p className="text-sm text-muted-foreground">입금</p>
            <p className={`text-sm font-bold tabular-nums whitespace-nowrap ${ASSET_THEME.profit}`}>+{formatCurrencyDisplay(stats.dep, currency)}</p>
          </div>
          <div>
            <p className="text-sm text-muted-foreground">출금</p>
            <p className={`text-sm font-bold tabular-nums whitespace-nowrap ${ASSET_THEME.loss}`}>−{formatCurrencyDisplay(stats.wd, currency)}</p>
          </div>
          <div>
            <p className="text-sm text-muted-foreground">순유입</p>
            <p className={`text-sm font-bold tabular-nums whitespace-nowrap ${getProfitLossColor(stats.net)}`}>{stats.net >= 0 ? "+" : "−"}{formatCurrencyDisplay(Math.abs(stats.net), currency)}</p>
          </div>
        </div>

        {/* 필터 */}
        <div className="flex flex-col gap-2">
          <InlineSelector value={typeFilter} onChange={(v) => setTypeFilter(v as TypeFilter)} options={TYPE_FILTERS} ariaLabel="유형 필터" />
          <InlineSelector value={datePreset} onChange={(v) => setDatePreset(v as DatePreset)} options={DATE_PRESETS} ariaLabel="기간 필터" />
        </div>

        {/* 기록 버튼 */}
        <Button variant="brand" className="w-full gap-1" onClick={() => dispatchAddCashTx(cash.id)}>
          <Plus className="size-4" /> 입출금 기록
        </Button>

        {/* 목록 */}
        {list.length > 0 ? (
          <div className="divide-y divide-border dark:divide-border/40 dark:rounded-xl dark:bg-card dark:shadow-sm dark:px-4">
            {list.map((t) => {
              const isDep = t.type === "deposit";
              const dividendTag = isDep ? dividendTags[t.id] : undefined;
              return (
                <div key={t.id} className="flex items-center gap-3 py-2.5 max-[360px]:flex-wrap max-[360px]:gap-y-0.5">
                  <div className={`size-8 rounded-full flex items-center justify-center shrink-0 ${isDep ? `bg-red-500/10 ${ASSET_THEME.profit}` : `bg-blue-500/10 ${ASSET_THEME.loss}`}`}>
                    {isDep ? <ArrowDownLeft className="size-4" /> : <ArrowUpRight className="size-4" />}
                  </div>
                  <div className="min-w-0 flex-1 max-[360px]:order-last max-[360px]:basis-full max-[360px]:pl-11">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-sm font-semibold">{isDep ? "입금" : "출금"}</span>
                      {isDep && t.recurring && <Badge variant="outline" className="text-2xs px-1 py-0 leading-tight text-amber-600 border-amber-600">정기</Badge>}
                      {/* 내가 적은 배당 = 면(secondary). 정기·기록만은 선 — 글자는 `배당` 고정, 종목명은 날짜 아래 줄 */}
                      {dividendTag && <Badge data-testid="tx-dividend-badge" variant="secondary" className="text-2xs px-1.5 py-0 leading-tight font-semibold">배당</Badge>}
                      {!t.reflected && <Badge data-testid="tx-record-only-badge" variant="outline" className="text-2xs px-1 py-0 leading-tight text-muted-foreground">기록만</Badge>}
                    </div>
                    <p className="text-sm max-[360px]:text-xs text-muted-foreground tabular-nums"><span className="whitespace-nowrap">{t.date}</span></p>
                    {dividendTag?.stockName && <p data-testid="tx-dividend-stock" className="text-sm max-[360px]:text-xs text-muted-foreground truncate">{dividendTag.stockName}</p>}
                    {t.memo && <TxMemo memo={t.memo} />}
                  </div>
                  <span className={`text-sm font-bold tabular-nums shrink-0 max-[360px]:ml-auto ${isDep ? ASSET_THEME.profit : ASSET_THEME.loss}`}>
                    {isDep ? "+" : "−"}{formatCurrencyDisplay(t.amount, t.currency)}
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
            {(assetData.cashTransactions || []).some((t) => t.cashId === target?.cashId) ? "이 조건에 맞는 기록이 없어요" : "아직 입출금 기록이 없어요"}
          </p>
        )}
      </CardContent>

      {/* 반영 거래 삭제 확인 (잔액 역가감) */}
      {deleteTarget && (
        <Dialog open onOpenChange={(o) => { if (!o) setDeleteTarget(null); }}>
          <DialogContent data-testid="tx-reflected-delete-confirm" className="sm:max-w-md touch-pan-y">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-destructive">
                <Trash2 className="size-5" />
                반영된 기록 삭제
              </DialogTitle>
            </DialogHeader>
            <p className="text-sm text-muted-foreground break-keep text-balance">
              이 기록은 잔액에 반영돼 있어요. 삭제하면 잔액이 되돌아가요.
            </p>
            <p className="text-sm tabular-nums rounded-lg bg-muted/40 p-3">
              {formatCurrencyDisplay(cash.balance, currency)}
              <span className="text-muted-foreground/60"> → </span>
              <span className="font-semibold">{formatCurrencyDisplay(deleteNext, currency)}</span>
              <span className="text-muted-foreground"> ({deleteNext - cash.balance >= 0 ? "+" : "−"}{formatCurrencyDisplay(Math.abs(deleteNext - cash.balance), currency)})</span>
            </p>
            {deleteFloored && (
              <p className="text-sm text-muted-foreground">잔액이 부족해 {formatCurrencyDisplay(deleteNext, currency)}만 남아요.</p>
            )}
            <DialogFooter className="flex flex-col gap-2 sm:flex-row sm:justify-end">
              <Button data-testid="tx-reflected-delete-ok" size="lg" variant="destructive" onClick={runReflectedDelete} className="flex-1 min-h-10 sm:flex-initial">삭제</Button>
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
            <p className="text-sm text-muted-foreground text-pretty break-keep">이 기록만 지워요. 잔액은 그대로예요</p>
            <DialogFooter className="flex flex-col gap-2 sm:flex-row sm:justify-end">
              <Button data-testid="tx-delete-confirm-ok" size="lg" variant="destructive" onClick={() => { if (deleteCashTransaction(recordOnlyTarget.id)) toast.success("삭제했어요."); setRecordOnlyTarget(null); }} className="flex-1 min-h-10 sm:flex-initial">삭제</Button>
              <Button data-testid="tx-delete-confirm-cancel" size="lg" variant="secondary" autoFocus onClick={() => setRecordOnlyTarget(null)} className="flex-1 min-h-10 sm:flex-initial">취소</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </Card>
  );
}
