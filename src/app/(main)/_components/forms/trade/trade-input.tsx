"use client";

import { markCategoryRefreshed } from "@/lib/asset/asset-refresh-status";
import { ASSET_THEME } from "@/config/theme";
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { track } from "@/lib/analytics/ga";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";

import { ImageUp, Plus, ChevronRight, Search, Info, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { ModalShell, ModalFooter } from "@/components/ui/modal-shell";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { NumberInput } from "@/components/ui/number-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { useAssetData, type LinkFlowOpts } from "@/contexts/asset-data-context";
import { Stock, type Transaction } from "@/types/asset";
import type { PositionSnapshot } from "@/types/transaction";
import { validateReflection } from "@/lib/trade/validate-reflection";
import { retentionMinDate, findDuplicateTransaction } from "@/lib/trade/trade-utils";
import { todayKst } from "@/lib/tax-utils";
import { applyStockTrade, resolveTradeRate, roundTradePrice, shouldAskPastDate } from "@/lib/trade/trade-form";
import { PastDateQuestion } from "../common/past-date-question";
import { resolveEffectiveTarget, findSameComboStock } from "@/lib/trade/effective-target";
import { LinkAccountRow, resolveRepay, useLinkFlowState } from "./link-account-row";
import { trackLinkedTrade, trackTradeNewStock } from "@/lib/trade/link-track";
import {
  MARKET_CATEGORIES, marketDefaultCategory, findHeldByPicked, buildPickedStockDraft, withInitialPrice, resolveQuotedName,
  type PickedTicker, type TickerMarket,
} from "@/lib/trade/new-stock";
import { normalizeTicker } from "@/lib/finance/finance-service";
import { STORAGE_KEYS } from "@/lib/local-storage";
import { InlineSelector } from "../../layout/ui/inline-selector";
import { TickerSearchField, type TickerSearchResult } from "../common/ticker-search-field";
import { evaluateLink, LINK_NONE, linkSavedToast, parseLinkValue, type LinkEval } from "@/lib/trade/link-text";
import { linkAccountCurrency, needsKrwConversion } from "@/lib/trade/linked-record";
import { TradeScreenshotImport } from "./trade-screenshot-import";
import { groupStocksByTicker } from "../../views/detail/asset-detail-tabs";
import { stockCategories } from "@/config/asset-options";
import { formatPriceByCurrency } from "@/lib/number-utils";
import { KRW_PRICE_MAX, QTY_MAX, tradeTotalTooLarge, USD_PRICE_MAX } from "@/lib/number-input-guard";
import {
  StockTargetPicker,
  PositionChangePreview,
  getPositionSnapshot as getBasePositionSnapshot,
  categoryLabel,
  type TradeTarget,
} from "./stock-target-picker";

// 거래 입력 폼 스키마
const tradeFormSchema = z.object({
  stockId: z.string().min(1, "종목을 선택해주세요"),
  type: z.enum(["buy", "sell"]),
  quantity: z.number().min(0).refine((v) => v > 0, "수량을 입력해주세요"),
  price: z.number().min(0).refine((v) => v > 0, "체결 단가를 입력해주세요"),
  date: z.string().min(1, "체결일을 선택해주세요"),
  exchangeRate: z.number().optional(),
  memo: z.string().optional(),
  reflected: z.boolean(),
});

type TradeFormValues = z.infer<typeof tradeFormSchema>;

// 신규 자산 선택 시 form.stockId 자리표시 값(저장 시 실제 id로 교체)
const NEW_STOCK_ID = "__new_stock__";

// 수동 입력은 수동 포지션을 재계산 대상으로 표시(lockedByManual) — 가드 판정용
const getPositionSnapshot = (stock: Stock): PositionSnapshot =>
  getBasePositionSnapshot(stock, stock.positionSource === "manual" || !stock.positionSource);

// 접힘 슬롯 — 항상 마운트, grid-rows 0fr↔1fr + opacity 전환, 닫히면 inert(포커스·읽기 제외). 간격(pt-2)은 안쪽이라 닫히면 0
function CollapseSlot({ open, testId, children }: { open: boolean; testId: string; children: React.ReactNode }) {
  return (
    <div
      data-testid={testId}
      {...(open ? {} : { inert: true, "aria-hidden": true })}
      className={`grid ease-out motion-safe:transition-[grid-template-rows,opacity] motion-safe:duration-200 ${open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}
    >
      <div className="min-h-0 overflow-hidden">
        <div className="pt-2">{children}</div>
      </div>
    </div>
  );
}

export function TradeInput() {
  const { assetData, addTransaction, addTransactionWithPosition, addTransactionsBatch, exchangeRates } = useAssetData();
  const [isOpen, setIsOpen] = useState(false);
  const [screenshotOpen, setScreenshotOpen] = useState(false);
  const [mode, setMode] = useState<"select" | "manual">("select");
  const [priceInKrw, setPriceInKrw] = useState(false);
  const [dupPending, setDupPending] = useState<{ tx: Transaction; stock: Stock } | null>(null);
  const [selectedGroupId, setSelectedGroupId] = useState(""); // 종목(티커) 대표 id
  const [target, setTarget] = useState<TradeTarget | undefined>(); // 반영할 보유 자산 항목(직접 선택) 또는 신규 자산
  const [filterCategory, setFilterCategory] = useState("all");
  const [lockedStock, setLockedStock] = useState(false); // 상세에서 종목 사전선택으로 진입
  const [linkValue, setLinkValue] = useState(LINK_NONE); // 연결 계좌 선택 — 후보 1개·이번 달 최근 연결 계좌는 행이 미리 고른다(#577), 기억 저장 없음
  const linkFlow = useLinkFlowState();
  const resetLinkFlow = linkFlow.reset; // 부족분 처리·매도 후 상환(메모리)
  // #258 검색으로 고른 처음 사는 종목 — 보유 종목 선택(selectedGroupId)과 배타. quote는 현재가 조회 결과(AC-9)
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchMarket, setSearchMarket] = useState<TickerMarket>("kr");
  const [query, setQuery] = useState("");
  const [pickedNew, setPickedNew] = useState<(PickedTicker & { quote: { state: "loading" | "ok" | "fail"; price?: number; baseDate?: string; name?: string } }) | null>(null);
  const [tickerNote, setTickerNote] = useState(false); // AC-4 — 검색 종목이 이미 보유라 보유 종목으로 바꿨다는 안내
  const quoteSeq = useRef(0);
  // 체결 환율 칸 — 사용자가 직접 고쳤는지(고친 값은 자동 채움이 덮지 않는다). rateAuto = 지금 칸 값이 자동으로 채운 현재 환율
  const rateTouched = useRef(false);
  const [rateAuto, setRateAuto] = useState(false);
  const [answered, setAnswered] = useState(false); // 과거 날짜 질문에 답했거나 체크박스를 직접 눌렀는지(화면 전용, 저장 0)
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // 보유 주식 목록 (delisted 제외)
  const stocks = assetData.stocks.filter((s) => s.inactiveStatus !== "delisted");

  // 카테고리 옵션 — 실제 보유 종목이 있는 카테고리만
  const categoryOptions = useMemo(() => {
    const present = new Set(stocks.map((s) => s.category));
    return stockCategories.filter((c) => present.has(c.value));
  }, [stocks]);

  // 종목 선택 목록 — 카테고리 필터 후 티커 기준 그룹화 (증권사별 분할 항목은 하위로)
  const stockGroups = useMemo(() => {
    const groups = Array.from(groupStocksByTicker(stocks).values());
    if (filterCategory === "all") return groups;
    return groups
      .map((g) => g.filter((s) => s.category === filterCategory))
      .filter((g) => g.length > 0);
  }, [stocks, filterCategory]);

  const form = useForm<TradeFormValues>({
    resolver: zodResolver(tradeFormSchema),
    defaultValues: {
      stockId: "",
      type: "buy",
      quantity: 0,
      price: 0,
      date: todayKst(), // KST 오늘 — 한국시간 00~09시에도 전날로 잡히지 않게(#46)
      memo: "",
      reflected: true,
    },
  });

  // 선택 종목(티커)의 전체 보유 항목 — 카테고리 필터와 무관하게 계좌·타입별로 모두 노출해 직접 선택
  const groupRep = stocks.find((s) => s.id === selectedGroupId);
  const groupCandidates = useMemo(() => {
    if (!groupRep) return [];
    return Array.from(groupStocksByTicker(stocks).values()).find((g) => g.some((s) => s.id === groupRep.id)) ?? [];
  }, [groupRep, stocks]);

  // 같은 증권사·종류 보유 항목이 있으면 그 기존 항목이 실효 대상(#259) — 신규 칸은 열린 채 안내만 보인다
  const sameComboStock = useMemo(() => findSameComboStock(target, groupCandidates), [target, groupCandidates]);
  const effTarget = useMemo(() => resolveEffectiveTarget(target, groupCandidates), [target, groupCandidates]);
  const isNewSelected = target?.kind === "new"; // 신규 칸이 선택된 동안 즉시 반영 잠금

  // 신규 자산 초안 — 같은 종목 메타(티커·통화 등) 복제 + 선택한 증권사·주식 타입, 포지션 0
  const newStockDraft = useMemo<Stock | undefined>(() => {
    if (target?.kind === "new" && pickedNew) return buildPickedStockDraft(NEW_STOCK_ID, pickedNew, target);
    if (target?.kind !== "new" || !groupRep || sameComboStock) return undefined;
    return {
      ...groupRep,
      id: NEW_STOCK_ID,
      broker: target.broker,
      category: target.category,
      quantity: 0,
      averagePrice: 0,
      purchaseExchangeRate: undefined,
      positionSource: undefined,
      positionEffectiveDate: undefined,
    };
  }, [target, groupRep, sameComboStock, pickedNew]);
  const isNewTarget = !!newStockDraft;

  const resolveStock = (id: string) => (id === NEW_STOCK_ID ? newStockDraft : stocks.find((s) => s.id === id));

  const selectedStockId = form.watch("stockId");
  // 검색 종목은 증권사를 고르기 전에도 통화·환율 칸이 보이게 초안을 바로 쓴다(AC-5)
  const selectedStock = pickedNew && newStockDraft ? newStockDraft : resolveStock(selectedStockId);
  const isForeign = selectedStock?.currency === "USD" || selectedStock?.currency === "JPY";
  const isUsd = selectedStock?.currency === "USD";
  const tradeType = form.watch("type");
  const watchedQty = form.watch("quantity");
  const watchedPrice = form.watch("price");
  const watchedExRate = form.watch("exchangeRate");
  const reflected = form.watch("reflected");
  // 검색 패널 표시 — 매수에서만, 보유 0개면 처음부터. 고른 새 종목이 있으면 요약 카드로 대체
  const showSearchPanel = tradeType === "buy" && !lockedStock && !pickedNew && (searchOpen || stocks.length === 0);
  const showSelect = !pickedNew && !showSearchPanel;
  // 요약 슬롯이 접히는 동안에도 마지막 내용을 보여 준다(사라질 때 내용이 먼저 비지 않게)
  const lastPickedRef = useRef(pickedNew);
  if (pickedNew) lastPickedRef.current = pickedNew;
  const shownPicked = pickedNew ?? lastPickedRef.current;
  const quoteLoading = pickedNew?.quote.state === "loading"; // 시세 확인 중에는 저장을 잠깐 막는다(실패 폴백과 엇갈리지 않게)
  // 외화 거래의 체결 환율 단일 값 — 칸 값(>0), 비었으면 현재 환율. 미리보기·연결 금액·원화 입력 환산·저장이 모두 이 값(#119·#311)
  const currentRate = selectedStock?.currency === "USD" ? exchangeRates.USD : selectedStock?.currency === "JPY" ? exchangeRates.JPY : 0;
  const linkRate = resolveTradeRate({ input: watchedExRate, currentRate, isForeign });
  // '현재가 넣기' — 보유 항목이 정해졌을 때만(신규·미선택·검색 신규 제외), 현재가 0·USD 원화 입력이면 숨김(#311)
  const fillPrice = selectedStock && selectedStock.id !== NEW_STOCK_ID && !pickedNew && selectedStock.currentPrice > 0 && !(isUsd && priceInKrw)
    ? roundTradePrice(selectedStock.currentPrice, selectedStock.currency)
    : null;

  // 반영 후 예상 포지션 인라인 미리보기 (팝업 대체)
  const reflectionPreview = useMemo(() => {
    if (!(reflected || isNewSelected) || !selectedStock || !(watchedQty > 0) || !(watchedPrice > 0)) return null;
    // 유효 체결 단가 — USD 원화 입력 시 달러 환산(저장 로직과 동일)
    let price = watchedPrice;
    if (selectedStock.currency === "USD" && priceInKrw && linkRate) {
      price = Math.round((price / linkRate) * 1000) / 1000;
    }
    const pos = getPositionSnapshot(selectedStock);
    if (tradeType === "sell" && watchedQty > pos.quantity) return { oversell: true as const };
    const tentativeTx = { type: tradeType, quantity: watchedQty, price, exchangeRate: linkRate } as Transaction;
    return { before: pos, after: applyStockTrade(pos, tentativeTx) }; // 저장(buildReflectionPatch)과 같은 계산(#349)
  }, [reflected, isNewSelected, selectedStock, watchedQty, watchedPrice, linkRate, priceInKrw, tradeType]);

  // 연결 계좌 평가 — 화면 표시(미리보기·오류)와 제출 차단이 같은 값을 쓴다
  const effReflected = reflected || isNewSelected;
  const effectivePrice = useMemo(() => {
    if (selectedStock?.currency === "USD" && priceInKrw) {
      return linkRate ? Math.round((watchedPrice / linkRate) * 1000) / 1000 : watchedPrice;
    }
    return watchedPrice;
  }, [selectedStock?.currency, priceInKrw, linkRate, watchedPrice]);
  const watchedDate = form.watch("date");
  // 과거 날짜 질문 — 신규 자산(항상 반영)은 묻지 않는다. 답하기 전에는 연결 계좌의 맞춘 잔액 경고를 숨긴다(#311)
  const askPast = shouldAskPastDate({ date: watchedDate, today: todayKst(), isNewSelected });
  const linkTrade = selectedStock
    ? { type: tradeType, quantity: watchedQty || 0, price: effectivePrice || 0, currency: selectedStock.currency || "KRW", exchangeRate: linkRate, date: watchedDate, name: selectedStock.name }
    : null;
  const linkEval: LinkEval = linkTrade && watchedQty > 0 && effectivePrice > 0
    ? evaluateLink(assetData, linkTrade, linkValue, effReflected, { supply: linkFlow.supply, repay: resolveRepay(linkFlow, assetData, linkTrade) })
    : { state: "none" };
  // 저장 때 거래 짝과 함께 남길 부족분·상환 일반 기록 옵션(평가 결과와 같은 값)
  const linkFlowOpts: LinkFlowOpts | undefined = linkEval.state === "ok"
    ? { supply: linkEval.result.shortfallLoan ? { mode: "loan", loanId: linkEval.result.shortfallLoan.loanId } : linkEval.result.shortfall > 0 ? { mode: "deposit" } : undefined, repay: linkEval.result.repay ? { loanId: linkEval.result.repay.loanId, amount: linkEval.result.repay.amount } : null }
    : undefined;
  const linkToastExtra = linkEval.state === "ok" ? { deposit: linkEval.result.shortfall > 0, loan: !!(linkEval.result.shortfallLoan || linkEval.result.repay) } : undefined;

  // 종목(티커) 대표 목록 — 그룹당 1개
  const tickerReps = useMemo(() => stockGroups.map((g) => g[0]).filter(Boolean), [stockGroups]);

  // 종목 선택 시 대상 기본값 — 후보(필터 기준) 1개면 자동 선택, 2개 이상은 직접 선택
  useEffect(() => {
    if (lockedStock || pickedNew) return; // 검색으로 고른 신규 종목의 target을 지우지 않는다
    const filtered = stockGroups.find((g) => g.some((s) => s.id === selectedGroupId)) ?? [];
    const only = filtered.length === 1 ? filtered[0] : groupCandidates.length === 1 ? groupCandidates[0] : undefined;
    setTarget(only ? { kind: "existing", stockId: only.id } : undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedGroupId, lockedStock]);

  // 매도는 신규 자산 불가 — 매도로 바꾸면 신규 선택 해제
  useEffect(() => {
    if (tradeType !== "sell") return;
    if (target?.kind === "new") setTarget(undefined);
    // 매도로 바꾸면 검색·고른 새 종목도 해제(종목 칸 초기 상태)
    if (pickedNew || searchOpen || query || tickerNote) clearSearch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tradeType, target, pickedNew, searchOpen, query, tickerNote]);

  // 대상 → form.stockId 반영(신규는 자리표시 id, 증권사 미선택이면 미확정). 상세 진입(locked)은 stockId 직접 사용.
  const formStockId = effTarget?.kind === "existing" ? effTarget.stockId
    : effTarget?.kind === "new" && effTarget.broker ? NEW_STOCK_ID
      : "";
  useEffect(() => {
    if (lockedStock) return;
    form.setValue("stockId", formStockId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formStockId, lockedStock]);

  // 해외 종목이 정해지면 체결 환율 칸을 현재 환율로 채워 보여 준다(#311). 사용자가 고친 값은 그대로, 자동 값은 통화·환율이 바뀌면 다시 채운다
  useEffect(() => {
    if (!isForeign || rateTouched.current) return;
    form.setValue("exchangeRate", currentRate > 0 ? currentRate : undefined);
    setRateAuto(currentRate > 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isForeign, currentRate]);

  // 체결일 입력 제한 — 미래 금지(max=오늘), 보존기간 밖 금지(min=오늘-N년)
  const todayStr = todayKst(); // 상한도 KST 오늘(현금 입력과 동일 기준)
  const minTradeDate = retentionMinDate(todayStr);

  useEffect(() => {
    const handler = (e: Event) => {
      const id = (e as CustomEvent).detail?.stockId;
      if (id) {
        setMode("manual");
        setLockedStock(true);
        form.setValue("stockId", id);
        const s = assetData.stocks.find((x) => x.id === id);
        if (s) setFilterCategory(s.category);
      } else {
        setMode("select");
        setLockedStock(false);
      }
      setIsOpen(true);
    };
    window.addEventListener("trigger-add-trade", handler);
    return () => window.removeEventListener("trigger-add-trade", handler);
  }, [form, assetData.stocks]);

  // 검색·고른 새 종목 상태 초기화(진행 중 시세 조회 응답도 버린다)
  const clearSearch = useCallback(() => {
    quoteSeq.current++;
    setSearchOpen(false);
    setQuery("");
    setPickedNew(null);
    setTickerNote(false);
  }, []);

  const resetAndClose = useCallback(() => {
    form.reset();
    setIsOpen(false);
    setMode("select");
    setPriceInKrw(false);
    setFilterCategory("all");
    setLockedStock(false);
    setDupPending(null);
    setSelectedGroupId("");
    setTarget(undefined);
    setLinkValue(LINK_NONE);
    resetLinkFlow();
    rateTouched.current = false;
    setRateAuto(false);
    setAnswered(false);
    clearSearch();
  }, [form, clearSearch, resetLinkFlow]);

  // 원화 계좌·대출 선택 시 빈 체결 환율 칸을 현재 환율로 채워 보여 준다(수정 가능, 연결 안 함으로 돌려도 유지)
  const handleLinkChange = (v: string) => {
    setLinkValue(v);
    const choice = parseLinkValue(v);
    if (!choice || !selectedStock || !isForeign || currentRate <= 0) return;
    const acctCur = linkAccountCurrency(assetData, choice);
    if (acctCur && needsKrwConversion(selectedStock.currency || "KRW", acctCur) && !(form.getValues("exchangeRate")! > 0)) {
      form.setValue("exchangeRate", currentRate, { shouldDirty: true });
    }
  };

  // ── #258 검색으로 처음 사는 종목 고르기 ──
  const [focusTick, setFocusTick] = useState(0);
  useEffect(() => {
    if (focusTick > 0) searchInputRef.current?.focus();
  }, [focusTick]);

  const openSearch = () => {
    setSearchMarket(filterCategory === "foreign" ? "us" : "kr"); // 카테고리 필터가 해외면 해외, 그 밖은 국내
    setQuery("");
    setTickerNote(false);
    setSearchOpen(true);
    setFocusTick((n) => n + 1);
  };

  // 현재가 조회 — 카운터 키는 읽기만(성공해도 지우지 않는다, 주식 추가와 달리 쓰기 금지). 실패해도 저장은 된다(AC-9)
  const fetchPickedQuote = async (picked: PickedTicker) => {
    const seq = ++quoteSeq.current;
    const settle = (quote: { state: "ok" | "fail"; price?: number; baseDate?: string; name?: string }) => {
      if (seq !== quoteSeq.current) return;
      setPickedNew((p) => (p && p.ticker === picked.ticker ? { ...p, quote, ...(quote.name ? { name: quote.name } : {}) } : p));
    };
    const errorCount = parseInt(localStorage.getItem(STORAGE_KEYS.financeApiErrorCount) || "0");
    const normalized = normalizeTicker({ ticker: picked.ticker, category: marketDefaultCategory(picked.market) });
    if (errorCount >= 3 || !normalized || (typeof navigator !== "undefined" && navigator.onLine === false)) return settle({ state: "fail" });
    try {
      const res = await fetch(`/api/finance?type=stock&tickers=${encodeURIComponent(normalized)}`);
      if (!res.ok) return settle({ state: "fail" });
      const data = await res.json();
      const q = data?.[normalized];
      if (q && typeof q.price === "number" && q.price > 0) settle({ state: "ok", price: q.price, baseDate: q.updated_at || undefined, name: resolveQuotedName(q.name, marketDefaultCategory(picked.market)) }); // 직접 추가와 같은 이름 규칙, 실패 시 검색 이름 유지
      else settle({ state: "fail" });
    } catch {
      settle({ state: "fail" });
    }
  };

  const handlePick = (r: TickerSearchResult) => {
    const picked: PickedTicker = { ticker: r.ticker, name: r.name, market: searchMarket, exchange: r.market };
    // AC-4 — 이미 가진 종목이면 새 항목을 만들지 않고 보유 종목 선택으로 전환(필터와 무관하게 전체 보유와 비교)
    const held = findHeldByPicked(stocks, picked);
    if (held.length > 0) {
      const group = Array.from(groupStocksByTicker(stocks).values()).find((g) => g.some((x) => x.id === held[0].id)) ?? [held[0]];
      if (filterCategory !== "all" && !group.every((x) => x.category === filterCategory)) setFilterCategory("all");
      quoteSeq.current++;
      setPickedNew(null);
      setSearchOpen(false);
      setQuery("");
      setTickerNote(true);
      setSelectedGroupId(group[0].id);
      return;
    }
    setTickerNote(false);
    setSelectedGroupId("");
    setSearchOpen(false);
    setQuery("");
    setPickedNew({ ...picked, quote: { state: "loading" } });
    setTarget({ kind: "new", broker: "", category: marketDefaultCategory(picked.market) });
    void fetchPickedQuote(picked);
  };

  const changePicked = () => {
    quoteSeq.current++;
    setPickedNew(null);
    setTarget(undefined);
    setQuery("");
    setSearchOpen(true);
    setFocusTick((n) => n + 1);
  };

  const buildTransaction = (data: TradeFormValues): Transaction => {
    const stock = resolveStock(data.stockId)!;
    // 체결 환율 = 화면의 linkRate와 같은 규칙(칸 값>0 → 현재 환율 → 없음). 0 저장 0건, 국내는 항상 undefined(#311)
    const stockForeign = stock.currency === "USD" || stock.currency === "JPY";
    const stockRate = stock.currency === "USD" ? exchangeRates.USD : stock.currency === "JPY" ? exchangeRates.JPY : 0;
    const exchangeRate = resolveTradeRate({ input: data.exchangeRate, currentRate: stockRate, isForeign: stockForeign });
    // 해외(USD) 원화 입력 시 같은 환율로 달러 환산
    let price = data.price;
    if (stock.currency === "USD" && priceInKrw && exchangeRate) {
      price = Math.round((price / exchangeRate) * 1000) / 1000;
    }
    return {
      id: `tx_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      stockId: data.stockId,
      ticker: stock.ticker || "",
      stockName: stock.name,
      type: data.type,
      quantity: data.quantity,
      price,
      currency: stock.currency || "KRW",
      exchangeRate,
      date: data.date,
      reflected: data.reflected,
      // 반영 식별자는 실제 반영 시점에 부여(빌드 시 부여하면 정합성 가드가 오진)
      reflectedAt: undefined,
      reflectionId: undefined,
      memo: data.memo,
      createdAt: new Date().toISOString(),
    };
  };

  // 실제 반영 직전에만 반영 식별자 부여
  const markReflected = (tx: Transaction): Transaction => ({
    ...tx,
    reflectedAt: new Date().toISOString(),
    reflectionId: `ref_${Date.now()}`,
  });

  // 반영 시 종목에 적용할 포지션 패치 계산
  const buildReflectionPatch = (tx: Transaction, stock: Stock): Partial<Stock> => {
    const pos = getPositionSnapshot(stock);
    // 기준 환율 0(미입력) 보유에 매수 → 기준 환율을 체결 환율로 채운 뒤 계산(희석 방지, #349)
    const preview = applyStockTrade(pos, tx);
    return {
      quantity: preview.quantity,
      averagePrice: preview.avgPrice,
      purchaseExchangeRate: preview.avgExchangeRate || undefined,
      positionSource: "computed",
      positionEffectiveDate: tx.date,
    };
  };

  const onSubmit = (formData: TradeFormValues) => {
    // 신규 칸이 선택된 동안은 항상 반영(같은 증권사·종류로 기존 항목에 붙는 경우 포함)
    const data = isNewSelected ? { ...formData, reflected: true } : formData;
    const stock = resolveStock(data.stockId);
    if (!stock) return;

    const tx = buildTransaction(data);
    // 합계 가드(5.246 #533): 수량×단가(원화 환산)가 금액 상한을 넘으면 저장 차단 — 표시 깨짐·부동소수 정밀도 방지
    if (tradeTotalTooLarge(tx.quantity, tx.price, tx.exchangeRate ?? 1)) {
      form.setError("quantity", { message: "거래 금액이 너무 커요. 수량·단가를 확인해 주세요" });
      return;
    }

    // 신규 자산: 참조할 보유가 없어 항상 반영 — 새 Stock 생성과 거래를 한 번에 저장(중복 검사 대상 없음)
    if (stock.id === NEW_STOCK_ID) {
      const stockId = `stock_${Date.now()}`;
      const finalTx = markReflected({ ...tx, stockId, reflected: true });
      const built: Stock = { ...stock, id: stockId, purchaseDate: finalTx.date, ...buildReflectionPatch(finalTx, stock) };
      // 검색으로 고른 종목은 조회한 현재가(실패하면 체결 단가 + baseDate 비움, AC-9)를 넣는다
      const newStock = pickedNew
        ? withInitialPrice(built, pickedNew.quote.state === "ok" ? { price: pickedNew.quote.price!, baseDate: pickedNew.quote.baseDate } : undefined, finalTx.price)
        : built;
      if (linkEval.state === "error") {
        track("transaction_save", { asset_type: "stock", method: "manual", result: "blocked" });
        return;
      }
      const link = linkEval.state === "ok" ? linkEval.choice : undefined;
      if (addTransactionsBatch([finalTx], [], [newStock], link, linkFlowOpts)) {
        track("transaction_save", { asset_type: "stock", method: "manual", result: "reflected" });
        trackLinkedTrade(link);
        markCategoryRefreshed("stock", { notify: false }); // 맞춘 날(5.238) — 거래 저장도 그 자산군을 맞춘 것으로 센다
        if (pickedNew) trackTradeNewStock(link);
        toast.success(link ? linkSavedToast("buy", link.kind, linkToastExtra) : "매수 거래를 기록했어요");
        resetAndClose();
      }
      return;
    }

    if (data.reflected) {
      const pos = getPositionSnapshot(stock);
      const guard = validateReflection(tx, pos);

      // 보유 초과 매도·중복 반영만 차단. 평단 재계산(manual_override)·과거날짜(backdated)는
      // 하단 인라인 미리보기로 사전 고지하므로 별도 팝업 없이 바로 반영.
      if (guard.level === "restrict") {
        track("transaction_save", { asset_type: "stock", method: "manual", result: "blocked" });
        if (guard.reason === "oversell") {
          form.setError("quantity", {
            message: `보유 수량(${guard.maxQty}주)을 초과합니다`,
          });
        } else if (guard.reason === "already_reflected") {
          toast.error("이미 반영된 거래예요");
        }
        return;
      }
    }

    // 연결 계좌 오류(잔액 부족·초과 상환·대금 0 이하)는 거래 포함 전체 저장 차단 — 오류 문구는 화면에 이미 표시 중
    if (data.reflected && linkEval.state === "error") {
      track("transaction_save", { asset_type: "stock", method: "manual", result: "blocked" });
      return;
    }

    const finalTx = tx.reflected ? markReflected(tx) : tx;

    // 중복 거래(증권사·날짜·수량·가격·유형 동일) 검사 → 확인 다이얼로그
    const dup = findDuplicateTransaction(assetData.transactions || [], "stockId", {
      assetId: tx.stockId, date: tx.date, quantity: tx.quantity, price: tx.price, type: tx.type,
    });
    if (dup) {
      setDupPending({ tx: finalTx, stock });
      return;
    }

    commitTransaction(finalTx, stock);
  };

  // 거래 커밋(반영/미반영 분기) + 토스트 + 닫기
  const commitTransaction = (finalTx: Transaction, stock: Stock) => {
    const link = finalTx.reflected && linkEval.state === "ok" ? linkEval.choice : undefined;
    const ok = finalTx.reflected
      ? addTransactionWithPosition(finalTx, stock.id, buildReflectionPatch(finalTx, stock), link, linkFlowOpts)
      : addTransaction(finalTx);
    if (ok) {
      track("transaction_save", { asset_type: "stock", method: "manual", result: finalTx.reflected ? "reflected" : "unreflected" });
      trackLinkedTrade(link);
      markCategoryRefreshed("stock", { notify: false });
      toast.success(link ? linkSavedToast(finalTx.type, link.kind, linkToastExtra) : finalTx.type === "buy" ? "매수 거래를 기록했어요" : "매도 거래를 기록했어요");
      resetAndClose();
    }
  };

  return (
    <>
      <Dialog open={isOpen} onOpenChange={(open) => { if (!open) resetAndClose(); }}>
        <ModalShell title={mode === "select" ? "거래 입력" : "거래 직접 입력"} className="sm:max-w-md">

          {mode === "select" && (
            <div className="-mx-3 flex flex-col">
              <button
                type="button"
                className="relative flex min-h-16 w-full items-center gap-4 px-4 py-2 text-left hover:bg-accent dark:hover:bg-foreground/[0.07] tap-row"
                data-testid="trade-select-screenshot"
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

          {mode === "manual" && !dupPending && (
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="min-w-0 space-y-4">
              {/* 카테고리 필터 (종목 사전선택 진입 시 숨김) */}
              {!lockedStock && categoryOptions.length > 0 && (
                <FormItem>
                  <FormLabel>카테고리</FormLabel>
                  <Select
                    value={filterCategory}
                    onValueChange={(v) => {
                      setFilterCategory(v);
                      setSelectedGroupId("");
                      setTickerNote(false);
                      // 고른 새 종목은 해제(검색 시장 기본값만 필터를 따른다)
                      if (pickedNew) { clearSearch(); setTarget(undefined); }
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="전체" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">전체</SelectItem>
                      {categoryOptions.map((c) => (
                        <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </FormItem>
              )}

              {/* 종목(티커) 선택 — 상세 진입 시 읽기 전용 요약으로 대체. 매수는 보유 Select 외에 검색으로 처음 사는 종목도 고른다(#258) */}
              {!lockedStock && (
                <FormItem className="gap-0">
                  <FormLabel>종목</FormLabel>
                  {/* 요약·보유 Select·검색 패널은 항상 마운트하고 grid-rows로 접는다(조건부 렌더 시 높이가 튄다). 닫힌 슬롯은 높이·간격 0 */}
                  <CollapseSlot open={!!pickedNew} testId="trade-new-stock-slot">
                  {shownPicked && (
                    <>
                      <div data-testid="trade-new-stock-summary" className={`flex items-center gap-2 py-2 pl-3 pr-2 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 duration-200`}>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold" title={shownPicked.name}>{shownPicked.name}</p>
                          <p className="truncate text-xs tabular-nums text-muted-foreground">{shownPicked.ticker} · {shownPicked.exchange || (shownPicked.market === "us" ? "해외" : "국내")}</p>
                          {shownPicked.quote.state === "loading" && (
                            <p className="flex items-center gap-1 text-xs tabular-nums text-muted-foreground">
                              현재가 확인하는 중 <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden />
                            </p>
                          )}
                          {shownPicked.quote.state === "ok" && (
                            <p className="truncate text-xs tabular-nums text-muted-foreground">
                              현재가 {formatPriceByCurrency(shownPicked.quote.price!, shownPicked.market === "us" ? "USD" : "KRW")}
                            </p>
                          )}
                        </div>
                        <Button type="button" variant="ghost" className="h-10 shrink-0 px-3 text-sm text-muted-foreground" onClick={changePicked}>바꾸기</Button>
                      </div>
                      {shownPicked.quote.state === "fail" && (
                        <p role="status" data-testid="trade-new-stock-price-note" className="mt-2 flex gap-2 text-sm leading-relaxed text-muted-foreground text-pretty break-keep">
                          <Info className="mt-[3px] size-4 shrink-0 text-sky-600 dark:text-sky-400/70" aria-hidden />
                          현재가를 못 가져와서 체결 단가로 먼저 표시해요
                        </p>
                      )}
                    </>
                  )}
                  </CollapseSlot>

                  <CollapseSlot open={showSelect} testId="trade-stock-select-slot">
                  <div className="space-y-2">
                    <Select value={selectedGroupId} onValueChange={(v) => { clearSearch(); setSelectedGroupId(v); }}>
                      <SelectTrigger>
                        <SelectValue placeholder="종목 선택" />
                      </SelectTrigger>
                      <SelectContent>
                        {tickerReps.map((rep) => (
                          <SelectItem key={rep.id} value={rep.id}>
                            {rep.name} {rep.ticker ? `(${rep.ticker})` : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  {tradeType === "buy" && stocks.length > 0 && (
                    <Button type="button" variant="secondary" data-testid="trade-find-other-stock" className="h-10 w-full gap-1.5 rounded-lg text-sm font-medium" onClick={openSearch}>
                      <Search className="size-4" aria-hidden />
                      다른 종목 찾기
                    </Button>
                  )}
                  {tickerNote && target?.kind !== "new" && (
                    <p role="status" data-testid="trade-switched-existing-note" data-reason="ticker" className="text-sm text-muted-foreground break-keep text-pretty">
                      이미 가진 종목이라 보유 종목에서 골랐어요
                    </p>
                  )}

                  </div>
                  </CollapseSlot>

                  {/* 검색 패널 — 보유 0개면 박스 없이 처음부터 열림 */}
                  <CollapseSlot open={showSearchPanel} testId="trade-stock-search">
                      <div className={stocks.length > 0 ? `space-y-3 py-2` : "space-y-3"}>
                        <div data-testid="trade-stock-search-market" data-value={searchMarket}>
                          <InlineSelector
                            value={searchMarket}
                            onChange={(v) => setSearchMarket(v as TickerMarket)}
                            options={[{ value: "kr", label: "국내" }, { value: "us", label: "해외" }]}
                            fullWidth
                            ariaLabel="검색할 시장"
                          />
                        </div>
                        <TickerSearchField
                          market={searchMarket}
                          value={query}
                          onValueChange={setQuery}
                          onSelect={handlePick}
                          resultsMode="inline"
                          inputRef={searchInputRef}
                          inputProps={{ placeholder: "종목명 또는 종목코드", maxLength: 40, "aria-label": "종목명 또는 종목코드" }}
                        />
                        {stocks.length > 0 && (
                          <Button
                            type="button"
                            variant="ghost"
                            data-testid="trade-stock-search-back"
                            className="-mt-1 h-10 justify-start px-1 text-sm text-muted-foreground whitespace-nowrap"
                            onClick={() => { setSearchOpen(false); setQuery(""); }}
                          >
                            보유 종목에서 고르기
                          </Button>
                        )}
                      </div>
                  </CollapseSlot>
                </FormItem>
              )}

              {/* 반영할 자산 항목 직접 선택 — 계좌·타입별 보유 + 신규 자산 등록(매수만) */}
              {!lockedStock && (groupRep || pickedNew) && (
                <FormItem>
                  <FormLabel>자산 항목 *</FormLabel>
                  <StockTargetPicker
                    candidates={pickedNew ? [] : groupCandidates}
                    value={target}
                    onChange={setTarget}
                    allowNew={tradeType === "buy"}
                    defaultCategory={pickedNew ? marketDefaultCategory(pickedNew.market) : groupRep!.category}
                    allowedCategories={pickedNew ? MARKET_CATEGORIES[pickedNew.market] : undefined}
                  />
                  {!target && <p className="text-sm text-muted-foreground">거래를 반영할 자산 항목을 선택하세요.</p>}
                  {target?.kind === "new" && !target.broker && (
                    <p className={`text-sm ${ASSET_THEME.warningText}`}>신규 자산의 증권사를 선택하세요.</p>
                  )}
                  {sameComboStock && (
                    <p role="status" data-testid="trade-switched-existing-note" data-reason="account" className="text-sm text-muted-foreground break-keep text-pretty">
                      같은 증권사·종류의 항목이 있어서 그 항목에 이어서 기록해요
                    </p>
                  )}
                  {form.formState.errors.stockId && (
                    <p className="text-sm text-destructive">{form.formState.errors.stockId.message}</p>
                  )}
                </FormItem>
              )}

              {/* 선택 종목 보유 정보 (사용자 확인용) */}
              {lockedStock && selectedStock && (
                <div className={`flex items-center gap-2 py-2 text-xs`}>
                  <span className={`shrink-0 rounded bg-primary/10 px-1.5 py-0.5 font-medium ${ASSET_THEME.primary.badgeText}`}>
                    {categoryLabel(selectedStock.category)}
                  </span>
                  <span className="font-medium truncate">
                    {selectedStock.name}{selectedStock.ticker ? ` (${selectedStock.ticker})` : ""}
                  </span>
                  {selectedStock.broker && (
                    <span className="text-muted-foreground shrink-0">· {selectedStock.broker}</span>
                  )}
                  <span className="ml-auto text-muted-foreground shrink-0">보유 {selectedStock.quantity}주</span>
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
                      <Button
                        type="button"
                        variant={field.value === "buy" ? "default" : "secondary"}
                        className={field.value === "buy" ? "flex-1 bg-red-500 hover:bg-red-600 text-white" : "flex-1"}
                        onClick={() => field.onChange("buy")}
                      >
                        매수
                      </Button>
                      <Button
                        type="button"
                        variant={field.value === "sell" ? "default" : "secondary"}
                        className={field.value === "sell" ? "flex-1 bg-blue-500 hover:bg-blue-600 text-white" : "flex-1"}
                        onClick={() => field.onChange("sell")}
                      >
                        매도
                      </Button>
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
                      <NumberInput
                        value={field.value}
                        onChange={field.onChange}
                        allowDecimals={isForeign}
                        maxDecimals={isForeign ? 6 : 0}
                        max={QTY_MAX}
                        unit="주"
                        quickButtons={[
                          { label: "1", value: 1 },
                          { label: "5", value: 5 },
                          { label: "10", value: 10 },
                          { label: "50", value: 50 },
                        ]}
                      />
                    </FormControl>
                    {tradeType === "sell" && selectedStock && (
                      <p className="text-sm text-muted-foreground">
                        보유: {selectedStock.quantity}주
                        <button
                          type="button"
                          className="tap-row ml-2 text-primary underline"
                          onClick={() => field.onChange(selectedStock.quantity)}
                        >
                          전량
                        </button>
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
                    <div className="flex items-center justify-between">
                      <FormLabel>
                        체결 단가 {isUsd ? (priceInKrw ? "(원)" : "(USD)") : isForeign ? `(${selectedStock?.currency})` : "(원)"}
                      </FormLabel>
                      {isUsd && (
                        <label className="flex items-center gap-1 text-sm text-muted-foreground cursor-pointer select-none">
                          <Checkbox
                            checked={priceInKrw}
                            onCheckedChange={(v) => setPriceInKrw(!!v)}
                            className="size-3.5"
                          />
                          원화로 입력
                        </label>
                      )}
                    </div>
                    <FormControl>
                      <NumberInput
                        value={field.value}
                        onChange={field.onChange}
                        allowDecimals={isForeign && !(isUsd && priceInKrw)}
                        maxDecimals={isUsd && priceInKrw ? 0 : isUsd ? 3 : isForeign ? 4 : 0}
                        max={isUsd && !priceInKrw ? USD_PRICE_MAX : KRW_PRICE_MAX}
                        unit={isUsd && !priceInKrw ? "달러" : "원"}
                        quickButtons={[]}
                      />
                    </FormControl>
                    {fillPrice !== null && (
                      <p className="text-sm text-muted-foreground">
                        {/* 시각 높이는 줄 그대로, 눌림 영역만 40px(-my-2). 포커스는 단가 칸으로 옮기지 않는다(모바일 키보드 방지) */}
                        <button
                          type="button"
                          data-testid="fill-current-price"
                          aria-label="현재가를 단가에 넣기"
                          className="-mx-1 -my-2 inline-flex min-h-10 items-center px-1 text-primary underline tap tap-btn"
                          onClick={() => field.onChange(fillPrice)}
                        >
                          현재가 넣기
                        </button>
                      </p>
                    )}
                    {isUsd && (
                      <p className="text-sm text-muted-foreground">
                        {priceInKrw
                          ? `KRW — 저장 시 달러로 환산 (÷ ${linkRate ? Math.round(linkRate).toLocaleString() : "..."})`
                          : "USD (소수점 3자리 가능)"}
                      </p>
                    )}
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* 해외주식 환율 */}
              {isForeign && (
                <FormField
                  control={form.control}
                  name="exchangeRate"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        체결 환율 {selectedStock?.currency === "JPY" ? "(원/100¥)" : "(원/$)"}
                      </FormLabel>
                      <FormControl>
                        {/* 빈 값(미수신·지움)은 정수 모드로 두어 `0` 대신 빈 칸+placeholder로 보이게 한다(NumberInput 소수 모드는 0을 `0`으로 표시) */}
                        <NumberInput
                          data-testid="exrate-input"
                          className="tabular-nums"
                          value={field.value ?? 0}
                          onChange={(v) => { rateTouched.current = true; setRateAuto(false); field.onChange(v); }}
                          allowDecimals={(field.value ?? 0) > 0}
                          maxDecimals={2}
                          placeholder={currentRate > 0 ? undefined : "환율을 불러오지 못했어요"}
                          quickButtons={[]}
                        />
                      </FormControl>
                      {rateAuto && (
                        <p data-testid="exrate-auto-help" className="text-sm text-muted-foreground break-keep text-pretty mt-0.5">
                          지금 환율이에요. 체결 때 환율로 고칠 수 있어요
                        </p>
                      )}
                      {!rateAuto && !((field.value ?? 0) > 0) && currentRate > 0 && (
                        <p data-testid="exrate-empty-help" className="text-sm text-muted-foreground break-keep text-pretty mt-0.5">
                          비워 두면 지금 환율로 저장해요
                        </p>
                      )}
                    </FormItem>
                  )}
                />
              )}

              {/* 체결일 */}
              <FormField
                control={form.control}
                name="date"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>체결일</FormLabel>
                    <FormControl>
                      <Input type="date" min={minTradeDate} max={todayStr} {...field} />
                    </FormControl>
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
                    <FormControl>
                      <Textarea
                        placeholder="거래 메모"
                        className="resize-none"
                        rows={2}
                        {...field}
                      />
                    </FormControl>
                  </FormItem>
                )}
              />

              {/* 과거 날짜 질문 — 반영 체크박스 바로 위, 같은 reflected 값을 바꾸는 입구(#311) */}
              {askPast && (
                <PastDateQuestion
                  kind="stock"
                  answered={answered}
                  reflected={reflected}
                  onAnswer={(v) => { setAnswered(true); form.setValue("reflected", v); }}
                />
              )}

              {/* 반영 체크박스 */}
              <FormField
                control={form.control}
                name="reflected"
                render={({ field }) => (
                  <FormItem className={`flex flex-row items-center gap-2 space-y-0 py-2`}>
                    <FormControl>
                      <Checkbox
                        checked={field.value || isNewSelected}
                        onCheckedChange={(v) => { setAnswered(true); field.onChange(v); }}
                        disabled={isNewSelected}
                      />
                    </FormControl>
                    <div className="leading-none">
                      <FormLabel className="text-sm font-medium cursor-pointer">
                        보유 수량에 즉시 반영
                      </FormLabel>
                      <p data-testid="record-only-help" className="text-sm text-muted-foreground mt-0.5 break-keep text-pretty">
                        {isNewSelected
                          ? "신규 자산은 보유 반영 설정과 무관하게 항상 반영됩니다"
                          : "이미 수량에 든 거래면 해제하세요. 기록만 남아요"}
                      </p>
                    </div>
                  </FormItem>
                )}
              />

              {/* 연결 계좌 — 즉시 반영 박스 바로 아래(#103) */}
              {linkTrade && (
                <LinkAccountRow data={assetData} trade={linkTrade} reflected={effReflected} value={linkValue} onChange={handleLinkChange} ev={linkEval} hideResyncWarning={askPast && !answered} flow={linkFlow} />
              )}

              {/* 반영 후 예상 포지션 미리보기 */}
              {reflectionPreview && selectedStock && (
                reflectionPreview.oversell ? (
                  <div className="py-2 text-sm text-destructive font-medium">
                    보유 수량({selectedStock.quantity.toLocaleString()}주)을 초과합니다
                  </div>
                ) : (
                  <PositionChangePreview
                    before={reflectionPreview.before}
                    after={reflectionPreview.after}
                    currency={selectedStock.currency || "KRW"}
                  />
                )
              )}

              <ModalFooter>
                <Button type="submit" variant="brand" disabled={quoteLoading} aria-busy={quoteLoading}>
                  {tradeType === "buy" ? "매수 기록" : "매도 기록"}
                </Button>
                <Button type="button" variant="secondary" onClick={resetAndClose}>
                  취소
                </Button>
              </ModalFooter>
            </form>
          </Form>
          )}

          {/* 중복 거래 확인 — 같은 Dialog 내 인라인(중첩 모달 회피) */}
          {mode === "manual" && dupPending && (
            <div className="space-y-4">
              <div className="py-2 space-y-1 text-sm">
                <p className={`font-medium ${ASSET_THEME.warningText}`}>이미 동일한 거래가 있습니다</p>
                <p className="text-muted-foreground text-sm">증권사·날짜·수량·체결가·유형이 동일한 거래가 이미 기록되어 있습니다.</p>
                <p className="tabular-nums">
                  <span className={`${dupPending.tx.type === "buy" ? ASSET_THEME.profit : ASSET_THEME.loss} font-semibold`}>
                    {dupPending.tx.type === "buy" ? "매수" : "매도"}
                  </span>{" "}
                  {dupPending.tx.date} · {dupPending.tx.quantity}주 · {formatPriceByCurrency(dupPending.tx.price, dupPending.tx.currency)}
                </p>
              </div>
              <ModalFooter>
                <Button type="button" variant="brand" onClick={() => { setDupPending(null); toast.success("기존 거래를 그대로 뒀어요"); resetAndClose(); }}>
                  덮어쓰기 (기존 유지)
                </Button>
                <Button type="button" variant="secondary" onClick={() => { if (dupPending) commitTransaction(dupPending.tx, dupPending.stock); }}>
                  새로 추가
                </Button>
                <Button type="button" variant="secondary" onClick={() => setDupPending(null)}>
                  취소
                </Button>
              </ModalFooter>
            </div>
          )}
        </ModalShell>
      </Dialog>

      {/* 거래 스크린샷 가져오기 */}
      <TradeScreenshotImport
        open={screenshotOpen}
        onOpenChange={setScreenshotOpen}
      />
    </>
  );
}
