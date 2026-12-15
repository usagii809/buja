import { afterEach, describe, expect, it } from "vitest";
import { applyCategoryConfig, budgetOf, groupPlanOf, isNoBudget, normalizeBudget, remainderPlanFor, variableBudgetOf, groupBudgetTotal } from "./categories";
import { computeSummary, groupSpentOf, remainderSpentOf } from "../features/budget/calc";
import { getPeriodInfo } from "./dates";
import type { Transaction } from "./types";

// 📦 v3.1 묶음 예산 (12/15 태형: A안 · 세부 예산 없는 항목은 나머지를 같이 · 묶음 안에서 메워져요)
const now = new Date(2026, 11, 15, 12);
const period = getPeriodInfo("2026-12", now);
const T = (category: string, amount: number, day = 5): Transaction =>
  ({ id: `${category}${amount}${day}`, date: `2026-12-${String(day).padStart(2, "0")}`, yearMonth: "2026-12", category, amount, memo: "", spender: "태형", createdBy: "u1", createdAt: day }) as Transaction;
const base = { income: 4000000, fixedLoan: 500000, fixedMaintenance: 200000, foodIngredients: 400000, foodDining: 300000, foodCafe: 100000 };

describe("📦 묶음 예산", () => {
  afterEach(() => applyCategoryConfig({}));

  it("묶음 예산이 없으면 예전과 같아요", () => {
    const b = normalizeBudget({ ...base, livingTransport: 150000, livingOther: 200000 });
    expect(groupPlanOf(b, "LIVING")).toBeNull();
    expect(variableBudgetOf(b)).toBe(1150000);
    const s = computeSummary(b, [T("livingTransport", 180000)], period);
    expect(s.projectedVariable).toBe(800000 + 180000 + 200000);
  });

  it("나머지 = 묶음 예산 − 세부 예산 · 변동지출 예산엔 묶음 예산만큼", () => {
    const b = normalizeBudget({ ...base, grp_LIVING: 500000, livingTransport: 150000, livingOther: 200000 });
    const p = groupPlanOf(b, "LIVING")!;
    expect(p.remainder).toBe(150000);
    expect(p.remainderKeys).not.toContain("livingTelecom"); // 🔁 통신비는 정기 결제만 (v3.1.104)
    expect(p.remainderKeys).toContain("livingReserve");
    expect(p.remainderKeys).not.toContain("livingEvents"); // ✉️ 경조사비는 묶음 밖
    expect(variableBudgetOf(b)).toBe(800000 + 500000);
    expect(groupBudgetTotal(b, "LIVING")).toBe(500000);
    expect(remainderPlanFor(b, "livingReserve")?.group).toBe("LIVING");
    expect(remainderPlanFor(b, "livingTransport")).toBeNull();
    const s = computeSummary(b, [], period);
    expect(s.plannedSavings).toBe(4000000 - 700000 - 1300000);
  });

  it("한 항목이 넘쳐도 묶음 안이면 예상 저축액 그대로 · 묶음을 넘으면 넘은 만큼", () => {
    const b = normalizeBudget({ ...base, grp_LIVING: 500000, livingTransport: 150000, livingOther: 200000 });
    const ok = computeSummary(b, [T("livingTransport", 180000), T("livingOther", 100000), T("livingReserve", 50000, 6)], period);
    expect(ok.projectedSavings).toBe(ok.plannedSavings);
    const p = groupPlanOf(b, "LIVING")!;
    expect(groupSpentOf(ok.usage, p)).toBe(330000);
    expect(remainderSpentOf(ok.usage, p)).toBe(50000);
    const over = computeSummary(b, [T("livingTransport", 400000), T("livingOther", 150000)], period);
    expect(over.plannedSavings - over.projectedSavings).toBe(50000);
  });

  it("세부 예산 합계가 묶음 예산보다 크면 세부 예산 합계로", () => {
    const b = normalizeBudget({ ...base, grp_LIVING: 300000, livingTransport: 150000, livingOther: 200000 });
    const p = groupPlanOf(b, "LIVING")!;
    expect(p.budget).toBe(350000);
    expect(p.remainder).toBe(0);
    expect(p.overSet).toBe(50000);
    expect(variableBudgetOf(b)).toBe(800000 + 350000);
  });

  it("✉️ 경조사비는 묶음 예산 밖 (그 달 예산 · 지출 그대로 따로)", () => {
    const b = normalizeBudget({ ...base, grp_LIVING: 500000, livingEvents: 300000 });
    expect(variableBudgetOf(b)).toBe(800000 + 500000 + 300000);
    const s = computeSummary(b, [T("livingEvents", 500000)], period);
    expect(s.plannedSavings - s.projectedSavings).toBe(200000);
    expect(s.paceBudget).toBe(800000 + 500000);
  });

  it("💰 예비비 묶음: 묶음 예산 10만 · 병원비 · 사회생활은 예비비에서 → 8만 써도 저축 그대로", () => {
    applyCategoryConfig({
      custom: [{ key: "c_hosp1", label: "병원비", group: "EXTRA" }, { key: "c_soc01", label: "사회생활", group: "EXTRA" }],
      groups: [{ key: "EXTRA", label: "예비비" }], overrides: { livingReserve: { group: "EXTRA" } }, reserveFrom: ["c_hosp1", "c_soc01"]
    });
    const b = normalizeBudget({ ...base, grp_EXTRA: 100000 });
    const p = groupPlanOf(b, "EXTRA")!;
    expect(p.units).toEqual(["livingReserve"]);
    const s = computeSummary(b, [T("c_hosp1", 50000), T("c_soc01", 30000)], period);
    expect(groupSpentOf(s.usage, p)).toBe(80000);
    expect(s.projectedSavings).toBe(s.plannedSavings);
    const s2 = computeSummary(b, [T("c_hosp1", 90000), T("c_soc01", 30000)], period);
    expect(s2.plannedSavings - s2.projectedSavings).toBe(20000);
  });

  it("'빨라요'는 세부 예산이 있는 조금씩 자주 항목만 (나머지를 쓰는 항목은 빼요)", () => {
    const b = normalizeBudget({ ...base, grp_LIVING: 500000, livingTransport: 150000 });
    const s = computeSummary(b, [T("livingOther", 300000)], period);
    expect(s.pacedBudget).toBe(800000 + 150000);
    expect(s.pacedSpent).toBe(0);
  });

  it("지난 달은 실제 쓴 돈 그대로", () => {
    const past = getPeriodInfo("2026-11", now);
    const b = normalizeBudget({ ...base, grp_LIVING: 500000 });
    const s = computeSummary(b, [{ ...T("livingOther", 100000), date: "2026-11-05", yearMonth: "2026-11" }], past);
    expect(s.projectedVariable).toBe(100000);
  });

  it("🔁 정기 결제만 항목: 묶음 나머지를 안 써요 · 계산은 저장된 값 그대로 (처음엔 통신비만)", () => {
    expect(isNoBudget("livingTelecom")).toBe(true);
    applyCategoryConfig({ custom: [{ key: "c_sub01", label: "구독료", group: "LIVING" }], noBudget: ["livingTelecom", "c_sub01"] });
    const b = normalizeBudget({ ...base, grp_LIVING: 400000, livingOther: 200000, livingTelecom: 30000 });
    const p = groupPlanOf(b, "LIVING")!;
    expect(p.units).not.toContain("c_sub01");
    expect(p.units).not.toContain("livingTelecom");
    expect(budgetOf(b, "livingTelecom")).toBe(30000); // 지난 달(11월까지) 통신비 예산이 안 바뀌게
    applyCategoryConfig({ noBudget: [] });
    expect(isNoBudget("livingTelecom")).toBe(false);
    applyCategoryConfig({ noBudget: ["livingReserve", "livingEvents"] }); // 예비비 · 경조사비는 안 돼요
    expect(isNoBudget("livingReserve") || isNoBudget("livingEvents")).toBe(false);
  });
});

// 🔔 기록 직후 알림 기준 (v3.1.105 · App.tsx에서 calc로 옮김)
import { alertFor } from "../features/budget/calc";
describe("기록 직후 알림 기준", () => {
  afterEach(() => applyCategoryConfig({}));
  it("세부 예산 있으면 그 항목 · 없으면 묶음 나머지 · 예비비에서 쓰는 항목은 예비비", () => {
    const b = normalizeBudget({ ...base, grp_LIVING: 500000, livingTransport: 150000, livingOther: 200000 });
    const u = computeSummary(b, [T("livingTransport", 100000)], period).usage;
    expect(alertFor(b, u, "livingTransport", 30000)).toContain("교통비 예산");
    expect(alertFor(b, u, "livingReserve", 130000)).toContain("생활 나머지");
    expect(alertFor(b, u, "livingReserve", 10000)).toBeNull();
    applyCategoryConfig({ custom: [{ key: "c_hosp1", label: "병원비", group: "LIVING" }], reserveFrom: ["c_hosp1"] });
    const b2 = normalizeBudget({ ...base, livingReserve: 100000 });
    expect(alertFor(b2, computeSummary(b2, [], period).usage, "c_hosp1", 90000)).toContain("예비비");
  });
});
