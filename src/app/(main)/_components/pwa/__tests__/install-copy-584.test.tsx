import { readFileSync } from "fs";
import path from "path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { INSTALL_COPY, InstallStepsPreview } from "../install-steps";

const root = path.resolve(__dirname, "../../..");
const read = (p: string) => readFileSync(path.resolve(root, p), "utf8");
const flow = read("_components/pwa/pwa-install-flow.tsx");
const prompt = read("_components/pwa/pwa-connect-prompt.tsx");

describe("#584 iOS 설치 대화 첫 화면", () => {
  it("3단계가 순서대로 한 줄씩, 1단계만 '지금'", () => {
    const html = renderToStaticMarkup(<InstallStepsPreview />);
    const i1 = html.indexOf("코드 만들기");
    const i2 = html.indexOf("공유 → 홈 화면에 추가");
    const i3 = html.indexOf("앱에서 붙여넣기");
    expect(i1).toBeGreaterThan(-1);
    expect(i2).toBeGreaterThan(i1);
    expect(i3).toBeGreaterThan(i2);
    expect(html.match(/지금/g)?.length).toBe(1);
    expect(html.indexOf("지금")).toBeLessThan(i2);
  });
  it("문구 표: 설명 1문장·PIN 아래 한 줄·1시간 한 줄", () => {
    expect(INSTALL_COPY.summary).toBe("앱으로 복사해요. 브라우저 기록은 그대로예요.");
    expect(INSTALL_COPY.pinNote).toBe("앱에서 코드를 열 때 한 번 입력해요.");
    expect(INSTALL_COPY.ttlNote).toBe("코드는 1시간 안에 앱에서 열어 주세요.");
    expect(flow).toContain("INSTALL_COPY.summary");
    expect(flow.indexOf("InstallStepsPreview />")).toBeLessThan(flow.indexOf("INSTALL_COPY.pinNote"));
    expect(flow.indexOf("INSTALL_COPY.pinNote")).toBeLessThan(flow.indexOf("INSTALL_COPY.ttlNote"));
  });
  it("제거 문구·단정 표현 0", () => {
    const all = flow + readFileSync(path.resolve(__dirname, "../install-steps.tsx"), "utf8");
    for (const gone of ["로컬 암호화되며", "다시 만들", "옮겨 갈게요", "1회성 비밀번호", "서버에서 지워지는"]) expect(all).not.toContain(gone);
    expect(all).not.toMatch(/절대|완벽|아무도|안전하게/);
  });
  it("'1시간'은 서버 once 토큰 TTL 상수와 일치", () => {
    const storage = readFileSync(path.resolve(root, "../../lib/cache-storage.ts"), "utf8");
    expect(storage).toMatch(/SHARE_ONCE_TTL_SECONDS = 3600;/);
    expect(INSTALL_COPY.ttlNote).toContain("1시간");
  });
  it("토큰·PIN·저장 로직 호출은 그대로", () => {
    expect(flow).toContain("generateShareArtifacts(pin || undefined, true)");
    expect(flow).toContain("`sync:${syncAssetId}`");
    expect(flow).toContain('pin.length !== 4');
  });
});

describe("#584 앱 첫 실행 붙여넣기 화면", () => {
  it("설명 한 문장, 일반=PIN·동기화 코드=금고 암호", () => {
    expect(INSTALL_COPY.launchPlain).toBe("복사한 코드를 붙여넣고 PIN 4자리를 입력해요.");
    expect(INSTALL_COPY.launchSync).toBe("복사한 코드를 붙여넣고 금고 암호를 입력해요.");
    expect(prompt).toContain('code.trim().startsWith("sync:") ? INSTALL_COPY.launchSync : INSTALL_COPY.launchPlain');
  });
  it("단계 표시·주의 박스 없음, 버튼·입력·건너뛰기 유지", () => {
    expect(prompt).not.toContain("InstallStepsPreview");
    expect(prompt).not.toContain("amber");
    for (const keep of ["코드 붙여넣기", "또는 코드 직접 입력 (sync: 또는 share:)", "자산 가져오기", "처음 사용해요 (빈 상태로 시작)"]) expect(prompt).toContain(keep);
  });
});

describe("#584 오류·인앱 안내", () => {
  it("다시 만들기 안내는 오류 화면(invalid-access)에만", () => {
    const page = read("../invalid-access/page.tsx");
    expect(page).toContain("앱 설치로 옮기던 중이라면 브라우저에서 코드를 다시 만들어 주세요.");
    expect(flow).not.toContain("다시 만들어 주세요");
    expect(prompt).not.toContain("다시 만들어 주세요");
  });
  it("B3 인앱 끝 문장은 숨김 아이콘 대신 '설정 → 알림'", () => {
    expect(flow).toContain("설정 → 알림");
    expect(flow).not.toContain("우측 상단의");
  });
  it("웰컴 첫 화면·인앱 게이트·카드·상단 아이콘은 변경 없음", () => {
    expect(read("_components/layout/onboarding/welcome-guide.tsx")).not.toMatch(/install-steps|INSTALL_COPY|PwaInstallFlow/);
    expect(read("_components/pwa/in-app-browser-gate.tsx")).not.toContain("install-steps");
    expect(read("_components/pwa/install-nudge.tsx")).not.toContain("install-steps");
  });
});
