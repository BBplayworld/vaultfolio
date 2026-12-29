// 5.279 #616 1-b 릴리스 A — 서명·스키마·운영 상수·방 키·닉네임
import { describe, expect, it } from "vitest";
import { FORUM_HIDDEN_POST_IDS, FORUM_RESTORED_POST_IDS, FORUM_WRITE_ON, FORUM_WRITE_UNTIL } from "@/config/forum-ops";
import { NICK_ADJECTIVES, NICK_ANIMALS, NICK_BANNED, deriveRoomKeys, nicknameOf } from "../identity";
import { writeAllowed } from "../ops";
import { parseWriteBody } from "../request";
import { signBody, verifyBody } from "../sign";
import { buildPostBody } from "../client";
import { ETF, STOCK, keysFor, post, seedOf } from "./helpers";
import { validateHumanText } from "@/lib/forum/validate";

describe("운영 상수(A8·A9)", () => {
  it("쓰기 기본 꺼짐·기한 값 없음을 고정한다", () => {
    expect(FORUM_WRITE_ON).toBe(false);
    expect(FORUM_WRITE_UNTIL).toBeNull();
  });
  it("HIDDEN과 RESTORED에 같은 id가 없다", () => {
    expect(FORUM_HIDDEN_POST_IDS.filter((i) => FORUM_RESTORED_POST_IDS.includes(i))).toEqual([]);
  });
});

describe("writeAllowed(A9 데드맨)", () => {
  const now = Date.parse("2026-12-30T00:00:00+09:00");
  it("WRITE_ON=false는 기한 안이어도 항상 거절", () => expect(writeAllowed({ on: false, until: "2027-01-01T00:00:00+09:00", now })).toBe(false));
  it("기한 안 + ON → 허용", () => expect(writeAllowed({ on: true, until: "2026-12-31T12:00:00+09:00", now })).toBe(true));
  it("기한 경과·없음·형식 오류 → 거절", () => {
    expect(writeAllowed({ on: true, until: "2026-12-29T00:00:00+09:00", now })).toBe(false);
    expect(writeAllowed({ on: true, until: null, now })).toBe(false);
    for (const bad of ["내일", "2026-12-31", "2026-13-40T00:00:00+09:00", "2026-12-31T12:00:00", ""]) expect(writeAllowed({ on: true, until: bad, now })).toBe(false);
  });
  it("env off는 기한 안이어도 거절", () => expect(writeAllowed({ on: true, until: "2026-12-31T12:00:00+09:00", now, envOff: true })).toBe(false));
});

describe("방 키·서명", () => {
  it("같은 seed·종목은 같고 종목이 다르면 서로 다르다", async () => {
    const a = await deriveRoomKeys(seedOf(1), STOCK);
    expect((await deriveRoomKeys(seedOf(1), STOCK)).pub).toBe(a.pub);
    expect((await deriveRoomKeys(seedOf(1), "005930")).pub).not.toBe(a.pub);
    expect((await deriveRoomKeys(seedOf(2), STOCK)).pub).not.toBe(a.pub);
    expect(a.h).toMatch(/^[0-9a-f]{32}$/);
  });
  it("서명 검증 통과 / 변조 거부", async () => {
    const k = await keysFor(1);
    const b = await buildPostBody(k, { ticker: STOCK, stance: "pos", tags: ["earnings"], reasonIds: ["earnings:p1"] }, 1000);
    expect(await verifyBody(b)).toBe(true);
    expect(await verifyBody({ ...b, stance: "worry" } as typeof b)).toBe(false);
    expect(await verifyBody({ ...b, ts: 1001 })).toBe(false);
    const other = await keysFor(2);
    expect(await verifyBody({ ...b, pub: other.pub })).toBe(false);
  });
  it("signBody는 sig를 제외하고 서명한다(재서명 동일)", async () => {
    const k = await keysFor(1);
    const b = await buildPostBody(k, { ticker: STOCK, stance: "pos", tags: ["earnings"], reasonIds: ["earnings:p1"] }, 1000);
    expect((await signBody({ ...b }, k.priv)).sig).toBe(b.sig);
  });
});

describe("strict 스키마", () => {
  it("정상 글 통과", async () => expect((await post(1, 1000)).action).toBe("post"));
  it("미지 키·number 추가·형식 오류 거부", async () => {
    const k = await keysFor(1);
    const b = await buildPostBody(k, { ticker: STOCK, stance: "pos", tags: ["earnings"], reasonIds: ["earnings:p1"] }, 1000);
    expect(() => parseWriteBody({ ...b, extra: 1 })).toThrow();
    expect(() => parseWriteBody({ ...b, ts: 1.5 })).toThrow();
    expect(() => parseWriteBody({ ...b, tags: ["earnings", "dividend", "cycle"] })).toThrow();
    expect(() => parseWriteBody({ ...b, reasonIds: ["dividend:p1"] })).toThrow(); // 선택한 주제 밖 근거
    expect(() => parseWriteBody({ ...b, reasonIds: ["x"] })).toThrow();
    expect(() => parseWriteBody({ ...b, ticker: "ABCDEF" })).toThrow(); // 마스터 밖
    expect(() => parseWriteBody({ ...b, note: "a".repeat(101) })).toThrow();
    expect(() => parseWriteBody(null)).toThrow();
    expect(() => parseWriteBody({ ...b, action: "x" })).toThrow();
  });
  it("상품 구조는 ETF만", async () => {
    const k = await keysFor(1, ETF);
    const mk = (t: string) => buildPostBody(k, { ticker: t, stance: "watch", tags: ["product"], reasonIds: ["product:p1"] }, 1000);
    expect(parseWriteBody(await mk(ETF)).action).toBe("post");
    const bad = await mk(STOCK);
    expect(() => parseWriteBody(bad)).toThrow();
  });
});

describe("닉네임(spec 5절)", () => {
  it("같은 해시는 같은 닉네임이고 금지어를 포함하지 않는다", async () => {
    const h = (await keysFor(1)).h;
    expect(nicknameOf(h)).toBe(nicknameOf(h));
    const all = [...NICK_ADJECTIVES, ...NICK_ANIMALS].join(" ");
    for (const b of NICK_BANNED) expect(all.includes(b)).toBe(false);
  });
});

describe("L2 사람 글 텍스트 검사", () => {
  it("평범한 한마디는 통과", () => expect(validateHumanText("배당 소식이 궁금해요").ok).toBe(true));
  it("매매 권유·숫자는 거절", () => {
    expect(validateHumanText("지금 사야 해요").ok).toBe(false);
    expect(validateHumanText("목표가 50000원").ok).toBe(false);
    expect(validateHumanText("010-1234-5678 연락주세요").ok).toBe(false);
  });
});
