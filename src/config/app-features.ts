// 시크릿에셋 핵심 기능 카탈로그 — 홈 "기능 활용 팁" 추천 박스(feature-tip-box.tsx)의 단일 출처.
// 방문 기록(feature-usage.ts) 기반 저방문 기능을 추천한다. 신규 기능 안내는 새 소식(config/whats-new.ts)이 맡는다.
// 신규 공용 기능을 추가하면 이 파일에도 등록한다(누락 시 팁 추천 대상에서 빠진다).

import { MARKET_COMPARE_ENABLED } from "./market-compare";
import type { LucideIcon } from "lucide-react";
import { Calculator, Calendar, TrendingUp, ScanSearch, Building2, Coins, Wallet, Landmark, LineChart, Gift, FileBarChart, IdCard, ChartNoAxesColumn, ListChecks, Table2, MessageSquareText } from "lucide-react";
import type { AssetView } from "@/app/(main)/_components/layout/navigation/navigation-context";
import { useTaxViewStore } from "@/stores/tax-view-store";
import type { GaParams } from "@/lib/analytics/ga";
import { resetReportTab } from "@/app/(main)/_components/views/activity/report-tab";
import { dispatchOpenShareCard } from "@/app/(main)/_components/layout/navigation/asset-dispatch";

type GaCategory = NonNullable<GaParams["category"]>;

export interface AppFeature {
  id: string; // 방문 무관, 팁 개별 dismiss 키
  title: string;
  description: string; // 한 줄 팁 문구
  icon: LucideIcon;
  // 이동 방식 — target(대부분) 또는 action(이동 없이 그 자리에서 실행) 중 하나만 채운다
  target?: AssetView;
  beforeNavigate?: () => void; // target 이동 직전 실행(세금 관리 내부 로컬 서브탭 지정 등)
  action?: () => void; // target 없이 즉시 실행하는 커스텀 동작(인증카드 다이얼로그 오픈 등)
  entryCategory?: GaCategory; // 팁으로 진입할 때 함께 보내는 기능 사용 이벤트 category(예: change_week_all, 4.79)
  visitKey?: string; // action형처럼 target이 없어 방문 집계 키를 별도 지정해야 하는 경우
  tip?: boolean; // false면 홈 기능 팁 추천 후보에서 뺀다(새 소식 바로 가기 전용 항목, 4.83). 기본 true
}

// `코스피·S&P 500` 덩어리가 줄바꿈으로 갈라지지 않게 — `·` 양옆 U+2060(단어 결합자), `S&P`와 `500` 사이 U+00A0(#132, 상수 1곳)
export const MARKET_PAIR_TEXT = "코스피\u2060·\u2060S&P\u00A0500";

const ALL_APP_FEATURES: AppFeature[] = [
  {
    id: "tax-simulator",
    title: "연말 절세 시뮬레이션",
    description: "해외주식을 지금 팔면 세금이 얼마인지, 손실 종목을 더하면 얼마나 아끼는지 세금 관리에서 바로 확인해보세요.",
    icon: Calculator,
    target: { type: "tax" },
    beforeNavigate: () => useTaxViewStore.getState().setInitialTab("simulator"),
  },
  {
    id: "tax-schedule",
    title: "세금 일정 관리",
    description: "보유 자산 기준으로 챙겨야 할 신고·납부 일정을 세금 관리에서 월별로 확인하세요.",
    icon: Calendar,
    target: { type: "tax" },
  },
  {
    id: "stocks",
    title: "주식",
    description: "상세 탭의 주식에서 보유 종목별 평가금액과 손익을 확인하세요.",
    icon: TrendingUp,
    target: { type: "detail", tab: "stocks" },
  },
  {
    id: "stocks-xray",
    title: "주식 X-Ray 분석",
    description: "상세 탭의 주식 X-Ray에서 성장주·배당주·지수투자 등 종목 유형부터 섹터·국가별 비중까지 분석해보세요.",
    icon: ScanSearch,
    target: { type: "detail", tab: "stocks-xray" },
  },
  {
    id: "stocks-forum",
    title: "종목 이야기",
    description: "상세 탭의 주식에서 AI 가상 투자자가 정리한 종목 쟁점과 양쪽 근거를 읽어보세요.",
    icon: MessageSquareText,
    target: { type: "detail", tab: "stocks-forum" },
  },
  {
    id: "real-estate",
    title: "부동산",
    description: "상세 탭의 부동산에서 보유 물건의 시세와 대출 현황을 확인하세요.",
    icon: Building2,
    target: { type: "detail", tab: "real-estate" },
  },
  {
    id: "crypto",
    title: "암호화폐",
    description: "상세 탭의 암호화폐에서 보유 코인 시세를 자동 갱신으로 확인하세요.",
    icon: Coins,
    target: { type: "detail", tab: "crypto" },
  },
  {
    id: "cash",
    title: "현금",
    description: "상세 탭의 현금에서 계좌별 잔액과 입출금 내역을 관리하세요.",
    icon: Wallet,
    target: { type: "detail", tab: "cash" },
  },
  {
    id: "loans",
    title: "대출",
    description: "상세 탭의 대출에서 대출 잔액과 상환 내역을 관리하세요.",
    icon: Landmark,
    target: { type: "detail", tab: "loans" },
  },
  {
    id: "change",
    title: "자산 변화",
    description: "성과 탭의 자산 변화에서 순자산 추이와 월말 결산을 확인하세요.",
    icon: LineChart,
    target: { type: "activity", tab: "change" },
  },
  {
    id: "week-causes",
    title: "주간 변화 원인",
    description: "자산 변화의 주 탭에서 최근 7일 순자산이 무엇으로 변했는지 나눠 봐요",
    icon: ListChecks,
    target: { type: "activity", tab: "change", init: { scope: "all", period: "week" } },
    entryCategory: "change_week_all",
    visitKey: "change-week", // 자산 변화 방문 집계(activity:change)와 섞이지 않게 분리
  },
  {
    id: "monthly-log",
    title: "월별 기록",
    description: "월 결산의 월별 기록에서 달마다 앞 달보다 얼마나 변했는지 봐요",
    icon: Table2,
    // 월 탭을 열고 월별 기록 카드로 1회 스크롤(focus는 해시·저장에 남지 않는다)
    target: { type: "activity", tab: "change", init: { scope: "all", period: "month", source: "menu", focus: "monthly-log" } },
    visitKey: "monthly-log",
    tip: false,
  },
  {
    id: "market-compare",
    title: "시장과 비교",
    description: `지금 보유한 종목의 등락을 ${MARKET_PAIR_TEXT} 옆에서 봐요`,
    icon: ChartNoAxesColumn,
    target: { type: "activity", tab: "change-market" },
  },
  {
    id: "dividend",
    title: "배당",
    description: "성과 탭의 배당에서 받은 배당금 내역을 확인하세요.",
    icon: Gift,
    target: { type: "activity", tab: "dividend" },
  },
  {
    id: "report",
    title: "자산 성적표",
    description: "성과 탭에서 종합 등급을 보고, 내 자산 점검에서 주식·코인·부동산·실물을 장기 보유·점검 대상으로 나눠 기록해요.",
    icon: FileBarChart,
    target: { type: "activity", tab: "report" },
    beforeNavigate: resetReportTab, // 기본 칸 = 자산 성적표(5.268 #595)
  },
  {
    id: "share-card",
    title: "인증카드",
    description: "상단의 인증카드 버튼으로 주식 현황과 포트폴리오 구성 비중(종목별 원형 차트)을 이미지로 저장·공유해보세요.",
    icon: IdCard,
    action: dispatchOpenShareCard,
    visitKey: "share-card",
  },
  {
    id: "share-card-stock",
    title: "주식 현황 인증카드",
    description: "인증카드 > 주식 현황에서 금액 표시를 끄면 수량도 가려져요",
    icon: IdCard,
    action: () => dispatchOpenShareCard("stock"),
    visitKey: "share-card",
    tip: false,
  },
  {
    id: "share-card-portfolio",
    title: "포트폴리오 인증카드",
    description: "인증카드 > 포트폴리오에서 종목 로고가 담긴 원형 차트에 분야·보유 유형 구성까지 한 장에 담아 공유해보세요.",
    icon: IdCard,
    action: () => dispatchOpenShareCard("portfolio"),
    visitKey: "share-card-portfolio",
  },
  {
    id: "share-card-type",
    title: "투자 유형 인증카드",
    description: "인증카드 > 투자 유형에서 내 포트폴리오를 분석한 투자 유형과 캐릭터 아바타를 확인하고 공유해보세요.",
    icon: IdCard,
    action: () => dispatchOpenShareCard("type"),
    visitKey: "share-card-type",
  },
];

// '시장과 비교'는 플래그 off일 때 목록·메뉴·팁 추천에서 뺀다(#587, 코드 삭제는 2단계)
export const APP_FEATURES: AppFeature[] = MARKET_COMPARE_ENABLED ? ALL_APP_FEATURES : ALL_APP_FEATURES.filter((f) => f.id !== "market-compare");
