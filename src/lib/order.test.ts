import { afterEach, describe, expect, it } from "vitest";
import { applyCategoryConfig, CATEGORIES, categoryColor, moveInOrder } from "./categories";

// ↕️ v3.0.97 항목 순서 (예산 설정에서 끌어서 바꾸기)
const keys = () => CATEGORIES.map((c) => c.key);
const custom = [{ key: "c_sub01", label: "구독료", group: "LIVING" as const }, { key: "c_book1", label: "도서", group: "LIVING" as const }];

describe("항목 순서", () => {
  afterEach(() => applyCategoryConfig({}));

  it("순서가 없으면 원래 순서", () => {
    applyCategoryConfig({ custom });
    expect(keys().slice(3, 6)).toEqual(["livingTelecom", "livingTransport", "livingOther"]);
  });

  it("정해둔 순서대로 · 순서에 없는 새 항목은 뒤로", () => {
    applyCategoryConfig({ custom, order: ["livingTransport", "c_sub01", "livingTelecom"] });
    const living = CATEGORIES.filter((c) => c.group === "LIVING").map((c) => c.key);
    expect(living.slice(0, 3)).toEqual(["livingTransport", "c_sub01", "livingTelecom"]);
    expect(living).toContain("c_book1");
    expect(living.indexOf("c_book1")).toBeGreaterThan(2);
  });

  it("순서를 바꿔도 색은 그대로", () => {
    applyCategoryConfig({ custom });
    const before = ["livingTelecom", "c_sub01", "c_book1"].map(categoryColor);
    applyCategoryConfig({ custom, order: ["c_book1", "c_sub01", "livingTelecom"] });
    expect(["livingTelecom", "c_sub01", "c_book1"].map(categoryColor)).toEqual(before);
  });

  it("보이는 항목끼리만 자리 바꾸기 (숨긴 항목 · 칸 없는 항목은 제자리)", () => {
    const order = ["a", "x", "b", "c", "y", "d"];
    // 화면엔 a b c d만 보여요 · d를 맨 위로
    expect(moveInOrder(order, ["a", "b", "c", "d"], 3, 0)).toEqual(["d", "x", "a", "b", "y", "c"]);
    expect(moveInOrder(order, ["a", "b"], 0, 1)).toEqual(["b", "x", "a", "c", "y", "d"]);
    expect(moveInOrder(order, ["a", "b"], 1, 1)).toBe(order);
  });
});
