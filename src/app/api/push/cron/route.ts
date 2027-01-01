import { after } from "next/server";
import { runPushCron } from "@/lib/push/cron-run";
import { runStoryAfterPush } from "@/lib/forum/story/run";

// 날짜표 기반 알림(#179, 4.91) — Vercel Cron(vercel.json, 매일 00:00 UTC = KST 09:00)이 호출 — 아침 시장 요약·결산·세금. 운영·CRON_SECRET 일치일 때만 동작
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  const startedAt = Date.now();
  const res = await runPushCron(req, "morning");
  try {
    after(async () => { await runStoryAfterPush(req, startedAt); }); // 이야기 AI 오전 실행 — 푸시가 끝난 뒤, 예외는 안에서 삼킨다
  } catch { /* after 등록 실패도 푸시 응답에 영향 0 */ }
  return res;
}
