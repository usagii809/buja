// 📊 분석 › 항목별 예산에 쓰는 값들 (이번 주 / 이번 달 · 묶음 · 나머지 · 지난달 비교 · 정기 결제)
// 화면(CategoryBudgetCard)과 계산을 나눠서 둬요 (BudgetCard에서 나눔 · v3.1.105)
import { CATEGORIES, CATEGORY_MAP, MONTH_ONLY, RESERVE_KEY, budgetOf, isHiddenCategory, isReserveMember, normalizeCategory, reserveMemberKeys, type Budget, type Category, type GroupPlan } from "../../lib/categories";
import type { PeriodInfo } from "../../lib/dates";
import type { Transaction } from "../../lib/types";
import type { RecurringMonth } from "../recurring/calc";
import { compareWithPrev, computeAllowance, extraPick, extraSpentOf, groupSpentOf, pctChange, pooledSpent, remainderSpentOf, sumByCategory, type AvailableMode, type Summary } from "./calc";

export interface Scoped { spent: number; budget: number }
export interface RecurringInfo { amount: number; count: number; posted: boolean }

/**
 * @param scope 이번 주(week) / 이번 달(month) · 지난 달 화면은 늘 이번 달처럼 한 달 전체
 * 이번 주 = 하루치 예산(월 예산 ÷ 일수) × 이번 주 날수 vs 이번 주 쓴 돈 (홈 가용 예산과 같은 계산)
 */
export function budgetView({ budget, s, period, txs, prevTxs, recurring, scope, monthTxs = [], refunds }: {
  budget: Budget; s: Summary; period: PeriodInfo; txs: Transaction[]; prevTxs: Transaction[]; recurring?: RecurringMonth; scope: "week" | "month";
  /** 그 달 기록 전체 (회사 돈 · 상품권까지) · 결제 id → 환불 합계 */
  monthTxs?: Transaction[]; refunds?: Map<string, number>;
}) {
  const isPast = period.state === "past";
  const catMode: AvailableMode = isPast ? "month" : scope;
  const scoped = catMode !== "month";

  /** 예비비가 들어 있으면 예비비에서 쓰는 항목도 같이 */
  const expand = (keys: string[]) => keys.flatMap((k) => (k === RESERVE_KEY ? [k, ...reserveMemberKeys()] : [k]));
  /** 항목 하나 (pool: 💰 예비비 줄은 예비비에서 쓰는 항목까지 합쳐서 · 묶음 합계 · 도넛은 항목 그대로) */
  const scopeOf = (key: string, pool = true): Scoped => {
    const withPool = pool && key === RESERVE_KEY;
    if (!scoped) return { spent: withPool ? pooledSpent(s.usage, key) : s.usage[key as keyof typeof s.usage] || 0, budget: budgetOf(budget, key) };
    const a = computeAllowance(budgetOf(budget, key), txs, period, catMode, (t) => { const k = normalizeCategory(t.category); return k === key || (withPool && isReserveMember(k)); });
    // ✉️ 경조사비는 날마다 나누지 않고 그 주에 쓴 만큼이 그 주 예산이에요 (홈 '이번 주'와 같게)
    if (MONTH_ONLY.includes(key) && s.eventsAuto && period.state === "current") return { spent: a.spent, budget: Math.max(0, a.spent) };
    return { spent: a.spent, budget: a.limit };
  };
  /** 📦 여러 항목을 한 예산으로 (묶음 · 나머지) */
  const scopeOfPool = (keys: string[], monthBudget: number, monthSpent: number): Scoped => {
    if (!scoped) return { spent: monthSpent, budget: monthBudget };
    const set = new Set(expand(keys));
    const a = computeAllowance(monthBudget, txs, period, catMode, (t) => set.has(normalizeCategory(t.category)));
    return { spent: a.spent, budget: a.limit };
  };
  const groupScope = (p: GroupPlan) => scopeOfPool(p.units, p.budget, groupSpentOf(s.usage, p));
  const remainderScope = (p: GroupPlan) => scopeOfPool(p.remainderKeys, p.remainder, remainderSpentOf(s.usage, p));

  // 오늘 위치: 이번 달은 한 달 중, 이번 주는 한 주 중
  const weekRange = computeAllowance(0, [], period, "week");
  const weekMarker = scoped && period.state === "current" ? Math.round(((period.day - weekRange.from + 1) / weekRange.days) * 100) : null;
  const rowMarker = scoped ? weekMarker : period.state === "current" ? period.elapsedPct : null;
  const statusPeriod: PeriodInfo = scoped && weekMarker !== null ? { ...period, elapsedPct: weekMarker } : period;

  // 회사 돈 · 상품권 · 자기계발 지원 · 회사 지원: 막대 뒤에 옅게만 (예산 · 남음 · %엔 안 들어가요)
  const extraPickOf = (key: string) => extraPick(key, scoped ? weekRange : null);
  const extraBy = new Map(CATEGORIES.map((c) => [c.key as string, extraSpentOf(monthTxs.filter(extraPickOf(c.key)), refunds)]));

  // 지난달 비교 (이번 달 보기에서만): 기간을 문구에 그대로 ("지난달 1~15일보다 …")
  const mom = scoped ? null : compareWithPrev(s.usage, prevTxs, period);
  // 견줄 땐 이 달도 오늘까지만 (앞날로 미리 적은 기록은 빼요 · v3.2.193)
  const soFar = sumByCategory(txs, period.state === "current" ? period.day : null);
  const prevDim = new Date(period.y, period.m - 1, 0).getDate();
  const prevWhen = period.state === "current" && period.day < prevDim ? (period.day === 1 ? "지난달 1일" : `지난달 1~${period.day}일`) : "지난달";
  /** "지난달 1~15일보다 196% 더 썼어요" · "… 35% 덜 썼어요" (지난달 그 기간에 기록이 없으면 아무것도 안 보여요 · v3.1.106) */
  const momText = (key: string): { text: string; tone: string } | null => {
    if (!mom) return null;
    const prev = mom.prev[key] ?? 0;
    if (prev > 0) {
      const ch = pctChange(pooledSpent(soFar, key), prev) ?? 0;
      if (ch === 0) return { text: `${prevWhen}과 똑같이 썼어요`, tone: "text-toss-sub" };
      return { text: `${prevWhen}보다 ${Math.abs(ch)}% ${ch > 0 ? "더" : "덜"} 썼어요`, tone: ch > 0 ? "text-toss-red" : "text-toss-green" };
    }
    return null;
  };

  // 🔁 정기 결제 (고정지출이라 계산엔 안 들어가요 · 이번 주 보기에선 빼요)
  const recurringBy = new Map<string, RecurringInfo>();
  for (const i of recurring?.items || []) {
    const r = recurringBy.get(i.category) ?? { amount: 0, count: 0, posted: true };
    r.amount += i.amount; r.count++; r.posted = r.posted && i.posted;
    recurringBy.set(i.category, r);
  }
  /** 예산 없이 정기 결제로만 나가는 항목 (도넛엔 없어요) */
  const recurringOnly = (key: string) => recurringBy.has(key) && budgetOf(budget, key) <= 0 && !s.usage[key as keyof typeof s.usage];
  /** 보여줄 항목: 숨긴 항목은 예산이나 지출이 있을 때만 */
  const showRow = (c: Category) => {
    // 💰 예비비는 예산을 잡았거나 예비비에서 쓴 돈이 있을 때만
    if (c.key === RESERVE_KEY) return budgetOf(budget, c.key) > 0 || pooledSpent(s.usage, c.key) !== 0;
    if (budgetOf(budget, c.key) > 0 || s.usage[c.key] !== 0) return true;
    if (recurringBy.has(c.key)) return !scoped; // 이번 주 보기에선 빼요 (한 달에 한 번이라)
    if (MONTH_ONLY.includes(c.key)) return false; // ✉️ 경조사비는 예산을 잡았거나 쓴 달에만
    return !isHiddenCategory(c.key);
  };
  const reserveNames = reserveMemberKeys().map((k) => CATEGORY_MAP[k]?.short).filter(Boolean) as string[];

  return {
    isPast, scoped, catMode, scopeLabel: scoped ? "이번 주" : `${period.m}월`,
    expand, scopeOf, groupScope, remainderScope,
    rowMarker, statusPeriod, momText, extraBy, extraPickOf,
    recurringBy: scoped ? new Map<string, RecurringInfo>() : recurringBy, recurringOnly, showRow, reserveNames,
    shownCategories: (group?: string) => CATEGORIES.filter((c) => (!group || c.group === group) && showRow(c)),
    /** 막대 줄: 숨긴 항목도 회사 돈 · 상품권으로 썼으면 보여요 (도넛엔 안 넣어요) */
    shownRows: (group: string) => CATEGORIES.filter((c) => c.group === group && (showRow(c) || extraBy.get(c.key)!.total > 0))
  };
}
export type BudgetView = ReturnType<typeof budgetView>;
