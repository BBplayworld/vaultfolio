"use client";
// 글자 수 상한 입력 — `n / 최대` 카운터용 값과 입력창 바인딩. maxLength 속성 대신 직접 자른다:
// IME 조합 중에는 자르지 않고(조합 글자 잘림·버벅임 방지) 조합이 끝나는 순간 한 번만 자른다. 상한 안이면 매 입력 추가 연산 0.
import { useRef, useState, type ChangeEvent, type CompositionEvent } from "react";

export function useCappedText(max: number) {
  const [text, setText] = useState("");
  const composing = useRef(false);
  const clip = (v: string): string => (v.length <= max ? v : Array.from(v).slice(0, max).join(""));
  const bind = {
    value: text,
    onChange: (e: ChangeEvent<HTMLTextAreaElement>) => { const v = e.target.value; setText(composing.current ? v : clip(v)); },
    onCompositionStart: () => { composing.current = true; },
    onCompositionEnd: (e: CompositionEvent<HTMLTextAreaElement>) => { composing.current = false; setText(clip(e.currentTarget.value)); },
  };
  return { text, setText: (v: string | ((cur: string) => string)) => setText((cur) => clip(typeof v === "function" ? v(cur) : v)), bind, count: text.length <= max ? text.length : Array.from(text).length, max };
}
