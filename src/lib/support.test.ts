// 📚 자기계발비 (회사 70% 지원): 내가 내는 30%만 계산에 들어가고 원래 가격도 남아요
import { describe, expect, it } from "vitest";
import { summarizeMonth } from "../data/db";
import { findDuplicate, frequentExpenses } from "../features/expenses/memo";
import { recordMsg } from "../features/feed/notifyText";
import { searchTxs } from "../features/search/calc";
import { matchTx } from "../features/expenses/filters";
import { companyShare, isSupported, myShare, netCompanyShare, paidPrice, supportUsed, SUPPORT_LIMIT } from "./support";
import { isHousehold, type Transaction } from "./types";

const book = { id: "b", date: "2026-12-23", yearMonth: "2026-12", category: "livingOther", spender: "태형", amount: 2079, fullPrice: 6930, memo: "교보문고", items: "군주론" } as Transaction;

describe("📚 자기계발비", () => {
  it("내 부담은 30% · 원 단위 반올림", () => {
    expect(myShare(6930)).toBe(2079);
    expect(myShare(100000)).toBe(30000);
    expect(myShare(15)).toBe(5); // 4.5 → 5
    for (let n = 0; n <= 200000; n += 7) expect(myShare(n)).toBe(Math.floor((n * 3 + 5) / 10));
  });
  it("회사 지원은 한 달 10만원까지 · 넘으면 내 부담", () => {
    expect(myShare(142857, SUPPORT_LIMIT)).toBe(42857); // 딱 한도
    expect(myShare(200000, SUPPORT_LIMIT)).toBe(100000);
    expect(myShare(100000, 30000)).toBe(70000);
    expect(myShare(100000, 0)).toBe(100000);
    expect(myShare(100000, -500)).toBe(100000); // 이미 한도를 넘겼어도 가격보다 더 내진 않아요
    for (let n = 0; n <= 300000; n += 997) for (const left of [0, 1, 4851, 100000]) {
      const mine = myShare(n, left);
      expect(n - mine).toBeLessThanOrEqual(left);
      expect(mine).toBeGreaterThanOrEqual(myShare(n));
      expect(mine).toBeLessThanOrEqual(n);
    }
  });
  it("그 달에 회사가 내준 합계 (다른 달 · 보통 지출 · 고치는 기록은 빼고 · 환불한 만큼 줄어요)", () => {
    const nov = { ...book, id: "n", date: "2026-11-30" };
    const lunch = { ...book, id: "l", fullPrice: undefined, company: true, amount: 13000 };
    const gym = { ...book, id: "g", amount: 30000, fullPrice: 100000 };
    const all = [book, nov, lunch, gym];
    expect(companyShare(book)).toBe(4851);
    expect(companyShare(lunch)).toBe(0);
    expect(supportUsed(all, "2026-12")).toBe(74851);
    expect(supportUsed(all, "2026-12", undefined, "g")).toBe(4851);
    expect(supportUsed(all, "2027-01")).toBe(0);
    expect(netCompanyShare(gym, new Map([["g", 30000]]))).toBe(0);
    expect(supportUsed(all, "2026-12", new Map([["g", 15000]]))).toBe(39851);
  });
  it("🏢 회사 돈 필터에도 나와요", () => {
    expect(matchTx(book, "COMPANY")).toBe(true);
    expect(matchTx({ ...book, fullPrice: undefined }, "COMPANY")).toBe(false);
  });
  it("가계부 기록이고, 합계엔 내 부담만", () => {
    expect(isHousehold(book)).toBe(true);
    expect(isSupported(book)).toBe(true);
    expect(paidPrice(book)).toBe(6930);
    expect(paidPrice({ amount: 5000 })).toBe(5000);
    expect(JSON.stringify(summarizeMonth([book]))).toContain("2079");
    expect(JSON.stringify(summarizeMonth([book]))).not.toContain("6930");
  });
  it("같은 지출 경고는 원래 가격으로 비교해요", () => {
    expect(findDuplicate([book], "2026-12-23", 6930)?.id).toBe("b");
    expect(findDuplicate([book], "2026-12-23", 2079)).toBeNull();
  });
  it("자주 쓰는 지출에 원래 가격도 (같은 금액의 보통 기록과 안 섞여요)", () => {
    const list = [book, { ...book, id: "b2" }, { ...book, id: "c", fullPrice: undefined }];
    expect(frequentExpenses(list)).toEqual([{ memo: "교보문고", amount: 2079, category: "livingOther", spender: "태형", count: 2, fullPrice: 6930 }]);
  });
  it("알림 꼬리표 · 검색 (원래 가격으로도)", () => {
    expect(recordMsg("태형", book).body).toContain("📚 자기계발비");
    expect(recordMsg("태형", book).title).toContain("2,079원");
    for (const q of ["자기계발비", "6930", "2079"]) expect(searchTxs([book], q)).toHaveLength(1);
  });
});
