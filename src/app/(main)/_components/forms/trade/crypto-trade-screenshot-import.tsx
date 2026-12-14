"use client";

// 암호화폐 체결 내역 스크린샷 인식 — trade-screenshot-import.tsx(주식)와 대칭 구조.
// 코인은 국내/해외·증권사 분할 개념이 없어 증권사 select 대신 거래소(exchange) select만 두고,
// resolveMatch도 symbol 단일 매칭으로 단순화했다(S-4.30).

import { ASSET_THEME } from "@/config/theme";
import { useState, useRef, useMemo } from "react";
import { track, trackParse } from "@/lib/analytics/ga";
import { Loader2, CheckSquare, Square } from "lucide-react";
import { toast } from "sonner";

import { ScreenshotUploadRow } from "../common/screenshot-upload-row";
import { InlineSelector } from "../../layout/ui/inline-selector";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { ModalShell, ModalFooter } from "@/components/ui/modal-shell";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { useAssetData } from "@/contexts/asset-data-context";
import { useGeminiUsage } from "@/hooks/use-gemini-usage";
import { formatCurrency } from "@/lib/number-utils";
import { cryptoExchanges } from "@/config/asset-options";
import type { Crypto, AssetData } from "@/types/asset";
import type { CryptoTransaction } from "@/types/transaction";
import { computeNewPosition, findDuplicateTransaction, type PositionLike } from "@/lib/trade/trade-utils";
import { markCategoryRefreshed } from "@/lib/asset/asset-refresh-status";
import { TRADE_SAVE_FAIL_TOAST } from "@/lib/trade/trade-form";
import { batchLinkToast, evaluateLink, LINK_NONE, type LinkEval } from "@/lib/trade/link-text";
import { cryptoLinkTrade, isLinkDateAllowed, type LinkTrade } from "@/lib/trade/linked-record";
import { buildLinksBatch } from "@/lib/trade/flow-record";
import { trackLinkedTrade } from "@/lib/trade/link-track";
import { LinkAccountRow, useLinkFlowState } from "./link-account-row";

interface ImportCryptoTrade {
  id: string;
  name: string;
  symbol: string;
  type: "buy" | "sell";
  quantity: number;
  price: number;
  date: string;
  dateMissing?: boolean;
  exchangeHint?: string;
  selected: boolean;
}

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

interface CryptoTradeScreenshotImportProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 저장 성공 시 등록 건수와 함께 호출(FAB 다건 최신화 시퀀스가 완료 판단에 사용) */
  onSaved?: (count: number) => void;
}

export function CryptoTradeScreenshotImport({ open, onOpenChange, onSaved }: CryptoTradeScreenshotImportProps) {
  const { assetData, saveData } = useAssetData();
  const geminiUsage = useGeminiUsage();
  const [step, setStep] = useState<"upload" | "preview">("upload");
  const [isParsing, setIsParsing] = useState(false);
  const [trades, setTrades] = useState<ImportCryptoTrade[]>([]);
  const [selectedExchange, setSelectedExchange] = useState<string>("");
  const [reflectToHoldings, setReflectToHoldings] = useState(true);
  const [dupActions, setDupActions] = useState<Record<string, "overwrite" | "add">>({});
  const [isRegistering, setIsRegistering] = useState(false);
  const [linkValue, setLinkValue] = useState(LINK_NONE); // 연결 계좌 1회 선택(#577)
  const linkFlow = useLinkFlowState();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const reset = () => {
    setStep("upload");
    setTrades([]);
    setSelectedExchange("");
    setReflectToHoldings(true);
    setDupActions({});
    setIsParsing(false);
    setLinkValue(LINK_NONE);
    linkFlow.reset();
  };

  const handleClose = () => {
    onOpenChange(false);
    reset();
  };

  // symbol(대소문자 무관) 매칭 — 매칭 없으면 매수만 신규 등록 허용("new"), 매도는 계속 차단(null)
  type CryptoMatch = string | "new" | null;
  const matchMap = useMemo(() => {
    const m = new Map<string, CryptoMatch>(); // trade.id → cryptoId | "new" | null
    for (const t of trades) {
      const found = assetData.crypto.find((c) => c.symbol.toUpperCase() === t.symbol.toUpperCase());
      m.set(t.id, found?.id ?? (t.type === "buy" ? "new" : null));
    }
    return m;
  }, [trades, assetData.crypto]);

  const dupMap = useMemo(() => {
    const m = new Map<string, boolean>();
    const existing = assetData.cryptoTransactions || [];
    for (const t of trades) {
      const cryptoId = matchMap.get(t.id);
      m.set(t.id, cryptoId && cryptoId !== "new" ? !!findDuplicateTransaction(existing, "cryptoId", {
        assetId: cryptoId, date: t.date, quantity: t.quantity, price: t.price, type: t.type,
      }) : false);
    }
    return m;
  }, [trades, matchMap, assetData.cryptoTransactions]);

  const dupActionOf = (id: string): "overwrite" | "add" => dupActions[id] ?? "overwrite";

  const handleFileChange = async (file: File) => {
    if (!geminiUsage.canUse()) {
      trackParse("crypto-trade", "limit");
      toast.error(`오늘의 AI 인식 한도(${geminiUsage.limit}회)를 모두 사용했습니다.`);
      return;
    }
    setIsParsing(true);

    const formData = new FormData();
    formData.append("image", file);
    formData.append("assetType", "crypto-trade");

    try {
      const res = await fetch("/api/parse-screenshot", { method: "POST", body: formData });
      const data = await res.json();

      if (!res.ok) {
        trackParse("crypto-trade", "fail");
        toast.error(data.error || "파싱에 실패했습니다.");
        return;
      }
      if (!data.cryptoTrades || data.cryptoTrades.length === 0) {
        trackParse("crypto-trade", "empty");
        toast.error("인식된 거래가 없습니다. 다른 스크린샷을 시도해보세요.");
        return;
      }

      const imported: ImportCryptoTrade[] = data.cryptoTrades.map((t: Omit<ImportCryptoTrade, "selected">) => ({
        ...t,
        selected: true,
      }));

      setTrades(imported);
      if (imported[0]?.exchangeHint) setSelectedExchange(imported[0].exchangeHint);
      geminiUsage.increment("crypto-trade");
      trackParse("crypto-trade", "success");
      setStep("preview");
    } catch {
      trackParse("crypto-trade", "fail");
      toast.error("네트워크 오류가 발생했습니다.");
    } finally {
      setIsParsing(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file && file.type.startsWith("image/")) handleFileChange(file);
  };

  const toggleSelect = (id: string) => {
    if (matchMap.get(id) === null) return; // 미보유는 선택 불가
    setTrades((prev) => prev.map((t) => (t.id === id ? { ...t, selected: !t.selected } : t)));
  };

  const registerList = trades.filter((t) => t.selected && matchMap.get(t.id) !== null);
  const addList = registerList.filter((t) => !(dupMap.get(t.id) && dupActionOf(t.id) === "overwrite"));
  const overwriteSkipCount = registerList.length - addList.length;

  // 연결 대상 = 보유에 반영되는 이번 달 거래(신규 코인은 항상 반영). 거래마다 현금 짝 1개, 부족분은 순매수 합계 기준 합산 1건
  const linkBatch = useMemo<Omit<LinkTrade, "id">[]>(
    () => addList
      .filter((t) => (matchMap.get(t.id) === "new" || reflectToHoldings) && isLinkDateAllowed(t.date))
      .map((t) => ({ type: t.type, quantity: t.quantity, price: t.price, currency: "KRW" as const, date: t.date, name: t.name })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [addList.map((t) => t.id).join(","), matchMap, reflectToHoldings],
  );
  const linkRep: Omit<LinkTrade, "id"> | null = linkBatch.length
    ? { ...linkBatch[0], type: linkBatch.reduce((n, t) => n + (t.type === "buy" ? 1 : -1) * t.quantity * t.price, 0) >= 0 ? "buy" : "sell", date: linkBatch.map((t) => t.date).sort().pop()! }
    : null;
  const linkEval: LinkEval = linkRep
    ? evaluateLink(assetData, linkRep, linkValue, true, { supply: linkFlow.supply, batch: linkBatch })
    : { state: "none" };

  const handleRegister = () => {
    if (registerList.length === 0) {
      toast.error("등록할 거래를 선택해주세요.");
      return;
    }
    if (!selectedExchange && registerList.some((t) => matchMap.get(t.id) === "new")) {
      toast.error("신규 코인 등록에는 거래소 선택이 필요합니다.");
      return;
    }
    if (linkEval.state === "error") return; // 오류 문구는 연결 계좌 행에 이미 보인다
    if (addList.length === 0) {
      toast.success(`기존 거래 ${overwriteSkipCount}건을 유지했습니다.`);
      markCategoryRefreshed("crypto", { notify: false });
      onSaved?.(0);
      handleClose();
      return;
    }
    setIsRegistering(true);

    // 동일 코인 다건은 체결일 오름차순으로 순차 재계산해야 누적 평단이 정확
    const ordered = [...addList].sort((a, b) => a.date.localeCompare(b.date));
    const txs: CryptoTransaction[] = [];
    const posState = new Map<string, CryptoPosition>();
    // 완전 신규(미보유) 코인: 매수 스크린샷만으로 새 Crypto 생성 — 반영 여부와 무관하게 항상 생성
    const newlyCreated = new Map<string, Crypto>();
    const now = new Date().toISOString();

    ordered.forEach((t, i) => {
      const match = matchMap.get(t.id)!;
      const isNew = match === "new";
      const cryptoId = isNew ? `crypto_${Date.now()}_${i}` : match;
      let coin: Crypto;
      if (isNew) {
        coin = {
          id: cryptoId,
          name: t.name,
          symbol: t.symbol,
          exchange: selectedExchange,
          quantity: 0,
          averagePrice: 0,
          // 라이브 시세가 아직 없어 체결가로 임시 채움 — 다음 업비트 시세 갱신에서 자동 교정됨
          currentPrice: t.price,
          purchaseDate: t.date,
        } as Crypto;
        newlyCreated.set(cryptoId, coin);
      } else {
        coin = assetData.crypto.find((c) => c.id === cryptoId)!;
      }
      // 신규 코인은 참조할 기존 보유가 없어 항상 포지션을 만들어야 한다(반영 OFF와 양립 불가)
      const forceReflect = isNew || reflectToHoldings;
      const tx: CryptoTransaction = {
        id: `crtx_import_${Date.now()}_${i}`,
        cryptoId,
        symbol: t.symbol,
        name: t.name,
        type: t.type,
        quantity: t.quantity,
        price: t.price,
        date: t.date,
        reflected: forceReflect,
        reflectedAt: forceReflect ? now : undefined,
        reflectionId: forceReflect ? `ref_${Date.now()}_${i}` : undefined,
        createdAt: now,
      };
      txs.push(tx);

      if (!forceReflect) return;

      const cur = posState.get(cryptoId) ?? getCryptoPosition(coin);
      const preview = computeNewPosition(cur, tx);
      posState.set(cryptoId, { ...cur, quantity: preview.quantity, avgPrice: preview.avgPrice, source: "computed", effectiveDate: tx.date });
    });

    const newData: AssetData = {
      ...assetData,
      cryptoTransactions: [...(assetData.cryptoTransactions || []), ...txs],
      crypto: [
        ...assetData.crypto.map((c) => {
          const p = posState.get(c.id);
          if (!p) return c;
          return { ...c, quantity: p.quantity, averagePrice: p.avgPrice, positionSource: "computed" as const, positionEffectiveDate: p.effectiveDate };
        }),
        ...Array.from(newlyCreated.entries()).map(([id, base]) => {
          const p = posState.get(id)!;
          return { ...base, quantity: p.quantity, averagePrice: p.avgPrice, positionSource: "computed" as const, positionEffectiveDate: p.effectiveDate };
        }),
      ],
    };

    // 연결 계좌: 거래마다 현금 짝 1개 + 부족분 합산 1건을 같은 저장에 담는다(#577). 가드 실패면 전부 미저장
    const link = linkEval.state === "ok" ? linkEval.choice : undefined;
    let finalData = newData;
    if (link) {
      const lts = txs.filter((tx) => tx.reflected && isLinkDateAllowed(tx.date)).map(cryptoLinkTrade);
      if (lts.length > 0) {
        const supply = linkEval.state === "ok" && linkEval.result.shortfallLoan ? { mode: "loan" as const, loanId: linkEval.result.shortfallLoan.loanId } : linkEval.state === "ok" && linkEval.result.shortfall > 0 ? { mode: "deposit" as const } : undefined;
        const b = buildLinksBatch(newData, lts, link, { supply });
        if (!b.ok) {
          setIsRegistering(false);
          toast.error("저장하지 못했어요. 연결 안 함을 골라 다시 시도해 주세요");
          return;
        }
        finalData = b.data;
      }
    }
    const success = saveData(finalData);
    setIsRegistering(false);

    if (success) {
      trackLinkedTrade(link);
      toast.success(
        (link ? batchLinkToast(ordered.length) : `${ordered.length}건의 거래가 등록되었습니다.`) +
        (overwriteSkipCount > 0 ? ` (중복 ${overwriteSkipCount}건은 기존 유지)` : "")
      );
      markCategoryRefreshed("crypto", { notify: false });
      track("transaction_save", { asset_type: "crypto", method: "screenshot" });
      onSaved?.(ordered.length);
      handleClose();
    } else {
      // 저장 관문 거부(예: 반영 전량 매도로 0개 코인) — 창을 닫지 않고 거래 기록과 같은 문구로 알린다(#357)
      toast.error(TRADE_SAVE_FAIL_TOAST, { className: "break-keep text-balance" });
    }
  };

  const formatPrice = (value: number) => formatCurrency(value);

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) handleClose(); }}>
      <ModalShell title={<>코인 거래 스크린샷 가져오기</>} titleClassName="flex items-center gap-2" className="sm:max-w-lg">

        {step === "upload" && (
          <>
            <ScreenshotUploadRow
              title={<>거래소 앱의 체결 내역 화면을<br />스크린샷으로 찍어 업로드하세요</>}
              hint="클릭 또는 드래그&드롭"
              parsingText="체결 내역 분석 중..."
              isParsing={isParsing}
              onPick={() => fileInputRef.current?.click()}
              onDrop={handleDrop}
            />
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleFileChange(file);
              e.target.value = "";
            }}
          />
          </>
        )}

        {step === "preview" && (
          <div className="space-y-3">
            <div className="space-y-1">
              <label className="text-sm font-medium text-muted-foreground">거래소</label>
              <Select value={selectedExchange || "기타"} onValueChange={setSelectedExchange}>
                <SelectTrigger className="h-9 text-sm w-full"><SelectValue placeholder="거래소 선택" /></SelectTrigger>
                <SelectContent>
                  {cryptoExchanges.map((ex) => (
                    <SelectItem key={ex.value} value={ex.label} className="text-sm">{ex.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <label className="flex flex-row items-start gap-2 border-t border-border/40 py-3 cursor-pointer">
              <Checkbox className="mt-0.5" checked={reflectToHoldings} onCheckedChange={(v) => setReflectToHoldings(!!v)} />
              <div className="leading-none">
                <span className="text-sm font-medium">보유 수량·평단에 반영</span>
                <p data-testid="record-only-help" className="text-sm text-muted-foreground mt-0.5 break-keep text-pretty">
                  이미 수량에 든 거래면 해제하세요. 기록만 남아요
                </p>
              </div>
            </label>

            {trades.some((t) => t.selected && matchMap.get(t.id) === "new") && (
              <p className="text-xs text-muted-foreground">
                신규 코인 거래는 보유 반영 설정과 무관하게 항상 등록됩니다.
              </p>
            )}

            <p className="text-sm text-muted-foreground">
              인식된 거래 {trades.length}건 — 등록할 항목을 선택하세요
            </p>

            {linkRep && (
              <div data-testid="trade-shot-link-row" data-screenshot-hide>
                <LinkAccountRow data={assetData} trade={linkRep} reflected value={linkValue} onChange={setLinkValue} ev={linkEval} flow={linkFlow} batchCount={linkBatch.length} />
              </div>
            )}

            <div className="space-y-2 max-h-[50vh] overflow-y-auto max-sm:max-h-none max-sm:overflow-visible">
              {trades.map((t) => {
                const cryptoId = matchMap.get(t.id);
                const matched = cryptoId !== null;
                const isNew = cryptoId === "new";
                const active = matched && t.selected;
                const matchedCoin = matched && !isNew ? assetData.crypto.find((c) => c.id === cryptoId) : undefined;
                return (
                  <div
                    key={t.id}
                    className={`flex items-start gap-2 border-b border-border/40 py-3 transition-opacity ${!matched ? "opacity-50 cursor-not-allowed" : active ? "cursor-pointer" : "opacity-60 cursor-pointer"}`}
                    onClick={() => toggleSelect(t.id)}
                  >
                    <button type="button" className="tap tap-box mt-0.5 shrink-0" disabled={!matched}>
                      {active
                        ? <CheckSquare className="size-4 text-primary" />
                        : <Square className="size-4 text-muted-foreground" />}
                    </button>
                    <div className="flex-1 min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className={`text-xs font-bold ${t.type === "buy" ? ASSET_THEME.profit : ASSET_THEME.loss}`}>
                          {t.type === "buy" ? "매수" : "매도"}
                        </span>
                        <span className="text-sm font-medium truncate">{t.name}</span>
                        <span className="text-2xs text-muted-foreground">({t.symbol})</span>
                      </div>
                      <div className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                        <span>{t.quantity.toLocaleString(undefined, { maximumFractionDigits: 10 })}개</span>
                        <span>{formatPrice(t.price)}</span>
                        <span>{t.date}</span>
                      </div>
                      {matched ? (
                        dupMap.get(t.id) ? (
                          <div className="space-y-1" onClick={(e) => e.stopPropagation()}>
                            <p className={`text-2xs ${ASSET_THEME.warningText}`}>⚠ 이미 동일 거래가 있습니다</p>
                            <InlineSelector
                              size="sm"
                              ariaLabel="중복 거래 처리"
                              value={dupActionOf(t.id)}
                              onChange={(act) => setDupActions((prev) => ({ ...prev, [t.id]: act }))}
                              options={[{ value: "overwrite", label: "덮어쓰기(기존 유지)" }, { value: "add", label: "새로 추가" }]}
                            />
                          </div>
                        ) : isNew ? (
                          <p className="text-2xs text-emerald-600 dark:text-emerald-400">
                            ✓ 신규 코인으로 추가됩니다{selectedExchange ? ` (${selectedExchange})` : ""}
                          </p>
                        ) : (
                          <p className="text-2xs text-emerald-600 dark:text-emerald-400">
                            ✓ {matchedCoin?.name} 보유{reflectToHoldings ? "에 반영" : " 거래내역에 기록"}
                          </p>
                        )
                      ) : (
                        <p className="text-2xs text-muted-foreground">
                          보유 코인 없음 — 가져오기 제외
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <ModalFooter>
              <Button
                onClick={handleRegister}
                variant="brand"
                disabled={isRegistering || registerList.length === 0}
               
              >
                {isRegistering ? <Loader2 className="size-4 animate-spin mr-2" /> : null}
                {addList.length}건 등록{overwriteSkipCount > 0 ? ` (유지 ${overwriteSkipCount})` : ""}
              </Button>
              <Button variant="secondary" onClick={() => reset()}>
                다시 촬영
              </Button>
            </ModalFooter>
          </div>
        )}
      </ModalShell>
    </Dialog>
  );
}
