import { NextResponse } from "next/server";
import { StoryError } from "@/lib/forum/story/errors";
import { runStoryManualPreview } from "@/lib/forum/story/run";
import { guardRequest } from "@/server/api-guard";

// preview 전용 AI 정기 작업 수동 실행(5.280) — `VERCEL_ENV==='preview'`가 아니면 404. 응답은 건수와, `?reply=1`이면 후보별 진단(공개 글·댓글·AI 후보 원문)을 담는다. 이름공간 forum:pv 고정, 시간당 30·일 100회.
// 호출: `curl -X POST https://<preview>/api/forum/story-run` (비밀값 없음). `?regen=1`이면 pv의 AI 정기 글을 지우고 오늘 글을 다시 만든다(일 100회)
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "private, no-store" } as const;

export async function POST(request: Request) {
  if (process.env.VERCEL_ENV !== "preview") return NextResponse.json({ error: "not found" }, { status: 404, headers: NO_STORE });
  const blocked = guardRequest(request, { route: "forum-run", l1PerMinute: 6 });
  if (blocked) return blocked;
  try {
    return NextResponse.json({ ok: true, ...(await runStoryManualPreview(request)) }, { headers: NO_STORE });
  } catch (e) {
    if (e instanceof StoryError) return NextResponse.json({ ok: false, code: e.code }, { status: e.status, headers: NO_STORE });
    return NextResponse.json({ ok: false, code: "store" }, { status: 503, headers: NO_STORE });
  }
}
