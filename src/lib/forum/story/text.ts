// 이야기 본문·댓글 검사(L1 기기 / L2 서버 공용, 5.280 spec 6절) — 공통 규칙 + 구성을 붙인 글의 리밸런싱 변화 낱말.
import { stripText } from "../text-guard";
import { normalizeText, validateUserText, type ValidateResult } from "../validate";

// 리밸런싱 흔적 — 구성(분야 모양·종목·비중)을 붙인 글에서만 막는다(전후 비교 불가, spec 4.2)
export const REBALANCE_RE = /바꿨|바꾸|늘렸|줄였|옮겼|옮기|갈아|리밸런싱|조정했|전에는|이제는|예전|처분|교체/;
export type TextReason = "num" | "dict" | "predict" | "contact" | "action" | "rebalance" | "other";

export function checkStoryText(text: string, hasAttach: boolean): ValidateResult {
  const r = validateUserText(text);
  if (!r.ok) return r;
  if (hasAttach && (REBALANCE_RE.test(normalizeText(text)) || REBALANCE_RE.test(stripText(text)))) return { ok: false, code: "event" };
  return { ok: true };
}

/** 화면 사유 4종(낱말을 되풀이하지 않는다) */
export function reasonLine(code: string): string {
  if (code === "num") return "숫자는 쓸 수 없어요";
  if (code === "contact") return "연락처·링크는 쓸 수 없어요";
  if (code === "advice" || code === "action" || code === "timetrade") return "사고파는 권유로 읽혀요. 궁금한 점이나 내 생각으로 바꿔 주세요";
  if (code === "dict") return "사고파는 구호·은어로 읽혀요. 다른 표현으로 바꿔 주세요";
  if (code === "predict") return "오르내림을 점치는 말로 읽혀요. 지금 구성에 대한 생각으로 바꿔 주세요";
  if (code === "event") return "구성을 붙인 글에서는 바꾼 이야기를 쓸 수 없어요";
  return "이 표현은 쓸 수 없어요";
}
// ── 걸린 문장 표시(대표 지시) — 기기와 서버가 같은 방식으로 문장을 나눈다. 서버는 문장 위치와 이유 코드만 돌려준다(본문 저장·반환 0) ──
export type WhyCode = "advice" | "predict" | "contact" | "private" | "abuse" | "event" | "other";
export interface Blocked { i: number; why: WhyCode }
export const splitSentences = (s: string): string[] => s.split(/(?<=[.!?…？。])\s+|\n+/).map((x) => x.trim()).filter(Boolean);
export const WHY_LINE: Record<WhyCode, string> = {
  advice: "사고파는 권유로 읽혀요", predict: "앞날 예측(오르내림 전망)으로 읽혀요", contact: "외부 유도(연락처·링크)로 읽혀요",
  private: "개인정보·금액 공개로 읽혀요", abuse: "욕설·비방으로 읽혀요", event: "구성을 붙인 글에는 바꾼 이야기를 쓸 수 없어요", other: "올릴 수 없는 표현이에요",
};
/** 규칙(L1·L2) 코드·AI 분류(L3) 라벨 → 이유 코드 */
export function whyOf(code: string): WhyCode {
  if (["advice", "action", "timetrade", "dict"].includes(code)) return "advice";
  if (code === "predict" || code === "price" || code === "screen") return "predict";
  return code === "contact" || code === "private" || code === "abuse" || code === "event" ? code : "other";
}
/** 규칙에 걸리는 문장 — 한 문장만으로는 안 걸리는 경우(문장 걸침)는 빈 목록 */
export function locateRule(body: string, hasAttach: boolean): Blocked[] {
  return splitSentences(body).flatMap((s, i) => { const r = checkStoryText(s, hasAttach); return r.ok ? [] : [{ i, why: whyOf(r.code) }]; });
}
/** 한마디 정규화 — 기기와 서버가 같은 값으로 서명·검증한다(B12) */
export const normBody = (s: string): string => s.normalize("NFC").trim();

/** 글자 수 제한은 화면에 숫자로 보이지 않는다 — 서버 안전 상한을 넘으면 이 안내만 보인다 */
export const TOO_LONG_LINE = "너무 길어요. 조금 줄여서 올려 주세요";
export const isTooLong = (body: string, max: number): boolean => [...body].length > max;
