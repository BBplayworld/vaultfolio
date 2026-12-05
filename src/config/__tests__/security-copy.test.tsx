// #61 보안 안내 문구 정정 — node 환경(jsdom 없음): 정적 마크업·grep으로 검사.
import { describe, expect, it, vi } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

// 다이얼로그는 포털이라 정적 렌더가 비어 나온다 → 자식만 그대로 렌더하는 대체 모듈
vi.mock("@/components/ui/dialog", () => {
  const Pass = ({ children, className }: { children?: React.ReactNode; className?: string }) => <div className={className}>{children}</div>;
  return { Dialog: Pass, DialogContent: Pass, DialogHeader: Pass, DialogTitle: Pass, DialogDescription: Pass };
});
// 동기화 메뉴: preview에서는 cs.enabled=false라 렌더되지 않음 → enabled=true mock으로 문구 확인(알려진 한계 대체 검증)
vi.mock("@/lib/cloud-sync/cloud-sync-provider", () => ({
  useCloudSync: () => ({ enabled: true, status: "none", assetId: null, syncLink: null, setShowConnectDialog: () => {} }),
}));
vi.mock("@/app/(main)/_components/pwa/pwa-guide-illustrations", () => ({ SyncSetupAnimation: () => null }));

import {
  SECURITY_COPY,
  SECURITY_FACTS,
  APP_GUIDE_SECURITY_DESC,
  SYNC_MENU_SECURITY_DESC,
  SCREENSHOT_UPLOAD_NOTICE,
  RATIO_PREVIEW_UPLOAD_NOTICE,
} from "../security-copy";
import { AppGuide, AppGuideContent } from "@/app/(main)/_components/header-menu/app-guide";
import { CloudSyncMenuEntry } from "@/app/(main)/_components/functions/cloud-sync/cloud-sync-menu-entry";
import { APP_CONFIG } from "../app";
import manifest from "@/app/manifest";

const ROOT = path.resolve(__dirname, "../../..");
const MAIN = "src/app/(main)/_components";
const UPLOAD_FILES = ["stock", "crypto", "cash", "loan"].map((k) => `${MAIN}/forms/asset-update/screenshot/${k}-screenshot-import.tsx`);
const EDITED_FILES = [
  `${MAIN}/layout/onboarding/welcome-guide.tsx`,
  `${MAIN}/header-menu/app-guide.tsx`,
  `${MAIN}/layout/ui/security-fact-list.tsx`,
  `${MAIN}/layout/onboarding/welcome-intro.tsx`,
  `${MAIN}/functions/cloud-sync/cloud-sync-menu-entry.tsx`,
  ...UPLOAD_FILES,
  "src/config/security-copy.ts",
];
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

// 문자열 리터럴·JSX 텍스트만 남긴다(주석 제거). 코드 식별자 blob·pubKey 오탐을 피하려고 대상 파일도 한정한다.
const stripComments = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) return name === "__tests__" ? [] : walk(p);
    return /\.(ts|tsx)$/.test(name) ? [p] : [];
  });
}

describe("구 문구 제거(완료 기준 1)", () => {
  it.each(EDITED_FILES)("%s", (rel) => {
    const src = stripComments(read(rel));
    for (const w of ["절대 벗어나지", "원천 불가", "문제없습니다", "(blob)", "(pubKey)", "E2EE 암호학적", "영지식", "PBKDF2"]) {
      expect(src).not.toContain(w);
    }
  });
});

// 대표 지시(4.38): 실제 방식(기기에서 AES-256-GCM 암호화 후 전송, 종단간 암호화) 기준 명칭. 옛 표현 재유입 방지
const OLD_ENCRYPTION_TERM = /이중\s*(으로\s*)?(종단간\s*)?암호화/;

describe("동기화 암호화 문장은 security-copy.ts 한 블록에만(완료 기준 8 갱신)", () => {
  it("src 전체(주석 포함)에 옛 암호화 명칭 0건", () => {
    const hits = walk(path.join(ROOT, "src")).filter((p) => OLD_ENCRYPTION_TERM.test(readFileSync(p, "utf8")));
    expect(hits).toEqual([]);
  });
  it("DEVICE_ENCRYPTION_COPY 블록 1개에 5문장, 모두 '기기에서 암호화' 기준", () => {
    const src = read("src/config/security-copy.ts");
    const blockStart = src.indexOf("const DEVICE_ENCRYPTION_COPY");
    const blockEnd = src.indexOf("} as const;", blockStart);
    expect(blockStart).toBeGreaterThan(0);
    const block = stripComments(src.slice(blockStart, blockEnd));
    expect(block.match(/기기에서 암호화/g)?.length).toBe(5);
    expect(stripComments(src.slice(0, blockStart) + src.slice(blockEnd))).not.toMatch(/기기에서 암호화/);
  });
});

describe("새 문구 규칙(완료 기준 4)", () => {
  const all = [...SECURITY_COPY.flatMap((c) => [c.title, c.desc]), ...SECURITY_FACTS, APP_GUIDE_SECURITY_DESC, SYNC_MENU_SECURITY_DESC, SCREENSHOT_UPLOAD_NOTICE, RATIO_PREVIEW_UPLOAD_NOTICE];
  it("'서버'가 주어로 나오는 문장 없음", () => {
    for (const s of all) expect(s).not.toMatch(/서버(는|가|에서)/);
  });
  it("카드2 '저장·전송'은 가운뎃점 앞뒤 WORD JOINER로 묶음(C25)", () => {
    expect(SECURITY_COPY[1].desc).toContain("저장⁠·⁠전송되지 않아요.");
    expect(SECURITY_COPY[1].desc).not.toContain("저장·전송");
  });
  it("카드 3개 순서·id 고정", () => {
    expect(SECURITY_COPY.map((c) => c.id)).toEqual(["local", "sync", "admin"]);
    expect(SECURITY_COPY.map((c) => c.title)).toEqual(["내 기기에 저장", "기기에서 암호화하는 동기화", "관리자도 알 수 없어요"]);
  });
});

describe("비중 미리보기 고지(#63)", () => {
  it("서버 보관·삭제 단정과 보증 표현이 없고, 저장 전 '기기 저장' 단정과 병치되지 않는다", () => {
    expect(RATIO_PREVIEW_UPLOAD_NOTICE).not.toMatch(/서버에 저장하지 않|즉시 삭제|안전하게 분석/);
    expect(RATIO_PREVIEW_UPLOAD_NOTICE).toContain("저장을 누를 때만");
    expect(RATIO_PREVIEW_UPLOAD_NOTICE).not.toBe(SCREENSHOT_UPLOAD_NOTICE);
  });
});

describe("앱가이드 보안 영역 = SECURITY_FACTS 4줄(5.197 #408)", () => {
  const html = renderToStaticMarkup(<AppGuideContent />);
  it("카드 3장 대신 같은 4줄 목록, 기술 용어 강조 span 없음", () => {
    expect(html).toContain('data-testid="app-guide-security-list"');
    expect(html.match(/data-testid="security-fact"/g)?.length).toBe(4);
    for (const f of SECURITY_FACTS) expect(html).toContain(f);
    expect(html).not.toContain("<h4");
    for (const c of SECURITY_COPY) expect(html).not.toContain(c.title);
    expect(html).not.toContain("text-foreground font-medium");
  });
});

describe("앱가이드 제목(5.199 #414)", () => {
  const html = renderToStaticMarkup(<AppGuide />);
  const title = html.match(/<span data-testid="app-guide-title" class="([^"]*)">([^<]*)<\/span>/);
  it("과장 수식어 '오직' 없음(C26), 어절 중간 꺾임 방지 break-keep, '-'는 앞 어절에 붙는 공백(줄 머리 '-' 방지)", () => {
    expect(title).not.toBeNull();
    expect(title![2]).toBe(`${APP_CONFIG.name} 보안 가이드\u00A0- 내 자산은 나만 볼 수 있게`);
    expect(title![2]).not.toContain("오직");
    expect(title![1].split(" ")).toContain("break-keep");
  });
});

// CEO 확정 문구표(2026-12-03 ceo-challenge §2) — 한 글자 단위 고정
const WJ = "\u2060";
const CONFIRMED_FACTS = [
  "자산 데이터는 동기화를 켜지 않는 한 이 기기의 브라우저에만 저장돼요.",
  "동기화를 켜면 자산을 이 기기에서 암호화한 뒤 보내요(종단간 암호화).",
  `동기화한 자산은 관리자도 내용을 알 수 없어요. 금고 암호는 저장${WJ}·${WJ}전송되지 않아, 잊으면 복구할 수 없어요.`,
  "스크린샷은 AI 인식을 위해 전송돼요. 인식된 자산 값은 이 기기에 저장돼요.",
];
const CONFIRMED_TRUST = "동기화해도 관리자는 내용을 못 봐요";
// 과장·사실과 다른 표현(C26, ceo-challenge §1) — 보안 사실·신뢰 줄·meta·manifest 어디에도 0
const BANNED = ["오프라인", "서버로 안 보내", "서버로 아무것도", "아무것도", "절대", "누구도", "완벽", "이중", "해킹", "100%", "은행급", "Zero-Knowledge", "제로 지식", "기기에 암호화 저장", "PIN으로 암호화", "서버 저장 없는"];

describe("보안 사실 4줄·신뢰 줄 확정 문구(5.197 #408)", () => {
  it("SECURITY_FACTS = 확정 문구 4줄(글자 단위), ①④는 기존 상수 참조", () => {
    expect([...SECURITY_FACTS]).toEqual(CONFIRMED_FACTS);
    expect(SECURITY_FACTS[0]).toBe(SECURITY_COPY.find((c) => c.id === "local")!.desc);
    expect(SECURITY_FACTS[1]).toBe(SECURITY_COPY[1].desc.split(" 금고")[0]);
    expect(SECURITY_FACTS[3]).toBe(SCREENSHOT_UPLOAD_NOTICE);
  });
  it("③ '저장·전송'은 WORD JOINER로 묶음(C25)", () => {
    expect(SECURITY_FACTS[2]).toContain(`저장${WJ}·${WJ}전송`);
    expect(SECURITY_FACTS[2]).not.toContain("저장·전송");
  });
  it("'못 봐요'·'알 수 없어요' 앞에는 항상 '내용을'(목적어 없는 단정 0)", () => {
    const texts = [CONFIRMED_TRUST, ...SECURITY_FACTS];
    for (const t of texts) {
      for (const m of t.matchAll(/(\S+)\s(못 봐요|알 수 없어요)/g)) expect(m[1]).toBe("내용을");
    }
    const intro = stripComments(read(`${MAIN}/layout/onboarding/welcome-intro.tsx`));
    expect(intro).toContain(`>${CONFIRMED_TRUST}<`);
    expect(intro).not.toContain("원하면 암호화 동기화");
  });
  it("금지어 0 — 신뢰 줄·보안 사실·목록 컴포넌트", () => {
    const srcs = [CONFIRMED_TRUST, ...SECURITY_FACTS, stripComments(read(`${MAIN}/layout/onboarding/welcome-intro.tsx`)), stripComments(read(`${MAIN}/layout/ui/security-fact-list.tsx`))];
    for (const t of srcs) for (const w of BANNED) expect(t).not.toContain(w);
  });
});

describe("동기화 메뉴 설명(cs.enabled=true mock)", () => {
  it("마지막 문장이 상수(break-keep은 공용 DialogDescription 기본값, 5.223)", () => {
    const html = renderToStaticMarkup(<CloudSyncMenuEntry open onOpenChange={() => {}} />);
    expect(html).toContain(SYNC_MENU_SECURITY_DESC);
    expect(html).toContain("새 기기로 자산을 암호화해 옮기고");
    expect(read("src/components/ui/dialog.tsx")).toContain("text-pretty break-keep");
    // 금고 암호 문장(177행)은 무변경
    expect(html).toContain("저장·전송되지 않습니다.");
  });
});

describe("스크린샷 업로드 박스 4종 동일(완료 기준 3·9)", () => {
  const BOX = '<div className="rounded-md bg-muted/50 px-3 py-2 text-sm leading-relaxed text-muted-foreground text-pretty break-keep">\n              {SCREENSHOT_UPLOAD_NOTICE}\n            </div>';
  it.each(UPLOAD_FILES)("%s — 같은 상수·같은 클래스, 테두리 없음", (rel) => {
    const src = read(rel);
    expect(src).toContain('import { SCREENSHOT_UPLOAD_NOTICE } from "@/config/security-copy";');
    expect(src).toContain(BOX);
  });
});

describe("meta·OG·manifest 확정 문구(5.197 #408, ceo-challenge §2 3~6)", () => {
  it("title·description·manifest description 글자 단위 일치", () => {
    expect(APP_CONFIG.meta.title).toBe("시크릿에셋 — 로그인 없이 내 기기에 저장하는 자산 관리");
    expect(APP_CONFIG.meta.description).toBe(
      "계좌 연동 없이 여러 증권사 주식과 코인·현금·부동산·대출을 한 화면에 모아 보세요. 로그인 없이 내 기기에 저장되고, 동기화는 기기에서 암호화해 보내요(종단간 암호화).",
    );
    expect(manifest().description).toBe("로그인 없이 내 기기에 저장하는 자산 금고");
  });
  it("keywords는 '오프라인 자산관리' 1개만 빠지고 나머지 순서 유지", () => {
    expect([...APP_CONFIG.meta.keywords]).toEqual([
      "자산관리", "개인자산관리", "순자산", "자산추적", "포트폴리오",
      "부동산관리", "주식관리", "암호화폐관리", "대출관리", "현금자산",
      "프라이버시 자산관리", "로그인없이 자산관리",
      "자산 금고", "자산 현황", "시크릿에셋", "SecretAsset", "안전한 자산 관리",
    ]);
  });
  it("금지어 0", () => {
    for (const t of [APP_CONFIG.meta.title, APP_CONFIG.meta.description, ...APP_CONFIG.meta.keywords, String(manifest().description)]) {
      for (const w of BANNED) expect(t).not.toContain(w);
    }
  });
});
