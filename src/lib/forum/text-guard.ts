// 텍스트 우회 차단 공용 모듈(#616 후속 p1) — 정규화·자모·Number Forms·이모지. AI 출력 검사와 (1-b) 사람 글 검사가 같이 쓴다. 동작은 validate.ts에서 옮긴 것(변화 0).

const ZERO_WIDTH = /[\u200b-\u200f\u2060-\u2064\ufeff\u00ad]/g;
/** NFKC → 폭 없는 문자 제거 → 소문자 */
export const normalizeText = (s: string): string => s.normalize("NFKC").replace(ZERO_WIDTH, "").toLowerCase();
/** 정규화 뒤 공백·구두점·기호 제거(띄우기·기호 끼우기 우회용) */
export const stripText = (s: string): string => normalizeText(s).replace(/[\s\p{P}\p{S}]/gu, "");

// 낱자 자모(초성 은어 ㅁㅅ·ㅋㅋ) — NFKC가 호환 자모(3131~318e)를 conjoining 자모(1100~11ff)로 바꾸므로 둘 다 본다
const JAMO = /[\u1100-\u11ff\u3131-\u318e\ua960-\ua97f]/;
// Number Forms(Ⅰ-ⅿ 로마 숫자·분수 등, U+2150~218F) 전체 — 숫자로 본다(NFKC 전 원문에서 검사)
const NUMBER_FORMS = /[\u2150-\u218f]/;
const EMOJI = /\p{Extended_Pictographic}|[\ufe0f\u20e3]/u;

export type BypassHit = { code: "num" | "emoji" | "dict"; hit: string };

/** 원문 한 줄에서 우회 문자(Number Forms·이모지·낱자 자모)를 찾는다. 없으면 null */
export function bypassCheck(raw: string): BypassHit | null {
  if (NUMBER_FORMS.test(raw)) return { code: "num", hit: "number-forms" };
  if (EMOJI.test(raw.normalize("NFKC"))) return { code: "emoji", hit: "emoji" };
  if (JAMO.test(normalizeText(raw))) return { code: "dict", hit: "jamo" };
  return null;
}
