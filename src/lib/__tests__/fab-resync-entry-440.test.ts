// #440 FAB 갱신 입구 정리 — 정적 소스 단언 (A: 이름 통일·허브 정리·보유자 직접 추가 이름)
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(path.join(__dirname, "../../", p), "utf8");
const fab = read("app/(main)/_components/layout/floating/floating-add-button.tsx");
const ctx = read("app/(main)/_components/forms/asset-update/input/crypto-tx-input.tsx");

describe("#440 A — 허브·이름 통일", () => {
  it("허브에서 안내 줄·InfoHint·환율 카드가 사라지고 행 2개만 남는다", () => {
    expect(fab).not.toMatch(/헷갈리나요|InfoHint|exchangeRate|BadgeDollarSign|적용 환율/);
    expect(fab).toMatch(/data-testid="fab-hub-resync-row"/);
    expect(fab).toMatch(/data-testid="fab-hub-trade-row"/);
    expect(fab).toMatch(/잔고 그대로 · 거래 기록 안 남음/);
  });
  it("옛 이름이 없다", () => {
    for (const src of [fab, ctx]) expect(src).not.toMatch(/보유 현황 업데이트|잔고 재동기화|재동기화하세요/);
    expect(ctx).toMatch(/보유 현황 맞추기 › 암호화폐/);
  });
  it("방법 시트: 보유자는 맞추기 제목·새 종목/코인 직접 추가, 0건은 기존 문구", () => {
    expect(fab).toMatch(/holderResync \|\| methodHeld\) return `\$\{selectedAsset\?\.label\} 맞추기`/);
    expect(fab).toMatch(/return `\$\{selectedAsset\?\.label\} 추가`/);
    expect(fab).toMatch(/새 코인 직접 추가/);
    expect(fab).toMatch(/새 종목 직접 추가/);
    expect(fab).toMatch(/있는 종목은 상세에서 고쳐요/);
    expect(fab).toMatch(/잔액 직접 맞추기/);
    expect(fab).toMatch(/"직접 입력"/);
    expect(fab).toMatch(/"숫자로 직접 입력"/);
  });
  it("목록 보조줄 이름은 맞추기", () => {
    expect(fab).toMatch(/"오늘 맞춤" : "맞추기"/);
  });
  it("methodHeld는 표시 전용 — handleMethodSelect 본문에서 읽지 않고 track 호출은 3곳 그대로", () => {
    const body = fab.slice(fab.indexOf("const handleMethodSelect"), fab.indexOf("const selectedAsset"));
    expect(body).not.toMatch(/methodHeld/);
    expect(fab.match(/track\(/g)).toHaveLength(3);
    expect(fab.match(/handoffRef\.current = true/g)).toHaveLength(3);
  });
});
