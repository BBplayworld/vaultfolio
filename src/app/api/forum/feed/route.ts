import { NextResponse } from "next/server";
import { getCacheStorage } from "@/lib/cache-storage";
import { FORUM_HIDDEN_POST_IDS } from "@/config/forum-ops";
import { kstDate } from "@/lib/forum/cron";
import { fixtureFeed } from "@/lib/forum/fixtures";
import { forumEnabled } from "@/lib/forum/run";
import { readFeed } from "@/lib/forum/store";

// 종목 이야기 읽기 API(#616 1-a, spec 3.4) — 질의·body 0, 사용자 종목·기기·IP를 읽지 않는다. 기기가 받아서 내 종목과 로컬 대조한다.
// 정지 지연: CDN 60초 + 재검증 60초(새 화면 ≤2분). preview는 저장소를 읽지 않고 예시 글(fixture)만 돌려준다.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const OK_HEADERS = { "Cache-Control": "public, max-age=0, s-maxage=60, stale-while-revalidate=60" } as const;
const NO_STORE = { "Cache-Control": "private, no-store" } as const;

export async function GET(req?: Request) {
  // 질의가 붙은 요청은 400 — CDN 캐시 키 우회로 저장소 읽기를 늘리는 것을 막는다(앱 요청은 질의 0)
  if (req && req.url.includes("?")) return NextResponse.json({ error: "no query" }, { status: 400, headers: NO_STORE });
  try {
    const today = kstDate(Date.now());
    if (!forumEnabled()) return NextResponse.json({ paused: true, today: [], latest: {} }, { headers: OK_HEADERS });
    if (process.env.VERCEL_ENV === "preview") {
      const fx = fixtureFeed(today);
      const latest = Object.fromEntries(Object.entries(fx.latest).filter(([, p]) => !FORUM_HIDDEN_POST_IDS.includes(p.id)));
      return NextResponse.json({ ...fx, today: fx.today.filter((p) => !FORUM_HIDDEN_POST_IDS.includes(p.id)), latest }, { headers: OK_HEADERS });
    }
    const feed = await readFeed(getCacheStorage(), today, FORUM_HIDDEN_POST_IDS);
    return NextResponse.json(feed, { headers: OK_HEADERS });
  } catch {
    return NextResponse.json({ error: "feed unavailable" }, { status: 503, headers: NO_STORE });
  }
}
