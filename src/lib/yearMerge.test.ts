import { describe, expect, it } from "vitest";
import { buildYearReport, mergeYearTxs } from "../features/yearly/calc";
import { normalizeBudget } from "./categories";
import type { Transaction } from "./types";

const T = (id: string, date: string, amount: number, memo = "", extra: Partial<Transaction> = {}) =>
  ({ id, date, yearMonth: date.slice(0, 7), category: "foodDining", spender: "공동", amount, memo, createdBy: "u1", createdAt: 0, ...extra }) as Transaction;

describe("연간 결산: 오래된 달 묶음 + 최근 기록 (v3.2.155)", () => {
  it("그 해 것만 · 날짜 순서로 합쳐요 (묶음이 뒤섞여 와도)", () => {
    const old = [T("c", "2026-07-02", 1), T("a", "2026-01-05", 1), T("z", "2025-12-31", 1)];
    const recent = [T("d", "2026-08-01", 1), T("e", "2027-01-01", 1), T("b", "2026-08-01", 1)];
    expect(mergeYearTxs(2026, old, recent).map((t) => t.id)).toEqual(["a", "c", "b", "d"]);
  });
  it("오래된 달에서 최근으로 옮긴 기록은 한 번만 · 최근 것으로", () => {
    expect(mergeYearTxs(2026, [T("x", "2026-03-01", 1000)], [T("x", "2026-09-01", 2000)])).toMatchObject([{ date: "2026-09-01", amount: 2000 }]);
  });
  it("다른 해로 옮긴 기록은 옛 해에 남지 않아요", () => {
    const old = [T("x", "2026-03-01", 1000)], recent = [T("x", "2027-01-02", 1000)];
    expect(mergeYearTxs(2026, old, recent)).toEqual([]);
    expect(mergeYearTxs(2027, old, recent)).toHaveLength(1);
  });
  it("한 번에 읽었을 때와 결산이 똑같아요 (금액 · 횟수가 같은 것의 순서까지)", () => {
    const all = Array.from({ length: 120 }, (_, i) =>
      T(`t${String(i).padStart(3, "0")}`, `2026-${String(1 + Math.floor(i / 10)).padStart(2, "0")}-${String(1 + (i % 10)).padStart(2, "0")}`, 1000 * (1 + (i % 7)), `가게${i % 9}`,
        i % 11 === 0 ? { company: true } : i % 13 === 0 ? { amount: -500 } : {}));
    const old = all.filter((t) => t.date < "2026-08-01").reverse(), recent = all.filter((t) => t.date >= "2026-08-01");
    const report = (txs: Transaction[]) => buildYearReport(2026, txs, () => normalizeBudget({ income: 4_000_000, foodDining: 50_000 }), new Date("2026-12-24T10:00:00"), "2026-01-01");
    expect(report(mergeYearTxs(2026, old, recent))).toEqual(report(all));
  });
});
