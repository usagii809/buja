import { describe, expect, it } from "vitest";
import { buyingNow, candleAt, candlePrice, coinTotal, coinValue, dayOf, fitDate, fiveMinutes, formatQty, lastDue, nextDue, normalizeCoin, parseQty, pendingDays, signedKRW, signedPct, timeLabel, buyAt, type Coin } from "../features/coin/calc";
import { parseBackup } from "../data/db";

const at = (s: string) => Date.parse(`${s}+09:00`);
// 가짜 모으기: 1월 1일까지 100만원 · 0.02개, 매일 1만원
const coin = (o: Partial<Coin> = {}): Coin => ({ amount: 10000, time: "14:30", base: { date: "2027-01-01", won: 1000000, qty: 0.02 }, from: "2027-01-02", ...o });

describe("₿ 사는 날", () => {
  it("5분이 다 지나야 그날 산 것으로 친다 (한국 시각)", () => {
    expect(lastDue(at("2027-01-02T14:29:59"), "14:30")).toBe("2027-01-01");
    expect(lastDue(at("2027-01-02T14:35:59"), "14:30")).toBe("2027-01-01");
    expect(lastDue(at("2027-01-02T14:36:00"), "14:30")).toBe("2027-01-02");
    expect(nextDue(at("2027-01-31T20:00:00"), "14:30")).toBe("2027-02-01");
  });
  it("자정 바로 앞에 사도 날짜가 안 밀린다", () => {
    expect(lastDue(at("2027-01-02T23:59:00"), "23:55")).toBe("2027-01-01");
    expect(lastDue(at("2027-01-03T00:00:00"), "23:55")).toBe("2027-01-02");
    expect(lastDue(at("2027-01-03T00:03:00"), "00:00")).toBe("2027-01-02");
  });
  it("사는 중인 5분은 맞추기를 막는다", () => {
    expect(buyingNow(at("2027-01-02T14:29:00"), "14:30")).toBe(false);
    expect(buyingNow(at("2027-01-02T14:30:00"), "14:30")).toBe(true);
    expect(buyingNow(at("2027-01-02T14:36:00"), "14:30")).toBe(false);
  });
  it("적는 사이에 사는 시각이 지나면 금액을 다시 보게 한다", () => {
    const fit = (a: string, b: string, c: Coin | null = coin()) => fitDate(c, "14:30", at(`2027-01-05T${a}`), at(`2027-01-05T${b}`));
    expect(fit("14:00:00", "14:10:00")).toBe("2027-01-04");
    expect(fit("14:25:00", "14:34:00")).toBe("buying");
    expect(fit("14:25:00", "14:40:00")).toBe("passed");
    expect(fit("14:33:00", "14:40:00")).toBe("passed");
    expect(fit("14:40:00", "14:41:00", null)).toBe("2027-01-05");
    expect(fit("14:25:00", "14:40:00", coin({ until: "2027-01-03" }))).toBe("2027-01-05");
  });
  it("오늘 쌓은 뒤 시각을 늦게 바꾸고 맞춰도 오늘을 두 번 안 센다", () => {
    const c = coin({ time: "20:00", from: "2027-01-05", days: { "2027-01-05": dayOf(5e7, 10000) } });
    const date = fitDate(c, "20:00", at("2027-01-05T16:00:00"), at("2027-01-05T16:01:00"));
    expect(date).toBe("2027-01-05");
    expect(coinTotal({ ...c, base: { date, won: 1100000, qty: 0.022 } }).won).toBe(1100000);
  });
  it("맞춘 다음 날부터 안 쌓은 날만", () => {
    expect(pendingDays(coin(), at("2027-01-01T20:45:00"))).toEqual([]);
    expect(pendingDays(coin(), at("2027-01-04T15:00:00"))).toEqual(["2027-01-02", "2027-01-03", "2027-01-04"]);
    expect(pendingDays(coin({ days: { "2027-01-03": dayOf(5e7, 10000) } }), at("2027-01-04T10:00:00"))).toEqual(["2027-01-02"]);
  });
  it("멈춘 동안은 안 쌓고, 다시 시작하면 그날부터", () => {
    expect(pendingDays(coin({ until: "2027-01-02" }), at("2027-01-10T15:00:00"))).toEqual(["2027-01-02"]);
    expect(pendingDays(coin({ from: "2027-01-09" }), at("2027-01-10T15:00:00"))).toEqual(["2027-01-09", "2027-01-10"]);
  });
});

describe("₿ 모은 돈 · 수익률", () => {
  it("맞춘 금액 + 그 뒤에 쌓은 날 (맞추기 전에 쌓은 날은 두 번 안 센다)", () => {
    const days = { "2027-01-01": dayOf(4e7, 10000), "2027-01-02": dayOf(5e7, 10000), "2027-01-03": dayOf(4e7, 10000) };
    const t = coinTotal(coin({ days }));
    expect(t.won).toBe(1020000);
    expect(t.qty).toBe(0.02045); // 0.02 + 0.0002 + 0.00025
    expect(t.added).toBe(2);
    // 0.02045 × 5,500만 = 1,124,750 → +104,750 (10.27%)
    const v = coinValue(t, 5.5e7);
    expect(v).toMatchObject({ value: 1124750, profit: 104750 });
    expect(signedPct(v.pct)).toBe("+10.27%");
  });
  it("원 아래는 버린다 (업비트와 같게) · 잃으면 마이너스", () => {
    const t = coinTotal(coin({ base: { date: "2027-01-01", won: 100000, qty: 0.00123457 } }));
    expect(coinValue(t, 66888000).value).toBe(82577); // 82,577.92
    expect(signedKRW(coinValue(t, 66888000).profit)).toBe("-17,423원");
  });
  it("0부터 시작해도 나누기가 안 깨진다", () => {
    const t = coinTotal(coin({ base: { date: "2027-01-01", won: 0, qty: 0 } }));
    expect(t.avg).toBe(0);
    expect(coinValue(t, 5e7)).toEqual({ value: 0, profit: 0, pct: 0 });
  });
  it("산 가격은 5분 동안 거래된 평균가", () => {
    const c = { candle_date_time_utc: "2027-01-01T05:30:00", trade_price: 66547000, candle_acc_trade_price: 78984402.92033, candle_acc_trade_volume: 1.18713814 };
    expect(Math.round(candlePrice(c))).toBe(66533456);
    expect(candleAt(c)).toBe(buyAt("2027-01-01", "14:30"));
    expect(candlePrice({ ...c, candle_acc_trade_volume: 0 })).toBe(66547000);
  });
});

describe("₿ 글자 · 저장", () => {
  it("적은 수량 읽기", () => {
    expect(parseQty("0.00930724")).toBe(0.00930724);
    expect(parseQty("")).toBe(0);
    expect(parseQty(".")).toBe(0);
    expect(formatQty(0.0000001)).toBe("0.00000010개");
    expect(fiveMinutes("14:33")).toBe("14:30");
    expect([timeLabel("00:05"), timeLabel("12:00"), timeLabel("14:30")]).toEqual(["오전 12:05", "오후 12:00", "오후 2:30"]);
    expect([signedPct(-0.001), signedPct(-1.5), signedKRW(0)]).toEqual(["0.00%", "-1.50%", "0원"]);
  });
  it("모르는 모양은 없는 것으로 · 깨진 날은 뺀다", () => {
    expect(normalizeCoin(null)).toBeNull();
    expect(normalizeCoin({ amount: 1, time: "25:00", base: { date: "2027-01-01" } })).toBeNull();
    const c = normalizeCoin({ ...coin(), days: { "2027-01-02": { p: 5e7, w: 10000, q: 0.0002 }, bad: 1, "2027-01-03": { p: 0, w: 1, q: 1 } } });
    expect(Object.keys(c!.days!)).toEqual(["2027-01-02"]);
  });
  it("백업에서 그대로 돌아온다", () => {
    const c = normalizeCoin(coin({ until: "2027-01-05", days: { "2027-01-02": dayOf(5e7, 10000) } }));
    expect(parseBackup(JSON.parse(JSON.stringify({ coin: c }))).coin).toEqual(c);
    expect(parseBackup({}).coin).toBeNull();
  });
});
