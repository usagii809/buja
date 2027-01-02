// 📷 영수증에서 읽은 내용 → 지출 창에 채울 값 (v3.8.207). 못 읽은 칸은 아예 안 넣어서 창의 값이 그대로 남아요
import { normalizeCategory, type CategoryKey } from "../../lib/categories";
import type { PayCard, Transaction } from "../../lib/types";

/** Worker(/receipt)가 돌려주는 모양 */
export interface ReceiptReply {
  readable: boolean;
  canceled: boolean;
  date: string;
  place: string;
  items: string;
  total: number;
  category: string;
  issuer: string;
}

export interface ReceiptFill {
  amount: number;
  date?: string;
  memo?: string;
  items?: string;
  category?: CategoryKey;
  /** "" = 등록한 카드가 아님 · 없으면 영수증에서 모름 (창이 골라둔 카드 그대로) */
  card?: string;
}

/** 진짜 있는 날짜 · 오늘까지 · 1년 안 (2027을 2021로 읽는 것처럼 엉뚱한 해를 걸러요) */
export function validDay(d: unknown, today: string): string | undefined {
  if (typeof d !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return undefined;
  const t = new Date(`${d}T00:00:00Z`);
  if (Number.isNaN(t.getTime()) || t.toISOString().slice(0, 10) !== d) return undefined;
  const yearAgo = `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`;
  return d <= today && d > yearAgo ? d : undefined;
}

const ISSUER_NAMES: [issuer: string, kind: string, name: RegExp][] = [
  ["삼성", "samsung", /삼성/], ["신한", "shinhan", /신한/], ["KB국민", "kb", /국민|KB/i], ["현대", "hyundai", /현대/], ["롯데", "lotte", /롯데/],
  ["우리", "woori", /우리/], ["하나", "hana", /하나/], ["NH농협", "nh", /농협|NH/i], ["BC", "bc", /BC|비씨/i], ["카카오", "kakao", /카카오/], ["토스", "toss", /토스/]
];
/** 등록한 카드의 카드사 (고른 카드는 kind로, 직접 적은 카드는 이름으로) */
export const issuerOf = (c: Pick<PayCard, "kind" | "name">): string | undefined =>
  ISSUER_NAMES.find(([, kind, name]) => (c.kind ? c.kind.split("-")[0] === kind : name.test(c.name)))?.[0];

/** 영수증의 카드사로 카드 고르기. "" = 등록한 카드가 아님 · undefined = 카드사를 모르거나 그 카드사 카드가 여러 장 (창의 카드 그대로) */
export function cardFor(issuer: string, cards: readonly PayCard[], owner: string): string | undefined {
  if (!issuer || issuer === "모름") return undefined;
  const own = cards.filter((c) => c.owner === owner && issuerOf(c) === issuer);
  return own.length > 1 ? undefined : own[0]?.id ?? "";
}

const flat = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
/** 적던 이름 그대로: "이마트 천호점" → 이미 적던 "이마트" (이마트24는 다른 곳이라 한 칸 띈 것만) */
function knownPlace(place: string, history: readonly Transaction[]): { memo: string; category?: CategoryKey } {
  const p = flat(place);
  const names = new Map<string, Transaction[]>();
  for (const t of history) {
    const m = flat(String(t.memo || ""));
    if (m.length < 2 || (Number(t.amount) || 0) < 0 || !(p === m || p.startsWith(`${m} `))) continue;
    names.set(m, [...(names.get(m) || []), t]);
  }
  const best = [...names].sort((a, b) => b[0].length - a[0].length)[0]?.[1];
  if (!best) return { memo: place };
  const last = best.reduce((a, b) => ((Number(b.createdAt) || 0) > (Number(a.createdAt) || 0) ? b : a));
  // 늘 같은 항목으로 적던 곳이면(두 번 이상 · 전부) 그 항목. 마트처럼 섞여 있으면 산 물건을 본 쪽을 따라요
  const cats = new Set(best.map((t) => normalizeCategory(t.category)));
  return { memo: String(last.memo).trim(), ...(best.length >= 2 && cats.size === 1 ? { category: [...cats][0] } : {}) };
}

export function receiptFill(r: ReceiptReply, o: { today: string; history: readonly Transaction[]; cards: readonly PayCard[]; owner: string; categories: readonly CategoryKey[] }): ReceiptFill | null {
  const amount = Math.round(Number(r.total));
  if (!r.readable || !(amount > 0) || amount > 999_999_999) return null;
  const date = validDay(r.date, o.today);
  const place = String(r.place || "").trim().slice(0, 30);
  const items = String(r.items || "").trim().slice(0, 60);
  const known = place ? knownPlace(place, o.history) : undefined;
  const category = [known?.category, r.category].find((c) => c && o.categories.includes(c));
  const card = cardFor(r.issuer, o.cards, o.owner);
  return {
    amount,
    ...(date ? { date } : {}), ...(known ? { memo: known.memo } : {}), ...(items ? { items } : {}),
    ...(category ? { category } : {}), ...(card !== undefined ? { card } : {})
  };
}
