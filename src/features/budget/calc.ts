import { isHelped, isShared, isSupported, netCompanyShare } from "../../lib/support";
import { CATEGORIES, CATEGORY_MAP, GROUPS, MONTH_ONLY, RESERVE_KEY, budgetOf, eventsAutoBudget, groupPlansOf, isReserveMember, remainderPlanFor, reserveMemberKeys, type Budget, type CategoryKey, type GroupPlan, fixedTotalOf, normalizeCategory, outsideAllowance, variableBudgetOf } from "../../lib/categories";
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
  /** 고정지출 = 예산 설정의 고정지출 + 🔁 정기 결제 + ₿ 비트코인 */
  fixedTotal: number;
  /** 예산 설정에 적은 고정지출 (대출금 · 관리비 …) */
  fixedBudget: number;
  /** 🔁 고정지출로 치는 정기 결제 (이미 나간 것 + 이번 달 아직 안 나간 것) */
  recurring: number;
  /** ₿ 그 달에 비트코인으로 나가는 돈 (2027년 1월부터 · coinMonth) */
  coin: number;
  usage: Usage;
  /** 계산에 쓴 예산 = 저장된 예산 + ✉️ 저절로 늘어난 경조사비 (화면 계산용 · 저장하지 않아요) */
  budget: Budget;
  /** ✉️ 가용 예산(paceBudget)에 들어 있는 경조사비 예산 (2026년 12월까지는 0) */
  eventBudget: number;
  /** ✉️ 쓴 경조사비만큼 예산이 늘어나는 달인지 (2027년 1월부터 · 예산을 정한 달만) */
  eventsAuto: boolean;
  /** ✉️ 그중 저장된 예산보다 저절로 늘어난 만큼 */
  eventAuto: number;
  totalVariableBudget: number;
  totalVariableSpent: number;
  /** 가용 예산 · 한마디용: 변동지출 예산(+ 💵 들어온 돈) · 쓴 돈. ✉️ 2026년 12월까지는 경조사비를 빼요 */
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

const hasEventsAuto = (stored: Budget, ym: string) => eventsAutoBudget(ym) && variableBudgetOf(stored) > 0;
/**
 * ✉️ 적은 경조사비만큼 그 달 예산을 저절로 늘려요 (v3.5.199 · 2027-01-02 태형): max(적어둔 예산, 쓴 돈).
 * 그때그때 계산만 하고 저장하지 않아서, 기록을 고치거나 지우면 예산도 바로 따라가요.
 * 예산을 하나도 안 정한 달은 그대로 (경조사비만으로 예산이 있는 달처럼 보이지 않게) · 위젯도 같게
 */
export function withEventBudget(stored: Budget, usage: Usage, ym: string): Budget {
  if (!hasEventsAuto(stored, ym)) return stored;
  const out = { ...stored };
  MONTH_ONLY.forEach((k) => { out[k] = Math.max(budgetOf(stored, k), usage[k] || 0); });
  return out;
}

/**
 * @param stored 저장된 그 달 예산
 * @param txs 그 달 가계부 기록 (정기 결제 포함 · 2026년 12월부터 정기 결제는 고정지출로 따로 셈)
 * @param pendingRecurring 이번 달 아직 안 나간 정기 결제 합계 (진행 중인 달 · 다음 달 화면에서만)
 * @param inflow 💵 그 달 들어온 돈 합계 (보너스 · 성과급): 가용 예산에 더하고, 저축률은 기본 수입 + 들어온 돈 기준
 * @param coin ₿ 그 달 비트코인 (coinMonth의 won): 고정지출에 더해요
 */
export function computeSummary(stored: Budget, txs: Transaction[], period: PeriodInfo, pendingRecurring = 0, inflow = 0, coin = 0): Summary {
  const usage = sumByCategory(txs);
  const budget = withEventBudget(stored, usage, period.key);
  const income = budget.income;
  const extra = Math.max(0, Number(inflow) || 0);
  const totalIncome = income + extra;
  const fixedBudget = fixedTotalOf(budget);
  const posted = txs.filter(isFixedRecurring).reduce((s, t) => s + (Number(t.amount) || 0), 0);
  const recurring = posted + (recurringIsFixed(period.key) && period.state !== "past" ? pendingRecurring : 0);
  const fixedTotal = fixedBudget + recurring + coin;
  const totalVariableBudget = variableBudgetOf(budget);
  const totalVariableSpent = sumUsage(usage);
  const outside = outsideAllowance(period.key);
  const outsideBudget = outside.reduce((t, k) => t + budgetOf(budget, k), 0);
  const outsideSpent = outside.reduce((t, k) => t + (usage[k as keyof Usage] || 0), 0);

  const eventBudget = MONTH_ONLY.reduce((t, k) => (outside.includes(k) ? t : t + budgetOf(budget, k)), 0);
  const eventAuto = totalVariableBudget - variableBudgetOf(stored);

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
    coin,
    usage,
    budget,
    eventBudget,
    eventsAuto: hasEventsAuto(stored, period.key),
    eventAuto,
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
 * - ✉️ 경조사비(eventBudget)는 날마다 나누지 않고, 그 기간에 쓴 만큼만 기준에 더해요 (하루 기준이 안 바뀌게 · v3.5.199)
 */
export interface Allowance {
  monthBudget: number;
  monthSpent: number;
  /** 하루 기준 (100원 단위 내림) */
  daily: number;
  /** 기준에 들어간 날 수 */
  days: number;
  /** 기준 금액 (✉️ events 포함) */
  limit: number;
  /** ✉️ 기준에 더한 경조사비 (그 기간에 쓴 만큼 · 끝난 달 · 다음 달은 경조사비 예산) */
  events: number;
  /** ✉️ monthBudget에 들어 있는 경조사비 예산 */
  eventBudget: number;
  /** 그 기간에 쓴 돈 */
  spent: number;
  /** 기준 − 쓴 돈 (+ 덜 씀 / − 더 씀) */
  diff: number;
  /** 이번 주 범위 (일) */
  from: number;
  to: number;
}

export function computeAllowance(monthBudget: number, txs: Transaction[], period: PeriodInfo, mode: AvailableMode, pick: (t: Transaction) => boolean = () => true,
  /** ✉️ monthBudget 중 경조사비 예산 (s.eventsAuto인 달만 · 아니면 null) */ events: number | null = null): Allowance {
  const eventBudget = events ?? 0;
  const daily = period.dim > 0 ? Math.floor((monthBudget - eventBudget) / period.dim / 100) * 100 : 0;
  const list = txs.filter((t) => isVariable(t) && pick(t));
  const dayOf = (t: Transaction) => Number(String(t.date).slice(8, 10)) || 0;
  const sumIn = (rows: Transaction[], from: number, to: number) => rows.reduce((s, t) => { const d = dayOf(t); return d >= from && d <= to ? s + (Number(t.amount) || 0) : s; }, 0);
  const spentIn = (from: number, to: number) => sumIn(list, from, to);
  const eventTxs = events !== null ? list.filter((t) => MONTH_ONLY.includes(normalizeCategory(t.category))) : [];
  // 환불만 있는 날은 0으로 (기준이 마이너스가 되지 않게)
  const eventsIn = (from: number, to: number) => Math.max(0, sumIn(eventTxs, from, to));
  const monthSpent = spentIn(1, 31);
  const base = { monthBudget, monthSpent, daily, eventBudget };

  if (period.state !== "current" || mode === "month") {
    if (period.state !== "current") {
      return { ...base, days: period.dim, limit: monthBudget, events: eventBudget, spent: monthSpent, diff: monthBudget - monthSpent, from: 1, to: period.dim };
    }
    const spentEvents = eventsIn(1, 31); // 쓴 돈처럼 앞날로 미리 적은 것까지
    const limit = daily * period.day + spentEvents;
    return { ...base, days: period.day, limit, events: spentEvents, spent: monthSpent, diff: limit - monthSpent, from: 1, to: period.day };
  }
  if (mode === "day") {
    const spent = spentIn(period.day, period.day);
    const spentEvents = eventsIn(period.day, period.day);
    const limit = daily + spentEvents;
    return { ...base, days: 1, limit, events: spentEvents, spent, diff: limit - spent, from: period.day, to: period.day };
  }
  // 이번 주: 월요일 ~ 일요일, 이번 달 안쪽만
  const dow = new Date(period.y, period.m - 1, period.day).getDay();
  const monday = period.day - ((dow + 6) % 7);
  const from = Math.max(1, monday);
  const to = Math.min(period.dim, monday + 6);
  const days = to - from + 1;
  const spent = spentIn(from, to);
  const spentEvents = eventsIn(from, to);
  const limit = daily * days + spentEvents;
  return { ...base, days, limit, events: spentEvents, spent, diff: limit - spent, from, to };
}

/**
 * '지금까지' 금액을 누르면 나오는 내역의 마지막 날 (v3.2.192). 그 금액엔 앞날로 미리 적은 기록도 들어가서,
 * 있으면 그날까지 보여줘야 합계가 같아요 (없으면 오늘)
 */
export const lastSpentDay = (txs: Transaction[], period: PeriodInfo): number =>
  period.state !== "current" ? period.dim
    : txs.filter(isVariable).reduce((d, t) => Math.max(d, Number(String(t.date).slice(8, 10)) || 0), period.day);

/** 💳 그 달 전체 쓴 돈 = 변동지출(경조사비까지) + 고정지출(대출금 · 관리비 · 정기 결제 · ₿ 비트코인 · 이번 달은 아직 안 나간 것까지) (v3.2.169) */
export const totalSpentOf = (s: Pick<Summary, "fixedTotal" | "totalVariableSpent">) => s.fixedTotal + s.totalVariableSpent;

/**
 * 💳 전체 쓴 돈 창 · 보고서에만 더하는, 가계부 밖에서 쓴 돈 (v3.2.170 · 12/27 태형: "싹 다 볼 수 있게")
 * monthTxs = 그 달 기록 전체 (거르기 전) · support = 📚 자기계발비 · help = 🏢 회사 지원(통신비 등) 중 회사가 내준 몫 (내 부담은 이미 항목에 있어요)
 * pendingHelp = 아직 안 나간 정기 결제 중 회사 몫 (고정지출도 안 나간 것까지 세서 같이 · recurringForMonth)
 */
export function extraSpentOf(monthTxs: Transaction[], refunds?: Map<string, number>, pendingHelp = 0) {
  const sum = (list: Transaction[]) => list.reduce((s, t) => s + (Number(t.amount) || 0), 0);
  const company = sum(monthTxs.filter((t) => t.company));
  const gift = sum(monthTxs.filter(isGift));
  const shareOf = (pick: (t: Transaction) => boolean) => monthTxs.reduce((s, t) => s + (pick(t) ? netCompanyShare(t, refunds) : 0), 0);
  const support = shareOf(isSupported), help = shareOf(isHelped) + pendingHelp;
  return { company, gift, support, help, total: company + gift + support + help };
}
export type ExtraSpent = ReturnType<typeof extraSpentOf>;

/** 📊 항목별 예산에 옅게 보여주는 그 항목의 가계부 밖 기록 (회사 돈 · 상품권 · 자기계발비 · 회사 지원 · range = 이번 주 날짜) (v3.2.171) */
export const extraPick = (key: string, range?: { from: number; to: number } | null) => (t: Transaction): boolean => {
  if (normalizeCategory(t.category) !== key || (isHousehold(t) && !isShared(t))) return false;
  // 🔁 이번 주 보기엔 정기 결제 줄이 없어서, 정기 결제의 회사 지원도 안 보여요
  if (range && t.auto && isHelped(t)) return false;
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
 * - ✉️ 경조사비는 쓴 만큼 예산이 늘어나는 달엔 알림 없음 (넘을 수가 없어요)
 */
export function alertFor(budget: Budget, usage: Usage, category: string, added: number, ym = ""): string | null {
  if (MONTH_ONLY.includes(category) && eventsAutoBudget(ym)) return null;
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
