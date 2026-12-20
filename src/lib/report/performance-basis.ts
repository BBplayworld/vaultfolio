// 성적표 `투입 대비 성과` 화면 기준(5.269 #599) — 순수 계산, 저장·서버 접근 0.
// 요약(getAssetSummary)·보고(buildAssetReport)의 값은 그대로 두고, 화면에서만 주식 원가를 매입 환율로 읽는다.
//   D 넣은 돈 = totalCost − stockCurrencyGain      P 평가손익 = totalProfit + stockCurrencyGain   (D + P = 지금 자산)
//   L 대출 + 받은 보증금                       N 순자산 = summary.netAsset(홈 Hero와 같은 값)
//   I 1년 이자(추정)                                M 이자 낸 뒤 = P − I                          E 내 돈 = D − L (E + P = N)
import type { AssetSummary } from "@/types/asset";

export interface PerfBasis {
  D: number; P: number; L: number; N: number; I: number; M: number; E: number;
  /** 원장 표시값(원 단위) — asset = base + gain, 대출·받은 보증금 중 한 행은 차이로 만들어 1+2=3, 3−4−5=6이 항상 맞는다 */
  ledger: { base: number; gain: number; asset: number; loan: number; deposit: number; net: number };
  /** 대출·받은 보증금 행을 그리는가(둘 다 반올림 0원이면 3행) */
  hasDebt: boolean;
  /** 내 돈·빌린 돈 몫 — 평가손익 P를 내 돈 비중(E/D)대로 나누고 이자는 전부 빌린 돈이 진다. 합 = M */
  equityShare: number; debtShare: number; equityNet: number; debtNet: number;
  equityNetRate: number | null; debtNetRate: number | null;
  /** P ÷ D, M ÷ D (분모 = 넣은 돈) */
  profitRate: number | null; afterInterestRate: number | null;
  /** 대출 비율(넣은 돈 대비) = L ÷ D × 100 */
  debtRatioOfCost: number;
}

type S = Pick<AssetSummary, "totalCost" | "totalProfit" | "stockCurrencyGain" | "loanBalance" | "tenantDepositTotal" | "netAsset">;

export function computeBasis(s: S, annualInterest: number): PerfBasis {
  const D = s.totalCost - s.stockCurrencyGain;
  const P = s.totalProfit + s.stockCurrencyGain;
  const L = s.loanBalance + s.tenantDepositTotal;
  const N = s.netAsset;
  const I = annualInterest;
  const M = P - I;
  const E = D - L;
  const base = Math.round(D);
  const gain = Math.round(P);
  const net = Math.round(N);
  const asset = base + gain;
  const loanR = Math.round(s.loanBalance);
  const depR = Math.round(s.tenantDepositTotal);
  // 둘 다 있으면 보증금을 차이로, 하나만 있으면 그 행이 차이를 흡수(±1원)
  const loan = loanR !== 0 ? (depR !== 0 ? loanR : asset - net) : 0;
  const deposit = depR !== 0 ? (loanR !== 0 ? asset - loanR - net : asset - net) : 0;
  const equityShare = D > 0 ? P * (E / D) : 0;
  const debtShare = P - equityShare; // 차액으로 계산 → 합이 어긋나지 않는다
  const equityNet = equityShare;
  const debtNet = debtShare - I;
  return {
    D, P, L, N, I, M, E,
    ledger: { base, gain, asset, loan, deposit, net },
    hasDebt: loanR !== 0 || depR !== 0,
    equityShare, debtShare, equityNet, debtNet,
    equityNetRate: E > 0 ? (equityNet / E) * 100 : null,
    debtNetRate: L > 0 ? (debtNet / L) * 100 : null,
    profitRate: D > 0 ? (P / D) * 100 : null,
    afterInterestRate: D > 0 ? (M / D) * 100 : null,
    debtRatioOfCost: D > 0 ? (L / D) * 100 : 0,
  };
}
