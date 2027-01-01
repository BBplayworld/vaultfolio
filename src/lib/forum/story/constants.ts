// 이야기(#616 5.280 MVP) 상수 — 주제·한도·보관·이름공간. 근거 문장·시각·반응 없음(1-c 후보). 숫자 입력 칸 0.
export const TOPICS = ["sector", "region", "dividend", "rate", "fx", "cycle", "industry", "etf"] as const;
export type Topic = (typeof TOPICS)[number];
export const TOPIC_LABEL: Record<Topic, string> = {
  sector: "분야 구성", region: "지역·통화", dividend: "배당·현금 흐름", rate: "금리", fx: "환율", cycle: "경기", industry: "산업 변화", etf: "ETF·지수",
};
export const REPORT_REASONS = ["advice", "private", "abuse", "other"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

/** 글자 수 상한 — 화면에 `n / 최대` 카운터로 명시하고 입력창에서 막는다(IME 조합 중에는 자르지 않는다, use-capped-text) */
export const BODY_MAX = 1000; // 화면에 `n / 1000` 카운터로 명시
export const COMMENT_MAX = 500; // 화면에 `n / 500` 카운터로 명시, 입력창에서 막는다(서버도 같은 값으로 거절)
export const MAX_BODY_BYTES = 4096; // 글 1000자(한글 3KB)+서명·첨부 봉투 여유 (forum 라우트에만 적용)

// 저장 상한 — 크기 예산 테스트(size-budget)가 최대 fixture로 고정한다(raw ≤512KB·gzip ≤150KB·저장 스냅샷 ≤512KB = Upstash 1MB 요청 한도의 50%)
export const POST_CAP = 100; // spec 9절: 이름 24자 → 글 200 → 댓글 400 순으로 줄이는 중 첫 두 단계를 미리 적용
export const COMMENT_CAP = 140;
export const COMMENTS_PER_POST = 20;
export const MAX_POSTS_PER_RUN = 2; // AI 정기 글 실행당 — 하루 2회(09:00·16:00 KST) 실행
export const ISSUE_POSTS_PER_DAY = 2; // 기업·산업 1 + 거시 1
// AI 이어 댓글(5.280)
export const FOLLOW_WINDOW_MS = 48 * 3600_000;
export const FOLLOW_PER_TICK = 3;
export const FOLLOW_CALLS_PER_TICK = 12;
export const FOLLOW_AI_PER_THREAD = 6;
/** 읽기 틱 간격이자 스레드 쿨다운 — 운영 60분, preview(pv)는 확인 편의로 10분 */
export const TICK_INTERVAL_SEC: Record<Ns, number> = { u: 3600, pv: 600, audit: 3600 };
/** 같은 스레드의 AI 댓글 간격 — 틱 잠금보다 조금 짧아야 다음 틱에서 바로 대상이 된다 */
export const FOLLOW_COOLDOWN_SEC: Record<Ns, number> = { u: 3300, pv: 540, audit: 3300 };
/** 한 사람 댓글(글)에 연속 이만큼 생성에 실패하면 새 사람 활동 전까지 건너뛴다 */
export const FOLLOW_GIVE_UP = 4;
/** 이어 댓글 1개에 쓰는 판정 호출 상한(처음 + 다시 생성 1회) */
export const FOLLOW_JUDGE_PER_THREAD = 2;
export const GLOBAL_USAGE_STOP = 0.7; // 서버 전역 일 Gemini 사용량이 이 비율을 넘으면 이어 댓글 중지
export const REPORTS_PER_TARGET = 10;
export const NAME_MAX = 24; // 응답에 투영하는 종목 이름 말줄임

export type Ns = "u" | "pv" | "audit";
export interface NsLimits { dayPost: number; hourPost: number; dayComment: number; dayReport: number; keyReportPerDay: number; gemini: number; /** AI 자동화 호출 일 예산(사람 글 L3 제외) */ aiCalls: number; /** AI 이어 댓글 일 상한 */ follow: number; ttlSec: number }
const DAY = 86_400;
export const NS_LIMITS: Record<Ns, NsLimits> = {
  u: { dayPost: 50, hourPost: 10, dayComment: 150, dayReport: 200, keyReportPerDay: 10, gemini: 300, aiCalls: 150, follow: 40, ttlSec: 90 * DAY },
  pv: { dayPost: 30, hourPost: 10, dayComment: 60, dayReport: 20, keyReportPerDay: 10, gemini: 1000, aiCalls: 1000, follow: 15, ttlSec: DAY }, // 공개 한도의 1/10(Gemini는 이야기 완성 전까지 preview regen 반복용 1000)
  audit: { dayPost: 10, hourPost: 10, dayComment: 30, dayReport: 30, keyReportPerDay: 10, gemini: 40, aiCalls: 40, follow: 10, ttlSec: 72 * 3600 },
};
export const kFeed = (ns: Ns) => `forum:${ns}:feed`;
export const kLock = (ns: Ns) => `forum:${ns}:w`;
export const kRep = (ns: Ns, id: string) => `forum:${ns}:rep:${id}`;
export const kAutopause = (ns: Ns) => `forum:${ns}:autopause`;

export const DAY_MS = 86_400_000;
export const HIDDEN_BODY_PURGE_MS = 30 * DAY_MS; // 자동 숨김 본문 30일 뒤 삭제
export const RECOGNIZE_MS = DAY_MS; // 신고 인정 = 신고 키가 처음 나타난 지 24시간 경과
export const REPORTS_TO_HIDE = 3;
export const SKEW_MS = 5 * 60_000;
export const AUTOPAUSE_MIN_SAMPLE = 10; // L3 라벨 거절 >50%(표본 ≥10)
export const PRIORITY_HIDDEN_PER_DAY = 5;
export const SUMMARY_MIN_COMMENTS = 3;
export const AI_INPUT_MAX_CHARS = 2400;
export const AI_OVERLAP_CHARS = 12;
