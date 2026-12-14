import { CATEGORIES, normalizeCategory, type Category, type CategoryKey } from "../../lib/categories";
import { shiftMonth } from "../../lib/dates";
import { formatShort } from "../../lib/format";
import { josa } from "../../lib/josa";
import type { Transaction } from "../../lib/types";

export interface InsightRow {
  cat: Category;
  cur: number;
  /** 지난달 한 달 전체 (여러 달이면 한 달 평균) */
  avg: number;
  /** 지난달 대비 % 변화 (평균이 0이면 null) · 끝난 달에서 써요 */
  pct: number | null;
  /** 지난달 전체의 몇 %를 썼는지 (평균이 0이면 null) · 진행 중인 달에서 써요 */
  share: number | null;
  /** 넘음(지난달 전체보다 많이) · 빠름(오늘 위치보다 10%p 넘게 · 매일 쓰는 항목만) · 보통 */
  status: "over" | "fast" | "ok";
}

export interface Insights {
  /** 비교한 지난 달 수 (1~3) */
  months: number;
  /** 진행 중인 달이면 오늘 날짜 (끝난 달은 null) */
  cutoffDay: number | null;
  /** 진행 중인 달이면 오늘이 이 달의 몇 % 지점인지 (끝난 달은 null) */
  elapsedPct: number | null;
  rows: InsightRow[];
  /** key: 누르면 그 항목 내역 */
  lines: { text: string; tone: "good" | "bad" | "info"; key?: string }[];
  curTotal: number;
  avgTotal: number;
  /** 비교한 달이 기록을 중간부터 시작한 달뿐이면 안내 (예: "11월은 22일부터 기록해서 적게 보일 수 있어요") */
  partialNote?: string;
}

// 🔁 정기 결제는 비교에서 빼요 (12월부터 고정지출이라, 예전 달도 같이 빼야 같은 기준이에요)
const sumBy = (txs: Transaction[]) => {
  const out = Object.fromEntries(CATEGORIES.map((c) => [c.key, 0])) as Record<CategoryKey, number>;
  txs.forEach((t) => { if (!t.auto) out[normalizeCategory(t.category)] += Number(t.amount) || 0; });
  return out;
};

/**
 * 이번 달(ym) 카테고리별 지출을 최근 최대 3개월(한 달 전체)과 비교해요.
 * - 끝난 달: 한 달 vs 한 달 (▲▼ %)
 * - 진행 중인 달(cutoffDay): 지난달 '전체'를 기준선으로 지금까지 몇 %를 썼는지 + 오늘 위치 (11/30까지는 같은 날짜까지끼리 비교했어요)
 * 기록이 하나도 없는 달은 평균에서 빼요 (앱을 쓰기 전 달).
 */
export function buildInsights(ym: string, cur: Transaction[], history: Transaction[], cutoffDay: number | null, maxMonths = 3): Insights | null {
  // 기록을 중간부터 시작한 첫 달(예: 11/22부터)은 한 달 전체가 아니라 적게 나와요 → 다른 달이 있으면 빼요
  const first = history.reduce<string | null>((m, t) => (t.date && (!m || t.date < m) ? t.date : m), null);
  const partialKey = first && Number(first.slice(8, 10)) > 10 ? first.slice(0, 7) : null;
  const found: { key: string; list: Transaction[] }[] = [];
  for (let i = 1; i <= maxMonths; i++) {
    const key = shiftMonth(ym, -i);
    const list = history.filter((t) => t.date && t.date.startsWith(key));
    if (list.length) found.push({ key, list });
  }
  if (!found.length) return null;
  const full = found.filter((m) => m.key !== partialKey);
  const months = (full.length ? full : found).map((m) => m.list);
  const partialNote = !full.length && partialKey
    ? `${Number(partialKey.slice(5))}월은 ${Number(first!.slice(8, 10))}일부터 기록해서 적게 보일 수 있어요` : undefined;

  const [y, m] = ym.split("-").map(Number);
  const dim = new Date(y, m, 0).getDate();
  const elapsedPct = cutoffDay ? Math.round((Math.min(cutoffDay, dim) / dim) * 100) : null;

  const curSum = sumBy(cur);
  const avgSum = Object.fromEntries(CATEGORIES.map((c) => [c.key, 0])) as Record<CategoryKey, number>;
  months.forEach((list) => { const s = sumBy(list); CATEGORIES.forEach((c) => { avgSum[c.key] += s[c.key] / months.length; }); });

  const rows: InsightRow[] = CATEGORIES
    .map((cat) => {
      const c = curSum[cat.key];
      const a = Math.round(avgSum[cat.key]);
      const share = a > 0 ? Math.round((c / a) * 100) : null;
      let status: InsightRow["status"] = "ok";
      if (a > 0 && c > a) status = "over";
      else if (elapsedPct !== null && cat.paced && share !== null && share > elapsedPct + 10) status = "fast";
      return { cat, cur: c, avg: a, pct: a > 0 ? Math.round(((c - a) / a) * 100) : null, share, status };
    })
    .filter((r) => r.cur > 0 || r.avg > 0)
    .sort((a, b) => Math.max(b.cur, b.avg) - Math.max(a.cur, a.avg));

  const n = months.length;
  const base = n === 1 ? "지난달" : `${n}개월 평균`;
  const lines: Insights["lines"] = [];
  const fresh = rows.filter((r) => r.avg === 0 && r.cur >= 10000).sort((a, b) => b.cur - a.cur);

  if (elapsedPct === null) {
    // 끝난 달: 의미 있는 변화만 (20% 이상 + 1만원 이상 차이)
    const ups = rows.filter((r) => r.pct !== null && r.pct >= 20 && r.cur - r.avg >= 10000).sort((a, b) => (b.cur - b.avg) - (a.cur - a.avg));
    const downs = rows.filter((r) => r.pct !== null && r.pct <= -20 && r.avg - r.cur >= 10000).sort((a, b) => (b.avg - b.cur) - (a.avg - a.cur));
    ups.slice(0, 2).forEach((r) => lines.push({ key: r.cat.key, tone: "bad", text: `${r.cat.short}에 ${base}보다 ${r.pct}% 더 썼어요 (+${formatShort(r.cur - r.avg)})` }));
    downs.slice(0, 2).forEach((r) => lines.push({ key: r.cat.key, tone: "good", text: `${josa(r.cat.short, "은", "는")} ${base}보다 ${Math.abs(r.pct!)}% 아꼈어요 (−${formatShort(r.avg - r.cur)})` }));
  } else {
    // 진행 중인 달: 지난달 전체를 기준선으로
    const e = elapsedPct / 100;
    const whole = n === 1 ? "지난달 전체" : "한 달 평균";
    const over = rows.filter((r) => r.status === "over" && r.cur - r.avg >= 10000).sort((a, b) => (b.cur - b.avg) - (a.cur - a.avg));
    // 빠름: 매일 쓰는 항목만, 오늘 위치보다 20%p 넘게 + 1만원 넘게 앞서면
    const fast = rows.filter((r) => r.status !== "over" && r.cat.paced && r.share !== null && r.share >= elapsedPct + 20 && r.cur - r.avg * e >= 10000)
      .sort((a, b) => (b.cur - b.avg * e) - (a.cur - a.avg * e));
    // 여유: 달이 30% 넘게 지났는데 오늘 위치보다 25%p 넘게 + 1만원 넘게 덜 썼으면 (월초엔 다 적게 보여서 안 띄워요)
    const slow = elapsedPct >= 30
      ? rows.filter((r) => r.cat.paced && r.share !== null && r.share <= elapsedPct - 25 && r.avg * e - r.cur >= 10000)
        .sort((a, b) => (b.avg * e - b.cur) - (a.avg * e - a.cur))
      : [];
    [...over.map((r) => ({ key: r.cat.key, tone: "bad" as const, text: `${josa(r.cat.short, "은", "는")} 벌써 ${whole}보다 ${formatShort(r.cur - r.avg)} 더 썼어요` })),
      ...fast.map((r) => ({ key: r.cat.key, tone: "bad" as const, text: `${josa(r.cat.short, "은", "는")} 벌써 ${whole}의 ${r.share}%를 썼어요 (이 달은 ${elapsedPct}% 지났어요)` }))]
      .slice(0, 2).forEach((l) => lines.push(l));
    slow.slice(0, 2).forEach((r) => lines.push({ key: r.cat.key, tone: "good", text: `${josa(r.cat.short, "은", "는")} ${whole}의 ${r.share}%만 썼어요 · 여유 있어요` }));
  }
  fresh.slice(0, 1).forEach((r) => lines.push({ key: r.cat.key, tone: "info", text: `${josa(r.cat.short, "은", "는")} 평소엔 거의 안 쓰던 곳이에요 (${formatShort(r.cur)})` }));

  const curTotal = rows.reduce((t, r) => t + r.cur, 0);
  const avgTotal = rows.reduce((t, r) => t + r.avg, 0);
  if (!lines.length) lines.push({ tone: "info", text: elapsedPct === null ? `${base}과 비슷하게 썼어요. 안정적이에요 👌` : `${base}과 비슷한 속도로 쓰고 있어요. 안정적이에요 👌` });
  return { months: n, cutoffDay, elapsedPct, rows, lines, curTotal, avgTotal, partialNote };
}
