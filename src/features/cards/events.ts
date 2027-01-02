// 🎁 카드 이벤트로 받을 돈 계산 (2027-01-02 태형: "이벤트로 할인받는 돈도 체크")
// - 저장은 카드 문서의 events. 가계부 지출 · 부가 수입 · 예산엔 안 들어가고 '받은 혜택' 합계에만 더해요
// - 금액 조건은 그 카드로 적은 지출(실적에서 빠지는 결제는 빼고)로 저절로, 자동납부 같은 조건은 사람이 '조건 완료'로
import type { CardEvent, PayCard, Transaction } from "../../lib/types";
import { cardPaid } from "./calc";
import type { EventPreset } from "./rules";

export interface EventView {
  id: string;
  card: PayCard;
  e: CardEvent;
  /** 금액 조건: 기간 안에 쓴 금액 (조건이 없으면 0) · 남은 금액 */
  spent: number;
  left: number;
  /** 내 조건을 채웠는지 · 먼저 채울 이벤트가 아직이면 그 이름 */
  own: boolean;
  wait?: string;
  /** 받을 수 있게 됐는지 (내 조건 + 먼저 채울 이벤트) */
  met: boolean;
}

/** 한 카드의 이벤트들 (조건 마감일 순서) · txs = 그 카드의 결제 중 실적으로 세는 것 */
export function eventViews(card: PayCard, txs: Transaction[], byId: Map<string, Transaction>): EventView[] {
  const all = card.events ?? {};
  const spentOf = (e: CardEvent) => txs.reduce((s, t) => {
    // 연결된 환불은 처음 결제한 날로
    const day = (t.refundOf && byId.get(t.refundOf)?.date) || t.date;
    return day >= (e.from || "") && day <= (e.due || "9999") ? s + cardPaid(t, byId) : s;
  }, 0);
  const base = new Map(Object.entries(all).map(([id, e]) => {
    const need = Number(e.spend) || 0, spent = need > 0 ? spentOf(e) : 0;
    return [id, { spent, left: Math.max(0, need - spent), own: !!e.got || !!e.met || (need > 0 && spent >= need) }];
  }));
  /** 그 이벤트까지 다 채웠는지 (먼저 채울 것을 따라 올라가요 · 서로 가리키면 거기서 멈춤) */
  const done = (id: string, seen: string[] = []): boolean => {
    const me = base.get(id), next = all[id]?.needs;
    return !me || seen.includes(id) || !!all[id].got || (me.own && (!next || done(next, [...seen, id])));
  };
  return Object.entries(all).map(([id, e]): EventView => {
    const mine = base.get(id)!, wait = !e.got && e.needs && !done(e.needs, [id]) ? all[e.needs].name : undefined;
    return { id, card, e, ...mine, wait, met: mine.own && !wait };
  }).sort((a, b) => (a.e.due || "9999").localeCompare(b.e.due || "9999") || (b.e.amount || 0) - (a.e.amount || 0));
}

/** got 받음 · pay 지급 기다림 · late 지급 예정일이 지났는데 안 받음 · open 조건 채우는 중 · miss 조건 마감이 지남 */
export type EventState = "got" | "pay" | "late" | "open" | "miss";
export const eventState = (v: EventView, today: string): EventState =>
  v.e.got ? "got" : v.met ? (v.e.payAt && v.e.payAt < today ? "late" : "pay") : v.e.due && v.e.due < today ? "miss" : "open";

const sum = (list: EventView[], of: (v: EventView) => number) => list.reduce((s, v) => s + of(v), 0);
/** 앞으로 받을 수 있는 돈 (마감이 지난 것은 빼요) */
export const eventsDue = (list: EventView[], today: string) => sum(list, (v) => (["open", "pay", "late"].includes(eventState(v, today)) ? Number(v.e.amount) || 0 : 0));
/** 그 해에 받은 돈 */
export const eventsGot = (list: EventView[], year: string) => sum(list, (v) => (v.e.got?.at.slice(0, 4) === year ? Number(v.e.got.amount) || 0 : 0));

export const daysTo = (date: string, today: string) => Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);

/** 한 번에 넣을 수 있는 이벤트 중 아직 없는 것 (다른 카드로 옮긴 것도 있는 것 · 등록 마감이 지났으면 없음) */
export const presetLeft = (cards: PayCard[], p: EventPreset | undefined, today: string) => (p && today <= p.until ? p.items.filter((x) => !cards.some((c) => c.events?.[x.id])) : []);
/** 묶음 → 저장할 모양 */
export const presetEvents = (items: EventPreset["items"], now: number): Record<string, CardEvent> =>
  Object.fromEntries(items.map(({ id, ...e }, i) => [id, { ...e, createdAt: now + i }]));
