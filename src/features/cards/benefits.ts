// 💳 카드 혜택 계산 (v3.3.194): 이번 달 얼마 더 쓰면 무엇이 열리는지 · 이번 달 남은 혜택 · 식사권
// - 쓴 금액 = 적은 지출(calc.ts) + 카드사 앱 금액으로 맞춘 차이(adj)
// - 이번 달에 쓴 돈은 '다음 달' 혜택, 이번 달 혜택은 '지난달'에 쓴 돈으로 정해져요
import { shiftMonth, toDateStr } from "../../lib/dates";
import type { CardGift, GiftState, PayCard, Transaction } from "../../lib/types";
import { cardPaid, onCard, yearStartOf } from "./calc";
import { answerOf, limitOf, limitSum, rewardOf, rulesOf, type Area, type CardRules, type LimitGroup, type Perk } from "./rules";
import { INSTALLMENT, type Hit, type Pay } from "./estimate";
import { eventsGot, eventViews, type EventView } from "./events";

type ById = Map<string, Transaction>;
const num = (v: unknown) => Number(v) || 0;
const originalOf = (t: Transaction, byId?: ById) => (t.refundOf && num(t.amount) < 0 ? byId?.get(t.refundOf) : undefined);

/** 카드사가 실적에서 빼는 결제인지 (환불은 원래 결제를 따라가요) */
export function isSkipped(c: Pick<PayCard, "kind">, t: Transaction, byId?: ById): boolean {
  const skip = rulesOf(c.kind)?.skip, o = originalOf(t, byId) ?? t;
  return !!skip && (skip(o.memo || "") || skip(o.items || ""));
}
/** 기록에서 저절로 세는 혜택인지 */
export const matches = (p: Perk, t: { memo?: string; items?: string }) => {
  const all = `${t.memo || ""} ${t.items || ""}`, text = p.memoOnly ? t.memo || "" : all;
  return !!p.match?.test(text) && !p.unmatch?.test(text) && !INSTALLMENT.test(all);
};
/** 어느 달 실적인지. 신한은 환불을 처음 결제한 달에서 빼요 */
export const recordMonth = (c: Pick<PayCard, "kind">, t: Transaction, byId?: ById) =>
  String((rulesOf(c.kind)?.refundToPaidMonth && originalOf(t, byId)?.date) || t.date || "").slice(0, 7);

/** 이번 달 목표 하나 (need까지 쓰면 label) */
export interface Step { key: "tier" | "goal" | "year"; label: string; need: number; left: number; done: boolean }
/** 기록에 없는 결제에서 쓴 것 (ym 달 · auto = 그 달에 저절로 센 횟수) */
export interface Extra { ym: string; n: number; auto: number }
/** pays = 혜택을 쓴 결제, extras = 기록에 없는 사용 (월 횟수가 없는 혜택은 그 해 전체), others = 추가할 수 있는 이 달의 다른 결제, now = 이 달의 기록에 없는 사용 */
export interface PerkView { perk: Perk; usedMonth: number; usedYear: number; left: number; pays: Pay[]; extras: Extra[]; now: Extra; others: Pay[] }
/** 영역 하나: 이 달에 할인받은 횟수 · 남은 횟수(한 달 횟수가 없으면 null) · 마지막으로 받은 날 */
export interface AreaView { area: Area; used: number; left: number | null; last: string }
/** 할인에 안 센 결제 · area = 이 영역 같은데 why 때문에 안 셈 (시각이 안 맞음 · 조건을 모름 · 횟수를 넘김 · 사람이 제외) · hand = 직접 추가했는데 못 센 것 */
export interface OtherPay { pay: Pay; area?: string; why?: "time" | "ask" | "count" | "out"; hand?: boolean }
/** hits = 할인을 받은 것으로 센 결제 · over = 영역 횟수엔 들지만 묶음 한도를 넘겨서 0원인 결제 */
export interface LimitView { group: LimitGroup; limit: number; got: number; auto: number; hand: boolean; hits: Hit[]; over: Hit[]; areas: AreaView[]; others: OtherPay[] }

export interface CardView {
  card: PayCard;
  rules?: CardRules;
  ym: string;
  /** 이 달에 쓴 금액 (맞춘 차이까지) · 그중 맞춘 차이 */
  spent: number;
  adj: number;
  steps: Step[];
  /** 지난달 실적 구간 (0 = 못 채움 · null = 몰라서 물어봐야 함) · 새로 발급해서 그냥 주는 달인지 */
  reached: number | null;
  fresh: boolean;
  prevSpent: number;
  /** 새 카드 면제 없이 본 진짜 지난달 실적 (공항 라운지처럼 면제가 안 되는 혜택용) */
  real: number | null;
  /** 지난달 실적으로 저절로 받는 리워드 · 지급일 */
  reward: { off: number; payAt: string } | null;
  events: EventView[];
  perks: PerkView[];
  limits: LimitView[];
  year: { name: string; from: string; spent: number | null; adj: number; fitYm: string; left: number; monthsLeft: number } | null;
  /** 올해 받은 혜택 (금액을 아는 것만) */
  received: number;
  monthTxs: Transaction[];
  skippedTxs: Transaction[];
  yearTxs: Transaction[];
}

const byDay = (a: Pay, b: Pay) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt;
const monthsFrom = (a: string, b: string) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5)) - Number(a.slice(5));

/** 남은 달로 나눈 이번 달 몫 (만원 단위로 올림 · 마지막 달은 남은 그대로) */
export const monthShare = (goal: number, before: number, monthsLeft: number) =>
  goal <= before ? 0 : monthsLeft <= 1 ? goal - before : Math.ceil((goal - before) / monthsLeft / 10_000) * 10_000;

/** 첫해에만 그냥 주는 혜택인데 2년 차인지 (발급한 달을 모르면 첫해로 봐요) */
const laterYear = (c: Pick<PayCard, "issued">, p: Perk, ym: string) => !!p.firstYear && !!c.issued && ym >= shiftMonth(c.issued, 12);
/** 확인이 필요한 까닭 (혜택 창 · 카드 질문 말고) */
export const checkWhy = (v: CardView, p: Perk) => (laterYear(v.card, p, v.ym) ? p.firstYear! : "지난달 실적 확인 필요");

/** 새로 발급한 달 · 그다음 달 */
export const isFresh = (c: Pick<PayCard, "issued">, ym: string) => !!c.issued && ym >= c.issued && ym <= shiftMonth(c.issued, 1);

/**
 * @param pool 아는 기록 전부 (같은 id는 하나만)
 * @param yearReady 연간 목표 기간의 기록을 다 읽었는지
 * @param refunds 결제 id → 환불 합계
 * @param today 오늘 (YYYY-MM-DD · 달만 주면 그 달 끝으로 봐요): 지난 달을 볼 때 '내년'이라고 하지 않게 · 앞날 혜택을 미리 세지 않게
 */
export function cardView(c: PayCard, ym: string, pool: Transaction[], byId: ById, yearReady: boolean, refunds?: Map<string, number>, today = ym): CardView {
  const curYm = today.slice(0, 7), now = today.length > 7 ? today : `${today}-31`;
  const rules = rulesOf(c.kind);
  const mine = pool.filter((t) => onCard(t, c.id, byId));
  const byMonth = new Map<string, Transaction[]>(), skippedTxs: Transaction[] = [];
  for (const t of mine) {
    const m = recordMonth(c, t, byId);
    if (isSkipped(c, t, byId)) { if (m === ym) skippedTxs.push(t); continue; }
    byMonth.set(m, [...(byMonth.get(m) ?? []), t]);
  }
  const adjOf = (m: string) => num(c.months?.[m]?.adj);
  const sumOf = (m: string) => (byMonth.get(m) ?? []).reduce((s, t) => s + cardPaid(t, byId), 0) + adjOf(m);

  // 그 달 혜택을 정하는 '지난달 실적' 구간
  // 카드를 등록한 달은 1일에 등록했을 때만 다 적었다고 봐요 (중간에 등록했으면 그 앞은 몰라서 물어봐요)
  const made = Number(c.createdAt) > 0 ? toDateStr(new Date(Number(c.createdAt))) : "";
  const tracked = made && (made.slice(8) === "01" ? made.slice(0, 7) : shiftMonth(made.slice(0, 7), 1));
  const reachedFor = (m: string): number | null => {
    if (!rules) return null;
    const prev = shiftMonth(m, -1), rec = c.months?.[prev], sum = sumOf(prev);
    const counted = rules.tiers.reduce((v, x) => (sum >= x ? x : v), 0);
    const got = rec?.met ?? (counted > 0 || rec?.adj !== undefined || (tracked && prev >= tracked) ? counted : null);
    return isFresh(c, m) ? Math.max(rules.newTier, got ?? 0) : got;
  };
  const reached = reachedFor(ym);
  /** 새 카드 면제를 뺀 실적: 등록한 달은 0, 그다음 달은 적은 지출로 */
  const realFor = (m: string): number | null => {
    if (!rules || !isFresh(c, m)) return reachedFor(m);
    if (m === c.issued) return 0;
    const prev = shiftMonth(m, -1), rec = c.months?.[prev], counted = rules.tiers.reduce((v, x) => (sumOf(prev) >= x ? x : v), 0);
    // 발급한 달 안에 등록했으면 그 카드로 쓴 건 다 적었다고 봐요
    return rec?.met ?? (counted > 0 || rec?.adj !== undefined || (made && made.slice(0, 7) <= prev) ? counted : null);
  };
  /** 그 달에 이 혜택이 열렸는지: 실적이면 그 구간 · 못 받으면 0 · 모르면 null */
  const openFor = (perk: Perk, m: string): number | null => {
    const yes = answerOf(c, perk.ask), at = perk.need > 0 ? (perk.realOnly ? realFor(m) : reachedFor(m)) : 1;
    return yes === false || (at !== null && at < perk.need) ? 0 : yes === null || at === null || laterYear(c, perk, m) ? null : Math.max(1, at);
  };

  const year = ym.slice(0, 4);
  const monthsOfYear = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`);
  /** 그 달 결제들 (나눠 적은 기록은 결제 한 번 · 환불은 뺀 금액) */
  const paysOf = (m: string): Pay[] => {
    const pays = new Map<string, Pay>();
    for (const t of mine) {
      const mineOnly = num(t.amount), full = cardPaid(t, byId);
      // 🏢 회사가 요금을 다 내준 결제는 내 부담이 0원이라도 카드로는 결제했어요
      if (String(t.date).slice(0, 7) !== m || mineOnly < 0 || !(mineOnly > 0 || full > 0)) continue;
      const back = refunds?.get(t.id) || 0, key = t.splitId || t.id, was = pays.get(key);
      const paid = back > 0 && mineOnly > 0 ? Math.round((full * Math.max(0, mineOnly - back)) / mineOnly) : full;
      pays.set(key, was ? { ...was, paid: was.paid + paid } : { id: key, date: t.date, createdAt: num(t.createdAt), memo: t.memo || "", items: t.items || "", category: t.category, auto: !!t.auto, paid });
    }
    return [...pays.values()].sort(byDay);
  };
  // 횟수 혜택: 결제와 묶어서 세요 (지우거나 환불하면 횟수도 돌아와요)
  // - 직접 추가한 결제 먼저, 그다음 저절로 찾은 결제를 날짜 순서로, 남은 칸에 기록에 없는 사용
  // - 한도는 월 횟수와, 1년 횟수에서 앞 달까지 쓴 걸 뺀 것 중 작은 쪽. 지난달 실적 미달이면 0
  let perkWon = 0;
  const perks: PerkView[] = (rules?.perks ?? []).map((perk) => {
    const picks = c.picks?.[perk.key] ?? {}, auto = (x: Pay) => matches(perk, x) && x.paid >= (perk.min || 1);
    let usedYear = 0;
    const byYm = new Map(monthsOfYear.map((m) => {
      const at = openFor(perk, m), cap = at === 0 ? 0 : Math.max(0, Math.min(perk.month ?? Infinity, (perk.year ?? Infinity) - usedYear));
      const all = paysOf(m).filter((x) => x.paid > 0), found = all.filter((x) => picks[x.id] === undefined && auto(x));
      const pays = [...all.filter((x) => picks[x.id]), ...found].slice(0, cap).sort(byDay), ids = new Set(pays.map((x) => x.id));
      const hand = c.months?.[m]?.uses?.[perk.key];
      const n = hand ? Math.min(cap - pays.length, Math.max(0, hand.n - hand.auto - Math.max(0, found.length - hand.auto))) : 0;
      const used = pays.length + n;
      usedYear += used;
      // 지난달 실적을 모르는 달은 받은 혜택 금액에 안 넣어요
      if (at !== null && m <= curYm) perkWon += used * perk.off;
      return [m, { used, pays, extra: { ym: m, n, auto: found.length }, others: perk.match && (cap > 0 || at !== 0) ? all.filter((x) => !ids.has(x.id) && x.paid >= (perk.min || 1)) : [] }] as const;
    }));
    const now = byYm.get(ym)!, shown = perk.month ? [now] : [...byYm.values()];
    return {
      perk, usedMonth: now.used, usedYear, pays: shown.flatMap((x) => x.pays), extras: shown.map((x) => x.extra).filter((x) => x.n > 0), now: now.extra, others: now.others,
      left: Math.max(0, Math.min(perk.month ? perk.month - now.used : Infinity, perk.year ? perk.year - usedYear : Infinity))
    };
  });
  // 한도 혜택: 기록으로 계산한 예상 (손으로 고쳤으면 그 금액 + 그 뒤에 늘어난 예상)
  const limitsOf = (m: string): LimitView[] => {
    if (!rules?.limits.length) return [];
    const at = reachedFor(m) ?? 0, pays = paysOf(m).filter((x) => x.paid > 0), est = rules.estimate?.(pays, rules.limits, { answers: c.answers, picks: c.picks }) ?? { hits: [], misses: [] };
    const taken = new Set(est.hits.map((h) => h.pay.id));
    return rules.limits.map((group) => {
      const limit = limitOf(group, at), hand = c.months?.[m]?.got?.[group.key];
      // 지난달 실적이 모자라면 할인받은 결제도 빠진 결제도 없어요
      const mine = limit > 0 ? est.hits.filter((h) => h.group === group.key) : [];
      // 날짜 순서로 한도만큼만
      let auto = 0;
      const hits: Hit[] = [], over: Hit[] = [];
      for (const h of mine) { const off = Math.min(h.off, limit - auto); auto += off; if (off > 0) hits.push({ ...h, off }); else over.push({ ...h, off: 0 }); }
      const areas = group.areas.map((area): AreaView => {
        const used = mine.filter((h) => h.area === area.key);
        return { area, used: used.length, left: area.month ? Math.max(0, area.month - used.length) : null, last: used[used.length - 1]?.pay.date ?? "" };
      });
      // 빠진 결제: 이 묶음 같은 것 먼저, 그다음 다른 할인에 안 들어간 결제
      const miss = new Map(est.misses.filter((x) => x.group === group.key).map((x) => [x.pay.id, x]));
      const others = limit > 0 ? pays.filter((x) => !taken.has(x.id) && group.areas.some((a) => !a.min || x.paid >= a.min)).map((pay): OtherPay => {
        const x = miss.get(pay.id);
        return c.picks?.[group.key]?.[pay.id] === false ? { pay, why: "out" } : { pay, area: x?.area, why: x?.why, hand: x?.hand };
      }) : [];
      // 손으로 고친 금액엔 그 뒤에 적은 결제의 할인만 더해요 (예전 결제를 넣고 빼거나 답을 바꿔도 고친 금액 그대로)
      const later = hand?.at ? mine.reduce((s, h) => s + (h.pay.createdAt > hand.at! ? h.off : 0), 0) : Math.max(0, auto - (hand?.auto ?? 0));
      return { group, limit, auto, hits, over, areas, others: [...others.filter((x) => x.why), ...others.filter((x) => !x.why)], hand: !!hand, got: hand ? Math.min(Math.max(limit, hand.n), hand.n + later) : auto };
    });
  };
  const limits = limitsOf(ym);

  const spent = sumOf(ym);
  // 1년 실적
  const from = yearStartOf(c, ym), goal = num(c.yearlyGoal);
  const yearMonths = Array.from({ length: monthsFrom(from, ym) + 1 }, (_, i) => shiftMonth(from, i));
  const fit = c.yearAdj?.[from], yearAdj = num(fit?.n), monthsLeft = 12 - monthsFrom(from, ym);
  const yearSpent = yearMonths.reduce((s, m) => s + sumOf(m), 0) + yearAdj;
  const giftYear = from.slice(5) !== "01" ? "다음" : ym.slice(0, 4) === curYm.slice(0, 4) ? "내년" : `${Number(ym.slice(0, 4)) + 1}년`;
  const yearView = goal > 0 ? {
    name: rules?.gift ? `${giftYear} ${rules.gift.label}` : c.yearlyName || "연간 실적",
    from, spent: yearReady ? yearSpent : null, adj: yearAdj, fitYm: fit?.ym ?? "", left: Math.max(0, goal - yearSpent), monthsLeft
  } : null;

  // 이번 달 얼마 쓰면 무엇이 열리는지
  const steps: Step[] = [];
  // 새 카드라 다음 달 혜택을 그냥 주면 그 구간까지는 채울 필요가 없어요
  const free = rules && isFresh(c, shiftMonth(ym, 1)) ? rules.newTier : 0;
  const step = (key: Step["key"], label: string, need: number) => { if (need > free) steps.push({ key, label, need, left: Math.max(0, need - spent), done: spent >= need }); };
  const next = `${Number(shiftMonth(ym, 1).slice(5))}월`;
  const monthly = num(c.monthlyGoal);
  if (monthly > 0) {
    if (rules?.limits.length) {
      const label = (n: number) => { const s = limitSum(rules, n); return s > 0 ? `${next} 할인 최대 ${s / 10_000}만원` : `${next} 혜택`; };
      // 지금보다 할인이 늘어나는 바로 다음 구간
      const now = limitSum(rules, Math.max(free, spent));
      const mid = rules.tiers.find((x) => x < monthly && spent < x && limitSum(rules, x) > now);
      if (mid) step("tier", label(mid), mid);
      step("goal", label(monthly), monthly);
    } else step("goal", `${Number(ym.slice(5))}월 ${rules?.perks.length ? "필수 실적" : "목표"}`, monthly);
  }
  if (yearView && yearReady) {
    const need = monthShare(goal, yearSpent - spent, monthsLeft), left = Math.min(yearView.left, Math.max(0, need - spent));
    steps.push({ key: "year", label: yearView.name, need, left, done: left === 0 });
  }

  // 식사권은 다녀온 해에 세요
  const gifts = Object.entries(c.gifts ?? {}).filter(([y, g]) => g.state === "used" && (g.usedAt?.slice(0, 4) ?? y) === year).length * (rules?.gift?.value ?? 0);
  const events = eventViews(c, mine.filter((t) => !isSkipped(c, t, byId)), byId);
  // 리워드는 올해 지급일이 지난 것만 (1월에 지급되는 건 지난해 11월 실적)
  const payDay = (m: string) => `${m}-${String(rules?.reward?.day ?? 1).padStart(2, "0")}`;
  const rewardWon = rules?.reward ? monthsOfYear.reduce((s, m) => s + (payDay(m) <= now ? rewardOf(rules, reachedFor(shiftMonth(m, -1)) ?? 0) : 0), 0) : 0;
  const received = gifts + perkWon + rewardWon + eventsGot(events, year)
    + monthsOfYear.filter((m) => m <= curYm).reduce((s, m) => s + limitsOf(m).reduce((a, l) => a + l.got, 0), 0);
  const inYear = new Set(yearMonths);
  return {
    card: c, rules, ym, spent, adj: adjOf(ym), steps, reached, fresh: isFresh(c, ym), prevSpent: sumOf(shiftMonth(ym, -1)),
    real: realFor(ym), reward: rules?.reward ? { off: rewardOf(rules, reached ?? 0), payAt: payDay(shiftMonth(ym, 1)) } : null, events, perks, limits, year: yearView, received,
    monthTxs: byMonth.get(ym) ?? [], skippedTxs, yearTxs: yearView ? [...byMonth].filter(([m]) => inYear.has(m)).flatMap(([, l]) => l) : []
  };
}

/** 이 달에 그 카드로 더 써야 하는 금액 (목표를 다 채우려면) */
export const leftToSpend = (v: CardView) => Math.max(0, ...v.steps.filter((s) => !s.done).map((s) => s.left));

/** 지난달 실적으로 이번 달 할인이 열렸는지 (신한은 30만원만 채우면 라운지만 되고 할인 한도는 없어요 · 모르면 null) */
export const discountOpen = (v: CardView): boolean | null =>
  v.reached === null ? null : v.rules?.limits.length ? limitSum(v.rules, v.reached) > 0 : v.reached > 0;
/** 지금 쓸 수 있는 혜택인지 (지난달 실적을 모르면 null) */
export const perkOpen = (v: CardView, p: Perk): boolean | null => {
  const yes = answerOf(v.card, p.ask), at = p.realOnly ? v.real : v.reached;
  if (yes === false || (p.need > 0 && at !== null && at < p.need)) return false;
  return yes === null || (p.need > 0 && at === null) || laterYear(v.card, p, v.ym) ? null : true;
};
/** 아직 답하지 않은 카드 질문 */
export const openAsks = (v: CardView) => (v.rules?.asks ?? []).filter((a) => answerOf(v.card, a.key) === null);

/** 신청한 식사권을 쓸 수 있는 마지막 날 (신청한 날부터 12개월) */
export const giftUntil = (at: string) => {
  const y = Number(at.slice(0, 4)) + 1, md = at.slice(5);
  return `${y}-${md === "02-29" ? "02-28" : md}`;
};

export const GIFT_LABEL: Record<GiftState, string> = { before: "신청 전", asked: "신청 완료", used: "사용 완료", none: "대상 아님" };

/** 보여줄 식사권: 작년에 신청해서 기간이 남은 것(다녀왔어도 되돌릴 수 있게) + 올해 것 */
export function giftRows(c: PayCard, today: string): (CardGift & { year: string })[] {
  const y = today.slice(0, 4), last = String(Number(y) - 1), old = c.gifts?.[last];
  return [...(old?.at && giftUntil(old.at) >= today ? [{ ...old, year: last }] : []), { state: "before" as GiftState, ...c.gifts?.[y], year: y }];
}

/** 카드 계산에 필요한 가장 이른 달: 연간 목표를 세는 달 · 1년 횟수를 기록에서 세는 카드는 지난해 12월(1월 혜택을 정하는 달) · 이벤트 시작 달 (없으면 null) */
export function earliestNeeded(cards: PayCard[], ym: string): string | null {
  const list = cards.flatMap((c) => [
    ...(num(c.yearlyGoal) > 0 ? [yearStartOf(c, ym)] : []),
    // 1월에 지급되는 리워드는 11월 실적으로 정해져요
    ...(rulesOf(c.kind)?.perks.some((p) => p.match && p.year) ? [`${Number(ym.slice(0, 4)) - 1}-${rulesOf(c.kind)?.reward ? 11 : 12}`] : []),
    // 아직 안 받은 이벤트의 이용 금액 (마감 뒤 석 달 · 시작한 지 한 해까지만 읽어요)
    ...Object.values(c.events ?? {}).flatMap((e) => (num(e.spend) > 0 && e.from && !e.got && (e.due ?? "9999") >= shiftMonth(ym, -3) && e.from >= shiftMonth(ym, -12) ? [e.from.slice(0, 7)] : []))
  ]).sort();
  return list[0] ?? null;
}

/** 지출을 적은 뒤 알림에 붙일 말: 이 기록으로 새로 센 혜택 (없으면 null) */
export function benefitNews(before: CardView, after: CardView): string | null {
  for (const p of after.perks) {
    const was = before.perks.find((x) => x.perk.key === p.perk.key);
    if (was && p.usedMonth > was.usedMonth && perkOpen(after, p.perk)) return `${p.perk.icon} ${p.perk.label} ${p.perk.off ? p.perk.word ?? "할인" : "혜택"} 적용 (${p.left ? `${p.left}번 남음` : "모두 사용"})`;
  }
  const gain = after.limits.reduce((s, l, i) => s + l.got - (before.limits[i]?.got ?? 0), 0);
  return gain > 0 ? `💳 예상 할인 ${gain.toLocaleString("ko-KR")}원` : null;
}

/** 이 달에 더 받을 수 있는 할인 금액 (홈에 보이는 혜택만 · 엔진오일처럼 가끔 쓰는 건 빼요) */
export const leftOff = (v: CardView) =>
  v.limits.reduce((s, l) => s + Math.max(0, l.limit - l.got), 0) + v.perks.reduce((s, p) => s + (p.perk.home && perkOpen(v, p.perk) ? p.left * p.perk.off : 0), 0);

/** 지금 못 받는 혜택의 이유 (받을 수 있거나 모르면 null) */
export function closedWhy(v: CardView, p: Perk): string | null {
  if (perkOpen(v, p) !== false) return null;
  const ask = v.rules?.asks.find((a) => a.key === p.ask);
  if (ask && answerOf(v.card, ask.key) === false) return `${ask.yes} 카드만`;
  return p.realOnly && v.card.issued === v.ym ? `${v.rules!.issuedLabel}은 제외` : `지난달 ${(p.need / 10_000).toLocaleString("ko-KR")}만원 이상`;
}
