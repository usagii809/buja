import { describe, expect, it } from "vitest";
import { changeText, dayChange } from "./changes";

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
  it("긴 글은 달라지는 곳부터", () => {
    const [a, b] = changeText([["사용처", "가나다라마바사아자차카타파하 첫번째", "가나다라마바사아자차카타파하 두번째"]]).replace("사용처 ", "").split(" → ");
    expect(a).toContain("첫번째");
    expect(b).toContain("두번째");
  });
  it("이모지가 비었거나 없어도 멈추지 않아요", () => {
    expect(changeText([["이모지", undefined, "🏠"]])).toBe("이모지 없음 → 🏠");
    expect(changeText([["이모지", "🐶", ""]])).toBe("이모지 🐶 → 없음");
  });
  it("문장 한 줄 · 해당 없음", () => expect(changeText([false, "색 바뀜"])).toBe("색 바뀜"));
  it("연도만 바뀌어도 물어봐요", () => {
    expect(changeText([dayChange("날짜", "2026-12-02", "2025-12-02")])).toBe("날짜 2026/12/2 → 2025/12/2");
    expect(changeText([dayChange("날짜", "2026-12-02", "2026-12-05")])).toBe("날짜 12/2 → 12/5");
    expect(changeText([dayChange("날짜", "2026-12-02", "2026-12-02")])).toBe("");
  });
});
