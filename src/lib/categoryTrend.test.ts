import { describe, expect, it } from "vitest";
import { catAverage, catMonths, cumulative, inCatMonth, lastDayOf, niceMax, partialMonthOf, trendCategories } from "../features/trend/category";
import type { Transaction } from "./types";

let n = 0;
const tx = (date: string, category: string, amount: number, o: Partial<Transaction> = {}) => ({ id: `t${n++}`, date, yearMonth: date.slice(0, 7), category, amount, spender: "공동", ...o }) as Transaction;

describe("📈 항목별 흐름", () => {
  const past = [
    tx("2026-11-25", "foodCafe", 30000), tx("2026-12-05", "foodCafe", 80000), tx("2027-01-05", "foodCafe", 100000), tx("2027-01-07", "foodCafe", -20000),
    tx("2027-01-15", "livingTelecom", 55000, { auto: true }), tx("2027-01-09", "essentialClothing", 50000), tx("2027-01-09", "foodDining", 9999, { company: true }), tx("2027-01-09", "foodDining", 9999, { gift: true })
  ];
  const cur = [tx("2027-02-02", "foodCafe", 7000), tx("2027-02-10", "foodCafe", 5000)];
  const map = catMonths("2027-02", 6, past, cur, "2027-02", "2026-11-22");

  it("달별 합계: 기록을 시작한 달부터 · 환불은 빼고 · 안 쓴 달은 0", () => {
    expect(map.get("foodCafe")!.map((x) => [x.ym, x.total, x.state])).toEqual([
      ["2026-11", 30000, "partial"], ["2026-12", 80000, "done"], ["2027-01", 80000, "done"], ["2027-02", 12000, "live"]
    ]);
    expect(map.get("essentialClothing")!.map((x) => x.total)).toEqual([0, 0, 50000, 0]);
  });
  it("정기 결제 · 회사 돈 · 상품권만 있는 항목은 안 나와요 · 항목 순서대로", () => {
    expect(trendCategories(map).map((c) => c.key)).toEqual(["foodCafe", "essentialClothing"]);
  });
  it("보고 있는 달은 실시간 기록만 써요 (지난 기록에 섞여 있어도 두 번 안 세요)", () => {
    expect(catMonths("2027-02", 6, [...past, ...cur], cur, "2027-02", null).get("foodCafe")!.at(-1)!.total).toBe(12000);
  });
  it("평균은 다 기록한 달만 · 두 달부터", () => {
    expect(catAverage(map.get("foodCafe")!)).toBe(80000);
    expect(catAverage(map.get("essentialClothing")!)).toBe(25000);
    expect(catAverage(map.get("foodCafe")!.slice(0, 2))).toBeNull();
  });
  it("날짜별로 쌓인 돈 · 중간부터 · 마지막으로 쓴 날", () => {
    expect(cumulative(cur, "foodCafe", "2027-02", 4)).toEqual([0, 7000, 7000, 7000]);
    expect(cumulative(past, "foodCafe", "2026-11", 26, 24)).toEqual([0, 30000, 30000]);
    expect(cumulative(past, "foodCafe", "2027-01", 31).at(-1)).toBe(80000);
    expect(lastDayOf(cur, "foodCafe", "2027-02")).toBe(10);
    expect(past.filter(inCatMonth("livingTelecom", "2027-01"))).toHaveLength(0);
  });
  it("중간부터 기록한 달 · 눈금", () => {
    expect(partialMonthOf("2026-11-22")).toBe("2026-11");
    expect(partialMonthOf("2026-11-03")).toBeNull();
    expect(partialMonthOf(null)).toBeNull();
    expect([0, 9000, 130000, 520000, 1000000].map(niceMax)).toEqual([10000, 10000, 200000, 600000, 1000000]);
  });
});
