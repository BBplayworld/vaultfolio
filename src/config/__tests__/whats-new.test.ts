// 새 소식 정적 목록(#159) 형식 검사 — 새 항목을 추가할 때마다 이 테스트가 규칙을 지키는지 본다.
import { describe, expect, it } from "vitest";
import { WHATS_NEW } from "../whats-new";
import { APP_FEATURES } from "../app-features";
import { compareIds, parseEntryId } from "@/lib/whats-new";
import { todayKst } from "@/lib/tax-utils";

const FORBIDDEN: [string, RegExp][] = [
  ["금액", /\d[\d,.]*\s*(원|만|억)/],
  ["투자 판단", /사도|팔아|싸다|비싸다|물타기|추천/],
  ["과장", /완벽|혁신/],
  ["보장", /안전|보호|차단/],
];

describe("WHATS_NEW 데이터 형식", () => {
  it("id는 YYYYMMDD-NN(순번 01~99), 실제 날짜, 중복 없음", () => {
    for (const e of WHATS_NEW) {
      expect(e.id).toMatch(/^\d{8}-(0[1-9]|[1-9]\d)$/);
      expect(parseEntryId(e.id)).not.toBeNull();
    }
    expect(new Set(WHATS_NEW.map((e) => e.id)).size).toBe(WHATS_NEW.length);
  });

  it("정렬: 날짜 내림차순, 같은 날은 NN 오름차순", () => {
    for (let i = 1; i < WHATS_NEW.length; i++) {
      const a = parseEntryId(WHATS_NEW[i - 1].id)!;
      const b = parseEntryId(WHATS_NEW[i].id)!;
      expect(a.date >= b.date).toBe(true);
      if (a.date === b.date) expect(a.seq < b.seq).toBe(true);
    }
  });

  it("미래 날짜 없음(KST 오늘 이하)", () => {
    const today = Number(todayKst().replaceAll("-", ""));
    for (const e of WHATS_NEW) expect(parseEntryId(e.id)!.date).toBeLessThanOrEqual(today);
  });

  it("featureId는 APP_FEATURES에 실제로 있다", () => {
    const ids = new Set(APP_FEATURES.map((f) => f.id));
    for (const e of WHATS_NEW) if (e.featureId) expect(ids.has(e.featureId), e.id).toBe(true);
  });

  it("5.184 배당 용어: CEO 확정 문구(B 폐기), 바로 가기 = 배당, 체험에서 숨기지 않음(C82·C87·C126)", () => {
    const e = WHATS_NEW.find((x) => x.id === "20261128-02")!;
    expect(e.title).toBe("배당 화면의 말을 지급과 예상 두\u00a0가지로 맞췄어요");
    expect(e.body).toBe("지난 달 추정분이 빠져 올해 배당 예상이 줄었을\u00a0수 있어요");
    expect(e.featureId).toBe("dividend");
    expect(e.trialHidden).toBeUndefined();
  });

  it("5.163 거래소별 합계: 블록이 거래소 2곳 이상일 때만 보이므로 바로 가기(featureId) 없이 본문에 조건을 밝힌다(qa D-1, C87)", () => {
    const e = WHATS_NEW.find((x) => x.id === "20261127-01")!;
    expect(e.featureId).toBeUndefined();
    expect(e.body).toContain("2곳\u00a0이상이면");
    expect(e.body).toContain("상세 암호화폐");
  });

  it("5.164 맞추기 합계 대조: 도착 화면 1곳이 없어 바로 가기 없음, 체험은 인식이 막혀 있어 체험 목록에서 숨김(C87·C126)", () => {
    const e = WHATS_NEW.find((x) => x.id === "20261127-02")!;
    expect(e.title).toBe("주식을 맞춘 뒤 증권사 화면 합계와 맞으면 알려 줘요");
    expect(e.body).toBe("증권사 화면의 총 평가금액과 맞춘 결과가 같으면 한\u00a0줄로 알려 줘요");
    expect(e.featureId).toBeUndefined();
    expect(e.trialHidden).toBe(true);
    expect(WHATS_NEW.filter((x) => x.trialHidden).map((x) => x.id)).toEqual(["20261130-02", "20261130-03", "20261127-02", "20261127-04"]);
  });

  it("5.166 받은 배당(5.173 #350 보충): 본문은 하단 `상세`부터 계좌 펼침까지 모든 단계, id·바로 가기 유지(C148)", () => {
    const e = WHATS_NEW.find((x) => x.id === "20261127-03")!;
    expect(e.body).toBe("상세 › 현금 › 계좌를 펼쳐 입출금\u00a0기록에서 배당으로 적으면 성과 › 배당에 모여요");
    expect(e.featureId).toBe("dividend");
  });

  it("5.167 증권사 현금: 현금 줄이 조건부라 바로 가기 없음, 체험 데모 기관에 증권사가 없어 체험 목록에서 숨김(C87·C126)", () => {
    const e = WHATS_NEW.find((x) => x.id === "20261127-04")!;
    expect(e.title).toBe("증권사 현금도 증권사 이름으로 적을\u00a0수 있어요");
    expect(e.body).toBe("현금 금융기관에서 증권사를 고르면 상세 주식 증권사별에 그 증권사 현금이 함께 보여요");
    expect(e.featureId).toBeUndefined();
    expect(e.trialHidden).toBe(true);
  });

  it("5.169 배당 지급일: 폼 안 조건부 버튼이라 바로 가기 없음, 해외 과장 없이 '배당 종목', 체험에서 숨기지 않음, 본문은 하단 `상세`부터 모든 단계(C87·C126·C148)", () => {
    const e = WHATS_NEW.find((x) => x.title === "배당 입금 날짜를 지급일로 채울\u00a0수 있어요")!;
    expect(e.body).toBe("상세 › 현금 › 계좌를 펼쳐 입출금\u00a0기록에서 배당 종목을 고르면 지급일로 채워요");
    expect(e.body).not.toMatch(/모든|전부|해외/);
    expect(e.featureId).toBeUndefined();
    expect(e.trialHidden).toBeUndefined();
  });

  it("5.179 맞춘 날: 블록이 증권사 2곳 이상·접힘이라 바로 가기 없음, 체험 데모에 예시가 있어 숨기지 않음, 본문은 하단 `상세`부터 펼침까지(C87·C126·C148)", () => {
    const e = WHATS_NEW.find((x) => x.id === "20261128-01")!;
    expect(e.title).toBe("증권사마다 마지막으로 맞춘 날이 보여요");
    expect(e.body).toBe("증권사가 2곳\u00a0이상이면 상세 › 주식 › 증권사별을 펼쳐 볼\u00a0수 있어요");
    expect(e.featureId).toBeUndefined();
    expect(e.trialHidden).toBeUndefined();
    expect(WHATS_NEW.filter((x) => x.id.startsWith("20261128"))[0].id).toBe("20261128-01"); // 5.188 이후 맨 위는 20261130-01
  });

  it("5.204 PC 주식 범례: 상세·주식 탭 표시라 바로 가기 없음(C87), 체험에서 보임(C126), 1줄(C86), 맨 위", () => {
    const e = WHATS_NEW.find((x) => x.id === "20261204-01")!;
    expect(e.id).toBe("20261204-01");
    expect(e.title).toBe("PC에서 주식 비중을 더 자세히 봐요");
    expect(e.featureId).toBeUndefined();
    expect(e.trialHidden).toBeUndefined();
  });

  it("5.205 결산·연말 안내 정정: 여러 화면이라 바로 가기 없음(C87), 체험에서 숨기지 않음(C126), 1줄(C86), 5.204 다음", () => {
    const e = WHATS_NEW.find((x) => x.id === "20261204-02")!;
    expect(e.id).toBe("20261204-02");
    expect(e.featureId).toBeUndefined();
    expect(e.trialHidden).toBeUndefined();
  });

  it("5.188 기간 수익: 주식 범위 전환 뒤 화면이라 바로 가기 없음, 자리는 제목에, 성적표 점수 변동을 밝힘, 체험에서 숨기지 않음(C86·C87·C126·C148)", () => {
    const e = WHATS_NEW[16]; // [0]은 5.276, [1]은 5.269(20261220), [2]는 5.263, [1]은 5.257, [1]은 5.255, [2]는 5.207, [3]은 5.204, [4]는 5.205, [5]는 5.191, [6]은 5.192
    expect(e.id).toBe("20261130-01");
    expect(e.title).toBe("자산 변화 › 주식의 기간 수익을 산 값부터 세요");
    expect(e.body).toBe("기간 중 산 종목은 산 값부터 세서 성적표 점수가 바뀔\u00a0수 있어요");
    expect(e.featureId).toBeUndefined();
    expect(e.trialHidden).toBeUndefined();
    expect(WHATS_NEW.filter((x) => x.id.startsWith("20261130"))).toHaveLength(3); // 릴리스당 1줄(C86) — 5.188·5.189·5.190 각 1줄(5.191은 20261201-01)
  });

  it("5.189 P2 추정: 배지가 기록 모자란 구간에만 붙어 바로 가기 없음, 체험 기본 화면에 배지가 없어 숨김, 1줄(C86·C87·C126)", () => {
    const e = WHATS_NEW.find((x) => x.id === "20261130-02")!;
    expect(WHATS_NEW[17]).toBe(e);
    expect(e.title).toBe("지난 변화를 어림한 원인은 추정으로 적어요");
    expect(e.body).toBe("변화 원인 배지의 예측을 추정으로 바꿨어요");
    expect(e.featureId).toBeUndefined();
    expect(e.trialHidden).toBe(true);
  });

  it("5.191 성과 UI 정돈: 기간 막대·월 하단 카드 1장을 1줄로(C86), 도착 = 자산 변화(C87), 체험에서 보임(C126)", () => {
    const e = WHATS_NEW.find((x) => x.id === "20261201-01")!;
    expect(WHATS_NEW[14]).toBe(e); // 5.257·5.255·5.207·5.204·5.205 다음
    expect(e.title).toBe("자산 변화 일·주·월·연 기록을 같은 막대로 봐요");
    expect(e.body).toBe("월 결산 아래 구성·AI 질문·캘린더를 한 칸에 모았어요");
    expect(e.featureId).toBe("change");
    expect(e.trialHidden).toBeUndefined();
  });

  it("5.192 색상 감사: 색 전반 정돈 1줄(C86), 도착 화면 여러 곳이라 바로 가기 없음(C87), 체험에서 보임(C126)", () => {
    const e = WHATS_NEW.find((x) => x.id === "20261201-02")!;
    expect(WHATS_NEW[15]).toBe(e);
    expect(e.title).toBe("라이트 화면의 손익·순자산 글자를 더 또렷하게 했어요");
    expect(e.body).toBe("순자산 금액과 순자산 추이 막대는 주황으로 맞췄어요");
    expect(e.featureId).toBeUndefined();
    expect(e.trialHidden).toBeUndefined();
  });

  it("5.190 배당 입금: 도착 화면 줄이 조건부라 바로 가기 없음, 체험 데모 배당 표시 0이라 숨김, 1줄(C86·C87·C126)", () => {
    const e = WHATS_NEW.find((x) => x.id === "20261130-03")!;
    expect(WHATS_NEW[18]).toBe(e);
    expect(e.title).toBe("배당 입금으로 적은 돈은 결산에서 넣은 돈과 따로 보여요");
    expect(e.body).toBe("성과 › 자산 변화 결산에서 넣은 돈과 따로 배당 입금 줄로 나눠 보여요");
    expect(e.featureId).toBeUndefined();
    expect(e.trialHidden).toBe(true);
  });

  it("길이: title 2~32자, body 48자 이하", () => {
    for (const e of WHATS_NEW) {
      expect(e.title.length, e.id).toBeGreaterThanOrEqual(2);
      expect(e.title.length, e.id).toBeLessThanOrEqual(32);
      if (e.body !== undefined) expect(e.body.length, e.id).toBeLessThanOrEqual(48);
    }
  });

  it.each(FORBIDDEN)("%s 어휘 없음", (_name, re) => {
    for (const e of WHATS_NEW) {
      expect(re.test(e.title), `${e.id} title`).toBe(false);
      expect(re.test(e.body ?? ""), `${e.id} body`).toBe(false);
    }
  });

  it("목록 정렬이 compareIds 기준과 일치(큰 id가 위)", () => {
    for (let i = 1; i < WHATS_NEW.length; i++) {
      // 같은 날 안에서는 NN 오름차순이 표시 순서이므로 날짜만 비교한다
      expect(parseEntryId(WHATS_NEW[i - 1].id)!.date).toBeGreaterThanOrEqual(parseEntryId(WHATS_NEW[i].id)!.date);
    }
    expect(compareIds("20261111-02", "20261111-01")).toBeGreaterThan(0);
  });

  it("5.207 절세 시뮬레이션 정확도·연말 진입: 5.205 다음, 바로 가기 tax-simulator, 금액 0(C82)", () => {
    const e = WHATS_NEW.find((x) => x.id === "20261205-01")!;
    expect(e.id).toBe("20261205-01");
    expect(e.featureId).toBe("tax-simulator");
    expect(`${e.title}${e.body ?? ""}`).not.toMatch(/\d+원|추천|유리/);
  });

  it("5.255 주식 탭 기간 통일: 5.257 다음, 도착 = 자산 변화(범위 주식은 본문에, C87), 체험에서 보임(C126), 금액 0(C82)", () => {
    const e = WHATS_NEW.find((x) => x.id === "20261208-01")!;
    expect(e.id).toBe("20261208-01");
    expect(e.title).toBe("주식 수익 기간을 전체 자산과 같게 맞췄어요");
    expect(e.body).toBe("자산 변화 주식의 일·주·월·연이 전체 자산 탭과 같은 기간이에요"); // 5.256 #565 정정(월 = 이번 달 표현 삭제)
    expect(e.featureId).toBe("change");
    expect(e.trialHidden).toBeUndefined();
    expect(`${e.title}${e.body ?? ""}`).not.toMatch(/\d+원|추천|유리/);
  });

  it("5.258 다 판 종목: 같은 날 두 번째, 도착 화면 없음, 체험에서 보임(C126), 금액 0(C82), 본문 48자 이하", () => {
    const e = WHATS_NEW.find((x) => x.id === "20261213-02")!;
    expect(e.id).toBe("20261213-02");
    expect(e.title).toBe("다 판 종목은 목록 아래에 모아 둬요");
    expect(e.featureId).toBeUndefined();
    expect(e.trialHidden).toBeUndefined();
    expect((e.body ?? "").length).toBeLessThanOrEqual(48);
    expect(`${e.title}${e.body ?? ""}`).not.toMatch(/\d+원|추천|유리/);
  });

  it("5.257 나눠 올린 스크린샷 부분 반영: 맨 위, 도착 화면 없음, 체험에서 보임(C126), 금액 0(C82)", () => {
    const e = WHATS_NEW.find((x) => x.id === "20261213-01")!;
    expect(e.id).toBe("20261213-01");
    expect(e.title).toBe("나눠 올린 스크린샷도 한 번에 맞춰요");
    expect(e.featureId).toBeUndefined();
    expect(e.trialHidden).toBeUndefined();
    expect(`${e.title}${e.body ?? ""}`).not.toMatch(/\d+원|추천|유리/);
  });

  it("5.259 현금·대출 함께 기록: 같은 날 세 번째, 도착 화면 없음, 체험에서 보임(C126), 금액·`자동` 0(C82·C86), 본문 48자 이하", () => {
    const e = WHATS_NEW.find((x) => x.id === "20261213-03")!;
    expect(e.id).toBe("20261213-03");
    expect(e.title).toBe("사고판 돈을 현금·대출에도 함께 남겨요");
    expect(e.featureId).toBeUndefined();
    expect(e.trialHidden).toBeUndefined();
    expect((e.body ?? "").length).toBeLessThanOrEqual(48);
    expect(`${e.title}${e.body ?? ""}`).not.toMatch(/\d+원|추천|유리|자동|연동|동기화/);
  });
});

describe("5.277 #616 종목 이야기 새 소식 1줄(C86·C87)", () => {
  it("최신 1건, 제목 2~32자·본문 ≤48자, 도착 = 종목 이야기 기능, 권유·예측·금액 어휘 0", () => {
    const e = WHATS_NEW[0];
    expect(e.id).toBe("20261229-01");
    expect(e.title.length).toBeGreaterThanOrEqual(2);
    expect(e.title.length).toBeLessThanOrEqual(32);
    expect((e.body ?? "").length).toBeLessThanOrEqual(48);
    expect(e.featureId).toBe("stocks-forum");
    expect(`${e.title}${e.body}`).not.toMatch(/사요|팔아요|전망|기대|추천|찬반|게시판|\d/);
  });
});
