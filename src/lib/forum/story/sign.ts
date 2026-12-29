// 이야기 요청 서명(5.280) — Ed25519(글 키·신고 키). 서명 메시지 `v1|{action}|{threadId}|{ts}|{sha256(정규형 body, sig 제외)}`. 기기·서버 공용.
import { fromBase64, sha256Hex, signMessage, verifySignature } from "@/lib/cloud-sync/crypto";

export interface SignableBody { action: string; threadId: string; ts: number; pub: string }

/** 키 정렬 JSON(재귀) — 기기와 서버가 같은 바이트를 얻는다 */
export function canonicalJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(",")}]`;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o).sort().filter((k) => o[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`).join(",")}}`;
  }
  return JSON.stringify(v);
}

export async function signingMessage(body: SignableBody): Promise<string> {
  const { sig: _sig, ...rest } = body as unknown as Record<string, unknown>;
  void _sig;
  return `v1|${body.action}|${body.threadId}|${body.ts}|${await sha256Hex(canonicalJson(rest))}`;
}

export async function signBody<T extends SignableBody>(body: T, priv: Uint8Array): Promise<T & { sig: string }> {
  return { ...body, sig: await signMessage(await signingMessage(body), priv) };
}

export async function verifyBody(body: SignableBody & { sig: string }): Promise<boolean> {
  try {
    return await verifySignature(await signingMessage(body), body.sig, fromBase64(body.pub));
  } catch {
    return false;
  }
}

/** 공개키 → 짧은 해시(SHA-256 앞 16바이트 hex 32자) */
export async function roomHashOf(pubB64: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", fromBase64(pubB64) as BufferSource);
  return Array.from(new Uint8Array(d).slice(0, 16)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
