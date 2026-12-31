import { describe, expect, it } from "vitest";
import { cardIdOf, cardPaid, cardTotal, dueFees, earliestYearStart, feeDays, lastCardFor, sortCards, txsBetween, yearStartOf, yearWord } from "../features/cards/calc";
import type { PayCard, Transaction } from "./types";

const card = (o: Partial<PayCard>): PayCard => ({ id: "a", name: "A", owner: "태형", fee: 0, feeMonth: 0, feeDay: 0, monthlyGoal: 0, yearlyGoal: 0, ...o });
const tx = (o: Partial<Transaction>): Transaction => ({ id: "t", date: "2027-01-05", yearMonth: "2027-01", category: "foodDining", amount: 10000, card: "a", ...o });
const byId = (l: Transaction[]) => new Map(l.map((t) => [t.id, t]));

describe("💳 카드 실적", () => {
  it("회사 돈 · 자기계발비 정가는 넣고, 상품권 · 다른 카드 · 카드 모름은 빼요", () => {
    const list = [
      tx({ id: "1", amount: 10000 }), tx({ id: "2", amount: 20000, company: true }), tx({ id: "3", amount: 3000, fullPrice: 10000 }),
      tx({ id: "4", amount: 48000, listPrice: 448000 }), tx({ id: "5", amount: 99999, gift: true }), tx({ id: "6", card: "b" }), tx({ id: "7", card: undefined }),
      tx({ id: "8", amount: 5000, auto: true })
    ];
    expect(cardTotal(list, "a")).toBe(10000 + 20000 + 10000 + 48000 + 5000);
  });
  it("환불은 빼고, 연결된 환불은 원래 결제의 카드를 따라가요", () => {
    const pay = tx({ id: "p", amount: 50000, card: "b" });
    const back = tx({ id: "r", amount: -20000, card: "a", refundOf: "p" });
    const ix = byId([pay, back]);
    expect(cardIdOf(back, ix)).toBe("b");
    expect(cardTotal([pay, back], "a", ix)).toBe(0);
    expect(cardTotal([pay, back], "b", ix)).toBe(30000);
    // 원래 결제를 모르면 적힌 카드로
    expect(cardIdOf(back)).toBe("a");
  });
  it("자기계발비를 전액 환불하면 실적이 0이에요 (환불은 내 부담으로 적혀 있어요)", () => {
    const pay = tx({ id: "p", amount: 2079, fullPrice: 6930 }), back = tx({ id: "r", amount: -2079, refundOf: "p" });
    const ix = byId([pay, back]);
    expect(cardPaid(back, ix)).toBe(-6930);
    expect(cardTotal([pay, back], "a", ix)).toBe(0);
  });
  it("연간 목표는 시작하는 달부터 세요", () => {
    expect(yearStartOf(card({}), "2027-01")).toBe("2027-01");
    expect(yearStartOf(card({ yearlyFrom: 3 }), "2027-02")).toBe("2026-03");
    expect(yearStartOf(card({ yearlyFrom: 3 }), "2027-03")).toBe("2027-03");
    expect(yearWord(card({}), "2027-05", "2027-05")).toBe("올해");
    expect(yearWord(card({}), "2026-12", "2027-01")).toBe("2026년");
    expect(yearWord(card({ yearlyFrom: 3 }), "2027-02", "2027-02")).toBe("2026년 3월부터");
    expect(yearWord(card({ yearlyFrom: 3 }), "2027-05", "2027-05")).toBe("3월부터");
    expect(earliestYearStart([card({ yearlyFrom: 3 })], "2027-05")).toBeNull();
    expect(earliestYearStart([card({ yearlyGoal: 1 }), card({ yearlyGoal: 1, yearlyFrom: 6 })], "2027-05")).toBe("2026-06");
  });
  it("기간 안의 기록만 · 같은 기록은 최신 것 하나", () => {
    const old = [tx({ id: "x", date: "2026-12-31" }), tx({ id: "y", date: "2027-01-01", amount: 1 })];
    const now = [tx({ id: "y", date: "2027-01-01", amount: 2 }), tx({ id: "z", date: "2027-03-01" })];
    expect(txsBetween("2027-01", "2027-02", old, now).map((t) => [t.id, t.amount])).toEqual([["y", 2]]);
  });
  it("지난번에 고른 카드: 내가 · 같은 항목 · 같은 사람 · 회사 돈끼리 · 지운 카드는 빼고", () => {
    const cards = [card({ id: "a" }), card({ id: "b" })];
    const base = { createdBy: "u1", spender: "태형" };
    const list = [
      tx({ ...base, id: "1", card: "a", createdAt: 1 }), tx({ ...base, id: "2", card: "b", createdAt: 2 }), tx({ ...base, id: "3", card: "gone", createdAt: 3 }),
      tx({ ...base, id: "4", card: "a", createdAt: 4, createdBy: "u2" }), tx({ ...base, id: "5", card: "a", createdAt: 5, company: true }), tx({ ...base, id: "6", card: undefined, createdAt: 6 })
    ];
    const want = { uid: "u1", category: "foodDining", spender: "태형", company: false };
    expect(lastCardFor(list, cards, want)).toBe("b");
    expect(lastCardFor(list, cards, { ...want, company: true })).toBe("a");
    expect(lastCardFor(list, cards, { ...want, category: "foodCafe" })).toBe("");
  });
  it("연회비는 나가는 날부터 1년에 한 번만 · 정한 날보다 앞선 날짜는 안 남겨요", () => {
    const c = card({ fee: 245000, feeMonth: 3, feeDay: 5, feeSince: "2027-01-01" });
    const dates = (o: Partial<PayCard>, today: string) => dueFees({ ...c, ...o }, today).map((x) => x.date);
    expect(dates({}, "2027-03-04")).toEqual([]);
    expect(dates({}, "2027-03-05")).toEqual(["2027-03-05"]);
    expect(dates({}, "2027-07-01")).toEqual(["2027-03-05"]);
    expect(dates({ feeYears: ["2027"] }, "2027-07-01")).toEqual([]);
    expect(dates({ feeYears: ["2027"] }, "2028-03-05")).toEqual(["2028-03-05"]);
    // 이미 지난 날짜를 등록하면 내년부터 · 오늘이면 오늘
    expect(dates({ feeSince: "2027-04-01" }, "2027-04-01")).toEqual([]);
    expect(dates({ feeSince: "2027-04-01" }, "2028-03-05")).toEqual(["2028-03-05"]);
    expect(dates({ feeSince: "2027-03-05" }, "2027-03-05")).toEqual(["2027-03-05"]);
    // 12월 31일 것을 아무도 안 열었으면 1월에
    expect(dates({ feeMonth: 12, feeDay: 31 }, "2028-01-02")).toEqual(["2027-12-31"]);
    // 2월 29일은 평년엔 28일 · 금액이나 날짜가 없으면 없음 · feeSince가 없으면 등록한 날부터
    expect(dates({ feeMonth: 2, feeDay: 29 }, "2027-02-28")).toEqual(["2027-02-28"]);
    expect(dates({ fee: 0 }, "2027-07-01")).toEqual([]);
    expect(dates({ feeMonth: 0, feeDay: 0 }, "2027-07-01")).toEqual([]);
    const at = (d: string) => new Date(`${d}T12:00:00`).getTime();
    expect(dates({ feeSince: undefined, createdAt: at("2027-01-01") }, "2027-03-05")).toEqual(["2027-03-05"]);
    expect(dates({ feeSince: undefined, createdAt: at("2027-05-01") }, "2027-06-01")).toEqual([]);
  });
  it("순서 · 연회비 날짜", () => {
    const l = [card({ id: "k", owner: "경은", createdAt: 1 }), card({ id: "t2", createdAt: 3 }), card({ id: "t1", createdAt: 2 })];
    expect(sortCards(l).map((c) => c.id)).toEqual(["t1", "t2", "k"]);
    expect(sortCards([...l, card({ id: "t3", createdAt: 9, monthlyGoal: 800000 })]).map((c) => c.id)).toEqual(["t3", "t1", "t2", "k"]);
    expect(sortCards(l, "경은").map((c) => c.id)).toEqual(["k", "t1", "t2"]);
    expect([feeDays(2), feeDays(4), feeDays(12)]).toEqual([29, 30, 31]);
  });
});
