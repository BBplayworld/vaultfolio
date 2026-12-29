import { NextResponse } from "next/server";
import { getCacheStorage } from "@/lib/cache-storage";
import { hiddenIds, restoredIds, writeResumeAfter, writeSwitchOn } from "@/lib/forum/human/ops";
import { projectFeed } from "@/lib/forum/human/project";
import { emptySnapshot, readSnapshot } from "@/lib/forum/human/store";

// 종목 이야기 사람 글 읽기(#616 1-b 릴리스 A, 5.279) — 질의·body 0의 전체 목록. 기기가 내 종목으로 거른다(서버는 어떤 종목을 보는지 모른다).
// 종목 이야기 화면에 들어갈 때만 부른다(릴리스 B). 홈·상세·주식 진입은 부르지 않는다(A7). sig·전체 공개키·신고·키 장부는 응답에 없다.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const OK_HEADERS = { "Cache-Control": "public, max-age=0, s-maxage=60, stale-while-revalidate=60" } as const;
const NO_STORE = { "Cache-Control": "private, no-store" } as const;

export async function GET(req?: Request) {
  // 질의가 붙은 요청은 400 — CDN 캐시 키 우회로 저장소 읽기를 늘리는 것을 막는다(1-a feed와 같다)
  if (req && req.url.includes("?")) return NextResponse.json({ error: "no query" }, { status: 400, headers: NO_STORE });
  try {
    const now = Date.now();
    const base = { now, ops: { hidden: hiddenIds(), restored: restoredIds() }, switchOn: writeSwitchOn(now), resumeAfter: writeResumeAfter() };
    // preview는 저장소를 읽지 않는다(쓰기 0)
    const snap = process.env.VERCEL_ENV === "preview" ? emptySnapshot() : await readSnapshot(getCacheStorage());
    return NextResponse.json(projectFeed(snap, base), { headers: OK_HEADERS });
  } catch {
    return NextResponse.json({ error: "feed unavailable" }, { status: 503, headers: NO_STORE });
  }
}
