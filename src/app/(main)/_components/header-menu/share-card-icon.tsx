import { IdCard } from "lucide-react";

// 인증카드 아이콘 + 누름 채움 레이어(5.238 #516) — outline 위에 같은 모양의 brand 채움(카드 안쪽, 얼굴 구멍)을 겹치고
// 버튼 :active 동안만 opacity 0→1(globals.css .hdr-fill). 내부 점선·원은 배경색 선으로 남겨 읽힌다.
export function ShareCardIcon() {
  return (
    <>
      <IdCard className="size-6" />
      <svg
        viewBox="0 0 24 24"
        aria-hidden
        className="hdr-fill pointer-events-none absolute left-1/2 top-1/2 size-6 -translate-x-1/2 -translate-y-1/2 fill-current stroke-current"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path fillRule="evenodd" d="M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM9 9a2 2 0 1 0 0 4a2 2 0 0 0 0-4z" />
        <path className="fill-none stroke-background" d="M16 10h2M16 14h2M6.17 15a3 3 0 0 1 5.66 0" />
      </svg>
    </>
  );
}
