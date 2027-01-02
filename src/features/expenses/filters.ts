import { CATEGORY_MAP, GROUPS, normalizeCategory, normalizeSpender, type GroupKey } from "../../lib/categories";
import { isShared } from "../../lib/support";
import { isGift, isHousehold, type Inflow, type Transaction } from "../../lib/types";
import { normalizeInflowPerson } from "../inflow/calc";

export type FilterKey = "ALL" | "태형" | "경은" | "공동" | "INFLOW" | "COMPANY" | "GIFT" | GroupKey | "AUTO";

/** 내역 필터 (묶음 이름을 바꾸거나 묶음을 추가하면 따라가요) */
export const filterOptions = (): [FilterKey, string][] => [
  ["ALL", "전체"],
  ["태형", "태형"],
  ["경은", "경은"],
  ["공동", "공동"],
  ["INFLOW", "💵 부가 수입"],
  ["COMPANY", "🏢 회사 돈"],
  ["GIFT", "🎁 상품권"],
  ...GROUPS.map((g): [FilterKey, string] => [g.key, g.filterLabel]),
  ["AUTO", "🔁 정기 결제"]
];

/** 필터 + 검색어(사용처·품목·카테고리)로 거르기 */
export function matchTx(tx: Transaction, key: FilterKey, query = ""): boolean {
  const cat = CATEGORY_MAP[normalizeCategory(tx.category)];
  let ok: boolean;
  switch (key) {
    case "ALL": ok = true; break;
    case "태형": case "경은": case "공동": ok = normalizeSpender(tx.spender) === key; break;
    case "INFLOW": ok = false; break; // 지출 기록이 아니에요 (matchInflow)
    case "COMPANY": ok = !!tx.company || isShared(tx); break; // 📚 자기계발비 · 🏢 회사 지원도 (회사가 일부 내니까 · v3.2.167)
    case "GIFT": ok = isGift(tx); break;
    case "AUTO": ok = !!tx.auto; break;
    // 카테고리 묶음은 가계부 지출만 (회사 돈 점심 · 상품권으로 산 것은 식비에 안 섞이게)
    default: ok = isHousehold(tx) && cat.group === key;
  }
  if (!ok) return false;
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return `${tx.memo || ""} ${tx.items || ""} ${cat.label}`.toLowerCase().includes(q);
}

/** 💵 들어온 돈: 전체 · 받은 사람 · 들어온 돈 필터에만 나와요 */
export function matchInflow(x: Inflow, key: FilterKey, query = ""): boolean {
  if (key !== "ALL" && key !== "INFLOW" && key !== normalizeInflowPerson(x.who)) return false;
  return `${x.memo || ""} 부가 수입`.toLowerCase().includes(query.trim().toLowerCase());
}
