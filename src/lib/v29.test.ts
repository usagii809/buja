// v2.9: 🔁 정기 결제는 고정지출 (2026년 12월부터) · 💐 경조사비는 변동지출 항목
import { describe, expect, it } from "vitest";
import { budgetPatchV29, summarizeMonth } from "../data/db";
import { compareWithPrev, computeAllowance, computeSummary } from "../features/budget/calc";
import { recurringForMonth } from "../features/recurring/calc";
import { buildMonthBars } from "../features/trend/calc";
import { buildYearReport } from "../features/yearly/calc";
import { CATEGORY_MAP, fixedTotalOf, FIXED_FIELDS, normalizeBudget, plannedSavingsOf, ZERO_BUDGET } from "./categories";
import { getPeriodInfo } from "./dates";
import type { RecurringRule, Transaction } from "./types";

const tx = (date: string, category: string, amount: number, extra: Partial<Transaction> = {}): Transaction =>
  ({ id: `${date}-${category}-${amount}-${extra.memo || ""}`, date, yearMonth: date.slice(0, 7), category, amount, spender: "공동", ...extra }) as Transaction;

const phone: RecurringRule = { id: "r1", memo: "휴대폰 요금", amount: 55000, day: 15, category: "livingTelecom", spender: "공동", postedMonths: ["2026-11"] };
const netflix: RecurringRule = { id: "r2", memo: "넷플릭스", amount: 17000, day: 5, category: "livingOther", spender: "공동", postedMonths: ["2026-11", "2026-12"] };
const budget = { ...ZERO_BUDGET, income: 4000000, fixedLoan: 1000000, foodIngredients: 400000, livingTelecom: 0, livingOther: 100000 };

describe("🔁 정기 결제 = 고정지출", () => {
  const dec = getPeriodInfo("2026-12", new Date(2026, 11, 14));
  const decTxs = [
    tx("2026-12-05", "livingOther", 17000, { memo: "넷플릭스", auto: true, recurringId: "r2" }),
    tx("2026-12-10", "foodIngredients", 50000, { memo: "이마트" })
  ];
  const rec = recurringForMonth(dec, [phone, netflix], decTxs);

  it("이번 달: 이미 나간 것 + 아직 안 나간 것", () => {
    expect(rec.pending).toBe(55000);
    expect(rec.total).toBe(72000);
    expect(rec.items.map((i) => [i.label, i.category, i.posted])).toEqual([["넷플릭스", "livingOther", true], ["휴대폰 요금", "livingTelecom", false]]);
  });

  it("고정지출에 더하고, 변동지출 · 가용 예산에선 빼요", () => {
    const s = computeSummary(budget, decTxs, dec, rec.pending);
    expect(s.fixedBudget).toBe(1000000);
    expect(s.recurring).toBe(72000);
    expect(s.fixedTotal).toBe(1072000);
    expect(s.totalVariableSpent).toBe(50000);
    expect(s.usage.livingOther).toBe(0);
    // 넷플릭스 날(5일)에도 하루 가용 예산이 출렁이지 않아요
    const day5 = computeAllowance(s.totalVariableBudget, decTxs, getPeriodInfo("2026-12", new Date(2026, 11, 5)), "day");
    expect(day5.spent).toBe(0);
  });

  it("11월까지는 예전 계산 그대로 (변동지출)", () => {
    const nov = getPeriodInfo("2026-11", new Date(2026, 11, 14));
    const s = computeSummary(budget, [tx("2026-11-15", "livingTelecom", 55000, { auto: true })], nov, 99999);
    expect(s.recurring).toBe(0);
    expect(s.usage.livingTelecom).toBe(55000);
    expect(recurringForMonth(nov, [phone], []).total).toBe(0);
  });

  it("끝난 달은 기록된 것만, 다음 달은 규칙 전부", () => {
    expect(recurringForMonth(getPeriodInfo("2026-12", new Date(2027, 0, 3)), [phone, netflix], decTxs).total).toBe(17000);
    expect(recurringForMonth(getPeriodInfo("2027-01", new Date(2026, 11, 14)), [phone, netflix], []).total).toBe(72000);
  });

  it("지난달 비교 · 지출 흐름은 지난달 정기 결제도 빼고 같은 기준으로", () => {
    const s = computeSummary(budget, decTxs, dec, rec.pending);
    const prev = [tx("2026-11-15", "livingTelecom", 55000, { auto: true }), tx("2026-11-10", "foodIngredients", 40000)];
    const cmp = compareWithPrev(s.usage, prev, dec)!;
    expect(cmp.prev.livingTelecom).toBe(0);
    expect(cmp.prev.foodIngredients).toBe(40000);
    const bars = buildMonthBars("2026-12", 2, prev, decTxs, "2026-12");
    expect(bars.map((b) => b.total)).toEqual([40000, 50000]);
  });

  it("연간 결산: 12월 정기 결제는 고정지출 쪽 (저축은 그대로)", () => {
    const all = [...decTxs, tx("2026-11-15", "livingTelecom", 55000, { auto: true })];
    const r = buildYearReport(2026, all, () => budget, new Date(2027, 0, 3));
    expect(r.months[11].spent).toBe(50000);
    expect(r.months[10].spent).toBe(55000);
    expect(r.months[11].saved).toBe(4000000 - 1000000 - 17000 - 50000);
  });

  it("요약 문서엔 정기 결제 표시가 남아서 다시 나눌 수 있어요", () => {
    const rows = summarizeMonth(decTxs);
    expect(Object.keys(rows).some((k) => k.endsWith("|1"))).toBe(true);
  });
});

describe("💐 경조사비 = 변동지출 항목", () => {
  it("기본 항목 · 생활 묶음 · 한 번에 나가는 항목", () => {
    expect(CATEGORY_MAP.livingEvents).toMatchObject({ label: "경조사비", group: "LIVING", paced: false });
    expect(FIXED_FIELDS.map(([k]) => k)).not.toContain("fixedEvents");
  });
  it("예전 달 예산의 고정지출 경조사비는 계산에 그대로", () => {
    const old = normalizeBudget({ income: 3000000, fixedEvents: 220000 });
    expect(fixedTotalOf(old)).toBe(220000);
  });
});

describe("📦 v2.9 예산 옮기기", () => {
  it("고정지출 경조사비 비우기 · 통신비 예산은 비우기 · 다른 항목은 정기 결제만큼 줄이기 (0 아래로 안 내려가요)", () => {
    const before = { income: 4500000, fixedLoan: 1500000, fixedEvents: 220000, livingTelecom: 150000, livingOther: 10000, foodIngredients: 650000 };
    const patch = budgetPatchV29(before, { livingTelecom: 55000, livingOther: 17000, foodCafe: 9000 });
    // 통신비는 예산 없이 정기 결제만 (12/14 태형) → 15만원이던 예산을 비워요
    // v3.0.90: 경조사비는 예산 없이 (변동지출로 옮기지 않고 고정지출에서 비우기만)
    expect(patch).toEqual({ v29: true, fixedEvents: 0, livingTelecom: 0, livingOther: 0 });
    const after = normalizeBudget({ ...before, ...patch });
    // 계획 저축: 경조사비 22만원(이제 예산 없이) + 통신비 예산 중 정기 결제(5.5만)를 넘던 9.5만원만큼 늘고,
    // 기타 생활은 예산 1만원뿐이라 넷플릭스 1.7만원 중 7천원만큼 줄어요
    expect(plannedSavingsOf(after) - 72000).toBe(plannedSavingsOf(normalizeBudget(before)) + 220000 + (150000 - 55000) - (17000 - 10000));
  });
});
