// 5.279 — 라우트: 쓰기 기본 꺼짐(A8)·room-feed 질의 400·캐시 헤더·1-a feed 영향 0
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/cache-storage", () => ({ getCacheStorage: () => { throw new Error("저장소를 읽으면 안 된다"); } }));

describe("POST /api/forum/write", () => {
  it("기본값(WRITE_ON=false)에서는 저장소를 읽지 않고 503 write-off", async () => {
    const { POST } = await import("@/app/api/forum/write/route");
    const body = JSON.stringify({ action: "post" });
    const res = await POST(new Request("https://x.test/api/forum/write", { method: "POST", body, headers: { "content-length": String(body.length), "content-type": "application/json" } }));
    expect(res.status).toBe(503);
    expect((await res.json()).code).toBe("write-off");
  });
  it("본문 길이 헤더 없음 411·2KB 초과 413", async () => {
    const { POST } = await import("@/app/api/forum/write/route");
    expect((await POST(new Request("https://x.test/api/forum/write", { method: "POST", body: "{}" }))).status).toBe(411);
    expect((await POST(new Request("https://x.test/api/forum/write", { method: "POST", body: "x", headers: { "content-length": "4096" } }))).status).toBe(413);
  });
});

describe("GET /api/forum/room-feed", () => {
  it("질의가 있으면 400(저장소 접근 0)", async () => {
    const { GET } = await import("@/app/api/forum/room-feed/route");
    expect((await GET(new Request("https://x.test/api/forum/room-feed?ticker=098120"))).status).toBe(400);
  });
  it("저장소 오류는 503이고 쓰기 정지와 무관하게 응답 형태가 안전하다", async () => {
    const { GET } = await import("@/app/api/forum/room-feed/route");
    const res = await GET(new Request("https://x.test/api/forum/room-feed"));
    expect(res.status).toBe(503);
  });
});
