"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { resolveLogoSrc, type LogoSourceOptions } from "@/lib/finance/logo-source";

/**
 * 기업 로고 `<img>` src + 유한 재시도.
 *
 * `resolveLogoSrc`(단일 출처)로 URL을 만들고, 로드 실패 시 지수 백오프로 최대 3회 재시도한다.
 * 과거 `BrandMark`/`StockIcon`은 `imgError` state가 한 번 true가 되면 영구히 폴백으로 굳어,
 * 모바일 WebView의 1회성 디코드 실패에도 인증카드 캡처에서 로고가 통째로 빠졌다(2026-09).
 *
 * - `imgProps`: `<img {...imgProps}>`로 스프레드. `null`이면 로고 없음(URL 없음) 또는 재시도 소진.
 * - `failed`: URL은 있으나 재시도까지 모두 실패 — 호출부가 이니셜 등 폴백을 그릴 신호.
 * - 재시도 대기 중에는 `imgProps`가 null이라 깨진 이미지 기호·alt 글자 대신 호출부의 이니셜 폴백이 보인다(5.221).
 * - 실패 시 같은 URL을 HEAD로 한 번 확인해 404(로고 없음, 서버가 확정한 값)면 재시도 없이 바로 `failed`.
 *   재시도 요청은 CDN 음성 캐시(1일)를 피해 업스트림을 다시 부르기 때문이다. 네트워크 오류·5xx는 기존대로 재시도.
 * - 재시도 URL엔 캐시버스터 `&r=N`만 붙는다. `/api/logo` route는 이 파라미터를 파싱하지 않으므로
 *   서버 캐시 키는 불변(HIT 유지)이고, 무력화 대상은 브라우저 HTTP 캐시뿐이다.
 */
const MAX_RETRIES = 3;
const BASE_DELAY_MS = 400; // 400 → 800 → 1600

export interface UseLogoSrcResult {
  src: string | null;
  failed: boolean;
  /** `<img key={imgProps.src} {...imgProps} />` — key로 재시도 시 강제 리마운트. 재시도 대기 중엔 null */
  imgProps: { src: string; onError: () => void; onLoad: () => void } | null;
}

/** 서버가 '로고 없음'을 확정(404)했는가. 확인 자체가 실패하면(오프라인·타임아웃) false → 기존 재시도 */
export async function isLogoNotFound(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { method: "HEAD" });
    return res.status === 404;
  } catch {
    return false;
  }
}

export function useLogoSrc(
  ticker: string,
  name: string,
  isForeign: boolean,
  opts?: LogoSourceOptions,
): UseLogoSrcResult {
  const base = resolveLogoSrc(ticker, name, isForeign, opts); // 순수·동기 — 값이 같으면 참조 무관
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  // 실패 후 재시도 대기 중(404 확인 + 백오프) — 이 동안 img를 그리지 않는다
  const [waiting, setWaiting] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // base가 바뀌거나 언마운트되면 대기 중 비동기 결과를 버린다
  const gen = useRef(0);

  // 종목·옵션(=base URL)이 바뀌면 재시도 상태 초기화
  useEffect(() => {
    gen.current += 1;
    setAttempt(0);
    setFailed(false);
    setWaiting(false);
    return () => {
      gen.current += 1;
      if (timer.current) clearTimeout(timer.current);
    };
  }, [base]);

  const src = base ? (attempt === 0 ? base : `${base}&r=${attempt}`) : null;

  const onError = useCallback(() => {
    const a = attempt;
    if (a >= MAX_RETRIES) {
      setFailed(true);
      return;
    }
    const url = src;
    const g = gen.current;
    setWaiting(true);
    void (async () => {
      if (url && (await isLogoNotFound(url))) {
        if (g === gen.current) {
          setFailed(true);
          setWaiting(false);
        }
        return;
      }
      if (g !== gen.current) return;
      timer.current = setTimeout(() => {
        if (g !== gen.current) return;
        setAttempt(a + 1);
        setWaiting(false);
      }, BASE_DELAY_MS * 2 ** a);
    })();
  }, [attempt, src]);

  const onLoad = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  if (!src || failed) {
    return { src: null, failed: !!base && failed, imgProps: null };
  }
  if (waiting) return { src: null, failed: false, imgProps: null };
  return { src, failed: false, imgProps: { src, onError, onLoad } };
}
