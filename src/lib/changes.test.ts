import { describe, expect, it } from "vitest";
import { changeText } from "./changes";

describe("수정 확인 창 문구", () => {
  it("바뀐 것만 전 → 후로", () => {
    expect(changeText([["금액", "12,000원", "15,000원"], ["사용처", "카페", "카페"], ["메모", "", "점심"]])).toBe("금액 12,000원 → 15,000원\n메모 없음 → 점심");
  });
  it("안 바뀌었으면 빈 말", () => expect(changeText([["금액", "1원", "1원"]])).toBe(""));
  it("다섯 줄 넘으면 외 n개", () => {
    const rows = Array.from({ length: 7 }, (_, i) => [`칸${i}`, "a", "b"] as [string, string, string]);
    expect(changeText(rows).split("\n")).toHaveLength(6);
    expect(changeText(rows)).toContain("외 2개");
  });
});
