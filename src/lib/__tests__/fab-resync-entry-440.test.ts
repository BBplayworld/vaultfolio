// #440 FAB 갱신 입구 정리 — 정적 소스 단언 (A: 이름 통일·허브 정리·보유자 직접 추가 이름)
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(path.join(__dirname, "../../", p), "utf8");
const fab = read("app/(main)/_components/layout/floating/floating-add-button.tsx");
const ctx = read("app/(main)/_components/forms/asset-update/input/crypto-tx-input.tsx");

describe("#440 A — 허브·이름 통일", () => {
  it("허브에서 안내 줄·InfoHint는 사라지고 행 2개와 적용 환율 카드가 남는다", () => {
    expect(fab).not.toMatch(/헷갈리|InfoHint/);
    expect(fab).toMatch(/적용 환율/);
    expect(fab).toMatch(/exchangeRates\.USD/);
    expect(fab).toMatch(/data-testid="fab-hub-resync-row"/);
    expect(fab).toMatch(/data-testid="fab-hub-trade-row"/);
    expect(fab).toMatch(/잔고 그대로 · 거래 기록 안 남음/);
  });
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
  it("목록 보조줄 이름은 맞추기", () => {
    expect(fab).toMatch(/"오늘 맞춤" : "맞추기"/);
  });
  it("부동산·실물은 보유해도 보조줄이 추가(신규 폼으로 열리므로)", () => {
    expect(fab).toMatch(/!held \|\| type === "real-estate" \|\| type === "physical" \? "추가"/);
  });
  it("methodHeld는 표시 전용 — handleMethodSelect 본문에서 읽지 않고 track 호출은 3곳 그대로", () => {
    const body = fab.slice(fab.indexOf("const handleMethodSelect"), fab.indexOf("const selectedAsset"));
    expect(body).not.toMatch(/methodHeld/);
    expect(fab.match(/track\(/g)).toHaveLength(3);
    expect(fab.match(/handoffRef\.current = true/g)).toHaveLength(3);
  });
});

describe("#440 B — 보유자 직행", () => {
  it("열 때 신선값으로 판정해 목록으로 연다(버튼·이벤트 두 경로, category 지정은 제외)", () => {
    expect(fab).toMatch(/opts\?\.direct && heldRefreshCategories\(getAssetData\(\)\)\.length > 0/);
    expect(fab.match(/openSheet\(\{ direct: true \}\)/g)).toHaveLength(2);
    expect(fab).toMatch(/openSheet\(\{ direct: !category \}\)/);
  });
  it("resetState가 directList를 해제한다", () => {
    const body = fab.slice(fab.indexOf("const resetState"), fab.indexOf("const holdingsView"));
    expect(body).toMatch(/setDirectList\(false\)/);
  });
  it("직행 목록: 캡션·sticky 거래 푸터는 복귀 모드에서 숨고, 이전으로는 직행이 아닐 때만", () => {
    expect(fab).toMatch(/directList && !resumeNotice && \(/);
    expect(fab).toMatch(/\) : directList \? \(/);
    expect(fab).toMatch(/data-testid="fab-holdings-trade-row"/);
    expect(fab).toMatch(/data-testid="fab-holdings-trade-footer"/);
    expect(fab).toMatch(/sticky bottom-0/);
    expect(fab).toMatch(/step === "holdings" && directList && !resumeNotice \? "pb-0" : "pb-10"/);
  });
  it("거래 목록 이전으로는 직행이면 목록, 아니면 허브", () => {
    expect(fab).toMatch(/setStep\(directList \? "holdings" : "hub"\)/);
  });
  it("복귀 포커스·handoff·track 불변, 저장 키 미사용", () => {
    expect(fab.match(/handoffRef\.current = true/g)).toHaveLength(3);
    expect(fab.match(/category: "resync_continue"/g)).toHaveLength(1);
    expect(fab).not.toMatch(/localStorage|STORAGE_KEYS/);
  });
});
