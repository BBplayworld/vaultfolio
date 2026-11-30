"use client";

import { useState, useRef, useEffect } from "react";
import { countAssets, trackAssetSave, trackParse } from "@/lib/analytics/ga";
import { ImageUp, Loader2, AlertTriangle, CheckSquare, Square, X } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Crypto, AssetData } from "@/types/asset";
import { useAssetData } from "@/contexts/asset-data-context";
import { cryptoExchanges } from "@/config/asset-options";
import { formatCurrency } from "@/lib/number-utils";
import { useGeminiUsage } from "@/hooks/use-gemini-usage";
import { keyOfCrypto, countConflicts, type ConflictMode } from "@/lib/asset/holdings-conflict";
import { defaultNewPurchaseDate, freshImportCount, isValidNewPurchaseDate, kstTodayString, pairCryptoImport, planCryptoImport } from "@/lib/asset/import-inherit";
import { NewDateRow } from "./new-date-row";
import { markCategoryRefreshed } from "@/lib/asset/asset-refresh-status";
import { ScreenshotFailNotice } from "./screenshot-fail-notice";
import { emptyFailTitle, mapParseErrorTitle, makeScreenshotFail, SCREENSHOT_FAIL_NETWORK, type ScreenshotFail } from "@/lib/asset/screenshot-fail";
import { SCREENSHOT_UPLOAD_NOTICE } from "@/config/security-copy";

type ImportCrypto = {
  id: string;
  name: string;
  symbol: string;
  quantity: number;
  averagePrice: number;
  averagePriceMissing: boolean;
  currentPrice: number;
  exchange: string;
  currency: "KRW" | "USD";
  purchaseDate: string;
  description: string;
  selected: boolean;
};

interface CryptoScreenshotImportProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** 저장 성공 시 등록 건수와 함께 호출(S-4.29 온보딩 마법사가 단계 완료 판단에 사용) — 옵셔널, 기존 호출부는 영향 없음 */
  onSaved?: (count: number) => void;
  /** "add" = 온보딩 마법사: 실패 박스 [직접 입력]이 항상 추가 폼으로 간다(#99) */
  directInput?: "add";
}

export function CryptoScreenshotImport({ open: externalOpen, onOpenChange, onSaved, directInput }: CryptoScreenshotImportProps = {}) {
  const { saveData, assetData, exchangeRates, syncTodayExchangeRate } = useAssetData();
  const geminiUsage = useGeminiUsage();

  const [internalOpen, setInternalOpen] = useState(false);
  const isControlled = externalOpen !== undefined;
  const isOpen = isControlled ? externalOpen : internalOpen;
  const setIsOpen = (v: boolean) => {
    if (isControlled) onOpenChange?.(v);
    else setInternalOpen(v);
  };

  const [step, setStep] = useState<"upload" | "conflict" | "preview">("upload");
  const [isParsing, setIsParsing] = useState(false);
  const [cryptos, setCryptos] = useState<ImportCrypto[]>([]);
  const [isRegistering, setIsRegistering] = useState(false);
  const [conflictMode, setConflictMode] = useState<ConflictMode>("merge");
  const [conflictCount, setConflictCount] = useState(0);
  // 새 코인 매수일 일괄 입력(#146) — 기본 올해 1월 1일
  const [newDate, setNewDate] = useState(() => defaultNewPurchaseDate());
  const [applyMode, setApplyMode] = useState<"common" | "individual">("common");
  const [commonExchange, setCommonExchange] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [fail, setFail] = useState<ScreenshotFail | null>(null);

  const reset = () => {
    setFail(null);
    setStep("upload");
    setCryptos([]);
    setIsParsing(false);
    setConflictMode("merge");
    setConflictCount(0);
    setNewDate(defaultNewPurchaseDate());
    setApplyMode("common");
    setCommonExchange("");
  };

  const handleClose = () => {
    setIsOpen(false);
    reset();
  };

  useEffect(() => {
    if (isOpen) void syncTodayExchangeRate();
  }, [isOpen, syncTodayExchangeRate]);

  const handleFileChange = async (file: File) => {
    if (!geminiUsage.canUse()) {
      trackParse("crypto", "limit");
      toast.error(`오늘의 AI 인식 한도(${geminiUsage.limit}회)를 모두 사용했습니다. 내일 다시 시도해주세요.`);
      return;
    }

    setFail(null);
    setIsParsing(true);
    setStep("upload");

    const formData = new FormData();
    formData.append("image", file);
    formData.append("assetType", "crypto");

    try {
      const res = await fetch("/api/parse-screenshot", { method: "POST", body: formData });
      const data = await res.json().catch(() => (res.ok ? null : {}));

      if (!res.ok) {
        trackParse("crypto", "fail");
        setFail(makeScreenshotFail("error", mapParseErrorTitle(res.status, data?.error)));
        return;
      }

      if (!data.cryptos || data.cryptos.length === 0) {
        trackParse("crypto", "empty");
        setFail(makeScreenshotFail("empty", emptyFailTitle("crypto")));
        return;
      }

      geminiUsage.increment("crypto");
      trackParse("crypto", "success");

      const usdRate = exchangeRates.USD || 1380;
      const importCryptos: ImportCrypto[] = data.cryptos.map(
        (s: Omit<ImportCrypto, "selected">) =>
          s.currency === "USD"
            ? {
                ...s,
                averagePrice: Math.round(s.averagePrice * usdRate * 100) / 100,
                currentPrice: Math.round(s.currentPrice * usdRate * 100) / 100,
                currency: "KRW" as const,
                selected: true,
              }
            : { ...s, selected: true }
      );

      // 기본 공통 모드: 첫 코인의 AI 추출 거래소를 전체에 일괄 적용 (스크린샷 하나 = 거래소 하나 전제)
      const defaultExchange = importCryptos[0]?.exchange || "";
      setCommonExchange(defaultExchange);
      const finalCryptos = importCryptos.map((c) => ({ ...c, exchange: defaultExchange }));

      const conflictCount = countConflicts(assetData.crypto, finalCryptos, keyOfCrypto);

      setCryptos(finalCryptos);

      if (conflictCount > 0) {
        setConflictCount(conflictCount);
        setStep("conflict");
      } else {
        setStep("preview");
      }
    } catch {
      trackParse("crypto", "fail");
      setFail(makeScreenshotFail("network", SCREENSHOT_FAIL_NETWORK));
    } finally {
      setIsParsing(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file && file.type.startsWith("image/")) handleFileChange(file);
  };

  const toggleSelect = (id: string) =>
    setCryptos((prev) => prev.map((c) => (c.id === id ? { ...c, selected: !c.selected } : c)));

  const toggleAll = () => {
    const allSelected = cryptos.every((c) => c.selected);
    setCryptos((prev) => prev.map((c) => ({ ...c, selected: !allSelected })));
  };

  const updateExchange = (id: string, exchange: string) =>
    setCryptos((prev) => prev.map((c) => (c.id === id ? { ...c, exchange } : c)));

  const applyCommonExchange = (exchange: string) => {
    setCommonExchange(exchange);
    setCryptos((prev) => prev.map((c) => ({ ...c, exchange })));
  };

  const handleRegister = () => {
    const selected = cryptos.filter((c) => c.selected);
    if (selected.length === 0) {
      toast.error("등록할 코인을 선택해주세요.");
      return;
    }

    const today = kstTodayString();
    if (freshCount > 0 && !isValidNewPurchaseDate(newDate, today)) return;

    setIsRegistering(true);

    const now = Date.now();
    const incoming: Crypto[] = selected.map(({ selected: _, averagePriceMissing: __, currency: ___, ...c }, idx) => ({
      ...c,
      id: `crypto_import_${now}_${idx}`,
    }));
    // 짝지어진 기존 코인은 id·매수일·메모를 이어받고(거래 연결 유지), 정말 새 코인만 입력한 매수일(#146)
    const newCryptos = planCryptoImport(assetData.crypto, incoming, conflictMode, newDate, today).items;

    const newData: AssetData = { ...assetData, crypto: newCryptos };
    const success = saveData(newData);

    setIsRegistering(false);

    if (success) {
      toast.success(`${selected.length}개 코인이 ${conflictMode === "reset" ? "등록" : "반영"}되었습니다.`);
      markCategoryRefreshed("crypto");
      trackAssetSave({ asset_type: "crypto", method: "screenshot", result: "create" }, countAssets(assetData));
      onSaved?.(selected.length);
      handleClose();
    } else {
      toast.error("등록에 실패했습니다.");
    }
  };

  const selectedCount = cryptos.filter((c) => c.selected).length;
  // 실제 신규 건수 = 선택 행 − 기존 코인을 이어받는 행(충돌 단계 `교체`·저장과 같은 짝짓기)
  const selectedRows = cryptos.filter((c) => c.selected) as unknown as Crypto[];
  const freshCount = freshImportCount(selectedRows, pairCryptoImport(assetData.crypto, selectedRows));
  const newDateToday = kstTodayString();
  const newDateInvalid = freshCount > 0 && !isValidNewPurchaseDate(newDate, newDateToday);
  const allSelected = cryptos.length > 0 && cryptos.every((c) => c.selected);
  const remaining = geminiUsage.remaining();

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (isParsing) return;
        if (!open) handleClose(); else setIsOpen(true);
      }}
    >
      <DialogContent
        className="max-w-2xl max-h-[90vh] overflow-y-auto overflow-x-hidden border-primary/40 outline-none focus:outline-none focus-visible:outline-none ring-0 focus:ring-0 focus-visible:ring-0"
        onPointerDownOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => e.preventDefault()}
      >
        {isParsing && <div className="absolute inset-0 z-10 rounded-lg cursor-wait" />}

        <DialogHeader>
          <DialogTitle>스크린샷으로 가져오기 — 암호화폐</DialogTitle>
          <DialogDescription>
            <span className="text-foreground">업비트, 빗썸, 바이낸스 등 보유 코인 화면을 선택하세요.</span>
          </DialogDescription>
        </DialogHeader>

        {/* Step 1: 업로드 */}
        {step === "upload" && (
          <div className="space-y-4">
            <div className="rounded-md bg-muted/50 px-3 py-2 text-sm leading-relaxed text-muted-foreground text-pretty break-keep">
              {SCREENSHOT_UPLOAD_NOTICE}
            </div>

            {fail && !isParsing ? (
              <ScreenshotFailNotice
                key={fail.seq}
                fail={fail}
                assetType="crypto"
                canRetry={geminiUsage.canUse()}
                onRetry={() => fileInputRef.current?.click()}
                onClose={handleClose}
                directInput={directInput}
              />
            ) : (
              <div
                className={`flex flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed border-primary/30 bg-primary/5 p-10 transition-colors ${geminiUsage.canUse() ? "hover:border-primary/60 hover:bg-primary/10 cursor-pointer" : "opacity-50 cursor-not-allowed"}`}
                onClick={() => geminiUsage.canUse() && fileInputRef.current?.click()}
                onDrop={handleDrop}
                onDragOver={(e) => e.preventDefault()}
              >
                {isParsing ? (
                  <>
                    <Loader2 className="size-10 text-muted-foreground animate-spin" />
                    <p className="text-sm text-muted-foreground">AI가 코인을 인식하는 중...</p>
                  </>
                ) : (
                  <>
                    <ImageUp className="size-10 text-muted-foreground/50" />
                    <div className="text-center">
                      <p className="text-sm font-medium">눌러서 사진 고르기</p>
                      <p className="text-sm text-muted-foreground mt-1">JPG, PNG, WEBP, HEIC · 최대 10MB</p>
                    </div>
                  </>
                )}
              </div>
            )}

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

            <div className="flex justify-end">
              <Badge variant={remaining <= 2 ? "destructive" : "secondary"} className="text-xs">
                AI 인식 오늘 {remaining}회 남음
              </Badge>
            </div>

            {!geminiUsage.canUse() && !(fail && !isParsing) && (
              <div className="rounded-md bg-destructive/10 border border-destructive/20 px-3 py-2 text-sm text-destructive">
                오늘의 AI 인식 한도({geminiUsage.limit}회)를 모두 사용했습니다. 내일 다시 시도해주세요.
              </div>
            )}

            <div className="rounded-md bg-amber-500/10 px-3 py-2 space-y-1">
              <p className="text-sm font-semibold text-amber-600 dark:text-amber-400 flex items-center gap-1">
                <AlertTriangle className="size-3" /> 등록 후 확인이 필요한 항목
              </p>
              <ul className="text-sm text-muted-foreground space-y-0.5 list-disc list-inside">
                <li><span className="text-foreground">평균단가</span>가 화면에 없으면 현재가로 대체됩니다. 등록 후 수정해주세요.</li>
                <li>바이낸스 등 <span className="text-foreground">달러(USD) 표시</span> 화면은 오늘 환율로 자동 원화 환산됩니다.</li>
                <li><span className="text-foreground">거래소</span>는 미리보기에서 변경할 수 있습니다.</li>
                <li>매수일은 오늘 날짜로 설정됩니다. 등록 후 수정 가능합니다.</li>
              </ul>
            </div>
          </div>
        )}

        {/* Step 2: 중복 처리 */}
        {step === "conflict" && (
          <div className="space-y-4">
            <div className="rounded-md bg-amber-500/10px-4 py-3 flex items-start gap-2">
              <AlertTriangle className="size-4 text-amber-500 shrink-0 mt-0.5" />
              <p className="text-sm text-amber-700 dark:text-amber-400">
                기존 보유 코인과 <span className="font-semibold">{conflictCount}개</span> 중복됩니다.
                처리 방식을 선택해주세요.
              </p>
            </div>

            <div className="space-y-2">
              {(["merge", "reset"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  className={`w-full rounded-lg border p-4 text-left transition-colors ${conflictMode === mode ? "border-primary bg-primary/5" : "border-border hover:bg-muted/40"}`}
                  onClick={() => setConflictMode(mode)}
                >
                  <div className="flex items-center gap-3">
                    <div className={`size-4 rounded-full border-2 flex items-center justify-center shrink-0 ${conflictMode === mode ? "border-primary" : "border-muted-foreground"}`}>
                      {conflictMode === mode && <div className="size-2 rounded-full bg-primary" />}
                    </div>
                    <div>
                      <p className="text-sm font-semibold">{mode === "merge" ? "덮어쓰기" : "초기화 후 등록"}</p>
                      <p className="text-sm text-muted-foreground mt-0.5">
                        {mode === "merge"
                          ? "중복 코인을 스크린샷 기준으로 교체하고, 나머지 기존 코인은 유지합니다."
                          : "기존 코인을 모두 삭제하고 스크린샷 코인으로 대체합니다."}
                      </p>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Step 3: 미리보기 */}
        {step === "preview" && cryptos.length > 0 && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <button
                type="button"
                className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
                onClick={toggleAll}
              >
                {allSelected ? <CheckSquare className="size-4 text-primary" /> : <Square className="size-4" />}
                전체 선택 ({selectedCount}/{cryptos.length})
              </button>
              <Button variant="ghost" size="sm" className="h-7 text-sm" onClick={reset}>
                <X className="size-3 mr-1" /> 다시 업로드
              </Button>
            </div>

            {/* 적용 방식 토글: 공통(한 번에) vs 개별 */}
            <div className="space-y-2.5">
              <div className="inline-flex rounded-md border overflow-hidden text-sm w-full">
                {([
                  { v: "common", label: "공통 적용" },
                  { v: "individual", label: "개별 선택" },
                ] as const).map((m) => (
                  <button
                    key={m.v}
                    type="button"
                    className={`flex-1 px-3 py-2 transition-colors ${
                      applyMode === m.v
                        ? "bg-brand text-primary-foreground font-semibold"
                        : "text-muted-foreground hover:bg-muted/50"
                    }`}
                    onClick={() => {
                      if (m.v === "common") applyCommonExchange(commonExchange);
                      setApplyMode(m.v);
                    }}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              {applyMode === "common" ? (
                <Select value={commonExchange || "기타"} onValueChange={applyCommonExchange}>
                  <SelectTrigger className="h-9 text-sm w-full">
                    <SelectValue placeholder="거래소 선택" />
                  </SelectTrigger>
                  <SelectContent>
                    {cryptoExchanges.map((ex) => (
                      <SelectItem key={ex.value} value={ex.label} className="text-sm">{ex.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <p className="text-sm text-muted-foreground px-0.5">
                  코인마다 아래 카드에서 거래소를 직접 선택하세요.
                </p>
              )}
            </div>

            {freshCount > 0 && <NewDateRow prefix="import" kind="crypto" count={freshCount} value={newDate} onChange={setNewDate} today={newDateToday} />}

            <div className="space-y-2 max-h-[45vh] overflow-y-auto pr-1">
              {cryptos.map((item) => (
                <div
                  key={item.id}
                  className={`rounded-lg border p-3 transition-colors ${item.selected ? "bg-card dark:bg-muted border-border" : "bg-muted/30 border-muted opacity-60"}`}
                >
                  <div className="flex items-start gap-3">
                    <button type="button" className="mt-0.5 flex-shrink-0" onClick={() => toggleSelect(item.id)}>
                      {item.selected ? <CheckSquare className="size-4 text-primary" /> : <Square className="size-4 text-muted-foreground" />}
                    </button>

                    <div className="flex-1 min-w-0 space-y-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-sm">{item.name}</span>
                        <Badge variant="outline" className="text-2xs font-mono">{item.symbol}</Badge>
                        {item.averagePriceMissing && (
                          <Badge variant="outline" className="text-2xs text-amber-500 border-amber-500/30">
                            평균단가 미확인
                          </Badge>
                        )}
                        {conflictMode === "merge" && assetData.crypto.some((c) => keyOfCrypto(c) === keyOfCrypto(item)) && (
                          <Badge variant="outline" className="text-2xs text-primary border-primary/30">교체</Badge>
                        )}
                      </div>

                      <div className="flex items-center gap-4 text-sm text-muted-foreground flex-wrap">
                        <span>수량 <span className="font-semibold text-foreground">
                          {item.quantity.toLocaleString(undefined, { maximumFractionDigits: 10 })}
                        </span></span>
                        <span>평균단가 <span className="font-semibold text-foreground">{formatCurrency(item.averagePrice)}</span></span>
                        <span>현재가 <span className="font-semibold text-foreground">{formatCurrency(item.currentPrice)}</span></span>
                        <span>평가금액 <span className="font-semibold text-foreground">{formatCurrency(item.quantity * item.currentPrice)}</span></span>
                      </div>

                      {applyMode === "individual" && (
                        <Select
                          value={item.exchange || "기타"}
                          onValueChange={(v) => updateExchange(item.id, v)}
                        >
                          <SelectTrigger className="h-7 w-36 text-sm">
                            <SelectValue placeholder="거래소 선택" />
                          </SelectTrigger>
                          <SelectContent>
                            {cryptoExchanges.map((ex) => (
                              <SelectItem key={ex.value} value={ex.label} className="text-sm">{ex.label}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <DialogFooter className="flex flex-col gap-2 sm:flex-row sm:justify-end">
          {step === "conflict" && <Button variant="brand" onClick={() => setStep("preview")}>다음</Button>}
          {step === "preview" && (
            <Button variant="brand" onClick={handleRegister} disabled={isRegistering || selectedCount === 0 || newDateInvalid}>
              {isRegistering ? <><Loader2 className="size-4 animate-spin mr-2" />등록 중...</> : `${selectedCount}개 코인 등록`}
            </Button>
          )}
          <Button variant="secondary" onClick={handleClose}>취소</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
