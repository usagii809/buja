import { afterEach, describe, expect, it } from "vitest";
import { applyCategoryConfig, RESERVE_KEY, reserveUnit, tieReserve } from "./categories";

// 🍩 v3.0.101 도넛: 예비비와 '예비비에서 쓰기' 항목은 한 묶음
describe("도넛 예비비 묶음", () => {
  afterEach(() => applyCategoryConfig({}));
  const cfg = { custom: [{ key: "c_hosp1", label: "병원비", group: "LIVING" as const }, { key: "c_book1", label: "도서", group: "LIVING" as const }], reserveFrom: ["c_hosp1", "c_book1"] };

  it("예비비가 들어가면 그 항목들도 · 빠지면 같이 빠져요", () => {
    applyCategoryConfig(cfg);
    expect([...tieReserve(["foodIngredients", RESERVE_KEY])].sort()).toEqual(["c_book1", "c_hosp1", "foodIngredients", RESERVE_KEY].sort());
    expect([...tieReserve(["foodIngredients", "c_hosp1"])]).toEqual(["foodIngredients"]);
  });

  it("예비비 · 그 항목 중 하나를 누르면 묶음째로, 다른 항목은 하나만", () => {
    applyCategoryConfig(cfg);
    expect(reserveUnit("c_book1").sort()).toEqual([RESERVE_KEY, "c_hosp1", "c_book1"].sort());
    expect(reserveUnit(RESERVE_KEY)).toHaveLength(3);
    expect(reserveUnit("foodCafe")).toEqual(["foodCafe"]);
  });

  it("'예비비에서 쓰기'가 없으면 예비비만", () => {
    applyCategoryConfig({});
    expect([...tieReserve([RESERVE_KEY])]).toEqual([RESERVE_KEY]);
    expect(reserveUnit(RESERVE_KEY)).toEqual([RESERVE_KEY]);
  });
});
