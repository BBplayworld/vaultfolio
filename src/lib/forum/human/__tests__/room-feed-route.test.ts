// 5.279 — room-feed 정상 응답: 헤더·writeOn=false(기본)·읽기 200(기한 없음/경과여도)
import { describe, expect, it, vi } from "vitest";
import { memStorage } from "./helpers";

const st = memStorage();
vi.mock("@/lib/cache-storage", () => ({ getCacheStorage: () => st }));

describe("GET /api/forum/room-feed 정상", () => {
  it("빈 저장소에서 200·s-maxage=60·writeOn=false(기본 꺼짐·기한 없음)", async () => {
    const { GET } = await import("@/app/api/forum/room-feed/route");
    const res = await GET(new Request("https://x.test/api/forum/room-feed"));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("s-maxage=60");
    expect(await res.json()).toEqual({ writeOn: false, priority: false, posts: [] });
  });
  it("식별 헤더(set-cookie 등)를 내지 않는다", async () => {
    const { GET } = await import("@/app/api/forum/room-feed/route");
    const res = await GET(new Request("https://x.test/api/forum/room-feed"));
    expect(res.headers.get("set-cookie")).toBeNull();
  });
});
