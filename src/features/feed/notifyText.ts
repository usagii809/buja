// 🔔 같이 보기 소식 → 상대 폰 알림 문구
// 받는 사람 입장에서 써요: "경은 님이 내 기록에 🔥 반응했어요"
import { levelOf, RANK_WHO, type RankWho } from "../rank/calc";
import { CATEGORY_MAP, normalizeCategory, normalizeSpender } from "../../lib/categories";
import { formatKRW } from "../../lib/format";
import type { PushMessage } from "../../lib/push";
import { isHelped, isSupported, paidPrice } from "../../lib/support";
import type { Goal, Inflow, LotteryTicket, Transaction } from "../../lib/types";
import { normalizeInflowPerson } from "../inflow/calc";
import { couponLabel } from "../lottery/coupons";
import { prizeText, symbolsOf } from "../lottery/ticket";
import type { ActivityItem, FeedItem } from "./calc";

type TxLike = Pick<Transaction, "amount" | "category" | "memo" | "spender"> & Partial<Pick<Transaction, "company" | "gift" | "fullPrice" | "companyPaid">>;
type GoalLike = Pick<Goal, "name" | "emoji"> & Partial<Pick<Goal, "target">>;

const placeOf = (tx: TxLike) => tx.memo || CATEGORY_MAP[normalizeCategory(tx.category)].label;
const nim = (who: string) => `${who} 님`;
/** 기록 옆 꼬리표: 🏢 회사 돈 · 🎁 상품권 · 📚 자기계발비 · 🏢 회사 지원 */
const tagOf = (tx: TxLike) => (tx.company ? "🏢 회사 돈" : tx.gift ? "🎁 상품권" : isSupported(tx) ? "📚 자기계발비" : isHelped(tx) ? "🏢 회사 지원" : "");

/** 새 기록: "경은 님이 동해식당에서 12,000원 썼어요" / "경은 님이 내 지출을 기록했어요" */
export function recordMsg(who: string, tx: TxLike): PushMessage {
  const place = placeOf(tx);
  // 회사 지원은 전체 요금으로 (회사가 다 내주면 내 부담은 0원이라)
  const amount = isHelped(tx) ? paidPrice(tx) : Number(tx.amount) || 0;
  const cat = CATEGORY_MAP[normalizeCategory(tx.category)].short;
  const body = [`${place} ${formatKRW(Math.abs(amount))}`, cat, tagOf(tx)].filter(Boolean).join(" · ");
  if (amount < 0) return { kind: "record", title: `↩️ ${nim(who)}이 ${place}에서 ${formatKRW(-amount)} 환불받았어요`, body: cat };
  const spender = normalizeSpender(tx.spender);
  if (spender === who) return { kind: "record", title: `💳 ${nim(who)}이 ${place}에서 ${formatKRW(amount)} 썼어요`, body: [cat, tagOf(tx)].filter(Boolean).join(" · ") };
  if (spender === "공동") return { kind: "record", title: `💳 ${nim(who)}이 공동 지출을 기록했어요`, body };
  return { kind: "record", title: `💳 ${nim(who)}이 내 지출을 기록했어요`, body };
}

/** 🏆 우리 등수: "태형 님이 내 등수를 올렸어요" / 본문 "주부 2단 → 주부 3단" (알림 종류는 '기록' · Worker 그대로) */
export function rankMsg(who: string, changes: { who: RankWho; before: number; after: number }[]): PushMessage {
  const lines = changes.map((c) => `${RANK_WHO[c.who].full(c.before)} → ${RANK_WHO[c.who].full(c.after)}`);
  const one = changes.length === 1 ? changes[0] : null;
  const up = one ? levelOf(one.who, one.after) > levelOf(one.who, one.before) : false;
  const title = !one ? `🏆 ${nim(who)}이 우리 등수를 바꿨어요`
    : `🏆 ${nim(who)}이 ${RANK_WHO[one.who].person === who ? "본인" : "내"} 등수를 ${up ? "올렸어요" : "내렸어요"}`;
  return { kind: "record", title, body: lines.join(" · "), tag: "rank" };
}

/** 🧾 나눠 적은 기록: 제목은 전체 금액, 본문에 항목마다 얼마인지 */
export function splitMsg(who: string, tx: TxLike, parts: Pick<Transaction, "category" | "amount">[]): PushMessage {
  const list = parts.map((p) => `${CATEGORY_MAP[normalizeCategory(p.category)].short} ${formatKRW(p.amount)}`).join(" · ");
  const m = recordMsg(who, tx);
  // 내 돈이면 제목에 사용처 · 금액이 있고, 아니면 본문에 있어요
  return { ...m, body: [normalizeSpender(tx.spender) === who ? "" : `${placeOf(tx)} ${formatKRW(tx.amount)}`, list, tagOf(tx)].filter(Boolean).join(" · ") };
}

/** 내 기록에 반응 */
export function reactionMsg(who: string, emoji: string, tx: TxLike): PushMessage {
  return { kind: "reaction", title: `${nim(who)}이 내 기록에 ${emoji} 반응했어요`, body: `${placeOf(tx)} · ${formatKRW(Math.abs(Number(tx.amount) || 0))}`, tag: "reaction" };
}

/**
 * 복권 결과를 짧게: 한 줄 제목 + 작은 설명 (같이 보기 · 알림 · 반응 소식 공통)
 * 예) "복권 1등 당첨! 🍗🍺" / "🎰🎰🎰 · 치맥 쿠폰"
 */
export function lotteryShort(t: Pick<LotteryTicket, "tier" | "rank" | "prize" | "symbols"> & Partial<LotteryTicket>) {
  const symbols = symbolsOf(t as LotteryTicket).join("");
  switch (t.tier) {
    case "jackpot": return { title: "복권 1등 당첨! 🍗🍺", detail: "치맥 쿠폰", symbols, big: true };
    case "prize": return { title: `복권 ${t.rank}등 당첨! 🎁`, detail: prizeText(t), symbols, big: true };
    case "love": return { title: "숨겨진 하트 당첨! 💕", detail: "뽀뽀 쿠폰", symbols, big: true };
    case "bomb": return { title: "💣 폭탄 발견!", detail: "다음 주 외식 금지", symbols, big: false };
    case "almost": return { title: "아깝다! 😮", detail: "아깝다!", symbols, big: false };
    default: return { title: "꽝", detail: "꽝", symbols, big: false };
  }
}

/** 💵 들어온 돈: "연말 보너스 3,000,000원" */
export const inflowSummary = (x: Pick<Inflow, "amount" | "memo">) => `${x.memo ? `${x.memo} ` : ""}${formatKRW(Number(x.amount) || 0)}`;

/** 반응 소식에서 부르는 이름: "들어온 돈" · "복권" · "쿠폰" · "저축" · "저축 목표" · "정산" */
export function targetLabel(t: ActivityItem) {
  if (t.kind === "inflow") return "부가 수입";
  if (t.kind === "lottery") return "복권";
  if (t.kind === "coupon") return "쿠폰";
  if (t.kind === "goalNew") return "저축 목표";
  return t.settle ? "정산" : "저축";
}

/** 무엇에 반응했는지 짧게 */
export function targetSummary(t: ActivityItem) {
  if (t.kind === "inflow") return `💵 ${inflowSummary(t.item)}`;
  if (t.kind === "lottery") { const l = lotteryShort(t.ticket); return `${l.symbols} · ${l.detail}`; }
  if (t.kind === "coupon") return couponLabel(t.ticket);
  const name = `${t.goal.emoji} ${t.goal.name}`;
  if (t.kind === "goalNew") return name;
  return `${name} ${t.amount > 0 ? "+" : "−"}${formatKRW(Math.abs(t.amount))}`;
}

/** 내 복권 · 쿠폰 · 저축 소식에 반응 */
export function activityReactionMsg(who: string, emoji: string, t: ActivityItem): PushMessage {
  return { kind: "reaction", title: `${nim(who)}이 내 ${targetLabel(t)}에 ${emoji} 반응했어요`, body: targetSummary(t), tag: "reaction" };
}

/** 💵 들어온 돈 기록 (알림 종류는 '기록' → Worker는 그대로) */
export function inflowMsg(who: string, x: Pick<Inflow, "amount" | "memo" | "who">): PushMessage {
  const own = normalizeInflowPerson(x.who) === who;
  return { kind: "record", title: `💵 ${nim(who)}이 ${own ? "" : "내 "}부가 수입을 기록했어요`, body: inflowSummary(x) };
}

/** 복권 긁기 */
export function lotteryMsg(who: string, t: Pick<LotteryTicket, "tier" | "rank" | "prize"> & Partial<LotteryTicket>): PushMessage {
  const l = lotteryShort(t as LotteryTicket);
  if (t.tier === "bomb") return { kind: "lottery", title: `💣 ${nim(who)} 복권에서 폭탄 발견!`, body: `${l.symbols} · 다음 주 일주일간 외식·배달 금지예요`, tag: "lottery" };
  if (l.big) return { kind: "lottery", title: `🎉 ${nim(who)}이 ${l.title}`, body: `${l.symbols} · ${l.detail}`, tag: "lottery" };
  return { kind: "lottery", title: `🎟️ ${nim(who)}이 오늘의 복권을 긁었어요`, body: `${l.symbols} · ${l.detail}`, tag: "lottery" };
}

/** 쿠폰 쓰기 → 받는 사람 차례 */
export function couponMsg(who: string, t: LotteryTicket): PushMessage {
  return { kind: "coupon", title: `🎫 ${nim(who)}이 쿠폰을 썼어요`, body: `${couponLabel(t)} · 내 차례예요 😇`, tag: "coupon" };
}

export function goalNewMsg(who: string, g: GoalLike): PushMessage {
  return { kind: "goal", title: `🎯 ${nim(who)}이 새 저축 목표를 만들었어요`, body: `${g.emoji} ${g.name}${g.target ? ` · 목표 ${formatKRW(g.target)}` : ""}` };
}

export function goalMoneyMsg(who: string, g: GoalLike, amount: number): PushMessage {
  return amount > 0
    ? { kind: "goal", title: `🐷 ${nim(who)}이 ${g.emoji} ${g.name}에 ${formatKRW(amount)} 모았어요` }
    : { kind: "goal", title: `💸 ${nim(who)}이 ${g.emoji} ${g.name}에서 ${formatKRW(-amount)} 꺼냈어요` };
}

export function settleMsg(who: string, ym: string, g: GoalLike, amount: number): PushMessage {
  return { kind: "goal", title: `🧾 ${nim(who)}이 ${Number(ym.slice(5))}월 정산을 했어요`, body: `남은 돈 ${formatKRW(amount)} → ${g.emoji} ${g.name}` };
}

/** 같이 보기 소식 하나 → 받는 사람 입장 한 줄 (앱 안 알림 · 폰 알림 같은 문구) */
export function feedItemMsg(it: FeedItem): PushMessage {
  switch (it.kind) {
    case "record": return recordMsg(it.who, it.tx);
    case "reaction": return reactionMsg(it.who, it.emoji, it.tx);
    case "actReaction": return activityReactionMsg(it.who, it.emoji, it.target);
    case "inflow": return inflowMsg(it.who, it.item);
    case "lottery": return lotteryMsg(it.who, it.ticket);
    case "coupon": return couponMsg(it.who, it.ticket);
    case "goalNew": return goalNewMsg(it.who, it.goal);
    case "goalMoney": return it.settle ? settleMsg(it.who, it.settle, it.goal, it.amount) : goalMoneyMsg(it.who, it.goal, it.amount);
  }
}
