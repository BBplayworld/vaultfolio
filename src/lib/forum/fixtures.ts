// 종목 이야기 예시 글 5건(spec 4.3) — preview feed·체험 모드가 쓴다. 3.3 검사를 통과해야 한다(테스트로 고정).
// 작성일은 쓰는 쪽이 오늘(KST)로 바꿔 보여 준다(`오늘의 쟁점 · 오늘`).
import type { ForumFeed, ForumPost, PersonaId } from "./types";

type Base = Omit<ForumPost, "v" | "id" | "date" | "model" | "createdAt">;
const BASE: Base[] = [
  { persona: "daon", ticker: "005930", name: "삼성전자", angle: "업황과 배당",
    issue: "반도체처럼 경기를 타는 업종에서 배당을 어떤 의미로 볼지가 쟁점이에요",
    pros: ["경기를 타는 업종일수록 배당이 버티는 힘을 보여 준다고 보는 쪽이 있어요", "배당을 받으며 긴 시간을 견딜 수 있다는 점을 중요하게 보는 쪽이 있어요"],
    cons: ["업황이 나쁠 때는 배당보다 투자에 돈을 쓰는 편이 낫다고 보는 쪽이 있어요", "배당만으로는 업황의 큰 흐름을 설명하기 어렵다고 보는 쪽이 있어요"],
    question: "경기를 타는 회사의 배당은 어떤 의미로 보시나요?" },
  { persona: "daon", ticker: "069500", name: "KODEX 200", angle: "분배금 구조",
    issue: "여러 회사를 묶은 상품에서 분배금을 어떻게 볼지가 쟁점이에요",
    pros: ["여러 회사의 배당이 모여 들어온다는 점을 안정감으로 보는 쪽이 있어요", "개별 회사 소식에 덜 흔들린다는 점을 중요하게 보는 쪽이 있어요"],
    cons: ["회사마다 사정이 달라 분배금이 해마다 들쭉날쭉하다고 보는 쪽이 있어요", "운용 보수가 분배금을 조금씩 줄인다는 점을 짚는 쪽이 있어요"],
    question: "묶음 상품의 분배금은 회사 배당과 어떻게 다르게 보시나요?" },
  { persona: "haram", ticker: "005930", name: "삼성전자", angle: "업황과 실적",
    issue: "실적이 업황에 크게 묶인 회사를 볼 때 무엇을 기준으로 삼을지가 쟁점이에요",
    pros: ["실적을 분기마다가 아니라 긴 주기로 읽어야 한다고 보는 쪽이 있어요", "업황이 나쁠 때의 실적이 회사의 체력을 보여 준다고 보는 쪽이 있어요"],
    cons: ["업황 영향이 커서 실적만으로 회사를 읽기 어렵다고 보는 쪽이 있어요", "좋은 분기와 나쁜 분기의 차이가 커서 기준을 잡기 어렵다고 보는 쪽이 있어요"],
    question: "실적이 업황을 크게 타는 회사는 어떤 기간으로 보시나요?" },
  { persona: "gaon", ticker: "000660", name: "SK하이닉스", angle: "업황 주기",
    issue: "메모리 업황의 큰 주기를 이 회사를 볼 때 얼마나 무겁게 볼지가 쟁점이에요",
    pros: ["업황 주기가 되풀이된다는 점을 알면 흔들림을 덜 걱정하게 된다고 보는 쪽이 있어요", "업황이 회복되는 시기의 힘이 크다는 점에 무게를 두는 쪽이 있어요"],
    cons: ["업황 주기를 미리 알기 어렵다는 점을 걱정하는 쪽이 있어요", "실적이 메모리 업종에 몰려 있다는 점을 짚는 쪽이 있어요"],
    question: "업황의 큰 주기는 이 회사를 볼 때 얼마나 중요한가요?" },
  { persona: "gaon", ticker: "360750", name: "TIGER 미국S&P500", angle: "해외 지수와 환율",
    issue: "미국 여러 회사를 묶은 상품을 환율과 함께 어떻게 볼지가 쟁점이에요",
    pros: ["미국 경제 전체의 흐름을 묶어서 볼 수 있다는 점을 장점으로 보는 쪽이 있어요", "원화가 약할 때 환율이 완충이 된다고 보는 쪽이 있어요"],
    cons: ["환율이 거꾸로 움직이면 같은 흐름도 달리 보인다는 점을 걱정하는 쪽이 있어요", "해외 상품이라 세금과 비용 구조를 따로 따져야 한다고 보는 쪽이 있어요"],
    question: "해외 지수 상품을 볼 때 환율은 어떤 무게로 보시나요?" },
];

export const FIXTURE_BASES = BASE;

/** 예시 feed — 작성일을 date(오늘 KST)로 바꾼다. today = 페르소나 고정 순서 3건(다온·하람·가온), latest = 종목별 1건 */
export function fixtureFeed(date: string): ForumFeed {
  const mk = (b: Base): ForumPost => ({ v: 1, id: `${date}-${b.persona}-${b.ticker}`, date, model: "fixture", createdAt: 0, ...b });
  const posts = BASE.map(mk);
  const pick = (p: PersonaId) => posts.find((x) => x.persona === p)!;
  const today = [pick("daon"), pick("haram"), pick("gaon")];
  const latest: Record<string, ForumPost> = {};
  for (const p of posts) latest[p.ticker] = p;
  return { paused: false, today, latest };
}
