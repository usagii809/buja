import { afterEach, describe, expect, it } from "vitest";
import { fillBudget, roundBudget, spendAverage, suggestLabel } from "../features/budget/suggest";
import { applyCategoryConfig, ZERO_BUDGET, type Budget } from "./categories";
import type { Transaction } from "./types";

let n = 0;
const tx = (date: string, category: string, amount: number, o: Partial<Transaction> = {}) => ({ id: `t${n++}`, date, yearMonth: date.slice(0, 7), category, amount, spender: "공동", ...o }) as Transaction;
const base = (o: Partial<Budget> = {}) => ({ ...ZERO_BUDGET, income: 4000000, fixedLoan: 1000000, ...o }) as Budget;
afterEach(() => applyCategoryConfig({}));

describe("📊 최근 평균으로 예산 채우기", () => {
  it("끝난 달 3개월 평균 · 이번 달 · 정기 결제 · 회사 돈 · 상품권은 빼고 환불은 빼줘요", () => {
    const r = spendAverage([
      tx("2026-12-05", "foodDining", 300000), tx("2027-01-05", "foodDining", 90000), tx("2027-01-06", "foodDining", -30000), tx("2027-02-05", "foodDining", 240000),
      tx("2027-03-02", "foodDining", 999999), tx("2027-02-03", "livingOther", 5000, { auto: true }), tx("2027-02-03", "livingOther", 5000, { company: true }), tx("2027-02-03", "livingOther", 5000, { gift: true })
    ], "2027-03", "2026-11-22")!;
    expect(r.months).toEqual(["2026-12", "2027-01", "2027-02"]);
    expect(r.avg).toEqual({ foodDining: 200000 });
  });
  it("중간부터 기록한 첫 달은 빼요 · 쓸 달이 없으면 null", () => {
    const list = [tx("2026-11-25", "foodDining", 100000), tx("2026-12-05", "foodDining", 200000)];
    expect(spendAverage(list, "2026-12", "2026-11-22")).toBeNull();
    expect(spendAverage(list, "2027-01", "2026-11-22")?.months).toEqual(["2026-12"]);
    expect(spendAverage(list, "2027-01", "2026-11-03")?.months).toEqual(["2026-11", "2026-12"]);
    expect(spendAverage(list, "2027-01", null)).toBeNull();
  });
  it("쓴 항목만 올림해서 채우고 나머지는 그대로", () => {
    const b = fillBudget(base({ foodDining: 1, livingTransport: 70000, livingEvents: 50000 }), { foodDining: 201500, foodCafe: 33100, livingTelecom: 27500, livingEvents: 400000 });
    expect(b).toMatchObject({ income: 4000000, fixedLoan: 1000000, foodDining: 210000, foodCafe: 34000, livingTransport: 70000, livingTelecom: 0, livingEvents: 50000 });
    expect(roundBudget(100000)).toBe(100000);
  });
  it("📦 묶음 예산이 있으면 묶음 예산 + 적어둔 세부 예산만", () => {
    const b = fillBudget(base({ grp_FOOD: 500000, foodIngredients: 300000 }), { foodIngredients: 351000, foodDining: 120000 });
    expect(b).toMatchObject({ grp_FOOD: 480000, foodIngredients: 360000, foodDining: 0 });
  });
  it("💰 예비비에서 쓰는 항목은 예비비로", () => {
    applyCategoryConfig({ custom: [{ key: "c_hosp1", label: "병원비", group: "LIVING" }], reserveFrom: ["c_hosp1"] });
    expect(spendAverage([tx("2027-01-05", "c_hosp1", 50000)], "2027-02", "2026-12-01")?.avg).toEqual({ livingReserve: 50000 });
  });
  it("버튼 글자", () => {
    expect(suggestLabel(["2026-12"])).toBe("12월에 쓴 만큼 채우기");
    expect(suggestLabel(["2026-12", "2027-01", "2027-02"])).toBe("12~2월 평균으로 채우기");
  });
});
