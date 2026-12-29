// 사람 글 저장·응답 타입(5.279) — 수량·단가·금액·비중·수익률·보유 여부·기기 id·IP를 담는 자리가 구조에 없다. 방 공개키는 저장하지 않고 짧은 해시 `h`만 둔다.
import type { Reaction, ReportReason, Stance, Topic } from "./constants";

export type ItemState = "shown" | "deleted";

export interface HPost {
  id: string; // `p-{12hex}`
  ticker: string; // 국내 6자리 코드(공개되는 종목 1개)
  h: string; // 방 공개키 SHA-256 앞 16바이트 hex(32자) — 같은 값을 기기가 계산해 내 글을 알아본다
  stance?: Stance;
  tags: Topic[];
  reasons: string[]; // 근거 상수 id ≤2
  note?: string;
  at: number; // 서버 시각(ms)
  st: ItemState; // deleted = 본문 제거 tombstone(A2)
}
export interface HComment {
  id: string; // `c-{12hex}`
  pid: string;
  h: string;
  reaction?: Reaction;
  reasons: string[]; // ≤1
  note?: string;
  at: number;
  st: ItemState;
}
export interface HReport { h: string; at: number; reason: ReportReason }
export interface ClassifierStat { labelReject: number; labelOk: number; error: number }

export interface HumanSnapshot {
  v: 1;
  posts: HPost[];
  comments: HComment[];
  reports: Record<string, HReport[]>; // targetId → 신고(방 키당 1회)
  keys: Record<string, number>; // h → 처음 나타난 시각(신고 인정·새 키 판정)
  stats: Record<string, ClassifierStat>; // KST 날짜 → L3 결과(릴리스 B가 채운다, A는 구조만)
  autopause?: string; // 쓰기 자동 정지가 걸린 KST 날짜
}

// room-feed 응답 — sig·전체 공개키·신고·키 장부는 싣지 않는다(A6)
export interface FeedComment { id: string; h: string; reaction?: Reaction; reasons: string[]; note?: string; at: number }
export interface FeedPost { id: string; ticker: string; h: string; stance?: Stance; tags: Topic[]; reasons: string[]; note?: string; at: number; comments: FeedComment[] }
export interface FeedStub { id: string; ticker: string; h: string; at: number; s: "hidden" | "deleted" } // 본문 0 — 작성자 기기만 h로 알아본다
export interface RoomFeed {
  writeOn: boolean; // 쓰기 가능 여부(env·상수·자동 정지 반영). false여도 읽기는 정상
  priority: boolean; // A3: 오늘 자동 숨김 ≥5건이면 true — 정지가 아니라 팀 우선 점검 표시
  posts: (FeedPost | FeedStub)[];
}
