// 종목 이야기 사람 글(1-b 릴리스 A, 5.279) 상수 — 선택형 값 목록·한도·보관. 근거 문장 본문은 릴리스 B(4.3 절차 뒤)이고 여기에는 id 형식만 있다.
export const STANCES = ["pos", "watch", "worry"] as const; // 긍정적으로 봐요·지켜보는 중이에요·걱정되는 점이 커요(색·순서 차이 0)
export const REACTIONS = ["agree", "differ", "curious"] as const; // 같은 생각·다른 시각·궁금해요
export const REPORT_REASONS = ["advice", "ad", "abuse", "private"] as const; // 권유·광고·욕설·개인정보
export const TOPICS = ["earnings", "dividend", "cycle", "business", "fxrate", "governance", "product"] as const; // product = ETF만
export type Stance = (typeof STANCES)[number];
export type Reaction = (typeof REACTIONS)[number];
export type ReportReason = (typeof REPORT_REASONS)[number];
export type Topic = (typeof TOPICS)[number];

/** 근거 상수 id — `{주제}:{p|c}{1~3}`(긍정 3·걱정 3, 주제당 6문장). 문장 본문은 B에서 4.3 절차로 확정 */
// eslint-disable-next-line security/detect-non-literal-regexp -- 상수 조합
export const REASON_ID_RE = new RegExp(`^(${TOPICS.join("|")}):(p|c)[1-3]$`);
export const reasonTopic = (id: string): Topic => id.split(":")[0] as Topic;

export const POST_NOTE_MAX = 100;
export const COMMENT_NOTE_MAX = 80;
export const MAX_BODY_BYTES = 2048;

// 저장 상한(spec 6절, CEO A6) — 크기 예산 테스트가 최대치 fixture로 고정한다
export const POST_CAP = 300;
export const COMMENT_CAP = 600; // 1500은 최대 한마디 길이에서 raw 512KB를 넘어 CEO 지시(A6)대로 600으로 먼저 줄였다
export const COMMENTS_PER_POST = 20;
export const REPORTS_PER_TARGET = 10; // 인정 3건이면 숨김이라 10이면 충분 — 저장 스냅샷 크기를 줄인다

export const LIMITS = {
  keyPostPerDay: 3,
  keyCommentPerDay: 10,
  keyReportPerDay: 10, // A5
  newKeyPostsInWindow: 1, // 새 방 키 첫 24시간 글 1
  globalPostPerDay: 50,
  globalCommentPerDay: 150,
  globalNewKeyPostPerDay: 20,
  globalReportPerDay: 200,
} as const;

export const FEED_KEY = "forum:u:feed";
export const LOCK_KEY = "forum:u:w";
export const AUTOPAUSE_KEY = "forum:u:autopause"; // 자동 정지 날짜는 스냅샷 안 `autopause`에도 둔다(별도 키는 예약)
export const DAY_MS = 86_400_000;
export const TTL_SEC = 90 * 86_400; // 글·댓글 90일
export const RECOGNIZE_MS = DAY_MS; // 신고 인정 = 키가 처음 나타난 지 24시간 경과
export const REPORTS_TO_HIDE = 3;
export const HIDDEN_BODY_PURGE_MS = 30 * DAY_MS; // 자동 숨김 본문 30일 뒤 삭제
export const SKEW_MS = 5 * 60_000; // 서명 시각 허용 오차
export const AUTOPAUSE_MIN_SAMPLE = 10; // L3 라벨 거절 >50%(표본 ≥10)
export const AUTO_HIDDEN_PRIORITY_PER_DAY = 5; // A3: 정지가 아니라 우선 점검 표시
