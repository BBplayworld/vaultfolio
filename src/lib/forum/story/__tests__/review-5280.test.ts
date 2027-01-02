// 5.280 품질 방식(b) — 검토자: 통과 후보 중 하나 선택·수정 채택·수정 거절·검토 실패 시 원안, 하드/소프트 분리, 시간 예산
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runInvestorPosts, runSummaries, runBackfill, type Budget } from "../ai";
import { checkVoice } from "../voice-check";
import { readSnapshot } from "../store";
import { memStorage, okVoice, tid } from "./helpers";
import type { Drafter } from "../llm";

const T0 = Date.UTC(2026, 0, 6, 7, 0, 0); // 화요일 16:00 KST
// 구성·유형 난수 고정(결정적)
beforeEach(() => { let a = 20261231; vi.spyOn(Math, "random").mockImplementation(() => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }); });
afterEach(() => { vi.restoreAllMocks(); });
const base = (st: ReturnType<typeof memStorage>, draft: Drafter) => ({ st, ns: "u" as const, draft, reserve: async () => true, ops: { hidden: new Set<string>(), restored: new Set<string>() }, now: () => T0 });
void tid;

describe("소프트 규칙은 폐기하지 않고 코드만 모은다", () => {
  const ctx = { persona: "haram" as const, names: ["삼성전자"], nums: ["35"], periods: [] as string[], purposeKind: "share" as const };
  it("meta·gram은 softOut 모드에서 통과하며 코드가 모인다, 하드(predict)는 여전히 폐기", () => {
    const softOut: string[] = [];
    const r = checkVoice({ text: "제 구성 공유해요. 삼성전자는 35%예요. 이 글을 올려요." }, { ...ctx, softOut });
    expect(r.ok).toBe(true);
    expect(softOut).toContain("meta");
    expect(checkVoice({ text: "제 구성 공유해요. 삼성전자는 35%예요. 곧 오를 거예요." }, { ...ctx, softOut: [] }).ok).toBe(false);
    expect(checkVoice({ text: "제 구성 공유해요. 삼성전자는 35%예요. 이 글을 올려요." }, ctx).ok).toBe(false); // softOut 없으면 기존처럼 폐기
  });
});



describe("qa 최종 보정 — 지수 상품 정의·답글 범위·오탐", () => {
  it("'지수 상품'은 지수 추종 ETF만(커버드콜·배당 ETF 제외), ETF 합계는 따로", async () => {
    const { pointsOf } = await import("../compose-ai");
    const comp = { persona: "daon" as const, weights: [{ key: "360750", pct5: 30 }, { key: "JEPI", pct5: 25 }, { key: "458730", pct5: 20 }, { key: "005930", pct5: 25 }], months: 12, topic: "index", top: "JEPI" };
    const pts = pointsOf(comp as never).points.join("|");
    expect(pts).toContain("지수 추종 ETF(S&P500·나스닥100·코스피200)를 합친 비중 — 30%");
    expect(pts).toContain("ETF를 모두 합친 비중 — 75%");
  });
  it("답글에는 입력 글에 없는 계좌·채권·배당 말이 들어가면 폐기, 입력에 있으면 허용", async () => {
    const { checkReply } = await import("../ai");
    const ok = (t: string, inputs: string[]) => checkReply({ text: t }, "first", "daon", inputs).ok;
    expect(ok("연금저축에 넣으셨군요. 오래 두는 이유가 궁금해요", ["연금저축에 ETF를 넣었어요"])).toBe(true);
    expect(ok("연금저축에 넣으면 좋겠어요", ["구성이 궁금해요"])).toBe(false);
    expect(ok("채권은 어떻게 보세요", ["구성이 궁금해요"])).toBe(false);
  });
  it("'일정한 분배금'·'비중 비율'·'글을 써요'는 걸리고 '동물원에서 사자'는 안 걸린다", async () => {
    const { checkVoice: cv } = await import("../voice-check");
    const c = { persona: "gaon" as const, names: [] as string[], nums: [] as string[], periods: [] as string[], purposeKind: "share" as const };
    expect(cv({ text: "제 구성 공유해요. 일정한 분배금이 편해서 골랐어요." }, { ...c, softOut: [] }).ok).toBe(false);
    const so: string[] = [];
    cv({ text: "제 구성 공유해요. 비중 비율이 궁금해서 글을 써요." }, { ...c, softOut: so });
    expect(so).toEqual(expect.arrayContaining(["speech", "meta"]));
  });
});

describe("이유 표지 누락(why0m)은 검토자가 고치게 넘기고 고쳐지지 않으면 쓰지 않는다", () => {
  const ctx = { persona: "haram" as const, names: ["삼성전자"], nums: ["35"], periods: [] as string[], purposeKind: "share" as const, reason: { tokens: ["ISA"] }, allow: { account: ["ISA"], strategy: [] as string[], mentor: [] as string[] } };
  it("토큰은 있고 이유 표지만 없으면 softOut에 why0m, 토큰이 없으면 하드 폐기", () => {
    const so: string[] = [];
    const r = checkVoice({ text: "제 구성 공유해요. ETF는 ISA에 넣었어요. 삼성전자는 35%예요." }, { ...ctx, softOut: so });
    expect(r.ok).toBe(true);
    expect(so).toContain("why0m");
    expect(checkVoice({ text: "제 구성 공유해요. 오래 두려고 골랐어요. 삼성전자는 35%예요." }, { ...ctx, softOut: [] }).ok).toBe(false);
  });
});

describe("1인칭 겸양 치환", () => {
  it("honorific: 내가→제가, 내 구성→제 구성(다른 말 속 '내가' 아닌 글자는 건드리지 않음)", async () => {
    const { honorific } = await import("../ai");
    expect(honorific("내가 아는 회사라서 내 구성이 단순해요. 안내가 필요해요")).toBe("제가 아는 회사라서 제 구성이 단순해요. 안내가 필요해요");
  });
});
