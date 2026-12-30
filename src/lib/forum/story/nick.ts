// 공개 닉네임 검사(5.280 재설계 D, 기기·서버 공용) — 기존 자산 닉네임을 글·댓글에 붙인다. 새 저장 키·중복 확인 키 0(같은 닉네임 허용).
// 서버는 길이·문자·금지어만 검사한다. 모아보기·검색·멘션·순위는 어디에도 없다(E9).
import { stripText } from "../text-guard";

export const NICK_MIN = 2;
export const NICK_MAX = 8; // asset nickname 상한과 같다(use-nickname)
const CHARS = /^[A-Za-z0-9가-힣]+$/;
// 리딩방 신호어·운영 사칭·AI 사칭(E11)
const SIGNAL = /전문가|애널|리딩|수익|vip|자문|선생|고수|증권|투자|종목|운영|관리자|시크릿|secret|admin|ai|에이아이|다온|하람|가온|도담/i;
const ABUSE = /씨발|시발|병신|개새|좆|지랄|염병|꺼져|미친|썅|창녀|새끼/;
const SURNAMES = "김이박최정강조윤장임한오서신권황안송류홍전고문양손배백허유남심노하곽성차주우구민나진지엄채원천방공현함변염여추도소석선설마길연위표명기반왕금옥육인맹제모탁국어은편용예경봉사부가복태목";
export type NickCode = "nick-len" | "nick-char" | "nick-word" | "nick-name";

/** 닉네임이 쓸 수 있는지 — 실명형(성+이름 3자 한글)은 막는다 */
export function checkNick(nick: unknown): { ok: true; nick: string } | { ok: false; code: NickCode } {
  if (typeof nick !== "string") return { ok: false, code: "nick-char" };
  const n = nick.normalize("NFC").trim();
  const len = [...n].length;
  if (len < NICK_MIN || len > NICK_MAX) return { ok: false, code: "nick-len" };
  if (!CHARS.test(n)) return { ok: false, code: "nick-char" };
  const s = stripText(n);
  if (SIGNAL.test(n) || SIGNAL.test(s) || ABUSE.test(n) || ABUSE.test(s)) return { ok: false, code: "nick-word" };
  if (/^[가-힣]{3}$/.test(n) && SURNAMES.includes(n[0])) return { ok: false, code: "nick-name" };
  if (/^[ㄱ-ㅎ]+$/.test(n)) return { ok: false, code: "nick-char" };
  return { ok: true, nick: n };
}
export const NICK_LINE: Record<NickCode, string> = {
  "nick-len": "닉네임은 2~8자로 정해 주세요",
  "nick-char": "닉네임은 한글·영문·숫자만 쓸 수 있어요",
  "nick-word": "이 닉네임은 이야기에서 쓸 수 없어요. 바꿔 주세요",
  "nick-name": "실명처럼 보이는 닉네임은 쓸 수 없어요. 바꿔 주세요",
};
