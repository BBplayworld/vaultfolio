// #582 S1 — 켜기 대화 공용 분리(설정 화면 동작 diff 0) 코드 판독. node 환경이라 DOM 상호작용은 qa preview에서 본다
import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";

const D = "src/app/(main)/_components/header-menu/";
const dialogs = readFileSync(`${D}notify-dialogs.tsx`, "utf8");
const section = readFileSync(`${D}notify-section.tsx`, "utf8");

describe("NotifyDialogs 분리", () => {
  it("설정 화면이 쓰던 testId·문구·토스트·GA가 대화 컴포넌트로 그대로 옮겨졌다", () => {
    for (const id of ["notify-enable-dialog", "notify-denied-dialog", "notify-targets-dialog", "notify-enable-confirm", "notify-targets-save", "notify-target-count", "notify-cond", "notify-preview-card"]) {
      expect(dialogs).toContain(id);
    }
    for (const t of ["알림을 켰어요", "알림 종류를 저장했어요", "잠시 후 다시 시도해 주세요", "push_denied", "받을 알림을 골라 주세요", "이 설정은 이 기기에서만 적용돼요."]) expect(dialogs).toContain(t);
  });
  it("설정 경로의 push_on은 method 없이, 화면 입구 경로만 method를 더한다", () => {
    expect(dialogs).toContain('gaMethod ? { category: "push_on", method: gaMethod } : { category: "push_on" }');
  });
  it("NotifySection은 구독·저장 호출을 직접 하지 않고 끄기 경로·행 동작은 그대로", () => {
    expect(section).not.toMatch(/enablePush|updatePushTargets/);
    expect(section).toContain("unsubscribePush(true)");
    expect(section).toContain('track("feature_use", { category: "push_off" })');
    expect(section).toContain("<NotifyDialogs");
    expect(section).toContain('export { CondRadios } from "./notify-dialogs"');
  });
  it("열 때마다 새 시작(seed.key)이고 켜기 안내는 빈 선택·daily로 시작", () => {
    expect(section).toContain('sel: [], cond: "daily"');
    expect(dialogs).toContain("key={props.seed.key}");
  });
  it("설정 미리보기는 오늘 기준 — 하드코딩 날짜 0, 아침 제목은 제목 규칙의 항목을 포함", () => {
    expect(dialogs).not.toContain("11/24 아침 시장");
    expect(dialogs).toContain("buildSettleMessage(today)");
    expect(dialogs).toContain("아침 시장 · 나스닥 +1.1%");
  });
});
