// 🔁 정기 결제는 고정지출: 한 달에 얼마가 나가는지 (이미 나간 것 + 아직 안 나간 것)
import { CATEGORY_MAP, normalizeCategory } from "../../lib/categories";
import type { PeriodInfo } from "../../lib/dates";
import { isFixedRecurring, recurringIsFixed, type RecurringRule, type Transaction } from "../../lib/types";

export interface RecurringItem {
  label: string;
  /** 항목 키 (통신비 → livingTelecom) */
  category: string;
  amount: number;
  /** 1~31 (31 = 말일) · 규칙이 없어진 기록은 그 날짜 */
  day: number;
  /** 이번 달에 이미 기록됐는지 */
  posted: boolean;
}

export interface RecurringMonth {
  items: RecurringItem[];
  /** 아직 안 나간 정기 결제 합계 (computeSummary의 pendingRecurring) */
  pending: number;
  total: number;
}

const EMPTY: RecurringMonth = { items: [], pending: 0, total: 0 };

/**
 * 그 달의 정기 결제 (2026년 12월부터만 고정지출로 쳐요)
 * - 끝난 달: 실제로 기록된 정기 결제만
 * - 이번 달: 기록된 것 + 아직 날짜가 안 된 규칙 (이번 달은 건너뛴 규칙 · 지운 기록은 빼요)
 * - 다음 달 이후: 지금 규칙 전부
 * @param txs 그 달 가계부 기록
 */
export function recurringForMonth(period: Pick<PeriodInfo, "key" | "state">, rules: RecurringRule[], txs: Transaction[]): RecurringMonth {
  if (!recurringIsFixed(period.key)) return EMPTY;
  const items: RecurringItem[] = [];
  const posted = txs.filter(isFixedRecurring);
  const byRule = new Map(posted.filter((t) => t.recurringId).map((t) => [t.recurringId as string, t]));
  const labelOf = (memo: string | undefined, category: string) => memo || CATEGORY_MAP[normalizeCategory(category)]?.label || "정기 결제";
  let pending = 0;
  if (period.state !== "past") {
    for (const r of rules) {
      const tx = byRule.get(r.id);
      if (tx) continue; // 아래에서 기록으로 셈
      if (period.state === "current" && (r.postedMonths || []).includes(period.key)) continue;
      const amount = Number(r.amount) || 0;
      pending += amount;
      items.push({ label: labelOf(r.memo, r.category), category: normalizeCategory(r.category), amount, day: Math.min(31, Number(r.day) || 1), posted: false });
    }
  }
  for (const t of posted) {
    items.push({ label: labelOf(t.memo, t.category), category: normalizeCategory(t.category), amount: Number(t.amount) || 0, day: Number(String(t.date).slice(8, 10)) || 1, posted: true });
  }
  items.sort((a, b) => a.day - b.day);
  return { items, pending, total: items.reduce((s, i) => s + i.amount, 0) };
}

/** 지금 규칙의 한 달 합계 (다음 달 계획용) */
export const rulesTotal = (rules: RecurringRule[]) => rules.reduce((s, r) => s + (Number(r.amount) || 0), 0);
