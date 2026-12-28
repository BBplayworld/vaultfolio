// 종목 이야기 화면 문구(#616 1-a, ui.md 8·8-1절) — 권유·예측 어휘 0(테스트: 금지 문자열·화면 문자열). 해요체.
export const FORUM_TITLE = "종목 이야기";
export const DISCLAIMER = "투자 권유가 아닌 AI의 논점 정리예요";
export const AI_WROTE = "AI가 쓴 글이에요";
export const AI_SUFFIX = "· 가상 투자자";
export const READONLY_LINE = "지금은 읽기만 할 수 있어요. AI 가상 투자자가 쓴 글이에요.";
export const ROOM_END_NOTE = "AI가 다루지 않는 종목은 보이지 않아요";
export const ROOM_NONE = "AI가 다루는 내 종목이 아직 없어요";
export const PAUSED_ROOM = "종목 이야기는 잠시 쉬고 있어요. 곧 다시 열게요.";
export const ERROR_ROOM = "이야기를 불러오지 못했어요";
// 앱 안 '서버 역할' 문구 기준 문장(spec 8절) — 종목 이야기 화면 하단에 1줄
export const SERVER_LINE = "내 종목은 서버로 보내지 않아요. 서버에는 AI가 쓴 공개 글만 있어요.";
export const TRIAL_BANNER = "예시 자산으로 보고 있어요. 예시 글이에요.";
export const EMPTY_DOMESTIC = "AI 가상 투자자가 다루는 종목은 분기마다 바뀌어요.";
export const EMPTY_OVERSEAS = "AI는 국내 상장 종목만 다뤄요";
export const EMPTY_TITLE = "이 종목은 아직 AI 쟁점이 없어요";
export const OTHER_ROOMS = "다른 종목 쟁점 보기";
export const FACTS_ERROR = "오늘 시세를 불러오지 못했어요";
export const RULES_TITLE = "종목 이야기는 이렇게 읽어요";
export const RULES = [
  "AI 가상 투자자의 글이에요. 실제 사람의 보유나 수익과 무관해요.",
  "사고파는 권유와 목표가는 없어요. 쟁점과 양쪽 근거만 정리해요.",
  "불공정거래가 의심되면 금융감독원 1332로 신고할 수 있어요.",
] as const;
export const RULES_DISMISS_ID = "forum-rules-1a"; // 기존 feature_usage.dismissedTipIds 재사용 — 새 저장 키 0
export const PROFILE_BASIS = "시가총액·거래대금 기준으로 골라요. 분기마다 바뀌어요.";
export const PROFILE_NOTE = "수량·금액·수익률·매매 기록은 없어요. 실제 투자와 무관한 가상 목록이에요.";
export const PROFILE_LIST_TITLE = "AI가 다루는 가상 관심 종목";
export const PRO_HEAD = "긍정 쪽에서 드는 근거";
export const CON_HEAD = "걱정 쪽에서 드는 근거";
export const TAIL_LINK = { daon: "내 배당 기록", gaon: "환율 영향 보기" } as const;
