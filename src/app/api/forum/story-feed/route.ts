import { after, NextResponse } from "next/server";
import { getCacheStorage } from "@/lib/cache-storage";
import { currentNs, hiddenIds, restoredIds, writeResumeAfter, writeSwitchOn } from "@/lib/forum/story/ops";
import { projectFeed } from "@/lib/forum/story/project";
import { readAutopause, readSnapshot } from "@/lib/forum/story/store";
import { runStoryTick } from "@/lib/forum/story/run";

// 이야기 읽기(#616 5.280) — 질의·body 0의 전체 목록. 종목은 읽기 요청에 없다(LEARNINGS 88). 이야기 화면에 들어갈 때만 부른다. sig·전체 공개키·신고·키 장부는 응답에 없다.
// 허용 질의는 `audit=1`뿐(팀 실측, 운영 audience=team일 때만 동작·그 밖 404). 공개 audience=team이면 `{paused:true}`만 돌려준다.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60; // 응답 뒤 이어 댓글 틱(after)

const OK_HEADERS = { "Cache-Control": "public, max-age=0, s-maxage=60, stale-while-revalidate=60" } as const;
const NO_STORE = { "Cache-Control": "private, no-store" } as const;
const FRESH_PER_MINUTE = 60;

export async function GET(req?: Request) {
  let audit = false;
  let fresh = false; // 글·댓글 전송 직후 재읽기(after=1) — CDN 60초 캐시를 건너뛴다
  if (req) {
    const q = new URL(req.url).searchParams;
    const keys = [...q.keys()];
    if (new Set(keys).size !== keys.length || keys.some((k) => (k !== "audit" && k !== "after") || q.get(k) !== "1")) return NextResponse.json({ error: "no query" }, { status: 400, headers: NO_STORE });
    audit = q.get("audit") === "1";
    fresh = q.get("after") === "1";
  }
  const now = Date.now();
  const r = currentNs(audit, now);
  if ("closed" in r) {
    if (r.closed === "not-found") return NextResponse.json({ error: "not found" }, { status: 404, headers: NO_STORE });
    return NextResponse.json({ paused: true, writeOn: false, priority: false, posts: [] }, { headers: OK_HEADERS });
  }
  try {
    const st = getCacheStorage();
    // 캐시를 건너뛰는 읽기는 전역 분당 상한(IP 없음) — 넘으면 429, 화면은 보던 내용을 유지한다
    if (fresh && (await st.incrementCounter(`rl:forum:${r.ns}:fresh:${Math.floor(now / 60_000)}`, 1, 120)) > FRESH_PER_MINUTE) return NextResponse.json({ error: "busy" }, { status: 429, headers: NO_STORE });
    const snap = await readSnapshot(st, r.ns);
    const feed = projectFeed(snap, { now, ops: { hidden: hiddenIds(), restored: restoredIds() }, switchOn: writeSwitchOn(now), paused: await readAutopause(st, r.ns), resumeAfter: writeResumeAfter() });
    if (req) {
      try { after(() => runStoryTick(req, r.ns, now)); } catch { /* after 등록 실패는 읽기 영향 0 */ }
    }
    return NextResponse.json(feed, { headers: r.ns === "u" && !fresh ? OK_HEADERS : NO_STORE });
  } catch {
    return NextResponse.json({ error: "feed unavailable" }, { status: 503, headers: NO_STORE });
  }
}
