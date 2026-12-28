import { NextResponse } from "next/server";
import { getCacheStorage } from "@/lib/cache-storage";
import { isCronAuthorized } from "@/lib/push/cron-run";
import { deletePost, markReview, setPaused } from "@/lib/forum/store";
import { runForumAfterPush } from "@/lib/forum/run";

// 종목 이야기 수동 실행·운영 조작(#616 1-a) — CRON_SECRET 인증. preview·로컬 쓰기 0(운영만). 관리자 화면은 두지 않는다.
// GET = 수동 생성 1회(스케줄은 푸시 cron 뒤 부착, vercel.json 변경 0). POST = pause/resume/review/delete 단건 조작.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "private, no-store" } as const;
const json = (body: Record<string, unknown>, status = 200) => NextResponse.json(body, { status, headers: NO_STORE });

function guard(req: Request): NextResponse | null {
  if (!isCronAuthorized(req.headers.get("authorization"))) return json({ error: "unauthorized" }, 401);
  if (process.env.VERCEL_ENV !== "production") return json({ error: "forbidden" }, 403);
  return null;
}

export async function GET(req: Request) {
  const denied = guard(req);
  if (denied) return denied;
  const r = await runForumAfterPush(req, Date.now());
  return json({ ...r });
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ID_RE = /^\d{4}-\d{2}-\d{2}-(daon|haram|gaon)$/;

export async function POST(req: Request) {
  const denied = guard(req);
  if (denied) return denied;
  let body: { action?: unknown; id?: unknown; date?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return json({ error: "bad request" }, 400);
  }
  const st = getCacheStorage();
  if (body.action === "pause" || body.action === "resume") {
    await setPaused(st, body.action === "pause");
    return json({ ok: true });
  }
  if (body.action === "review" && typeof body.date === "string" && DATE_RE.test(body.date)) {
    await markReview(st, body.date);
    return json({ ok: true });
  }
  if (body.action === "delete" && typeof body.id === "string" && ID_RE.test(body.id)) {
    return json({ ok: await deletePost(st, body.id) });
  }
  return json({ error: "bad request" }, 400);
}
