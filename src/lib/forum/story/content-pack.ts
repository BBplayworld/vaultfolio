// AI 글 내용 보강(5.280, 대표 12-31 지시, business-pm 자료집 5.280-content-pack.md) — 계좌·전략·참고 대가 '이유 문장' 상수와 페르소나 매핑.
// 이유 문장에는 숫자(세율·한도·금액·수익률·분배율)를 넣지 않는다. 운용사명·티커·보유 공시·권위 단정 0. 이 모듈은 자산 데이터·네트워크를 import하지 않는다.
import type { PersonaId } from "../types";

export type AccountId = "isa" | "pension" | "irp" | "direct" | "general" | "dca";
export type StrategyId = "covered" | "divgrowth" | "highdiv" | "semi" | "concentrated" | "indexdca";
export type MentorId = "buffett" | "bogle" | "dalio" | "lynch" | "nps" | "norway" | "swensen";
export interface ContentPick { account?: AccountId; strategy?: StrategyId; mentor?: MentorId; /** 구성 이유(페르소나 공통 이유 문장) */ reason?: boolean }

/** 계좌·방식 — token은 본문에 나오면 이 글에서 고른 계좌인지 검사하는 말, line은 모델에 주는 이유 문장(1인칭으로 풀어쓰기) */
export const ACCOUNTS: Record<AccountId, { token: string; label: string; line: string }> = {
  isa: { token: "ISA", label: "ISA", line: "한 계좌 안에서 손익을 합쳐 세금을 계산하니까 국내 상장 ETF를 모아 두기 편해요. 대신 몇 년은 묶어 둬야 한다는 게 고민이에요" },
  pension: { token: "연금저축", label: "연금저축", line: "세금을 나중에 내니까 오래 둘 해외 지수 ETF를 여기 넣어요. 중간에 빼기 어렵다는 게 오히려 장점이라고 보는 사람도 많아요" },
  irp: { token: "IRP", label: "IRP", line: "노후까지 오래 둘 돈이라 IRP에 넣었어요. 중간에 빼기 어렵고 위험자산에 둘 수 있는 비중에 제한이 있다는 게 신경 쓰여요" },
  direct: { token: "해외직투", label: "해외직투", line: "미국 개별 기업이나 현지 ETF를 바로 사려고요. 달러로 들고 있는 것 자체가 분산이라고 생각해요. 환전 시점이 늘 고민이에요" },
  general: { token: "일반 계좌", label: "일반 계좌", line: "국내 주식은 일반 계좌로도 매매차익 부담이 적어서 개별주는 여기서 해요. 언제든 뺄 수 있는 돈은 여기 둬요" },
  dca: { token: "적립식", label: "적립식", line: "언제 살지 고민하기 싫어서 정해진 날 같은 만큼씩 사요. 앱 자동 모으기로 해 두면 덜 들여다보게 돼요" },
};
/** 전략 — token이 없으면(개별주 집중·지수 적립) 본문 단어 검사는 하지 않는다 */
export const STRATEGIES: Record<StrategyId, { token?: string; label: string; line: string }> = {
  covered: { token: "커버드콜", label: "커버드콜", line: "변동성이 큰 장에서 매달 받는 분배금이 마음 편해서 커버드콜을 담아요. 오르는 장에서는 덜 따라가고, 분배금이 원금에서 나가는 건 아닌지 신경 쓰여요" },
  divgrowth: { token: "배당성장", label: "배당성장", line: "배당이 해마다 느는 쪽을 보고 담았어요. 기술주가 오를 때는 좀 지루했어요. 지수 ETF랑 속을 보면 겹치는 종목이 있는지도 궁금해요" },
  highdiv: { token: "고배당", label: "국내 고배당", line: "배당 들어오는 날이 위안이 돼서 국내 고배당을 담아요. 세제 얘기가 나올 때마다 흔들리는 게 좀 불편해요" },
  semi: { label: "반도체 ETF", line: "개별 반도체 종목에 더해 ETF로도 반도체를 담았어요. 이게 분산인지 그냥 같은 걸 다르게 든 건지 모르겠어요" },
  concentrated: { label: "개별주 집중", line: "제가 아는 회사 몇 곳에 모아서 담고 있어요. 하다 보니 한쪽으로 몰린 건 아닌지, 이게 분산이 맞는지 고민이에요" },
  indexdca: { label: "지수 적립", line: "매달 같은 날 지수 ETF를 사고 있어요. 거의 안 들여다보는데, 이대로 몇 년을 더 둘지 기준이 없어요" },
};
/** 참고 대가·기관 — 이름 1명 + 원칙 한 줄까지만 쓰고 바로 내 고민으로 돌아온다(원칙을 결론의 근거로 쓰지 않는다) */
export const MENTORS: Record<MentorId, { token: string; label: string; line: string }> = {
  buffett: { token: "버핏", label: "버핏", line: "버핏은 자기가 설명할 수 있는 회사만 들고 있으라는 쪽이고, 가족 몫은 대부분 저비용 지수펀드에 두라고 했어요" },
  bogle: { token: "보글", label: "보글", line: "보글은 종목 고르기보다 저비용 지수로 시장 전체를 오래 들고 가는 쪽을 강조했어요" },
  dalio: { token: "달리오", label: "달리오", line: "달리오는 서로 덜 엮인 수익원을 여럿 두는 게 잘 분산하는 거라고 했어요" },
  lynch: { token: "린치", label: "린치", line: "린치는 생활에서 아는 회사에서 출발하되 실적으로 확인하라고 했어요" },
  nps: { token: "국민연금", label: "국민연금", line: "국민연금은 해마다 목표 비중을 정해 두고 허용 범위 안에서 맞춰요" },
  norway: { token: "노르웨이", label: "노르웨이 국부펀드", line: "노르웨이 국부펀드는 전 세계 여러 나라 기업에 나눠서 오래 운용해요" },
  swensen: { token: "스웬슨", label: "스웬슨", line: "예일 기금을 굴린 스웬슨은 개인은 저비용 지수로 넓게 나누고 정한 비중을 지켜 맞추라고 했어요" },
};

/** 페르소나별 글에 쓸 수 있는 계좌·전략·대가(자료집 5절). 가온의 자산배분은 보유 풀에 채권·금 근거가 없어 제외 */
export const PERSONA_CONTENT: Record<PersonaId, { account: AccountId[]; strategy: StrategyId[]; mentor: MentorId[] }> = {
  daon: { account: ["pension", "irp", "dca"], strategy: ["indexdca", "divgrowth", "highdiv"], mentor: ["bogle", "nps", "buffett"] },
  haram: { account: ["general", "direct"], strategy: ["concentrated"], mentor: ["lynch", "buffett"] },
  gaon: { account: ["isa", "direct"], strategy: ["covered", "semi"], mentor: ["dalio", "norway"] },
  doam: { account: ["general"], strategy: ["concentrated"], mentor: ["swensen", "lynch"] },
};

/** 새 주제 4종 — 기존 주제와 같은 방식으로 구성에서 뽑는다 */
export const CONTENT_TOPICS = ["why", "account", "strategy", "mentor"] as const;
export const isContentTopic = (t: string): boolean => (CONTENT_TOPICS as readonly string[]).includes(t);

/** 본문에 나오면 '이 글에서 고른 것'만 허용하는 말(범위 검사) */
export const ACCOUNT_TOKENS: readonly string[] = Object.values(ACCOUNTS).map((a) => a.token);
export const STRATEGY_TOKENS: readonly string[] = ["커버드콜", "배당성장", "고배당", "올웨더", "자산배분"];
export const MENTOR_TOKENS: readonly string[] = Object.values(MENTORS).map((m) => m.token).concat("예일");

/** 모델에 주는 소재 줄(이유 문장) — 고른 계좌·전략·대가 각 1개 */
export function contentLines(c: ContentPick | undefined, persona?: PersonaId): string[] {
  if (!c) return [];
  return [
    ...(c.reason ? [`내 구성 이유: ${PERSONA_REASON[persona ?? "daon"]}`] : []),
    ...(c.account ? [`계좌: ${ACCOUNTS[c.account].label} — ${ACCOUNTS[c.account].line}`] : []),
    ...(c.strategy ? [`전략: ${STRATEGIES[c.strategy].label} — ${STRATEGIES[c.strategy].line}`] : []),
    ...(c.mentor ? [`참고한 사람: ${MENTORS[c.mentor].label} — ${MENTORS[c.mentor].line}`] : []),
  ];
}
/** 본문 범위 검사용 허용 말 목록 */
export function allowedTokens(c: ContentPick | undefined, heldStrategyTokens: string[] = []): { account: string[]; strategy: string[]; mentor: string[] } {
  return {
    account: c?.account ? [ACCOUNTS[c.account].token] : [],
    strategy: [...(c?.strategy && STRATEGIES[c.strategy].token ? [STRATEGIES[c.strategy].token as string] : []), ...heldStrategyTokens],
    mentor: c?.mentor ? [MENTORS[c.mentor].token, ...(c.mentor === "swensen" ? ["예일"] : [])] : [],
  };
}

/** 구성 이유 — 계좌·전략·대가가 아닌 글에서 '내 이유' 1문장의 소재(공개 통계·성향 기반, 숫자 0) */
export const PERSONA_REASON: Record<PersonaId, string> = {
  daon: "오래 이어 가려고 지수 ETF를 중심에 두고, 나머지는 많이들 아는 회사로 채웠어요",
  haram: "회사 실적을 직접 확인하고 싶어서 제가 아는 회사 위주로 담았어요",
  gaon: "한 나라에만 몰리지 않게 국내 종목과 해외 종목을 같이 담았어요",
  doam: "처음에는 많이들 사는 분야라서 골랐는데, 지금은 그 이유가 아직 맞는지 보고 있어요",
};
/** '내 이유' 문장이 본문에 들어갔는지 — 고른 소재의 말(계좌·전략·대가 이름)이 있으면 그 말 + 이유 표현, 없으면 이유 표현만 */
export const REASON_MARK = /이유|려고|위해|해서|돼서|되어서|라서|이라서|니까|으니까|때문|덕분|싶어서|어서|아서|여서|기에|거든요|라고\s*했|강조했|말했|참고해|참고하|따라|삼아|본떠|닮아|배워/;
export function reasonTokens(c: ContentPick | undefined): string[] {
  if (!c) return [];
  return [c.account ? ACCOUNTS[c.account].token : "", c.strategy ? STRATEGIES[c.strategy].token ?? "" : "", c.mentor ? MENTORS[c.mentor].token : ""].filter(Boolean);
}
