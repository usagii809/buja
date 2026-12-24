import { describe, expect, it } from "vitest";
import { findDuplicate, frequentExpenses } from "../features/expenses/memo";
import { mergeParts } from "../features/expenses/split";
import { splitMsg } from "../features/feed/notifyText";
import type { Transaction } from "./types";

const tx = (id: string, category: string, amount: number, o: Partial<Transaction> = {}) => ({ id, date: "2026-12-24", yearMonth: "2026-12", category, amount, memo: "이마트", spender: "공동", createdAt: 1, ...o }) as Transaction;

describe("🧾 항목 나눠 적기", () => {
  it("같은 항목은 합치고 0원 · 안 고른 줄은 빼요", () => {
    expect(mergeParts([{ category: "a", amount: 50000 }, { category: "b", amount: 30000 }, { category: "a", amount: 2000 }, { category: "c", amount: 0 }, { category: "", amount: 0 }]))
      .toEqual([{ category: "a", amount: 52000 }, { category: "b", amount: 30000 }]);
    expect(mergeParts([{ category: "a", amount: 0 }, { category: "b", amount: 30000 }])).toEqual([{ category: "b", amount: 30000 }]);
  });
  it("합친 금액으로도 '같은 지출' 경고 · 조각 금액으로도", () => {
    const list = [tx("1", "foodIngredients", 50000, { splitId: "s" }), tx("2", "essentialConsumables", 32000, { splitId: "s" })];
    expect(findDuplicate(list, "2026-12-24", 82000)).toMatchObject({ memo: "이마트", amount: 82000 });
    expect(findDuplicate(list, "2026-12-24", 50000)?.id).toBe("1");
    expect(findDuplicate(list, "2026-12-23", 82000)).toBeNull();
  });
  it("자주 쓰는 지출엔 조각이 안 나와요", () => {
    expect(frequentExpenses([tx("1", "foodIngredients", 5000, { splitId: "s" }), tx("2", "foodIngredients", 5000, { splitId: "t" })])).toEqual([]);
  });
  it("알림은 전체 금액 + 항목별", () => {
    const parts = [{ category: "foodIngredients", amount: 50000 }, { category: "essentialConsumables", amount: 32000 }];
    expect(splitMsg("경은", { amount: 82000, category: "foodIngredients", memo: "이마트", spender: "경은" }, parts)).toMatchObject({ kind: "record", title: "💳 경은 님이 이마트에서 82,000원 썼어요", body: "식재료 50,000원 · 정기 소모품 32,000원" });
    expect(splitMsg("경은", { amount: 82000, category: "foodIngredients", memo: "이마트", spender: "공동" }, parts).body).toBe("이마트 82,000원 · 식재료 50,000원 · 정기 소모품 32,000원");
  });
});
