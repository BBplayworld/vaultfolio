import { STOCK_META } from "./portfolio";
// AI 글 내용 보강(5.280, 대표 12-31 지시, business-pm 자료집 5.280-content-pack.md) — 계좌·전략·참고 대가 '이유 문장' 상수와 페르소나 매핑.
// 이유 문장에는 숫자(세율·한도·금액·수익률·분배율)를 넣지 않는다. 운용사명·티커·보유 공시·권위 단정 0. 이 모듈은 자산 데이터·네트워크를 import하지 않는다.
import type { PersonaId } from "../types";

export type AccountId = "isa" | "pension" | "irp" | "direct" | "general" | "dca";
export type StrategyId = "covered" | "divgrowth" | "highdiv" | "semi" | "concentrated" | "indexdca";
export type MentorId = "buffett" | "bogle" | "dalio" | "lynch" | "nps" | "norway" | "swensen";
export interface ContentPick { account?: AccountId; strategy?: StrategyId; mentor?: MentorId; /** 구성 이유(페르소나 공통 이유 문장) */ reason?: boolean; /** 구성이 이유의 전제를 만족하면 cond, 아니면 plain */ rk?: "cond" | "plain" }

/** 계좌·방식 — token은 본문에 나오면 이 글에서 고른 계좌인지 검사하는 말, line은 모델에 주는 이유 문장(1인칭으로 풀어쓰기) */
export const ACCOUNTS: Record<AccountId, { token: string; label: string; line: string }> = {
  isa: { token: "ISA", label: "ISA", line: "국내 상장 주식·ETF를 한 계좌에 모아 관리·몇 년 묶이는 점이 고민" },
  pension: { token: "연금저축", label: "연금저축", line: "노후까지 두는 돈·오래 둘 해외 지수 ETF·중간에 빼기 어려운 점" },
  irp: { token: "IRP", label: "IRP", line: "노후까지 오래 둘 돈·중간에 빼기 어려움·위험자산에 둘 수 있는 비중 제한이 신경 쓰임" },
  direct: { token: "해외직투", label: "해외직투", line: "미국 개별 기업·현지 ETF를 바로 담음·달러로 들고 있는 분산·환전 시점이 고민" },
  general: { token: "일반 계좌", label: "일반 계좌", line: "국내 개별주는 일반 계좌에서·언제든 뺄 수 있는 돈" },
  dca: { token: "적립식", label: "적립식", line: "언제 살지 고민하기 싫음·정해진 날 같은 만큼씩·앱 자동 모으기라 덜 들여다봄" },
};
/** 전략 — token이 없으면(개별주 집중·지수 적립) 본문 단어 검사는 하지 않는다. pros는 담은 이유에만, cons는 고민에만 쓴다. 국내·미국 말은 라벨에 박지 않고 실제 보유에서 만든다(strategyLabel) */
export const STRATEGIES: Record<StrategyId, { token?: string; label: string; pros: string; cons: string }> = {
  covered: { token: "커버드콜", label: "커버드콜", pros: "매달 받는 분배금이 편함", cons: "오르는 장에선 덜 따라감·분배금이 원금에서 나가는지 신경 쓰임" },
  divgrowth: { token: "배당성장", label: "배당성장", pros: "배당이 해마다 느는 쪽", cons: "기술주가 오를 땐 지루했음·지수 ETF와 속이 겹치는지 헷갈림" },
  highdiv: { token: "고배당", label: "고배당", pros: "배당 들어오는 날이 위안", cons: "배당 소식에 마음이 흔들리는 점이 불편" },
  semi: { label: "반도체 ETF", pros: "ETF로도 반도체를 같이 담아 둠", cons: "분산인지 같은 걸 다르게 든 건지 모르겠음" },
  concentrated: { label: "개별주 집중", pros: "제가 아는 회사 몇 곳에 모음", cons: "한쪽으로 몰린 건 아닌지·분산이 맞는지 고민" },
  indexdca: { label: "지수 적립", pros: "매달 같은 날 지수 ETF·손이 덜 감", cons: "앞으로 몇 년 더 둘지 기준이 없음" },
};
const STRATEGY_KIND: Partial<Record<StrategyId, string>> = { covered: "covered", divgrowth: "divgrowth", highdiv: "highdiv", semi: "semi" };
/** 전략 라벨 — 그 전략에 해당하는 실제 보유가 모두 국내(국내 상장 국내 자산)거나 모두 해외(미국) 자산일 때만 앞에 붙인다 */
export function strategyLabel(id: StrategyId, held: readonly string[] = []): string {
  const regions = new Set(held.filter((k) => STOCK_META[k]?.kind === STRATEGY_KIND[id] && !!STRATEGY_KIND[id]).map((k) => STOCK_META[k].region));
  const pre = regions.size === 1 ? (regions.has("us") ? "미국 " : "국내 ") : "";
  return `${pre}${STRATEGIES[id].label}`;
}
/** 참고 대가·기관 — 이름 1명 + 원칙 한 줄까지만 쓰고 바로 내 고민으로 돌아온다(원칙을 결론의 근거로 쓰지 않는다) */
export const MENTORS: Record<MentorId, { token: string; label: string; line: string }> = {
  buffett: { token: "버핏", label: "버핏", line: "설명할 수 있는 회사만 들기·가족 몫은 저비용 지수펀드" },
  bogle: { token: "보글", label: "보글", line: "종목 고르기보다 저비용 지수·시장 전체를 오래 들고 가기" },
  dalio: { token: "달리오", label: "달리오", line: "서로 덜 엮인 수익원을 여럿 두기·분산" },
  lynch: { token: "린치", label: "린치", line: "생활에서 아는 회사에서 출발·실적으로 확인" },
  nps: { token: "국민연금", label: "국민연금", line: "해마다 목표 비중을 정함·허용 범위 안에서 맞춤" },
  norway: { token: "노르웨이", label: "노르웨이 국부펀드", line: "전 세계 여러 나라 기업에 나눠서 오래 운용" },
  swensen: { token: "스웬슨", label: "스웬슨", line: "예일 기금을 굴린 사람·저비용 지수로 넓게 나누기·정한 비중을 지켜 맞추기" },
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

/** 계좌별 보유 가능 대상(코드 상수) — key는 종목 코드: 6자리 숫자=국내 상장(주식·ETF), 그 밖=해외 상장. 연금저축·IRP는 국내 상장 ETF·펀드만(개별 종목 X) */
export const ACCOUNT_ELIGIBLE: Record<AccountId, (key: string, etf: boolean) => boolean> = {
  isa: (k) => /^\d{6}$/.test(k),
  pension: (k, etf) => /^\d{6}$/.test(k) && etf,
  irp: (k, etf) => /^\d{6}$/.test(k) && etf,
  direct: (k) => !/^\d{6}$/.test(k),
  general: (k) => /^\d{6}$/.test(k),
  dca: () => true,
};
/** ISA 소재 문구 — 세금(손익 합산) 이유는 ETF 대상에만, 국내 개별 주식은 모아 관리하는 이유만 */
export const ISA_LINES = { stock: "국내 상장 주식을 한 계좌에 모아 관리하기 편함·몇 년 묶이는 점이 고민", etf: "한 계좌 안에서 손익을 합쳐 세금 계산·국내 상장 ETF 모아 두기 편함·몇 년 묶이는 점이 고민" } as const;
/** 대상 유형 — 이유·세금 소재는 이 유형에 맞는 것만 배정한다 */
export type TargetType = "krStock" | "usStock" | "krEtf" | "usEtf" | "divEtf" | "sector";
export const targetTypeOf = (key: string, meta?: { etf?: unknown; kind?: string }): TargetType => {
  if (meta?.etf) return meta.kind === "covered" || meta.kind === "divgrowth" || meta.kind === "highdiv" ? "divEtf" : /^\d{6}$/.test(key) ? "krEtf" : "usEtf";
  return /^\d{6}$/.test(key) ? "krStock" : "usStock";
};
/** 종목·분야를 고른 이유 소재(모델이 1인칭으로 풀어쓴다). 세금 말·숫자·전망 0 */
export const TYPE_WHY: Record<TargetType, string[]> = {
  krStock: ["사업을 설명할 수 있어서 골랐음", "국내 회사라 소식을 챙겨 보기 편함"],
  usStock: ["서비스를 직접 써 봐서 익숙함", "해외에도 나눠 두고 싶었음"],
  krEtf: ["종목 하나를 고르기 어려워서 묶음으로 담음", "한 번에 여러 회사를 담고 싶었음"],
  usEtf: ["해외 회사를 한 번에 나눠 담고 싶었음", "종목 하나를 고르기 어려워서 묶음으로 담음"],
  divEtf: ["배당이 들어오는 흐름이 좋아서", "분배금이 들어오는 날이 있으면 오래 두기 편함"],
  sector: ["평소에 자주 접하는 분야라서", "회사 하나보다 분야 전체를 보고 싶어서"],
};
/** 이유 소재의 말 — 오늘(최근) 글에 이미 나온 유형은 다시 배정하지 않는다(모델이 풀어쓰므로 핵심 낱말로 본다) */
export const WHY_MARK: Record<string, RegExp> = {
  "사업을 설명할 수 있어서 골랐음": /설명할\s?수/,
  "국내 회사라 소식을 챙겨 보기 편함": /소식|챙겨\s?보/,
  "서비스를 직접 써 봐서 익숙함": /써\s?[봐봤보]|익숙|친숙/,
  "해외에도 나눠 두고 싶었음": /해외에도/,
  "종목 하나를 고르기 어려워서 묶음으로 담음": /고르기\s?어려|묶음/,
  "한 번에 여러 회사를 담고 싶었음": /여러\s?회사/,
  "해외 회사를 한 번에 나눠 담고 싶었음": /해외\s?회사/,
  "배당이 들어오는 흐름이 좋아서": /배당이?\s?들어오는\s?흐름/,
  "분배금이 들어오는 날이 있으면 오래 두기 편함": /분배금|들어오는\s?날/,
  "평소에 자주 접하는 분야라서": /자주\s?접/,
  "회사 하나보다 분야 전체를 보고 싶어서": /분야\s?전체/,
};
export function whyFor(type: TargetType, turn: number, used: string[] = []): string | undefined {
  const free = TYPE_WHY[type].filter((w) => !used.some((u) => WHY_MARK[w]?.test(u)));
  return free.length ? free[turn % free.length] : undefined;
}
/** 세금 이유 문장 — 코드가 그대로 쓴다(모델의 세금 서술은 폐기). 숫자·세율·금액·권유 0, 계좌 이름 0(계좌 문장과 겹치지 않게).
 *  출처(korea.kr): 국내 상장주식 148949309 · 해외주식 148972646 · 배당 원천징수(국세청) · 종합과세 148978460 · 배당 148782263 · ISA 156067884 (연금 과세이연은 직접 근거를 못 찾아 제외) — dev-notes 참고 */
export type TaxId = "krSell" | "usSell" | "krDividend" | "comprehensive" | "isa";
export const TAX_LINES: Record<TaxId, { accounts: (AccountId | "none")[]; types: TargetType[]; line: string }> = {
  krSell: { accounts: ["none", "general"], types: ["krStock"], line: "대주주가 아니면 국내 주식은 팔 때 차익에 세금이 없는 점도 봤어요" },
  usSell: { accounts: ["none", "direct"], types: ["usStock"], line: "해외 주식은 팔 때 차익에 양도세 신고가 필요한 점도 따져 봤어요" },
  krDividend: { accounts: ["none", "general"], types: ["krStock"], line: "배당은 배당소득세를 떼고 들어온다는 점도 따져 봤어요" },
  comprehensive: { accounts: ["none", "general"], types: ["krStock"], line: "배당과 이자가 많아지면 종합과세가 되는 점도 알아봤어요" },
  isa: { accounts: ["isa"], types: ["krEtf", "divEtf"], line: "이 계좌는 손익을 합쳐 세금을 매기는 점을 보고 골랐어요" },
};
/** 대상에 맞는 세금 문장 — 오늘 글에 이미 쓴 문장은 빼고 첫 번째 */
export function taxLineFor(account: AccountId | "none", type: TargetType, used: string[] = []): string | undefined {
  return Object.values(TAX_LINES).find((t) => t.accounts.includes(account) && t.types.includes(type) && !used.some((u) => u.includes(t.line)))?.line;
}
/** 모델에 주는 소재 줄(이유 문장) — 고른 계좌·전략·대가 각 1개 */
/** 해외직투 소재 문구는 실제 배정 대상 종류(개별주/ETF)에 맞는 것만 — 둘 다면 둘 다 */
export const DIRECT_LINES = { stock: "미국 회사를 직접 담음·달러로 들고 있는 분산·환전 시점이 고민", etf: "현지 ETF를 바로 담음·달러로 들고 있는 분산·환전 시점이 고민", both: "미국 회사와 현지 ETF를 바로 담음·달러로 들고 있는 분산·환전 시점이 고민" } as const;
export function contentLines(c: ContentPick | undefined, persona?: PersonaId, acctNames?: string[], directKind?: keyof typeof DIRECT_LINES, isaKind: keyof typeof ISA_LINES = "stock", held: readonly string[] = []): string[] {
  if (!c) return [];
  return [
    ...(c.reason ? [`내 구성 이유: ${PERSONA_REASON[persona ?? "daon"][c.rk ?? "plain"]}`] : []),
    ...(c.account ? [`계좌: ${ACCOUNTS[c.account].label} — ${c.account === "direct" && directKind ? DIRECT_LINES[directKind] : c.account === "isa" ? ISA_LINES[isaKind] : ACCOUNTS[c.account].line}`] : []),
    ...(c.account && acctNames?.length ? [`계좌 대상: ${acctNames.join("·")} (이 계좌에 넣은 대상 — 같은 문장에 말하고, 전체 포트폴리오를 한 계좌로 말하지 않기. 문장 틀 예: "${acctNames[0]}은 ${ACCOUNTS[c.account].label}에 넣었어요")`] : []),
    ...(c.strategy ? [`전략: ${strategyLabel(c.strategy, held)} — 담은 이유(이것만 이유로): ${STRATEGIES[c.strategy].pros} / 고민(이유로 말하지 않기): ${STRATEGIES[c.strategy].cons}`] : []),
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
/** 구성 이유(키워드형) — cond는 구성이 그 전제를 만족할 때만(다온: 지수 합계 ≥50%, 하람: 개별주 합계 ≥50%, 가온: 국내·해외 모두 보유), 아니면 plain */
export const PERSONA_REASON: Record<PersonaId, { cond: string; plain: string }> = {
  daon: { cond: "오래 이어 감·지수 ETF가 중심·나머지는 많이들 아는 회사", plain: "오래 이어 감·큰 회사 위주·자주 안 들여다봄" },
  haram: { cond: "실적을 직접 확인·제가 아는 사업 위주", plain: "실적을 직접 확인할 수 있는 회사만 고름" },
  gaon: { cond: "한 나라에만 몰리지 않게·국내와 해외를 같이", plain: "관심 있는 회사를 골라 담음" },
  doam: { cond: "처음엔 많이들 사는 분야라서 고름·그 이유가 아직 맞는지 점검 중", plain: "처음엔 많이들 사는 분야라서 고름·그 이유가 아직 맞는지 점검 중" },
};
/** '내 이유' 문장이 본문에 들어갔는지 — 고른 소재의 말(계좌·전략·대가 이름)이 있으면 그 말 + 이유 표현, 없으면 이유 표현만 */
export const REASON_MARK = /이유|려고|위해|해서|돼서|되어서|라서|이라서|니까|으니까|때문|덕분|싶어서|어서|아서|여서|기에|거든요|처럼|말대로|원칙대로|라고\s*했|강조했|말했|참고해|참고하|따라|삼아|본떠|닮아|배워/;
export function reasonTokens(c: ContentPick | undefined): string[] {
  if (!c) return [];
  return [c.account ? ACCOUNTS[c.account].token : "", c.strategy ? STRATEGIES[c.strategy].token ?? "" : "", c.mentor ? MENTORS[c.mentor].token : ""].filter(Boolean);
}
