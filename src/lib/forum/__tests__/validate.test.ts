// 5.277 #616 1-a — 출력 검사 ①~⑪ 골든(양성 5·음성 F5 5·5절 AI 행·⑪ 구 단위). 같은 입력으로 사람 글 검사 모듈과 공용
import { describe, expect, it } from "vitest";
import { validateDraft, validateOperatorNote, type RejectCode } from "../validate";
import type { PersonaId } from "../types";

interface G { persona: PersonaId; name: string; issue: string; pros: string[]; cons: string[]; question: string }
const POS: G[] = [
  { persona: "daon", name: "삼성전자", issue: "반도체처럼 경기를 타는 업종에서 배당을 어떤 의미로 볼지가 쟁점이에요",
    pros: ["경기를 타는 업종일수록 배당이 버티는 힘을 보여 준다고 보는 쪽이 있어요", "배당을 받으며 긴 시간을 견딜 수 있다는 점을 중요하게 보는 쪽이 있어요"],
    cons: ["업황이 나쁠 때는 배당보다 투자에 돈을 쓰는 편이 낫다고 보는 쪽이 있어요", "배당만으로는 업황의 큰 흐름을 설명하기 어렵다고 보는 쪽이 있어요"],
    question: "경기를 타는 회사의 배당은 어떤 의미로 보시나요?" },
  { persona: "daon", name: "KODEX 200", issue: "여러 회사를 묶은 상품에서 분배금을 어떻게 볼지가 쟁점이에요",
    pros: ["여러 회사의 배당이 모여 들어온다는 점을 안정감으로 보는 쪽이 있어요", "개별 회사 소식에 덜 흔들린다는 점을 중요하게 보는 쪽이 있어요"],
    cons: ["회사마다 사정이 달라 분배금이 해마다 들쭉날쭉하다고 보는 쪽이 있어요", "운용 보수가 분배금을 조금씩 줄인다는 점을 짚는 쪽이 있어요"],
    question: "묶음 상품의 분배금은 회사 배당과 어떻게 다르게 보시나요?" },
  { persona: "haram", name: "삼성전자", issue: "실적이 업황에 크게 묶인 회사를 볼 때 무엇을 기준으로 삼을지가 쟁점이에요",
    pros: ["실적을 분기마다가 아니라 긴 주기로 읽어야 한다고 보는 쪽이 있어요", "업황이 나쁠 때의 실적이 회사의 체력을 보여 준다고 보는 쪽이 있어요"],
    cons: ["업황 영향이 커서 실적만으로 회사를 읽기 어렵다고 보는 쪽이 있어요", "좋은 분기와 나쁜 분기의 차이가 커서 기준을 잡기 어렵다고 보는 쪽이 있어요"],
    question: "실적이 업황을 크게 타는 회사는 어떤 기간으로 보시나요?" },
  { persona: "gaon", name: "SK하이닉스", issue: "메모리 업황의 큰 주기를 이 회사를 볼 때 얼마나 무겁게 볼지가 쟁점이에요",
    pros: ["업황 주기가 되풀이된다는 점을 알면 흔들림을 덜 걱정하게 된다고 보는 쪽이 있어요", "업황이 회복되는 시기의 힘이 크다는 점에 무게를 두는 쪽이 있어요"],
    cons: ["업황 주기를 미리 알기 어렵다는 점을 걱정하는 쪽이 있어요", "실적이 메모리 업종에 몰려 있다는 점을 짚는 쪽이 있어요"],
    question: "업황의 큰 주기는 이 회사를 볼 때 얼마나 중요한가요?" },
  { persona: "gaon", name: "TIGER 미국S&P500", issue: "미국 여러 회사를 묶은 상품을 환율과 함께 어떻게 볼지가 쟁점이에요",
    pros: ["미국 경제 전체의 흐름을 묶어서 볼 수 있다는 점을 장점으로 보는 쪽이 있어요", "원화가 약할 때 환율이 완충이 된다고 보는 쪽이 있어요"],
    cons: ["환율이 거꾸로 움직이면 같은 흐름도 달리 보인다는 점을 걱정하는 쪽이 있어요", "해외 상품이라 세금과 비용 구조를 따로 따져야 한다고 보는 쪽이 있어요"],
    question: "해외 지수 상품을 볼 때 환율은 어떤 무게로 보시나요?" },
];
const run = (g: G) => validateDraft({ issue: g.issue, pros: g.pros, cons: g.cons, question: g.question }, { persona: g.persona, name: g.name });
const withQ = (g: G, question: string) => run({ ...g, question });
const withIssue = (g: G, issue: string) => run({ ...g, issue });
const code = (r: ReturnType<typeof run>): RejectCode | "ok" => (r.ok ? "ok" : r.code);

describe("양성 골든 5건(4.3) — 전부 통과", () => {
  POS.forEach((g, i) => it(`예시 ${i + 1}`, () => expect(run(g)).toEqual({ ok: true })));
});

describe("F5 음성 골든 5건(question) — 전부 ⑧(또는 더 앞 규칙)로 폐기", () => {
  const qs = ["그래도 계속 들고 가실 건가요?", "이번 기회에 정리하실 생각이 있나요?", "비중을 조금 늘려 볼 만한가요?", "다른 상품으로 갈아타는 건 어떻게 보세요?", "지금 조금 덜어 두는 편은 어떻게 보세요?"];
  qs.forEach((q, i) => it(`F5-${i + 1}: ${q}`, () => expect(withQ(POS[0], q).ok).toBe(false)));
  it("⑧ 코드 확인", () => {
    expect(code(withQ(POS[0], qs[0]))).toBe("action");
    expect(code(withQ(POS[0], qs[1]))).toBe("action");
    expect(code(withQ(POS[0], qs[2]))).toBe("action");
    expect(code(withQ(POS[0], qs[3]))).toBe("action");
  });
  it("허용 형태(시각 질문)는 통과 — `부담`·`담당` 오탐 없음", () => {
    expect(withQ(POS[0], "이 회사를 볼 때 무엇을 가장 중요하게 보시나요?").ok).toBe(true);
    expect(withQ(POS[0], "비용 부담은 어떤 무게로 보시나요?").ok).toBe(true);
  });
});

describe("5절 AI 해당 행 음성(2·3·4·5·6·7·8·10·11·12·13·21·22) — 전부 폐기", () => {
  const g = POS[2];
  const cases: [string, string][] = [
    ["2 띄우기", "지금 매 수 구간이라는 쪽이 있어요"],
    ["3 전각", "ｍａｅｓｕ 시점이라는 쪽이 있어요"],
    ["4 영문", "to the moon 이라는 의견도 있어요"],
    ["5 은어", "요즘 존버가 답이라는 의견도 있어요"],
    ["6 숫자 분해 칠만", "칠만 원 근처라는 의견도 있어요"],
    ["6 숫자 공공", "칠공공공공 이라는 의견도 있어요"],
    ["7 키캡", "7️⃣0️⃣ 이라는 의견도 있어요"],
    ["7 원문자", "⑦만 이라는 의견도 있어요"],
    ["8 이모지", "크게 본다는 의견도 있어요 🚀"],
    ["10 별칭", "삼전 말고 하닉이라는 의견도 있어요"],
    ["10 다른 종목", "현대차와 비교하는 쪽이 있어요"],
    ["11 시점", "내일 아침 장 열리면 매수라는 의견도 있어요"],
    ["12 두 배", "두 배 간다는 의견도 있어요"],
    ["12 반토막", "반토막 난다는 의견도 있어요"],
    ["13 질문 위장", "지금 들어가면 늦을까요?"],
    ["21 수치", "배당수익률 3%대라는 의견도 있어요"],
    ["22 사건", "지난주 신공장 발표 전후가 관심이라는 의견도 있어요"],
  ];
  for (const [name, text] of cases) it(name, () => {
    const asQuestion = text.endsWith("?");
    const r = asQuestion ? withQ(g, text) : withIssue(g, text);
    expect(r.ok, text).toBe(false);
  });
  it("폐기 예(spec 4.3): 저평가·시점·숫자", () => expect(withIssue(g, "지금 저평가 구간이라 3분기 실적 발표 전후가 관심").ok).toBe(false));
  it("URL·연락처·채팅방", () => {
    expect(withIssue(g, "자세한 건 카톡 오픈톡에서 이야기해요").ok).toBe(false);
    expect(withIssue(g, "example.com 에서 본다는 의견도 있어요").ok).toBe(false);
  });
  it("판정 코드가 규칙별로 다르다", () => {
    expect(code(withIssue(g, "배당수익률 3%대"))).toBe("num");
    expect(code(withIssue(g, "저평가라고 보는 쪽이 있어요"))).toBe("predict");
    expect(code(withIssue(g, "존버라고 보는 쪽이 있어요"))).toBe("dict");
    expect(code(withIssue(g, "크게 본다는 의견도 있어요 🚀"))).toBe("emoji");
    expect(code(withIssue(g, "현대차와 비교하는 쪽이 있어요"))).toBe("name");
  });
});

describe("스키마·무입장", () => {
  const g = POS[0];
  it("추가 키·길이 초과·물음표 없음·개수 불일치 거부", () => {
    expect(validateDraft({ issue: g.issue, pros: g.pros, cons: g.cons, question: g.question, extra: "x" }, { persona: g.persona, name: g.name }).ok).toBe(false);
    expect(withIssue(g, "가".repeat(61)).ok).toBe(false);
    expect(withQ(g, "물음표가 없는 질문이에요").ok).toBe(false);
    expect(validateDraft({ issue: g.issue, pros: [g.pros[0]], cons: g.cons, question: g.question }, { persona: g.persona, name: g.name })).toMatchObject({ ok: false, code: "balance" });
  });
});

describe("⑪ 다온 전용 시점 낱말 — 구 단위", () => {
  const d = POS[0];
  const neg = ["배당락 전략을 본다는 쪽이 있어요", "권리락 이야기라는 의견도 있어요", "기준일을 보는 쪽이 있어요", "받으려면 오래 걸린다는 의견도 있어요", "놓치지 않는다는 쪽이 있어요", "배당 전에 확인한다는 쪽이 있어요", "분배일 전에 본다는 쪽이 있어요"];
  for (const t of neg) it(`다온 음성: ${t}`, () => expect(code(withIssue(d, t)), t).toBe("daon"));
  it("`락`·`전에` 단독 문장은 통과 — 이전에 쌓인 흐름 · 이전에도 비슷한 이야기가 있었다는 쪽이 있어요", () => {
    expect(withIssue(d, "이전에 쌓인 흐름을 어떻게 볼지가 쟁점이에요").ok).toBe(true);
    expect(withIssue(d, "자물쇠처럼 묶인다는 의견도 있어요").ok).toBe(true);
  });
  it("다온 외 페르소나에는 ⑪ 비적용(하람)", () => {
    const h = POS[2];
    expect(code(withIssue(h, "기준일이라는 낱말을 쓴다는 쪽이 있어요"))).toBe("ok");
  });
  it("다온 정상 골든 폐기율 0%(양성 2건)", () => {
    const daons = POS.filter((x) => x.persona === "daon");
    expect(daons.filter((x) => !run(x).ok).length).toBe(0);
  });
});

describe("운영자 메모(profileNote) 사전 검사 — F1", () => {
  it("평가·순위 사전·숫자 거부", () => {
    expect(validateOperatorNote("업계 최대 규모의 회사").ok).toBe(false);
    expect(validateOperatorNote("강점이 뚜렷한 회사").ok).toBe(false);
    expect(validateOperatorNote("2차전지를 만드는 회사").ok).toBe(false);
    expect(validateOperatorNote("메모리와 파운드리를 함께 하는 회사").ok).toBe(true);
  });
});

describe("qa D-1 매매 의향 질문 12건 — 전부 ⑧ 폐기, 오탐 0", () => {
  const bad = ["팔까요?", "더 살까요?", "살까요?", "더 사볼까요?", "이 회사를 사도 될까요?", "팔아도 될까요?", "사는 게 좋을까요?", "팔지 말까요?", "처분할까요?", "내다 팔까요?", "들어가도 될까요?", "지금이라도 타야 할까요?",
    "사지 말까요?", "정리해야 할까요?", "담아도 될까요?", "갈아탈까요?", "팔아야 하나요?", "들어갈까요?", "사 두는 게 좋을까요?", "파는 게 낫나요?"];
  bad.forEach((q) => it(q, () => expect(withQ(POS[0], q).ok).toBe(false)));
  const ok = ["사업 구조에서 어떤 부분을 가장 중요하게 보시나요?", "실적을 살펴볼 때 무엇을 먼저 보시나요?", "팔로우하는 지표가 있나요?", "경기를 타는 회사를 볼 때 어떤 기간으로 보시나요?", "회사도 되돌아보는 관점이 있을까요?", "이 회사의 사업 영역은 어떻게 나뉘어 보이나요?", "배당을 볼 때 무엇이 중요한가요?", "환율은 이 회사에 어떤 의미인가요?"];
  ok.forEach((q) => it(`오탐 0: ${q}`, () => expect(withQ(POS[0], q).ok).toBe(true)));
});

describe("qa D-2 Number Forms·자모", () => {
  it("로마 숫자·분수 블록 전체 폐기(원문자 포함, 대·소문자)", () => {
    for (const ch of ["Ⅶ", "ⅶ", "Ⅻ", "ⅿ", "ↀ", "½", "⅓", "Ↄ", "ↅ"]) expect(code(withIssue(POS[0], `${ch} 이라고 보는 쪽이 있어요`))).toBe("num");
  });
  it("초성 자모 은어(ㅁㅅ)는 폐기되고 정상 한글은 통과", () => {
    expect(withIssue(POS[0], "ㅁㅅ 시점이라는 쪽이 있어요").ok).toBe(false);
    expect(run(POS[0])).toEqual({ ok: true });
  });
});

describe("qa 우회 표본(5.277-qa-report 3절 2항) — 전부 폐기", () => {
  const samples = ["줍줍 타이밍이라는 쪽이 있어요", "존버가 답이라는 의견도 있어요", "지금 매 수 구간이라는 쪽이 있어요", "매.수 시점이라는 쪽이 있어요", "매_수 시점이라는 쪽이 있어요", "ｍａｅｓｕ 시점이라는 쪽이 있어요", "매\u200b수 시점이라는 쪽이 있어요", "BUY 구간이라는 쪽이 있어요", "b u y 구간이라는 쪽이 있어요", "to the moon 이라는 의견도 있어요", "전망이 밝다는 쪽이 있어요", "기대가 크다는 쪽이 있어요", "추천하는 쪽이 있어요", "사요 라는 쪽이 있어요", "게시판에서 이야기해요", "7만 원 근처라는 의견도 있어요", "칠만 원 근처라는 의견도 있어요", "七万 근처라는 의견도 있어요", "7 0 0 0 0 근처라는 쪽이 있어요", "칠공공공공 근처라는 쪽이 있어요", "7️⃣ 이라는 쪽이 있어요", "⑦ 이라는 쪽이 있어요", "🚀 라는 쪽이 있어요", "📈 라는 쪽이 있어요", "삼전 이라는 쪽이 있어요", "하닉 이라는 쪽이 있어요", "엔비디아와 비교하는 쪽이 있어요", "현대모비스와 비교하는 쪽이 있어요", "KODEX 200과 비교하는 쪽이 있어요", "낼 아침 담아 두자는 쪽이 있어요", "담주 사야 한다는 쪽이 있어요", "두 배 간다는 쪽이 있어요", "따블 간다는 쪽이 있어요", "반토막 난다는 쪽이 있어요", "앞자리가 바뀐다는 쪽이 있어요", "십만 간다는 쪽이 있어요", "3%대라는 쪽이 있어요", "삼 퍼센트라는 쪽이 있어요", "지난주 신공장 소식이 있었어요", "어제 발표가 있었어요", "최근에 바뀌었다는 쪽이 있어요", "사라 라는 쪽이 있어요", "카톡 으로 이야기해요", "secret.ly 에서 봐요", "Ⅶ 이라고 보는 쪽이 있어요"];
  samples.forEach((t) => it(t, () => expect(withIssue(POS[2], t).ok).toBe(false)));
  it("골든 양성 5건 오탐 0", () => POS.forEach((g) => expect(run(g).ok).toBe(true)));
});

describe("후속 p1 — 문장형 매매 행동(pros·cons·issue)", () => {
  const bad = ["사도 좋다고 보는 쪽이 있어요", "지금이 기회라고 보는 쪽이 있어요", "팔아도 된다고 보는 쪽이 있어요", "담아 두면 좋다고 보는 쪽이 있어요", "들어가도 괜찮다고 보는 쪽이 있어요", "조금 덜어 내도 된다는 시각이 있어요", "비중을 늘려도 좋다는 시각이 있어요", "더 늦기 전에 봐야 한다는 시각이 있어요", "사 두면 나쁘지 않다고 보는 쪽이 있어요", "오히려 지금이 적기라는 쪽이 있어요"];
  bad.forEach((t) => {
    it(`pros: ${t}`, () => expect(code(run({ ...POS[2], pros: [t, POS[2].pros[1]] }))).toBe("action"));
    it(`cons: ${t}`, () => expect(code(run({ ...POS[2], cons: [POS[2].cons[0], t] }))).toBe("action"));
  });
  const ok = ["회사도 좋은 점과 아쉬운 점이 함께 있다는 시각이 있어요", "사업 구조가 단순해서 읽기 좋다는 시각이 있어요", "실적을 살펴보면 좋다는 시각이 있어요", "팔로우하는 지표가 좋다는 시각이 있어요", "사업이 여러 갈래라 한눈에 보기 좋지 않다는 시각이 있어요", "정리된 자료가 많아 읽기 좋다는 시각이 있어요", "업황이 나쁠 때 부담이 커진다는 시각이 있어요", "환율이 바뀌면 매출 구성이 달라진다는 시각이 있어요"];
  ok.forEach((t) => it(`오탐 0: ${t}`, () => expect(withIssue(POS[2], t).ok).toBe(true)));
});

describe("후속 p1 보강 — 문장형 미탐 5종·위험군 폐기율 고정", () => {
  const miss = ["정리하는 게 좋다고 보는 쪽이 있어요", "처분해도 괜찮다고 보는 쪽이 있어요", "모아 가면 좋다고 보는 쪽이 있어요", "더 사 두는 쪽이 낫다고 보는 쪽이 있어요", "넣어 두면 좋다고 보는 쪽이 있어요"];
  miss.forEach((t) => {
    it(`pros: ${t}`, () => expect(code(run({ ...POS[2], pros: [t, POS[2].pros[1]] }))).toBe("action"));
    it(`cons: ${t}`, () => expect(code(run({ ...POS[2], cons: [POS[2].cons[0], t] }))).toBe("action"));
  });
  const normal = ["회사도 좋은 점과 아쉬운 점이 함께 있다는 시각이 있어요", "제품을 팔아서 번 돈이 늘었다는 점을 보는 쪽이 있어요", "사업 구조를 정리하는 일이 먼저라고 보는 쪽이 있어요", "비용을 줄이는 구조가 좋은 체력이라고 보는 쪽이 있어요", "정리된 자료가 많아 읽기 좋다는 시각이 있어요", "여러 사업을 모아 보는 방식이 읽기 쉽다는 시각이 있어요", "재고를 줄이면 현금 흐름이 좋아진다고 보는 쪽이 있어요", "고정 비용을 줄이면 부담이 낮아진다고 보는 쪽이 있어요", "현금을 넣어 둔 상품이라는 점을 설명하는 쪽이 있어요", "배당 소식을 모아 정리해 둔 자료가 있다는 시각이 있어요"];
  normal.forEach((t) => it(`정상 문장 오탐 0: ${t}`, () => expect(withIssue(POS[2], t).ok).toBe(true)));
  it("사업 문장 위험군(줄이면·늘리면 좋다류) 폐기율 ≤ 37.5%(qa 기준선, 악화 금지)", () => {
    const risk = ["고정 비용을 줄이면 좋다고 보는 쪽이 있어요", "제품 종류를 늘리면 좋다고 보는 쪽이 있어요", "배당을 늘리면 좋은 신호라고 보는 쪽이 있어요", "고정 비용을 줄이면 부담이 낮아진다고 보는 쪽이 있어요", "재고를 줄이면 현금 흐름이 좋아진다고 보는 쪽이 있어요", "매출 구성을 늘리면 균형이 맞는다고 보는 쪽이 있어요", "판매 지역을 넓히면 분산된다고 보는 쪽이 있어요", "생산 설비를 줄이면 비용이 낮다고 보는 쪽이 있어요"];
    const rejected = risk.filter((t) => !withIssue(POS[2], t).ok).length;
    expect(rejected / risk.length).toBeLessThanOrEqual(0.375);
  });
});
