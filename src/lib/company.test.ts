// 🏢 회사 지원(통신비 등) · 회사에서 받을 돈 (v3.7.202)
import { describe, expect, it } from "vitest";
import { parseBackup } from "../data/db";
import { extraPick, extraSpentOf } from "../features/budget/calc";
import { cardView } from "../features/cards/benefits";
import { cardPaid } from "../features/cards/calc";
import { recordMsg } from "../features/feed/notifyText";
import { companyLine, companyMonths, companyPick } from "../features/company/calc";
import { matchTx } from "../features/expenses/filters";
import { findDuplicate, frequentExpenses } from "../features/expenses/memo";
import { recurringForMonth, rulesTotal } from "../features/recurring/calc";
import { searchTxs } from "../features/search/calc";
import { companyShare, isHelped, isSupported, netCompanyShare, paidPrice, splitBill, supportUsed } from "./support";
import { isHousehold, type PayCard, type RecurringRule, type Transaction } from "./types";

const tx = (o: Partial<Transaction>): Transaction => ({ id: "t", date: "2027-01-08", yearMonth: "2027-01", category: "livingTelecom", spender: "태형", amount: 0, ...o });
// 요금 97,480원 중 회사 70,000원 · 내 부담 27,480원
const phone = tx({ id: "p", amount: 27480, companyPaid: 70000, memo: "LGU+", auto: true, recurringId: "r1", card: "c" });
const book = tx({ id: "b", category: "livingOther", amount: 30000, fullPrice: 100000, memo: "서점" });
const meal = tx({ id: "m", category: "foodDining", amount: 15000, company: true, memo: "야근 식사" });

describe("🏢 회사 지원", () => {
  it("전체 요금 = 내 부담 + 회사 · 지원이 더 크면 요금만큼만", () => {
    expect(splitBill(97480, 70000)).toEqual({ amount: 27480, companyPaid: 70000 });
    expect(splitBill(65000, 70000)).toEqual({ amount: 0, companyPaid: 65000 });
    expect(splitBill(97480, 0)).toEqual({ amount: 97480, companyPaid: 0 });
    expect(splitBill(0, 70000)).toEqual({ amount: 0, companyPaid: 0 });
    for (const [b, h] of [[1, 1], [70001, 70000], [123456, 999]]) { const s = splitBill(b, h); expect(s.amount + s.companyPaid).toBe(b); }
    expect([paidPrice(phone), companyShare(phone), isHelped(phone), isSupported(phone)]).toEqual([97480, 70000, true, false]);
    expect([paidPrice(meal), companyShare(meal), isHelped(meal)]).toEqual([15000, 0, false]);
    expect([paidPrice(book), companyShare(book), isHelped(book)]).toEqual([100000, 70000, false]);
  });
  it("자기계발비 한도에는 안 들어가요", () => {
    expect(supportUsed([phone, book], "2027-01")).toBe(70000);
    expect(supportUsed([phone], "2027-01")).toBe(0);
  });
  it("카드 실적은 전체 요금 · 환불은 비율만큼", () => {
    expect(cardPaid(phone)).toBe(97480);
    const back = tx({ id: "rf", amount: -27480, refundOf: "p" });
    const byId = new Map([["p", phone], ["rf", back]]);
    expect(cardPaid(back, byId)).toBe(-97480);
    expect(netCompanyShare(phone, new Map([["p", 27480]]))).toBe(0);
    expect(cardPaid(tx({ amount: 0, companyPaid: 65000 }))).toBe(65000);
  });
  it("회사가 다 내줘서 0원이어도 카드 혜택은 결제로 세요", () => {
    const card = { id: "c", name: "신한", owner: "태형", kind: "shinhan-discount-plan-plus", fee: 0, feeMonth: 0, feeDay: 0, monthlyGoal: 800000, yearlyGoal: 0, createdAt: 1, answers: { phone: true }, months: { "2027-01": { met: 800000 } } } as PayCard;
    const off = (amount: number, companyPaid: number) => {
      const t = tx({ id: "q", date: "2027-02-08", yearMonth: "2027-02", memo: "LGU+ 통신비", auto: true, card: "c", amount, companyPaid });
      const v = cardView(card, "2027-02", [t], new Map([["q", t]]), true);
      return [v.spent, JSON.stringify(v.limits.map((l) => l.hits.map((h) => h.off)))];
    };
    expect(off(0, 65000)).toEqual(off(65000, 0));
    expect(off(0, 65000)[1]).toContain("5000");
  });
  it("가계부엔 내 부담만 · 전체 지출엔 회사 몫을 따로", () => {
    expect(isHousehold(phone)).toBe(true);
    expect(extraSpentOf([phone, book, meal])).toEqual({ company: 15000, gift: 0, support: 70000, help: 70000, total: 155000 });
    expect(extraPick("livingTelecom")(phone)).toBe(true);
    expect(matchTx(phone, "COMPANY")).toBe(true);
    expect(searchTxs([phone, meal], "97480").map((t) => t.id)).toEqual(["p"]);
    expect(findDuplicate([phone], "2027-01-08", 97480)?.id).toBe("p");
    expect(frequentExpenses([{ ...phone, auto: false }, { ...phone, id: "p2", auto: false }])).toEqual([]);
  });
  it("정기 결제 합계 · 예정 금액은 내 부담", () => {
    const rule: RecurringRule = { id: "r1", memo: "LGU+", amount: 27480, companyPaid: 70000, day: 8, category: "livingTelecom", spender: "태형", postedMonths: [] };
    expect(rulesTotal([rule])).toBe(27480);
    expect(recurringForMonth({ key: "2027-01", state: "current" }, [rule], [])).toMatchObject({ pending: 27480, pendingHelp: 70000, total: 27480 });
    expect(recurringForMonth({ key: "2027-01", state: "current" }, [rule], [phone])).toMatchObject({ pending: 0, pendingHelp: 0, total: 27480 });
    // 전체 지출의 회사 몫은 나가기 전 · 후가 같아요
    expect(extraSpentOf([], undefined, 70000).total).toBe(extraSpentOf([phone]).total);
  });
  it("이번 주 보기 · 알림", () => {
    expect(extraPick("livingTelecom", { from: 4, to: 10 })(phone)).toBe(false);
    expect(extraPick("livingTelecom", { from: 4, to: 10 })({ ...phone, auto: false })).toBe(true);
    expect(recordMsg("태형", { ...phone, amount: 0, companyPaid: 65000 })).toMatchObject({ title: "💳 태형 님이 LGU+에서 65,000원 썼어요", body: "통신비 · 🏢 회사 지원" });
  });
  it("백업: 내 부담이 0원인 기록도 남아요", () => {
    const b = parseBackup({ transactions: [{ date: "2027-01-08", amount: 0, companyPaid: 65000 }, { date: "2027-01-08", amount: 0 }] });
    expect(b.transactions).toHaveLength(1);
  });
});

describe("🏢 회사에서 받을 돈", () => {
  const jan = [phone, book, meal];
  const feb = jan.map((t) => ({ ...t, id: `${t.id}2`, date: "2027-02-08", yearMonth: "2027-02" }));
  it("회사 돈 + 통신비 지원 + 자기계발비 지원 · 다음 달 10일", () => {
    const [m] = companyMonths(jan, "2027-02", "2026-10-01");
    expect(m).toEqual({ ym: "2027-01", parts: { company: 15000, help: 70000, support: 70000 }, total: 155000, due: "2027-02-10", got: "", ended: true });
  });
  it("태형 것만 · 2027년 1월부터 · 덜 받은 달은 빼요", () => {
    expect(companyMonths([{ ...meal, spender: "경은" }], "2027-01", "2026-10-01")).toEqual([]);
    expect(companyMonths([{ ...meal, date: "2026-12-30" }], "2027-01", "2026-09-01")).toEqual([]);
    expect(companyMonths(jan, "2027-02", "2027-01-15")).toEqual([]);
    expect(companyPick("2027-01", "company")(phone)).toBe(false);
    expect(companyMonths([{ ...meal, date: "2027-12-05" }], "2028-01", "2027-09-01")[0]).toMatchObject({ ym: "2027-12", due: "2028-01-10" });
  });
  it("홈 줄: 안 받은 지난 달 먼저, 다 받았으면 이번 달", () => {
    const all = [...jan, ...feb];
    expect(companyLine(companyMonths(jan, "2027-01", "2026-10-01"))).toEqual({ label: "1월분", total: 155000 });
    expect(companyLine(companyMonths(all, "2027-02", "2026-10-01"))).toEqual({ label: "1월분", total: 155000 });
    expect(companyLine(companyMonths(all, "2027-02", "2026-10-01", { "2027-01": "2027-02-10" }))).toEqual({ label: "2월분", total: 155000 });
    expect(companyLine(companyMonths(all, "2027-02", "2026-10-01", { "2027-01": "" }))).toEqual({ label: "1월분", total: 155000 });
    expect(companyLine(companyMonths(all, "2027-03", "2026-11-01"))).toEqual({ label: "1 · 2월분", total: 310000 });
    expect(companyLine([])).toBeNull();
  });
});
