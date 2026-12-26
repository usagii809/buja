// 🎟️ 바우처 · 할인: 낸 돈만 계산에 들어가고 원래 가격은 표시 · 검색 · 같은 지출 경고에만 써요
import { describe, expect, it } from "vitest";
import { summarizeMonth } from "../data/db";
import { findDuplicate, frequentExpenses } from "../features/expenses/memo";
import { searchTxs } from "../features/search/calc";
import { isDiscounted } from "./discount";
import { paidPrice } from "./support";
import { isHousehold, type Transaction } from "./types";

const buffet = { id: "v", date: "2026-12-26", yearMonth: "2026-12", category: "foodDining", spender: "태형", amount: 48000, listPrice: 448000, memo: "호텔 뷔페", items: "크리스마스 디너" } as Transaction;

describe("🎟️ 바우처 · 할인", () => {
  it("가계부 기록이고, 합계엔 낸 돈만", () => {
    expect(isHousehold(buffet)).toBe(true);
    expect(isDiscounted(buffet)).toBe(true);
    expect(isDiscounted({})).toBe(false);
    expect(paidPrice(buffet)).toBe(48000);
    expect(JSON.stringify(summarizeMonth([buffet]))).toContain("48000");
    expect(JSON.stringify(summarizeMonth([buffet]))).not.toContain("448000");
  });
  it("같은 지출 경고는 낸 돈 · 원래 가격 둘 다", () => {
    expect(findDuplicate([buffet], "2026-12-26", 48000)?.id).toBe("v");
    expect(findDuplicate([buffet], "2026-12-26", 448000)?.id).toBe("v");
    expect(findDuplicate([buffet], "2026-12-26", 400000)).toBeNull();
  });
  it("자주 쓰는 지출은 보통 기록과 안 섞여요", () => {
    const list = [buffet, { ...buffet, id: "v2" }, { ...buffet, id: "n", listPrice: undefined }];
    expect(frequentExpenses(list)).toEqual([{ memo: "호텔 뷔페", amount: 48000, category: "foodDining", spender: "태형", count: 2, listPrice: 448000 }]);
  });
  it("검색: 바우처 · 할인 · 원래 가격 · 낸 돈", () => {
    for (const q of ["바우처", "할인", "448000", "48000"]) expect(searchTxs([buffet], q)).toHaveLength(1);
    expect(searchTxs([{ ...buffet, listPrice: undefined }], "바우처")).toHaveLength(0);
  });
});
