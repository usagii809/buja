// ✉️ 경조사비는 가용 예산(페이스)과 따로: 변동지출 칸 · 한마디에선 빼고, 예상 저축액 · 항목별 예산엔 그대로
import { describe, expect, it } from "vitest";
import { computeAllowance, computeSummary } from "../features/budget/calc";
import { getSpendTier } from "../features/quips/quips";
import { asDefaultBudget, budgetOf, inAllowance, normalizeBudget, normalizeCategory, ZERO_BUDGET } from "./categories";
import { getPeriodInfo } from "./dates";
import type { Transaction } from "./types";

const tx = (date: string, category: string, amount: number): Transaction =>
  ({ id: `${date}-${category}-${amount}`, date, yearMonth: date.slice(0, 7), category, amount, spender: "공동" }) as Transaction;

describe("✉️ 경조사비는 가용 예산과 따로", () => {
  const budget = { ...ZERO_BUDGET, income: 4000000, foodIngredients: 400000, livingOther: 200000, livingEvents: 100000 };
  const period = getPeriodInfo("2026-12", new Date(2026, 11, 14));
  const txs = [tx("2026-12-10", "foodIngredients", 120000), tx("2026-12-13", "livingEvents", 600000)];
  const s = computeSummary(budget, txs, period);

  it("요약: 변동지출 전체엔 들어가고, 페이스용 합계에선 빠져요 (그 달 경조사비 예산 10만 포함)", () => {
    expect(s.totalVariableSpent).toBe(720000);
    expect(s.totalVariableBudget).toBe(700000);
    expect(s.paceSpent).toBe(120000);
    expect(s.paceBudget).toBe(600000);
    expect(s.usage.livingEvents).toBe(600000);
    // 예상 저축액엔 그대로 (경조사비 60만 > 예산 10만 → 60만으로)
    expect(s.projectedSavings).toBe(4000000 - (400000 + 200000 + 600000));
  });

  it("변동지출 칸: 경조사비 날에도 '더 썼어요'로 안 튀어요", () => {
    const pick = (t: Transaction) => inAllowance(normalizeCategory(t.category));
    const day13 = computeAllowance(s.paceBudget, txs, getPeriodInfo("2026-12", new Date(2026, 11, 13)), "day", pick);
    expect(day13.spent).toBe(0);
    const month = computeAllowance(s.paceBudget, txs, period, "month", pick);
    expect(month.spent).toBe(120000);
    expect(month.diff).toBeGreaterThan(0);
  });

  it("✉️ 경조사비 예산은 그 달에만: 기본 예산(다음 달)으로는 안 넘어가요", () => {
    expect(budgetOf(budget, "livingEvents")).toBe(100000);
    expect(asDefaultBudget(normalizeBudget({ livingEvents: 220000, foodCafe: 50000 }))).toMatchObject({ livingEvents: 0, foodCafe: 50000 });
  });

  it("오늘의 한마디 단계도 경조사비 빼고 (20% → 낮은 단계)", () => {
    const withEvents = getSpendTier({ ...s, paceSpent: s.totalVariableSpent, paceBudget: s.totalVariableBudget }, period)!;
    expect(getSpendTier(s, period)!).toBeLessThan(withEvents);
  });
});
