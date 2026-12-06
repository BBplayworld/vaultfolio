// #440 FAB 갱신 입구 정리 — 정적 소스 단언. 5.238 2단계에서 허브·직행 분기·연필이 사라져(첫 화면 단일) 해당 단언은 fab-home-5238.test.ts로 이관
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(path.join(__dirname, "../../", p), "utf8");
const fab = read("app/(main)/_components/layout/floating/floating-add-button.tsx");
const ctx = read("app/(main)/_components/forms/asset-update/input/crypto-tx-input.tsx");

describe("#440 — 이름 통일·방법 시트", () => {
  it("옛 이름이 없다", () => {
    for (const src of [fab, ctx]) expect(src).not.toMatch(new RegExp(["보유 현황 업", "데이트|잔고 재동", "기화|재동기화하"].join("") + "세요"));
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
  it("methodHeld는 표시 전용 — handleMethodSelect 본문에서 읽지 않고 track 호출은 4곳(열기 GA 포함)", () => {
    const body = fab.slice(fab.indexOf("const handleMethodSelect"), fab.indexOf("const selectedAsset"));
    expect(body).not.toMatch(/methodHeld/);
    expect(fab.match(/track\(/g)).toHaveLength(4);
    expect(fab.match(/handoffRef\.current = true/g)).toHaveLength(4);
  });
  it("복귀 포커스·track 불변, 저장 키 미사용", () => {
    expect(fab.match(/category: "resync_continue"/g)).toHaveLength(1);
    expect(fab).not.toMatch(/localStorage|STORAGE_KEYS/);
  });
});
