"use client";

import { markCategoryRefreshed } from "@/lib/asset/asset-refresh-status";
import { useState, useEffect, useCallback, useMemo } from "react";
import { track } from "@/lib/analytics/ga";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";

import { ImageUp, Plus, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { ModalShell, ModalFooter } from "@/components/ui/modal-shell";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { NumberInput } from "@/components/ui/number-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { useAssetData, type LinkFlowOpts } from "@/contexts/asset-data-context";
import type { Crypto, CryptoTransaction } from "@/types/asset";
import { computeNewPosition, findDuplicateTransaction, retentionMinDate, type PositionLike } from "@/lib/trade/trade-utils";
import { validateReflection } from "@/lib/trade/validate-reflection";
import { formatCurrency } from "@/lib/number-utils";
import { blocksCoinZeroQty, COIN_ZERO_QTY_NOTE, TRADE_SAVE_FAIL_TOAST } from "@/lib/trade/trade-form";
import { LinkAccountRow, resolveRepay, useLinkFlowState } from "../../trade/link-account-row";
import { trackLinkedTrade } from "@/lib/trade/link-track";
import { evaluateLink, LINK_NONE, linkSavedToast, type LinkEval } from "@/lib/trade/link-text";
import { CryptoTradeScreenshotImport } from "../../trade/crypto-trade-screenshot-import";
import { ASSET_THEME } from "@/config/theme";
import { QTY_MAX, WON_MAX } from "@/lib/number-input-guard";

const cryptoTxFormSchema = z.object({
  cryptoId: z.string().min(1, "코인을 선택해주세요"),
  type: z.enum(["buy", "sell"]),
  quantity: z.number().min(0).refine((v) => v > 0, "수량을 입력해주세요"),
  price: z.number().min(0).refine((v) => v > 0, "체결 단가를 입력해주세요"),
  date: z.string().min(1, "날짜를 선택해주세요"),
  memo: z.string().optional(),
  reflected: z.boolean(),
});

type CryptoTxFormValues = z.infer<typeof cryptoTxFormSchema>;

// 코인 포지션(수량·평단) — 주식 PositionSnapshot과 동형이나 환율 개념이 없어 avgExchangeRate는
// 항상 0으로 둔다(trade-utils.ts의 PositionLike 구조만 충족하면 되므로 사용되지 않는다).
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
    lockedByManual: coin.positionSource === "manual" || !coin.positionSource,
  };
}

// 처음 사는 코인은 거래 입력이 아니라 `암호화폐` 등록으로 — 실제 진입 이름(FAB 보유 현황 맞추기 › 암호화폐)과 현금 결과를 적는다(#258)
const NEW_COIN_NOTE = "새 코인은 보유 현황 맞추기 › 암호화폐에서 등록해요. 산 만큼 현금을 직접 줄여 주세요";

export function CryptoTxInput() {
  const { assetData, addCryptoTransaction, addCryptoTransactionWithPosition } = useAssetData();
  const [isOpen, setIsOpen] = useState(false);
  const [screenshotOpen, setScreenshotOpen] = useState(false);
  const [mode, setMode] = useState<"select" | "manual">("select");
  const [lockedCrypto, setLockedCrypto] = useState(false); // 특정 코인 사전선택 진입
  const [dupPending, setDupPending] = useState<{ tx: CryptoTransaction; coin: Crypto } | null>(null);
  const [linkValue, setLinkValue] = useState(LINK_NONE); // 연결 계좌 — 후보 1개·이번 달 최근 연결 계좌는 행이 미리 고른다(#577)
  const linkFlow = useLinkFlowState();
  const resetLinkFlow = linkFlow.reset; // 부족분 처리·매도 후 상환(메모리)

  const cryptoAssets = assetData.crypto;
  const noCoins = !lockedCrypto && cryptoAssets.length === 0; // 보유 코인 0개 — 빈 Select 대신 안내만(#258)

  const form = useForm<CryptoTxFormValues>({
    resolver: zodResolver(cryptoTxFormSchema),
    defaultValues: {
      cryptoId: "",
      type: "buy",
      quantity: 0,
      price: 0,
      date: new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().split("T")[0],
      memo: "",
      reflected: true,
    },
  });

  const selectedCryptoId = form.watch("cryptoId");
  const txType = form.watch("type");
  const reflected = form.watch("reflected");
  const watchedQty = form.watch("quantity");
  const watchedPrice = form.watch("price");
  const selectedCrypto = cryptoAssets.find((c) => c.id === selectedCryptoId);
  const watchedDate = form.watch("date");

  // 연결 계좌 평가 — 화면 표시(미리보기·오류)와 제출 차단이 같은 값(코인은 항상 KRW)
  const linkTrade = selectedCrypto
    ? { type: txType, quantity: watchedQty || 0, price: watchedPrice || 0, currency: "KRW" as const, date: watchedDate, name: selectedCrypto.name }
    : null;
  const linkEval: LinkEval = linkTrade && watchedQty > 0 && watchedPrice > 0
    ? evaluateLink(assetData, linkTrade, linkValue, reflected, { supply: linkFlow.supply, repay: resolveRepay(linkFlow, assetData, linkTrade) })
    : { state: "none" };
  const linkFlowOpts: LinkFlowOpts | undefined = linkEval.state === "ok"
    ? { supply: linkEval.result.shortfallLoan ? { mode: "loan", loanId: linkEval.result.shortfallLoan.loanId } : linkEval.result.shortfall > 0 ? { mode: "deposit" } : undefined, repay: linkEval.result.repay ? { loanId: linkEval.result.repay.loanId, amount: linkEval.result.repay.amount } : null }
    : undefined;
  const linkToastExtra = linkEval.state === "ok" ? { deposit: linkEval.result.shortfall > 0, loan: !!(linkEval.result.shortfallLoan || linkEval.result.repay) } : undefined;

  // 반영 후 예상 포지션 인라인 미리보기 (주식 trade-input.tsx와 동일 패턴)
  const reflectionPreview = useMemo(() => {
    if (!reflected || !selectedCrypto || !(watchedQty > 0) || !(watchedPrice > 0)) return null;
    const pos = getCryptoPosition(selectedCrypto);
    if (txType === "sell" && watchedQty > pos.quantity) return { oversell: true as const };
    const tentativeTx = { type: txType, quantity: watchedQty, price: watchedPrice } as CryptoTransaction;
    return { before: pos, after: computeNewPosition(pos, tentativeTx) };
  }, [reflected, selectedCrypto, watchedQty, watchedPrice, txType]);

  // '반영' 전량 매도 = 0개 코인 → 저장 관문이 거부하므로 제출 전에 막는다(#357)
  const zeroQtyBlocked = !!selectedCrypto && blocksCoinZeroQty({ reflected, type: txType, quantity: watchedQty, holding: selectedCrypto.quantity });

  // KST 기준(스냅샷·다른 "오늘" 계산과 동일 이유, cash-tx-input.tsx와 동형)
  const todayStr = new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().split("T")[0];
  const minDate = retentionMinDate(todayStr);

  useEffect(() => {
    const handler = (e: Event) => {
      const id = (e as CustomEvent).detail?.cryptoId;
      if (id) {
        setMode("manual");
        setLockedCrypto(true);
        form.setValue("cryptoId", id);
      } else {
        setMode("select");
        setLockedCrypto(false);
      }
      setIsOpen(true);
    };
    window.addEventListener("trigger-add-crypto-tx", handler);
    return () => window.removeEventListener("trigger-add-crypto-tx", handler);
  }, [form]);

  const resetAndClose = useCallback(() => {
    form.reset();
    setIsOpen(false);
    setMode("select");
    setLockedCrypto(false);
    setDupPending(null);
    setLinkValue(LINK_NONE);
    resetLinkFlow();
  }, [form, resetLinkFlow]);

  const buildTx = (data: CryptoTxFormValues): CryptoTransaction => {
    const coin = cryptoAssets.find((c) => c.id === data.cryptoId)!;
    return {
      id: `crtx_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      cryptoId: data.cryptoId,
      symbol: coin.symbol,
      name: coin.name,
      type: data.type,
      quantity: data.quantity,
      price: data.price,
      date: data.date,
      memo: data.memo,
      reflected: data.reflected,
      reflectedAt: data.reflected ? new Date().toISOString() : undefined,
      reflectionId: undefined, // 반영 직전(commit)에 부여 — 미리 넣으면 validateReflection이 이미 반영으로 차단
      createdAt: new Date().toISOString(),
    };
  };

  // 반영 시 코인에 적용할 포지션 패치(가중평균 재계산) — 주식 buildReflectionPatch와 동일 계약
  const buildReflectionPatch = (tx: CryptoTransaction, coin: Crypto): Partial<Crypto> => {
    const pos = getCryptoPosition(coin);
    const preview = computeNewPosition(pos, tx);
    return {
      quantity: preview.quantity,
      averagePrice: preview.avgPrice,
      positionSource: "computed",
      positionEffectiveDate: tx.date,
    };
  };

  const onSubmit = (data: CryptoTxFormValues) => {
    const coin = cryptoAssets.find((c) => c.id === data.cryptoId);
    if (!coin) return;

    const tx = buildTx(data);

    if (blocksCoinZeroQty({ reflected: data.reflected, type: data.type, quantity: data.quantity, holding: coin.quantity })) {
      track("transaction_save", { asset_type: "crypto", method: "manual", result: "blocked" });
      return; // 이유는 제출 버튼 위에 이미 표시 중
    }

    if (data.reflected) {
      const pos = getCryptoPosition(coin);
      const guard = validateReflection(tx, pos);
      if (guard.level === "restrict") {
        track("transaction_save", { asset_type: "crypto", method: "manual", result: "blocked" });
        if (guard.reason === "oversell") {
          form.setError("quantity", { message: `보유 수량(${pos.quantity.toLocaleString(undefined, { maximumFractionDigits: 10 })}개)을 초과합니다` });
        } else if (guard.reason === "already_reflected") {
          toast.error("이미 반영된 거래예요");
        }
        return;
      }
    }

    // 연결 계좌 오류(잔액 부족·초과 상환·대금 0 이하)는 거래 포함 전체 저장 차단 — 오류 문구는 화면에 이미 표시 중
    if (data.reflected && linkEval.state === "error") {
      track("transaction_save", { asset_type: "crypto", method: "manual", result: "blocked" });
      return;
    }

    const dup = findDuplicateTransaction(assetData.cryptoTransactions || [], "cryptoId", {
      assetId: tx.cryptoId, date: tx.date, quantity: tx.quantity, price: tx.price, type: tx.type,
    });
    if (dup) {
      setDupPending({ tx, coin });
      return;
    }
    commit(tx, coin);
  };

  const commit = (rawTx: CryptoTransaction, coin: Crypto) => {
    // 반영 식별자는 실제 반영 직전에 부여(#107 핫픽스: buildTx 시 부여하면 정합성 가드가 오진)
    const tx = rawTx.reflected ? { ...rawTx, reflectionId: `ref_${Date.now()}` } : rawTx;
    const link = tx.reflected && linkEval.state === "ok" ? linkEval.choice : undefined;
    const ok = tx.reflected
      ? addCryptoTransactionWithPosition(tx, coin.id, buildReflectionPatch(tx, coin), link, linkFlowOpts)
      : addCryptoTransaction(tx);
    if (ok) {
      track("transaction_save", { asset_type: "crypto", method: "manual", result: tx.reflected ? "reflected" : "unreflected" });
      trackLinkedTrade(link);
      markCategoryRefreshed("crypto", { notify: false });
      toast.success(link ? linkSavedToast(tx.type, link.kind, linkToastExtra) : tx.type === "buy" ? "매수 거래를 기록했어요" : "매도 거래를 기록했어요");
      resetAndClose();
    } else {
      // 저장 관문 거부 — 폼을 닫지 않고 알린다(무음 실패 0, #357)
      toast.error(TRADE_SAVE_FAIL_TOAST, { className: "break-keep text-balance" });
    }
  };

  return (
    <>
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) resetAndClose(); }}>
      <ModalShell title={mode === "select" ? "매수/매도 기록" : "매수/매도 직접 입력"} className="sm:max-w-md">

        {mode === "select" && (
          <div className="-mx-3 flex flex-col">
            <button
              type="button"
              className="relative flex min-h-16 w-full items-center gap-4 px-4 py-2 text-left hover:bg-accent dark:hover:bg-foreground/[0.07] tap-row"
              onClick={() => { setIsOpen(false); setScreenshotOpen(true); }}
            >
              <ImageUp className="size-6 shrink-0 text-foreground" aria-hidden="true" />
              <div className="flex-1">
                <p className="text-base font-semibold">스크린샷 가져오기</p>
                <p className="mt-0.5 text-xs text-muted-foreground">체결 내역 화면 자동 인식</p>
              </div>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </button>
            <button
              type="button"
              className="relative flex min-h-16 w-full items-center gap-4 px-4 py-2 text-left hover:bg-accent dark:hover:bg-foreground/[0.07] tap-row before:absolute before:top-0 before:right-4 before:left-[56px] before:h-px before:bg-border/40 dark:before:bg-white/7"
              data-testid="trade-select-manual"
              onClick={() => setMode("manual")}
            >
              <Plus className="size-6 shrink-0 text-foreground" aria-hidden="true" />
              <div className="flex-1">
                <p className="text-base font-semibold">직접 입력</p>
                <p className="mt-0.5 text-xs text-muted-foreground">매수/매도 거래 수동 입력</p>
              </div>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </button>
          </div>
        )}

        {mode === "manual" && !dupPending && noCoins && (
          <div className="space-y-4">
            <p data-testid="crypto-tx-new-coin-note" className="text-sm leading-relaxed text-muted-foreground text-pretty break-keep">
              {NEW_COIN_NOTE}
            </p>
            <ModalFooter>
              <Button type="button" variant="secondary" onClick={resetAndClose}>닫기</Button>
            </ModalFooter>
          </div>
        )}

        {mode === "manual" && !dupPending && !noCoins && (
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              {/* 코인 선택 (사전선택 진입 시 숨김) */}
              {!lockedCrypto && (
                <FormItem>
                  <FormLabel>코인</FormLabel>
                  <Select value={selectedCryptoId} onValueChange={(v) => form.setValue("cryptoId", v)}>
                    <SelectTrigger><SelectValue placeholder="코인 선택" /></SelectTrigger>
                    <SelectContent>
                      {cryptoAssets.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name} ({c.symbol}){c.exchange ? ` · ${c.exchange}` : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p data-testid="crypto-tx-new-coin-note" className="text-sm leading-relaxed text-muted-foreground text-pretty break-keep">
                    {NEW_COIN_NOTE}
                  </p>
                </FormItem>
              )}

              {selectedCrypto && (
                <div className={`flex items-center gap-2 py-2 text-sm`}>
                  <span className="font-medium truncate">{selectedCrypto.name} ({selectedCrypto.symbol})</span>
                  <span className="ml-auto text-muted-foreground shrink-0">보유 {selectedCrypto.quantity.toLocaleString(undefined, { maximumFractionDigits: 10 })}개</span>
                </div>
              )}

              {/* 매수/매도 토글 */}
              <FormField
                control={form.control}
                name="type"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>거래 유형</FormLabel>
                    <div className="flex gap-2">
                      <Button type="button" variant={field.value === "buy" ? "default" : "secondary"} className={field.value === "buy" ? "flex-1 bg-red-500 hover:bg-red-600 text-white" : "flex-1"} onClick={() => field.onChange("buy")}>매수</Button>
                      <Button type="button" variant={field.value === "sell" ? "default" : "secondary"} className={field.value === "sell" ? "flex-1 bg-blue-500 hover:bg-blue-600 text-white" : "flex-1"} onClick={() => field.onChange("sell")}>매도</Button>
                    </div>
                  </FormItem>
                )}
              />

              {/* 수량 */}
              <FormField
                control={form.control}
                name="quantity"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>수량</FormLabel>
                    <FormControl>
                      <NumberInput value={field.value} onChange={field.onChange} allowDecimals maxDecimals={10} max={QTY_MAX} unit="개" quickButtons={[]} />
                    </FormControl>
                    {txType === "sell" && selectedCrypto && (
                      <p className="text-sm text-muted-foreground">
                        보유: {selectedCrypto.quantity.toLocaleString(undefined, { maximumFractionDigits: 10 })}개
                        <button type="button" className="tap-row ml-2 text-primary underline" onClick={() => field.onChange(selectedCrypto.quantity)}>전량</button>
                      </p>
                    )}
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* 체결 단가 */}
              <FormField
                control={form.control}
                name="price"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>체결 단가 (원)</FormLabel>
                    <FormControl>
                      <NumberInput value={field.value} onChange={field.onChange} max={WON_MAX} unit="원" quickButtons={[]} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* 체결일 */}
              <FormField
                control={form.control}
                name="date"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>체결일</FormLabel>
                    <FormControl><Input type="date" min={minDate} max={todayStr} {...field} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* 메모 */}
              <FormField
                control={form.control}
                name="memo"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>메모 (선택)</FormLabel>
                    <FormControl><Textarea placeholder="거래 메모" className="resize-none" rows={2} {...field} /></FormControl>
                  </FormItem>
                )}
              />

              {/* 반영 체크박스 */}
              <FormField
                control={form.control}
                name="reflected"
                render={({ field }) => (
                  <FormItem className={`flex flex-row items-center gap-2 space-y-0 py-2`}>
                    <FormControl><Checkbox checked={field.value} onCheckedChange={field.onChange} /></FormControl>
                    <div className="leading-none">
                      <FormLabel className="text-sm font-medium cursor-pointer">보유 수량에 즉시 반영</FormLabel>
                      <p data-testid="record-only-help" className="text-sm text-muted-foreground mt-0.5 break-keep text-pretty">이미 수량에 든 거래면 해제하세요. 기록만 남아요</p>
                    </div>
                  </FormItem>
                )}
              />

              {/* 연결 계좌 — 즉시 반영 박스 바로 아래(#103) */}
              {linkTrade && (
                <LinkAccountRow data={assetData} trade={linkTrade} reflected={reflected} value={linkValue} onChange={setLinkValue} ev={linkEval} flow={linkFlow} />
              )}

              {/* 반영 후 예상 포지션 미리보기 */}
              {reflectionPreview && selectedCrypto && (
                reflectionPreview.oversell ? (
                  <div className="py-2 text-sm text-destructive font-medium">
                    보유 수량({selectedCrypto.quantity.toLocaleString(undefined, { maximumFractionDigits: 10 })}개)을 초과합니다
                  </div>
                ) : (
                  <div className={`py-2 space-y-2`}>
                    <p className="text-sm font-medium text-muted-foreground">반영 후 예상 포지션</p>
                    <div className="grid grid-cols-2 gap-3 text-sm">
                      <div>
                        <p className="text-sm text-muted-foreground">보유 수량</p>
                        <p className="tabular-nums">
                          <span className="text-muted-foreground">{reflectionPreview.before.quantity.toLocaleString(undefined, { maximumFractionDigits: 10 })}</span>
                          <span className="text-muted-foreground/60"> → </span>
                          <span className="font-semibold">{reflectionPreview.after.quantity.toLocaleString(undefined, { maximumFractionDigits: 10 })}개</span>
                        </p>
                      </div>
                      <div>
                        <p className="text-sm text-muted-foreground">평단가</p>
                        <p className="tabular-nums">
                          <span className="text-muted-foreground">{formatCurrency(reflectionPreview.before.avgPrice)}</span>
                          <span className="text-muted-foreground/60"> → </span>
                          <span className="font-semibold">{formatCurrency(reflectionPreview.after.avgPrice)}</span>
                        </p>
                      </div>
                    </div>
                  </div>
                )
              )}

              {zeroQtyBlocked && (
                <p id="crypto-zero-qty-note" data-testid="crypto-zero-qty-note" className="text-sm text-destructive break-keep text-pretty">
                  {COIN_ZERO_QTY_NOTE}
                </p>
              )}

              <ModalFooter>
                <Button type="submit" variant="brand" disabled={zeroQtyBlocked} aria-describedby={zeroQtyBlocked ? "crypto-zero-qty-note" : undefined}>{txType === "buy" ? "매수 기록" : "매도 기록"}</Button>
                <Button type="button" variant="secondary" onClick={resetAndClose}>취소</Button>
              </ModalFooter>
            </form>
          </Form>
        )}

        {/* 중복 확인 인라인 */}
        {dupPending && (
          <div className="space-y-4">
            <div className="py-2 space-y-1 text-sm">
              <p className={`font-medium ${ASSET_THEME.warningText}`}>이미 동일한 거래가 있습니다</p>
              <p className="text-muted-foreground">코인·날짜·수량·체결가·유형이 동일한 기록이 이미 있습니다.</p>
              <p className="tabular-nums">
                {dupPending.tx.type === "buy" ? "매수" : "매도"} · {dupPending.tx.date} · {dupPending.tx.quantity.toLocaleString(undefined, { maximumFractionDigits: 10 })}개 · {formatCurrency(dupPending.tx.price)}
              </p>
            </div>
            <ModalFooter>
              <Button type="button" variant="brand" onClick={() => { setDupPending(null); toast.success("기존 기록을 그대로 뒀어요"); resetAndClose(); }}>기존 유지</Button>
              <Button type="button" variant="secondary" onClick={() => { if (dupPending) commit(dupPending.tx, dupPending.coin); }}>새로 추가</Button>
              <Button type="button" variant="secondary" onClick={() => setDupPending(null)}>취소</Button>
            </ModalFooter>
          </div>
        )}
      </ModalShell>
    </Dialog>
    <CryptoTradeScreenshotImport
      open={screenshotOpen}
      onOpenChange={setScreenshotOpen}
    />
    </>
  );
}
