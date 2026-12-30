// 5.280 재설계 D — 공개 닉네임(자산 닉네임) 검사·요청·저장·투영
import { describe, expect, it } from "vitest";
import { checkNick } from "../nick";
import { parseWriteBody } from "../request";
import { buildComment, buildPost } from "../client";
import { executeWrite } from "../service";
import { projectFeed } from "../project";
import { readSnapshot } from "../store";
import type { FeedPost } from "../types";
import { memStorage, seedOf, tid } from "./helpers";

describe("닉네임 검사", () => {
  it.each(["하루", "달빛산책", "coffee9", "가나다라마바사아"])("허용: %s", (n) => { expect(checkNick(n)).toMatchObject({ ok: true }); });
  it.each([
    ["가", "nick-len"], ["가나다라마바사아자", "nick-len"], ["하 루", "nick-char"], ["😀😀", "nick-char"], ["ㅋㅋㅋ", "nick-char"],
    ["주식전문가", "nick-word"], ["리딩방장", "nick-word"], ["수익왕", "nick-word"], ["VIP회원", "nick-word"], ["고수님", "nick-word"], ["운영자", "nick-word"], ["시크릿에셋", "nick-word"], ["AI투자", "nick-word"], ["다온", "nick-word"], ["씨발", "nick-word"],
    ["김철수", "nick-name"], ["박지민", "nick-name"],
  ])("차단: %s", (n, code) => { expect(checkNick(n)).toEqual({ ok: false, code }); });
});

describe("요청·저장·투영(선택 필드, 하위호환)", () => {
  it("nick은 선택 필드 — 없으면 기존 요청 그대로, 있으면 서명에 포함되어 위조 불가", async () => {
    const plain = await buildPost(seedOf(1), { topic: "dividend", body: "안녕" }, 1000, tid(1));
    expect(parseWriteBody(plain)).toMatchObject({ action: "post" });
    expect("nick" in plain).toBe(false);
    const named = await buildPost(seedOf(1), { topic: "dividend", body: "안녕", nick: "하루" }, 1000, tid(1));
    expect(parseWriteBody(named)).toMatchObject({ nick: "하루" });
    expect(named.sig).not.toBe(plain.sig);
    expect(() => parseWriteBody({ ...named, nick: "주식전문가" })).toThrow();
    expect(() => parseWriteBody({ ...named, nick: 5 })).toThrow();
  });
  it("글·댓글에 nick이 저장되고 응답에 나온다(없으면 필드 없음)", async () => {
    const st = memStorage();
    const T0 = Date.parse("2026-12-24T07:00:00Z");
    const ctx = { now: T0, ops: { hidden: new Set<string>(), restored: new Set<string>() }, resumeAfter: null };
    const p = parseWriteBody(await buildPost(seedOf(1), { topic: "dividend", body: "안녕하세요", nick: "하루" }, T0, tid(7)));
    await executeWrite(st, "u", p, ctx);
    const c = parseWriteBody(await buildComment(seedOf(2), { threadId: tid(7), body: "반가워요", nick: "달빛산책" }, T0 + 1000));
    await executeWrite(st, "u", c, { ...ctx, now: T0 + 1000 });
    const c2 = parseWriteBody(await buildComment(seedOf(3), { threadId: tid(7), body: "저도요" }, T0 + 2000));
    await executeWrite(st, "u", c2, { ...ctx, now: T0 + 2000 });
    const snap = await readSnapshot(st, "u");
    const feed = projectFeed(snap, { now: T0 + 3000, ops: ctx.ops, switchOn: true, paused: null, resumeAfter: null });
    const post = feed.posts[0] as FeedPost;
    expect(post.nick).toBe("하루");
    expect(post.comments.map((x) => x.nick)).toEqual(["달빛산책", undefined]);
  });
});
