import { z } from "zod";
import type { YearlyNetAsset } from "@/types/asset";

/**
 * '작년 말 순자산 넣기' 폼 전용 입력 스키마(5.233). 읽기 스키마(yearlyNetAssetSchema)는 그대로 — 저장된 0·음수·올해 수동 기록은 지금처럼 읽힌다.
 * 새로 추가할 때만 엄격: 연도 정수·올해(KST) 차단, 순자산 0 차단(음수 허용). 수정(editing)은 기존 기록 보호를 위해 연도·0 제약을 걸지 않는다.
 */
export const YEARLY_INPUT_MSG = {
  yearInvalid: "연도를 숫자로 입력해 주세요.",
  yearRange: "2000년부터 2100년 사이로 입력해 주세요.",
  yearCurrent: "올해는 자동 기록돼요. 작년 이전 연도를 입력해 주세요.",
  yearFuture: "올해 이후 연도는 넣을 수 없어요.",
  zero: "순자산을 입력해 주세요. 마이너스도 넣을 수 있어요.",
} as const;

export function yearlyNetAssetInputSchema(currentYear: number, editing: boolean) {
  return z.object({
    year: z
      .number({ message: YEARLY_INPUT_MSG.yearInvalid })
      .int(YEARLY_INPUT_MSG.yearInvalid)
      .min(2000, YEARLY_INPUT_MSG.yearRange)
      .max(2100, YEARLY_INPUT_MSG.yearRange)
      .superRefine((y, ctx) => {
        if (editing) return;
        if (y === currentYear) ctx.addIssue({ code: "custom", message: YEARLY_INPUT_MSG.yearCurrent });
        else if (y > currentYear) ctx.addIssue({ code: "custom", message: YEARLY_INPUT_MSG.yearFuture });
      }),
    netAsset: z
      .number({ message: YEARLY_INPUT_MSG.zero })
      .refine((v) => editing || v !== 0, YEARLY_INPUT_MSG.zero),
    note: z.string().optional(),
  });
}

/** 연도 칸 아래 안내 1줄 — 이미 기록된 연도면 기존 금액·메모를 보여 준다(확인창 아님). 수정 중이거나 없으면 null */
export function existingYearNotice(list: readonly YearlyNetAsset[], year: number, editing: boolean, fmt: (n: number) => string, currentYear?: number): string | null {
  if (editing) return null;
  if (currentYear !== undefined && year >= currentYear) return null; // 올해·미래는 저장이 막히므로 '바뀐다' 안내와 모순 방지
  const hit = list.find((y) => y.year === year);
  if (!hit) return null;
  const raw = hit.note?.trim();
  const note = raw && raw.length > 20 ? `${raw.slice(0, 20)}…` : raw;
  return `이미 기록된 해예요(기존 ${fmt(hit.netAsset)}${note ? `·메모 ${note}` : ""}). 저장하면 바뀌어요`;
}
