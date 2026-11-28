"use client";

import { useState, useRef } from "react";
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
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Cash, AssetData } from "@/types/asset";
import { useAssetData } from "@/contexts/asset-data-context";
import { cashTypes, cashInstitutionGroups } from "@/config/asset-options";
import { formatCurrency } from "@/lib/number-utils";
import { useGeminiUsage } from "@/hooks/use-gemini-usage";
import { keyOfCash, countConflicts, resolveKept, type ConflictMode } from "@/lib/asset/holdings-conflict";
import { markCategoryRefreshed } from "@/lib/asset/asset-refresh-status";
import { ScreenshotFailNotice } from "./screenshot-fail-notice";
import { emptyFailTitle, mapParseErrorTitle, makeScreenshotFail, SCREENSHOT_FAIL_NETWORK, type ScreenshotFail } from "@/lib/asset/screenshot-fail";
import { SCREENSHOT_UPLOAD_NOTICE } from "@/config/security-copy";

type ImportCash = {
  id: string;
  name: string;
  type: Cash["type"];
  balance: number;
  currency: "KRW";
  institution: string;
  description: string;
  selected: boolean;
  institutionMissing: boolean;
};

const CASH_TYPE_OPTIONS = cashTypes.map((t) => ({ value: t.value, label: t.label }));

interface CashScreenshotImportProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** 저장 성공 시 등록 건수와 함께 호출(S-4.29 온보딩 마법사가 단계 완료 판단에 사용) — 옵셔널, 기존 호출부는 영향 없음 */
  onSaved?: (count: number) => void;
  /** "add" = 온보딩 마법사: 실패 박스 [직접 입력]이 항상 추가 폼으로 간다(#99) */
  directInput?: "add";
}

export function CashScreenshotImport({ open: externalOpen, onOpenChange, onSaved, directInput }: CashScreenshotImportProps = {}) {
  const { saveData, assetData } = useAssetData();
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
  const [cashes, setCashes] = useState<ImportCash[]>([]);
  const [isRegistering, setIsRegistering] = useState(false);
  const [conflictMode, setConflictMode] = useState<ConflictMode>("merge");
  const [conflictCount, setConflictCount] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [fail, setFail] = useState<ScreenshotFail | null>(null);

  const reset = () => {
    setFail(null);
    setStep("upload");
    setCashes([]);
    setIsParsing(false);
    setConflictMode("merge");
    setConflictCount(0);
  };

  const handleClose = () => {
    setIsOpen(false);
    reset();
  };

  const handleFileChange = async (file: File) => {
    if (!geminiUsage.canUse()) {
      trackParse("cash", "limit");
      toast.error(`오늘의 AI 인식 한도(${geminiUsage.limit}회)를 모두 사용했습니다. 내일 다시 시도해주세요.`);
      return;
    }

    setFail(null);
    setIsParsing(true);
    setStep("upload");

    const formData = new FormData();
    formData.append("image", file);
    formData.append("assetType", "cash");

    try {
      const res = await fetch("/api/parse-screenshot", { method: "POST", body: formData });
      const data = await res.json().catch(() => (res.ok ? null : {}));

      if (!res.ok) {
        trackParse("cash", "fail");
        setFail(makeScreenshotFail("error", mapParseErrorTitle(res.status, data?.error)));
        return;
      }

      if (!data.cashes || data.cashes.length === 0) {
        trackParse("cash", "empty");
        setFail(makeScreenshotFail("empty", emptyFailTitle("cash")));
        return;
      }

      geminiUsage.increment("cash");
      trackParse("cash", "success");

      const importCashes: ImportCash[] = data.cashes.map(
        (s: Omit<ImportCash, "selected" | "institutionMissing">) => ({
          ...s,
          selected: true,
          institutionMissing: !s.institution,
        })
      );

      setCashes(importCashes);
      const conflicts = countConflicts(assetData.cash, importCashes, keyOfCash);
      if (conflicts > 0) {
        setConflictCount(conflicts);
        setStep("conflict");
      } else {
        setStep("preview");
      }
    } catch {
      trackParse("cash", "fail");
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
    setCashes((prev) => prev.map((c) => (c.id === id ? { ...c, selected: !c.selected } : c)));

  const toggleAll = () => {
    const allSelected = cashes.every((c) => c.selected);
    setCashes((prev) => prev.map((c) => ({ ...c, selected: !allSelected })));
  };

  const updateType = (id: string, type: Cash["type"]) =>
    setCashes((prev) => prev.map((c) => (c.id === id ? { ...c, type } : c)));

  const updateInstitution = (id: string, institution: string) =>
    setCashes((prev) => prev.map((c) => (c.id === id ? { ...c, institution, institutionMissing: false } : c)));

  const handleRegister = () => {
    const selected = cashes.filter((c) => c.selected);
    if (selected.length === 0) {
      toast.error("등록할 항목을 선택해주세요.");
      return;
    }
    const missingInstitution = selected.filter((c) => !c.institution.trim());
    if (missingInstitution.length > 0) {
      toast.error(`금융기관을 입력해주세요: ${missingInstitution.map((c) => c.name).join(", ")}`);
      return;
    }

    setIsRegistering(true);

    const registered = selected.map(({ selected: _, institutionMissing: __, ...c }, idx) => ({
      ...c,
      id: `cash_import_${Date.now()}_${idx}`,
    }));
    const importedKeys = new Set(registered.map(keyOfCash));
    const kept = resolveKept(assetData.cash, importedKeys, conflictMode, keyOfCash);
    const newCashes: Cash[] = [...kept, ...registered];

    const newData: AssetData = { ...assetData, cash: newCashes };
    const success = saveData(newData);

    setIsRegistering(false);

    if (success) {
      toast.success(`${selected.length}개 항목이 등록되었습니다.`);
      markCategoryRefreshed("cash");
      trackAssetSave({ asset_type: "cash", method: "screenshot", result: "create" }, countAssets(assetData));
      onSaved?.(selected.length);
      handleClose();
    } else {
      toast.error("등록에 실패했습니다.");
    }
  };

  const selectedCount = cashes.filter((c) => c.selected).length;
  const hasInstitutionError = cashes.some((c) => c.selected && !c.institution.trim());
  const allSelected = cashes.length > 0 && cashes.every((c) => c.selected);
  const remaining = geminiUsage.remaining();

  const getTypeLabel = (value: string) => CASH_TYPE_OPTIONS.find((t) => t.value === value)?.label ?? value;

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
          <DialogTitle>스크린샷으로 가져오기 — 현금성 자산</DialogTitle>
          <DialogDescription>
            <span className="text-foreground">은행 앱의 계좌목록 또는 예·적금 화면을 선택하세요.</span>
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
                assetType="cash"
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
                    <p className="text-sm text-muted-foreground">AI가 계좌를 인식하는 중...</p>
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
                <li><span className="text-foreground">계좌 유형</span>(입출금·예금·적금 등)은 미리보기에서 변경할 수 있습니다.</li>
                <li>대출 계좌가 포함된 경우 자동으로 제외됩니다. 대출은 별도로 등록해주세요.</li>
                <li>통화는 원화(KRW)로 고정됩니다. 외화 계좌는 직접 입력해주세요.</li>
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
                기존 보유 계좌와 <span className="font-semibold">{conflictCount}개</span> 이름·기관이 같습니다.
                동일 계좌가 맞는지 미리보기에서 확인 후 처리 방식을 선택해주세요.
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
                          ? "이름·기관이 같은 계좌를 스크린샷 기준으로 교체하고, 나머지 기존 계좌는 유지합니다."
                          : "기존 계좌를 모두 삭제하고 스크린샷 계좌로 대체합니다."}
                      </p>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Step 3: 미리보기 */}
        {step === "preview" && cashes.length > 0 && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <button
                type="button"
                className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
                onClick={toggleAll}
              >
                {allSelected ? <CheckSquare className="size-4 text-primary" /> : <Square className="size-4" />}
                전체 선택 ({selectedCount}/{cashes.length})
              </button>
              <Button variant="ghost" size="sm" className="h-7 text-sm" onClick={reset}>
                <X className="size-3 mr-1" /> 다시 업로드
              </Button>
            </div>

            <div className="space-y-2 max-h-[45vh] overflow-y-auto pr-1">
              {cashes.map((item) => (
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
                        <Badge variant="outline" className="text-2xs">{getTypeLabel(item.type)}</Badge>
                        {item.institution && (
                          <span className="text-sm text-muted-foreground">{item.institution}</span>
                        )}
                        {conflictMode === "merge" && assetData.cash.some((c) => keyOfCash(c) === keyOfCash(item)) && (
                          <Badge variant="outline" className="text-2xs text-primary border-primary/30">교체</Badge>
                        )}
                      </div>

                      <div className="flex items-center gap-4 text-sm text-muted-foreground">
                        <span>잔액 <span className="font-semibold text-foreground">{formatCurrency(item.balance)}</span></span>
                      </div>

                      <div className="flex items-center gap-2 flex-wrap">
                        <Select
                          value={item.type}
                          onValueChange={(v) => updateType(item.id, v as Cash["type"])}
                        >
                          <SelectTrigger className="h-7 w-36 text-sm">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {CASH_TYPE_OPTIONS.map((opt) => (
                              <SelectItem key={opt.value} value={opt.value} className="text-sm">{opt.label}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>

                        <div className="flex items-center gap-1">
                          <Select
                            value={item.institution || "__none__"}
                            onValueChange={(v) => updateInstitution(item.id, v === "__none__" ? "" : v)}
                          >
                            <SelectTrigger className={`h-7 w-fit min-w-36 max-w-full text-sm ${!item.institution.trim() ? "border-destructive focus-visible:ring-destructive" : ""}`}>
                              <SelectValue placeholder="금융기관 *" />
                            </SelectTrigger>
                            <SelectContent>
                              {cashInstitutionGroups.map((group) => (
                                <SelectGroup key={group.group}>
                                  <SelectLabel className="text-sm">{group.group}</SelectLabel>
                                  {group.items.map((name) => (
                                    <SelectItem key={name} value={name} className="text-sm">{name}</SelectItem>
                                  ))}
                                </SelectGroup>
                              ))}
                            </SelectContent>
                          </Select>
                          {!item.institution.trim() && (
                            <span className="text-2xs text-destructive whitespace-nowrap">필수</span>
                          )}
                        </div>
                      </div>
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
            <Button variant="brand" onClick={handleRegister} disabled={isRegistering || selectedCount === 0 || hasInstitutionError}>
              {isRegistering ? <><Loader2 className="size-4 animate-spin mr-2" />등록 중...</> : `${selectedCount}개 항목 등록`}
            </Button>
          )}
          <Button variant="secondary" onClick={handleClose}>취소</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
