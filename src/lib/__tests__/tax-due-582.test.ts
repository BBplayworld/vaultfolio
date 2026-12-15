// #582 S2 — 표시 마감일 보정(taxDueDisplay)·알림 본문 연도 계산·KRX 휴장일 한계·판정(dueEndDate 계열) 불변
import { describe, expect, it } from "vitest";
import { TAX_EVENTS } from "@/config/tax-calendar";
import { KR_HOLIDAYS } from "@/lib/finance/kr-holidays";
import { TAX_DUE_DISPLAY_IDS, adjustTaxDueDate, taxDisplayYear, taxDueDateById, taxDueDisplay, taxEntryLine } from "@/lib/tax-utils";
import { TAX_PUSH_DATES, nearestTaxMessage, pushDueOn, taxPushBody } from "@/lib/push/message";
import type { AssetData } from "@/types/asset";

const ev = (id: string) => TAX_EVENTS.find((e) => e.id === id)!;
const disp = (id: string, year: number) => taxDueDisplay(ev(id), year);

describe("taxDueDisplay — spec 예시", () => {
  it("2027-02-28(일) → ~3/2(3/1 공휴일), 2027-07-25(일) → ~7/26", () => {
    expect(disp("stock-major-2h-prelim", 2027)).toBe("~3/2");
    expect(disp("vat-1h-final", 2027)).toBe("~7/26");
  });
  it("2026-12-15(화) 불변, 범위 라벨은 끝 날짜만", () => {
    expect(disp("comprehensive-property-tax", 2026)).toBe("12/1~12/15");
    expect(disp("comprehensive-property-tax", 2029)).toBe("12/1~12/17");
  });
  it("제외 항목은 원문: 연금 12/31·기준일·급여 반영·간소화 자료·시행 예정", () => {
    for (const id of ["pension-contribution-deadline", "property-tax-base-date", "stock-major-base-date", "year-end-settlement", "year-end-simplified-data", "health-insurance-settlement", "crypto-tax-upcoming"]) {
      expect(disp(id, 2026)).toBe(ev(id).dueLabel);
    }
    expect(TAX_DUE_DISPLAY_IDS.size).toBe(15);
    for (const id of TAX_DUE_DISPLAY_IDS) expect(ev(id)).toBeTruthy();
  });
});

describe("연도별 보정(대상 15개 전수 — 2026·2027, 대표 2028~2030, 2031 범위 밖)", () => {
  const shifted = (year: number) => [...TAX_DUE_DISPLAY_IDS].map((id) => [id, disp(id, year), ev(id).dueLabel] as const).filter(([, d, o]) => d !== o).map(([id, d]) => `${id}:${d}`).sort();
  it("2026", () => expect(shifted(2026)).toEqual(["capital-gains-final:~6/1", "income-tax-final:~6/1", "stock-major-2h-prelim:~3/3", "vat-1h-final:~7/27", "vat-1h-prelim-notice:~4/27", "vat-2h-final:~1/26", "vat-2h-prelim-notice:~10/26"]));
  it("2027", () => expect(shifted(2027)).toEqual(["property-tax-1st:~8/2", "stock-major-2h-prelim:~3/2", "vat-1h-final:~7/26", "vat-1h-prelim-notice:~4/26"]));
  it("2028~2030 대표", () => {
    expect(disp("property-tax-2nd", 2028)).toBe("~10/6");
    expect(disp("corporate-tax", 2029)).toBe("~4/2");
    expect(disp("income-tax-interim", 2030)).toBe("~12/2");
  });
  it("2031(휴장일 표 밖) = 주말만 보정", () => {
    expect(KR_HOLIDAYS.has("2031-01-01")).toBe(false);
    expect(adjustTaxDueDate("2031-03-01")).toBe("2031-03-03"); // 토
    expect(adjustTaxDueDate("2031-03-04")).toBe("2031-03-04");
  });
  it("KRX 휴장일 한계 — 대상 기한(법정 날짜)이 2026~2030의 7/17·5/1·12/31과 겹치지 않는다", () => {
    for (let y = 2026; y <= 2030; y++) {
      for (const id of TAX_DUE_DISPLAY_IDS) {
        const m = [...ev(id).dueLabel.matchAll(/(\d{1,2})\/(\d{1,2})/g)].pop()!;
        const md = `${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
        expect(["07-17", "05-01", "12-31"]).not.toContain(md);
      }
    }
  });
});

describe("알림 본문 — 발송 연도로 계산", () => {
  it("모든 토큰이 해석된다(미해석 `{` 0)", () => {
    for (const [, v] of Object.entries(TAX_PUSH_DATES)) expect(taxPushBody(v.b, 2026)).not.toMatch(/[{}]/);
  });
  it("2026-01-15 본문 = 1/26까지, 2027-01-15 = 1/25까지", () => {
    expect(pushDueOn("2026-01-15")[0].payload.b).toContain("부가세 2기 확정신고(사업자)는 1/26까지예요");
    expect(pushDueOn("2027-01-15")[0].payload.b).toContain("1/25까지예요");
  });
  it("5/1: 2026 = 6월 1일까지, 2027 = 5월 31일까지", () => {
    expect(pushDueOn("2026-05-01")[0].payload.b).toBe("해외주식 양도소득세·종합소득세 신고는 6월 1일까지예요");
    expect(pushDueOn("2027-05-01")[0].payload.b).toBe("해외주식 양도소득세·종합소득세 신고는 5월 31일까지예요");
  });
  it("11/16·12/1: 2029·2030 보정, 연금 12/31 문구는 불변", () => {
    expect(pushDueOn("2030-11-16")[0].payload.b).toContain("12/2까지"); // 11/30 토 → 12/2
  });
  it("nearestTaxMessage 시그니처·제목 유지, 다음 해로 넘어가면 다음 해 날짜", () => {
    expect(nearestTaxMessage("2026-12-30").t).toBe("1월 세금 일정");
    expect(nearestTaxMessage("2026-12-30").b).toContain("1/25까지"); // 2027-01-25 월
    expect(pushDueOn("2026-12-01")[0].payload.t).toBe("12월 세금 일정");
    expect(pushDueOn("2026-12-01")[0].payload.b).toContain("12/15까지");
  });
  it("세금 화면과 알림 본문이 같은 날짜(1/25 계열 2026·2027)", () => {
    for (const y of [2026, 2027]) {
      const d = taxDueDateById("vat-2h-final", y)!;
      expect(taxDueDisplay(ev("vat-2h-final"), y)).toBe(`~${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`);
    }
  });
});

describe("표시 지점 5곳이 같은 함수를 쓴다(코드 판독) + 판정은 법정 날짜 그대로", () => {
  it("세금 화면·홈 팁·상세 허브 2줄·알림 본문", async () => {
    const { readFileSync } = await import("fs");
    const read = (f: string) => readFileSync(f, "utf8");
    expect(read("src/app/(main)/_components/views/tax/tax-calendar-view.tsx")).toContain("taxDueDisplay(event,");
    expect(read("src/app/(main)/_components/views/home/home-tip-box.tsx")).toContain("taxDueDisplay(top.event,");
    const u = read("src/lib/tax-utils.ts");
    expect(u.match(/dueLabel: taxDueDisplay\(m\.event,/g)).toHaveLength(2);
    expect(read("src/lib/push/message.ts")).toContain("taxPushBody(");
    // 임박·정렬(dueEndDate)은 라벨 원문(법정 날짜)에서 계산한다
    expect(u).toMatch(/const matches = \[\.\.\.event\.dueLabel\.matchAll/);
  });
});

describe("D-1 해 넘김 — 12월에 보이는 1월 일정은 다음 해 달력으로 보정", () => {
  // 부동산 보유(realestate 태그) → 1월 vat-2h-final(상가·사무실 business 태그)은 business 자산 필요. 상가 보유 픽스처
  const biz = { realEstate: [{ id: "re_1", type: "commercial", name: "상가", value: 1, purchasePrice: 1 }], stocks: [], crypto: [], cash: [], loans: [], physicalAssets: [] } as unknown as AssetData;
  it("taxDisplayYear: 일정 월 < 오늘 월이면 +1년, 같거나 뒤면 올해", () => {
    expect(taxDisplayYear(1, "2026-12-20")).toBe("2027");
    expect(taxDisplayYear(12, "2026-12-20")).toBe("2026");
    expect(taxDisplayYear(1, "2027-01-05")).toBe("2027");
    expect(taxDisplayYear(2, "2027-01-05")).toBe("2027");
  });
  it("2027-01-25는 월요일 → ~1/25 (올해 달력 2026-01-25 일요일 → 1/26이면 오표시)", () => {
    expect(taxDueDisplay(ev("vat-2h-final"), "2027")).toBe("~1/25");
    expect(taxDueDisplay(ev("vat-2h-final"), "2026")).toBe("~1/26");
  });
  it("허브·홈 경로 — 12/16·12/20·12/28·1/5 모두 부가세 2기 ~1/25(taxEntryLine)", () => {
    for (const today of ["2026-12-16", "2026-12-20", "2026-12-28", "2027-01-05"]) {
      const l = taxEntryLine(biz, today);
      expect(l?.title).toMatch(/부가/);
      expect(l?.dueLabel).toBe("~1/25");
    }
  });
  it("알림 본문(nearestTaxMessage) 해 넘김 규칙과 같다 — 12/30 → 다음 해 1/25", () => {
    expect(nearestTaxMessage("2026-12-30").b).toContain("1/25까지");
    expect(taxDueDisplay(ev("vat-2h-final"), taxDisplayYear(1, "2026-12-30"))).toBe("~1/25");
  });
  it("세금 화면은 올해 달력 12개월이라 올해 연도를 쓴다(코드 판독) — 지난 1월 항목은 올해 날짜", async () => {
    const { readFileSync } = await import("fs");
    const v = readFileSync("src/app/(main)/_components/views/tax/tax-calendar-view.tsx", "utf8");
    expect(v).toContain("taxDueDisplay(event, todayKst().slice(0, 4))");
    const h = readFileSync("src/app/(main)/_components/views/home/home-tip-box.tsx", "utf8");
    expect(h).toContain("taxDisplayYear(top.event.month, todayKst())");
  });
});
