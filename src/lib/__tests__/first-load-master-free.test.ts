import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * 5.222 회귀 방지 — 첫 로드(클라이언트) 경로 모듈이 종목 마스터를 정적 import하지 않는다.
 * 마스터(us/kr-*-master.json, 합계 약 2.3MB)가 (main) 첫 로드 청크로 되돌아오는 것을 막는다.
 * 새 클라이언트 사용처는 마스터를 직접 import하지 말고 자기 청크에서 동적 import한다.
 */
const root = resolve(__dirname, "../../..");
const read = (p: string) => readFileSync(resolve(root, p), "utf8");
const MASTER_IMPORT = /^\s*import\s(?!type\s)[^;]*?from\s+["'][^"']*(us-master|kr-master|-master\.json|ticker-map)["']/m;

describe("첫 로드 경로 마스터 정적 import 금지", () => {
  const files = [
    "src/lib/finance/logo-source.ts",
    "src/lib/finance/finance-service.ts",
    "src/lib/finance/domestic-domain-map.ts",
    "src/hooks/use-logo-src.ts",
    "src/contexts/asset-data-context.tsx",
    "src/lib/asset/price-patch.ts",
  ];
  for (const f of files) {
    it(`${f}`, () => {
      expect(MASTER_IMPORT.test(read(f))).toBe(false);
    });
  }

  it("finance-service는 kr-master를 타입 import + 지연 import만 쓴다", () => {
    const src = read("src/lib/finance/finance-service.ts");
    expect(src).toContain('import type * as KrMaster from "@/lib/finance/kr-master"');
    expect(src).toContain('await import("@/lib/finance/kr-master")');
  });
});
