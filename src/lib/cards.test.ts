import { describe, expect, it } from "vitest";
import { benefitNews, cardView, closedWhy, discountOpen, earliestNeeded, giftRows, giftUntil, isFresh, leftOff, leftToSpend, monthShare, perkOpen } from "../features/cards/benefits";
import { eventsDue, eventsGot, eventState, presetEvents, presetLeft } from "../features/cards/events";
import { cardIdOf, cardPaid, dueFees, feeDays, lastCardFor, sortCards, yearStartOf } from "../features/cards/calc";
import { areaSpec, CARD_RULES, limitSum, rulesOf, shinhanSkip } from "../features/cards/rules";
import { areaOfPay, shinhanHits, type EstimateOpts, type Pay } from "../features/cards/estimate";
import { buildRefundIndex } from "../features/expenses/refunds";
import type { PayCard, Transaction } from "./types";

const card = (o: Partial<PayCard>): PayCard => ({ id: "a", name: "A", owner: "태형", fee: 0, feeMonth: 0, feeDay: 0, monthlyGoal: 0, yearlyGoal: 0, ...o });
const tx = (o: Partial<Transaction>): Transaction => ({ id: "t", date: "2027-01-05", yearMonth: "2027-01", category: "foodDining", amount: 10000, card: "a", ...o });
/** 그 달 카드 화면 그대로 */
const view = (c: PayCard, ym: string, l: Transaction[], ready = true) => { const ix = buildRefundIndex(l); return cardView(c, ym, [...ix.byId.values()], ix.byId, ready, ix.totals); };
const spent = (l: Transaction[], id: string) => view(card({ id }), "2027-01", l).spent;
const byId = (l: Transaction[]) => new Map(l.map((t) => [t.id, t]));

describe("💳 카드 실적", () => {
  it("회사 돈 · 자기계발비 정가는 넣고, 상품권 · 다른 카드 · 카드 모름은 빼요", () => {
    const list = [
      tx({ id: "1", amount: 10000 }), tx({ id: "2", amount: 20000, company: true }), tx({ id: "3", amount: 3000, fullPrice: 10000 }),
      tx({ id: "4", amount: 48000, listPrice: 448000 }), tx({ id: "5", amount: 99999, gift: true }), tx({ id: "6", card: "b" }), tx({ id: "7", card: undefined }),
      tx({ id: "8", amount: 5000, auto: true })
    ];
    expect(spent(list, "a")).toBe(10000 + 20000 + 10000 + 48000 + 5000);
  });
  it("환불은 빼고, 연결된 환불은 원래 결제의 카드를 따라가요", () => {
    const pay = tx({ id: "p", amount: 50000, card: "b" });
    const back = tx({ id: "r", amount: -20000, card: "a", refundOf: "p" });
    const ix = byId([pay, back]);
    expect(cardIdOf(back, ix)).toBe("b");
    expect(spent([pay, back], "a")).toBe(0);
    expect(spent([pay, back], "b")).toBe(30000);
    // 원래 결제를 모르면 적힌 카드로
    expect(cardIdOf(back)).toBe("a");
  });
  it("자기계발비를 전액 환불하면 실적이 0이에요 (환불은 내 부담으로 적혀 있어요)", () => {
    const pay = tx({ id: "p", amount: 2079, fullPrice: 6930 }), back = tx({ id: "r", amount: -2079, refundOf: "p" });
    const ix = byId([pay, back]);
    expect(cardPaid(back, ix)).toBe(-6930);
    expect(spent([pay, back], "a")).toBe(0);
  });
  it("연간 목표는 시작하는 달부터 세요", () => {
    expect(yearStartOf(card({}), "2027-01")).toBe("2027-01");
    expect(yearStartOf(card({ yearlyFrom: 3 }), "2027-02")).toBe("2026-03");
    expect(yearStartOf(card({ yearlyFrom: 3 }), "2027-03")).toBe("2027-03");
    expect(earliestNeeded([card({ yearlyFrom: 3 })], "2027-05")).toBeNull();
    expect(earliestNeeded([card({ yearlyGoal: 1 }), card({ yearlyGoal: 1, yearlyFrom: 6 })], "2027-05")).toBe("2026-06");
    // 1년 횟수를 기록에서 세는 카드는 지난해 12월부터 (1월 혜택을 정하는 달)
    expect(earliestNeeded([card({ kind: "samsung-the1", yearlyGoal: 1, yearlyFrom: 3 })], "2027-05")).toBe("2026-12");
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
  it("연회비는 나가는 달 1일부터 미리, 1년에 한 번만 · 정한 날보다 앞선 날짜는 안 남겨요", () => {
    const c = card({ fee: 245000, feeMonth: 3, feeDay: 5, feeSince: "2027-01-01" });
    const dates = (o: Partial<PayCard>, today: string) => dueFees({ ...c, ...o }, today).map((x) => x.date);
    expect(dates({}, "2027-02-28")).toEqual([]);
    expect(dates({}, "2027-03-01")).toEqual(["2027-03-05"]);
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
    expect(dates({ feeMonth: 2, feeDay: 29 }, "2027-02-01")).toEqual(["2027-02-28"]);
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

describe("💳 카드 혜택", () => {
  const the1 = (o: Partial<PayCard> = {}) => card({ kind: "samsung-the1", monthlyGoal: 300_000, yearlyGoal: 6_000_000, yearlyName: "호텔 식사권", createdAt: new Date("2027-01-01T12:00:00").getTime(), ...o });
  const sh = (o: Partial<PayCard> = {}) => card({ kind: "shinhan-discount-plan-plus", monthlyGoal: 800_000, createdAt: new Date("2027-01-01T12:00:00").getTime(), ...o });
  const stepsOf = (v: ReturnType<typeof view>) => v.steps.map((s) => [s.label, s.need, s.left, s.done]);

  it("THE 1: 이번 달 30만은 다음 달 할인, 50만은 내년 식사권 몫", () => {
    const v = view(the1(), "2027-01", [tx({ amount: 120_000 })]);
    expect(stepsOf(v)).toEqual([["1월 필수 실적", 300_000, 180_000, false], ["내년 식사권", 500_000, 380_000, false]]);
    expect(leftToSpend(v)).toBe(380_000);
    expect(v.year).toMatchObject({ from: "2027-01", spent: 120_000, left: 5_880_000, monthsLeft: 12 });
  });
  it("많이 쓴 달이 있으면 남은 달 몫이 줄고, 12월 다음은 1월", () => {
    const list = [tx({ id: "1", amount: 3_000_000 }), tx({ id: "2", date: "2027-12-03", amount: 100_000 })];
    // 2월: (600 − 300) ÷ 11 = 27.27… → 28만
    expect(view(the1(), "2027-02", list).steps[1]).toMatchObject({ need: 280_000, done: false });
    expect(stepsOf(view(the1(), "2027-12", list))).toEqual([["12월 필수 실적", 300_000, 200_000, false], ["내년 식사권", 3_000_000, 2_900_000, false]]);
    expect(monthShare(6_000_000, 6_000_000, 3)).toBe(0);
    expect(view(the1(), "2027-02", [tx({ amount: 6_000_000 })]).steps[1]).toMatchObject({ need: 0, left: 0, done: true });
  });
  it("세기 시작하는 달이 1월이 아니면 '다음 식사권' · 오래된 기록을 읽는 중이면 1년 실적은 비워요", () => {
    const v = view(the1({ yearlyFrom: 6 }), "2027-01", [tx({ id: "1", date: "2026-07-01", amount: 1_000_000 }), tx({ id: "2", date: "2026-05-01", amount: 9 })]);
    expect(v.year).toMatchObject({ from: "2026-06", spent: 1_000_000, monthsLeft: 5 });
    expect(v.steps[1]).toMatchObject({ label: "다음 식사권", need: 1_000_000 });
    const w = view(the1(), "2027-01", [], false);
    expect(w.year!.spent).toBeNull();
    expect(w.steps.map((s) => s.key)).toEqual(["goal"]);
  });
  it("지난달 실적: 모르면 물어보고, 고른 값이 먼저 · 등록한 뒤로는 적은 지출로 · 새 카드는 다음 달까지 그냥", () => {
    const p = rulesOf("samsung-the1")!.perks[0];
    const dec = [tx({ date: "2026-12-05", amount: 100_000 })];
    expect(view(the1(), "2027-01", dec).reached).toBeNull();
    expect(perkOpen(view(the1(), "2027-01", dec), p)).toBeNull();
    expect(view(the1(), "2027-01", [tx({ date: "2026-12-05", amount: 300_000 })]).reached).toBe(300_000);
    expect(view(the1({ months: { "2026-12": { met: 300_000 } } }), "2027-01", dec).reached).toBe(300_000);
    expect(view(the1({ months: { "2026-12": { met: 0 } } }), "2027-01", dec).reached).toBe(0);
    expect(view(the1({ months: { "2026-12": { adj: 199_999 } } }), "2027-01", dec).reached).toBe(0);
    expect(view(the1({ months: { "2026-12": { adj: 200_000 } } }), "2027-01", dec).reached).toBe(300_000);
    expect(view(the1(), "2027-02", [tx({ amount: 299_999 })]).reached).toBe(0);
    const fresh = the1({ issued: "2027-01" });
    expect([1, 2, 3].map((m) => view(fresh, `2027-0${m}`, []).reached)).toEqual([300_000, 300_000, 0]);
    expect(isFresh({ issued: "2026-12" }, "2027-01")).toBe(true);
    expect(isFresh({ issued: "2026-12" }, "2027-02")).toBe(false);
  });
  it("횟수: 기록에서 세고(1만원 이상 · 전액 환불 빼고 · 나눠 적기는 한 번) 손으로 더하고 빼요", () => {
    const c = the1({ months: { "2026-12": { met: 300_000 } } });
    const use = (o: Partial<PayCard>, l: Transaction[], ym = "2027-01", key = "starbucks") => view({ ...c, ...o }, ym, l).perks.find((x) => x.perk.key === key)!;
    const s = (id: string, amount: number, o: Partial<Transaction> = {}) => tx({ id, amount, memo: "스타벅스", ...o });
    expect(use({}, [s("1", 9_999)])).toMatchObject({ usedMonth: 0, left: 2 });
    expect(use({}, [s("1", 10_000), s("2", 12_000, { card: "b" })])).toMatchObject({ usedMonth: 1, left: 1 });
    expect(use({}, [s("1", 10_000), s("2", 10_000), s("3", 10_000)])).toMatchObject({ usedMonth: 2, left: 0 });
    expect(use({}, [s("1", 15_000), s("r", -15_000, { refundOf: "1" })])).toMatchObject({ usedMonth: 0 });
    expect(use({}, [s("1", 6_000, { splitId: "x" }), s("2", 6_000, { splitId: "x" })])).toMatchObject({ usedMonth: 1 });
    expect(use({ picks: { starbucks: { 1: false } } }, [s("1", 10_000)])).toMatchObject({ usedMonth: 0, left: 2 });
    expect(use({ months: { ...c.months, "2027-01": { uses: { starbucks: { n: 2, auto: 1 } } } } }, [s("1", 10_000)])).toMatchObject({ usedMonth: 2 });
    // ＋를 먼저 누르고 같은 결제를 나중에 적어도 한 번
    const hand = (n: number, auto: number) => ({ months: { ...c.months, "2027-01": { uses: { starbucks: { n, auto } } } } });
    expect(use(hand(1, 0), [s("1", 10_000)])).toMatchObject({ usedMonth: 1, left: 1 });
    // 충전 · 캡슐 · 다른 공항은 안 세요
    expect(use({}, [s("1", 30_000, { memo: "스타벅스 카드 충전" }), s("2", 30_000, { memo: "이마트", items: "스타벅스 캡슐" })])).toMatchObject({ usedMonth: 0 });
    expect(use({}, [s("1", 40_000, { memo: "김포공항 주차" }), s("2", 40_000, { memo: "제주공항 주차장" })], "2027-01", "airportParking")).toMatchObject({ usedMonth: 0 });
    expect(use({}, [s("1", 40_000, { memo: "인천공항", items: "주차" })], "2027-01", "airportParking")).toMatchObject({ usedMonth: 1 });
    // 1년 한도 (주차 연 4회) · 지난달 실적을 못 채운 달은 안 세요
    const park = (m: number) => tx({ id: `p${m}`, date: `2027-0${m}-03`, amount: 400_000, memo: "인천공항 주차" });
    expect(use({}, [1, 2, 3, 4, 5].map(park), "2027-05", "airportParking")).toMatchObject({ usedYear: 4, left: 0 });
    expect(use({ months: { "2026-12": { met: 0 } } }, [park(1)], "2027-01", "airportParking")).toMatchObject({ usedMonth: 0 });
  });
  it("신한: 구간별 한도 · 이번 달에 열릴 할인 · 새 카드는 40만 구간", () => {
    const r = rulesOf("shinhan-discount-plan-plus")!;
    expect([0, 300_000, 400_000, 800_000, 1_200_000, 1_500_000, 1_800_000].map((n) => limitSum(r, n))).toEqual([0, 0, 30_000, 50_000, 70_000, 73_000, 100_000]);
    expect(stepsOf(view(sh(), "2027-01", [tx({ amount: 100_000 })]))).toEqual([["2월 할인 최대 3만원", 400_000, 300_000, false], ["2월 할인 최대 5만원", 800_000, 700_000, false]]);
    expect(stepsOf(view(sh(), "2027-01", [tx({ amount: 500_000 })]))).toEqual([["2월 할인 최대 5만원", 800_000, 300_000, false]]);
    expect(view(sh({ issued: "2027-01" }), "2027-02", [tx({ amount: 10_000 })]).limits.map((l) => l.limit)).toEqual([5000, 15_000, 5000, 5000]);
    expect(view(sh({ issued: "2027-01" }), "2027-02", [tx({ amount: 850_000 })]).limits.map((l) => l.limit)).toEqual([10_000, 25_000, 10_000, 5000]);
  });
  it("신한: 관리비 · 상품권 등은 실적에서 빼고, 환불은 처음 결제한 달에서 빼요 (삼성은 환불한 달)", () => {
    const list = [
      tx({ id: "1", amount: 500_000 }), tx({ id: "2", amount: 200_000, memo: "아파트 관리비" }), tx({ id: "3", amount: 50_000, items: "문화상품권" }),
      tx({ id: "r", date: "2027-02-03", amount: -120_000, refundOf: "1" }), tx({ id: "r2", date: "2027-02-04", amount: -200_000, refundOf: "2" })
    ];
    const jan = view(sh(), "2027-01", list);
    expect([jan.spent, jan.skippedTxs.map((t) => t.id)]).toEqual([380_000, ["2", "3", "r2"]]);
    expect(view(sh(), "2027-02", list)).toMatchObject({ spent: 0, reached: 300_000 });
    expect([view(the1(), "2027-01", list).spent, view(the1(), "2027-02", list).spent]).toEqual([750_000, -320_000]);
  });
  it("맞춘 차이는 이 달 · 1년 실적에 더해요", () => {
    const c = the1({ months: { "2027-01": { adj: 7_900 } }, yearAdj: { "2027-01": { n: -10_000, ym: "2027-01" } } });
    const v = view(c, "2027-01", [tx({ amount: 120_000 })]);
    expect([v.spent, v.adj, v.year!.spent]).toEqual([127_900, 7_900, 117_900]);
  });
  it("식사권: 신청한 날부터 1년 · 작년에 신청한 것도 쓸 수 있으면 보여요 · 받은 혜택", () => {
    expect([giftUntil("2026-10-03"), giftUntil("2028-02-29")]).toEqual(["2027-10-03", "2029-02-28"]);
    const c = the1({ gifts: { "2026": { state: "asked", at: "2026-10-03" } } });
    expect(giftRows(c, "2027-10-03").map((g) => [g.year, g.state])).toEqual([["2026", "asked"], ["2027", "before"]]);
    expect(giftRows(c, "2027-10-04").map((g) => g.year)).toEqual(["2027"]);
    const d = the1({ gifts: { "2027": { state: "used" } }, months: { "2026-12": { met: 300_000 }, "2027-01": { uses: { taxi: { n: 1, auto: 0 } } } } });
    expect(view(d, "2027-01", []).received).toBe(352_000);
    // 작년 것을 올해 다녀오면: 줄은 남고(되돌릴 수 있게) 올해 받은 혜택에
    const e = the1({ gifts: { "2026": { state: "used", at: "2026-10-03", usedAt: "2027-01-09" } } });
    expect(giftRows(e, "2027-01-10").map((g) => g.year)).toEqual(["2026", "2027"]);
    expect([view(e, "2027-01", []).received, view(e, "2026-12", []).received]).toEqual([350_000, 0]);
  });
  it("환불로 이번 달이 음수여도 1년에 남은 만큼만 · 마지막 달은 올림 없이 · 지난해를 보면 연도로", () => {
    const list = [tx({ id: "1", amount: 6_100_000 }), tx({ id: "r", date: "2027-02-05", amount: -200_000, refundOf: "1" })];
    expect(view(the1(), "2027-02", list).steps[1]).toMatchObject({ need: 0, left: 100_000, done: false });
    expect(view(the1(), "2027-12", [tx({ amount: 5_995_433 })]).steps[1]).toMatchObject({ need: 4_567, left: 4_567 });
    const ix = buildRefundIndex([]);
    expect(cardView(the1(), "2027-12", [], ix.byId, true, ix.totals, "2028-01").steps[1].label).toBe("2028년 식사권");
  });
  it("새 카드는 다음 달 혜택을 그냥 받으니까 그 구간은 안 채워도 돼요", () => {
    expect(view(the1({ issued: "2027-01" }), "2027-01", []).steps.map((s) => s.key)).toEqual(["year"]);
    expect(view(the1({ issued: "2026-12" }), "2027-01", []).steps.map((s) => s.key)).toEqual(["goal", "year"]);
    expect(view(sh({ issued: "2027-01" }), "2027-01", []).steps.map((s) => s.need)).toEqual([800_000]);
    expect(view(sh({ issued: "2027-01", monthlyGoal: 400_000 }), "2027-01", []).steps).toEqual([]);
  });
  it("신한 180만 목표: 이미 열린 7만원을 다시 보여주지 않아요 (150만부터 리워드 3천원)", () => {
    expect(stepsOf(view(sh({ monthlyGoal: 1_800_000 }), "2027-01", [tx({ amount: 1_300_000 })]))).toEqual([["2월 할인 최대 7.3만원", 1_500_000, 200_000, false], ["2월 할인 최대 10만원", 1_800_000, 500_000, false]]);
  });
  it("달 중간에 등록했으면 그 달은 다 적었다고 안 봐요 (30만원을 넘겼을 때만)", () => {
    const c = the1({ createdAt: new Date("2027-01-31T12:00:00").getTime() });
    expect(view(c, "2027-02", []).reached).toBeNull();
    expect(view(c, "2027-02", [tx({ amount: 300_000 })]).reached).toBe(300_000);
    expect(view(c, "2027-03", []).reached).toBe(0);
  });
  it("신한 실적 제외: 비슷한 말은 안 빼고, 띄어 써도 빼요", () => {
    for (const t of ["자동차세차", "전기세척기", "미국세제", "한국세탁소", "중국세트메뉴", "얼큰한전골", "신선한전복", "피부관리비", "헬스 등록금", "코레일유통 편의점", "차량 관리비", "전기차 충전", "쿠팡", ""]) expect([t, shinhanSkip(t)]).toEqual([t, false]);
    for (const t of ["아파트 관리비", "관리비", "1월 관리비", "전기 요금", "전기세", "수도 요금", "TV 수신료", "도시가스", "가스비", "4대보험", "선불카드 충전", "티머니 충전", "학교 납입금", "국세", "자동차세 납부", "종합부동산세", "문화상품권", "KTX 부산", "코레일", "싼타페 취득세", "자동차세연납", "부가가치세", "KTX예매", "코레일톡", "주정차 과태료", "스타벅스 카드 충전", "래미안관리비", "신한카드 연회비"]) expect([t, shinhanSkip(t)]).toEqual([t, true]);
  });
  const SH = rulesOf("shinhan-discount-plan-plus")!;
  const yes = { answers: { global: true, phone: true, sub: true } };
  const estimateShinhan = (pays: Pay[], opts: EstimateOpts = yes) => shinhanHits(pays, SH.limits, opts).hits.reduce((o, h) => ({ ...o, [h.group]: (o[h.group] ?? 0) + h.off }), { time: 0, daily: 0, auto: 0, movie: 0 } as Record<string, number>);
  const pay = (memo: string, paid: number, o: Partial<Pay> = {}, hh = 12): Pay => ({ id: memo, items: "", date: "2027-01-05", memo, paid, category: "livingOther", auto: false, ...o, createdAt: new Date(`${o.date ?? "2027-01-05"}T${String(hh).padStart(2, "0")}:00:00`).getTime() });
  it("신한 예상: 쇼핑 · 생활은 영역마다 하루 1번 · 한 달 5번 · 5만원까지", () => {
    expect(estimateShinhan([pay("쿠팡", 30_000), pay("쿠팡", 20_000)]).daily).toBe(3_000);
    expect(estimateShinhan([pay("올리브영", 20_000), pay("다이소", 10_000)]).daily).toBe(2_000);
    expect(estimateShinhan([pay("이마트", 80_000), pay("약국", 10_000)]).daily).toBe(5_500);
    expect(estimateShinhan([2, 3, 4, 5, 6, 7].map((d) => pay("쿠팡", 10_000, { date: `2027-01-0${d}` }))).daily).toBe(5_000);
    expect(estimateShinhan([pay("동물병원", 50_000), pay("이마트 상품권", 50_000), pay("쿠팡플레이", 9_900), pay("환불된 것", 0)])).toEqual({ time: 0, daily: 0, auto: 0, movie: 0 });
  });
  it("신한 예상: 시간대는 그날 바로 적은 기록만 · 1일은 첫 할인 2배", () => {
    const food = { category: "foodDining" };
    expect(estimateShinhan([pay("김밥집", 9_000, food, 12), pay("국밥집", 9_000, food, 13)]).time).toBe(900);
    expect(estimateShinhan([pay("김밥집", 9_000, food, 15)]).time).toBe(0);
    expect(estimateShinhan([pay("스타벅스", 15_000, {}, 9), pay("배민", 20_000, food, 19), pay("GS25", 5_000, {}, 21)]).time).toBe(2_500);
    expect(estimateShinhan([{ ...pay("김밥집", 9_000, food), date: "2027-01-04" }]).time).toBe(0);
    expect(estimateShinhan([pay("쿠팡", 50_000, { date: "2027-01-01" }), pay("다이소", 10_000, { date: "2027-01-01" }, 13)]).daily).toBe(11_000);
  });
  it("신한 예상: 정기 결제 · 영화", () => {
    expect(estimateShinhan([pay("아파트 관리비", 200_000, { auto: true }), pay("쿠팡 와우", 7_890), pay("넷플릭스", 17_000)]).auto).toBe(5_000 + 1_578 + 2_000);
    expect(estimateShinhan([pay("아파트 관리비", 200_000), pay("통신비 인터넷 결합", 90_000, { auto: true })]).auto).toBe(0);
    expect(estimateShinhan([pay("통신비", 50_000, { auto: true }), pay("통신비", 50_000, { auto: true })]).auto).toBe(5_000);
    expect(estimateShinhan([pay("CGV", 11_999), pay("CGV", 30_000), pay("롯데시네마", 30_000)]).movie).toBe(5_000);
  });
  it("신한 한도: 예상은 한도까지 · 손으로 고치면 그 금액 + 그 뒤에 늘어난 예상 · 적으면 알림 문구", () => {
    const met = { "2026-12": { met: 400_000 } };
    const t = (id: string, memo: string, amount: number, day = "05") => tx({ id, memo, amount, category: "livingOther", date: `2027-01-${day}` });
    const daily = (c: PayCard, l: Transaction[]) => { const { got, limit, hand } = view(c, "2027-01", l).limits.find((x) => x.group.key === "daily")!; return [got, limit, hand]; };
    expect(daily(sh({ months: met }), [t("1", "쿠팡", 30_000)])).toEqual([3_000, 15_000, false]);
    expect(daily(sh({ months: met }), ["02", "03", "04", "05"].map((d) => t(d, "쿠팡", 50_000, d)))).toEqual([15_000, 15_000, false]);
    expect(daily(sh(), [t("1", "쿠팡", 30_000)])).toEqual([0, 0, false]);
    const c = sh({ months: { ...met, "2027-01": { got: { daily: { n: 1_000, auto: 3_000 } } } } });
    expect(daily(c, [t("1", "쿠팡", 30_000)])).toEqual([1_000, 15_000, true]);
    expect(daily(c, [t("1", "쿠팡", 30_000), t("2", "다이소", 10_000)])).toEqual([2_000, 15_000, true]);
    const a = sh({ months: met });
    expect(benefitNews(view(a, "2027-01", []), view(a, "2027-01", [t("1", "쿠팡", 30_000)]))).toBe("💳 예상 할인 3,000원");
    const b = the1({ months: { "2026-12": { met: 300_000 } } }), cafe = [tx({ memo: "스타벅스", amount: 12_000 })];
    expect(benefitNews(view(b, "2027-01", []), view(b, "2027-01", cafe))).toBe("☕ 스타벅스 할인 적용 (1번 남음)");
    expect(benefitNews(view(the1(), "2027-01", []), view(the1(), "2027-01", cafe))).toBeNull();
  });
  it("혜택은 결제와 묶여요: 넣기 · 빼기 · 지우면 돌아오기 · 환불", () => {
    const c = (picks: Record<string, boolean>, uses?: { n: number; auto: number }) => the1({ picks: { starbucks: picks }, months: { "2026-12": { met: 300_000 }, ...(uses ? { "2027-01": { uses: { starbucks: uses } } } : {}) } });
    const s1 = tx({ id: "s1", memo: "스타벅스", amount: 12_000 }), coffee = tx({ id: "c1", memo: "커피", amount: 11_000, date: "2027-01-06" }), small = tx({ id: "c2", memo: "커피", amount: 5_000 });
    const sb = (o: PayCard, l: Transaction[]) => { const x = view(o, "2027-01", l).perks.find((k) => k.perk.key === "starbucks")!; return [x.pays.map((k) => k.id), x.others.map((k) => k.id), x.extras.reduce((a, e) => a + e.n, 0), x.left]; };
    expect(sb(c({}), [s1, coffee, small])).toEqual([["s1"], ["c1"], 0, 1]);
    expect(sb(c({ c1: true }), [s1, coffee, small])).toEqual([["s1", "c1"], [], 0, 0]);
    expect(sb(c({ s1: false }), [s1, coffee])).toEqual([[], ["s1", "c1"], 0, 2]);
    // 지우거나 전액 환불하면 횟수가 돌아와요
    expect(sb(c({ c1: true }), [s1])).toEqual([["s1"], [], 0, 1]);
    expect(sb(c({ c1: true }), [s1, coffee, tx({ id: "r", date: "2027-01-07", amount: -11_000, refundOf: "c1" })])).toEqual([["s1"], [], 0, 1]);
    // 적지 않은 결제에서 쓴 것 → 나중에 그 결제를 적으면 한 번으로
    expect(sb(c({}, { n: 1, auto: 0 }), [])).toEqual([[], [], 1, 1]);
    expect(sb(c({}, { n: 1, auto: 0 }), [s1])).toEqual([["s1"], [], 0, 1]);
    expect(sb(c({}, { n: 2, auto: 1 }), [s1])).toEqual([["s1"], [], 1, 0]);
  });
  const perkOf = (o: PayCard, ym: string, l: Transaction[], key: string) => view(o, ym, l).perks.find((k) => k.perk.key === key)!;
  const ok12 = { "2026-12": { met: 300_000 } };
  const star = (id: string, day: string, o: Partial<Transaction> = {}) => tx({ id, date: `2027-01-${day}`, memo: "스타벅스", amount: 12_000, ...o });
  it("혜택: 기록에 없는 사용이 있어도 결제를 제외 · 추가 · 삭제하면 그만큼만 바뀌어요", () => {
    const uses = { "2027-01": { uses: { starbucks: { n: 2, auto: 1 } } } };
    const sb = (o: Partial<PayCard>, l: Transaction[]) => { const x = perkOf(the1({ months: { ...ok12, ...uses }, ...o }), "2027-01", l, "starbucks"); return [x.pays.map((k) => k.id), x.now.n, x.left]; };
    expect(sb({}, [star("s1", "05")])).toEqual([["s1"], 1, 0]);
    expect(sb({ picks: { starbucks: { s1: false } } }, [star("s1", "05")])).toEqual([[], 1, 1]);
    expect(sb({}, [])).toEqual([[], 1, 1]);
    // 직접 추가는 +1
    const coffee = star("c1", "06", { memo: "커피" });
    expect(sb({ months: { ...ok12, "2027-01": { uses: { starbucks: { n: 1, auto: 0 } } } }, picks: { starbucks: { c1: true } } }, [coffee])).toEqual([["c1"], 1, 0]);
  });
  it("혜택: 날짜를 다른 달로 옮겨도 추가 · 제외는 그대로 · 직접 추가한 결제가 먼저", () => {
    const o = the1({ months: { ...ok12, "2027-01": { met: 300_000 } }, picks: { starbucks: { s1: false, c1: true } } });
    const feb = [star("s1", "05", { date: "2027-02-05" }), star("c1", "06", { date: "2027-02-06", memo: "커피" })];
    expect(perkOf(o, "2027-02", feb, "starbucks").pays.map((x) => x.id)).toEqual(["c1"]);
    expect(perkOf(the1({ months: ok12, picks: { starbucks: { c1: true } } }), "2027-01", [star("s1", "05"), star("s2", "06"), star("c1", "08", { memo: "커피" })], "starbucks").pays.map((x) => x.id)).toEqual(["s1", "c1"]);
  });
  it("혜택: 1년 횟수를 다 썼으면 더 안 세고 알림도 없어요 · 연 혜택은 그 해 전체를 보여줘요", () => {
    const mart = (id: string, m: number) => tx({ id, date: `2027-0${m}-10`, memo: "이마트", amount: 50_000 });
    const g = perkOf(sh(), "2027-02", [mart("a", 1), mart("b", 2)], "groceries");
    expect([g.pays.map((x) => x.id), g.usedMonth, g.usedYear, g.left]).toEqual([["a"], 0, 1, 0]);
    expect(benefitNews(view(sh(), "2027-02", [mart("a", 1)]), view(sh(), "2027-02", [mart("a", 1), mart("b", 2)]))).toBeNull();
    const park = [1, 2, 3, 4, 5].map((m) => tx({ id: `p${m}`, date: `2027-0${m}-03`, amount: 400_000, memo: "인천공항 주차" }));
    expect(perkOf(the1({ months: ok12 }), "2027-05", park, "airportParking")).toMatchObject({ usedMonth: 0, usedYear: 4, pays: [] });
    // 라운지: 3월에 2번 → 1월을 봐도 남은 횟수 0
    const l = perkOf(the1({ months: { ...ok12, "2027-02": { met: 300_000 }, "2027-03": { uses: { lounge: { n: 2, auto: 0 } } } } }), "2027-01", [], "lounge");
    expect([l.extras.map((e) => [e.ym, e.n]), l.left]).toEqual([[["2027-03", 2]], 0]);
  });
  it("신한: 한도를 넘긴 결제는 한도까지만 · 30만원만 채우면 할인은 안 열려요", () => {
    const o = sh({ months: { "2026-12": { met: 400_000 } } });
    const d = view(o, "2027-01", ["02", "03", "04", "05", "06"].map((x) => tx({ id: x, date: `2027-01-${x}`, memo: "쿠팡", amount: 50_000, category: "livingOther" }))).limits.find((x) => x.group.key === "daily")!;
    expect([d.got, d.hits.map((h) => h.off)]).toEqual([15_000, [5_000, 5_000, 5_000]]);
    expect([0, 300_000, 400_000].map((met) => discountOpen(view(sh({ months: { "2026-12": { met } } }), "2027-01", [])))).toEqual([false, false, true]);
    expect(discountOpen(view(sh(), "2027-01", []))).toBeNull();
  });
  it("지난달 실적을 모르거나 미달이면 받은 혜택 금액에 안 넣어요", () => {
    expect(view(the1(), "2027-01", [star("s1", "05")])).toMatchObject({ received: 0, reached: null });
    expect(view(the1({ months: ok12 }), "2027-01", [star("s1", "05")]).received).toBe(2_000);
    const o = the1({ months: { "2026-12": { met: 0 }, "2027-01": { uses: { taxi: { n: 1, auto: 0 } } } } });
    expect([view(o, "2027-01", []).received, perkOf(o, "2027-01", [], "taxi").usedMonth]).toEqual([0, 0]);
  });
  it("더 받을 수 있는 할인 금액", () => {
    const o = the1({ months: { "2026-12": { met: 300_000 } } });
    expect(leftOff(view(o, "2027-01", []))).toBe(16_000);
    expect(leftOff(view(o, "2027-01", [tx({ memo: "스타벅스", amount: 12_000 })]))).toBe(14_000);
    expect(leftOff(view(the1({ months: { "2026-12": { met: 0 } } }), "2027-01", []))).toBe(0);
    const d = sh({ months: { "2026-12": { met: 400_000 } } });
    expect(leftOff(view(d, "2027-01", [tx({ memo: "쿠팡", amount: 30_000, category: "livingOther" })]))).toBe(27_000);
  });
  it("신한: 어느 결제에서 얼마 할인받았는지", () => {
    const d = view(sh({ months: { "2026-12": { met: 400_000 } } }), "2027-01", [tx({ id: "q", memo: "쿠팡", amount: 30_000, category: "livingOther" }), tx({ id: "x", memo: "서점", amount: 9_000, category: "livingOther" })]);
    expect(d.limits.find((l) => l.group.key === "daily")!.hits.map((h) => [h.pay.id, h.off])).toEqual([["q", 3_000]]);
  });
  // 공식 페이지의 숫자를 코드와 따로 적어 둔 표 (2027-01-02 원문) — 규칙을 고칠 땐 여기도 같이
  it("신한 공식 표: 영역마다 할인율 · 1회 한도 · 시간 · 횟수", () => {
    const rows = SH.limits.flatMap((g) => g.areas.map((a) => [g.key, a.key, a.off ?? a.rate, a.cap ?? 0, a.hours?.join("~") ?? "", a.daily ? 1 : 0, a.month ?? 0].join(" ")));
    expect(rows).toEqual([
      "time cafe 10 10000 7~15 1 0", "time food 10 10000 7~15 1 0", "time store 10 10000 18~22 1 0", "time delivery 10 10000 18~22 1 0",
      "daily mart 10 50000  1 5", "daily online 10 50000  1 5", "daily goods 10 50000  1 5", "daily outlet 10 50000  0 0", "daily fuel 5 50000  1 5", "daily taxi 5 50000  1 5", "daily parking 5 50000  1 5",
      "daily share 5 50000  1 5", "daily abroad 5 50000  1 5", "daily medical 5 50000  1 5", "daily hair 5 50000  1 5", "daily book 5 50000  1 5",
      "auto bill 10 50000  0 0", "auto phone 10 50000  0 1", "auto sub 20 10000  0 0", "auto member 20 10000  0 0", "auto fit 5 100000  1 0", "movie movie 5000 0  0 1"
    ]);
    const spec = Object.fromEntries(areaSpec(SH.limits[1].areas[0], true));
    expect([spec["할인"], spec["1회 한도"], spec["횟수"]]).toEqual(["10% · 매월 1일 첫 결제는 20%", "50,000원까지 할인 → 최대 5,000원 (매월 1일은 10,000원)", "하루 1번 · 월 5번"]);
  });
  it("신한 예상: 결합 요금 · 유독 · 앱 결제 · 국내전용은 안 세고, 모르면 세지 않고 '조건 확인'으로", () => {
    const list = [pay("LGU+ 통신비", 97_000, { auto: true }), pay("넷플릭스", 17_000), pay("클로드 맥스", 156_000, { auto: true })];
    const off = (answers?: Record<string, boolean>) => { const e = shinhanHits(list, SH.limits, { answers }); return [e.hits.map((h) => h.off), e.misses.map((m) => [m.area, m.why])]; };
    expect(off(yes.answers)).toEqual([[5_000, 2_000, 2_500], []]);
    expect(off()).toEqual([[], [["phone", "ask"], ["sub", "ask"], ["abroad", "ask"]]]);
    expect(off({ global: false, phone: false, sub: false })).toEqual([[], []]);
    // 이름에 적혀 있으면 답과 상관없이 안 세요
    expect(estimateShinhan([pay("유독 넷플릭스", 17_000), pay("유튜브 구글플레이", 14_900), pay("LGU+ 인터넷 결합", 90_000, { auto: true }), pay("LGU+ 유독 합산", 90_000, { auto: true })]).auto).toBe(0);
  });
  it("신한 예상: 무이자할부 · LPG · 매장 서점 · 한의원 · 마트 주차비 · 다이소몰은 안 세요", () => {
    expect(shinhanHits([pay("쿠팡 3개월 할부", 300_000), pay("쿠팡", 300_000, { items: "무이자할부" }), pay("SK에너지 LPG", 50_000), pay("교보문고 광화문점", 30_000), pay("한의원", 20_000), pay("이마트 주차", 3_000), pay("다이소몰", 20_000), pay("알뜰주유소", 50_000)], SH.limits, yes).hits).toEqual([]);
    expect(shinhanHits([pay("이마트24 편의점", 9_000, {}, 19), pay("교보문고 온라인", 30_000), pay("피부과 의원", 20_000), pay("주유", 70_000)], SH.limits, yes).hits.map((h) => [h.area, h.off])).toEqual([["book", 1_500], ["medical", 1_000], ["fuel", 2_500], ["store", 900]]);
  });
  it("신한 예상: 사용처 이름 → 영역 (검토에서 틀렸던 이름들)", () => {
    const at = (memo: string, o: Partial<Pay> = {}) => { const k = areaOfPay(pay(memo, 30_000, o)); return k && `${k.area}${k.check ? "?" : ""}`; }, food = { category: "foodDining" }, auto = { auto: true };
    for (const [name, want] of Object.entries({
      "이마트": "mart", "이마트 성수점": "mart", "버거킹 이마트점": null, "이마트 푸드코트": null, "이마트 약국": null, "이마트24": "store", "이마트에브리데이": null, "이마트몰": null,
      "스타벅스 강남역점": "cafe", "스타벅스 이마트점": null, "인천공항 스타벅스": null, "현대백화점 투썸": null, "CU편의점": "store", "CU(역삼점)": "store", "GS 25": "store", "GS수퍼": null,
      "쿠팡 로켓프레시": "online", "쿠팡 충전기": "online", "쿠팡 전기세척기": "online", "쿠팡 로켓와우": "member", "쿠팡 멤버십": "member", "네이버플러스 멤버쉽": "member", "네이버플러스": "member", "네이버플러스 스토어": "online", "쿠팡플레이": null, "SSG랜더스필드": null,
      "교보문고": "book?", "교보문고 온라인서점": "book", "교보문고 광화문점": null, "예스24": "book", "연세내과": "medical", "강남세브란스": "medical", "병원 주차": "parking", "병원 편의점": null, "동물병원": null,
      "GS 칼텍스": "fuel", "에스오일": "fuel", "준오헤어": "hair", "다이슨 헤어드라이기": null, "카카오T": "taxi?", "카카오T 택시": "taxi", "인천공항 주차": "parking", "인천공항 주차대행": null, "이마트 주차": null,
      "클로드 프로": "abroad", "클로드 앱스토어": null, "유튜브 프리미엄": "sub", "유튜브 뮤직": null, "디즈니플러스": "sub", "디즈니랜드": null, "CGV": "movie", "CGV 콤보": null, "스타벅스 기프티콘": null, "신세계사이먼 여주": "outlet"
    })) expect([name, at(name)]).toEqual([name, want]);
    for (const [name, want] of Object.entries({ "김밥집": "food", "치킨 배달": null, "네이버페이": null, "동네 제과점": null, "현대백화점 식당": null, "버거킹 이마트점": null })) expect([name, at(name, food)]).toEqual([name, want]);
    for (const [name, want] of Object.entries({ "관리비(자동)": "bill", "가스비": "bill", "한전(자동)": "bill", "KT(자동)": "phone", "SK텔레콤": "phone", "LGU+ 통신비": "phone", "KT&G": null })) expect([name, at(name, auto)]).toEqual([name, want]);
  });
  it("장보기: 2년 차부터는 1년 1,000만원을 못 세니까 확인 필요 · 스피드메이트는 엔진오일만 3만원", () => {
    const mart = (ym: string) => tx({ id: ym, date: `${ym}-10`, memo: "이마트", amount: 50_000 }), g = SH.perks.find((p) => p.key === "groceries")!;
    const one = view(sh({ issued: "2027-01" }), "2027-12", [mart("2027-12")]), two = view(sh({ issued: "2027-01" }), "2028-01", [mart("2028-01")]);
    expect([perkOpen(one, g), one.received, perkOpen(two, g), two.received]).toEqual([true, 30_000, null, 0]);
    expect(["스피드메이트 타이어", "스피드메이트 엔진오일"].map((memo) => perkOf(sh({ issued: "2027-01" }), "2027-01", [tx({ memo, amount: 90_000 })], "engineOil").usedMonth)).toEqual([0, 1]);
  });
  it("신한 예상: 1일 2배는 묶음마다 첫 할인 하나 · 해외는 2배가 없고 다음 결제로 넘어가요", () => {
    const d = { date: "2027-02-01" };
    // 공식 예시: 10시 올리브영 20% · 14시 S-OIL 5% · 17시 다이소는 같은 영역이라 없음
    expect(shinhanHits([pay("올리브영", 30_000, d, 10), pay("S-OIL", 50_000, d, 14), pay("다이소", 20_000, d, 17)], SH.limits, yes).hits.map((h) => [h.area, h.off, !!h.twice])).toEqual([["goods", 6_000, true], ["fuel", 2_500, false]]);
    expect(shinhanHits([pay("클로드 맥스", 156_000, d, 9), pay("이마트", 60_000, d, 11)], SH.limits, yes).hits.map((h) => [h.area, h.off])).toEqual([["abroad", 2_500], ["mart", 10_000]]);
  });
  it("신한: 빠진 결제를 직접 넣고(시간대) 빼면(무이자할부) 그만큼만 바뀌어요", () => {
    const met = { "2026-12": { met: 400_000 } };
    const lunch = tx({ id: "l", memo: "김밥집", amount: 9_000, date: "2027-01-04", createdAt: new Date("2027-01-05T09:00:00").getTime() }), mall = tx({ id: "c", memo: "쿠팡", amount: 30_000, category: "livingOther" }), etc = tx({ id: "e", memo: "생활관", amount: 20_000, category: "livingOther" });
    const at = (picks: PayCard["picks"], key: string) => { const l = view(sh({ months: met, picks }), "2027-01", [lunch, mall, etc]).limits.find((x) => x.group.key === key)!; return [l.got, l.hits.map((h) => h.pay.id), l.others.map((o) => [o.pay.id, o.area, o.why])]; };
    expect(at({}, "time")).toEqual([0, [], [["l", "food", "time"], ["e", undefined, undefined]]]);
    expect(at({ time: { l: "food" } }, "time")).toEqual([900, ["l"], [["e", undefined, undefined]]]);
    expect(at({ daily: { c: false } }, "daily")).toEqual([0, [], [["c", undefined, "out"], ["l", undefined, undefined], ["e", undefined, undefined]]]);
    expect(at({ daily: { e: "mart" } }, "daily")).toEqual([5_000, ["c", "e"], [["l", undefined, undefined]]]);
  });
  it("신한: 카드사 금액을 반영한 뒤엔 그 뒤에 적은 결제만 더해요 (예전 결제를 넣고 빼거나 답을 바꿔도 그대로)", () => {
    const at = Date.parse("2027-01-10T12:00:00+09:00"), met = { "2026-12": { met: 400_000 } }, got = { daily: { n: 6_000, auto: 3_000, at } };
    const old = (id: string, memo: string) => tx({ id, memo, amount: 30_000, category: "livingOther", createdAt: at - 1 });
    const daily = (o: Partial<PayCard>, l: Transaction[]) => view(sh({ months: { ...met, "2027-01": { got } }, ...o }), "2027-01", l).limits.find((x) => x.group.key === "daily")!.got;
    const l = [old("m", "이마트"), old("e", "이름 모를 곳"), old("c", "클로드 맥스")];
    expect([daily({}, l), daily({ picks: { daily: { e: "goods" } } }, l), daily({ picks: { daily: { m: false } } }, l), daily({ answers: { global: true } }, l)]).toEqual([6_000, 6_000, 6_000, 6_000]);
    expect(daily({}, [...l, tx({ id: "n", memo: "쿠팡", amount: 20_000, category: "livingOther", date: "2027-01-11", createdAt: at + 1 })])).toBe(8_000);
  });
  it("신한: 금액이 모자란 추가는 이름으로 · 횟수를 넘긴 추가는 '횟수 초과'로 · 답을 바꾼 뒤 제외는 한 번에", () => {
    const o = (picks: PayCard["picks"], answers?: Record<string, boolean>) => sh({ months: { "2026-12": { met: 400_000 } }, picks, answers }), g = (c: PayCard, l: Transaction[], key: string) => view(c, "2027-01", l).limits.find((x) => x.group.key === key)!;
    const mart = tx({ id: "m", memo: "이마트", amount: 9_000, category: "livingOther" }), etc = (id: string) => tx({ id, memo: "가게", amount: 20_000, category: "livingOther" });
    expect([g(o({ movie: { m: "movie" } }), [mart], "movie").got, g(o({ movie: { m: "movie" } }), [mart], "daily").got, g(o({}), [mart], "movie").others]).toEqual([0, 900, []]);
    expect(g(o({ daily: { x: "goods", y: "goods" } }), [etc("x"), etc("y")], "daily").others.map((x) => [x.pay.id, x.why, x.hand])).toEqual([["y", "count", true]]);
    const phone = tx({ id: "p", memo: "LGU+ 통신비", amount: 50_000, auto: true, category: "livingOther" });
    expect([g(o({ auto: { p: "phone" } }), [phone], "auto").hits[0].auto, g(o({ auto: { p: "phone" } }, { phone: true }), [phone], "auto").hits[0].auto]).toEqual([false, true]);
  });
  it("신한: 지난달 실적이 모자라면 할인받은 결제도 영역 횟수도 없어요", () => {
    const l = view(sh({ months: { "2026-12": { met: 0 } } }), "2027-01", [tx({ id: "m", memo: "이마트", amount: 50_000, category: "livingOther" })]).limits.find((x) => x.group.key === "daily")!;
    expect([l.hits, l.over, l.others, l.areas.reduce((a, x) => a + x.used, 0), l.got]).toEqual([[], [], [], 0, 0]);
  });
  it("지난달 발급하고 이번 달에 등록한 카드: 라운지 실적은 모르니까 확인 필요 · 답하면 그대로", () => {
    const o = (met?: number) => view(sh({ issued: "2026-12", answers: { global: true }, ...(met === undefined ? {} : { months: { "2026-12": { met } } }) }), "2027-01", []), p = SH.perks.find((x) => x.key === "lounge")!;
    expect([o(), o(0), o(300_000)].map((v) => [v.real, perkOpen(v, p)])).toEqual([[null, null], [0, false], [300_000, true]]);
    expect(o(300_000).reached).toBe(400_000);
  });
  it("읽어 올 가장 이른 달: 리워드는 지난해 11월 · 아직 안 받은 이벤트의 시작 달", () => {
    const e = { name: "e", amount: 1, spend: 300_000, from: "2026-08-01", due: "2027-01-31" };
    expect([earliestNeeded([sh()], "2027-01"), earliestNeeded([sh({ events: { e } })], "2027-01"), earliestNeeded([sh({ events: { e: { ...e, got: { at: "2027-01-02", amount: 1 } } } })], "2027-01")]).toEqual(["2026-11", "2026-08", "2026-11"]);
    expect(earliestNeeded([sh({ events: { e } })], "2027-06")).toBe("2026-11");
  });
  it("앞날 혜택은 미리 안 세요: 리워드는 지급일부터 · 다음 달 결제", () => {
    const c = sh({ months: { "2027-01": { met: 1_800_000 } } }), ix = buildRefundIndex([tx({ id: "f", memo: "이마트", amount: 50_000, date: "2027-02-10", category: "livingOther" })]);
    const at = (today: string) => cardView(c, today.slice(0, 7), [...ix.byId.values()], ix.byId, true, ix.totals, today).received;
    expect([at("2027-01-15"), at("2027-03-19") - at("2027-02-28"), at("2027-03-20") - at("2027-03-19")]).toEqual([0, 0, 5_000]);
  });
  it("신한: 영역마다 남은 횟수 · 한도를 넘긴 결제", () => {
    const l = view(sh({ months: { "2026-12": { met: 400_000 } } }), "2027-01", ["02", "03", "04", "05", "06", "07"].map((d) => tx({ id: d, date: `2027-01-${d}`, memo: "쿠팡", amount: 50_000, category: "livingOther" }))).limits.find((x) => x.group.key === "daily")!;
    expect(l.areas.find((a) => a.area.key === "online")).toMatchObject({ used: 5, left: 0, last: "2027-01-06" });
    expect([l.hits.length, l.over.map((h) => h.pay.id), l.areas.find((a) => a.area.key === "mart")!.left]).toEqual([3, ["05", "06"], 5]);
  });
  it("신한 리워드: 지난달 150만 3천원 · 180만 5천원, 다음 달 20일 지급 · 받은 혜택엔 지급 달부터", () => {
    const o = (met: number, ym = "2027-02") => view(sh({ months: { "2027-01": { met } } }), ym, []);
    expect([1_200_000, 1_500_000, 1_800_000].map((n) => o(n).reward)).toEqual([{ off: 0, payAt: "2027-03-20" }, { off: 3_000, payAt: "2027-03-20" }, { off: 5_000, payAt: "2027-03-20" }]);
    expect([o(1_800_000).received, o(1_800_000, "2027-03").received]).toEqual([0, 5_000]);
  });
  it("신한 공항 라운지 · 발레: 해외겸용만 · 등록한 달은 없고 다음 달은 진짜 실적으로 (새 카드 면제가 안 돼요)", () => {
    const p = (key: string) => SH.perks.find((x) => x.key === key)!, g = { global: true }, n = { issued: "2027-01" };
    const at = (o: Partial<PayCard>, ym: string, l: Transaction[], key = "lounge") => perkOpen(view(sh(o), ym, l), p(key));
    expect(at({ ...n, answers: g }, "2027-01", [tx({ amount: 900_000 })])).toBe(false);
    expect([at({ ...n, answers: g }, "2027-02", [tx({ amount: 299_999 })]), at({ ...n, answers: g }, "2027-02", [tx({ amount: 300_000 })])]).toEqual([false, true]);
    expect([at(n, "2027-02", [tx({ amount: 300_000 })]), at({ ...n, answers: { global: false } }, "2027-02", [tx({ amount: 300_000 })])]).toEqual([null, false]);
    // 스피드메이트 · 테마파크는 새 카드면 그냥
    expect([at(n, "2027-01", [], "engineOil"), at(n, "2027-02", [], "everland")]).toEqual([true, true]);
    const v = view(sh({ answers: { global: false } }), "2027-02", []);
    expect([closedWhy(v, p("lounge")), closedWhy(view(sh({ ...n, answers: g }), "2027-01", []), p("lounge"))]).toEqual(["해외겸용 (Mastercard) 카드만", "사용 등록한 달은 제외"]);
  });
  it("THE 1 할인도 무이자할부면 안 세요", () => {
    expect(perkOf(the1({ months: ok12 }), "2027-01", [star("s1", "05", { items: "텀블러 무이자 할부" }), star("s2", "06")], "starbucks").pays.map((x) => x.id)).toEqual(["s2"]);
  });
  it("규칙 표: 한도는 작은 구간부터 · 월 횟수 ≤ 연 횟수 · 목표는 구간에 있는 값", () => {
    for (const r of CARD_RULES) {
      for (const g of r.limits) expect([...g.by].sort((a, b) => a[0] - b[0])).toEqual(g.by);
      for (const p of r.perks) expect(p.month ?? 1).toBeLessThanOrEqual(p.year ?? 99);
      if (r.monthlyGoal) expect(r.tiers).toContain(r.monthlyGoal);
      for (const n of r.goalChoices ?? []) expect(r.tiers).toContain(n);
    }
  });
});

describe("🎁 이벤트로 받을 돈", () => {
  const sh = (o: Partial<PayCard> = {}) => card({ kind: "shinhan-discount-plan-plus", monthlyGoal: 800_000, createdAt: 1, ...o });
  const preset = rulesOf("shinhan-discount-plan-plus")!.events!;
  const events = presetEvents(preset.items, 1);
  const T = "2027-01-15";
  const ev = (c: PayCard, l: Transaction[] = [], ym = "2027-01") => view(c, ym, l).events;
  it("신한 3건: 20만 · 1만 · 1만, 조건 마감 2/28 · 지급 3/31 · 뒤의 둘은 첫 번째를 먼저", () => {
    expect(preset.items.map((x) => [x.amount, x.due, x.payAt, x.needs ?? ""])).toEqual([[200_000, "2027-02-28", "2027-03-31", ""], [10_000, "2027-02-28", "2027-03-31", "sh2701-spend"], [10_000, "2027-02-28", "2027-03-31", "sh2701-spend"]]);
    expect([presetLeft([sh()], preset, T).length, presetLeft([sh(), card({ id: "z", events: { "sh2701-phone": events["sh2701-phone"] } })], preset, T).map((x) => x.id), presetLeft([sh()], preset, "2027-03-01").length]).toEqual([3, ["sh2701-spend", "sh2701-bill"], 0]);
  });
  it("금액 조건은 기간 안에 그 카드로 적은 지출로 (실적 제외 · 다른 카드 · 기간 밖은 빼고 · 환불은 결제한 날로)", () => {
    const c = sh({ events });
    const l = [tx({ id: "1", amount: 100_000 }), tx({ id: "2", amount: 50_000, memo: "아파트 관리비" }), tx({ id: "3", amount: 70_000, card: "b" }), tx({ id: "4", amount: 60_000, date: "2027-01-01" }), tx({ id: "5", amount: 90_000, date: "2027-03-01" }),
      tx({ id: "6", amount: 120_000, date: "2027-02-20" }), tx({ id: "r", amount: -20_000, date: "2027-03-05", refundOf: "6" })];
    const main = ev(c, l).find((x) => x.id === "sh2701-spend")!;
    expect([main.spent, main.left, main.met, eventState(main, T)]).toEqual([200_000, 40_000, false, "open"]);
    const done = ev(c, [...l, tx({ id: "7", amount: 40_000, date: "2027-02-28" })]);
    expect(done.map((x) => [x.id, x.met, x.wait ?? ""])).toEqual([["sh2701-spend", true, ""], ["sh2701-phone", false, ""], ["sh2701-bill", false, ""]]);
  });
  it("자동납부 조건은 직접 체크 · 첫 번째를 못 채우면 아직 · 마감 · 지급일이 지나면", () => {
    const on = { ...events, "sh2701-phone": { ...events["sh2701-phone"], met: true } };
    const wait = ev(sh({ events: on })).find((x) => x.id === "sh2701-phone")!;
    expect([wait.own, wait.met, wait.wait]).toEqual([true, false, "24만원 이용 캐시백"]);
    const ok = ev(sh({ events: on }), [tx({ amount: 240_000 })]), by = (k: string, d: string) => eventState(ok.find((x) => x.id === k)!, d);
    expect([by("sh2701-phone", "2027-03-31"), by("sh2701-phone", "2027-04-01"), by("sh2701-bill", "2027-02-28"), by("sh2701-bill", "2027-03-01")]).toEqual(["pay", "late", "open", "miss"]);
    expect([eventsDue(ok, "2027-02-28"), eventsDue(ok, "2027-03-01")]).toEqual([220_000, 210_000]);
  });
  it("받으면 실제 금액이 그 해 받은 혜택에 · 적은 지출이 오래돼 안 보여도 받음 그대로", () => {
    const got = { ...events, "sh2701-spend": { ...events["sh2701-spend"], got: { at: "2027-03-31", amount: 199_000 } } };
    const v = view(sh({ events: got }), "2027-06", []);
    expect([eventState(v.events[0], "2027-06-01"), eventsGot(v.events, "2027"), eventsGot(v.events, "2028"), v.received, eventsDue(v.events, T)]).toEqual(["got", 199_000, 0, 199_000, 20_000]);
  });
  it("먼저 채울 이벤트가 이어져 있으면 끝까지 따라가요 · 서로 가리켜도 안 멈춰요 · 지워졌으면 없는 것으로", () => {
    const e = (o: object) => ({ name: "이벤트", amount: 1_000, ...o });
    const met = (events: PayCard["events"]) => Object.fromEntries(ev(sh({ events })).map((x) => [x.id, x.met]));
    expect(met({ a: e({ met: true, needs: "b" }), b: e({ met: true, needs: "c" }), c: e({}) })).toEqual({ a: false, b: false, c: false });
    expect(met({ a: e({ met: true, needs: "b" }), b: e({ met: true, needs: "a" }) })).toEqual({ a: true, b: true });
    expect(met({ a: e({ met: true, needs: "gone" }) })).toEqual({ a: true });
  });
});
