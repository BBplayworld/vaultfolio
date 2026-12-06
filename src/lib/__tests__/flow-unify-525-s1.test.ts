// 5.242 #525 흐름 통일 ① — 방식 선택 큰 행·헤더 뒤로, 세그먼트(SEGMENT 토큰), 예상 잔액 위치
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const F = path.resolve(__dirname, "../../app/(main)/_components/");
const r = (rel: string) => readFileSync(path.join(F, rel), "utf8");
const fab = r("layout/floating/floating-add-button.tsx");
const methodSel = fab.slice(fab.indexOf('{step === "select-method" && ('));

describe("방식 선택(FAB select-method)", () => {
  it("카드·text-primary 아이콘·이전으로 버튼 없음, 큰 행(min-h-16)·헤더 뒤로", () => {
    expect(methodSel).not.toMatch(/bg-card|shadow-xs|LAYER_ACTION_DARK|LAYER_GHOST_DARK|text-primary|이전으로/);
    expect(methodSel).toContain("ROW_BIG");
    expect(fab).toMatch(/ROW_BIG = "[^"]*min-h-16[^"]*tap-row"/);
    expect(fab).toMatch(/step === "select-method"\)[\s\S]{0,40}asset-update-back|\(step === "update" \|\| step === "trade" \|\| step === "select-method"\)/);
  });
  it("문구 불변", () => {
    for (const t of ["스크린샷 가져오기", "화면 자동 인식", "잔액 직접 맞추기", "새 종목 직접 추가", "직접 입력", "숫자로 직접 입력"]) expect(methodSel).toContain(t);
  });
});

describe("거래 방식 선택 카드(trade-input·crypto-tx-input)", () => {
  for (const f of ["forms/trade/trade-input.tsx", "forms/asset-update/input/crypto-tx-input.tsx"]) {
    it(f, () => {
      const s = r(f);
      const i = s.indexOf('mode === "select" && (');
      const sel = s.slice(i, i + 2200);
      expect(sel).not.toMatch(/bg-muted\/60|LAYER_ACTION_DARK|text-primary/);
      expect(sel).toContain("min-h-16");
      expect(sel).toContain("tap-row");
    });
  }
});

describe("세그먼트 — SEGMENT 토큰(InlineSelector), brand 채움 금지", () => {
  it("입금/출금·상환/추가 대출", () => {
    for (const f of ["forms/asset-update/input/cash-tx-input.tsx", "forms/asset-update/input/loan-tx-input.tsx"]) {
      const s = r(f);
      expect(s, f).toContain("<InlineSelector");
      expect(s, f).not.toMatch(/variant=\{field\.value === "(deposit|repay)" \? "brand"/);
    }
  });
  it("스크린샷 가져오기 4종·거래 2종의 토글·중복 처리", () => {
    for (const f of ["stock-screenshot-import", "crypto-screenshot-import", "cash-screenshot-import", "loan-screenshot-import"].map((n) => `forms/asset-update/screenshot/${n}.tsx`).filter((x) => /stock|crypto/.test(x)).concat(["forms/trade/trade-screenshot-import.tsx", "forms/trade/crypto-trade-screenshot-import.tsx"])) {
      const s = r(f);
      expect(s, f).toContain("<InlineSelector");
      expect(s, f).not.toContain("bg-brand text-primary-foreground font-semibold");
    }
  });
});

describe("예상 잔액은 금액 입력 바로 아래(375×667에서 스크롤 없이)", () => {
  it("cash-tx·loan-tx: 금액 필드 다음에 예상 잔액 블록, 반영 체크박스·날짜보다 앞", () => {
    for (const f of ["forms/asset-update/input/cash-tx-input.tsx", "forms/asset-update/input/loan-tx-input.tsx"]) {
      const s = r(f);
      const amount = s.indexOf('name="amount"');
      const est = s.indexOf("반영 후 예상 잔액");
      const date = s.indexOf('name="date"');
      expect(est, f).toBeGreaterThan(amount);
      expect(est, f).toBeLessThan(date);
    }
  });
});
