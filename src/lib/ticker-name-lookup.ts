// 주식 추가 '조회' 버튼에 종목명을 넣었을 때의 판정(순수 함수) — 종목코드 입력은 기존 경로 그대로 둔다(#589)
import type { TickerSearchResult } from "@/app/(main)/_components/forms/common/ticker-search-field";

export const PICK_FROM_LIST_MSG = "목록에서 골라 주세요";
export const NAME_MISS_TOAST = "주식 정보를 찾을 수 없어요. 이름이나 종목코드를 다시 확인해 보세요";
export const NAME_MISS_LINE = "조회 실패 — 이름이나 종목코드를 다시 확인해 보세요.";

/** 종목코드(티커)로 볼 수 있는 입력인지. false면 종목명으로 보고 검색 목록으로 판정한다 */
export function isTickerCodeInput(input: string, category: string): boolean {
  const t = input.trim();
  if (!t) return true;
  const domestic = category === "domestic" || category === "irp" || category === "isa" || category === "pension";
  if (domestic) return /^[A-Za-z0-9]{6}/.test(t);
  // 해외: 한글·공백이 섞이면 이름 입력(영문 단어 티커는 기존 경로 유지)
  return !/[^\u0020-\u007E]|\s/.test(t);
}

const key = (s: string) => s.replace(/\s+/g, "").toLowerCase();

export type NameLookupDecision =
  | { kind: "select"; result: TickerSearchResult }
  | { kind: "ambiguous" }
  | { kind: "none" };

/** 이름 일치 1건(또는 후보 1건)일 때만 자동 선택. 2건 이상이면 목록 선택, 0건이면 실패 */
export function decideNameLookup(query: string, results: TickerSearchResult[]): NameLookupDecision {
  if (results.length === 0) return { kind: "none" };
  const exact = results.filter((r) => key(r.name) === key(query));
  if (exact.length === 1) return { kind: "select", result: exact[0] };
  if (exact.length === 0 && results.length === 1) return { kind: "select", result: results[0] };
  return { kind: "ambiguous" };
}
