"use client";

import { forwardRef, useState, useEffect, useId } from "react";
import { AlertCircle } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { formatNumberWithCommas, parseNumberFromCommas } from "@/lib/number-utils";
import { cn } from "@/lib/utils";
import { guardMessage, guardNumberInput, type GuardOptions } from "@/lib/number-input-guard";

/**
 * NumberInput을 쓰지 않는 개별 입력칸(잔액 맞추기·상세 주식 일괄 편집·보유 현황 맞추기)용 — 같은 판정 함수 + 칸별 안내 문구.
 * guard()는 통과하면 콤마를 뺀 문자열, 거부하면 null(직전 값 유지)과 안내를 돌려준다.
 */
export function useGuardHints() {
  const [hints, setHints] = useState<Record<string, string | null>>({});
  const guard = (key: string, raw: string, prev: string, opts: GuardOptions, unit?: string): string | null => {
    const g = guardNumberInput(raw, prev, opts);
    setHints((h) => (h[key] === (g.ok ? null : guardMessage(g, unit)) ? h : { ...h, [key]: g.ok ? null : guardMessage(g, unit) }));
    return g.ok ? g.text.replace(/,/g, "") : null;
  };
  const clear = (key: string) => setHints((h) => (h[key] ? { ...h, [key]: null } : h));
  return { hints, guard, clear };
}

interface NumberInputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "onChange" | "value"> {
  value?: number;
  onChange?: (value: number) => void;
  quickButtons?: { label: string; value: number }[];
  allowDecimals?: boolean; // 소숫점 허용 여부
  maxDecimals?: number; // 허용할 최대 소숫점 자리수
  allowNegative?: boolean; // 음수 허용(맨 앞 `-` 1개) — 기본 off, opt-in 폼에서만(소수 모드도 동일, 5.246)
  max?: number; // 값 상한(5.246) — 넘는 입력은 거부하고 안내. 이미 저장된 더 큰 값을 줄이는 변경은 허용
  unit?: string; // 상한 안내 단위(주·개·원·달러)
}

/** 입력 거부 안내 접힘 행(5.246 #533) — 레이아웃 점프 0, aria-live. 잔액 맞추기 등 별도 입력도 같은 컴포넌트를 쓴다 */
export function NumberInputHint({ id, message }: { id: string; message: string | null }) {
  return (
    <div className={`grid motion-safe:transition-[grid-template-rows] motion-safe:duration-200 ${message ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
      <div className="overflow-hidden" aria-live="polite">
        {message && (
          <p id={id} data-testid="number-input-hint" className="mt-1 flex items-start gap-1.5 text-sm break-keep text-destructive">
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>{message}</span>
          </p>
        )}
      </div>
    </div>
  );
}

export const NumberInput = forwardRef<HTMLInputElement, NumberInputProps>(
  ({ value = 0, onChange, quickButtons, allowDecimals = false, maxDecimals, allowNegative = false, max, unit, className, ...props }, ref) => {
    const [displayValue, setDisplayValue] = useState("");
    const [hint, setHint] = useState<string | null>(null);
    const hintId = useId();

    useEffect(() => {
      if (allowDecimals && value !== undefined) {
        // 소수점 값은 그대로 표시 (최대 12자리)
        // maxDecimals가 있으면 해당 자리수만큼만 표시
        if (maxDecimals !== undefined) {
          const parts = value.toString().split('.');
          if (parts.length === 2 && parts[1].length > maxDecimals) {
            setDisplayValue(value.toFixed(maxDecimals));
          } else {
            setDisplayValue(value.toString());
          }
        } else {
          setDisplayValue(value.toString());
        }
      } else {
        setDisplayValue(value ? formatNumberWithCommas(value) : "");
      }
    }, [value, allowDecimals, maxDecimals]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const inputValue = e.target.value;

      // 소수점·부호·자리수·상한은 조용히 지우지 않고 변경 전체를 거부 + 안내(5.246 #533, guardNumberInput)
      const g = guardNumberInput(inputValue, displayValue, { allowDecimals, maxDecimals, allowNegative, max });
      if (!g.ok) {
        const el = e.target;
        const pos = (el.selectionStart ?? inputValue.length) - (inputValue.length - displayValue.length);
        setHint(guardMessage(g, unit));
        requestAnimationFrame(() => { try { el.setSelectionRange(Math.max(0, pos), Math.max(0, pos)); } catch { /* 일부 입력 타입 미지원 */ } });
        return;
      }
      setHint(null);
      const cleanValue = g.text;
      setDisplayValue(cleanValue);

      if (allowDecimals) {
        // 파싱: 콤마 제거 후 숫자로 변환
        const numValue = parseFloat(cleanValue.replace(/,/g, '')) || 0;
        onChange?.(numValue);
      } else {
        const numValue = parseNumberFromCommas(cleanValue);
        onChange?.(numValue);
      }
    };

    const handleBlur = () => {
      setHint(null);
      // blur 시 포맷팅 정리
      if (allowDecimals) {
        const numValue = parseFloat(displayValue.replace(/,/g, '')) || 0;
        if (numValue === 0) {
          setDisplayValue("");
        } else {
          // 소수점 값은 그대로 유지 (불필요한 0 제거)
          // maxDecimals가 있으면 제한
          if (maxDecimals !== undefined) {
            setDisplayValue(parseFloat(numValue.toFixed(maxDecimals)).toString());
          } else {
            setDisplayValue(numValue.toString());
          }
        }
      } else {
        const numValue = parseNumberFromCommas(displayValue);
        setDisplayValue(numValue ? formatNumberWithCommas(numValue) : "");
      }
    };

    const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
      // 포커스 시 전체 선택
      e.target.select();
    };

    const handleQuickAdd = (quickValue: number) => {
      const currentValue = allowDecimals
        ? (parseFloat(displayValue.replace(/,/g, '')) || 0)
        : parseNumberFromCommas(displayValue);
      const newValue = currentValue + quickValue;
      if (max !== undefined && newValue > max && newValue > currentValue) {
        setHint(guardMessage({ reason: "max", max }, unit));
        return;
      }
      setHint(null);
      setDisplayValue(formatNumberWithCommas(newValue));
      onChange?.(newValue);
    };

    return (
      <div>
        <Input
          ref={ref}
          type="text"
          inputMode={allowDecimals ? "decimal" : "numeric"}
          value={displayValue}
          onChange={handleChange}
          onBlur={handleBlur}
          onFocus={handleFocus}
          className={cn("text-right", className)}
          {...props}
          aria-invalid={hint ? true : props["aria-invalid"]}
          aria-describedby={[props["aria-describedby"], hint ? hintId : null].filter(Boolean).join(" ") || undefined}
        />
        <NumberInputHint id={hintId} message={hint} />
        {quickButtons && quickButtons.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1">
            {quickButtons.map((btn) => (
              <Button
                key={btn.label}
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => handleQuickAdd(btn.value)}
                className="relative h-7 text-xs after:absolute after:-inset-y-1.5 after:inset-x-0 after:content-['']"
              >
                +{btn.label}
              </Button>
            ))}
          </div>
        )}
      </div>
    );
  }
);

NumberInput.displayName = "NumberInput";
