// 5.269 qa D5 — 접힘 A(`still`)만 음수를 `−`로, 홈·결산 등 다른 사용처(접힌 `외 N개` 목록 포함)는 ASCII `-` 유지
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CauseBarRows, type CauseBarRow } from "../change-hero";

const rows: CauseBarRow[] = [
  { key: "a", label: "주식 매수", amount: -3_000_000 },
  { key: "b", label: "대출 상환", amount: -2_000_000 },
  { key: "c", label: "현금 변동", amount: -1_000_000 },
  { key: "d", label: "기타 변동", amount: -500_000 },
];
const total = rows.reduce((t, r) => t + r.amount, 0);
const amounts = (html: string) => [...html.matchAll(/tabular-nums[^"]*">([^<]*원)<\/span>/g)].map((m) => m[1]);

describe("CauseBarRows 음수 표기 범위(D5)", () => {
  it("기본(홈·결산): 상위·접힌 목록 모두 ASCII - (이전과 같음)", () => {
    const html = renderToStaticMarkup(<CauseBarRows rows={rows} total={total} groupEstimated={false} />);
    const a = amounts(html);
    expect(a.length).toBeGreaterThan(0);
    for (const t of a) expect(t.startsWith("−")).toBe(false);
    expect(html).toMatch(/-[\d,]+원/);
  });
  it("still(성적표 접힘 A): 상위 행 음수는 −", () => {
    const html = renderToStaticMarkup(<CauseBarRows rows={rows.slice(0, 2)} total={-5_000_000} groupEstimated={false} keepOrder still />);
    expect(html).toMatch(/−[\d,]+원/);
    expect(html).not.toMatch(/>-[\d,]+원/);
  });
});
