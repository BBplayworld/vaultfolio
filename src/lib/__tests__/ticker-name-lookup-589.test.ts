import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { decideNameLookup, isTickerCodeInput, PICK_FROM_LIST_MSG, NAME_MISS_TOAST, NAME_MISS_LINE } from "@/lib/ticker-name-lookup";

const read = (p: string) => readFileSync(path.join(process.cwd(), "src", p), "utf8");
const r = (ticker: string, name: string) => ({ ticker, name });

describe("#589 종목코드 입력은 기존 경로", () => {
  it.each([
    ["005930", "domestic"], ["005930 삼성전자", "domestic"], ["0000D0", "isa"], ["AAPL", "foreign"], ["BRK.B", "foreign"], ["apple", "foreign"],
  ])("%s (%s) = 코드", (t, c) => expect(isTickerCodeInput(t, c)).toBe(true));
  it.each([
    ["삼성전자", "domestic"], ["TIGER 미국S&P500", "isa"], ["애플", "foreign"], ["Apple Inc", "foreign"],
  ])("%s (%s) = 이름", (t, c) => expect(isTickerCodeInput(t, c)).toBe(false));
});

describe("#589 이름 조회 판정", () => {
  it("이름이 정확히 일치하는 1건은 후보가 여럿이어도 자동 선택", () => {
    const d = decideNameLookup("삼성전자", [r("005930", "삼성전자"), r("005935", "삼성전자우")]);
    expect(d).toEqual({ kind: "select", result: r("005930", "삼성전자") });
  });
  it("공백·대소문자 차이는 같은 이름으로 본다", () => {
    expect(decideNameLookup("tiger 미국s&p500", [r("360750", "TIGER 미국S&P500"), r("360751", "TIGER 미국S&P500 레버리지")]).kind).toBe("select");
  });
  it("후보가 1건이면 자동 선택", () => {
    expect(decideNameLookup("삼성전", [r("005930", "삼성전자")]).kind).toBe("select");
  });
  it("후보 2건 이상이고 정확 일치가 없으면 자동 선택하지 않는다", () => {
    expect(decideNameLookup("삼성", [r("005930", "삼성전자"), r("005935", "삼성전자우")]).kind).toBe("ambiguous");
  });
  it("정확 일치가 2건이면 자동 선택하지 않는다", () => {
    expect(decideNameLookup("A", [r("1", "A"), r("2", "A")]).kind).toBe("ambiguous");
  });
  it("0건이면 none", () => {
    expect(decideNameLookup("없는종목", []).kind).toBe("none");
  });
  it("문구", () => {
    expect(PICK_FROM_LIST_MSG).toBe("목록에서 골라 주세요");
    expect(NAME_MISS_TOAST).toBe("주식 정보를 찾을 수 없어요. 이름이나 종목코드를 다시 확인해 보세요");
    expect(NAME_MISS_LINE).toBe("조회 실패 — 이름이나 종목코드를 다시 확인해 보세요.");
    expect(NAME_MISS_TOAST + NAME_MISS_LINE).not.toMatch(/목록에서 골라|직접 입력/);
  });
});

describe("#589 연결·저장 형식·다른 화면 회귀", () => {
  const si = read("app/(main)/_components/forms/asset-update/input/stock-input.tsx");
  it("조회 버튼은 handleLookup, 코드 입력은 fetchPrice 그대로", () => {
    expect(si).toContain("void handleLookup();");
    expect(si).toMatch(/isTickerCodeInput\(ticker, category\) \|\| !searchMarket\) \{\s*void fetchPrice\(ticker, category\);/);
  });
  it("자동 선택은 기존 selectResult(목록 선택과 같은 경로) — 저장 필드·onSubmit 변경 0", () => {
    expect(si).toContain("selectResult(decision.result);");
    expect(si).toContain('form.setValue("ticker", r.ticker);');
    expect(si).toContain('form.setValue("name", r.name);');
    expect(si).not.toMatch(/localStorage\.setItem\([^)]*ticker/);
  });
  it("애매하면 목록 재오픈 신호 + 안내, 0건은 이름 실패 문구(코드 실패 문구는 기존 유지)", () => {
    expect(si).toContain("setReopenSignal((n) => n + 1);");
    expect(si).toContain("toast.info(PICK_FROM_LIST_MSG)");
    expect(si).toContain('toast.error(NAME_MISS_TOAST, { className: "break-keep text-balance" })');
    expect(si).toMatch(/text-sm break-keep text-pretty \$\{ASSET_THEME\.warningText\}`\}>\{nameMiss/);
    expect(si).toContain('nameMiss ? NAME_MISS_LINE : "조회 실패 — 직접 입력해 주세요."');
  });
  it("검색 필드 reopenSignal은 기본 0 — 거래 입력(inline)은 넘기지 않아 동작 변경 0", () => {
    const f = read("app/(main)/_components/forms/common/ticker-search-field.tsx");
    expect(f).toContain("reopenSignal = 0");
    expect(f).toContain("if (reopenSignal > 0) runSearch(value);");
    expect(read("app/(main)/_components/forms/trade/trade-input.tsx")).not.toContain("reopenSignal");
  });
});

describe("5.273 #609 검색 실패는 0건과 분리", () => {
  const src = read("app/(main)/_components/forms/asset-update/input/stock-input.tsx");
  it("!res.ok·예외는 searchFailed → 오류 토스트, 0건 문구(NAME_MISS)는 판정 none일 때만", () => {
    expect(src).toContain("searchFailed = true");
    expect(src).toMatch(/if \(searchFailed\) \{\s*setLookupState\("failed"\);\s*toast\.error\("조회 중 오류가 발생했습니다\."\)/);
    expect(src).not.toMatch(/searchFailed[\s\S]{0,120}setNameMiss\(true\)/);
  });
  it("조회 단추 접근 이름 `종목 조회`, 실패 줄 testid·data-state", () => {
    expect(src).toContain('aria-label="종목 조회"');
    expect(src).toContain('data-testid="stock-lookup-btn"');
    expect(src).toContain('data-testid="stock-lookup-fail-line"');
  });
});
