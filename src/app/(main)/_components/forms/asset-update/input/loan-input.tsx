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
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Loan, loanSchema } from "@/types/asset";
import { useAssetData } from "@/contexts/asset-data-context";
import { financialInstitutions, securitiesFirms, loanTypes, quickButtonPresets } from "@/config/asset-options";
import { LoanScreenshotImport } from "../screenshot/loan-screenshot-import";
import { MAIN_PALETTE } from "@/config/theme";
import { BalanceResyncDialog } from "../balance-resync-dialog";
import { todayKst } from "@/lib/tax-utils";

// 대출 종류별 빠른 입력 버튼
const getQuickButtonsByType = (type: string) => {
  if (type === "mortgage-home") return [...quickButtonPresets.loanMortgage];
  return [...quickButtonPresets.loanDefault];
};

interface LoanFormProps {
  editData?: Loan;
  onClose: () => void;
}

function LoanForm({ editData, onClose }: LoanFormProps) {
  const { addLoan, updateLoan, assetData } = useAssetData();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [selectedType, setSelectedType] = useState<Loan["type"]>(editData?.type || "credit");

  const getNamePlaceholder = () => {
    if (selectedType === "credit") return "예: 신한은행 직장인 신용대출";
    if (selectedType === "minus") return "예: KB국민은행 마이너스통장";
    if (selectedType === "mortgage-home") return "예: 우리은행 아파트 담보대출";
    if (selectedType === "mortgage-stock") return "예: 미래에셋 삼성전자 주식담보";
    if (selectedType === "mortgage-insurance") return "예: 삼성생명 종신보험 약관대출";
    if (selectedType === "mortgage-deposit") return "예: 하나은행 정기예금 담보대출";
    if (selectedType === "mortgage-other") return "예: 기타 담보대출";
    return "대출명 입력";
  };

  const getBalanceDescription = () => {
    if (selectedType === "minus") return "원 (현재 사용 중인 잔액)";
    if (selectedType === "mortgage-home") return "원 (현재 남은 대출 잔액)";
    return "원 (현재 잔액)";
  };

  const getDescriptionPlaceholder = () => {
    if (selectedType === "credit") return "예: 변동금리, 매월 원리금 균등 상환";
    if (selectedType === "minus") return "예: 한도 5,000만원, 수시 입출금";
    if (selectedType === "mortgage-home") return "예: 30년 만기, 혼합금리 5년 고정";
    if (selectedType === "mortgage-stock") return "예: 담보유지비율 140%, 반기 연장";
    return "추가 정보 입력...";
  };

  const form = useForm<Loan>({
    resolver: zodResolver(loanSchema),
    defaultValues: editData || {
      id: "",
      type: "credit",
      name: "",
      balance: 0,
      interestRate: 0,
      startDate: todayKst(),
      endDate: "",
      institution: "",
      description: "",
      linkedRealEstateId: "",
      linkedCashId: "",
      linkedStockId: "",
    },
  });

  const onSubmit = async (data: Loan) => {
    const today = kstTodayString();
    if (isBeyondEntryMax(data.startDate, today, editData?.startDate)) {
      form.setError("startDate", { message: FUTURE_DATE_MESSAGE });
      return;
    }
    // 신규 등록은 잔액 0(완납)으로 시작할 수 없다 — 완납은 상환 거래내역으로만 도달(S-4.24).
    // 수정(editData)은 잔액 0 허용(상환 반영 등으로 정상 도달 가능).
    if (!editData && data.balance <= 0) {
      form.setError("balance", { message: "현재 잔액을 입력해주세요" });
      return;
    }
    setIsSubmitting(true);
    try {
      if (editData) {
        const success = updateLoan(editData.id, data);
        if (success) {
          markCategoryRefreshed("loan");
          trackAssetSave({ asset_type: "loan", method: "manual", result: "update" }, countAssets(assetData));
          toast.success("대출 정보가 수정되었습니다.");
          onClose();
        } else {
          toast.error("저장에 실패했습니다.");
        }
      } else {
        const newData = {
          ...data,
          id: `loan_${Date.now()}`,
        };
        const success = addLoan(newData);
        if (success) {
          markCategoryRefreshed("loan");
          trackAssetSave({ asset_type: "loan", method: "manual", result: "create" }, countAssets(assetData));
          toast.success("대출이 추가되었습니다.");
          onClose();
        } else {
          toast.error("저장에 실패했습니다.");
        }
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Form {...form}>
      <form noValidate onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
        <FormField
          control={form.control}
          name="type"
          render={({ field }) => (
            <FormItem>
              <FormLabel>대출 종류</FormLabel>
              <Select
                onValueChange={(value) => {
                  field.onChange(value);
                  setSelectedType(value as Loan["type"]);
                }}
                defaultValue={field.value}
              >
                <FormControl>
                  <SelectTrigger>
                    <SelectValue placeholder="대출 종류 선택" />
                  </SelectTrigger>
                </FormControl>
                <SelectContent>
                  {loanTypes.map((type) => (
                    <SelectItem key={type.value} value={type.value}>
                      {type.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="name"
          render={({ field }) => (
            <FormItem>
              <FormLabel>대출명 *</FormLabel>
              <FormControl>
                <Input placeholder={getNamePlaceholder()} {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="institution"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{selectedType === "mortgage-stock" ? "증권사" : "금융기관"}</FormLabel>
              <Select onValueChange={field.onChange} defaultValue={field.value}>
                <FormControl>
                  <SelectTrigger>
                    <SelectValue placeholder={selectedType === "mortgage-stock" ? "증권사 선택" : "금융기관 선택"} />
                  </SelectTrigger>
                </FormControl>
                <SelectContent>
                  {(selectedType === "mortgage-stock" ? securitiesFirms : financialInstitutions).map((group) => (
                    <SelectGroup key={group.group}>
                      <SelectLabel>{group.group}</SelectLabel>
                      {group.items.map((item) => (
                        <SelectItem key={item} value={item}>{item}</SelectItem>
                      ))}
                    </SelectGroup>
                  ))}
                </SelectContent>
              </Select>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="balance"
          render={({ field }) => (
            <FormItem>
              <FormLabel style={{ color: "var(--accent-teal)" }}>현재 잔액 *</FormLabel>
              <FormControl>
                <NumberInput
                  value={field.value}
                  onChange={field.onChange}
                  placeholder="0"
                  maxLength={15}
                  quickButtons={getQuickButtonsByType(selectedType)}
                />
              </FormControl>
              <FormDescription>{getBalanceDescription()}</FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="interestRate"
          render={({ field }) => (
            <FormItem>
              <FormLabel style={{ color: "var(--accent-teal)" }}>금리 *</FormLabel>
              <FormControl>
                <Input
                  type="number"
                  step="0.01"
                  placeholder="3.5"
                  maxLength={5}
                  value={field.value || ""}
                  onChange={(e) => field.onChange(parseFloat(e.target.value.slice(0, 5)) || 0)}
                />
              </FormControl>
              <FormDescription>% (연이율)</FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />

        <div className="grid grid-cols-2 gap-4">
          <FormField
            control={form.control}
            name="startDate"
            render={({ field }) => (
              <FormItem className="min-w-0">
                <FormLabel>대출일 *</FormLabel>
                <FormControl>
                  <Input type="date" max={maxEntryDate(kstTodayString(), editData?.startDate)} className="w-full text-sm" {...field} />
                </FormControl>
                {isExistingFutureDate(editData?.startDate, kstTodayString()) && <FormDescription className="text-pretty break-keep">{FUTURE_DATE_MESSAGE}</FormDescription>}
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="endDate"
            render={({ field }) => (
              <FormItem className="min-w-0">
                <FormLabel>만기일</FormLabel>
                <FormControl>
                  <Input type="date" className="w-full text-sm" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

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

        {selectedType === "mortgage-stock" && assetData.stocks.length > 0 && (
          <FormField
            control={form.control}
            name="linkedStockId"
            render={({ field }) => (
              <FormItem>
                <FormLabel>연계 주식</FormLabel>
                <Select onValueChange={field.onChange} defaultValue={field.value}>
                  <FormControl>
                    <SelectTrigger>
                      <SelectValue placeholder="연계 주식 선택 (선택사항)" />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    {assetData.stocks.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}{s.ticker ? ` (${s.ticker})` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
        )}

        {selectedType === "mortgage-deposit" && assetData.cash.filter((c) => c.type === "deposit").length > 0 && (
          <FormField
            control={form.control}
            name="linkedCashId"
            render={({ field }) => (
              <FormItem>
                <FormLabel>연계 예금</FormLabel>
                <Select onValueChange={field.onChange} defaultValue={field.value}>
                  <FormControl>
                    <SelectTrigger>
                      <SelectValue placeholder="연계 예금 선택 (선택사항)" />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    {assetData.cash
                      .filter((c) => c.type === "deposit")
                      .map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name}{c.institution ? ` (${c.institution})` : ""}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
        )}

        {/* 종류 무관하게 노출 — 신용·마이너스대출로 부동산을 산 경우에도 연결할 수 있어야 한다.
            담보대출에만 열어두면 그런 대출이 영원히 "투자 레버리지"로 분류돼
            자산 성적표의 레버리지 이자·대출비율이 부풀려진다(부동산 수익은 측정 불가라 비교 제외 대상). */}
        {assetData.realEstate.length > 0 && (
          <FormField
            control={form.control}
            name="linkedRealEstateId"
            render={({ field }) => (
              <FormItem>
                <FormLabel>연계 부동산</FormLabel>
                <Select onValueChange={field.onChange} defaultValue={field.value}>
                  <FormControl>
                    <SelectTrigger>
                      <SelectValue placeholder="연계 부동산 선택 (선택사항)" />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    {assetData.realEstate.map((re) => (
                      <SelectItem key={re.id} value={re.id}>
                        {re.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormDescription>
                  부동산을 사려고 받은 대출이면 연결해 주세요. 종류가 신용·마이너스대출이어도 연결하면 자산 성적표의 <span className="font-semibold text-foreground">레버리지 비교에서 제외</span>됩니다.
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
        )}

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

export function LoanInput() {
  const { assetData } = useAssetData();
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const returnFocus = useReturnFocusOnClose(isDialogOpen); // FAB 시트 경유로 열렸다면 닫힘 후 FAB로 복귀(#118)
  const [editingItem, setEditingItem] = useState<Loan | undefined>();
  const [isScreenshotOpen, setIsScreenshotOpen] = useState(false);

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
    window.addEventListener("trigger-add-loan", handler);
    return () => window.removeEventListener("trigger-add-loan", handler);
  }, []);

  useEffect(() => {
    const handler = (e: Event) => {
      const id = (e as CustomEvent).detail?.id;
      if (!id) return;
      const item = assetData.loans.find((l) => l.id === id);
      if (item) { setEditingItem(item); setIsDialogOpen(true); }
    };
    window.addEventListener("trigger-edit-loan", handler);
    return () => window.removeEventListener("trigger-edit-loan", handler);
  }, [assetData.loans]);

  const handleDialogClose = () => {
    setIsDialogOpen(false);
    setEditingItem(undefined);
  };

  return (
    <>
      <LoanScreenshotImport open={isScreenshotOpen} onOpenChange={setIsScreenshotOpen} />
      <BalanceResyncDialog category="loan" />
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent onCloseAutoFocus={returnFocus} className="max-h-[90vh] overflow-y-auto overflow-x-hidden overscroll-contain touch-pan-y">
          <DialogHeader>
            <DialogTitle>{editingItem ? "대출 수정" : "대출 추가"}</DialogTitle>
            <DialogDescription>대출 정보를 입력하세요.</DialogDescription>
          </DialogHeader>
          <LoanForm editData={editingItem} onClose={handleDialogClose} />
        </DialogContent>
      </Dialog>
    </>
  );
}
