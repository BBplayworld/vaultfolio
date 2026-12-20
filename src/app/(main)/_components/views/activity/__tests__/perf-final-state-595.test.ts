// 5.268 #595 v5 qa 결함 — 재생 중 값이 바뀌어도 원장·막대·금액이 최종 상태로 고정되어야 한다(투명 잔존·재카운트업 0).
// node 환경(DOM 없음)이라 상태 불변식은 순수 계산 + 소스 구조로 고정한다.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { flowScale, flowStates, ledgerRows } from "@/lib/report/performance-flow";
import { playedRegistry } from "../perf-motion-kit";

const read = (f: string) => readFileSync(path.resolve(__dirname, f), "utf8");

describe("값 변경 중/후 최종 상태 불변식", () => {
  const seq = [
    { cost: 100, profit: 5, interest: 1, net: 5, asset: 105, loan: 20, deposit: 0, netAsset: 85 },
    { cost: 100, profit: 50, interest: 1, net: 50, asset: 150, loan: 20, deposit: 0, netAsset: 130 },
    { cost: 100, profit: -8, interest: 0, net: -8, asset: 92, loan: 0, deposit: 0, netAsset: 92 },
    { cost: 100, profit: 58, interest: 1, net: 58, asset: 158, loan: 20, deposit: 0, netAsset: 138 },
  ];
  it("어떤 값 순서로 바뀌어도 4단계 상태는 마지막 값만의 함수(이전 값 잔존 0)", () => {
    const S = flowScale([57, 0]);
    const direct = flowStates(seq[3], S, 4);
    const viaHistory = seq.map((d) => flowStates(d, S, 4)).at(-1)!;
    expect(viaHistory).toEqual(direct);
    expect(direct.base.opacity).toBe(1);
    expect(direct.gain.width).toBeGreaterThan(0);
    expect(ledgerRows(seq[3], "all")).toHaveLength(5);
    expect(ledgerRows(seq[2], "all")).toHaveLength(3);
  });
  it("재생 기록은 값과 무관하게 진입 1회(has)", () => {
    playedRegistry.reset();
    expect(playedRegistry.has("perf-summary")).toBe(false);
    playedRegistry.mark("perf-summary", "a");
    expect(playedRegistry.has("perf-summary")).toBe(true); // 값이 바뀌어도 다시 카운트업하지 않는다
  });
});

describe("재생 중 값 변경 처리(소스 구조)", () => {
  const sum = read("../performance-summary.tsx");
  const kit = read("../perf-motion-kit.ts");
  it("값 변경은 재생 상태(phase)와 무관하게 applyFinal — 재생 취소·막대·원장 행 opacity 1·금액·% 최종값·settled", () => {
    expect(sum).not.toMatch(/if \(phase !== "done"\) return/);
    const fn = sum.slice(sum.indexOf("const applyFinal"), sum.indexOf("const [settled"));
    for (const t of ["gen.current++", "cancel?.()", "setDirect(flowStates(L.d, L.S, 4))", "showRowsDirect(true)", "refs.big.current.textContent = L.heroText", "refs.pill.current.textContent", "setSettled(true)"]) expect(fn).toContain(t);
    expect(sum).toMatch(/useEffect\(\(\) => \{\s*if \(lastSig\.current === sig\) return;\s*lastSig\.current = sig;\s*applyFinal\(\);/);
  });
  it("첫 재생이 값 변경으로 끊기면 재생 끝에서 최신 값으로 고정", () => {
    expect(sum).toContain("if (g !== gen.current) applyFinal();");
  });
  it("카운트업은 세대가 바뀌면 중단(alive 가드)·옛 목표값을 대입하지 않는다", () => {
    expect(kit).toContain("opt.alive && !opt.alive()");
    expect(sum).toContain("alive }");
  });
  it("usePlayOnce: 값(sig)이 바뀌어도 재생을 취소·재시작하지 않는다(fired·running 보존, 완료 시 done)", () => {
    expect(kit).toContain("if (fired.current) {");
    expect(kit).toContain("if (!running.current) setPhase(\"done\")");
    expect(kit).not.toMatch(/return \(\) => \{ cancelled = true; stop\?\.\(\); \};[\s\S]{0,40}\n\s*\}, \[phase, id, sig\]\);[\s\S]*if \(!cancelled\) setPhase\("done"\)/);
    expect(kit).toContain("playedRegistry.has(id)");
  });
  it("월 결산·5축도 같은 훅 — 5축은 재생 뒤 최신 점수·채움을 다시 대입", () => {
    const bars = read("../grade-bars.tsx");
    expect(bars).toContain("latestFill.current");
    expect(bars).toContain("latest.current.toFixed(1)");
    expect(read("../trend-card.tsx")).toContain("usePlayOnce(rootRef, \"trend-card\"");
  });
});

describe("5.269 v3 UI 검수 — 넣은 돈 눈금·라벨 항상 보임, 소계·순자산 구분선", () => {
  const src = readFileSync(path.resolve(__dirname, "../performance-summary.tsx"), "utf8");
  it("넣은 돈 눈금·라벨은 어떤 재생에서도 숨기지 않는다 — opacity 대입·애니메이션 코드 0, 위치(left)만", () => {
    expect(src).not.toMatch(/refs\.mark(L)?\.current[^\n]*opacity/);
    expect(src).not.toContain("marksVisible");
    expect(src).not.toMatch(/animate\(refs\.mark/);
    expect(src).toContain("refs.mark.current.style.left");
    expect(src).toContain("refs.markL.current.style.left");
    expect(src).toContain("setDirect(flowStates(L.d, L.S, 4)); showRowsDirect(true)");
  });
  it("= 지금 자산·= 순자산 행 위 구분선만 foreground/20", () => {
    expect(src).toContain('r.key === "asset" || r.key === "net" ? "border-t border-foreground/20" : "border-t border-border/40"');
  });
});

describe("5.269 qa D3·D4 — 행 탭 재생도 끝/끊김에서 최종 상태, 높이, 접힘 A 마이너스", () => {
  const src = readFileSync(path.resolve(__dirname, "../performance-summary.tsx"), "utf8");
  it("다시 보기·행 탭은 진행 중 재생을 끊고 시작하며, 끝·실패 어느 쪽이든 finalizeIf로 최종 상태 고정", () => {
    const fn = src.slice(src.indexOf("const replay = () => {"), src.indexOf("useEffect(() => () => { gen.current++; }"));
    expect(fn).toContain("const g = ++gen.current");
    expect(fn).toContain("anims.current.forEach((a) => a.cancel?.())");
    expect(fn).toContain(".catch(() => {})");
    expect(fn).toContain(".finally(() => finalizeIf(g))");
    expect(fn).toContain("const replayTo = () => replay()");
    expect(src).toContain("onClick={replayTo}");
    const fin = src.slice(src.indexOf("const finalizeIf"), src.indexOf("/** 처음부터 다시 재생"));
    for (const t of ["if (g !== gen.current) return", "setDirect(flowStates(L.d, L.S, 4))", "showRowsDirect(true)", "refs.big.current.textContent = L.heroText", "setSettled(true)"]) expect(fin).toContain(t);
  });
  it("reduced-motion 탭도 최종 상태를 즉시 대입", () => {
    const fn = src.slice(src.indexOf("const replay = () => {"), src.indexOf("const replayTo"));
    expect(fn).toMatch(/if \(reduced\) \{ setDirect\(flowStates\(d, S, 4\)\); showRowsDirect\(true\); setSettled\(true\); return; \}/);
  });
  it("원장 위 간격 mt-3(D4 높이), 접힘 A 음수 금액은 − 글자(still 전용)", () => {
    expect(src).toContain('ref={refs.ledger} role="list" className="mt-3 flex flex-col"');
    const ch = readFileSync(path.resolve(__dirname, "../change-hero.tsx"), "utf8");
    expect(ch).toContain('minusSign ? signed(row.amount).replace(/^-/, "−") : signed(row.amount)');
    expect(ch).toContain("animate={!still} minusSign={still}");
    expect(ch).toContain("i={0} animate={false} />)}"); // 접힌 외 N개 목록은 minusSign 미전달
  });
});

describe("5.269 qa D6 — 재생 경로 경쟁에서도 최종 상태", () => {
  const src = readFileSync(path.resolve(__dirname, "../performance-summary.tsx"), "utf8");
  it("이미 밀린 재생(g ≠ gen)은 DOM 초기화·잠정 표시를 건드리지 않는다", () => {
    const pf = src.slice(src.indexOf("const playFlow = async"), src.indexOf("const applyFinal"));
    expect(pf.indexOf("if (g !== gen.current) return;")).toBeLessThan(pf.indexOf("showRowsDirect(false)"));
    const ph = src.slice(src.indexOf("const playHero = async"), src.indexOf("await Promise.all([\n      countUp"));
    expect(ph.indexOf("if (g !== gen.current) return;")).toBeLessThan(ph.indexOf("setSettled(false)"));
  });
  it("모드 전환 재생도 끝·실패에서 finalizeIf로 최종 상태", () => {
    expect(src).toContain("await hero;\n    }).catch(() => {}).finally(() => finalizeIf(g));");
  });
});

describe("5.269 UI v3 — 행 탭·다시 보기 빈 원장(motion 기억값 불일치) 방지", () => {
  const src = readFileSync(path.resolve(__dirname, "../performance-summary.tsx"), "utf8");
  it("행 등장·막대 이동은 [시작, 목표] 키프레임으로 명시한다(inline으로 바꾼 값과 motion 기억값이 달라도 그려진다)", () => {
    expect(src).toContain("opacity: [0, 1], y: [6, 0]");
    expect(src).toContain("left: [`${from.left}%`, `${to.left}%`]");
    expect(src).toContain("width: [`${from.width}%`, `${to.width}%`]");
    // 단일 목표값 형태(기억값 → 같은 값이면 무동작)로 되돌아가지 않는다
    expect(src).not.toContain("{ opacity: 1, y: 0 }");
    expect(src).not.toMatch(/left: `\$\{st\[k\]\.left\}%`, width/);
  });
  it("시작 = 목표인 구간은 애니메이션 없이 넘어간다(변화 없는 단계가 스프링 시간을 먹지 않음)", () => {
    expect(src).toContain("return Promise.resolve();\n      return hold(m.animate(el, { left: [");
  });
});

describe("5.269 qa D7 — 모드 전환: 막대 모핑과 행 등장 동시 시작", () => {
  const src = readFileSync(path.resolve(__dirname, "../performance-summary.tsx"), "utf8");
  it("flowTo를 await하기 전에 reveal 루프가 시작된다", () => {
    const fn = src.slice(src.indexOf("const bar = flowTo(m, d, 4, false);"), src.indexOf("await hero;"));
    expect(fn).toContain("const bar = flowTo(m, d, 4, false);");
    expect(fn.indexOf("await reveal(m, i, false, g)")).toBeGreaterThan(-1);
    expect(fn).not.toContain("await flowTo(m, d, 4, false)");
    expect(fn.indexOf("const bar")).toBeLessThan(fn.indexOf("await reveal"));
    expect(fn).toContain("await bar;");
  });
});
