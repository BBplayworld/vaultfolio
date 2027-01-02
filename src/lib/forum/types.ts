// 종목 이야기(#616 1-a) 공용 타입 — 서버 저장 글·feed 응답. 가격·수익률·수량·사용자 값을 담는 자리는 구조에 없다(5.277 spec 3.1)
export type PersonaId = "daon" | "haram" | "gaon" | "doam";

export interface ForumPost {
  v: 1;
  id: string; // `{date}-{persona}`
  persona: PersonaId;
  ticker: string; // 국내 6자리 코드
  name: string;
  date: string; // KST YYYY-MM-DD
  angle: string;
  issue: string;
  pros: [string, string];
  cons: [string, string];
  question: string;
  model: string;
  createdAt: number;
}

export interface ForumFeed {
  paused: boolean;
  today: ForumPost[]; // 가장 최근 글이 있는 날의 글(≤3, 페르소나 고정 순서)
  latest: Record<string, ForumPost>; // 종목별 최신 1건(≤30)
}

export interface ForumDayStat {
  ok: number;
  rejected: Record<string, number>;
  angles: string[];
}
