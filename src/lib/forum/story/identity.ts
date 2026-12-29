// 이야기 익명 식별(5.280, spec 9절) — 기기 난수 seed → 글별(스레드) Ed25519(HKDF). 서버는 공개키 해시만 알고 글끼리·기기와 잇지 못한다.
// 키는 첫 올리기·댓글·신고 때만 만든다(`ensureIdentity`). 읽기만 하면 만들지 않는다.
import * as ed from "@noble/ed25519";
import { fromBase64, hkdf, toBase64 } from "@/lib/cloud-sync/crypto";
import { STORAGE_KEYS } from "@/lib/local-storage";
import { roomHashOf } from "./sign";

export interface ForumIdentity { v: 1; seed: string; createdAt: number }
export interface RoomKeys { priv: Uint8Array; pub: string; h: string }

const isIdentity = (v: unknown): v is ForumIdentity => {
  if (!v || typeof v !== "object") return false;
  const o = v as Record<string, unknown>;
  if (o.v !== 1 || typeof o.seed !== "string" || typeof o.createdAt !== "number") return false;
  try { return fromBase64(o.seed).length === 32; } catch { return false; }
};

/** 읽기 전용 — 키가 없거나 손상이면 null(손상 값을 지우지 않는다). 읽기만 하는 기기에서는 키를 만들지 않는다 */
export function readIdentity(): ForumIdentity | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.forumIdentity);
    if (!raw) return null;
    const v = JSON.parse(raw) as unknown;
    return isIdentity(v) ? v : null;
  } catch {
    return null;
  }
}

/** 첫 쓰기·댓글·신고 때만 호출한다(릴리스 B). 없거나 손상이면 새로 만든다(이전 글 삭제 권한 소실 허용, C218 ③) */
export function ensureIdentity(): ForumIdentity {
  const cur = readIdentity();
  if (cur) return cur;
  const seed = toBase64(crypto.getRandomValues(new Uint8Array(32)));
  const id: ForumIdentity = { v: 1, seed, createdAt: Date.now() };
  localStorage.setItem(STORAGE_KEYS.forumIdentity, JSON.stringify(id));
  return id;
}

/** "모든 데이터 삭제"에서 지운다(settings-page, D9, C218 ⑤) */
export function clearForumIdentity(): void {
  try { localStorage.removeItem(STORAGE_KEYS.forumIdentity); } catch { /* ignore */ }
}

export const THREAD_ID_RE = /^[0-9a-f]{32}$/;
/** 새 글의 threadId — 기기 난수 16바이트(hex 32자). 글 id와 같다 */
export function newThreadId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16))).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** 글(스레드) 키 = HKDF-SHA256(seed, `forum-thread:{threadId}`) → Ed25519. 같은 스레드 안에서는 같고, 다른 글·다른 기기와는 이어지지 않는다 */
export async function deriveThreadKeys(seedB64: string, threadId: string): Promise<RoomKeys> {
  return derive(seedB64, `forum-thread:${threadId}`);
}
/** 신고 키 = HKDF-SHA256(seed, `forum-report:{KST 주}`) — 주 단위로 바뀐다 */
export async function deriveReportKeys(seedB64: string, week: string): Promise<RoomKeys> {
  return derive(seedB64, `forum-report:${week}`);
}
async function derive(seedB64: string, info: string): Promise<RoomKeys> {
  const priv = await hkdf(fromBase64(seedB64), info, 32);
  const pub = toBase64(await ed.getPublicKeyAsync(priv));
  return { priv, pub, h: await roomHashOf(pub) };
}
/** KST 기준 주 식별자(월요일 날짜) */
export function kstWeek(now: number): string {
  const d = new Date(now + 9 * 3600_000);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

// ── 자동 닉네임(`형용사 동물 NN`) — 방 해시로 결정. AI 이름(다온·하람·가온)·`AI`·`운영`·`관리자`·`시크릿에셋`·`공식`·`전문가`는 목록에 없다 ──
export const NICK_ADJECTIVES = ["느긋한", "차분한", "부지런한", "호기심 많은", "조용한", "꼼꼼한", "씩씩한", "수줍은", "다정한", "침착한", "엉뚱한", "든든한", "산뜻한", "푸근한", "야무진", "의젓한"] as const;
export const NICK_ANIMALS = ["수달", "너구리", "고슴도치", "다람쥐", "오리", "펭귄", "토끼", "여우", "부엉이", "거북이", "판다", "고래", "사슴", "참새", "두더지", "알파카"] as const;
export const NICK_BANNED = ["다온", "하람", "가온", "AI", "운영", "관리자", "시크릿에셋", "공식", "전문가"] as const;

/** 방 해시(32 hex) → 닉네임. 같은 해시는 항상 같은 닉네임 */
export function nicknameOf(roomHash: string): string {
  const b = (i: number) => parseInt(roomHash.slice(i * 2, i * 2 + 2) || "00", 16);
  return `${NICK_ADJECTIVES[b(0) % NICK_ADJECTIVES.length]} ${NICK_ANIMALS[b(1) % NICK_ANIMALS.length]} ${String((b(2) % 90) + 10)}`;
}
