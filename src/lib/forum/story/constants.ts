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
export const REPORTS_PER_TARGET = 10;
export const NAME_MAX = 24; // 응답에 투영하는 종목 이름 말줄임

export type Ns = "u" | "pv" | "audit";
export interface NsLimits { dayPost: number; hourPost: number; dayComment: number; dayReport: number; keyReportPerDay: number; gemini: number; ttlSec: number }
const DAY = 86_400;
export const NS_LIMITS: Record<Ns, NsLimits> = {
  u: { dayPost: 50, hourPost: 10, dayComment: 150, dayReport: 200, keyReportPerDay: 10, gemini: 300, ttlSec: 90 * DAY },
  pv: { dayPost: 5, hourPost: 1, dayComment: 15, dayReport: 20, keyReportPerDay: 10, gemini: 200, ttlSec: DAY }, // 공개 한도의 1/10(Gemini는 preview 실측·대표 확인용 regen 반복 때문에 200)
  audit: { dayPost: 10, hourPost: 10, dayComment: 30, dayReport: 30, keyReportPerDay: 10, gemini: 40, ttlSec: 72 * 3600 },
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
