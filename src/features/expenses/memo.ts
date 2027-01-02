import { normalizeCategory, type CategoryKey } from "../../lib/categories";
import { isDiscounted } from "../../lib/discount";
import { isHelped, isSupported, paidPrice } from "../../lib/support";
import type { Transaction } from "../../lib/types";

export interface MemoSuggestion {
  memo: string;
  category: CategoryKey;
  total: number;
  last: number;
}

/** 사용처별 최빈 카테고리·횟수 */
export function buildMemoIndex(txs: Iterable<Transaction>): MemoSuggestion[] {
  const idx = new Map<string, { memo: string; counts: Partial<Record<CategoryKey, number>>; total: number; last: number }>();
  for (const t of txs) {
    const memo = String(t.memo || "").trim();
    if (!memo || (Number(t.amount) || 0) < 0) continue;
    const k = memo.toLowerCase();
    const e = idx.get(k) || { memo, counts: {}, total: 0, last: 0 };
    e.total += 1;
    const c = normalizeCategory(t.category);
    e.counts[c] = (e.counts[c] || 0) + 1;
    const at = Number(t.createdAt) || 0;
    if (at >= e.last) { e.last = at; e.memo = memo; }
    idx.set(k, e);
  }
  return [...idx.values()].map((e) => ({
    memo: e.memo,
    total: e.total,
    last: e.last,
    category: (Object.entries(e.counts) as [CategoryKey, number][]).sort((a, b) => b[1] - a[1])[0][0]
  }));
}

const CHO = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ";
const JUNG = ["ㅏ","ㅐ","ㅑ","ㅒ","ㅓ","ㅔ","ㅕ","ㅖ","ㅗ","ㅘ","ㅙ","ㅚ","ㅛ","ㅜ","ㅝ","ㅞ","ㅟ","ㅠ","ㅡ","ㅢ","ㅣ"];
const JONG = ["","ㄱ","ㄲ","ㄳ","ㄴ","ㄵ","ㄶ","ㄷ","ㄹ","ㄺ","ㄻ","ㄼ","ㄽ","ㄾ","ㄿ","ㅀ","ㅁ","ㅂ","ㅄ","ㅅ","ㅆ","ㅇ","ㅈ","ㅊ","ㅋ","ㅌ","ㅍ","ㅎ"];
// 겹받침·겹모음은 낱자로 풀어서 비교 (쿺 → ㅋㅜㅍ, 닭 → ㄷㅏㄹㄱ)
const SPLIT: Record<string, string> = { "ㄳ":"ㄱㅅ","ㄵ":"ㄴㅈ","ㄶ":"ㄴㅎ","ㄺ":"ㄹㄱ","ㄻ":"ㄹㅁ","ㄼ":"ㄹㅂ","ㄽ":"ㄹㅅ","ㄾ":"ㄹㅌ","ㄿ":"ㄹㅍ","ㅀ":"ㄹㅎ","ㅄ":"ㅂㅅ",
  "ㅘ":"ㅗㅏ","ㅙ":"ㅗㅐ","ㅚ":"ㅗㅣ","ㅝ":"ㅜㅓ","ㅞ":"ㅜㅔ","ㅟ":"ㅜㅣ","ㅢ":"ㅡㅣ" };

/** 한글을 낱자로 풀어요. 쿠팡 → ㅋㅜㅍㅏㅇ */
export function toJamo(text: string): string {
  let out = "";
  for (const ch of text.toLowerCase().replace(/\s+/g, "")) {
    const c = ch.charCodeAt(0) - 0xac00;
    if (c >= 0 && c < 11172) {
      out += CHO[Math.floor(c / 588)] + JUNG[Math.floor((c % 588) / 28)] + JONG[c % 28];
    } else out += ch;
  }
  return [...out].map((j) => SPLIT[j] || j).join("");
}
const choseong = (text: string) => [...text.replace(/\s+/g, "")].map((ch) => { const c = ch.charCodeAt(0) - 0xac00; return c >= 0 && c < 11172 ? CHO[Math.floor(c / 588)] : ch.toLowerCase(); }).join("");

/** 0: 안 맞음, 3: 앞부분 일치, 2: 초성 일치(ㅋㅍ), 1: 중간 포함 */
export function matchScore(target: string, query: string): number {
  const q = query.trim().toLowerCase();
  if (!q) return 0;
  const t = target.toLowerCase();
  const tj = toJamo(t), qj = toJamo(q);
  if (tj.startsWith(qj)) return 3;
  if (/^[ㄱ-ㅎ\s]+$/.test(q) && choseong(t).startsWith(q.replace(/\s+/g, ""))) return 2;
  if (tj.includes(qj)) return 1;
  return 0;
}

/**
 * 사용처 추천. 입력이 비었으면 두 번 이상 쓴 곳을 자주 쓴 순으로,
 * 글자를 치기 시작하면 한 번 쓴 곳까지 글자가 맞는 곳을 (쿠 → 쿠팡, ㅋㅍ → 쿠팡) 자주 쓴 순으로
 */
export function suggestMemos(index: MemoSuggestion[], query: string, limit = 6): MemoSuggestion[] {
  const q = query.trim().toLowerCase();
  if (!q) return index.filter((e) => e.total >= 2).sort((a, b) => b.total - a.total || b.last - a.last).slice(0, limit);
  return index
    .filter((e) => e.memo.toLowerCase() !== q)
    .map((e) => ({ e, score: matchScore(e.memo, q) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || b.e.total - a.e.total || b.e.last - a.e.last)
    .map((x) => x.e)
    .slice(0, limit);
}

/**
 * 품목 추천: 같은 가게에서 샀던 품목을 최근순으로 (가게를 안 적었으면 전체에서 자주 산 순)
 * 입력 중이면 그 글자가 들어간 것만
 */
export function suggestItems(txs: Iterable<Transaction>, store: string, query: string, limit = 5): string[] {
  const s = store.trim().toLowerCase();
  const q = query.trim().toLowerCase();
  const stats = new Map<string, { text: string; count: number; last: number }>();
  for (const t of txs) {
    const items = String(t.items || "").trim();
    if (!items) continue;
    if (s && String(t.memo || "").trim().toLowerCase() !== s) continue;
    const k = items.toLowerCase();
    if (q && (!k.includes(q) || k === q)) continue;
    const e = stats.get(k) || { text: items, count: 0, last: 0 };
    e.count += 1;
    const at = Number(t.createdAt) || 0;
    if (at >= e.last) { e.last = at; e.text = items; }
    stats.set(k, e);
  }
  const list = [...stats.values()];
  list.sort(s ? (a, b) => b.last - a.last || b.count - a.count : (a, b) => b.count - a.count || b.last - a.last);
  return list.slice(0, limit).map((e) => e.text);
}

export interface FrequentExpense {
  memo: string;
  amount: number;
  category: CategoryKey;
  spender: string;
  count: number;
  /** 📚 자기계발비면 원래 가격 */
  fullPrice?: number;
  /** 🎟️ 바우처 · 할인이면 원래 가격 */
  listPrice?: number;
}

/** 자주 쓰는 지출: 사용처 · 금액 · 항목 · 사람이 똑같은 기록이 두 번 이상 (회사 돈 · 회사 지원 · 상품권 · 환불 · 자동 기록 제외) */
export function frequentExpenses(txs: Iterable<Transaction>, limit = 4): FrequentExpense[] {
  const m = new Map<string, FrequentExpense & { last: number }>();
  for (const t of txs) {
    const amount = Number(t.amount) || 0;
    const memo = String(t.memo || "").trim();
    if (amount <= 0 || !memo || t.company || t.gift || t.auto || t.splitId || isHelped(t)) continue;
    const category = normalizeCategory(t.category);
    const spender = String(t.spender || "공동");
    const k = `${memo.toLowerCase()}|${amount}|${category}|${spender}|${isSupported(t) ? t.fullPrice : ""}|${isDiscounted(t) ? t.listPrice : ""}`;
    const e = m.get(k) || { memo, amount, category, spender, count: 0, last: 0, ...(isSupported(t) ? { fullPrice: Number(t.fullPrice) } : {}), ...(isDiscounted(t) ? { listPrice: Number(t.listPrice) } : {}) };
    e.count++;
    e.last = Math.max(e.last, Number(t.createdAt) || 0);
    m.set(k, e);
  }
  return [...m.values()]
    .filter((e) => e.count >= 2)
    .sort((a, b) => b.count - a.count || b.last - a.last)
    .slice(0, limit)
    .map(({ last: _last, ...e }) => e);
}

/** 같은 날 · 같은 금액으로 이미 적힌 기록 (두 사람이 같은 지출을 두 번 적는 걸 막으려고 · 📚 자기계발비는 원래 가격끼리 · 🎟️ 바우처는 낸 돈이나 원래 가격) */
export function findDuplicate(txs: Iterable<Transaction>, date: string, amount: number, exceptId?: string): Transaction | null {
  if (amount <= 0) return null;
  let best: Transaction | null = null;
  for (const t of txs) {
    if (t.id === exceptId || t.date !== date || (paidPrice(t) !== amount && !(isDiscounted(t) && Number(t.listPrice) === amount))) continue;
    if (!best || (Number(t.createdAt) || 0) > (Number(best.createdAt) || 0)) best = t;
  }
  if (best) return best;
  // 🧾 나눠 적은 결제는 합쳐서 비교해요 (상대는 82,000원 한 건으로 적을 수 있어서)
  const splits = new Map<string, Transaction[]>();
  for (const t of txs) if (t.splitId && t.date === date && t.id !== exceptId) splits.set(t.splitId, [...(splits.get(t.splitId) || []), t]);
  for (const list of splits.values()) {
    if (list.reduce((s, t) => s + paidPrice(t), 0) === amount) return { ...list[0], amount };
  }
  return null;
}
