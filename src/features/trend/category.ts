// 📈 항목별 흐름: 항목마다 달별 합계(꺾은선) + 한 달 안에서 날짜별로 쌓이는 돈 (지출 흐름 · 카테고리 비교처럼 정기 결제는 빼요)
import { CATEGORIES, normalizeCategory, type Category } from "../../lib/categories";
import { shiftMonth } from "../../lib/dates";
import { isHousehold, type Transaction } from "../../lib/types";

/** 작은 꺾은선에 넣는 달 수 · 큰 화면에 넣는 달 수 */
export const TILE_MONTHS = 6;
export const SHEET_MONTHS = 12;

/** done = 한 달을 다 기록한 달 · partial = 중간부터 기록한 첫 달 · live = 아직 안 끝난 달 */
export type MonthState = "done" | "partial" | "live";
export interface CatMonth { ym: string; m: number; total: number; state: MonthState }

const isTrend = (t: Transaction) => isHousehold(t) && !t.auto;
const monthOf = (t: Transaction) => String(t.date || "").slice(0, 7);
/** 이 항목 · 이 달 기록인지 (그래프 숫자와 눌러서 나오는 내역이 같은 기준) */
export const inCatMonth = (key: string, ym: string) => (t: Transaction) => isTrend(t) && monthOf(t) === ym && normalizeCategory(t.category) === key;

/** 중간부터(11일 뒤) 기록하기 시작한 첫 달 */
export const partialMonthOf = (firstRecord: string | null) => (firstRecord && Number(firstRecord.slice(8, 10)) > 10 ? firstRecord.slice(0, 7) : null);

/**
 * 보고 있는 달까지 최근 n개월의 달별 합계 (기록을 시작한 달부터 · 안 쓴 달은 0)
 * @param past 보고 있는 달 이전 기록 · cur 보고 있는 달 기록(실시간)
 */
export function catMonths(ym: string, n: number, past: Transaction[], cur: Transaction[], todayYm: string, firstRecord: string | null): Map<string, CatMonth[]> {
  const sums = new Map<string, Map<string, number>>();
  const used = new Set<string>();
  let firstSeen = ym;
  const months = Array.from({ length: n }, (_, i) => shiftMonth(ym, i - (n - 1)));
  const add = (t: Transaction) => {
    const m = monthOf(t);
    if (!isTrend(t) || m < months[0] || m > ym) return;
    if (m < firstSeen) firstSeen = m;
    const key = normalizeCategory(t.category);
    used.add(key);
    const by = sums.get(key) || new Map<string, number>();
    by.set(m, (by.get(m) || 0) + (Number(t.amount) || 0));
    sums.set(key, by);
  };
  past.filter((t) => monthOf(t) !== ym).forEach(add);
  cur.forEach(add);
  const start = firstRecord ? firstRecord.slice(0, 7) : firstSeen;
  const partial = partialMonthOf(firstRecord);
  const shown = months.filter((m) => m >= start || m === ym);
  return new Map(CATEGORIES.filter((c) => used.has(c.key)).map((c) => [c.key, shown.map((m) => ({
    ym: m, m: Number(m.slice(5)), total: sums.get(c.key)?.get(m) || 0,
    state: m >= todayYm ? "live" as const : m === partial ? "partial" as const : "done" as const
  }))]));
}

/** 보여줄 항목 (기록이 있는 것만 · 항목 순서대로) */
export const trendCategories = (map: Map<string, CatMonth[]>): Category[] => CATEGORIES.filter((c) => map.has(c.key));

/** 한 달을 다 기록한 달의 평균 (두 달부터) */
export function catAverage(list: CatMonth[]): number | null {
  const done = list.filter((x) => x.state === "done");
  return done.length < 2 ? null : Math.round(done.reduce((s, x) => s + x.total, 0) / done.length);
}

/** 1일부터 to일까지 날짜별로 쌓인 돈 (배열 0번 = from일) */
export function cumulative(txs: Transaction[], key: string, ym: string, to: number, from = 1): number[] {
  const byDay = new Map<number, number>();
  txs.filter(inCatMonth(key, ym)).forEach((t) => {
    const d = Number(String(t.date).slice(8, 10));
    byDay.set(d, (byDay.get(d) || 0) + (Number(t.amount) || 0));
  });
  let sum = 0;
  const out: number[] = [];
  for (let d = 1; d <= to; d++) { sum += byDay.get(d) || 0; if (d >= from) out.push(sum); }
  return out;
}

/** 이 달에서 이 항목을 마지막으로 쓴 날 (앞날로 적어둔 기록까지 선에 넣으려고) */
export const lastDayOf = (txs: Transaction[], key: string, ym: string) =>
  txs.filter(inCatMonth(key, ym)).reduce((d, t) => Math.max(d, Number(String(t.date).slice(8, 10)) || 0), 0);

/** 세로 눈금 맨 위: 딱 떨어지는 수 (1 · 2 · 4 · 6 · 8 · 10 × 10ⁿ) */
export function niceMax(v: number): number {
  if (v <= 0) return 10000;
  const p = 10 ** Math.floor(Math.log10(v));
  return ([1, 2, 4, 6, 8, 10].find((k) => k * p >= v) || 10) * p;
}
