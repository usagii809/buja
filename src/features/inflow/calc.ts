// 💵 들어온 돈 (보너스 · 성과급 · v3.2.123 · 12/20 태형)
import { INFLOW_PEOPLE, type Inflow, type InflowPerson } from "../../lib/types";

/** 들어온 돈 합계 */
export const inflowTotal = (list: Pick<Inflow, "amount">[]) => list.reduce((s, x) => s + Math.max(0, Number(x.amount) || 0), 0);

/** 사람별 합계 (받은 사람이 있는 것만 · 태형 → 경은 순) */
export function inflowByPerson(list: Pick<Inflow, "amount" | "who">[]): { who: InflowPerson; total: number }[] {
  return INFLOW_PEOPLE
    .map((who) => ({ who, total: inflowTotal(list.filter((x) => normalizeInflowPerson(x.who) === who)) }))
    .filter((x) => x.total > 0);
}

/** 예전 값 · 잘못된 값은 태형으로 */
export const normalizeInflowPerson = (v: unknown): InflowPerson => (v === "경은" ? "경은" : "태형");
