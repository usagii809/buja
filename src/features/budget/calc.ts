import { isSupported, netCompanyShare } from "../../lib/support";
import { CATEGORIES, CATEGORY_MAP, GROUPS, OUTSIDE_ALLOWANCE, RESERVE_KEY, budgetOf, groupPlansOf, isReserveMember, remainderPlanFor, reserveMemberKeys, type Budget, type CategoryKey, type GroupPlan, fixedTotalOf, normalizeCategory, variableBudgetOf } from "../../lib/categories";
import type { PeriodInfo } from "../../lib/dates";
import { isFixedRecurring, isGift, isHousehold, isVariable, recurringIsFixed, type Transaction } from "../../lib/types";

export type Usage = Record<CategoryKey, number>;

/** 카테고리별 사용액 (변동지출만 · 고정지출로 치는 정기 결제는 빼요). cutoffDay를 주면 그 날짜(일)까지만 */
export function sumByCategory(txs: Transaction[], cutoffDay: number | null = null): Usage {
  const map = Object.fromEntries(CATEGORIES.map((c) => [c.key, 0])) as Usage;
  txs.forEach((tx) => {
    if (!isVariable(tx)) return;
    if (cutoffDay !== null && Number(String(tx.date || "").slice(8, 10)) > cutoffDay) return;
    map[normalizeCategory(tx.category)] += Number(tx.amount) || 0;
  });
  return map;
}

export const sumUsage = (u: Usage) => Object.values(u).reduce((s, v) => s + v, 0);

/** 💰 예비비에서 쓴 돈 = 예비비 항목에 직접 쓴 돈 + 예비비에서 쓰는 항목(병원비 · 도서 …)에 쓴 돈 */
export const reserveSpentOf = (u: Usage) => (u[RESERVE_KEY] || 0) + reserveMemberKeys().reduce((s, k) => s + (u[k] || 0), 0);
/** 예산과 비교할 쓴 돈: 예비비는 받아주는 항목까지 합쳐서 */
export const pooledSpent = (u: Usage, key: string) => (key === RESERVE_KEY ? reserveSpentOf(u) : u[key] || 0);
/** 📦 묶음에서 쓴 돈 (예비비에서 쓰는 항목은 예비비가 있는 묶음 쪽으로) */
export const groupSpentOf = (u: Usage, plan: GroupPlan) => plan.units.reduce((s, k) => s + pooledSpent(u, k), 0);
/** 📦 나머지에서 쓴 돈 (세부 예산이 없는 항목들) */
export const remainderSpentOf = (u: Usage, plan: GroupPlan) => plan.remainderKeys.reduce((s, k) => s + pooledSpent(u, k), 0);

// 상태 색: 초과 = 빨강, 오늘 위치보다 10%p 이상 빠르게 씀 = 주황, 그 외 정상
export const STATUS = {
  over: { key: "over", bar: "bg-toss-red", text: "text-toss-red", hex: "#F04452" },
  fast: { key: "fast", bar: "bg-toss-amber", text: "text-toss-amber", hex: "#FF9F00" },
  ok: { key: "ok", bar: "bg-toss-blue", text: "text-toss-blue", hex: "#3182F6" }
} as const;
export type Status = (typeof STATUS)[keyof typeof STATUS];

export function getStatus(spent: number, budget: number, period: PeriodInfo, paced: boolean): Status {
  if (budget <= 0) return spent > 0 ? STATUS.over : STATUS.ok;
  const pct = (spent / budget) * 100;
  if (pct > 100) return STATUS.over;
  if (paced && period.state !== "past" && pct > period.elapsedPct + 10) return STATUS.fast;
  return STATUS.ok;
}

export interface Summary {
  /** 기본 수입 (예산 설정의 한 달 수입 · 세후) */
  income: number;
  /** 💵 그 달 들어온 돈 (보너스 · 성과급 · v3.2.123): 가용 예산(💸 지출 칸)에 더해요 */
  inflow: number;
  /** 기본 수입 + 들어온 돈 (예상 저축액 · 저축률 기준) */
  totalIncome: number;
  /** 고정지출 = 예산 설정의 고정지출 + 🔁 정기 결제 */
  fixedTotal: number;
  /** 예산 설정에 적은 고정지출 (대출금 · 관리비 …) */
  fixedBudget: number;
  /** 🔁 고정지출로 치는 정기 결제 (이미 나간 것 + 이번 달 아직 안 나간 것) */
  recurring: number;
  usage: Usage;
  totalVariableBudget: number;
  totalVariableSpent: number;
  /** ✉️ 가용 예산 · 한마디용: 변동지출에서 경조사비를 뺀 예산(+ 💵 들어온 돈) · 쓴 돈 */
  paceBudget: number;
  paceSpent: number;
  /** 진행 중인 달: 항목마다 max(예산, 실제) / 끝난 달: 실제 지출 */
  projectedVariable: number;
  plannedSavings: number;
  /** 진행 중인 달: 예상 저축액 / 끝난 달: 실제 모은 돈 */
  projectedSavings: number;
  /** projectedSavings - plannedSavings (음수 = 초과 지출) */
  gap: number;
  savingsRate: number;
  pacedBudget: number;
  pacedSpent: number;
  /** 도넛·범례의 변동지출 색 */
  livingHex: string;
}

/**
 * @param txs 그 달 가계부 기록 (정기 결제 포함 · 2026년 12월부터 정기 결제는 고정지출로 따로 셈)
 * @param pendingRecurring 이번 달 아직 안 나간 정기 결제 합계 (진행 중인 달 · 다음 달 화면에서만)
 * @param inflow 💵 그 달 들어온 돈 합계 (보너스 · 성과급): 가용 예산에 더하고, 저축률은 기본 수입 + 들어온 돈 기준
 */
export function computeSummary(budget: Budget, txs: Transaction[], period: PeriodInfo, pendingRecurring = 0, inflow = 0): Summary {
  const usage = sumByCategory(txs);
  const income = budget.income;
  const extra = Math.max(0, Number(inflow) || 0);
  const totalIncome = income + extra;
  const fixedBudget = fixedTotalOf(budget);
  const posted = txs.filter(isFixedRecurring).reduce((s, t) => s + (Number(t.amount) || 0), 0);
  const recurring = posted + (recurringIsFixed(period.key) && period.state !== "past" ? pendingRecurring : 0);
  const fixedTotal = fixedBudget + recurring;
  const totalVariableBudget = variableBudgetOf(budget);
  const totalVariableSpent = sumUsage(usage);
  const outsideBudget = OUTSIDE_ALLOWANCE.reduce((t, k) => t + budgetOf(budget, k), 0);
  const outsideSpent = OUTSIDE_ALLOWANCE.reduce((t, k) => t + (usage[k as keyof Usage] || 0), 0);

  // 💰 예비비에서 쓰는 항목은 따로 세지 않고 예비비 하나로 (예비비 예산 안이면 저축이 그대로예요)
  // 📦 묶음 예산이 있는 묶음은 묶음 단위로: 한 항목이 넘쳐도 묶음 안에서 메워져요
  const plans = groupPlansOf(budget);
  const inPlan = new Set(plans.flatMap((p) => p.units));
  // 진행 중인 달: 묶음 · 항목마다 max(예산, 쓴 돈), 예산을 넘은 만큼(over)은 💵 들어온 돈이 먼저 메워줘요.
  // 들어온 돈은 가용 예산에 더했으니 다 쓸 거라고 보고(계획 저축은 그대로), 남은 만큼은 달이 끝나면 저축으로 잡혀요
  let projectedVariable: number;
  if (period.state === "past") {
    projectedVariable = CATEGORIES.reduce((s, c) => s + usage[c.key], 0);
  } else {
    let unitBudget = 0;
    let unitMax = 0;
    plans.forEach((p) => { unitBudget += p.budget; unitMax += Math.max(p.budget, groupSpentOf(usage, p)); });
    CATEGORIES.forEach((c) => {
      if (isReserveMember(c.key) || inPlan.has(c.key)) return;
      const b = budgetOf(budget, c.key);
      unitBudget += b;
      unitMax += Math.max(b, pooledSpent(usage, c.key));
    });
    const over = unitMax - unitBudget;
    projectedVariable = unitMax + Math.max(0, extra - over);
  }
  const plannedSavings = income - fixedTotal - totalVariableBudget;
  const projectedSavings = totalIncome - fixedTotal - projectedVariable;

  // 오늘 위치 비교('빨라요')는 '조금씩 자주' 항목만. 📦 묶음 나머지를 쓰는 항목은 가끔 쓰는 항목과 섞여서 빼요
  const onRemainder = new Set(plans.flatMap((p) => p.remainderKeys));
  const paced = CATEGORIES.filter((c) => c.paced && !onRemainder.has(c.key));
  const pacedBudget = paced.reduce((s, c) => s + budgetOf(budget, c.key), 0);
  const pacedSpent = paced.reduce((s, c) => s + usage[c.key], 0);

  let livingHex = "#00B37E";
  if (totalVariableBudget + extra > 0 && totalVariableSpent > totalVariableBudget + extra) livingHex = STATUS.over.hex;
  else if (getStatus(pacedSpent, pacedBudget, period, true) === STATUS.fast) livingHex = STATUS.fast.hex;

  return {
    income,
    inflow: extra,
    totalIncome,
    fixedTotal,
    fixedBudget,
    recurring,
    usage,
    totalVariableBudget,
    totalVariableSpent,
    paceBudget: totalVariableBudget - outsideBudget + extra,
    paceSpent: totalVariableSpent - outsideSpent,
    projectedVariable,
    plannedSavings,
    projectedSavings,
    gap: projectedSavings - plannedSavings,
    savingsRate: totalIncome > 0 ? (projectedSavings / totalIncome) * 100 : 0,
    pacedBudget,
    pacedSpent,
    livingHex
  };
}

export type AvailableMode = "day" | "week" | "month";

/**
 * 가용 예산: 이번 달 예산 ÷ 이번 달 일수 = 하루 기준 (한 달 내내 고정)
 * - 하루: 하루 기준 vs 오늘 쓴 돈
 * - 이번 주: 하루 기준 × 이번 주(월~일, 이번 달 안) 일수 vs 이번 주 쓴 돈
 * - 이번 달: 하루 기준 × 오늘까지 일수 vs 이번 달 쓴 돈 (끝난 달은 예산 전체 vs 쓴 돈)
 */
export interface Allowance {
  monthBudget: number;
  monthSpent: number;
  /** 하루 기준 (100원 단위 내림) */
  daily: number;
  /** 기준에 들어간 날 수 */
  days: number;
  /** 기준 금액 */
  limit: number;
  /** 그 기간에 쓴 돈 */
  spent: number;
  /** 기준 − 쓴 돈 (+ 덜 씀 / − 더 씀) */
  diff: number;
  /** 이번 주 범위 (일) */
  from: number;
  to: number;
}

export function computeAllowance(monthBudget: number, txs: Transaction[], period: PeriodInfo, mode: AvailableMode, pick: (t: Transaction) => boolean = () => true): Allowance {
  const daily = period.dim > 0 ? Math.floor(monthBudget / period.dim / 100) * 100 : 0;
  const list = txs.filter((t) => isVariable(t) && pick(t));
  const dayOf = (t: Transaction) => Number(String(t.date).slice(8, 10)) || 0;
  const spentIn = (from: number, to: number) => list.reduce((s, t) => { const d = dayOf(t); return d >= from && d <= to ? s + (Number(t.amount) || 0) : s; }, 0);
  const monthSpent = spentIn(1, 31);
  const base = { monthBudget, monthSpent, daily };

  if (period.state !== "current" || mode === "month") {
    if (period.state !== "current") {
      return { ...base, days: period.dim, limit: monthBudget, spent: monthSpent, diff: monthBudget - monthSpent, from: 1, to: period.dim };
    }
    const limit = daily * period.day;
    return { ...base, days: period.day, limit, spent: monthSpent, diff: limit - monthSpent, from: 1, to: period.day };
  }
  if (mode === "day") {
    const spent = spentIn(period.day, period.day);
    return { ...base, days: 1, limit: daily, spent, diff: daily - spent, from: period.day, to: period.day };
  }
  // 이번 주: 월요일 ~ 일요일, 이번 달 안쪽만
  const dow = new Date(period.y, period.m - 1, period.day).getDay();
  const monday = period.day - ((dow + 6) % 7);
  const from = Math.max(1, monday);
  const to = Math.min(period.dim, monday + 6);
  const days = to - from + 1;
  const spent = spentIn(from, to);
  const limit = daily * days;
  return { ...base, days, limit, spent, diff: limit - spent, from, to };
}

/**
 * 🗓️ 남은 날 하루에 쓸 수 있는 돈 = (이 달 예산 − 오늘 전까지 쓴 돈) ÷ 오늘까지 넣은 남은 날 (100원 단위 내림 · v3.2.169)
 * 하루 기준(예산 ÷ 일수)은 한 달 내내 같아서, 이미 넘은 달에도 '덜 썼어요'로만 보였어요.
 * - 오늘 쓴 돈은 안 빼요 (그래야 오늘 쓴 돈과 바로 견줄 수 있어요)
 * - over: 이미 예산을 넘었으면 넘은 돈 (오늘 쓴 돈까지)
 */
export function remainingDaily(a: Pick<Allowance, "monthBudget" | "monthSpent">, todaySpent: number, period: PeriodInfo): { days: number; daily: number; over: number } | null {
  if (period.state !== "current" || a.monthBudget <= 0) return null;
  const left = a.monthBudget - (a.monthSpent - todaySpent);
  return { days: period.daysLeft, daily: Math.floor(Math.max(0, left) / period.daysLeft / 100) * 100, over: Math.max(0, a.monthSpent - a.monthBudget) };
}

/** 💳 그 달 전체 쓴 돈 = 변동지출(경조사비까지) + 고정지출(대출금 · 관리비 · 정기 결제 · 이번 달은 아직 안 나간 것까지) (v3.2.169) */
export const totalSpentOf = (s: Pick<Summary, "fixedTotal" | "totalVariableSpent">) => s.fixedTotal + s.totalVariableSpent;

/**
 * 💳 전체 쓴 돈 창 · 보고서에만 더하는, 가계부 밖에서 쓴 돈 (v3.2.170 · 12/27 태형: "싹 다 볼 수 있게")
 * monthTxs = 그 달 기록 전체 (거르기 전) · support = 📚 자기계발비 중 회사가 내준 몫 (내 부담은 이미 항목에 있어요)
 */
export function extraSpentOf(monthTxs: Transaction[], refunds?: Map<string, number>) {
  const sum = (list: Transaction[]) => list.reduce((s, t) => s + (Number(t.amount) || 0), 0);
  const company = sum(monthTxs.filter((t) => t.company));
  const gift = sum(monthTxs.filter(isGift));
  const support = monthTxs.reduce((s, t) => s + netCompanyShare(t, refunds), 0);
  return { company, gift, support, total: company + gift + support };
}
export type ExtraSpent = ReturnType<typeof extraSpentOf>;

/** 📊 항목별 예산에 옅게 보여주는 그 항목의 가계부 밖 기록 (회사 돈 · 상품권 · 자기계발비 · range = 이번 주 날짜) (v3.2.171) */
export const extraPick = (key: string, range?: { from: number; to: number } | null) => (t: Transaction): boolean => {
  if (normalizeCategory(t.category) !== key || (isHousehold(t) && !isSupported(t))) return false;
  const d = Number(String(t.date).slice(8, 10)) || 0;
  return !range || (d >= range.from && d <= range.to);
};

/** 비교할 지난달 기록: 이 달(ym)이 정기 결제를 고정지출로 치면 지난달도 정기 결제를 빼요 (같은 기준으로) */
export const comparablePrev = (prevTxs: Transaction[], ym: string) => (recurringIsFixed(ym) ? prevTxs.filter((t) => !t.auto) : prevTxs);

/** 지난달 비교: 진행 중인 달은 '같은 날짜까지', 끝난 달은 전체 */
export function compareWithPrev(usage: Usage, prevTxs: Transaction[], period: PeriodInfo) {
  if (period.state === "future" || prevTxs.length === 0) return null;
  const prev = sumByCategory(comparablePrev(prevTxs, period.key), period.state === "current" ? period.day : null);
  return { prev, diff: sumUsage(usage) - sumUsage(prev), scope: period.state === "current" ? "지난달 이맘때" : "지난달" };
}

/** 카테고리별 지난달 대비 % (지난달 0원이면 null) */
export const pctChange = (cur: number, prev: number) => (prev > 0 ? Math.round(((cur - prev) / prev) * 100) : null);

/**
 * 기록 저장 직후 알림: 이 기록으로 항목 예산을 80% · 100% 처음 넘으면 한 줄
 * (예산이 없는 항목 · 이미 넘은 상태였으면 조용히)
 */
export function budgetAlert(label: string, budget: number, spentBefore: number, added: number): string | null {
  if (budget <= 0 || added <= 0) return null;
  const after = spentBefore + added;
  const pct = (v: number) => (v / budget) * 100;
  if (pct(after) > 100 && pct(spentBefore) <= 100) return `🚨 ${label} 예산을 넘었어요 (${Math.round(pct(after))}% · ${Math.round(after - budget).toLocaleString("ko-KR")}원 초과)`;
  if (pct(after) >= 80 && pct(spentBefore) < 80) return `⚠️ ${label} 예산 ${Math.round(pct(after))}% 썼어요 (남은 돈 ${Math.round(budget - after).toLocaleString("ko-KR")}원)`;
  return null;
}

/**
 * 기록 저장 직후 알림을 어느 예산 기준으로 할지 (App.tsx에서 옮겨옴 · v3.1.105)
 * - 💰 예비비에서 쓰는 항목(병원비 등)은 예비비 예산이 있으면 예비비로
 * - 📦 세부 예산 없이 묶음 나머지를 쓰는 항목은 '생활 나머지'로
 * - 그 밖엔 그 항목 예산 (없으면 알림 없음)
 */
export function alertFor(budget: Budget, usage: Usage, category: string, added: number): string | null {
  const target = isReserveMember(category) && budgetOf(budget, RESERVE_KEY) > 0 ? RESERVE_KEY : category;
  if (budgetOf(budget, target) <= 0) {
    const plan = remainderPlanFor(budget, isReserveMember(category) ? RESERVE_KEY : category);
    if (plan) {
      const g = GROUPS.find((x) => x.key === plan.group);
      return budgetAlert(`${g?.label ?? ""} 나머지`, plan.remainder, remainderSpentOf(usage, plan), added);
    }
  }
  const label = CATEGORY_MAP[target]?.label ?? target;
  return budgetAlert(label, budgetOf(budget, target), pooledSpent(usage, target), added);
}
