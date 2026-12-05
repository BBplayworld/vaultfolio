"use client";

import { useReturnFocusOnClose } from "@/lib/restore-focus";
import { markCategoryRefreshed } from "@/lib/asset/asset-refresh-status";
import { useState, useEffect } from "react";
import { countAssets, trackAssetSave } from "@/lib/analytics/ga";
import { useForm } from "react-hook-form";
import { FUTURE_DATE_MESSAGE, isBeyondEntryMax, isExistingFutureDate, kstTodayString, maxEntryDate } from "@/lib/asset/import-inherit";
import { zodResolver } from "@hookform/resolvers/zod";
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
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { NumberInput } from "@/components/ui/number-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Crypto, cryptoSchema } from "@/types/asset";
import { useAssetData } from "@/contexts/asset-data-context";
import { cryptoExchanges as exchanges, popularCryptos } from "@/config/asset-options";
import { CryptoScreenshotImport } from "../screenshot/crypto-screenshot-import";
import { HoldingsResyncDialog } from "../screenshot/holdings-resync-dialog";
import { MAIN_PALETTE } from "@/config/theme";
import { todayKst } from "@/lib/tax-utils";

interface CryptoFormProps {
  editData?: Crypto;
  onClose: () => void;
}

function CryptoForm({ editData, onClose }: CryptoFormProps) {
  const { addCrypto, updateCrypto, assetData } = useAssetData();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [selectedCrypto, setSelectedCrypto] = useState<string>(editData?.symbol || "");

  const form = useForm<Crypto>({
    resolver: zodResolver(cryptoSchema),
    defaultValues: editData || {
      id: "",
      name: "",
      symbol: "",
      quantity: 0,
      averagePrice: 0,
      currentPrice: 0,
      purchaseDate: todayKst(),
      exchange: "",
      description: "",
    },
  });

  const getQuantityDescription = () => {
    if (selectedCrypto === "BTC") return "BTC (소수점 8자리 가능, 예: 0.00123456)";
    if (selectedCrypto === "ETH") return "ETH (소수점 8자리 가능, 예: 0.5)";
    if (selectedCrypto === "other" || !selectedCrypto) return "수량 (소수점 입력 가능)";
    return `${selectedCrypto} (소수점 입력 가능)`;
  };

  const getAvgPricePlaceholder = () => {
    if (selectedCrypto === "BTC") return "예: 130000000";
    if (selectedCrypto === "ETH") return "예: 4000000";
    if (selectedCrypto === "XRP") return "예: 3500";
    if (selectedCrypto === "SOL") return "예: 250000";
    return "0";
  };

  const getDescriptionPlaceholder = () => {
    if (selectedCrypto === "BTC") return "예: 장기 보유, 콜드월렛 보관";
    if (selectedCrypto === "ETH") return "예: 스테이킹 포함, 레저 보관";
    return "추가 정보 입력 (보관 방법, 메모 등)...";
  };

  const handleCryptoSelect = (symbol: string) => {
    setSelectedCrypto(symbol);
    const crypto = popularCryptos.find(c => c.symbol === symbol);
    if (crypto && crypto.symbol !== "other") {
      form.setValue("symbol", crypto.symbol);
      form.setValue("name", crypto.name);
    } else {
      form.setValue("symbol", "");
      form.setValue("name", "");
    }
  };

  const onSubmit = async (data: Crypto) => {
    const today = kstTodayString();
    if (isBeyondEntryMax(data.purchaseDate, today, editData?.purchaseDate)) {
      form.setError("purchaseDate", { message: FUTURE_DATE_MESSAGE });
      return;
    }
    setIsSubmitting(true);
    try {
      if (editData) {
        const success = updateCrypto(editData.id, data);
        if (success) {
          markCategoryRefreshed("crypto");
          trackAssetSave({ asset_type: "crypto", method: "manual", result: "update" }, countAssets(assetData));
          toast.success("암호화폐 정보가 수정되었습니다.");
          onClose();
        } else {
          toast.error("저장에 실패했습니다.");
        }
      } else {
        const newData = {
          ...data,
          id: `crypto_${Date.now()}`,
        };
        const success = addCrypto(newData);
        if (success) {
          markCategoryRefreshed("crypto");
          trackAssetSave({ asset_type: "crypto", method: "manual", result: "create" }, countAssets(assetData));
          toast.success("암호화폐 정보가 추가되었습니다.");
          onClose();
        } else {
          toast.error("저장에 실패했습니다.");
        }
      }
    } catch (error) {
      toast.error("오류가 발생했습니다.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Form {...form}>
      <form noValidate onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
        <FormField
          control={form.control}
          name="symbol"
          render={() => (
            <FormItem>
              <FormLabel>암호화폐 선택 *</FormLabel>
              <Select
                onValueChange={(value) => {
                  handleCryptoSelect(value);
                }}
                defaultValue={selectedCrypto || ""}
              >
                <FormControl>
                  <SelectTrigger>
                    <SelectValue placeholder="암호화폐 선택" />
                  </SelectTrigger>
                </FormControl>
                <SelectContent>
                  {popularCryptos.map((crypto) => (
                    <SelectItem key={crypto.symbol} value={crypto.symbol}>
                      {crypto.symbol === "other" ? crypto.name : `${crypto.name} (${crypto.symbol})`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FormMessage />
            </FormItem>
          )}
        />

        {selectedCrypto === "other" && (
          <>
            <FormField
              control={form.control}
              name="symbol"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>심볼 *</FormLabel>
                  <FormControl>
                    <Input placeholder="예: BTC" {...field} />
                  </FormControl>
                  <FormDescription>암호화폐 심볼 (예: BTC, ETH, XRP)</FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>암호화폐명 *</FormLabel>
                  <FormControl>
                    <Input placeholder="예: 비트암호화폐" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </>
        )}

        <FormField
          control={form.control}
          name="exchange"
          render={({ field }) => (
            <FormItem>
              <FormLabel>거래소</FormLabel>
              <Select onValueChange={field.onChange} defaultValue={field.value || ""}>
                <FormControl>
                  <SelectTrigger>
                    <SelectValue placeholder="거래소 선택" />
                  </SelectTrigger>
                </FormControl>
                <SelectContent>
                  {exchanges.map((exchange) => (
                    <SelectItem key={exchange.value} value={exchange.label}>
                      {exchange.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FormMessage />
            </FormItem>
          )}
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <FormField
            control={form.control}
            name="quantity"
            render={({ field }) => (
              <FormItem className="min-w-0">
                <FormLabel style={{ color: "var(--accent-teal)" }}>수량 *</FormLabel>
                <FormControl>
                  <NumberInput
                    value={field.value}
                    onChange={field.onChange}
                    placeholder="0"
                    maxLength={18}
                    quickButtons={[]}
                    allowDecimals={true}
                    maxDecimals={10}
                  />
                </FormControl>
                <FormDescription>{getQuantityDescription()}</FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="averagePrice"
            render={({ field }) => (
              <FormItem className="min-w-0">
                <FormLabel style={{ color: "var(--accent-teal)" }}>평균단가 *</FormLabel>
                <FormControl>
                  <NumberInput
                    value={field.value}
                    onChange={field.onChange}
                    placeholder={getAvgPricePlaceholder()}
                    maxLength={15}
                    quickButtons={[]}
                  />
                </FormControl>
                <FormDescription>원</FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        <FormField
          control={form.control}
          name="currentPrice"
          render={({ field }) => (
            <FormItem>
              <FormLabel>현재가 *</FormLabel>
              <FormControl>
                <NumberInput
                  value={field.value}
                  onChange={field.onChange}
                  placeholder="0"
                  maxLength={15}
                  quickButtons={[]}
                />
              </FormControl>
              <FormDescription>원</FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="purchaseDate"
          render={({ field }) => (
            <FormItem>
              <FormLabel>매수일 *</FormLabel>
              <FormControl>
                <Input type="date" max={maxEntryDate(kstTodayString(), editData?.purchaseDate)} className="w-full text-sm" {...field} />
              </FormControl>
              {isExistingFutureDate(editData?.purchaseDate, kstTodayString()) && <FormDescription className="text-pretty break-keep">{FUTURE_DATE_MESSAGE}</FormDescription>}
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="description"
          render={({ field }) => (
            <FormItem>
              <FormLabel>설명</FormLabel>
              <FormControl>
                <Textarea placeholder={getDescriptionPlaceholder()} {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <DialogFooter className="flex flex-col gap-2 sm:flex-row sm:justify-end">
          <Button type="submit"
            variant="brand"
            disabled={isSubmitting}>
            {isSubmitting ? "저장 중..." : editData ? "수정" : "추가"}
          </Button>
          <Button type="button" variant="secondary" onClick={onClose}>
            취소
          </Button>
        </DialogFooter>
      </form>
    </Form>
  );
}

export function CryptoInput() {
  const { assetData } = useAssetData();
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const returnFocus = useReturnFocusOnClose(isDialogOpen); // FAB 시트 경유로 열렸다면 닫힘 후 FAB로 복귀(#118)
  const [editingItem, setEditingItem] = useState<Crypto | undefined>();
  const [isScreenshotOpen, setIsScreenshotOpen] = useState(false);
  // 보유 현황 맞추기 분기(#91): 스크린샷 대화상자를 열 때 코인 보유 ≥1건이면 새 대화상자, 아니면 기존 첫 등록. 열 때 1회 고정
  const [useResync, setUseResync] = useState(false);
  const [wasScreenshotOpen, setWasScreenshotOpen] = useState(false);
  if (isScreenshotOpen !== wasScreenshotOpen) {
    setWasScreenshotOpen(isScreenshotOpen);
    if (isScreenshotOpen) setUseResync(assetData.crypto.length > 0);
  }

  useEffect(() => {
    const handler = (e: Event) => {
      const mode = (e as CustomEvent).detail?.mode;
      setEditingItem(undefined);
      if (mode === "screenshot") {
        setIsScreenshotOpen(true);
      } else {
        setIsDialogOpen(true);
      }
    };
    window.addEventListener("trigger-add-crypto", handler);
    return () => window.removeEventListener("trigger-add-crypto", handler);
  }, []);

  useEffect(() => {
    const handler = (e: Event) => {
      const id = (e as CustomEvent).detail?.id;
      const item = assetData.crypto.find((c) => c.id === id);
      if (item) { setEditingItem(item); setIsDialogOpen(true); }
    };
    window.addEventListener("trigger-edit-crypto", handler);
    return () => window.removeEventListener("trigger-edit-crypto", handler);
  }, [assetData.crypto]);

  const handleDialogClose = () => {
    setIsDialogOpen(false);
    setEditingItem(undefined);
  };

  return (
    <>
      {useResync ? (
        <HoldingsResyncDialog kind="crypto" open={isScreenshotOpen} onOpenChange={setIsScreenshotOpen} />
      ) : (
        <CryptoScreenshotImport open={isScreenshotOpen} onOpenChange={setIsScreenshotOpen} />
      )}
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent onCloseAutoFocus={returnFocus} className="max-h-[90vh] overflow-y-auto overflow-x-hidden overscroll-contain touch-pan-y">
          <DialogHeader>
            <DialogTitle>{editingItem ? "암호화폐 수정" : "암호화폐 추가"}</DialogTitle>
            <DialogDescription>
              {editingItem ? "암호화폐 정보를 수정합니다." : "새로운 암호화폐 자산을 추가합니다."}
            </DialogDescription>
          </DialogHeader>
          <CryptoForm editData={editingItem} onClose={handleDialogClose} />
        </DialogContent>
      </Dialog>
    </>
  );
}
