// 💳 이번 달 전체 쓴 돈: 쓴 돈 + 고정지출(대출금 · 관리비 · 정기 결제 · 비트코인)을 항목마다 넣고 빼는 도넛 (v3.2.169 · 12/27 태형)
// 분석 › 예산 도넛과 따로 둔 이유: 대출금은 예산 = 쓴 돈이라 섞으면 '예산의 몇 %'가 부풀어 보여요
import { CATEGORIES, FIXED_FIELDS, GROUPS, LEGACY_FIXED_FIELDS, categoryColor, type Budget } from "../../lib/categories";
import type { PeriodInfo } from "../../lib/dates";
import { setPref, usePref } from "../../lib/prefs";
import { Sheet } from "../../ui/Sheet";
import { CategoryDonut, type DonutCat } from "./CategoryDonut";
import type { ExtraSpent, Summary } from "./calc";

const FIXED_GROUP = "FIXED";
const EXTRA_GROUP = "EXTRA";
export type ExtraKey = "extraCompany" | "extraGift" | "extraSupport" | "extraHelp";
const EXTRAS: [ExtraKey, keyof ExtraSpent, string, string][] = [["extraCompany", "company", "회사 돈", "#6366F1"], ["extraGift", "gift", "상품권", "#EC4899"], ["extraSupport", "support", "자기계발 지원", "#A855F7"], ["extraHelp", "help", "회사 지원", "#0EA5E9"]];
export const FIXED_RECURRING = "fixedRecurring";
export const FIXED_COIN = "fixedCoin";
/** 고정지출 색: 항목 색(파랑 · 빨강 …)과 안 겹치게 갈색 계열 */
const FIXED_COLORS: Record<string, string> = { fixedLoan: "#8A7562", fixedMaintenance: "#B09A84", fixedEvents: "#6F5B4A", [FIXED_RECURRING]: "#D3C2B0", [FIXED_COIN]: "#C77D2E" };

/** 도넛 조각: 0원인 항목은 빼요. 다 더하면 totalSpentOf(s) + extra.total과 같아요 */
export function totalParts(budget: Budget, s: Summary, extra?: ExtraSpent): DonutCat[] {
  const fixed = (key: string, label: string, spent: number): DonutCat => ({ key, label, short: label, group: FIXED_GROUP, spent, budget: 0, color: FIXED_COLORS[key] });
  return [
    ...CATEGORIES.map((c) => ({ key: c.key, label: c.label, short: c.short || c.label, group: c.group as string, spent: s.usage[c.key] || 0, budget: 0, color: categoryColor(c.key) })),
    ...FIXED_FIELDS.map(([k, label]) => fixed(k, label, Number(budget[k]) || 0)),
    ...LEGACY_FIXED_FIELDS.map(([k]) => fixed(k, "경조사비", Number(budget[k]) || 0)),
    fixed(FIXED_RECURRING, "정기 결제", s.recurring),
    fixed(FIXED_COIN, "비트코인", s.coin),
    ...EXTRAS.map(([key, field, label, color]) => ({ key, label, short: label, group: EXTRA_GROUP, spent: extra?.[field] ?? 0, budget: 0, color }))
  ].filter((c) => c.spent !== 0);
}

export function TotalSheet({ budget, s, extra, period, onOpenExtra, onOpenCategory, onOpenRecurring, onOpenCoin, onOpenBudget, onClose }: {
  budget: Budget; s: Summary; extra: ExtraSpent; period: PeriodInfo;
  /** 회사 돈 · 상품권 · 자기계발 지원 · 회사 지원 조각을 누르면 그 기록 */
  onOpenExtra: (key: ExtraKey, label: string) => void;
  /** 조각을 누르면: 항목은 쓴 내역 · 정기 결제 · 비트코인은 그 창 · 대출금 · 관리비는 그 달 예산 */
  onOpenCategory: (key: string, label: string) => void; onOpenRecurring: () => void; onOpenCoin: () => void; onOpenBudget: () => void; onClose: () => void;
}) {
  const off = new Set(usePref("totalOff") || []);
  const parts = totalParts(budget, s, extra);
  const save = (next: Set<string>) => setPref("totalOff", [...next]);
  const pick = (key: string) => {
    if (key === FIXED_RECURRING) return onOpenRecurring();
    if (key === FIXED_COIN) return onOpenCoin();
    const c = parts.find((x) => x.key === key);
    if (c?.group === FIXED_GROUP) return onOpenBudget();
    if (c?.group === EXTRA_GROUP) return onOpenExtra(key as ExtraKey, c.label);
    onOpenCategory(key, c?.label ?? key);
  };
  return (
    <Sheet title={`${period.m}월 전체 지출`} onClose={onClose}>
      <CategoryDonut total cats={parts} groups={[...GROUPS.map((g) => ({ key: g.key as string, label: g.shortLabel })), { key: FIXED_GROUP, label: "고정" }, { key: EXTRA_GROUP, label: "별도" }]}
        selected={new Set(parts.filter((c) => !off.has(c.key)).map((c) => c.key))} showBudget={false}
        onToggle={(k) => { const n = new Set(off); if (!n.delete(k)) n.add(k); save(n); }}
        onToggleGroup={(keys, on) => { const n = new Set(off); keys.forEach((k) => (on ? n.delete(k) : n.add(k))); save(n); }}
        onPick={pick} />
    </Sheet>
  );
}
