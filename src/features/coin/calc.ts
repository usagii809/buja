// ₿ 비트코인 모으기 계산 (v3.4.196 · 2027-01-01 태형). 시각은 모두 한국 시각 (폰이 외국 시간이어도 업비트와 같게)
import { nextDay } from "../../lib/dates";

/** 하루에 산 것 (그 시각 시세로 계산한 예상값): p 산 가격 · w 낸 돈 · q 산 수량 */
export interface CoinDay { p: number; w: number; q: number }
export interface Coin {
  /** 한 번에 사는 금액 */
  amount: number;
  /** 사는 시각 (HH:MM · 5분 단위 · 업비트는 그때부터 5분 안에 사요) */
  time: string;
  /** 업비트 금액으로 맞춘 것: date까지 산 것의 합계 */
  base: { date: string; won: number; qty: number };
  /** 이 날부터 저절로 쌓아요 */
  from: string;
  /** 있으면 멈춤: 이 날까지만 쌓아요 */
  until?: string;
  days?: Record<string, CoinDay>;
}

const DAY = 86400000;
/** 5분 동안 사고 + 1분 뒤면 그날 산 것으로 쳐요 */
const DONE_AFTER = 6;
const kst = (ms: number) => new Date(ms + 9 * 3600000).toISOString();
export const kstDate = (ms: number) => kst(ms).slice(0, 10);
export const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const nowMinutes = (ms: number) => minutesOf(kst(ms).slice(11, 16));

/** 가장 최근에 사는 시각이 지난 날 */
export const lastDue = (ms: number, time: string) => kstDate(nowMinutes(ms) >= minutesOf(time) + DONE_AFTER ? ms : ms - DAY);
/** 지금 사는 중인지 (이때 맞추면 오늘 것이 들어간 금액인지 알 수 없어요) */
export const buyingNow = (ms: number, time: string) => { const d = nowMinutes(ms) - minutesOf(time); return d >= 0 && d < DONE_AFTER; };
/** 다음에 사는 날 */
export const nextDue = (ms: number, time: string) => nextDay(lastDue(ms, time));
/** 그날 사기 시작하는 시각 · 끝나는 시각 (ms) */
export const buyAt = (date: string, time: string) => Date.parse(`${date}T${time}:00+09:00`);

/** 아직 안 쌓은 날 (오래된 날부터) */
export function pendingDays(c: Coin, ms: number, max = 400): string[] {
  const due = lastDue(ms, c.time), end = c.until && c.until < due ? c.until : due;
  const after = nextDay(c.base.date), out: string[] = [];
  for (let d = after > c.from ? after : c.from; d <= end && out.length < max; d = nextDay(d)) if (!c.days?.[d]) out.push(d);
  return out;
}

/**
 * 업비트 금액이 어느 날까지 산 것인지. 창을 연 때와 저장하는 때 사이에 사는 시각이 끼면 오늘 것이 들어간 금액인지 알 수 없어서 안 정해요
 * buying = 지금 사는 중 · passed = 적는 사이에 한 번 샀음 (금액을 다시 보고 저장)
 */
export function fitDate(c: Coin | null, time: string, opened: number, now: number): string | "buying" | "passed" {
  const due = lastDue(now, time);
  if (!c?.until) {
    if (buyingNow(now, time)) return "buying";
    if (buyingNow(opened, time) || lastDue(opened, time) !== due) return "passed";
  }
  // 오늘 쌓은 뒤 사는 시각을 늦게 바꿨어도 이미 쌓은 날 앞으로는 안 가요 (두 번 세지 않게)
  return [due, c?.base.date ?? "", ...Object.keys(c?.days ?? {})].sort().at(-1)!;
}

/** 소수점 8자리 (업비트 수량) */
export const round8 = (n: number) => Math.round(n * 1e8) / 1e8;
export const dayOf = (price: number, amount: number): CoinDay => ({ p: Math.round(price), w: amount, q: round8(amount / price) });

export interface CoinTotal { won: number; qty: number; avg: number; /** 맞춘 뒤 저절로 쌓은 날 수 */ added: number }
/** 지금까지 모은 것 = 맞춘 금액 + 그 뒤에 쌓은 날 */
export function coinTotal(c: Coin): CoinTotal {
  const days = Object.entries(c.days ?? {}).filter(([d]) => d > c.base.date).map(([, x]) => x);
  const won = days.reduce((s, x) => s + x.w, c.base.won), qty = round8(days.reduce((s, x) => s + x.q, c.base.qty));
  return { won, qty, avg: qty > 0 ? won / qty : 0, added: days.length };
}
/** 지금 시세로 얼마인지 (업비트처럼 원 아래는 버려요) */
export function coinValue(t: CoinTotal, price: number) {
  const value = Math.floor(round8(t.qty * price)), profit = value - t.won;
  return { value, profit, pct: t.won > 0 ? (profit / t.won) * 100 : 0 };
}

/** ₿ 이 달부터 비트코인 산 돈을 고정지출로 쳐요 (2026년 12월까지 결과는 그대로 · v3.7.204 · 2027-01-02 태형) */
export const COIN_FIXED_FROM = "2027-01";
/**
 * 그 달에 비트코인으로 나가는 돈 (이미 산 날 + 그 달에 살 날 · 정기 결제처럼 한 달 치를 미리 빼요)
 * - 쌓은 날은 그날 낸 돈, 아직 안 산 날은 지금 금액
 * - 등록하기 전에 산 날(맞춘 금액에 들어 있어요)은 맞춘 금액으로 살 수 있던 날 수까지만. 멈춘 동안은 빼요
 * 위젯(buja-widget.js의 coinMonth)도 같은 규칙이에요
 */
export function coinMonth(c: Coin | null | undefined, ym: string): { won: number; days: number } {
  const out = { won: 0, days: 0 };
  if (!c || ym < COIN_FIXED_FROM) return out;
  const first = Object.keys(c.days ?? {}).sort()[0];
  const firstWon = first ? c.days![first].w : c.amount;
  const upTo = first && first <= c.base.date ? Date.parse(first) / DAY - 1 : Date.parse(c.base.date) / DAY;
  // 맞춘 금액에서 쌓은 날 몫을 빼면 등록하기 전에 산 돈 → 몇 날 치인지
  const early = Math.floor((c.base.won - Object.entries(c.days ?? {}).reduce((s, [d, x]) => (d <= c.base.date ? s + x.w : s), 0)) / firstWon);
  for (let d = `${ym}-01`; d.slice(0, 7) === ym; d = nextDay(d)) {
    const before = (!first || d < first) && d <= c.base.date && upTo - Date.parse(d) / DAY < early;
    const won = c.days?.[d]?.w ?? (c.until && d > c.until ? 0 : d >= c.from ? c.amount : before ? firstWon : 0);
    if (won > 0) { out.won += won; out.days++; }
  }
  return out;
}

/** 적은 글자 → 수량 (숫자가 아니면 0) */
export const parseQty = (s: string) => { const n = Number(s.replace(/[^\d.]/g, "")); return Number.isFinite(n) ? round8(n) : 0; };
export const formatQty = (n: number) => `${n.toFixed(8)}개`;
/** +22,456원 · -1,200원 · 0원 */
export const signedKRW = (n: number) => `${n > 0 ? "+" : n < 0 ? "-" : ""}${Math.abs(Math.round(n)).toLocaleString("ko-KR")}원`;
export const signedPct = (n: number) => { const s = Math.abs(n).toFixed(2); return `${s === "0.00" ? "" : n > 0 ? "+" : "-"}${s}%`; };
/** 오르면 빨강 · 내리면 파랑 (업비트와 같게) */
export const upDown = (n: number) => (n > 0 ? "text-toss-red" : n < 0 ? "text-toss-blue" : "text-toss-sub");
export const timeLabel = (time: string) => { const m = minutesOf(time), h = Math.floor(m / 60); return `${h < 12 ? "오전" : "오후"} ${h % 12 || 12}:${time.slice(3, 5)}`; };
export const dateLabel = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`;
/** 5분 단위로 내림 */
export const fiveMinutes = (time: string) => `${time.slice(0, 3)}${String(Math.floor(Number(time.slice(3, 5)) / 5) * 5).padStart(2, "0")}`;

/** 저장된 글 → 모으기 (모르는 모양이면 null) */
export function normalizeCoin(raw: unknown): Coin | null {
  const r = raw as Partial<Coin> | null | undefined;
  const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
  const num = (v: unknown) => (Number.isFinite(Number(v)) ? Math.max(0, Number(v)) : 0);
  if (!r || typeof r !== "object" || !r.base || !isDate(r.base.date) || !(Number(r.amount) > 0) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(String(r.time))) return null;
  const days = Object.entries(r.days && typeof r.days === "object" ? r.days : {})
    .filter(([d, x]) => isDate(d) && x && Number(x.p) > 0 && Number(x.w) > 0 && Number(x.q) > 0)
    .map(([d, x]) => [d, { p: Number(x.p), w: Number(x.w), q: Number(x.q) }]);
  return {
    amount: Number(r.amount), time: String(r.time), base: { date: r.base.date, won: num(r.base.won), qty: num(r.base.qty) },
    from: isDate(r.from) ? r.from : nextDay(r.base.date), ...(isDate(r.until) ? { until: r.until } : {}), days: Object.fromEntries(days)
  };
}

/** 업비트 5분 봉에서 그 시각에 산 가격: 5분 동안 거래된 평균가 */
export interface Candle { candle_date_time_utc: string; trade_price: number; candle_acc_trade_price: number; candle_acc_trade_volume: number }
export const candlePrice = (c: Candle) => (c.candle_acc_trade_volume > 0 ? c.candle_acc_trade_price / c.candle_acc_trade_volume : c.trade_price);
export const candleAt = (c: Candle) => Date.parse(`${c.candle_date_time_utc}Z`);
