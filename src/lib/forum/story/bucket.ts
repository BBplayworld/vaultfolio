// 구간화·이름 말줄임 순수 함수(5.280) — 기기·서버 공용. master JSON을 import하지 않아 클라이언트 번들에 들어가도 가볍다.
import { NAME_MAX } from "./constants";

/**
 * 비율(0~1) 목록 → 5의 배수 구간. 상위 `max`개 + 그 외 4개 값으로 묶어 5의 배수로 내리고(합 100까지),
 * 나머지가 큰 순서로 +5(동률은 입력 순서=키 사전순), 0 버킷은 그 외로 합친다. 47.4/31.2/21.4 → 50/30/20.
 * 입력은 비율값뿐이다 — 원래 값은 반환하지 않는다.
 */
export function bucketize5(entries: { key: string; ratio: number }[], max = 3): { buckets: { key: string; pct5: number }[]; otherPct5: number } {
  const sorted = [...entries].filter((e) => e.ratio > 0).sort((a, b) => b.ratio - a.ratio || (a.key < b.key ? -1 : 1));
  const top = sorted.slice(0, max);
  const rest = sorted.slice(max).reduce((s, e) => s + e.ratio, 0);
  const vals = [...top.map((e) => ({ key: e.key, v: e.ratio * 100 })), { key: "", v: rest * 100 }];
  const total = vals.reduce((s, x) => s + x.v, 0) || 1;
  const scaled = vals.map((x) => ({ ...x, v: (x.v / total) * 100 }));
  const units = scaled.map((x) => Math.floor(x.v / 5 + 1e-9));
  let left = 20 - units.reduce((a, b) => a + b, 0);
  const order = scaled.map((x, i) => ({ i, frac: x.v / 5 - units[i] })).sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (let k = 0; left > 0 && k < order.length; k++, left--) units[order[k].i] += 1;
  const buckets = top.map((e, i) => ({ key: e.key, pct5: units[i] * 5 })).filter((b) => b.pct5 > 0);
  const other = 100 - buckets.reduce((s, b) => s + b.pct5, 0);
  return { buckets, otherPct5: other };
}


export const clipName = (n: string): string => ([...n].length > NAME_MAX ? `${[...n].slice(0, NAME_MAX - 1).join("")}…` : n);
