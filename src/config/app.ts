/**
 * 애플리케이션 기본 설정
 */

import packageJson from "../../package.json";

const currentYear = new Date().getFullYear();

export const APP_CONFIG = {
  // 사용자에게 노출되는 브랜드명은 한글 "시크릿에셋"으로 통일한다.
  // (영문 secretasset은 도메인·저장소 키·파일명 등 기술 식별자에만 남긴다)
  name: "시크릿에셋",
  version: packageJson.version,
  copyright: `© ${currentYear}, 시크릿에셋.`,
  siteUrl: process.env.NEXT_PUBLIC_SITE_URL ?? "https://www.secretasset.xyz",
  // GA4 측정 ID 단일 출처(S-4.28) — layout 스크립트·설정 옵트아웃 토글이 모두 이 값을 쓴다
  gaId: "G-PZXY31JVEW",
  meta: {
    title: "시크릿에셋 — 로그인 없이 내 기기에 저장하는 자산 관리",
    description:
      "계좌 연동 없이 여러 증권사 주식과 코인·현금·부동산·대출을 한 화면에 모아 보세요. 로그인 없이 내 기기에 저장되고, 동기화는 기기에서 암호화해 보내요(종단간 암호화).",
    keywords: [
      "자산관리", "개인자산관리", "순자산", "자산추적", "포트폴리오",
      "부동산관리", "주식관리", "암호화폐관리", "대출관리", "현금자산",
      "프라이버시 자산관리", "로그인없이 자산관리",
      // 검색어는 표시용 브랜드가 아니므로 한/영 표기를 모두 남긴다(영문 검색 유입 유지)
      "자산 금고", "자산 현황", "시크릿에셋", "SecretAsset", "안전한 자산 관리",
    ],
  },
} as const;

/** 공용 OG 이미지 — 루트 layout과 /ratio metadata가 함께 쓴다(교체 시 한 곳만 수정) */
export const OG_IMAGE = {
  url: `${APP_CONFIG.siteUrl}/og-image.png`,
  width: 1200,
  height: 630,
  alt: "안전한 자산 관리, 시크릿에셋",
} as const;

/** 루트 JSON-LD(WebApplication) — 기존 메타 문구만 사용, 가격 정보 없음 */
export const WEB_APPLICATION_JSON_LD = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: APP_CONFIG.name,
  url: APP_CONFIG.siteUrl,
  description: APP_CONFIG.meta.description,
  applicationCategory: "FinanceApplication",
  operatingSystem: "Web",
} as const;
