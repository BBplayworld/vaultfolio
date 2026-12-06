// 5.236 C — 동기화 코드 카드 문구는 실제 동작(다른 기기·홈 화면 앱, 금고 암호 함께)과 맞다. '네이티브 앱'은 없다.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const src = readFileSync("src/app/(main)/_components/functions/cloud-sync/cloud-sync-menu-entry.tsx", "utf8");
describe("동기화 코드 카드 문구", () => {
  it("제목", () => { expect(src).toContain("동기화 코드\n"); expect(src).not.toContain("PWA/네이티브"); });
  it("본문", () => {
    expect(src).toContain("다른 기기나 홈 화면에 추가한 앱에서 처음 연결할 때(또는 초기화 후) 이 코드와 금고 암호를 넣으면 자산을 가져와 동기화를 이어 가요.");
    expect(src).not.toContain("네이티브");
  });
});
