"use client";

import { useState, useRef, useEffect, useLayoutEffect } from "react";
import { countAssets, trackAssetSave, trackParse } from "@/lib/analytics/ga";
import { Loader2, AlertTriangle, CheckSquare, Square, X } from "lucide-react";
import { toast } from "sonner";

import { InlineSelector } from "../../../layout/ui/inline-selector";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog } from "@/components/ui/dialog";
import { ModalShell, ModalFooter } from "@/components/ui/modal-shell";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { ScreenshotUploadRow } from "../../common/screenshot-upload-row";
import { Stock, AssetData } from "@/types/asset";
import { saveAssetDataRaw } from "@/lib/asset/asset-storage";
import { useAssetData, notifyAssetUserEdit } from "@/contexts/asset-data-context";
import { stockCategories, securitiesFirms, matchBrokerHint } from "@/config/asset-options";
import { formatCurrency } from "@/lib/number-utils";
import { ASSET_THEME } from "@/config/theme";
import { useGeminiUsage } from "@/hooks/use-gemini-usage";
import { keyOfStock, countConflicts, type ConflictMode } from "@/lib/asset/holdings-conflict";
import { defaultNewPurchaseDate, freshImportCount, importReadOf, isValidNewPurchaseDate, kstTodayString, pairStockImport, planStockImport, suspectImportRows, unreadQtyNewRows } from "@/lib/asset/import-inherit";
import { NewDateRow } from "./new-date-row";
import { consumeSheetResumed, markCategoryRefreshed } from "@/lib/asset/asset-refresh-status";
import { ScreenshotFailNotice } from "./screenshot-fail-notice";
import { emptyFailTitle, mapParseErrorTitle, makeScreenshotFail, SCREENSHOT_FAIL_NETWORK, type ScreenshotFail } from "@/lib/asset/screenshot-fail";
import { SCREENSHOT_UPLOAD_NOTICE } from "@/config/security-copy";
import {
  type ImportStock,
  type ParsedStock,
  BROKER_NONE,
  DOMESTIC_CATEGORIES,
  applyCommonDefaults,
  convertStockCategory,
  mapParsedStocks,
} from "@/lib/asset/screenshot-stock-map";

const CATEGORY_OPTIONS = stockCategories.map((c) => ({ value: c.value, label: c.label }));

interface StockScreenshotImportProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  activeTab?: string;
  /** 저장 성공 시 등록 건수와 함께 호출(S-4.29 온보딩 마법사가 단계 완료 판단에 사용) — 옵셔널, 기존 호출부는 영향 없음 */
  onSaved?: (count: number) => void;
  /** "add" = 온보딩 마법사: 실패 박스 [직접 입력]이 항상 추가 폼으로 간다(#99) */
  directInput?: "add";
  /** 비중 미리보기(/ratio) 인계(#63): 이미 파싱된 응답 배열. 업로드 단계를 건너뛰고 충돌/미리보기로 열린다(AI 호출·사용량 증가 없음) */
  initialParsed?: ParsedStock[];
}

export function StockScreenshotImport({ open: externalOpen, onOpenChange, activeTab, onSaved, directInput, initialParsed }: StockScreenshotImportProps = {}) {
  const { saveData, refreshData, assetData, exchangeRates, syncTodayExchangeRate } = useAssetData();
  const geminiUsage = useGeminiUsage();
  const [internalOpen, setInternalOpen] = useState(false);
  const isControlled = externalOpen !== undefined;
  const isOpen = isControlled ? externalOpen : internalOpen;

  const setIsOpen = (v: boolean) => {
    if (isControlled) onOpenChange?.(v);
    else setInternalOpen(v);
  };

  useEffect(() => {
    if (!isOpen) return;
    void syncTodayExchangeRate();
  }, [isOpen, syncTodayExchangeRate]);

  const [step, setStep] = useState<"upload" | "conflict" | "preview">("upload");
  const [isParsing, setIsParsing] = useState(false);
  const [stocks, setStocks] = useState<ImportStock[]>([]);
  const [isRegistering, setIsRegistering] = useState(false);
  const [applyMode, setApplyMode] = useState<"common" | "individual">("common");
  const [commonCategory, setCommonCategory] = useState<Stock["category"]>("domestic");
  const [commonBroker, setCommonBroker] = useState<string>(BROKER_NONE);
  const [conflictMode, setConflictMode] = useState<ConflictMode>("merge");
  const [conflictCount, setConflictCount] = useState(0);
  // 새 종목 매수일 일괄 입력(#146) — 기본 올해 1월 1일
  const [newDate, setNewDate] = useState(() => defaultNewPurchaseDate());
  // 값 확인(5.257): 읽은 평단·수량이 비정상 배수라 사용자가 '확인했어요'로 풀어 준 행 id
  const [confirmedSuspect, setConfirmedSuspect] = useState<Set<string>>(new Set());
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [fail, setFail] = useState<ScreenshotFail | null>(null);

  // 인계 데이터는 같은 배열에 대해 1회만 처리한다(저장 후 assetData 갱신으로 재실행돼도 다시 열리지 않음)
  const handoffAppliedRef = useRef<ParsedStock[] | null>(null);

  // 인계 경로: 업로드와 같은 매핑 + 개별 모드로 시작(공통 일괄 변환 생략). geminiUsage·trackParse 미호출
  useLayoutEffect(() => {
    if (!isOpen || !initialParsed || handoffAppliedRef.current === initialParsed) return;
    handoffAppliedRef.current = initialParsed;
    const { stocks: mapped, defaultCategory, defaultBroker } = mapParsedStocks(initialParsed, { activeTab });
    setCommonCategory(defaultCategory);
    setCommonBroker(defaultBroker);
    setApplyMode("individual");
    setStocks(mapped);
    const conflicts = countConflicts(assetData.stocks, mapped, keyOfStock);
    if (conflicts > 0) {
      setConflictCount(conflicts);
      setStep("conflict");
    } else {
      setStep("preview");
    }
  }, [isOpen, initialParsed, activeTab, assetData.stocks]);

  const reset = () => {
    setFail(null);
    setStep("upload");
    setStocks([]);
    setIsParsing(false);
    setApplyMode("common");
    setCommonCategory("domestic");
    setCommonBroker(BROKER_NONE);
    setConflictMode("merge");
    setConflictCount(0);
    setNewDate(defaultNewPurchaseDate());
    setConfirmedSuspect(new Set());
  };

  const handleClose = () => {
    setIsOpen(false);
    reset();
  };

  const handleFileChange = async (file: File) => {
    if (!geminiUsage.canUse()) {
      trackParse("stock", "limit");
      toast.error(`오늘의 AI 인식 한도(${geminiUsage.limit}회)를 모두 사용했습니다. 내일 다시 시도해주세요.`);
      return;
    }
    setFail(null);
    setIsParsing(true);
    setStep("upload");

    const formData = new FormData();
    formData.append("image", file);

    try {
      const res = await fetch("/api/parse-screenshot", {
        method: "POST",
        body: formData,
      });

      const data = await res.json().catch(() => (res.ok ? null : {}));

      if (!res.ok) {
        trackParse("stock", "fail");
        setFail(makeScreenshotFail("error", mapParseErrorTitle(res.status, data?.error)));
        return;
      }

      if (!data.stocks || data.stocks.length === 0) {
        trackParse("stock", "empty");
        setFail(makeScreenshotFail("empty", emptyFailTitle("stock")));
        return;
      }

      const usdRate = exchangeRates.USD || 1380;
      const { stocks: importStocks, defaultCategory, defaultBroker, isMixed } = mapParsedStocks(
        data.stocks as ParsedStock[],
        { activeTab, usdRate },
      );
      setCommonCategory(defaultCategory);
      setCommonBroker(defaultBroker);

      // 국내·해외 혼합 인식은 개별 선택 모드로 시작(공통 일괄 변환 생략 — 소수 쪽 카테고리·가격이 바뀌는 결함 방지, #64)
      // 단일 section 결과는 기존대로 전 종목에 공통 카테고리·증권사를 일괄 적용
      const finalStocks = isMixed ? importStocks : applyCommonDefaults(importStocks, defaultCategory, defaultBroker, usdRate);
      setApplyMode(isMixed ? "individual" : "common");
      setStocks(finalStocks);

      geminiUsage.increment("stock");
      trackParse("stock", "success");
      const conflicts = countConflicts(assetData.stocks, finalStocks, keyOfStock);
      if (conflicts > 0) {
        setConflictCount(conflicts);
        setStep("conflict");
      } else {
        setStep("preview");
      }
    } catch {
      trackParse("stock", "fail");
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

  const toggleSelect = (id: string) => {
    setStocks((prev) => prev.map((s) => (s.id === id ? { ...s, selected: !s.selected } : s)));
  };

  const toggleAll = () => {
    const allSelected = stocks.every((s) => s.selected);
    setStocks((prev) => prev.map((s) => ({ ...s, selected: !allSelected })));
  };

  const updateCategory = (id: string, category: Stock["category"]) => {
    const usdRate = exchangeRates.USD || 1380;
    setStocks((prev) => prev.map((s) => (s.id === id ? convertStockCategory(s, category, usdRate) : s)));
  };

  // 공통 모드: 전 종목에 카테고리·증권사 일괄 적용
  const applyCommonCategory = (category: Stock["category"]) => {
    setCommonCategory(category);
    const usdRate = exchangeRates.USD || 1380;
    setStocks((prev) => prev.map((s) => convertStockCategory(s, category, usdRate)));
  };

  const applyCommonBroker = (value: string) => {
    setCommonBroker(value);
    const broker = value === BROKER_NONE ? undefined : value;
    setStocks((prev) => prev.map((s) => ({ ...s, broker })));
  };

  const updateTickerInput = (id: string, value: string) => {
    setStocks((prev) => prev.map((s) => (s.id === id ? { ...s, tickerInput: value } : s)));
  };

  const updateBroker = (id: string, value: string) => {
    setStocks((prev) =>
      prev.map((s) => (s.id === id ? { ...s, broker: value === BROKER_NONE ? undefined : value } : s))
    );
  };

  // 선택 행(최종 티커 기준) — 등록·미리보기·충돌 판정이 같은 짝짓기를 쓴다
  const selectedRows = stocks.filter((s) => s.selected).map((s) => ({ ...s, ticker: s.tickerInput?.trim() || s.ticker || "" }) as Stock);

  const handleRegister = () => {
    const selected = stocks.filter((s) => s.selected);
    if (selected.length === 0) {
      toast.error("등록할 종목을 선택해주세요.");
      return;
    }

    const today = kstTodayString();
    if (freshCount > 0 && !isValidNewPurchaseDate(newDate, today)) return;

    const missingTicker = selected.filter((s) => !(s.tickerInput?.trim() || s.ticker || ""));
    if (missingTicker.length > 0) {
      toast.error(`티커(종목코드)를 입력해주세요: ${missingTicker.map((s) => s.name).join(", ")} · 체크를 풀면 나머지만 등록돼요`, { duration: 6000, className: "break-keep" });
      return;
    }

    // 수량을 화면에서 못 읽었고 이어받을 기존 항목도 없는 새 종목은 저장할 수 없다(5.257). 기존 항목과 짝이면 수량은 기존 값 유지
    const unread = unreadQtyNewRows(assetData.stocks, selectedRows);
    if (unread.length > 0) {
      toast.error(`화면에서 수량이 안 보여 등록할 수 없어요: ${unread.map((i) => selectedRows[i].name).join(", ")} · 체크를 풀면 나머지만 등록돼요`, { duration: 6000, className: "break-keep" });
      return;
    }

    const unconfirmed = selected.filter((s) => suspectById.has(s.id) && !confirmedSuspect.has(s.id));
    if (unconfirmed.length > 0) {
      toast.error(`읽은 값이 평소와 크게 달라 확인이 필요해요: ${unconfirmed.map((s) => s.name).join(", ")} · 값을 확인하거나 체크를 풀어 주세요`, { duration: 6000, className: "break-keep" });
      return;
    }

    setIsRegistering(true);

    const usdRate = exchangeRates.USD || 1380;
    let hasTickerless = false;
    const newStocks: Stock[] = [];

    for (const stock of selected) {
      const { selected: _, section: __, tickerInput, originalCurrency: _origCurrency, ...stockData } = stock;
      const finalTicker = tickerInput?.trim() || stockData.ticker || "";
      const isForeign = stockData.category === "foreign";
      const isDomestic = DOMESTIC_CATEGORIES.has(stockData.category);
      const aiSawKRW = isForeign && stock.originalCurrency !== "USD" && stock.originalCurrency !== "JPY";

      let finalCurrentPrice = stockData.currentPrice;
      let finalAveragePrice = stockData.averagePrice;

      if (aiSawKRW && usdRate > 0) {
        finalCurrentPrice = Math.round((stockData.currentPrice / usdRate) * 10000) / 10000;
        finalAveragePrice = Math.round((stockData.averagePrice / usdRate) * 10000) / 10000;
      }

      const data: Stock = {
        ...stockData,
        ticker: finalTicker,
        currentPrice: finalCurrentPrice,
        averagePrice: finalAveragePrice,
        ...(isForeign ? { currency: "USD" as const, purchaseExchangeRate: usdRate } : {}),
        ...(isDomestic ? { currency: "KRW" as const } : {}),
        ...(stockData.broker ? { broker: stockData.broker } : {}),
      };
      if (isDomestic) delete (data as Partial<Stock>).purchaseExchangeRate;
      if (!finalTicker) hasTickerless = true;

      newStocks.push(data);
    }

    // 병합형: 동일 ticker+category 기존 항목은 conflictMode(merge=교체/reset=전체 대체)에 따라 처리.
    // 짝지어진 기존 항목은 id·매수일·매입 환율·메모를 이어받고(거래 연결 유지), 정말 새 항목만 입력한 매수일(#146)
    const plan = planStockImport(assetData.stocks, newStocks, conflictMode, newDate, today);
    const newData: AssetData = { ...assetData, stocks: plan.items };
    let success: boolean;
    if (hasTickerless) {
      success = saveAssetDataRaw(newData);
      if (success) {
        refreshData();
        notifyAssetUserEdit(); // saveData 우회 경로 — 동기화 push 트리거를 직접 발행
      }
    } else {
      success = saveData(newData);
    }

    setIsRegistering(false);

    if (success) {
      markCategoryRefreshed("stock");
      const resumed = consumeSheetResumed(); // FAB 복귀 시 인라인 알림이 대신(5.245)
      if (!resumed) toast.success(`${selected.length}개 종목이 등록되었습니다.`);
      trackAssetSave({ asset_type: "stock", method: "screenshot", result: "create" }, countAssets(assetData));
      onSaved?.(selected.length);
      handleClose();
    } else {
      toast.error("등록에 실패했습니다.");
    }
  };

  const selectedCount = stocks.filter((s) => s.selected).length;
  // 실제 신규 건수 = 선택 행 − 기존 항목을 이어받는 행(충돌 단계 `교체`·저장과 같은 짝짓기, 최종 티커 기준)
  // 값 확인 대상: 원화로 읽은 해외 종목은 저장 통화(USD)로 환산한 값으로 비교한다
  const suspectUsd = exchangeRates.USD || 1380;
  const suspectRows = selectedRows.map((r, i) => {
    const src = stocks.filter((s) => s.selected)[i];
    const krw = r.category === "foreign" && src.originalCurrency !== "USD" && src.originalCurrency !== "JPY" && suspectUsd > 0;
    return krw ? ({ ...r, averagePrice: r.averagePrice / suspectUsd, currentPrice: r.currentPrice / suspectUsd } as Stock) : r;
  });
  const suspectById = new Map<string, { avg: boolean; qty: boolean }>();
  const suspectIdx = suspectImportRows(assetData.stocks, suspectRows);
  const selectedIdsAll = stocks.filter((s) => s.selected).map((s) => s.id);
  suspectIdx.forEach((v, i) => suspectById.set(selectedIdsAll[i], v));
  const selectedPairs = pairStockImport(assetData.stocks, selectedRows);
  const freshCount = freshImportCount(selectedRows, selectedPairs);
  // 선택 행 id → 이어받는 기존 항목(미리보기에서 '이전 → 새 값'·'유지' 표시용, 5.257)
  const predById = new Map<string, Stock>();
  const selectedIds = stocks.filter((s) => s.selected).map((s) => s.id);
  selectedPairs.forEach((pred, idx) => predById.set(selectedIds[idx], pred));
  const newDateToday = kstTodayString();
  const newDateInvalid = freshCount > 0 && !isValidNewPurchaseDate(newDate, newDateToday);
  const allSelected = stocks.length > 0 && stocks.every((s) => s.selected);

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (isParsing) return;
        if (!open) handleClose(); else setIsOpen(true);
      }}
    >
      <ModalShell title="스크린샷으로 가져오기" description={<><span className="text-foreground">토스증권, 도미노 및 각종 증권 앱의 보유종목 화면을 선택하세요.</span></>}
        className="max-w-2xl border-primary/40 outline-none focus:outline-none focus-visible:outline-none ring-0 focus:ring-0 focus-visible:ring-0"
        onPointerDownOutside={(e) => {
          const target = e.target as Element;
          if (target.tagName === "DIV" && target.className.includes("bg-black/80")) {
            e.preventDefault();
          }
        }}
        onEscapeKeyDown={(e) => e.preventDefault()}
      >
        {isParsing && <div className="absolute inset-0 z-10 rounded-lg cursor-wait" />}

        {/* Step 1: 업로드 */}
        {step === "upload" && (
          <div className="space-y-4">
            <p className="text-xs leading-relaxed text-muted-foreground text-pretty break-keep">
              {SCREENSHOT_UPLOAD_NOTICE}
            </p>

            {fail && !isParsing ? (
              <ScreenshotFailNotice
                key={fail.seq}
                fail={fail}
                assetType="stock"
                canRetry={geminiUsage.canUse()}
                onRetry={() => fileInputRef.current?.click()}
                onClose={handleClose}
                directInput={directInput}
              />
            ) : (
              <ScreenshotUploadRow
                title="눌러서 사진 고르기"
                hint="JPG, PNG, WEBP, HEIC · 최대 10MB"
                parsingText="AI가 종목을 인식하는 중..."
                isParsing={isParsing}
                disabled={!geminiUsage.canUse()}
                onPick={() => geminiUsage.canUse() && fileInputRef.current?.click()}
                onDrop={handleDrop}
              />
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

            <p className={`text-right text-xs ${geminiUsage.remaining() <= 2 ? "text-destructive" : "text-muted-foreground"}`}>
                AI 인식 오늘 {geminiUsage.remaining()}회 남음
            </p>

            {!geminiUsage.canUse() && !(fail && !isParsing) && (
              <p className="flex items-start gap-1.5 text-xs text-destructive text-pretty break-keep">
                오늘의 AI 인식 한도({geminiUsage.limit}회)를 모두 사용했습니다. 내일 다시 시도해주세요.
              </p>
            )}

            <div className="space-y-1">
              <p className={`text-sm font-semibold ${ASSET_THEME.warningText} flex items-center gap-1`}>
                <AlertTriangle className="size-3" /> 등록 후 확인이 필요한 항목
              </p>
              <ul className="text-sm text-muted-foreground space-y-0.5 list-disc list-inside">
                <li><span className="text-foreground">토스증권, 도미노 외에도 종목명·수량·금액이 보이는 증권 계좌 화면</span>이면 대부분 인식됩니다.</li>
                <li><span className="text-foreground">평단가</span>는 화면에 보이면 그대로 쓰고, 없으면 손익률로 역산해 (추정)으로 표시합니다. 등록 전에 확인해 주세요.</li>
                <li><span className="text-foreground">해외주식</span>은 달러(USD) 인식 시 그대로 저장하고, 원화로 인식된 경우 오늘 환율로 나눠 달러(USD)로 자동 환산합니다. 매입환율은 화면에 있으면 그 값으로(기존 종목은 읽은 값만 바꾸고), 없으면 오늘 환율로, 매수일은 오늘 날짜로 설정되며 등록 후 수정 가능합니다.</li>
                <li><span className="text-foreground">ISA·IRP·연금저축 ETF</span>는 위 계좌 유형을 먼저 선택하면 카테고리가 자동 적용됩니다.</li>
                <li><span className="text-foreground">티커(종목코드)</span>가 미인식된 경우 미리보기에서 직접 입력해야 등록할 수 있습니다.</li>
              </ul>
            </div>
          </div>
        )}

        {/* Step 2: 중복 처리 */}
        {step === "conflict" && (
          <div className="space-y-4">
            <div className="flex items-start gap-2">
              <AlertTriangle className="size-4 text-amber-500 shrink-0 mt-0.5" />
              <p className={`text-sm ${ASSET_THEME.warningText}`}>
                기존 보유 종목과 <span className="font-semibold">{conflictCount}개</span> 중복됩니다(동일 티커·계좌유형).
                처리 방식을 선택해주세요.
              </p>
            </div>

            <div className="space-y-2">
              {(["merge", "reset"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  className="tap-row w-full border-b border-border/40 py-3 text-left"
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
                          ? "중복 종목을 스크린샷 기준으로 교체하고, 나머지 기존 종목은 유지합니다."
                          : "기존 종목을 모두 삭제하고 스크린샷 종목으로 대체합니다."}
                      </p>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Step 3: 미리보기 */}
        {step === "preview" && stocks.length > 0 && (
          <div className="space-y-3">
            <div className="text-xs text-muted-foreground">
              동일 카테고리·종목은 증권사 항목으로 구분되어 하나의 종목으로 통합 표시됩니다.
            </div>

            {/* 적용 방식 토글: 공통(한 번에) vs 개별 */}
            <div className="space-y-2.5">
              <InlineSelector
                fullWidth
                ariaLabel="적용 방식"
                value={applyMode}
                onChange={(v) => {
                  // 공통 진입 시 현재 공통값을 전 종목에 재적용("전부 같게" 의미 일치).
                  // 개별 진입 시 직전 값 유지(미세조정 시작점) — 작업 손실 방지.
                  if (v === "common") {
                    applyCommonCategory(commonCategory);
                    applyCommonBroker(commonBroker);
                  }
                  setApplyMode(v);
                }}
                options={[{ value: "common", label: "공통 적용" }, { value: "individual", label: "개별 선택" }]}
              />

              {applyMode === "common" ? (
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <div className="flex-1">
                    <Select value={commonCategory} onValueChange={(v) => applyCommonCategory(v as Stock["category"])}>
                      <SelectTrigger className="h-9 text-sm w-full"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {CATEGORY_OPTIONS.map((opt) => (
                          <SelectItem key={opt.value} value={opt.value} className="text-sm">{opt.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex-1">
                    <Select value={commonBroker} onValueChange={applyCommonBroker}>
                      <SelectTrigger className="h-9 text-sm w-full"><SelectValue placeholder="증권사 선택" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value={BROKER_NONE} className="text-sm text-muted-foreground">증권사 선택 안 함</SelectItem>
                        {securitiesFirms.map((group) => (
                          <div key={group.group}>
                            <div className="px-2 py-1 text-2xs font-semibold text-muted-foreground bg-muted/5">{group.group}</div>
                            {group.items.map((firm) => (
                              <SelectItem key={firm} value={firm} className="text-sm">{firm}</SelectItem>
                            ))}
                          </div>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground px-0.5">
                  종목마다 아래 카드에서 카테고리·증권사를 직접 선택하세요.
                </p>
              )}
            </div>

            {freshCount > 0 && <NewDateRow prefix="import" kind="stock" count={freshCount} value={newDate} onChange={setNewDate} today={newDateToday} />}

            <div className="flex items-center justify-between">
              <button
                type="button"
                className="tap-row flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
                onClick={toggleAll}
              >
                {allSelected ? <CheckSquare className="size-4 text-primary" /> : <Square className="size-4" />}
                전체 선택 ({selectedCount}/{stocks.length})
              </button>
              <Button variant="ghost" size="sm" className="h-7 text-sm" onClick={reset}>
                <X className="size-3 mr-1" /> 다시 업로드
              </Button>
            </div>

            <div className="space-y-2 max-h-[45vh] overflow-y-auto pr-1 max-sm:max-h-none max-sm:overflow-visible">
              {stocks.map((stock) => {
                const isForeign = stock.category === "foreign";
                const usdRateLocal = exchangeRates.USD || 1380;
                const aiSawKRW = isForeign && stock.originalCurrency !== "USD" && stock.originalCurrency !== "JPY";
                const displayCurrentPrice = aiSawKRW && usdRateLocal > 0
                  ? Math.round((stock.currentPrice / usdRateLocal) * 10000) / 10000
                  : stock.currentPrice;
                const displayAveragePrice = aiSawKRW && usdRateLocal > 0
                  ? Math.round((stock.averagePrice / usdRateLocal) * 10000) / 10000
                  : stock.averagePrice;
                const fmtPrice = isForeign ? `$${displayCurrentPrice.toFixed(2)}` : formatCurrency(stock.currentPrice);
                const fmtAvg = isForeign ? `$${displayAveragePrice.toFixed(2)}` : formatCurrency(stock.averagePrice);
                const fmtTotal = isForeign ? `$${(stock.quantity * displayCurrentPrice).toFixed(2)}` : formatCurrency(stock.quantity * stock.currentPrice);
                // 화면에서 인식된 항목만 반영한다 — 바뀌는 항목은 '이전 → 새 값', 못 읽은 항목은 '유지'(5.257)
                const pred = predById.get(stock.id);
                const read = importReadOf(stock);
                const money = (n: number) => (isForeign ? `$${n.toFixed(2)}` : formatCurrency(n));
                const qtyUnread = !read.qty;
                const qtyText = qtyUnread
                  ? pred ? `기존 ${pred.quantity.toLocaleString()}주 유지` : "수량 없음 · 등록 불가"
                  : pred && pred.quantity !== stock.quantity ? `${pred.quantity.toLocaleString()} → ${stock.quantity.toLocaleString()}주` : `${stock.quantity.toLocaleString()}주`;
                const avgText = !read.avg && pred ? `기존 ${money(pred.averagePrice)} 유지`
                  : read.avg && pred && Math.abs(pred.averagePrice - displayAveragePrice) > 1e-6 ? `${money(pred.averagePrice)} → ${money(displayAveragePrice)}` : fmtAvg;
                const showFx = isForeign && stock.currency !== "JPY" && (read.fx || !!pred);
                const fxText = read.fx
                  ? pred?.purchaseExchangeRate && pred.purchaseExchangeRate !== stock.purchaseFx ? `${pred.purchaseExchangeRate.toLocaleString()} → ${stock.purchaseFx!.toLocaleString()}원` : `${stock.purchaseFx!.toLocaleString()}원`
                  : `기존 ${pred?.purchaseExchangeRate?.toLocaleString() ?? "-"}원 유지`;

                return (
                  <div
                    key={stock.id}
                    className={`border-b border-border/40 py-4 transition-opacity duration-200 ${stock.selected ? "" : "opacity-60"}`}
                  >
                    <div className="flex items-start gap-3.5">
                      {/* 선택 체크박스 */}
                      <button
                        type="button"
                        className="tap tap-box mt-1 flex-shrink-0 cursor-pointer text-muted-foreground hover:text-foreground transition-colors"
                        onClick={() => toggleSelect(stock.id)}
                      >
                        {stock.selected ? (
                          <CheckSquare className="size-5 text-primary" />
                        ) : (
                          <Square className="size-5" />
                        )}
                      </button>

                      {/* 본문 레이아웃 */}
                      <div className="flex-1 min-w-0 space-y-3">
                        {/* 1행: 이름 + 티커 입력 + 환산 뱃지 */}
                        <div className="flex items-center gap-2 flex-wrap justify-between">
                          <div className="flex items-center gap-2 flex-wrap min-w-0">
                            <span className="font-bold text-sm md:text-base text-foreground truncate max-w-[200px]">
                              {stock.name}
                            </span>
                            {!stock.ticker && (
                              <Badge variant="outline" className={`text-2xs ${ASSET_THEME.warningText} border-amber-500/30 font-medium shrink-0`}>
                                티커 미확인
                              </Badge>
                            )}
                            {conflictMode === "merge" && assetData.stocks.some((s) => keyOfStock(s) === keyOfStock(stock)) && (
                              <Badge variant="outline" className="text-2xs text-muted-foreground shrink-0">교체</Badge>
                            )}
                            <Input
                              placeholder={stock.ticker ? stock.ticker : "티커 입력 (필수)"}
                              className={`h-7 w-28 text-xs px-2.5 font-mono shrink-0 ${
                                stock.selected && !stock.ticker && !(stock.tickerInput?.trim())
                                  ? "border-destructive focus-visible:ring-destructive"
                                  : ""
                              }`}
                              value={stock.tickerInput ?? (stock.ticker || "")}
                              onChange={(e) => {
                                const raw = e.target.value.toUpperCase();
                                const filtered = isForeign
                                  ? raw.replace(/[^A-Z0-9./]/g, "").replace(/\./g, "/").slice(0, 8)
                                  : raw.replace(/[^A-Z0-9]/g, "").slice(0, 6);
                                updateTickerInput(stock.id, filtered);
                              }}
                            />
                          </div>

                          {isForeign && (
                            <Badge variant="outline" className="text-2xs text-muted-foreground shrink-0 font-medium">
                              {(stock.originalCurrency !== "USD" && stock.originalCurrency !== "JPY")
                                ? `KRW→USD 환산 (오늘 환율 ${(exchangeRates.USD || 1380).toLocaleString()}원)`
                                : "USD 그대로 저장"}
                            </Badge>
                          )}
                        </div>

                        {/* 2행: 핵심 자산 정보 그리드 (2열/4열 구성으로 넓고 깔끔하게 배치) */}
                        <div className={`grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-2 text-sm`}>
                          <div className="space-y-0.5">
                            <p className="text-sm text-muted-foreground">수량</p>
                            <p className={`font-semibold text-sm tabular-nums whitespace-nowrap ${qtyUnread && !pred ? "text-destructive" : ASSET_THEME.primary.text}`}>
                              {qtyText}
                            </p>
                          </div>
                          <div className="space-y-0.5">
                            <p className="text-sm text-muted-foreground">현재가</p>
                            <p className="font-semibold text-sm text-foreground">{stock.currentPrice > 0 ? fmtPrice : "-"}</p>
                          </div>
                          <div className="space-y-0.5">
                            <p className="text-sm text-muted-foreground">{stock.averagePriceEstimated ? "평단가(추정)" : "평단가"}</p>
                            <p className="font-semibold text-sm text-foreground tabular-nums whitespace-nowrap">{read.avg || pred ? avgText : fmtAvg}</p>
                          </div>
                          <div className="space-y-0.5">
                            <p className="text-sm text-muted-foreground">평가금액</p>
                            <p className="font-bold text-sm text-foreground">{stock.currentPrice > 0 && !qtyUnread ? fmtTotal : "-"}</p>
                          </div>
                          {showFx && (
                            <div className="space-y-0.5">
                              <p className="text-sm text-muted-foreground">매입환율</p>
                              <p className="font-semibold text-sm text-foreground tabular-nums whitespace-nowrap">{fxText}</p>
                            </div>
                          )}
                        </div>

                        {suspectById.has(stock.id) && (
                          <div data-testid={`import-suspect-${stock.id}`} className="space-y-1.5">
                            <p className={`text-sm ${ASSET_THEME.warningText} text-pretty break-keep`}>
                              값 확인 필요 · 읽은 {suspectById.get(stock.id)!.avg ? "평단" : "수량"}이 {pred ? "기존 값" : "현재가"}과 크게 달라요. 총액을 읽었을 수 있어요
                            </p>
                            <Button
                              type="button"
                              variant={confirmedSuspect.has(stock.id) ? "secondary" : "outline"}
                              size="sm"
                              className="h-10 text-sm"
                              aria-pressed={confirmedSuspect.has(stock.id)}
                              onClick={() => setConfirmedSuspect((p) => { const n = new Set(p); if (n.has(stock.id)) n.delete(stock.id); else n.add(stock.id); return n; })}
                            >
                              {confirmedSuspect.has(stock.id) ? "확인했어요" : "이 값이 맞아요"}
                            </Button>
                          </div>
                        )}

                        {/* 3행: 카테고리 & 증권사 선택 드롭다운 (개별 모드에서만 노출) */}
                        {applyMode === "individual" && (
                        <div className="flex flex-col sm:flex-row gap-2.5 pt-0.5">
                          <div className="flex-1 sm:max-w-[180px]">
                            <Select value={stock.category} onValueChange={(v) => updateCategory(stock.id, v as Stock["category"])}>
                              <SelectTrigger className="h-8 text-sm w-full"><SelectValue /></SelectTrigger>
                              <SelectContent>
                                {CATEGORY_OPTIONS.map((opt) => (
                                  <SelectItem key={opt.value} value={opt.value} className="text-sm">{opt.label}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="flex-1 sm:max-w-[220px]">
                            <Select
                              value={stock.broker ?? BROKER_NONE}
                              onValueChange={(v) => updateBroker(stock.id, v)}
                            >
                              <SelectTrigger className="h-8 text-sm w-full"><SelectValue placeholder="증권사 선택" /></SelectTrigger>
                              <SelectContent>
                                <SelectItem value={BROKER_NONE} className="text-sm text-muted-foreground">증권사 선택 안 함</SelectItem>
                                {securitiesFirms.map((group) => (
                                  <div key={group.group}>
                                    <div className="px-2 py-1 text-2xs font-semibold text-muted-foreground bg-muted/5">{group.group}</div>
                                    {group.items.map((firm) => (
                                      <SelectItem key={firm} value={firm} className="text-sm">{firm}</SelectItem>
                                    ))}
                                  </div>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <ModalFooter>
          {step === "conflict" && <Button variant="brand" onClick={() => setStep("preview")}>다음</Button>}
          {step === "preview" && (
            <Button
              variant="brand"
              onClick={handleRegister}
              disabled={isRegistering || selectedCount === 0 || newDateInvalid}
            >
              {isRegistering ? (
                <><Loader2 className="size-4 animate-spin mr-2" />등록 중...</>
              ) : (
                `${selectedCount}개 종목 등록`
              )}
            </Button>
          )}
          <Button variant="secondary" onClick={handleClose}>취소</Button>
        </ModalFooter>
      </ModalShell>
    </Dialog>
  );
}
