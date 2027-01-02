// 이야기(#616) AI 상수 — 페르소나·쟁점 각도·관심 분야(운영자 상수, 종목·시세·수치 0). 5.280 MVP: 종목 30개 목록 폐기, 관점+관심 분야 이름만 가진다.
import type { PersonaId } from "./types";

export const PERSONA_ORDER: readonly PersonaId[] = ["daon", "haram", "gaon", "doam"];

/** 영업일 요일(월=1..금=5)별 쉬는 페르소나 — 4명 중 1명이 쉬어 하루 3글(월 다온·화 하람·수 가온·목 도담·금 다온). 시세에 반응하지 않는 결정적 규칙 */
export const restingPersona = (kstWeekday: number): PersonaId => PERSONA_ORDER[(((kstWeekday - 1) % 4) + 4) % 4];

export interface PersonaDef {
  id: PersonaId;
  name: string;
  viewpoint: string; // 관점 1낱말
  tone: string; // 말투 규칙(프롬프트용)
  focus: string; // 다루는 질문의 결(프롬프트용)
}

export const PERSONAS: Record<PersonaId, PersonaDef> = {
  daon: { id: "daon", name: "다온", viewpoint: "장기·국민 구성", tone: "차분한 해요체, 짧은 문장", focus: "오래 이어 가는 구성의 의미, 기다림, 지수와 대형주를 함께 보는 법" },
  haram: { id: "haram", name: "하람", viewpoint: "실적", tone: "정리하는 해요체, 대조 구문(~이라는 쪽과 ~이라는 쪽)", focus: "실적을 어떤 기간으로 볼지, 사업 구조, 업황과 실적의 관계" },
  gaon: { id: "gaon", name: "가온", viewpoint: "업황", tone: "넓게 짚는 해요체, 비유는 쓰지 않음", focus: "업황 주기, 환율·금리가 그 회사에 주는 무게, 묶음 상품의 성격" },
  doam: { id: "doam", name: "도담", viewpoint: "손실 구간·기준 점검", tone: "차분하게 되짚는 해요체, 짧은 문장", focus: "처음 산 이유, 분산 정도, 기다리는 기간과 비용, 처음 가격에 묶이는 마음(기준을 어떻게 볼지로 끝맺기)" },
};

export const ANGLES: Record<PersonaId, readonly string[]> = {
  daon: ["장기로 보는 의미", "지수와 대형주 사이", "기다림의 비용", "한 나라에 몰린 정도", "묶음 상품의 성격", "대형주를 보는 법", "업황과 장기", "오래 가는 구성의 조건"],
  haram: ["실적을 보는 기간", "사업 구성", "업황과 실적", "사업 쏠림", "비용 구조", "공시를 읽는 법", "경쟁 구도", "실적과 주가의 거리"],
  gaon: ["업황 주기", "환율의 무게", "금리의 무게", "수출과 내수", "원재료", "묶음 상품의 성격", "해외 지수와 환율", "계절성"],
  doam: ["처음 세운 이유", "한 분야에 모인 정도", "기다리는 기간", "기다리는 비용", "처음 가격에 묶이는 마음", "기준을 세우는 순서", "분산을 보는 법", "다시 살펴보는 주기"],
};

export const SEASONS = ["연초", "결산 시즌"] as const; // `배당 시즌` 삭제(v2.1 F4)

// 모델·온도 — 글 다양성을 위해 분류(0)보다 높게, 그래도 낮게(별도 상수, 5.277 D2)
export const FORUM_MODEL = "gemini-2.5-flash-lite";
export const FORUM_TEMPERATURE = 0.5;
/** 정기 글(본문+질문) 전용 모델 — 환경변수 `FORUM_STORY_MODEL`이 허용 목록(flash-lite·flash)일 때만 쓰고, 아니면 기본 flash. 첫 댓글·종합·동향·L3는 항상 FORUM_MODEL.
 *  비용·한도: flash는 flash-lite보다 호출당 비용이 높다. 일 호출 수는 변하지 않는다(실행당 상한 40회 × 하루 2회 = 80회 ≤ 운영 u gemini 300). 기본값 flash는 대표 결정(12-30, 통과율 약 10%·문구 한계) — 환경변수 flash-lite로 되돌릴 수 있다. */
export const STORY_MODEL_DEFAULT = "gemini-2.5-flash";
export const STORY_MODELS = ["gemini-2.5-flash-lite", "gemini-2.5-flash"] as const;
export const storyModelOf = (env?: string): string => ((STORY_MODELS as readonly string[]).includes(env ?? "") ? (env as string) : STORY_MODEL_DEFAULT);

// 하루 생성 목표 — 가상 투자자 글 2~4건(대표 승인 5.280). 하루 2회 × 회당 ≤2건, 투자자마다 하루 1글
export const MAX_POSTS_PER_DAY = 4;
/** 이보다 적게 올라간 영업일은 목표 미달로 로그에 남긴다 */
export const MIN_POSTS_PER_DAY = 2;
/** cron·틱 한 번의 LLM 호출 상한(수집·작성·판정·첫 댓글·종합 포함) — 하루 2회 80 ≤ 운영 aiCalls 150 */
export const MAX_LLM_CALLS_PER_RUN = 40;
export const MIN_TIME_BUDGET_MS = 25_000; // 남은 시간이 이보다 적으면 AI 단계 건너뜀(5.277 CEO D3 조건 2)

/** 관심 분야 이름(X-Ray 분야 라벨, 5~8개) — 종목·비중·수익률 0. 하루 1개를 번갈아 입력한다 */
export const PERSONA_SECTORS: Record<PersonaId, readonly string[]> = {
  // 정기 글 쟁점은 그 투자자의 가상 보유(portfolio.ts) 종목·분야 안에서만 고른다(카드와 쟁점 정합, 5.280 QA 재점검 5)
  daon: ["ETF/펀드", "AI 및 반도체", "AI 및 소프트웨어"],
  haram: ["AI 및 반도체", "AI 및 소프트웨어"],
  gaon: ["ETF/펀드", "AI 및 소프트웨어", "방산 및 우주항공"],
  doam: ["AI 및 반도체", "AI 및 소프트웨어", "ETF/펀드", "방산 및 우주항공", "자율주행 및 모빌리티"],
};
/** 페르소나가 다루는 주제(고정 순환) */
export const PERSONA_TOPICS: Record<PersonaId, readonly string[]> = {
  daon: ["dividend", "sector"],
  haram: ["industry", "sector", "etf"],
  gaon: ["cycle", "rate", "fx", "region"],
  doam: ["sector"],
};

/** 영업일 번호 → (관심 분야 순번, 주제 순번, 각도 순번) */
export function pickIndexes(no: number): { sector: number; topic: number; angle: number } {
  return { sector: no, topic: Math.floor(no / 2), angle: Math.floor(no / 5) % 8 };
}
