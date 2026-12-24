// 📊 예산 채우기: 최근에 끝난 달(최대 3개월)에 쓴 만큼으로 예산 칸을 채워요 (v3.2.152 · 12/24 태형)
import { CATEGORIES, MONTH_ONLY, RESERVE_KEY, budgetOf, groupBudgetKey, groupPlanOf, GROUPS, isNoBudget, isReserveMember, normalizeCategory, type Budget } from "../../lib/categories";
import { shiftMonth } from "../../lib/dates";
import { isHousehold, type Transaction } from "../../lib/types";

export const SUGGEST_MONTHS = 3;

export interface SpendAverage {
  /** 평균에 넣은 달 (오래된 달부터) */
  months: string[];
  /** 항목별 한 달 평균 (정기 결제 · 회사 돈 · 상품권 빼고 · 💰 예비비에서 쓰는 항목은 예비비로) */
  avg: Record<string, number>;
}

/**
 * 끝난 달 중 한 달을 다 기록한 달만 써요: 기록을 달 중간(11일 뒤)부터 시작한 첫 달은 적게 나와서 빼요 (카테고리 비교와 같은 기준)
 * 쓸 달이 없으면 null (버튼도 안 보여요)
 */
export function spendAverage(txs: Transaction[], thisYm: string, firstRecord: string | null): SpendAverage | null {
  if (!firstRecord) return null;
  const firstFull = Number(firstRecord.slice(8, 10)) > 10 ? shiftMonth(firstRecord.slice(0, 7), 1) : firstRecord.slice(0, 7);
  const list = txs.filter((t) => isHousehold(t) && !t.auto && t.date);
  const months: string[] = [];
  for (let i = SUGGEST_MONTHS; i >= 1; i--) {
    const ym = shiftMonth(thisYm, -i);
    if (ym >= firstFull && list.some((t) => t.date.startsWith(ym))) months.push(ym);
  }
  if (!months.length) return null;
  const use = new Set(months);
  const avg: Record<string, number> = {};
  list.forEach((t) => {
    if (!use.has(t.date.slice(0, 7))) return;
    const k = normalizeCategory(t.category);
    const to = isReserveMember(k) ? RESERVE_KEY : k;
    avg[to] = (avg[to] || 0) + (Number(t.amount) || 0) / months.length;
  });
  return { months, avg };
}

/** 예산답게 올림: 10만원부터는 만원 단위, 그 아래는 천원 단위 */
export const roundBudget = (n: number) => { const u = n >= 100000 ? 10000 : 1000; return Math.ceil(Math.round(n) / u) * u; };

/**
 * 평균으로 채운 예산. 안 쓴 항목 · 정기 결제만 항목 · ✉️ 경조사비(그 달에만) · 수입 · 고정지출은 그대로 둬요
 * 📦 묶음 예산이 있는 묶음은 묶음 예산을 채우고, 세부 예산은 이미 적어둔 항목만 (나머지를 같이 쓰는 방식 그대로)
 */
export function fillBudget(draft: Budget, avg: Record<string, number>): Budget {
  const out: Budget = { ...draft };
  const usable = (k: string) => (avg[k] || 0) > 0 && !isNoBudget(k) && !MONTH_ONLY.includes(k);
  GROUPS.forEach((g) => {
    const cats = CATEGORIES.filter((c) => c.group === g.key);
    const plan = groupPlanOf(draft, g.key);
    cats.forEach((c) => { if (usable(c.key) && (!plan || budgetOf(draft, c.key) > 0)) out[c.key] = roundBudget(avg[c.key]); });
    if (!plan) return;
    const spent = cats.reduce((s, c) => s + (usable(c.key) ? avg[c.key] : 0), 0);
    const detail = cats.reduce((s, c) => s + (MONTH_ONLY.includes(c.key) ? 0 : budgetOf(out, c.key)), 0);
    if (spent > 0) out[groupBudgetKey(g.key)] = Math.max(roundBudget(spent), detail);
  });
  return out;
}

/** 버튼 글자: "9~11월 평균으로 채우기" · 한 달뿐이면 "12월에 쓴 만큼 채우기" */
export function suggestLabel(months: string[]): string {
  const m = (ym: string) => Number(ym.slice(5));
  return months.length === 1 ? `${m(months[0])}월에 쓴 만큼 채우기` : `${m(months[0])}~${m(months[months.length - 1])}월 평균으로 채우기`;
}
