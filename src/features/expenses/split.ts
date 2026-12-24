// 🧾 항목 나눠 적기 (v3.2.153 · 12/24 태형): 한 번 결제를 여러 항목 기록으로
import type { CategoryKey } from "../../lib/categories";

/** 저장할 조각: 같은 항목은 합치고, 0원 · 항목을 안 고른 줄은 빼요 (순서는 그대로) */
export function mergeParts(rows: { category: CategoryKey | ""; amount: number }[]): { category: CategoryKey; amount: number }[] {
  const m = new Map<CategoryKey, number>();
  rows.forEach((r) => { if (r.category && r.amount > 0) m.set(r.category, (m.get(r.category) || 0) + r.amount); });
  return [...m].map(([category, amount]) => ({ category, amount }));
}
