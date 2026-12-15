import { afterEach, describe, expect, it } from "vitest";
import { applyCategoryConfig, CATEGORY_MAP, foodGroupLabel, GROUPS } from "./categories";
import { filterOptions } from "../features/expenses/filters";
import { countInMonth, exerciseStreak, readHabits, soberDaysInMonth, soberStreak, toggleDate } from "../features/noSpend/habits";

afterEach(() => applyCategoryConfig({}));

describe("묶음 이름 바꾸기 · 4번째 묶음 (v3.0.95)", () => {
  it("정기 소모품은 괄호 없이", () => {
    expect(CATEGORY_MAP.essentialConsumables.label).toBe("정기 소모품");
  });

  it("기본 묶음 이름을 바꾸면 목록 · 필터 · 식비 칸이 따라가요", () => {
    applyCategoryConfig({ groups: [{ key: "ESSENTIALS", label: "쇼핑" }, { key: "FOOD", label: "먹거리" }] });
    expect(GROUPS.map((g) => g.label)).toEqual(["먹거리", "생활", "쇼핑"]);
    expect(GROUPS[2]).toMatchObject({ shortLabel: "쇼핑", renamed: true });
    expect(filterOptions().find(([k]) => k === "ESSENTIALS")?.[1]).toBe("쇼핑");
    expect(foodGroupLabel()).toBe("먹거리");
    applyCategoryConfig({});
    expect(foodGroupLabel()).toBe("🍽️ 식비");
    expect(filterOptions().find(([k]) => k === "LIVING")?.[1]).toBe("🚌 생활");
  });

  it("4번째 묶음: 항목을 넣을 수 있고, 묶음이 없어지면 생활로", () => {
    applyCategoryConfig({ groups: [{ key: "EXTRA", label: "건강" }], custom: [{ key: "c_hosp1", label: "병원비", group: "EXTRA" }], overrides: { essentialClothing: { group: "EXTRA" } } });
    expect(GROUPS).toHaveLength(4);
    expect(CATEGORY_MAP.c_hosp1.group).toBe("EXTRA");
    expect(CATEGORY_MAP.essentialClothing.group).toBe("EXTRA");
    applyCategoryConfig({ custom: [{ key: "c_hosp1", label: "병원비", group: "EXTRA" }], overrides: { essentialClothing: { group: "EXTRA" } } });
    expect(GROUPS).toHaveLength(3);
    expect(CATEGORY_MAP.c_hosp1.group).toBe("LIVING");
    expect(CATEGORY_MAP.essentialClothing.group).toBe("ESSENTIALS");
  });

  it("모르는 묶음 키 · 빈 이름은 버려요 (4개를 넘지 않아요)", () => {
    applyCategoryConfig({ groups: [{ key: "NOPE" as never, label: "x" }, { key: "LIVING", label: "  " }, { key: "EXTRA", label: "아주아주긴묶음이름입니다" }] });
    expect(GROUPS).toHaveLength(4);
    expect(GROUPS[1].label).toBe("생활");
    expect(GROUPS[3].label).toBe("아주아주긴묶음이");
  });
});

describe("💪 운동 · 🍺 금주 챌린지", () => {
  const today = "2026-12-15";
  it("서버 값 정리 · 넣고 빼기", () => {
    expect(readHabits({ exercise: ["2026-12-01", 3, "bad"], drinkStart: "x" })).toEqual({ exercise: ["2026-12-01"], drink: [] });
    expect(toggleDate(["2026-12-03"], "2026-12-01")).toEqual(["2026-12-01", "2026-12-03"]);
    expect(toggleDate(["2026-12-01", "2026-12-03"], "2026-12-01")).toEqual(["2026-12-03"]);
  });

  it("운동 연속: 오늘 안 했으면 어제까지", () => {
    expect(exerciseStreak(["2026-12-13", "2026-12-14", "2026-12-15"], today)).toEqual({ days: 3, untilToday: true });
    expect(exerciseStreak(["2026-12-13", "2026-12-14"], today)).toEqual({ days: 2, untilToday: false });
    expect(exerciseStreak(["2026-12-12"], today)).toEqual({ days: 0, untilToday: false });
    expect(countInMonth(["2026-11-30", "2026-12-01", "2026-12-14", "2026-12-20"], { key: "2026-12" }, today)).toBe(2);
  });

  it("금주: 시작일부터 마신 날만 빼고", () => {
    expect(soberStreak([], undefined, today)).toBe(0);
    expect(soberStreak([], "2026-12-10", today)).toBe(6);
    expect(soberStreak(["2026-12-12"], "2026-12-10", today)).toBe(3);
    expect(soberStreak(["2026-12-15"], "2026-12-10", today)).toBe(0);
    expect(soberDaysInMonth(["2026-12-12"], "2026-12-10", { key: "2026-12", dim: 31 }, today)).toBe(5);
    expect(soberDaysInMonth([], "2026-11-20", { key: "2026-11", dim: 30 }, today)).toBe(11);
  });
});

import { categoryColor, defaultCategoryColor, isReserveMember, RESERVE_KEY, ZERO_BUDGET } from "./categories";
import { parseColor, hsvToRgb, rgbToHsv, toHex } from "../ui/ColorPicker";
import { computeSummary, reserveSpentOf, sumByCategory } from "../features/budget/calc";
import { getPeriodInfo } from "./dates";
import type { Transaction } from "./types";

describe("🎨 항목 색 (v3.0.96)", () => {
  it("#코드 · RGB 둘 다 읽어요", () => {
    expect(parseColor("#3182f6")).toBe("#3182F6");
    expect(parseColor("3182F6")).toBe("#3182F6");
    expect(parseColor("#38f")).toBe("#3388FF");
    expect(parseColor("rgb(49, 130, 246)")).toBe("#3182F6");
    expect(parseColor("49,130,246")).toBe("#3182F6");
    expect(parseColor("49 130 246")).toBe("#3182F6");
    expect(parseColor("300,0,0")).toBeNull();
    expect(parseColor("파랑")).toBeNull();
  });
  it("색 원 계산 (HSV ↔ RGB)", () => {
    expect(toHex(hsvToRgb(0, 1, 1))).toBe("#FF0000");
    expect(toHex(hsvToRgb(120, 1, 1))).toBe("#00FF00");
    expect(toHex(hsvToRgb(0, 0, 1))).toBe("#FFFFFF");
    const [h, s, v] = rgbToHsv([49, 130, 246]);
    expect(toHex(hsvToRgb(h, s, v))).toBe("#3182F6");
  });
  it("고른 색이 있으면 그 색, 없으면 자리 색 (직접 추가한 항목 색은 예비비가 생겨도 그대로)", () => {
    applyCategoryConfig({ custom: [{ key: "c_aaa1", label: "병원비", group: "LIVING" }, { key: "c_bbb1", label: "도서", group: "LIVING", color: "#123abc" }], overrides: { foodCafe: { color: "#00ff00" } } });
    expect(defaultCategoryColor("foodIngredients")).toBe("#3182F6");
    expect(categoryColor("foodCafe")).toBe("#00FF00");
    expect(categoryColor("c_aaa1")).toBe("#A3E635"); // 예전처럼 10번째 자리
    expect(categoryColor("c_bbb1")).toBe("#123ABC");
    applyCategoryConfig({ overrides: { foodCafe: { color: "red" } } });
    expect(categoryColor("foodCafe")).toBe("#FFB331");
  });
});

describe("💰 예비비 (v3.0.96)", () => {
  const ym = "2026-12";
  const period = getPeriodInfo(ym, new Date(2026, 11, 15));
  const tx = (id: string, category: string, amount: number): Transaction => ({ id, date: `${ym}-10`, yearMonth: ym, category, amount });
  const budget = { ...ZERO_BUDGET, income: 3000000, foodIngredients: 300000, livingReserve: 100000 };

  it("예비비에서 쓰는 항목만 (예비비 자신 · 경조사비 · 모르는 항목은 빼요)", () => {
    applyCategoryConfig({ custom: [{ key: "c_hosp1", label: "병원비", group: "LIVING" }], reserveFrom: ["c_hosp1", RESERVE_KEY, "livingEvents", "c_nope1"] });
    expect(isReserveMember("c_hosp1")).toBe(true);
    expect(isReserveMember(RESERVE_KEY)).toBe(false);
    expect(isReserveMember("livingEvents")).toBe(false);
  });

  it("병원비 8만원은 예비비 10만원 안이라 예상 저축액이 그대로", () => {
    applyCategoryConfig({ custom: [{ key: "c_hosp1", label: "병원비", group: "LIVING" }], reserveFrom: ["c_hosp1"] });
    const s = computeSummary(budget, [tx("a", "c_hosp1", 80000), tx("b", "foodIngredients", 100000)], period);
    expect(reserveSpentOf(sumByCategory([tx("a", "c_hosp1", 80000)]))).toBe(80000);
    expect(s.projectedVariable).toBe(400000); // 식재료 30만 + 예비비 10만
    expect(s.gap).toBe(0);
    // 넘으면 넘은 만큼만 저축이 줄어요
    const over = computeSummary(budget, [tx("a", "c_hosp1", 150000)], period);
    expect(over.gap).toBe(-50000);
  });

  it("예비비에서 안 쓰면 예전처럼 그대로 저축이 줄어요 · 가용 예산엔 둘 다 들어가요", () => {
    applyCategoryConfig({ custom: [{ key: "c_hosp1", label: "병원비", group: "LIVING" }] });
    const s = computeSummary(budget, [tx("a", "c_hosp1", 80000)], period);
    expect(s.gap).toBe(-80000);
    expect(s.paceBudget).toBe(400000);
    expect(s.paceSpent).toBe(80000);
  });
});
