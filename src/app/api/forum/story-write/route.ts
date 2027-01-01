import { after, NextResponse } from "next/server";
import { getCacheStorage } from "@/lib/cache-storage";
import { MAX_BODY_BYTES } from "@/lib/forum/story/constants";
import { StoryError } from "@/lib/forum/story/errors";
import { locateL3, runL3, l3Throw } from "@/lib/forum/story/l3";
import { whyOf } from "@/lib/forum/story/text";
import { currentNs, deadmanExpired, hiddenIds, restoredIds, writeResumeAfter, writeSwitchOn } from "@/lib/forum/story/ops";
import { parseWriteBody } from "@/lib/forum/story/request";
import { getStoryRuntime } from "@/lib/forum/story/runtime";
import { executeWrite, preflightWrite, verifyAndCheck } from "@/lib/forum/story/service";
import { recordClassifierOutcome } from "@/lib/forum/story/store";
import { runFirstComment } from "@/lib/forum/story/ai";
import { aiReserve } from "@/lib/forum/story/followup";
import { forumEnabled } from "@/lib/forum/story/run";
import { guardRequest } from "@/server/api-guard";

// 이야기 쓰기 API(#616 5.280) — 글·댓글·신고·삭제를 글 키 서명으로 받는다. 쿠키·세션·기기 id를 읽거나 저장하지 않는다(IP는 인스턴스 메모리 버킷 판정에만 쓰인다).
// 이름공간: preview=pv(샌드박스) / 운영 audience=team은 `?audit=1`만 audit(격리) / public만 u. 그 밖은 write-off.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "private, no-store" } as const;
const fail = (code: string, status: number, detail?: StoryError["detail"]) => NextResponse.json({ ok: false, code, ...detail }, { status, headers: NO_STORE });

export async function POST(request: Request) {
  const blocked = guardRequest(request, { route: "forum-write", maxBodyBytes: MAX_BODY_BYTES, l1PerMinute: 20 });
  if (blocked) return blocked;
  const now = Date.now();
  const audit = new URL(request.url).searchParams.get("audit") === "1";
  const r = currentNs(audit, now);
  if ("closed" in r) return fail(r.closed, r.closed === "not-found" ? 404 : 503);
  if (!writeSwitchOn(now)) return fail(deadmanExpired(now) ? "deadman" : "write-off", 503); // 저장소를 읽지 않는다
  const ns = r.ns;
  try {
    let raw: unknown;
    try { raw = JSON.parse(await request.text()); } catch { return fail("schema", 400); }
    const body = parseWriteBody(raw);
    await verifyAndCheck(body, now);
    const st = getCacheStorage();
    const rt = getStoryRuntime(request);
    const ops = { hidden: hiddenIds(), restored: restoredIds() };
    if (body.action === "post" || body.action === "comment") {
      await preflightWrite(st, ns, body, { now, ops, resumeAfter: writeResumeAfter() }); // 중복·없는 글은 Gemini 호출 전에 거절
      // L3 — 모든 글·댓글. 오류는 fail-closed(입력은 화면에 남는다)
      let label = "";
      const out = rt.classify ? await runL3(rt.classify, () => rt.reserve(ns), body.body, undefined, undefined, (l) => { label = l; }) : "error";
      await recordClassifierOutcome(st, ns, now, out);
      if (out === "labelReject" && rt.classify) throw new StoryError("l3-reject", 400, { why: whyOf(label), at: await locateL3(rt.classify, () => rt.reserve(ns), body.body, label) });
      l3Throw(out);
    }
    const res = await executeWrite(st, ns, body, { now, ops, resumeAfter: writeResumeAfter() });
    if (body.action === "post" && res.id && rt.draft && forumEnabled()) {
      const draft = rt.draft;
      try {
        after(async () => { // AI 첫 댓글은 응답 뒤에 만든다(쓰기 지연 0, 실패는 삼킨다)
          try { await runFirstComment({ st, ns, draft, reserve: aiReserve(st, ns, () => rt.reserve(ns)), ops, now: Date.now }, res.id as string); } catch { /* 폐기 */ }
        });
      } catch { /* after 등록 실패도 응답에 영향 0 */ }
    }
    return NextResponse.json({ ok: true, ...(res.id ? { id: res.id } : {}) }, { headers: NO_STORE });
  } catch (e) {
    if (e instanceof StoryError) return fail(e.code, e.status, e.detail);
    return fail("store", 503);
  }
}
