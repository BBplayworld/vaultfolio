import { NextResponse } from "next/server";
import { getCacheStorage } from "@/lib/cache-storage";
import { MAX_BODY_BYTES } from "@/lib/forum/human/constants";
import { HumanError } from "@/lib/forum/human/errors";
import { hiddenIds, restoredIds, writeResumeAfter, writeSwitchOn } from "@/lib/forum/human/ops";
import { parseWriteBody } from "@/lib/forum/human/request";
import { executeWrite, verifyAndCheck } from "@/lib/forum/human/service";
import { guardRequest } from "@/server/api-guard";

// 종목 이야기 쓰기 API(#616 1-b 릴리스 A, 5.279) — 글·댓글·신고·삭제를 방 키 서명으로 받는다. 쿠키·세션·기기 id를 읽거나 저장하지 않는다(IP는 인스턴스 메모리 버킷 판정에만 쓰인다).
// 기본 FORUM_WRITE_ON=false·FORUM_WRITE_UNTIL=null이라 켜기 전까지 503 write-off. preview는 쓰기 0.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

const NO_STORE = { "Cache-Control": "private, no-store" } as const;
const fail = (code: string, status: number) => NextResponse.json({ ok: false, code }, { status, headers: NO_STORE });

export async function POST(request: Request) {
  const blocked = guardRequest(request, { route: "forum-write", maxBodyBytes: MAX_BODY_BYTES, l1PerMinute: 20 });
  if (blocked) return blocked;
  if (process.env.VERCEL_ENV === "preview") return fail("preview", 403);
  const now = Date.now();
  if (!writeSwitchOn(now)) return fail("write-off", 503); // 저장소를 읽지 않는다
  try {
    let raw: unknown;
    try { raw = JSON.parse(await request.text()); } catch { return fail("schema", 400); }
    const body = parseWriteBody(raw);
    await verifyAndCheck(body, now);
    const out = await executeWrite(getCacheStorage(), body, { now, ops: { hidden: hiddenIds(), restored: restoredIds() }, resumeAfter: writeResumeAfter() });
    return NextResponse.json({ ok: true, ...(out.id ? { id: out.id } : {}) }, { headers: NO_STORE });
  } catch (e) {
    if (e instanceof HumanError) return fail(e.code, e.status);
    return fail("store", 503);
  }
}
