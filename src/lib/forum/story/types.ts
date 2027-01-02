// 이야기 저장·응답 타입(5.280) — 수량·단가·금액·수익률·계좌·기기 id·IP를 담는 자리가 구조에 없다. 공개키는 저장하지 않고 짧은 해시 `h`만 둔다.
import type { PersonaId } from "../types";
import type { ReportReason, Topic } from "./constants";

export interface SectorBucket { key: string; pct5: number }
export type Attach =
  | { kind: "sector"; buckets: SectorBucket[]; otherPct5: number }
  | { kind: "holdings"; items: { ticker: string; pct5?: number; /** 보유 수량 구간 코드(동의한 글만·AI 가상 구성) — 정확한 수량은 저장하지 않는다 */ qb?: string; /** 수익률 구간 코드(동의한 사람 글만) */ rb?: string }[]; otherPct5?: number };

/** AI 구조 글(1-a 출력 형식) — issue·pros×2·cons×2·question, 종합은 notes ≤3 추가 */
export interface AiTrend { text: string; src: string; date: string; /** 원본 발표 키(공개 제목·날짜) — 같은 소식을 두 번 쓰지 않는 데만 쓴다 */ k?: string; /** 원문 링크(https·출처 호스트만) */ url?: string } // 동향 1줄(공식 기관 발표 기반) — text는 검사 통과 요약, src 기관명, date는 시스템이 채운 YYYY-MM-DD
/** 새 정기 글(재설계) — 1인칭 본문 text(2~4문장)와 코드가 정한 유형 t·주제 tp·가상 보유 기간 mo(개월). 이 글은 issue=""·pros·cons=[] 이고 question만 쓴다(구 글·첫 댓글·종합은 기존 형식) */
export interface AiVoice { t: string; tp: string; mo: number; text: string; /** 구 정기 글의 이야기 축(저장된 값 읽기 호환) */ ax?: string; /** 인용한 절세 사실 ID(tax-facts.ts) — 반복 회피·대조용 */ tax?: string[] }
export interface AiBody { p: PersonaId; issue: string; pros: string[]; cons: string[]; question: string; notes?: string[]; trend?: AiTrend; voice?: AiVoice }

export interface SPost {
  id: string; // = threadId(32hex)
  h: string; // 글(스레드) 키 공개키 SHA-256 앞 16바이트 hex. AI 글은 "ai"
  topic: Topic;
  body?: string;
  attach?: Attach;
  ai?: AiBody;
  sector?: string; // AI 글의 관심 분야 이름
  nick?: string; // 작성자 공개 닉네임(자산 닉네임) — 없으면 기존 자동 별명
  at: number;
  st: "shown" | "deleted";
}
export interface SComment {
  id: string; // `c-{12hex}`
  pid: string;
  h: string;
  body?: string;
  ai?: AiBody; // AI 첫 댓글
  nick?: string;
  at: number;
  st: "shown" | "deleted";
}
export interface SSummary { pid: string; ai: AiBody; at: number; basis: string[] } // basis = 종합에 쓰인 댓글 id
export interface ClassifierStat { labelReject: number; labelOk: number; error: number }

export interface StorySnapshot {
  v: 1;
  posts: SPost[];
  comments: SComment[];
  rec: Record<string, number[]>; // targetId → 신고 인정 시각(오름차순, ≤10). 신고 원문은 forum:{ns}:rep:{id}
  keys: Record<string, number>; // 신고 키 h → 처음 나타난 시각
  summaries: Record<string, SSummary>;
  aiDay?: string; // 가상 투자자 글을 쓴 마지막 KST 날짜
  aiSlot?: "am" | "pm"; // 그날 마지막 실행 구간(하루 2회)
  aiWho?: string[]; // aiDay에 정기 글을 쓴 투자자
  aiN?: number; // 이번 회차에 올린 정기 글 수(목표 2)
  aiTry?: number; // 이번 회차 실행 수 — 모자라면 1회만 더
  aiIss?: string[]; // aiDay에 올린 이슈 글 종류(co·mac)
}

// story-feed 응답 — sig·전체 공개키·신고 원문·키 장부 없음
export interface FeedHolding { ticker: string; name: string; pct5?: number; /** 수량 구간 코드(qty-band) */ qb?: string; /** 수익률 구간 코드(return-band) */ rb?: string; /** AI 카드만: 분야·담은 이유(공개 통계 템플릿) */ sector?: string; why?: string }
export type FeedAttach =
  | { kind: "sector"; buckets: SectorBucket[]; otherPct5: number }
  | { kind: "holdings"; items: FeedHolding[]; otherPct5?: number };
export interface FeedComment { id: string; h: string; body?: string; ai?: AiBody; nick?: string; at: number }
export interface FeedPost { id: string; h: string; topic: Topic; body?: string; attach?: FeedAttach; ai?: AiBody; sector?: string; nick?: string; at: number; comments: FeedComment[]; summary?: { ai: AiBody; at: number } }
export interface FeedStub { id: string; h: string; at: number; s: "hidden" | "deleted" }
export interface StoryFeed { paused: boolean; writeOn: boolean; priority: boolean; posts: (FeedPost | FeedStub)[] }
export type { ReportReason };
