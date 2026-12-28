// 종목 이야기(#616 1-a) 상수 — 페르소나·쟁점 각도·가상 관심 10종목(운영자 선정, 분기 교체 PR은 CEO 검토 필수, spec 4.2·3.2).
// profileNote·sectorWord는 운영자가 쓴 코드 상수다: KIS·시세·수치 유래 값 0. 양식(F1): `<무엇을 하는/담는> <회사·상품>` 1문장, 사업 구성·상품 구조만.
import type { PersonaId } from "./types";

export const PERSONA_ORDER: readonly PersonaId[] = ["daon", "haram", "gaon"];

export interface PersonaDef {
  id: PersonaId;
  name: string;
  viewpoint: string; // 관점 1낱말
  tone: string; // 말투 규칙(프롬프트용)
  focus: string; // 다루는 질문의 결(프롬프트용)
}

export const PERSONAS: Record<PersonaId, PersonaDef> = {
  daon: { id: "daon", name: "다온", viewpoint: "배당", tone: "차분한 해요체, 짧은 문장", focus: "배당을 이어 가는 의미, 기다림과 현금 흐름, 분배금 구조" },
  haram: { id: "haram", name: "하람", viewpoint: "실적", tone: "정리하는 해요체, 대조 구문(~이라는 쪽과 ~이라는 쪽)", focus: "실적을 어떤 기간으로 볼지, 사업 구조, 업황과 실적의 관계" },
  gaon: { id: "gaon", name: "가온", viewpoint: "업황", tone: "넓게 짚는 해요체, 비유는 쓰지 않음", focus: "업황 주기, 환율·금리가 그 회사에 주는 무게, 묶음 상품의 성격" },
};

export const ANGLES: Record<PersonaId, readonly string[]> = {
  daon: ["배당을 이어 가는 의미", "배당과 투자 사이", "기다림의 비용", "분배금 구조", "현금 흐름의 성격", "배당 정책을 보는 법", "업황과 배당", "장기 보유자의 질문"],
  haram: ["실적을 보는 기간", "사업 구성", "업황과 실적", "사업 쏠림", "비용 구조", "공시를 읽는 법", "경쟁 구도", "실적과 주가의 거리"],
  gaon: ["업황 주기", "환율의 무게", "금리의 무게", "수출과 내수", "원재료", "묶음 상품의 성격", "해외 지수와 환율", "계절성"],
};

export interface ForumTopic {
  ticker: string;
  name: string; // 마스터 약명(kr-stock-master / kr-etf-master)과 같아야 한다(테스트)
  sectorWord: string; // 업종 낱말 1개(운영자 상수, KIS·Gemini 분류 아님)
  profileNote: string; // 사업 구성·상품 구조 1문장
}

// 한 페르소나 안에서 같은 업종 ≤2(해외지수 ETF는 1업종), 가온 10개 중 2개는 국내 상장 해외지수 ETF.
// 시가총액·거래대금 상위권 대형주·대표 ETF에서 골랐다(공개 지표 기준, 보유와 무관). 두 페르소나 공유 종목: 삼성전자·SK하이닉스·POSCO홀딩스(≤3).
export const TOPICS: Record<PersonaId, readonly ForumTopic[]> = {
  daon: [
    { ticker: "005930", name: "삼성전자", sectorWord: "반도체", profileNote: "반도체와 가전·휴대전화를 함께 만드는 회사" },
    { ticker: "069500", name: "KODEX 200", sectorWord: "국내지수", profileNote: "국내 여러 회사를 묶어 담는 지수 상품" },
    { ticker: "105560", name: "KB금융", sectorWord: "금융", profileNote: "은행·보험·증권 계열사를 함께 둔 금융 지주회사" },
    { ticker: "055550", name: "신한지주", sectorWord: "금융", profileNote: "은행·카드·증권 계열사를 함께 둔 금융 지주회사" },
    { ticker: "017670", name: "SK텔레콤", sectorWord: "통신", profileNote: "이동통신과 부가 서비스를 하는 회사" },
    { ticker: "030200", name: "KT", sectorWord: "통신", profileNote: "유선·이동통신과 기업 정보통신 서비스를 하는 회사" },
    { ticker: "033780", name: "KT&G", sectorWord: "담배", profileNote: "담배와 건강기능식품을 만드는 회사" },
    { ticker: "005490", name: "POSCO홀딩스", sectorWord: "철강", profileNote: "철강과 배터리 소재 사업을 함께 하는 지주회사" },
    { ticker: "010950", name: "S-Oil", sectorWord: "정유", profileNote: "원유를 정제해 석유제품과 석유화학 제품을 파는 회사" },
    { ticker: "015760", name: "한국전력", sectorWord: "전력", profileNote: "전기를 사서 전국에 공급하는 공기업 성격의 회사" },
  ],
  haram: [
    { ticker: "005930", name: "삼성전자", sectorWord: "반도체", profileNote: "반도체와 가전·휴대전화를 함께 만드는 회사" },
    { ticker: "000660", name: "SK하이닉스", sectorWord: "반도체", profileNote: "메모리 반도체를 주로 만드는 회사" },
    { ticker: "373220", name: "LG에너지솔루션", sectorWord: "배터리", profileNote: "전기차와 에너지 저장에 쓰이는 배터리를 만드는 회사" },
    { ticker: "207940", name: "삼성바이오로직스", sectorWord: "바이오", profileNote: "다른 제약사의 바이오 의약품을 위탁 생산하는 회사" },
    { ticker: "005380", name: "현대차", sectorWord: "자동차", profileNote: "승용차와 상용차를 만들어 파는 자동차 회사" },
    { ticker: "012330", name: "현대모비스", sectorWord: "자동차", profileNote: "자동차 부품 제조와 사후 부품 공급을 하는 회사" },
    { ticker: "035420", name: "NAVER", sectorWord: "인터넷", profileNote: "검색과 쇼핑·콘텐츠 서비스를 운영하는 인터넷 회사" },
    { ticker: "035720", name: "카카오", sectorWord: "인터넷", profileNote: "메신저를 바탕으로 여러 생활 서비스를 운영하는 회사" },
    { ticker: "051910", name: "LG화학", sectorWord: "화학", profileNote: "석유화학 제품과 배터리 소재를 만드는 회사" },
    { ticker: "068270", name: "셀트리온", sectorWord: "제약", profileNote: "바이오 복제 의약품을 개발해 파는 회사" },
  ],
  gaon: [
    { ticker: "000660", name: "SK하이닉스", sectorWord: "반도체", profileNote: "메모리 반도체를 주로 만드는 회사" },
    { ticker: "005490", name: "POSCO홀딩스", sectorWord: "철강", profileNote: "철강과 배터리 소재 사업을 함께 하는 지주회사" },
    { ticker: "009540", name: "HD한국조선해양", sectorWord: "조선", profileNote: "선박을 설계해 건조하는 조선 지주회사" },
    { ticker: "011200", name: "HMM", sectorWord: "해운", profileNote: "컨테이너 화물선으로 바다 운송을 하는 회사" },
    { ticker: "003490", name: "대한항공", sectorWord: "항공", profileNote: "여객과 화물 항공 운송을 하는 회사" },
    { ticker: "010130", name: "고려아연", sectorWord: "비철금속", profileNote: "아연·연 같은 비철금속을 제련해 파는 회사" },
    { ticker: "096770", name: "SK이노베이션", sectorWord: "정유", profileNote: "정유와 석유화학, 배터리 사업을 함께 하는 지주회사" },
    { ticker: "066570", name: "LG전자", sectorWord: "가전", profileNote: "가전과 TV, 전장 부품을 만드는 회사" },
    { ticker: "360750", name: "TIGER 미국S&P500", sectorWord: "해외지수", profileNote: "미국 대형 기업 여러 곳을 묶어 담는 해외 지수 상품" },
    { ticker: "133690", name: "TIGER 미국나스닥100", sectorWord: "해외지수", profileNote: "미국 기술 중심 기업 여러 곳을 묶어 담는 해외 지수 상품" },
  ],
};

export const SEASONS = ["연초", "결산 시즌"] as const; // `배당 시즌` 삭제(v2.1 F4)

// 모델·온도 — 글 다양성을 위해 분류(0)보다 높게, 그래도 낮게(별도 상수, 5.277 D2)
export const FORUM_MODEL = "gemini-2.5-flash-lite";
export const FORUM_TEMPERATURE = 0.5;

// 하루 상한(3글·LLM 6회) — spec 3.5
export const MAX_POSTS_PER_DAY = 3;
export const MAX_LLM_CALLS_PER_DAY = 6;
export const POST_TTL_SEC = 35 * 24 * 3600;
export const MIN_TIME_BUDGET_MS = 25_000; // 남은 시간이 이보다 적으면 forum 단계 건너뜀(CEO D3 조건 2)

/** 영업일 번호 → (종목 순번, 각도 순번). 같은 (종목, 각도)는 80영업일마다 한 번 */
export function pickIndexes(businessDayNo: number): { topic: number; angle: number } {
  return { topic: businessDayNo % 10, angle: Math.floor(businessDayNo / 10) % 8 };
}
