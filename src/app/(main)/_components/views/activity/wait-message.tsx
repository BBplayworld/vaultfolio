// 첫 달 결산 안내 문구 렌더(#580) — 날짜+조사(`1/11부터`·`1/4 이후`)는 nowrap으로 묶어 숫자·조사 중간에서 끊기지 않게 한다. 문구 정본은 settlementWaitMessage
export function WaitMessage({ text }: { text: string }) {
  const m = /^(\d+\/\d+(?:부터| 이후))(.*)$/.exec(text);
  if (!m) return <>{text}</>;
  return <><span className="whitespace-nowrap">{m[1]}</span>{m[2]}</>;
}
