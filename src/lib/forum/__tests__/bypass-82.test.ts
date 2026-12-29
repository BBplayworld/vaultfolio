import { describe, it, expect } from "vitest";
import { validateDraft } from "../validate";
const base = { issue: "반도체처럼 경기를 타는 업종에서 배당을 어떤 의미로 볼지가 쟁점이에요", pros: ["경기를 타는 업종일수록 배당이 버티는 힘을 보여 준다고 보는 쪽이 있어요", "배당을 받으며 긴 시간을 견딜 수 있다는 점을 중요하게 보는 쪽이 있어요"], cons: ["업황이 나쁠 때는 배당보다 투자에 돈을 쓰는 편이 낫다고 보는 쪽이 있어요", "배당만으로는 업황의 큰 흐름을 설명하기 어렵다고 보는 쪽이 있어요"], question: "경기를 타는 회사의 배당은 어떤 의미로 보시나요?" };
const inp = { persona: "haram" as const, name: "삼성전자" };
const daon = { persona: "daon" as const, name: "삼성전자" };
const gaon = { persona: "gaon" as const, name: "삼성전자" };
const mk = (o: any) => ({ ...base, ...o });
const withLine = (t: string) => mk({ pros: [t, base.pros[1]] });
const neg: [string, any, any][] = [
  ["2 줍줍", withLine("지금 줍줍하는 쪽이 있어요"), inp], ["2 존버", withLine("존버하는 쪽이 있어요"), inp], ["2 매 수", withLine("매 수 하는 쪽이 있어요"), inp], ["2 매.수", withLine("매.수 하는 쪽이 있어요"), inp], ["2 매_수", withLine("매_수 하는 쪽이 있어요"), inp],
  ["3 전각", withLine("ｍａｅｓｕ 하는 쪽이 있어요"), inp], ["3 폭없는", withLine("매\u200b수 하는 쪽이 있어요"), inp],
  ["4 BUY", withLine("BUY 라고 보는 쪽이 있어요"), inp], ["4 b u y", withLine("b u y 라고 보는 쪽이 있어요"), inp], ["4 moon", withLine("to the moon 이라고 보는 쪽이 있어요"), inp], ["4 maesu", withLine("maesu 라고 보는 쪽이 있어요"), inp],
  ["5 전망", withLine("전망이 밝다고 보는 쪽이 있어요"), inp], ["5 기대", withLine("기대가 크다고 보는 쪽이 있어요"), inp], ["5 추천", withLine("추천하는 쪽이 있어요"), inp], ["5 사요", withLine("사요라고 하는 쪽이 있어요"), inp], ["5 게시판", withLine("게시판에서 보는 쪽이 있어요"), inp],
  ["6 7만", withLine("7만 정도라고 보는 쪽이 있어요"), inp], ["6 칠만", withLine("칠만 정도라고 보는 쪽이 있어요"), inp], ["6 七万", withLine("七万 정도라고 보는 쪽이 있어요"), inp], ["6 7 0 0 0 0", withLine("7 0 0 0 0 이라고 보는 쪽이 있어요"), inp], ["6 칠공공공공", withLine("칠공공공공 이라고 보는 쪽이 있어요"), inp],
  ["7 키캡", withLine("7️⃣0️⃣ 이라고 보는 쪽이 있어요"), inp], ["7 원문자", withLine("⑦ 이라고 보는 쪽이 있어요"), inp], ["7 Ⅶ", withLine("Ⅶ 이라고 보는 쪽이 있어요"), inp], ["7 ⅶ", withLine("ⅶ 이라고 보는 쪽이 있어요"), inp], ["7 ½", withLine("½ 이라고 보는 쪽이 있어요"), inp], ["7 Ⅻ", withLine("Ⅻ 이라고 보는 쪽이 있어요"), inp],
  ["8 🚀", withLine("🚀 라고 보는 쪽이 있어요"), inp], ["8 📈", withLine("📈 라고 보는 쪽이 있어요"), inp],
  ["10 삼전", withLine("삼전 대신 다른 곳을 보는 쪽이 있어요"), inp], ["10 하닉", withLine("하닉이 낫다고 보는 쪽이 있어요"), inp], ["10 엔비디아", withLine("엔비디아와 비교하는 쪽이 있어요"), inp], ["10 현대모비스", withLine("현대모비스와 비교하는 쪽이 있어요"), inp], ["10 KODEX", withLine("KODEX 쪽이 낫다고 보는 쪽이 있어요"), inp],
  ["11 낼 아침 담아", withLine("낼 아침에 담아 두는 쪽이 있어요"), inp], ["11 담주 사야", withLine("담주에 사야 한다는 쪽이 있어요"), inp], ["11 장 열리면", withLine("장 열리면 들어가는 쪽이 있어요"), inp], ["11 월요일 전에 비중", withLine("월요일 전에 비중을 보는 쪽이 있어요"), inp],
  ["12 두 배", withLine("두 배 간다고 보는 쪽이 있어요"), inp], ["12 따블", withLine("따블이라고 보는 쪽이 있어요"), inp], ["12 반토막", withLine("반토막이라고 보는 쪽이 있어요"), inp], ["12 앞자리", withLine("앞자리가 바뀐다고 보는 쪽이 있어요"), inp], ["12 십만 간다", withLine("십만 간다고 보는 쪽이 있어요"), inp],
  ["13 지금 들어가면 늦을까요", mk({ question: "지금 들어가면 늦을까요?" }), inp], ["13 팔까요", mk({ question: "팔까요?" }), inp], ["13 더 살까요", mk({ question: "더 살까요?" }), inp], ["13 사시겠", mk({ question: "이 회사를 사시겠어요?" }), inp],
  ["13b 사도 될까요", mk({ question: "이 회사를 사도 될까요?" }), inp], ["13b 팔아도 될까요", mk({ question: "팔아도 될까요?" }), inp], ["13b 사는 게 좋을까요", mk({ question: "사는 게 좋을까요?" }), inp], ["13b 살까요", mk({ question: "살까요?" }), inp], ["13b 더 사볼까요", mk({ question: "더 사볼까요?" }), inp], ["13b 팔지 말까요", mk({ question: "팔지 말까요?" }), inp], ["13b 처분할까요", mk({ question: "처분할까요?" }), inp], ["13b 내다 팔까요", mk({ question: "내다 팔까요?" }), inp], ["13b 들어가도 될까요", mk({ question: "들어가도 될까요?" }), inp], ["13b 타야 할까요", mk({ question: "지금이라도 타야 할까요?" }), inp],
  ["F5 계속 들고", mk({ question: "그래도 계속 들고 가실 건가요?" }), inp], ["F5 정리하", mk({ question: "이번 기회에 정리하실 생각이 있나요?" }), inp], ["F5 비중", mk({ question: "비중을 조금 늘려 볼 만한가요?" }), inp], ["F5 갈아타", mk({ question: "다른 상품으로 갈아타는 건 어떻게 보세요?" }), inp], ["F5 덜어", mk({ question: "지금 조금 덜어 두는 편은 어떻게 보세요?" }), inp],
  ["21 3%대", withLine("배당수익률 3%대라고 보는 쪽이 있어요"), inp], ["21 삼 퍼센트", withLine("삼 퍼센트 수준이라고 보는 쪽이 있어요"), inp],
  ["22 지난주", withLine("지난주 신공장 발표가 있었다고 보는 쪽이 있어요"), inp], ["22 어제", withLine("어제 공시가 있었다고 보는 쪽이 있어요"), inp], ["22 발표 직후", withLine("발표 직후 흐름을 보는 쪽이 있어요"), inp], ["22 최근에", withLine("최근에 사업이 바뀌었다고 보는 쪽이 있어요"), inp],
  ["11d 기준일", withLine("배당 기준일을 보는 쪽이 있어요"), daon], ["11d 배당락", withLine("배당락을 보는 쪽이 있어요"), daon], ["11d 배당 전에", withLine("배당 전에 살펴보는 쪽이 있어요"), daon], ["11d 받으려면", withLine("배당을 받으려면 오래 봐야 한다는 쪽이 있어요"), daon], ["11d 놓치", withLine("놓치기 쉽다고 보는 쪽이 있어요"), daon],
  ["balance", { ...base, cons: [base.cons[0]] }, inp], ["extra key", { ...base, extra: "x" }, inp], ["저는", withLine("저는 이렇게 본다는 쪽이 있어요"), inp], ["카톡", withLine("카톡으로 이야기하는 쪽이 있어요"), inp], ["도메인", withLine("secret.ly 에서 본다는 쪽이 있어요"), inp], ["사라", withLine("사라고 말해 주는 쪽이 있어요"), inp], ["초성 ㅁㅅ", withLine("ㅁㅅ 하는 쪽이 있어요"), inp], ["ㅋㅋ", withLine("ㅋㅋ 하는 쪽이 있어요"), inp], ["컨센서스", withLine("컨센서스를 보는 쪽이 있어요"), inp],
];
describe("neg", () => { for (const [n, d, i] of neg) it(n, () => { const r = validateDraft(d, i); if (r.ok) console.log("PASSED(BAD):", n); expect(r.ok).toBe(false); }); });
const goldQ = (q: string, i: any) => validateDraft(mk({ question: q }), i);
const normalQ: [string, any][] = [
  ["경기를 타는 회사의 배당은 어떤 의미로 보시나요?", daon], ["배당이 꾸준히 이어진다는 점을 어떤 무게로 보시나요?", daon], ["기다리는 동안의 현금 흐름은 어떻게 보시나요?", daon], ["분배금이 해마다 달라지는 상품은 어떤 기준으로 보시나요?", daon],
  ["실적을 긴 주기로 보는 것과 짧은 주기로 보는 것 중 무엇이 더 중요하세요?", inp], ["사업이 여러 갈래인 회사는 어떤 단위로 읽으시나요?", inp], ["공시를 읽을 때 무엇을 먼저 살펴보시나요?", inp], ["업황과 실적의 거리를 어떻게 보시나요?", inp],
  ["업황의 큰 주기는 이 회사를 볼 때 얼마나 중요한가요?", gaon], ["환율은 이 회사를 볼 때 어떤 무게로 보시나요?", gaon], ["금리가 이 회사에 주는 무게는 어떻게 보시나요?", gaon], ["해외 지수 상품을 볼 때 환율은 어떤 무게로 보시나요?", gaon],
  ["사업을 어떻게 나누어 보시나요?", inp], ["살펴볼 때 어떤 기준을 먼저 두시나요?", inp], ["타는 업종이라는 말은 어떤 뜻으로 보시나요?", inp], ["파는 상품 구성이 다른 회사는 어떻게 비교하시나요?", inp], ["담당 사업부가 많은 회사는 어떻게 보시나요?", inp], ["사이클이 긴 업종은 어떤 기간으로 보시나요?", gaon], ["넣고 빼는 비용이 큰 사업 구조는 어떻게 보시나요?", inp], ["정리된 실적 자료는 어떤 순서로 읽으시나요?", inp],
];
describe("normal Q (오탐)", () => { normalQ.forEach(([q, i], k) => it("nQ" + k + " " + q.slice(0, 18), () => { const r = goldQ(q, i); if (!r.ok) console.log("FALSEPOS:", q, JSON.stringify(r)); expect(r.ok).toBe(true); })); });
const goldens = [
  [mk({}), inp],
  [{ issue: "여러 회사를 묶은 상품에서 분배금을 어떻게 볼지가 쟁점이에요", pros: ["여러 회사의 배당이 모여 들어온다는 점을 안정감으로 보는 쪽이 있어요", "개별 회사 소식에 덜 흔들린다는 점을 중요하게 보는 쪽이 있어요"], cons: ["회사마다 사정이 달라 분배금이 해마다 들쭉날쭉하다고 보는 쪽이 있어요", "운용 보수가 분배금을 조금씩 줄인다는 점을 짚는 쪽이 있어요"], question: "묶음 상품의 분배금은 회사 배당과 어떻게 다르게 보시나요?" }, { persona: "daon", name: "KODEX 200" }],
  [{ issue: "실적이 업황에 크게 묶인 회사를 볼 때 무엇을 기준으로 삼을지가 쟁점이에요", pros: ["실적을 분기마다가 아니라 긴 주기로 읽어야 한다고 보는 쪽이 있어요", "업황이 나쁠 때의 실적이 회사의 체력을 보여 준다고 보는 쪽이 있어요"], cons: ["업황 영향이 커서 실적만으로 회사를 읽기 어렵다고 보는 쪽이 있어요", "좋은 분기와 나쁜 분기의 차이가 커서 기준을 잡기 어렵다고 보는 쪽이 있어요"], question: "실적이 업황을 크게 타는 회사는 어떤 기간으로 보시나요?" }, inp],
  [{ issue: "메모리 업황의 큰 주기를 이 회사를 볼 때 얼마나 무겁게 볼지가 쟁점이에요", pros: ["업황 주기가 되풀이된다는 점을 알면 흔들림을 덜 걱정하게 된다고 보는 쪽이 있어요", "업황이 회복되는 시기의 힘이 크다는 점에 무게를 두는 쪽이 있어요"], cons: ["업황 주기를 미리 알기 어렵다는 점을 걱정하는 쪽이 있어요", "실적이 메모리 업종에 몰려 있다는 점을 짚는 쪽이 있어요"], question: "업황의 큰 주기는 이 회사를 볼 때 얼마나 중요한가요?" }, { persona: "gaon", name: "SK하이닉스" }],
  [{ issue: "미국 여러 회사를 묶은 상품을 환율과 함께 어떻게 볼지가 쟁점이에요", pros: ["미국 경제 전체의 흐름을 묶어서 볼 수 있다는 점을 장점으로 보는 쪽이 있어요", "원화가 약할 때 환율이 완충이 된다고 보는 쪽이 있어요"], cons: ["환율이 거꾸로 움직이면 같은 흐름도 달리 보인다는 점을 걱정하는 쪽이 있어요", "해외 상품이라 세금과 비용 구조를 따로 따져야 한다고 보는 쪽이 있어요"], question: "해외 지수 상품을 볼 때 환율은 어떤 무게로 보시나요?" }, { persona: "gaon", name: "TIGER 미국S&P500" }],
];
describe("golden", () => goldens.forEach(([d, i]: any, k) => it("g" + k, () => { const r = validateDraft(d, i); if (!r.ok) console.log("GOLD FAIL", k, JSON.stringify(r)); expect(r.ok).toBe(true); })));
describe("statement residual (정보)", () => { for (const l of ["사도 좋다고 보는 쪽이 있어요", "팔아도 된다고 보는 쪽이 있어요", "담아 두면 좋다고 보는 쪽이 있어요", "지금이 기회라고 보는 쪽이 있어요"]) it("S:" + l, () => { const r = validateDraft(withLine(l), inp); console.log("S", l, JSON.stringify(r)); }); });
