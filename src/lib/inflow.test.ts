// 💵 들어온 돈 (보너스 · 성과급 · v3.2.123): 그 달 가용 예산에 더하고, 저축률은 기본 수입 + 들어온 돈 기준
import { matchInflow } from "../features/expenses/filters";
import { withInflows } from "../features/expenses/TxRows";
import { describe, expect, it } from "vitest";
import { computeAllowance, computeSummary } from "../features/budget/calc";
import { inflowByPerson, inflowTotal, normalizeInflowPerson } from "../features/inflow/calc";
import { buildReport } from "../features/report/calc";
import { settleOptions } from "../features/settle/calc";
import { buildYearReport } from "../features/yearly/calc";
import { ZERO_BUDGET } from "./categories";
import { getPeriodInfo } from "./dates";
import type { Transaction } from "./types";

const tx = (date: string, category: string, amount: number): Transaction =>
  ({ id: `${date}-${category}-${amount}`, date, yearMonth: date.slice(0, 7), category, amount, spender: "공동" }) as Transaction;

const budget = { ...ZERO_BUDGET, income: 4000000, fixedLoan: 1000000, foodIngredients: 400000, livingOther: 200000 };
const current = getPeriodInfo("2026-12", new Date(2026, 11, 14));
const past = getPeriodInfo("2026-11", new Date(2026, 11, 14));

describe("💵 들어온 돈 합계 · 사람별", () => {
  const list = [{ amount: 500000, who: "태형" as const }, { amount: 300000, who: "경은" as const }, { amount: 200000, who: "태형" as const }];
  it("합계 · 사람별 (태형 → 경은)", () => {
    expect(inflowTotal(list)).toBe(1000000);
    expect(inflowByPerson(list)).toEqual([{ who: "태형", total: 700000 }, { who: "경은", total: 300000 }]);
  });
  it("음수 · 이상한 값은 빼요", () => {
    expect(inflowTotal([{ amount: -5 }, { amount: Number.NaN }, { amount: 10 }])).toBe(10);
    expect(normalizeInflowPerson("경은")).toBe("경은");
    expect(normalizeInflowPerson("공동")).toBe("태형");
  });
});

describe("💵 가용 예산에 더하기", () => {
  const txs = [tx("2026-12-10", "foodIngredients", 120000)];
  const base = computeSummary(budget, txs, current);
  const s = computeSummary(budget, txs, current, 0, 500000);

  it("💸 지출 칸 예산(paceBudget)에 그대로 더해요 · 항목별 예산 합계는 그대로", () => {
    expect(s.inflow).toBe(500000);
    expect(s.paceBudget).toBe(base.paceBudget + 500000);
    expect(s.totalVariableBudget).toBe(base.totalVariableBudget);
  });

  it("하루 기준도 그만큼 늘어요 (31일로 나눠서)", () => {
    const a = computeAllowance(s.paceBudget, txs, current, "day");
    const b = computeAllowance(base.paceBudget, txs, current, "day");
    expect(a.daily).toBe(Math.floor(1100000 / 31 / 100) * 100);
    expect(a.daily).toBeGreaterThan(b.daily);
  });

  it("없으면 예전과 똑같아요", () => {
    const zero = computeSummary(budget, txs, current, 0, 0);
    expect(zero).toEqual({ ...base, inflow: 0, totalIncome: base.income });
    expect(base.inflow).toBe(0);
  });
});

describe("💵 예상 저축액 · 저축률 (기본 수입 + 들어온 돈)", () => {
  it("진행 중인 달: 들어온 돈은 다 쓸 거라고 봐서 계획 저축은 그대로, 저축률 분모만 커져요", () => {
    const s = computeSummary(budget, [tx("2026-12-10", "foodIngredients", 120000)], current, 0, 500000);
    // 계획 = 400만 − 100만 − 60만 = 240만
    expect(s.plannedSavings).toBe(2400000);
    expect(s.projectedSavings).toBe(2400000);
    expect(s.gap).toBe(0);
    expect(s.totalIncome).toBe(4500000);
    expect(s.savingsRate).toBeCloseTo((2400000 / 4500000) * 100, 5);
  });

  it("진행 중인 달: 예산을 넘은 만큼은 들어온 돈이 먼저 메워줘요", () => {
    // 식재료 예산 40만인데 70만 씀 → 30만 넘음, 들어온 돈 50만이 메워요
    const s = computeSummary(budget, [tx("2026-12-10", "foodIngredients", 700000)], current, 0, 500000);
    expect(s.projectedSavings).toBe(2400000);
    // 들어온 돈보다 더 넘으면 그만큼 저축이 줄어요 (100만 넘음 − 50만 = 50만 덜)
    const s2 = computeSummary(budget, [tx("2026-12-10", "foodIngredients", 1400000)], current, 0, 500000);
    expect(s2.projectedSavings).toBe(1900000);
    expect(s2.gap).toBe(-500000);
  });

  it("끝난 달: 안 쓰고 남은 들어온 돈은 그대로 저축 (계획보다 더 모았어요)", () => {
    const s = computeSummary(budget, [tx("2026-11-10", "foodIngredients", 400000), tx("2026-11-11", "livingOther", 200000)], past, 0, 500000);
    expect(s.projectedSavings).toBe(4500000 - 1000000 - 600000);
    expect(s.gap).toBe(500000);
    expect(s.savingsRate).toBeCloseTo((2900000 / 4500000) * 100, 5);
  });

  it("성적표 저축률도 같은 기준", () => {
    const txs = [tx("2026-11-10", "foodIngredients", 400000)];
    const s = computeSummary(budget, txs, past, 0, 500000);
    const r = buildReport(past, s, txs, [], new Date(2026, 11, 14));
    expect(r.rows.find((x) => x.label === "저축률")?.value).toBe(`${s.savingsRate.toFixed(1)}%`);
    expect(s.savingsRate).toBeCloseTo((3100000 / 4500000) * 100, 5);
  });

  it("정산: 남은 돈 · 실제 남은 돈에 들어온 돈이 들어가요", () => {
    const s = computeSummary(budget, [tx("2026-11-10", "foodIngredients", 400000)], past, 0, 500000);
    expect(settleOptions(s)).toEqual({ leftover: 600000 + 500000 - 400000, actual: 4500000 - 1000000 - 400000 });
  });

  it("연간 결산: 달마다 들어온 돈을 모은 돈에 더해요", () => {
    const txs = [tx("2026-11-10", "foodIngredients", 400000)];
    const y = buildYearReport(2026, txs, () => budget, new Date(2026, 11, 14), null, [], (ym) => (ym === "2026-11" ? 500000 : 0));
    const nov = y.months.find((m) => m.ym === "2026-11")!;
    expect(nov.saved).toBe(4500000 - 1000000 - 400000);
    expect(nov.planned).toBe(2400000);
  });
});

describe("내역 탭에 들어온 돈 같이 보기 (v3.2.156)", () => {
  const inc = (id: string, date: string, who: "태형" | "경은", memo = "") => ({ id, date, yearMonth: date.slice(0, 7), amount: 1000, who, memo });
  const a = inc("a", "2026-12-25", "태형", "용돈"), b = inc("b", "2026-12-20", "경은");
  it("같은 날은 한 묶음 · 지출 없는 날은 새 묶음 · 최신순", () => {
    const g = withInflows([{ date: "2026-12-24", items: [] }, { date: "2026-12-20", items: [] }], [a, b]);
    expect(g.map((x) => [x.date, x.inflows?.length ?? 0])).toEqual([["2026-12-25", 1], ["2026-12-24", 0], ["2026-12-20", 1]]);
  });
  it("전체 · 받은 사람 · 들어온 돈 필터에만", () => {
    const keys = ["ALL", "INFLOW", "태형", "경은", "공동", "COMPANY", "GIFT", "FOOD", "AUTO"] as const;
    expect(keys.filter((k) => matchInflow(a, k))).toEqual(["ALL", "INFLOW", "태형"]);
    expect([matchInflow(a, "ALL", "용돈"), matchInflow(b, "ALL", "용돈"), matchInflow(b, "ALL", "들어온")]).toEqual([true, false, true]);
  });
});
