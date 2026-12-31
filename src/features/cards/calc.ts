// 💳 카드 실적 계산 (v3.2.185 · 2027-01-01 태형): 카드마다 이번 달 · 올해 결제한 금액 · 연회비 나가는 날
// - 예산 · 저축 계산과는 상관없어요 (가계부 숫자는 그대로 · 카드 칸만 이 파일을 써요)
import { isSupported, paidPrice } from "../../lib/support";
import { dateInMonth, daysInMonth, shiftMonth, toDateStr } from "../../lib/dates";
import { isGift, type PayCard, type Transaction } from "../../lib/types";

type ById = Map<string, Transaction>;
const amt = (t: Pick<Transaction, "amount">) => Number(t.amount) || 0;
const originalOf = (t: Transaction, byId?: ById) => (t.refundOf && amt(t) < 0 ? byId?.get(t.refundOf) : undefined);

/** 이 기록을 결제한 카드 id. 결제에 연결된 환불은 원래 결제의 카드를 따라가요 (결제의 카드를 나중에 고쳐도 맞게) */
export const cardIdOf = (t: Transaction, byId?: ById): string => (originalOf(t, byId) ?? t).card || "";

/**
 * 카드로 결제된 금액 (환불은 음수)
 * - 🏢 회사 돈도 내 카드로 냈으면 들어가요 · 📚 자기계발비는 내 부담이 아니라 정가 · 🎁 상품권은 0
 * - 📚 자기계발비의 환불은 내 부담으로 적으니까, 그 비율만큼 정가로 되돌려요
 */
export function cardPaid(t: Transaction, byId?: ById): number {
  if (isGift(t)) return 0;
  const o = originalOf(t, byId);
  if (o && isSupported(o) && amt(o) > 0) return Math.round((amt(t) * Number(o.fullPrice)) / amt(o));
  return paidPrice(t);
}

/** 그 카드의 실적에 들어가는 기록인지 */
export const onCard = (t: Transaction, id: string, byId?: ById) => !isGift(t) && cardIdOf(t, byId) === id;

export const cardTotal = (txs: Iterable<Transaction>, id: string, byId?: ById) => {
  let sum = 0;
  for (const t of txs) if (onCard(t, id, byId)) sum += cardPaid(t, byId);
  return sum;
};

const startMonth = (c: Pick<PayCard, "yearlyFrom">) => Math.min(12, Math.max(1, Number(c.yearlyFrom) || 1));

/** 연간 목표를 세는 첫 달 (YYYY-MM): 시작하는 달이 3월이고 2027-02를 보고 있으면 2026-03 */
export function yearStartOf(c: Pick<PayCard, "yearlyFrom">, ym: string): string {
  const m = startMonth(c), y = Number(ym.slice(0, 4));
  return `${Number(ym.slice(5)) >= m ? y : y - 1}-${String(m).padStart(2, "0")}`;
}

/** 연간 목표 옆에 붙는 기간: 올해 · 2026년 · 3월부터 */
export function yearWord(c: Pick<PayCard, "yearlyFrom">, ym: string, todayYm: string): string {
  const from = yearStartOf(c, ym);
  if (startMonth(c) !== 1) return `${from.slice(0, 4) === todayYm.slice(0, 4) ? "" : `${from.slice(0, 4)}년 `}${startMonth(c)}월부터`;
  return from.slice(0, 4) === todayYm.slice(0, 4) ? "올해" : `${from.slice(0, 4)}년`;
}

/** 연간 목표가 있는 카드들이 필요로 하는 가장 이른 달 (없으면 null) */
export function earliestYearStart(cards: PayCard[], ym: string): string | null {
  const list = cards.filter((c) => c.yearlyGoal > 0).map((c) => yearStartOf(c, ym)).sort();
  return list[0] ?? null;
}

/** from 달 1일부터 ym 달 말일까지의 기록 (같은 id는 한 번 · 뒤에 온 목록이 최신) */
export function txsBetween(from: string, ym: string, ...lists: Transaction[][]): Transaction[] {
  const end = shiftMonth(ym, 1);
  const m = new Map<string, Transaction>();
  for (const l of lists) for (const t of l) m.set(t.id, t);
  return [...m.values()].filter((t) => { const k = String(t.date || "").slice(0, 7); return k >= from && k < end; });
}

/** 화면 순서 (시안 A대로): 태형 → 경은, 같은 사람은 월 목표가 큰 카드 → 등록한 순서 (first를 주면 그 사람 카드가 먼저) */
export function sortCards(cards: PayCard[], first?: string): PayCard[] {
  const rank = (c: PayCard) => (first && c.owner === first ? 0 : c.owner === "태형" ? 1 : 2);
  return [...cards].sort((a, b) => rank(a) - rank(b) || (Number(b.monthlyGoal) || 0) - (Number(a.monthlyGoal) || 0) || (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0));
}

/**
 * 새 지출에 미리 골라 둘 카드: 내가 같은 항목 · 같은 사람으로 적으면서 마지막에 고른 카드 (없으면 안 골라요)
 * 회사 돈은 법인카드일 수 있어서 회사 돈끼리만 봐요
 */
export function lastCardFor(txs: Iterable<Transaction>, cards: PayCard[], want: { uid: string; category: string; spender: string; company: boolean }): string {
  const ids = new Set(cards.map((c) => c.id));
  let best: Transaction | null = null;
  for (const t of txs) {
    if (!t.card || !ids.has(t.card) || t.auto || amt(t) <= 0) continue;
    if (t.createdBy !== want.uid || t.category !== want.category || t.spender !== want.spender || (!!t.company || isSupported(t)) !== want.company) continue;
    if (!best || (Number(t.createdAt) || 0) > (Number(best.createdAt) || 0)) best = t;
  }
  return best?.card || "";
}

/** 연회비 나가는 날로 고를 수 있는 날 (2월은 29일까지) */
export const feeDays = (month: number) => (month ? daysInMonth(`2028-${String(month).padStart(2, "0")}`) : 31);
export const feeDayLabel = (c: Pick<PayCard, "feeMonth" | "feeDay">) => (c.feeMonth && c.feeDay ? `${c.feeMonth}월 ${c.feeDay}일` : "");

/**
 * 🔁 지금 지출로 남겨야 하는 연회비 날짜들 (오래된 것부터 · 1년에 한 번)
 * - 정한 날(feeSince)보다 앞선 날짜는 안 남겨요: 이미 지난 날을 등록했다고 옛날 지출이 생기지 않게
 * - 그날 아무도 앱을 안 열었으면 다음에 열 때 그 날짜로 (12월 31일 것을 1월에 열어도)
 */
export function dueFees(c: PayCard, today: string): { year: string; date: string }[] {
  if (!(c.fee > 0) || !c.feeMonth || !c.feeDay) return [];
  const since = c.feeSince || (Number(c.createdAt) > 0 ? toDateStr(new Date(Number(c.createdAt))) : today);
  const y = Number(today.slice(0, 4));
  return [y - 1, y].map((n) => ({ year: String(n), date: dateInMonth(`${n}-${String(c.feeMonth).padStart(2, "0")}`, c.feeDay) }))
    .filter((x) => x.date <= today && x.date >= since && !(c.feeYears || []).includes(x.year));
}

/** 우리가 쓰는 카드 (등록할 때 눌러서 채우기 · 혜택 규칙은 2단계에서 kind로 찾아요). 연회비는 국내용 · 해외용이 달라서 확실한 것만 */
export const CARD_PRESETS: (Pick<PayCard, "name" | "owner" | "fee" | "monthlyGoal" | "yearlyGoal"> & { kind: string; yearlyName?: string })[] = [
  { kind: "samsung-the1", name: "삼성 THE 1", owner: "태형", fee: 0, monthlyGoal: 300_000, yearlyGoal: 6_000_000, yearlyName: "호텔 식사권" },
  { kind: "shinhan-discount-plan-plus", name: "신한 Discount Plan+", owner: "태형", fee: 50_000, monthlyGoal: 800_000, yearlyGoal: 0 },
  { kind: "samsung-mileage-platinum", name: "& MILEAGE PLATINUM", owner: "경은", fee: 0, monthlyGoal: 0, yearlyGoal: 0 }
];
