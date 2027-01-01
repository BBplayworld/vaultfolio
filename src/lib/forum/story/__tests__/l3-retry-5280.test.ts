import { describe, expect, it, vi } from "vitest";
import { runL3 } from "../l3";
import { checkVoice } from "../voice-check";

const ok = async () => true;
describe("L3 1회 재시도", () => {
  it("첫 호출 실패 뒤 성공하면 그 판정을 쓴다", async () => {
    const classify = vi.fn().mockRejectedValueOnce(new Error("x")).mockResolvedValueOnce("none");
    expect(await runL3(classify, ok, "글")).toBe("labelOk");
    expect(classify).toHaveBeenCalledTimes(2);
  });
  it("두 번 실패하면 error, 거절 판정·한도 소진은 다시 부르지 않는다", async () => {
    const fail = vi.fn().mockRejectedValue(new Error("x"));
    expect(await runL3(fail, ok, "글")).toBe("error");
    expect(fail).toHaveBeenCalledTimes(2);
    const reject = vi.fn().mockResolvedValue("advice");
    expect(await runL3(reject, ok, "글")).toBe("labelReject");
    expect(reject).toHaveBeenCalledTimes(1);
    const none = vi.fn();
    expect(await runL3(none, async () => false, "글")).toBe("error");
    expect(none).not.toHaveBeenCalled();
  });
});

describe("반려 말투·남 일 말투", () => {
  const c = { persona: "gaon" as const, names: [], nums: [], periods: [], target: true, softOut: [] as string[] };
  it.each(["차분히 살펴봤어요.", "제 구성을 살펴봤네요.", "비중을 점검했네요.", "한 번 정리해 봤네요."])("폐기: %s", (t) => expect(checkVoice({ text: `제 구성 공유해요. ${t}` }, c).ok).toBe(false));
});
