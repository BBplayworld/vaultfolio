// 이야기 화면 색 매핑(5.280, ui v7) — 신규 hex 0: MAIN_PALETTE 기존 값 + SHARE_ETC_COLOR + 자산 성적표 amber(gold) 값만 쓴다.
// 색은 '구분'에만 쓰고 좋다/나쁘다 의미(손익 빨강·파랑)로 읽히는 자리에는 쓰지 않는다. 면 위 글자는 pickDonutLabelColor(흰/검 중 대비 큰 쪽).
import { MAIN_PALETTE, SHARE_ETC_COLOR, pickDonutLabelColor } from "@/config/theme";
import type { Topic } from "@/lib/forum/story/constants";
import type { PersonaId } from "@/lib/forum/types";

const P = (i: number) => MAIN_PALETTE[i].slice(0, 7);
/** 자산 성적표 gold — Tailwind amber-500(면·선) */
export const STORY_GOLD = "#f59e0b";
export const TOPIC_COLOR: Record<Topic, string> = {
  sector: STORY_GOLD, region: P(5), dividend: P(0), rate: P(6), fx: P(4), cycle: P(2), industry: P(8), etf: P(11),
};
/** 대상(카테고리) 색 — v9: 글의 첨부 종류가 카테고리다. 포트폴리오=골드, 종목·비중=MAIN_PALETTE[5], 그냥 이야기=중립 */
export type Kind = "sector" | "holdings" | "none";
export const KIND_COLOR: Record<Kind, string> = { sector: STORY_GOLD, holdings: P(5), none: SHARE_ETC_COLOR };
export const KIND_LABEL: Record<Kind, string> = { sector: "포트폴리오", holdings: "종목 · 비중", none: "" };
export const PERSONA_COLOR: Record<PersonaId, string> = { daon: P(0), haram: P(6), gaon: P(5), doam: P(11) };
export const personaColor = (p: PersonaId): string => PERSONA_COLOR[p] ?? SHARE_ETC_COLOR; // 새 페르소나는 색 배정 전까지 중립 회색
export const PERSONA_NAME: Record<PersonaId, string> = { daon: "다온", haram: "하람", gaon: "가온", doam: "도담" };
/** 구성 막대 칸 색 — 1위 gold, 2위 빨강[1], 그 외 중립 회색(막대 칸 위 글자는 검정) */
export const barColor = (rank: number): string => (rank === 0 ? STORY_GOLD : rank === 1 ? P(1) : SHARE_ETC_COLOR);
export const onColor = (hex: string): string => pickDonutLabelColor(hex);
/** 골드 글자(라이트 amber-700 · 다크 amber-400) */
export const GOLD_TEXT = "text-amber-700 dark:text-amber-400";
/** 소프트 카드 — 테두리 0, 라이트 소프트 그림자 / 다크 7% 링 */
export const SOFT_CARD = "rounded-[20px] bg-card shadow-[0_1px_2px_rgb(0_0_0/.05),0_8px_24px_rgb(0_0_0/.07)] dark:shadow-[0_0_0_1px_rgb(255_255_255/.07),0_8px_24px_rgb(0_0_0/.4)]";
