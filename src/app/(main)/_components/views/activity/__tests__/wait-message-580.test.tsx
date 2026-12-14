// #580 WaitMessage — 날짜+조사만 nowrap으로 묶고 문구는 그대로
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { WaitMessage } from "../wait-message";

describe("WaitMessage", () => {
  it("`1/11부터` 묶음만 nowrap, 전체 문장 불변", () => {
    const h = renderToStaticMarkup(<WaitMessage text="1/11부터 결산이 열려요" />);
    expect(h).toContain('<span class="whitespace-nowrap">1/11부터</span> 결산이 열려요');
  });
  it("`1/4 이후` 묶음, 날짜 없는 문장은 그대로", () => {
    expect(renderToStaticMarkup(<WaitMessage text="1/4 이후 다시 연 날부터 7일 안에 결산이 열려요" />)).toContain('<span class="whitespace-nowrap">1/4 이후</span>');
    expect(renderToStaticMarkup(<WaitMessage text="자산을 등록하면 기록이 쌓이기 시작해요" />)).toBe("자산을 등록하면 기록이 쌓이기 시작해요");
  });
});
