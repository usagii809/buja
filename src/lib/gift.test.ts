// 🎁 쿠폰·상품권으로 산 기록: 기록은 남기고, 예산 · 저축 · 무지출 · 요약 계산에서는 빠져요
import { describe, expect, it } from "vitest";
import { summarizeMonth } from "../data/db";
import { computeSummary } from "../features/budget/calc";
import { matchTx } from "../features/expenses/filters";
import { frequentExpenses } from "../features/expenses/memo";
import { recordMsg } from "../features/feed/notifyText";
import { spentByDate } from "../features/noSpend/calc";
import { searchTxs, summarizeSearch } from "../features/search/calc";
import { buildYearReport } from "../features/yearly/calc";
import { ZERO_BUDGET } from "./categories";
import { getPeriodInfo } from "./dates";
import { isGift, isHousehold, type Transaction } from "./types";

const tx = (date: string, category: string, amount: number, extra: Partial<Transaction> = {}): Transaction =>
  ({ id: `${date}-${category}-${amount}-${extra.memo || ""}`, date, yearMonth: date.slice(0, 7), category, amount, spender: "공동", ...extra }) as Transaction;

const coffee = tx("2026-12-10", "foodCafe", 13500, { memo: "스타벅스", items: "기프티콘", gift: true });
const mart = tx("2026-12-10", "foodIngredients", 52000, { memo: "이마트" });
const lunch = tx("2026-12-11", "foodDining", 12000, { memo: "김밥천국", spender: "태형", company: true });
const all = [coffee, mart, lunch];

describe("🎁 쿠폰·상품권", () => {
  it("가계부 기록이 아니에요 (회사 돈이 같이 켜져 있으면 회사 돈으로)", () => {
    expect(isHousehold(coffee)).toBe(false);
    expect(isGift(coffee)).toBe(true);
    expect(isGift({ gift: true, company: true })).toBe(false);
    expect(isHousehold(mart)).toBe(true);
  });

  it("예산 · 저축 계산에서 빠져요", () => {
    const budget = { ...ZERO_BUDGET, income: 3000000, foodCafe: 100000, foodIngredients: 400000 };
    const s = computeSummary(budget, all.filter(isHousehold), getPeriodInfo("2026-12", new Date(2026, 11, 14)));
    expect(s.usage.foodCafe).toBe(0);
    expect(s.totalVariableSpent).toBe(52000);
  });

  it("상품권으로만 산 날은 무지출이에요", () => {
    const map = spentByDate([coffee].filter(isHousehold));
    expect(map["2026-12-10"] || 0).toBe(0);
  });

  it("필터: 상품권만 · 식비 묶음엔 안 섞여요", () => {
    expect(all.filter((t) => matchTx(t, "GIFT"))).toEqual([coffee]);
    expect(all.filter((t) => matchTx(t, "FOOD"))).toEqual([mart]);
    expect(all.filter((t) => matchTx(t, "공동"))).toEqual([coffee, mart]);
  });

  it("전체 검색: '상품권' · '기프티콘'으로 찾고, 합계는 따로", () => {
    expect(searchTxs(all, "상품권")).toEqual([coffee]);
    expect(searchTxs(all, "", { year: "ALL", spender: "ALL", kind: "GIFT" })).toEqual([coffee]);
    expect(searchTxs(all, "", { year: "ALL", spender: "ALL", kind: "HOUSEHOLD" })).toEqual([mart]);
    const s = summarizeSearch(all);
    expect(s).toMatchObject({ household: 52000, company: 12000, gift: 13500 });
    expect(s.months[0].total).toBe(52000);
  });

  it("오래된 달 요약에 안 들어가요", () => {
    const rows = summarizeMonth(all);
    expect(Object.values(rows).reduce((a, b) => a + b, 0)).toBe(52000);
  });

  it("연간 결산: 상품권은 따로 세요", () => {
    const r = buildYearReport(2026, all, () => ZERO_BUDGET, new Date(2026, 11, 14));
    expect(r.total).toBe(52000);
    expect(r.gift).toEqual({ count: 1, total: 13500 });
  });

  it("자주 쓰는 지출엔 안 나와요", () => {
    expect(frequentExpenses([coffee, { ...coffee, id: "2" }])).toEqual([]);
  });

  it("알림에 🎁 상품권 표시", () => {
    expect(recordMsg("경은", coffee).body).toContain("🎁 상품권");
  });
});
