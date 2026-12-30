// AI 가상 투자자의 가상 보유 구성(5.280, 대표 결정 12-29) — 코드 상수. 분기 1회 PR로만 바꾼다(자동 생성 0, 같은 선정 규칙 안의 교체는 CTO 승인, 규칙 변경은 대표).
// 규칙(C1~C4): 공개 통계 상위 출처가 있는 종목만(추정 0) · 페르소나당 5종목 각 20%(차등 비중 0) · 레버리지·인버스·소형 테마 제외 · ETF는 AI 카드에서 상품 성격명으로 표시(운용사명 0).
// 사용자 보유와 비교 표시 0, 수익률·평가금액·변경 이력 0. 이 모듈은 자산 데이터·네트워크를 import하지 않는다.
// ★ 아래 값은 business 첫 구성 확정안(5.280-ai-portfolio.md 상단 표, 대표 확인 전) — 확정·교체는 이 상수 값만 바꾼다.
import type { PersonaId } from "../types";

export interface VirtualHolding { ticker: string; /** ETF만: AI 카드에 보이는 상품 성격명 */ label?: string }
export interface VirtualPortfolio { items: readonly VirtualHolding[]; /** 분야 모양 카드(종목 0) — 있으면 items는 비어 있다. 분야 이름은 X-ray 분류 이름 */ sectors?: readonly string[]; /** 상태 칩 슬롯(예: 손실 구간) — 숫자 0, 값은 기획 확정 시 채운다 */ status?: "loss"; /** 관점·구성 철학 1줄(프로필용) */ note: string }

/** 기준 문구(카드 아래 1줄) */
export const PORTFOLIO_ASOF = "기준: 2026년 4분기 공개 통계";
export const PORTFOLIO_DISCLAIMER = "공개 통계로 만든 가상 구성이에요 · 실제 투자나 추천이 아니에요";
/** 카드 한 줄 면책(기준 문구 뒤에 붙인다) */
export const PORTFOLIO_NOTE = "실제 투자나 추천이 아니에요";
/** 손실 구간 가정 투자자(도담) 전용 고정 문구 — 시점 때문에 손실 구간이라고 가정한 것이며 분야·종목 평가가 아니다(숫자·손익색 0) */
export const LOSS_NOTE = "산 시점 때문에 손실 구간이라고 가정했어요 · 분야나 종목 평가가 아니에요";
export const LOSS_CHIP = "손실 구간 가정";
export const PROFILE_LINES: Record<PersonaId, string> = { daon: "오래 이어 가는 구성을 보는 투자자예요", haram: "실적과 사업 구조를 보는 투자자예요", gaon: "지수와 업종 주기를 보는 투자자예요", doam: "산 뒤 손실 구간에 있다고 가정한 투자자예요" };
export const PORTFOLIO_PER_ITEM_PCT = 20;
export const PORTFOLIO_SIZE = 5;

export const VIRTUAL_PORTFOLIOS: Record<PersonaId, VirtualPortfolio> = {
  daon: {
    note: "장기·국민 구성",
    items: [
      { ticker: "360750", label: "미국 S&P500 추종 ETF" },
      { ticker: "069500", label: "코스피200 추종 ETF" },
      { ticker: "133690", label: "미국 나스닥100 추종 ETF" },
      { ticker: "005930" }, // 삼성전자
      { ticker: "035720" }, // 카카오
    ],
  },
  haram: {
    note: "기술 실적 집중형",
    items: [
      { ticker: "005930" }, // 삼성전자
      { ticker: "000660" }, // SK하이닉스
      { ticker: "NVDA", label: "엔비디아" }, // 엔비디아
      { ticker: "AAPL", label: "애플" }, // 애플
      { ticker: "MSFT", label: "마이크로소프트" }, // 마이크로소프트
    ],
  },
  // 가온: 테슬라는 근거 원문 확인 실패로 코스피200 추종 ETF로 대체(대표 확정 시 합의된 규칙)
  gaon: {
    note: "지수 분산 + 주기 업종형",
    items: [
      { ticker: "360750", label: "미국 S&P500 추종 ETF" },
      { ticker: "069500", label: "코스피200 추종 ETF" },
      { ticker: "GOOGL", label: "알파벳" }, // 알파벳
      { ticker: "012450" }, // 한화에어로스페이스
      { ticker: "035420" }, // NAVER
    ],
  },
  doam: {
    note: "손실 구간·기준 점검형",
    status: "loss",
    items: [],
    // 개인 보유·순매수 상위 분야(다른 투자자와 겹쳐도 됨, 최근 내린 분야로 고르지 않음). 종목 0
    sectors: ["AI 및 반도체", "AI 및 소프트웨어", "ETF/펀드", "방산 및 우주항공", "자율주행 및 모빌리티"],
  },
};

/** ETF 성격명 매핑(표시용) — AI 글 투영에만 쓴다(사용자 글은 종목명 그대로) */
/** AI 글 카드 표시명(ETF 성격명 + 해외 종목 한국어 통칭) */
export const DISPLAY_ALIAS: Record<string, string> = {
  ...Object.fromEntries(Object.values(VIRTUAL_PORTFOLIOS).flatMap((p) => p.items.filter((i) => i.label).map((i) => [i.ticker, i.label as string]))),
  "458730": "미국 배당성장 ETF", "441640": "미국 커버드콜 ETF", "279530": "국내 고배당 ETF", "091160": "국내 반도체 ETF",
};
/** ETF(국내 6자리 코드)만 — 운용사명 대신 성격명 */
export const ETF_ALIAS: Record<string, string> = Object.fromEntries(Object.entries(DISPLAY_ALIAS).filter(([t]) => /^\d{6}$/.test(t)));

/** 레버리지·인버스·2배·3배 상품 이름 패턴 — 구성 검사에 쓴다 */
export const LEVERAGE_RE = /레버리지|인버스|2X|3X|\bULTRA\b|\bBULL\b|\bBEAR\b/i;

/** 종목 풀 메타 — 분야(X-ray 분류 이름)·담은 이유(공개 통계 템플릿만, 형용사·장점 서술 0, E8)·지역 */
export interface StockMeta { sector: string; why: string; region: "kr" | "us"; etf?: boolean; index?: boolean; /** 소득형·테마 ETF 성격(전략 이야기 선택용) */ kind?: "divgrowth" | "covered" | "highdiv" | "semi" }
const KR_OWN = "국내 개인 소유자 수 상위";
const KR_BUY = "국내 개인 순매수 상위";
const US_KEEP = "해외 주식 개인 보관 상위";
const ETF_BUY = "국내 ETF 개인 순매수 상위";
const ETF_HOLD = "국내 ETF 개인 보유 상위";
export const STOCK_META: Record<string, StockMeta> = {
  "360750": { sector: "ETF/펀드", why: ETF_BUY, region: "us", etf: true, index: true },
  "069500": { sector: "ETF/펀드", why: ETF_HOLD, region: "kr", etf: true, index: true },
  "133690": { sector: "ETF/펀드", why: ETF_BUY, region: "us", etf: true, index: true },
  "005930": { sector: "AI 및 반도체", why: KR_OWN, region: "kr" },
  "000660": { sector: "AI 및 반도체", why: KR_BUY, region: "kr" },
  "035720": { sector: "AI 및 소프트웨어", why: KR_OWN, region: "kr" },
  "035420": { sector: "AI 및 소프트웨어", why: KR_BUY, region: "kr" },
  "012450": { sector: "방산 및 우주항공", why: KR_BUY, region: "kr" },
  // 소득형·테마 ETF 4종(5.280 내용 보강) — 표시명은 일반명(운용사명·티커 0). 분야는 기존 `ETF/펀드`, 지수형 아님
  "458730": { sector: "ETF/펀드", why: ETF_BUY, region: "us", etf: true, kind: "divgrowth" },
  "441640": { sector: "ETF/펀드", why: ETF_BUY, region: "us", etf: true, kind: "covered" },
  "279530": { sector: "ETF/펀드", why: ETF_HOLD, region: "kr", etf: true, kind: "highdiv" },
  "091160": { sector: "ETF/펀드", why: ETF_BUY, region: "kr", etf: true, kind: "semi" },
  NVDA: { sector: "AI 및 반도체", why: US_KEEP, region: "us" },
  AAPL: { sector: "AI 및 소프트웨어", why: US_KEEP, region: "us" },
  MSFT: { sector: "AI 및 소프트웨어", why: US_KEEP, region: "us" },
  GOOGL: { sector: "AI 및 소프트웨어", why: US_KEEP, region: "us" },
};
