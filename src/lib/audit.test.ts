// v3.2.150 점검에서 찾은 것들이 다시 안 생기게
import { describe, expect, it } from "vitest";
import { parseBackup } from "../data/db";
import { goalEta } from "../features/goals/calc";
import { dueRecurring } from "../features/recurring/calc";
import { buildYearReport } from "../features/yearly/calc";
import { ZERO_BUDGET, type Budget } from "./categories";
import type { Goal, Transaction } from "./types";

const at = (d: string) => new Date(`${d}T12:00:00`).getTime();

describe("🔁 못 남긴 지난 달 정기 결제", () => {
  const rule = { day: 31, createdAt: at("2026-12-01"), postedMonths: [] as string[] };
  it("말일 결제: 31일에 아무도 안 열고 1일에 열면 지난 달 것을 지난 달 날짜로", () => {
    expect(dueRecurring(rule, "2027-01-01")).toEqual([{ ym: "2026-12", date: "2026-12-31" }]);
  });
  it("이미 남긴 달 · 날짜 전 · 그때 없던 규칙은 안 남겨요", () => {
    expect(dueRecurring({ ...rule, postedMonths: ["2026-12"] }, "2027-01-01")).toEqual([]);
    expect(dueRecurring(rule, "2026-12-30")).toEqual([]);
    expect(dueRecurring({ day: 5, createdAt: at("2027-01-10"), postedMonths: ["2027-01"] }, "2027-01-20")).toEqual([]);
    expect(dueRecurring({ day: 5, postedMonths: [] }, "2027-01-03")).toEqual([]); // 만든 날을 모르면 지난 달은 안 건드려요
  });
  it("정기 결제가 고정지출이 되기 전(11월까지)은 그대로", () => {
    expect(dueRecurring({ day: 10, createdAt: at("2026-09-01"), postedMonths: [] }, "2026-12-24")).toEqual([{ ym: "2026-12", date: "2026-12-10" }]);
  });
  it("두 달을 비웠으면 오래된 달부터 · 이번 달 것까지", () => {
    expect(dueRecurring({ day: 15, createdAt: at("2026-12-01"), postedMonths: ["2026-12"] }, "2027-03-20").map((x) => x.date))
      .toEqual(["2027-01-15", "2027-02-15", "2027-03-15"]);
  });
});

describe("저축 목표 달성 달", () => {
  it("31일에 봐도 짧은 달을 건너뛰지 않아요", () => {
    const g = { id: "g", name: "여행", emoji: "", target: 200000, saved: 0, monthly: 100000 } as Goal;
    expect(goalEta(g, 0, new Date(2026, 11, 31))).toContain("2027년 2월");
    expect(goalEta(g, 0, new Date(2026, 11, 1))).toContain("2027년 2월");
  });
});

describe("백업", () => {
  it("💵 들어온 돈도 불러와요 · 잘못된 건 버려요", () => {
    const p = parseBackup({ inflows: [{ id: "a", date: "2026-12-20", amount: 100, who: "태형" }, { id: "b", amount: 5 }, { id: "c", date: "2026-12-20", amount: 0 }] });
    expect(p.inflows.map((x) => x.id)).toEqual(["a"]);
    expect(parseBackup({}).inflows).toEqual([]);
  });
  it("예산을 이미 옮긴 백업인지", () => {
    expect(parseBackup({ budgetV29: true }).budgetV29).toBe(true);
    expect(parseBackup({ exportedAt: "2026-12-20T00:00:00Z" }).budgetV29).toBe(true);
    expect(parseBackup({ exportedAt: "2026-12-01T00:00:00Z" }).budgetV29).toBe(false);
  });
});

describe("연간 결산: 예산 지킨 달", () => {
  const b: Budget = { ...ZERO_BUDGET, income: 1000000, livingOther: 100000 };
  const tx = { id: "t", date: "2026-10-05", yearMonth: "2026-10", category: "livingOther", spender: "공동", amount: 150000 } as Transaction;
  it("들어온 돈만큼 더 쓴 건 지킨 달", () => {
    const now = new Date(2026, 11, 24);
    expect(buildYearReport(2026, [tx], () => b, now, null, []).budgetKept).toEqual({ kept: 0, of: 1 });
    expect(buildYearReport(2026, [tx], () => b, now, null, [], (ym) => (ym === "2026-10" ? 60000 : 0)).budgetKept).toEqual({ kept: 1, of: 1 });
  });
});
