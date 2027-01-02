import { after } from "next/server";
import { runPushCron } from "@/lib/push/cron-run";
import { runStoryAfterPush } from "@/lib/forum/story/run";

// 국내 장 마감 알림(#179, 4.91) — Vercel Cron(vercel.json, 07:00 UTC = KST 16:00) 호출. 운영·CRON_SECRET 일치일 때만 동작
// 이야기 AI 단계(#616 5.280: 가상 투자자 글·종합·첫 댓글 보충)은 푸시 발송·발송 표시가 끝난 뒤 응답 후(`after`) 별도 단계로 실행한다 — 예외·지연·kill switch가 푸시 응답·플래그·재시도에 영향 0
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  const startedAt = Date.now();
  const res = await runPushCron(req, "kr");
  try {
    after(async () => {
      await runStoryAfterPush(req, startedAt); // 내부에서 전부 삼킨다
    });
  } catch {
    // after 등록 실패도 푸시 응답에 영향 0
  }
  return res;
}
