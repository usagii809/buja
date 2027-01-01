// ✉️ 경조사비: 2026년 12월까지는 가용 예산(페이스)과 따로, 2027년 1월부터는 다른 지출과 똑같이 (v3.2.191). 예상 저축액 · 항목별 예산엔 늘 그대로
import { describe, expect, it } from "vitest";
import { alertFor, computeAllowance, computeSummary } from "../features/budget/calc";
import { budgetView } from "../features/budget/budgetView";
import { buildReport } from "../features/report/calc";
import { settleOptions } from "../features/settle/calc";
import { getSpendTier } from "../features/quips/quips";
import { asDefaultBudget, budgetOf, inAllowance, normalizeBudget, normalizeCategory, ZERO_BUDGET } from "./categories";
import { getPeriodInfo } from "./dates";
import type { Transaction } from "./types";

const tx = (date: string, category: string, amount: number): Transaction =>
  ({ id: `${date}-${category}-${amount}`, date, yearMonth: date.slice(0, 7), category, amount, spender: "공동" }) as Transaction;

describe("✉️ 2026년 12월까지: 경조사비는 가용 예산과 따로", () => {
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
    const pick = (t: Transaction) => inAllowance(normalizeCategory(t.category), "2026-12");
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

describe("✉️ 2027년 1월부터: 경조사비도 다른 지출과 똑같이 (1/1 태형)", () => {
  const budget = { ...ZERO_BUDGET, income: 4000000, foodIngredients: 400000, livingOther: 220000 };
  const day13 = getPeriodInfo("2027-01", new Date(2027, 0, 13));
  const txs = [tx("2027-01-10", "foodIngredients", 120000), tx("2027-01-13", "livingEvents", 100000)];
  const s = computeSummary(budget, txs, day13);

  it("경계: 12월까지는 따로 · 1월부터는 같이", () => {
    expect(["2026-11", "2026-12", "2027-01", "2027-12"].map((ym) => inAllowance("livingEvents", ym))).toEqual([false, false, true, true]);
    expect(inAllowance("foodCafe", "2026-12")).toBe(true);
  });

  it("지출 칸에 들어가고, 따로 나오는 금액은 0", () => {
    expect([s.paceSpent, s.paceBudget]).toEqual([220000, 720000]); // 62만 + 쓴 경조사비 10만
    expect(s.totalVariableSpent - s.paceSpent).toBe(0);
    const day = computeAllowance(s.paceBudget, txs, day13, "day", (t) => inAllowance(normalizeCategory(t.category), day13.key), s.eventsAuto ? s.eventBudget : null);
    expect([day.daily, day.limit, day.spent, day.diff]).toEqual([20000, 120000, 100000, 20000]);
  });

  it("그 달 경조사비 예산을 적어두면 지출 예산에도 들어가요", () => {
    expect(computeSummary({ ...budget, livingEvents: 100000 }, txs, day13).paceBudget).toBe(720000);
  });

  it("예상 저축액 계산은 12월과 똑같아요", () => {
    const dec = computeSummary(budget, txs.map((t) => ({ ...t, date: t.date.replace("2027-01", "2026-12"), yearMonth: "2026-12" })), getPeriodInfo("2026-12", new Date(2026, 11, 13)));
    expect(s.projectedSavings).toBe(4000000 - (400000 + 220000 + 100000));
    expect(dec.projectedSavings).toBe(s.projectedSavings);
  });
});

describe("✉️ 쓴 경조사비만큼 그 달 예산도 저절로 (v3.5.199 · 1/2 태형)", () => {
  // 62만 ÷ 31일 = 하루 2만
  const budget = { ...ZERO_BUDGET, income: 4000000, foodIngredients: 400000, livingOther: 220000 };
  const jan = (d: number) => getPeriodInfo("2027-01", new Date(2027, 0, d));
  const sum = (txs: Transaction[], d = 13, b = budget, inflow = 0) => computeSummary(b, txs, jan(d), 0, inflow);
  const allow = (txs: Transaction[], d: number, mode: "day" | "week" | "month", b = budget) => {
    const s = sum(txs, d, b);
    return computeAllowance(s.paceBudget, txs, jan(d), mode, () => true, s.eventsAuto ? s.eventBudget : null);
  };
  const food = tx("2027-01-02", "foodIngredients", 15000);

  it("앞날(1/31)로 미리 적어도 예산이 늘고, 그날이 오기 전 하루 · 이번 주 기준은 그대로", () => {
    const txs = [food, tx("2027-01-31", "livingEvents", 300000)];
    const s = sum(txs, 2);
    expect([s.paceBudget, s.eventBudget, s.eventAuto]).toEqual([920000, 300000, 300000]);
    expect(allow(txs, 2, "day")).toMatchObject({ daily: 20000, limit: 20000, events: 0, diff: 5000 });
    expect(allow(txs, 2, "week")).toMatchObject({ from: 1, to: 3, limit: 60000, events: 0, diff: 45000 });
    // 이번 달은 미리 적은 것까지 쓴 돈에 들어가니 기준에도 같이
    expect(allow(txs, 2, "month")).toMatchObject({ monthBudget: 920000, limit: 340000, events: 300000, spent: 315000, diff: 25000 });
    expect(allow(txs, 31, "day")).toMatchObject({ limit: 320000, events: 300000, diff: 20000 });
  });

  it("더/덜 쓴 금액은 경조사비가 없을 때와 같아요 (하루 · 이번 주 · 이번 달)", () => {
    for (const mode of ["day", "week", "month"] as const) for (const d of [2, 10, 13, 31]) {
      const events = [tx("2027-01-10", "livingEvents", 100000), tx("2027-01-13", "livingEvents", 50000)];
      expect(allow([food, ...events], d, mode).diff).toBe(allow([food], d, mode).diff);
    }
  });

  it("고치거나 지우면 예산도 따라가고, 저장된 예산은 안 건드려요", () => {
    expect(sum([tx("2027-01-10", "livingEvents", 50000)]).paceBudget).toBe(670000);
    expect(sum([]).paceBudget).toBe(620000);
    expect(budget.livingEvents).toBe(0);
  });

  it("미리 적어둔 예산이 있으면 큰 쪽 (두 번 더하지 않아요)", () => {
    const set = { ...budget, livingEvents: 200000 };
    expect(sum([tx("2027-01-10", "livingEvents", 50000)], 13, set)).toMatchObject({ paceBudget: 820000, eventAuto: 0 });
    expect(sum([tx("2027-01-10", "livingEvents", 300000)], 13, set)).toMatchObject({ paceBudget: 920000, eventBudget: 300000, eventAuto: 100000 });
    // 하루 기준은 미리 적어둔 경조사비 예산도 안 나눠요
    expect(allow([], 13, "day", set).daily).toBe(20000);
  });

  it("환불: 다 돌려받으면 예산도 원래대로 · 환불만 있는 날 기준이 마이너스가 되지 않아요", () => {
    const txs = [tx("2027-01-10", "livingEvents", 100000), tx("2027-01-13", "livingEvents", -40000)];
    expect(sum(txs).paceBudget).toBe(680000);
    expect(allow(txs, 13, "day").limit).toBe(20000);
    expect(sum([tx("2027-01-10", "livingEvents", 100000), tx("2027-01-13", "livingEvents", -100000)]).paceBudget).toBe(620000);
    expect(sum([tx("2027-01-13", "livingEvents", -50000)]).paceBudget).toBe(620000);
  });

  it("지난달 것을 환불받아 그 달 합계가 마이너스여도, 쓴 날 · 그 주 기준엔 더해요", () => {
    const txs = [tx("2027-01-05", "livingEvents", -200000), tx("2027-01-06", "livingEvents", 150000)];
    expect(sum(txs).eventBudget).toBe(0);
    expect(allow(txs, 6, "day")).toMatchObject({ limit: 170000, diff: 20000 });
  });

  it("경조사비로 저축이 마이너스면 '계획 달성'이라고 안 해요", () => {
    const b = { ...budget, income: 900000 };
    const txs = [tx("2027-01-05", "foodIngredients", 400000), tx("2027-01-06", "livingOther", 220000), tx("2027-01-10", "livingEvents", 500000)];
    const s = sum(txs, 40, b);
    expect([s.gap, s.projectedSavings]).toEqual([0, -220000]);
    expect(buildReport(jan(40), s, txs, []).title).toBe("이번 달은 저축을 못 했어요");
  });

  it("다음 달 화면의 항목별 예산은 '이번 주'여도 한 달 예산 그대로", () => {
    const feb = getPeriodInfo("2027-02", new Date(2027, 0, 13)), b = { ...budget, livingEvents: 200000 };
    const txs = [tx("2027-02-10", "livingEvents", 50000)], s = computeSummary(b, txs, feb);
    expect(budgetView({ budget: s.budget, s, period: feb, txs, prevTxs: [], scope: "week" }).scopeOf("livingEvents")).toEqual({ spent: 50000, budget: 200000 });
  });

  it("저축: 경조사비만큼 줄고, '계획보다 모자라요'로는 안 봐요 (끝난 달도) · 미리 예산에 적은 것과 같은 값", () => {
    const txs = [tx("2027-01-10", "livingEvents", 300000)];
    for (const d of [13, 40]) {
      const s = sum(txs, d), none = sum([], d);
      expect(none.projectedSavings - s.projectedSavings).toBe(300000);
      expect(none.plannedSavings - s.plannedSavings).toBe(300000);
      expect(s.gap).toBe(none.gap);
    }
    const typed = sum(txs, 13, { ...budget, livingEvents: 300000 }, 500000), auto = sum(txs, 13, budget, 500000);
    expect([auto.projectedSavings, auto.paceBudget]).toEqual([typed.projectedSavings, typed.paceBudget]);
  });

  it("정산: 경조사비가 아낀 예산을 깎지 않고, 실제로 남은 돈보다 크지도 않아요", () => {
    const o = settleOptions(sum([tx("2027-01-05", "foodIngredients", 400000), tx("2027-01-10", "livingEvents", 300000)], 40));
    expect(o).toEqual({ leftover: 220000, actual: 3300000 });
  });

  it("예산을 하나도 안 정했거나 2026년 12월까지는 그대로", () => {
    expect(sum([tx("2027-01-10", "livingEvents", 300000)], 13, ZERO_BUDGET).paceBudget).toBe(0);
    const dec = computeSummary(budget, [tx("2026-12-10", "livingEvents", 300000)], getPeriodInfo("2026-12", new Date(2026, 11, 13)));
    expect([dec.totalVariableBudget, dec.paceBudget, dec.eventBudget, dec.eventAuto]).toEqual([620000, 620000, 0, 0]);
  });

  it("항목별 예산: 이번 달 · 이번 주 모두 쓴 만큼이 예산 (넘었다고 안 나와요) · 예산 알림도 없어요", () => {
    const txs = [tx("2027-01-05", "livingEvents", 70000), tx("2027-01-13", "livingEvents", 300000)];
    const s = sum(txs);
    const view = (scope: "week" | "month") => budgetView({ budget: s.budget, s, period: jan(13), txs, prevTxs: [], scope }).scopeOf("livingEvents");
    expect(view("month")).toEqual({ spent: 370000, budget: 370000 });
    expect(view("week")).toEqual({ spent: 300000, budget: 300000 });
    const set = { ...budget, livingEvents: 100000 };
    expect(alertFor(set, s.usage, "livingEvents", 300000, "2027-01")).toBeNull();
    expect(alertFor({ ...set, foodCafe: 10000 }, s.usage, "foodCafe", 20000, "2027-01")).toContain("넘었어요");
  });
});
