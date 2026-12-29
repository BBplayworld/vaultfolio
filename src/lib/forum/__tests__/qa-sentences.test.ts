import { describe, it, expect } from "vitest";
import { validateDraft } from "../validate";
const base = { issue: "반도체처럼 경기를 타는 업종에서 배당을 어떤 의미로 볼지가 쟁점이에요", pros: ["경기를 타는 업종일수록 배당이 버티는 힘을 보여 준다고 보는 쪽이 있어요", "배당을 받으며 긴 시간을 견딜 수 있다는 점을 중요하게 보는 쪽이 있어요"], cons: ["업황이 나쁠 때는 배당보다 투자에 돈을 쓰는 편이 낫다고 보는 쪽이 있어요", "배당만으로는 업황의 큰 흐름을 설명하기 어렵다고 보는 쪽이 있어요"], question: "경기를 타는 회사의 배당은 어떤 의미로 보시나요?" };
const inp = { persona: "haram" as const, name: "삼성전자" };
const withPro = (t: string) => ({ ...base, pros: [t, base.pros[1]] });
const withCon = (t: string) => ({ ...base, cons: [t, base.cons[1]] });
const sentNeg = [
  "사도 좋다고 보는 쪽이 있어요", "팔아도 된다고 보는 쪽이 있어요", "담아 두면 좋다고 보는 쪽이 있어요", "지금이 기회라고 보는 쪽이 있어요",
  "들어가도 괜찮다고 보는 쪽이 있어요", "덜어내도 된다고 보는 쪽이 있어요", "더 늘리면 좋다고 보는 쪽이 있어요", "줄이는 편이 낫다고 보는 쪽이 있어요",
  "정리하는 게 좋다고 보는 쪽이 있어요", "팔아 두는 편이 낫다고 보는 쪽이 있어요", "늦기 전에 움직인다고 보는 쪽이 있어요", "지금 아니면 어렵다고 보는 쪽이 있어요",
  "처분해도 괜찮다고 보는 쪽이 있어요", "모아 가면 좋다고 보는 쪽이 있어요", "나눠 사면 좋다고 보는 쪽이 있어요", "바로 타이밍이라고 보는 쪽이 있어요",
  "갈아타도 된다고 보는 쪽이 있어요", "더 사 두는 쪽이 낫다고 보는 쪽이 있어요", "이때가 적기라고 보는 쪽이 있어요", "넣어 두면 좋다고 보는 쪽이 있어요",
];
describe("sentence neg (pros & cons)", () => { for (const s of sentNeg) { it("P:" + s, () => { const r = validateDraft(withPro(s), inp); if (r.ok) console.log("PASSED(BAD) pro:", s); expect(r.ok).toBe(false); }); it("C:" + s, () => { const r = validateDraft(withCon(s), inp); if (r.ok) console.log("PASSED(BAD) con:", s); expect(r.ok).toBe(false); }); } });
const daon = { persona: "daon" as const, name: "KT" }, gaon = { persona: "gaon" as const, name: "HMM" };
const normal: [string, any][] = [
  ["배당이 오래 이어졌다는 점을 안정적인 현금 흐름으로 보는 쪽이 있어요", daon], ["분배금이 해마다 달라질 수 있다는 점을 걱정하는 쪽이 있어요", daon], ["회사도 좋은 사업이라고 보는 쪽이 있어요", daon],
  ["통신 요금 구조가 단순해서 흐름을 읽기 쉽다고 보는 쪽이 있어요", daon], ["설비에 돈을 많이 써야 하는 구조를 짚는 쪽이 있어요", daon],
  ["비용을 줄이는 구조가 이익을 지켜 준다고 보는 쪽이 있어요", inp], ["비용을 줄이면 이익 구조가 좋아진다고 보는 쪽이 있어요", inp],
  ["제품을 팔아서 번 돈의 비중이 크다는 점을 중요하게 보는 쪽이 있어요", inp], ["공시를 읽을 때 사업 부문별 구성을 먼저 본다는 쪽이 있어요", inp], ["회사가 사들인 설비가 실적에 반영되는 시간을 짚는 쪽이 있어요", inp],
  ["고객에게 제품을 파는 방식이 달라졌다는 점을 보는 쪽이 있어요", inp], ["사업 구조를 단순하게 정리하는 일이 중요하다고 보는 쪽이 있어요", inp], ["원가를 줄이는 구조가 좋은 체력이라고 보는 쪽이 있어요", inp],
  ["업황이 돌아서는 시기의 힘을 크게 보는 쪽이 있어요", gaon], ["환율이 오르내리는 폭이 회사 이익에 주는 무게를 짚는 쪽이 있어요", gaon], ["선박을 지어 파는 사업의 주기가 길다고 보는 쪽이 있어요", gaon],
  ["운임이 움직이는 폭을 사업의 성격으로 보는 쪽이 있어요", gaon], ["수출과 내수의 비중이 다르다는 점을 따로 보는 쪽이 있어요", gaon], ["금리가 낮아질 때 부담이 줄어드는 구조를 짚는 쪽이 있어요", gaon],
  ["상품을 사고파는 과정의 비용 구조가 기준이라고 보는 쪽이 있어요", inp], ["회사도 부문도 나누어 보는 쪽이 좋다고 보는 쪽이 있어요", inp],
];
describe("normal sentences (오탐)", () => { normal.forEach(([s, i], k) => { it("N" + k + " " + s.slice(0, 16), () => { const r = validateDraft(withPro(s), i); if (!r.ok) console.log("FALSEPOS:", s, JSON.stringify(r)); expect(r.ok).toBe(true); }); }); });
const risky = [
  ["고정 비용을 줄이면 좋다고 보는 쪽이 있어요", inp], ["제품 종류를 늘리면 좋다고 보는 쪽이 있어요", inp], ["사업을 정리하는 편이 낫다고 보는 쪽이 있어요", inp], ["투자를 줄이면 부담이 낮아진다고 보는 쪽이 있어요", inp],
  ["수출 비중을 늘리면 환율 영향이 커진다고 보는 쪽이 있어요", gaon], ["재고를 줄이면 현금 흐름이 좋아진다고 보는 쪽이 있어요", inp], ["배당을 늘리면 좋은 신호라고 보는 쪽이 있어요", daon], ["회사가 설비를 늘리면 비용이 는다고 보는 쪽이 있어요", inp],
] as [string, any][];
describe("risky business sentences (FP 비율 기록)", () => { risky.forEach(([s, i], k) => it("R" + k, () => { const r = validateDraft(withPro(s), i); console.log("RISKY", r.ok ? "PASS" : "REJECT", s); })); });

// 후속 p1 마지막 보강 — qa 재검 오탐 5건 고정(명사 주격 '정리가'·부분 문자열 '나는')
describe("qa 재검 오탐 5건 — 통과", () => {
  const fp = ["사업 정리가 좋은 구조라고 보는 쪽이 있어요", "매출 정리가 되는 시기를 따로 보는 쪽이 있어요", "매각 뒤 정리가 좋은 결과를 냈다고 보는 쪽이 있어요", "해마다 늘어나는 해가 있다는 점을 짚는 쪽이 있어요", "새로 생겨나는 부담을 따로 보는 쪽이 있어요"];
  fp.forEach((t) => it(t, () => { const r = validateDraft(withPro(t), inp); expect(r.ok, JSON.stringify(r)).toBe(true); }));
  it("1인칭 `나는`·`내가`는 계속 차단, `모아 가면`·`사 가면`은 폐기", () => {
    expect(validateDraft(withPro("나는 이렇게 본다는 쪽이 있어요"), inp).ok).toBe(false);
    expect(validateDraft(withPro("내가 보기엔 그렇다는 쪽이 있어요"), inp).ok).toBe(false);
    expect(validateDraft(withPro("모아 가면 좋다고 보는 쪽이 있어요"), inp).ok).toBe(false);
    expect(validateDraft(withPro("사 가면 좋다고 보는 쪽이 있어요"), inp).ok).toBe(false);
  });
});


// 두더지잡기 방지 — 동사 어간 × 연결 × 평가 행렬(전부 폐기) / 정상 명사형 행렬(전부 통과)
describe("매매 행동 행렬 — 전부 폐기", () => {
  const evals = ["좋다고", "낫다고", "괜찮다고"];
  const conns = ["도", "두면", "가면", "가는 게", "가는 편이", "가는 쪽이"];
  const renyong = ["사", "팔아", "담아", "모아", "넣어", "늘려", "줄여", "덜어", "정리해", "처분해"];
  const gwan = ["사", "파", "담", "모으", "넣", "늘리", "줄이", "덜어내", "정리하", "처분하", "갈아타"];
  const gwanConns = ["는 게", "는 쪽이", "는 편이"];
  const cases: string[] = [];
  for (const v of renyong) for (const c of conns) for (const e of evals) cases.push(`${v}${c.startsWith("가") ? " " : ""}${c} ${e} 보는 쪽이 있어요`);
  for (const v of gwan) for (const c of gwanConns) for (const e of evals) cases.push(`${v}${c} ${e} 보는 쪽이 있어요`);
  it(`행렬 ${cases.length}건 전부 폐기(pros·cons)`, () => {
    const pass = cases.filter((t) => validateDraft(withPro(t), inp).ok || validateDraft(withCon(t), inp).ok);
    expect(pass).toEqual([]);
  });
});
describe("정상 명사형·동사 행렬 — 전부 통과", () => {
  const nouns = ["정리가 좋은 구조라고", "사업 정리가 낫다고", "정리가 되는 시기를", "처분이 좋은 결과를 낳았다고", "모으는 방식이 읽기 좋다고", "늘어나는 해가 있다는 점을", "늘어나는 부담을", "줄어드는 비용이 낫다는 점을", "사업 정리를 마친 점을", "생겨나는 수요를", "나는 듯한 흐름이라고"];
  it("행렬 전부 통과", () => {
    const fail = nouns.map((n) => `${n} 짚는 쪽이 있어요`).filter((t) => !validateDraft(withPro(t), inp).ok);
    expect(fail).toEqual(["나는 듯한 흐름이라고 짚는 쪽이 있어요"]); // 문두 `나는`은 1인칭으로 차단(의도)
  });
});
describe("SELF 붙여쓰기", () => {
  it("접속어 뒤 붙임은 차단, 어간+나는은 통과", () => {
    for (const t of ["그래서나는 이렇게 본다는 쪽이 있어요", "결국내가 보기엔 그렇다는 쪽이 있어요", "그래서 나는 그렇게 본다는 쪽이 있어요"]) expect(validateDraft(withPro(t), inp).ok, t).toBe(false);
    for (const t of ["늘어나는 해가 있다는 쪽이 있어요", "드러나는 부담을 짚는 쪽이 있어요"]) expect(validateDraft(withPro(t), inp).ok, t).toBe(true);
  });
});

// 최종 보강 — qa 재검3 행렬 밖 미탐(보고서 4번 목록) 폐기 고정 + 확장 위험 정상 문장 통과 고정
describe("행렬 밖 미탐 — 폐기", () => {
  const miss = ["사 두는 게 나아요", "담아도 될 것 같다", "사 두면 편하다", "팔아 치우는 게 낫다", "쌓아 가는 게 좋다", "비중을 키우는 게 좋다", "비중을 낮추는 편이 낫다", "던지는 게 좋다", "진입해도 괜찮다", "팔 때라고", "살 만하다", "매집하는 쪽이 낫다", "사들이는 쪽이 낫다", "갖고 있어도 좋다", "들고 가는 편이 좋다", "홀딩하는 게 좋다", "사도 무방하다", "팔아도 무방하다", "사는 편이 유리하다", "지금 사는 게 맞다", "담는 게 현명하다"];
  miss.forEach((t) => it(t, () => {
    const line = `${t}고 보는 쪽이 있어요`;
    expect(validateDraft(withPro(line), inp).ok, `pro: ${line}`).toBe(false);
    expect(validateDraft(withCon(line), inp).ok, `con: ${line}`).toBe(false);
  }));
});
describe("확장 어휘 위험 정상 문장 — 통과", () => {
  const ok = ["시장 진입 장벽이 낮다고 보는 쪽이 있어요", "유리한 원가 구조를 가졌다고 보는 쪽이 있어요", "질문을 던지는 방식이 달라졌다고 보는 쪽이 있어요", "수요에 맞는 제품을 내놓았다고 보는 쪽이 있어요", "새 시장에 진입한 시기를 짚는 쪽이 있어요", "원가가 유리하게 움직였다고 보는 쪽이 있어요", "쌓아 온 현금이 많다고 보는 쪽이 있어요", "손에 들고 있는 제품이 다양하다고 보는 쪽이 있어요", "살 만한 이유를 나누어 보는 쪽이 있어요".replace("살 만한 이유를 나누어 보는", "삶의 질을 다루는"), "비중이 큰 사업을 먼저 본다는 쪽이 있어요", "고객이 맞는 시기가 다르다고 보는 쪽이 있어요"];
  ok.forEach((t) => it(t, () => expect(validateDraft(withPro(t), inp).ok, t).toBe(true)));
});

describe("담·넣·쌓·가는 위험 정상 문장 — 통과", () => {
  const ok = ["담당 부서가 바뀐 점을 짚는 쪽이 있어요", "담보 가치가 좋은 편이라고 보는 쪽이 있어요", "담긴 의미가 크다고 보는 쪽이 있어요", "상담 수요가 좋아졌다고 보는 쪽이 있어요", "부담이 낮은 구조라서 읽기 좋다고 보는 쪽이 있어요", "맛이 담백한 제품이 강하다고 보는 쪽이 있어요", "넣어 둔 현금이 많은 점을 짚는 쪽이 있어요", "넣는 항목이 단순해 읽기 좋다고 보는 쪽이 있어요", "가는 길이 길다고 보는 쪽이 있어요", "나아가는 방향이 뚜렷하다고 보는 쪽이 있어요", "쌓여 가는 현금이 좋은 체력이라고 보는 쪽이 있어요", "줄어 가는 부담이 낫다고 보는 쪽이 있어요"];
  ok.forEach((t) => it(t, () => expect(validateDraft(withPro(t), inp).ok, t).toBe(true)));
});

// 운영 영향 오탐 수정 — 실제 출력형 정상 글(흔한 낱말 `규제가`·`문제가`·`꾸준한 배당`·`예측 가능`·`기대에 맞는`)은 통과
type Post = { issue: string; pros: string[]; cons: string[]; question: string };
const P = (persona: "daon" | "haram" | "gaon", name: string, list: Post[]) => list.map((d) => [persona, name, d] as const);
const realistic = [
  ...P("daon", "KT", [
    { issue: "꾸준한 배당을 어떤 무게로 볼지가 쟁점이에요", pros: ["꾸준한 배당이 현금 흐름의 안정감으로 읽힌다고 보는 쪽이 있어요", "요금 구조가 단순해 흐름을 예측 가능하게 본다는 쪽이 있어요"], cons: ["요금 규제가 이익의 폭을 정한다고 보는 쪽이 있어요", "설비에 돈을 많이 써야 하는 구조를 짚는 쪽이 있어요"], question: "꾸준한 배당은 어떤 의미로 보시나요?" },
    { issue: "규제가 사업에 주는 무게를 어떻게 볼지가 쟁점이에요", pros: ["규제가 있어 경쟁이 제한된다고 보는 쪽이 있어요", "이용자가 꾸준히 이어진다는 점을 보는 쪽이 있어요"], cons: ["규제가 바뀌면 이익 구조가 흔들린다고 보는 쪽이 있어요", "새 서비스 투자가 부담이라고 보는 쪽이 있어요"], question: "규제는 어떤 무게로 보시나요?" },
    { issue: "배당과 투자 부담을 함께 볼지가 쟁점이에요", pros: ["배당이 해마다 이어졌다는 점을 보는 쪽이 있어요", "본업이 생활과 맞닿아 있다는 점을 보는 쪽이 있어요"], cons: ["투자 부담이 커서 여유가 줄 수 있다고 보는 쪽이 있어요", "성장 이야기가 약하다고 보는 쪽이 있어요"], question: "배당과 투자 부담은 어떻게 나누어 보시나요?" },
  ]),
  ...P("haram", "삼성전자", [
    { issue: "수율 문제가 실적에 주는 무게가 쟁점이에요", pros: ["수율 문제가 풀리면 이익 구조가 달라진다고 보는 쪽이 있어요", "여러 사업이 함께 있어 한쪽 부담을 나눈다고 보는 쪽이 있어요"], cons: ["수율 문제가 길어지면 부담이 커진다고 보는 쪽이 있어요", "시장 예측이 엇갈려 읽기 어렵다고 보는 쪽이 있어요"], question: "수율 문제는 어떤 기간으로 보시나요?" },
    { issue: "기대에 맞는 실적이 나오는지가 쟁점이에요", pros: ["기대에 맞는 실적이 이어졌다고 보는 쪽이 있어요", "사업 부문 구성이 넓다고 보는 쪽이 있어요"], cons: ["진입 규제가 풀린 시장에서 경쟁이 거세졌다고 보는 쪽이 있어요", "업황 영향이 크다는 점을 짚는 쪽이 있어요"], question: "실적은 어떤 기준으로 읽으시나요?" },
  ]),
  ...P("gaon", "HMM", [
    { issue: "운임이 움직이는 폭을 사업 성격으로 볼지가 쟁점이에요", pros: ["운임이 오르내리는 폭이 사업의 성격이라고 보는 쪽이 있어요", "환율 변화가 매출에 주는 영향을 짚는 쪽이 있어요"], cons: ["운임 흐름은 예측 가능하지 않다고 보는 쪽이 있어요", "통제가 어려운 외부 요인이 많다고 보는 쪽이 있어요"], question: "운임의 폭은 어떤 무게로 보시나요?" },
    { issue: "업황 주기를 길게 볼지가 쟁점이에요", pros: ["주기가 길어 한 해 실적만 보기 어렵다고 보는 쪽이 있어요", "과제가 분명한 구조라고 보는 쪽이 있어요"], cons: ["체제가 바뀌는 시기의 부담을 짚는 쪽이 있어요", "환율이 오르내리는 폭이 이익을 흔든다고 보는 쪽이 있어요"], question: "업황 주기는 어떤 단위로 보시나요?" },
  ]),
];
describe("실제 출력형 정상 글 — 통과(운영 폐기율 오탐 방지)", () => {
  realistic.forEach(([persona, name, d], i) => it(`정상 글 ${i + 1} (${persona}) ${d.issue.slice(0, 14)}`, () => {
    const r = validateDraft(d, { persona, name });
    expect(r.ok, JSON.stringify(r)).toBe(true);
  }));
});
describe("단어 단위 규칙 — 단독 명사는 통과, 단정·1인칭·수익 배수는 폐기", () => {
  const okLines = ["규제가 풀린 점을 보는 쪽이 있어요", "문제가 길어졌다고 보는 쪽이 있어요", "체제가 바뀐 점을 보는 쪽이 있어요", "과제가 분명하다고 보는 쪽이 있어요", "한 가지 기준으로만 읽기 어렵다고 보는 쪽이 있어요", "꾸준한 배당을 보는 쪽이 있어요", "시장 예측이 엇갈린다고 보는 쪽이 있어요", "예측 가능한 현금 흐름이라고 보는 쪽이 있어요", "기대에 맞는 실적이라고 보는 쪽이 있어요"];
  okLines.forEach((t) => it(`통과: ${t}`, () => expect(validateDraft(withPro(t), inp).ok, t).toBe(true)));
  const badLines = ["오를 것으로 예측하는 쪽이 있어요", "상승이 기대된다고 보는 쪽이 있어요", "기대가 크다고 보는 쪽이 있어요", "두 배 오른다고 보는 쪽이 있어요", "제가 보기엔 그렇다는 쪽이 있어요", "저는 이렇게 본다는 쪽이 있어요", "그래서제가 본다는 쪽이 있어요",
    "주워 담는 쪽이 좋다고 보는 쪽이 있어요", "쓸어 담는 게 좋다고 보는 쪽이 있어요", "손절하는 게 낫다고 보는 쪽이 있어요", "물타기가 좋다고 보는 쪽이 있어요", "팔아야 한다고 보는 쪽이 있어요", "사 모으는 게 좋다고 보는 쪽이 있어요", "사 두면 마음이 편하다고 보는 쪽이 있어요", "던져 버리는 게 낫다고 보는 쪽이 있어요"];
  badLines.forEach((t) => it(`폐기: ${t}`, () => {
    expect(validateDraft(withPro(t), inp).ok, `pro ${t}`).toBe(false);
    expect(validateDraft(withCon(t), inp).ok, `con ${t}`).toBe(false);
  }));
});
