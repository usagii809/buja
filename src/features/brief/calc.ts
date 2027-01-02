// 📮 주간 · 월간 보고서 (v3.2.169 · 12/27 태형: "유능한 비서가 작성한 것처럼")
// - 문장은 정해둔 규칙으로 만들어요 (AI 없음 · 숫자는 전부 기록에서 직접)
// - 숫자 기준은 홈 가용 예산과 같아요: 주간은 💸 지출 칸(정기 결제 빼고 · 경조사비는 2026년 12월까지만 빼고), 월간은 전체 쓴 돈 + 지출 예산
// - 그 주 · 그 달이 '끝났을 때' 모습으로 써요. 알림은 앱이 미리 만들어 둔 문장을 Worker가 월요일 · 1일 아침에 보내요
import { CATEGORIES, CATEGORY_MAP, MONTH_ONLY, budgetOf, inAllowance, isReserveMember, normalizeCategory, type Budget } from "../../lib/categories";
import { daysInMonth, getPeriodInfo, shiftMonth, toDateStr, todayYm } from "../../lib/dates";
import { formatKRW } from "../../lib/format";
import { josa } from "../../lib/josa";
import { isVariable, type Transaction } from "../../lib/types";
import { computeSummary, pooledSpent, totalSpentOf, type Summary } from "../budget/calc";

export type BriefKind = "week" | "month";

export interface BriefSource {
  /** 가계부 기록 (회사 돈 · 상품권 뺀 것 · 이 주 · 이 달 · 비교할 앞 기간까지) */
  txs: Transaction[];
  budgetOfMonth: (ym: string) => Budget;
  /** 💵 그 달 들어온 돈 */
  inflowOf: (ym: string) => number;
  /** 💳 그 달 가계부 밖에서 쓴 돈 (회사 돈 · 상품권 · 자기계발 지원 · 회사 지원) · 월간의 전체 쓴 돈에만 더해요 */
  extraOf: (ym: string) => number;
  /** 🔁 그 달 아직 안 나간 정기 결제 (이번 달만) */
  pendingOf: (ym: string) => number;
  /** ₿ 그 달 비트코인 (고정지출) */
  coinOf?: (ym: string) => number;
  /** 첫 기록 날짜 (중간부터 적은 기간과는 비교하지 않아요) */
  firstRecord: string | null;
}

export interface BriefRow { key: string; label: string; amount: number }

export interface Brief {
  kind: BriefKind;
  key: string;
  /** 기간 (둘 다 포함) */
  from: string;
  to: string;
  range: string;
  /** 큰 숫자: 주간 = 쓴 돈 / 월간 = 전체 쓴 돈 */
  total: number;
  /** 주간 = 그 주 기준 / 월간 = 지출 예산 (0이면 예산 없음) */
  base: number;
  /** base와 견준 쓴 돈 (주간은 total과 같아요) */
  spent: number;
  /** base − spent (+ 덜 씀) */
  diff: number;
  lines: string[];
  /** 많이 쓴 곳 4개까지 */
  top: BriefRow[];
  /** ✉️ 주간에서 따로 뺀 경조사비 (2026년 12월 기록만) */
  outside: number;
  /** 월간: 모은 돈 (수입을 안 적었으면 null) */
  saved: number | null;
  /** 알림 문구 (주간 제목의 '지난주'는 월요일에 오니까) */
  push: { title: string; body: string };
}

const amountOf = (t: Transaction) => Number(t.amount) || 0;
const sum = (list: Transaction[]) => list.reduce((s, t) => s + amountOf(t), 0);
const pad = (n: number) => String(n).padStart(2, "0");
const addDays = (date: string, n: number) => { const d = new Date(`${date}T00:00:00`); d.setDate(d.getDate() + n); return toDateStr(d); };
/** 이모지를 뗀 항목 이름 (문장 속에서 받침에 맞는 조사를 붙이려고) */
const nameOf = (key: string) => { const l = CATEGORY_MAP[key]?.label ?? key; return l.replace(/^[^\p{L}\p{N}]+/u, "").trim() || l; };

/** 그 날짜가 든 주의 월요일 */
export function mondayOf(date: string): string {
  const dow = new Date(`${date}T00:00:00`).getDay();
  return addDays(date, -((dow + 6) % 7));
}
export const lastWeekKey = (today: string) => addDays(mondayOf(today), -7);

/** 주소 · 알림에 쓰는 이름: week-2026-12-21 · month-2026-12 */
export const briefId = (kind: BriefKind, key: string) => `${kind}-${key}`;
/** 보여줄 수 있는 보고서만 (이번 달 · 지난달에 걸친 것 · 앞으로 올 것은 빼요) */
export function parseBriefId(id: string | null, today: string): { kind: BriefKind; key: string } | null {
  const cur = today.slice(0, 7), prev = shiftMonth(cur, -1);
  const w = /^week-(\d{4}-\d{2}-\d{2})$/.exec(id || "");
  if (w) return !Number.isNaN(Date.parse(w[1])) && mondayOf(w[1]) === w[1] && w[1] <= today && w[1].slice(0, 7) >= prev ? { kind: "week", key: w[1] } : { kind: "week", key: lastWeekKey(today) };
  const m = /^month-(\d{4}-\d{2})$/.exec(id || "");
  if (m) return { kind: "month", key: m[1] === cur ? cur : prev };
  return null;
}

const rowsOf = (list: Transaction[]): BriefRow[] => {
  const by = new Map<string, number>();
  list.forEach((t) => { const k = normalizeCategory(t.category); by.set(k, (by.get(k) || 0) + amountOf(t)); });
  return CATEGORIES.map((c) => ({ key: c.key, label: c.label, amount: by.get(c.key) || 0 })).filter((r) => r.amount > 0).sort((a, b) => b.amount - a.amount);
};

/** 앞 기간보다 가장 많이 달라진 항목 (20% · min원 넘게 달라졌을 때만) */
function biggestChange(cur: Transaction[], prev: Transaction[], min: number): { key: string; diff: number } | null {
  // 앞 기간에 적은 게 하나도 없으면 '늘었어요'가 아니라 비교할 게 없는 거예요
  if (!prev.length) return null;
  const a = new Map(rowsOf(cur).map((r) => [r.key, r.amount])), b = new Map(rowsOf(prev).map((r) => [r.key, r.amount]));
  let best: { key: string; diff: number } | null = null;
  new Set([...a.keys(), ...b.keys()]).forEach((key) => {
    const before = b.get(key) || 0, diff = (a.get(key) || 0) - before;
    if (Math.abs(diff) < min || Math.abs(diff) < before * 0.2) return;
    if (!best || Math.abs(diff) > Math.abs(best.diff)) best = { key, diff };
  });
  return best;
}

/** 첫 문장: 기준과 견줘서 어땠는지 */
function verdict(diff: number, base: number): string {
  if (base > 0 && diff >= base * 0.2) return "아주 알뜰하게 쓰셨어요.";
  if (diff >= 0) return "전체로는 잘 지키셨어요.";
  if (diff >= -base * 0.1) return "기준을 살짝 넘었어요.";
  return "평소 기준보다 많이 쓰셨어요.";
}
/** 앞 문장과 뒤 문장을 이어요: 잘 지켰는데 늘었으면 '다만', 넘었는데 줄었으면 '그래도' */
const join = (good: boolean, up: boolean) => (good && up ? "다만 " : !good && !up ? "그래도 " : "");

const changeLine = (c: { key: string; diff: number } | null, than: string, good: boolean | null) =>
  c ? `${good === null ? "" : join(good, c.diff > 0)}${josa(nameOf(c.key), "이", "가")} ${than}보다 ${formatKRW(Math.abs(c.diff))} ${c.diff > 0 ? "늘었어요" : "줄었어요"}.` : null;

/** 그 달 예산 · 쓴 돈 (끝난 달처럼 실제로 쓴 돈만) */
function monthSummary(ym: string, src: BriefSource) {
  const txs = src.txs.filter((t) => String(t.date).slice(0, 7) === ym);
  const end = getPeriodInfo(ym, new Date(Number(ym.slice(0, 4)), Number(ym.slice(5)), 1));
  return { txs, s: computeSummary(src.budgetOfMonth(ym), txs, end, 0, src.inflowOf(ym), src.coinOf?.(ym) ?? 0) };
}
/** ✉️ 경조사비 예산을 뺀 평소 지출 예산 */
const usualBudget = (s: Summary) => Math.max(0, s.paceBudget - s.eventBudget);
/** 💸 지출 칸에 들어가는 기록 (정기 결제 빼고 · ✉️ 경조사비는 그 기록의 달 기준으로). ym을 주면 그 달 기준으로 봐요 */
const inPace = (t: Transaction, ym = String(t.date).slice(0, 7)) => isVariable(t) && inAllowance(normalizeCategory(t.category), ym);

/** ✉️ 경조사비 중 예산이 쓴 만큼 늘어나는 것 (2027년 1월 기록부터) */
const isEvent = (t: Transaction) => inPace(t) && MONTH_ONLY.includes(normalizeCategory(t.category));

export function weekBrief(monday: string, src: BriefSource): Brief {
  const sunday = addDays(monday, 6);
  const between = (from: string, to: string) => src.txs.filter((t) => t.date >= from && t.date <= to);
  const all = between(monday, sunday).filter(isVariable);
  const list = all.filter((t) => inPace(t));
  const total = sum(list);
  // 기준 = 날마다 그 달의 하루 기준을 더한 값 (주가 두 달에 걸쳐도 맞게 · 한 달 안이면 홈 '이번 주'와 같아요)
  // + ✉️ 그 주에 쓴 경조사비 (쓴 만큼 예산도 늘어서 · v3.5.199). 말투는 경조사비를 뺀 평소 기준으로 정해요
  const daily = new Map<string, number>();
  const auto = new Set<string>(); // ✉️ 쓴 만큼 예산이 늘어나는 달
  let usual = 0;
  for (let i = 0; i < 7; i++) {
    const ym = addDays(monday, i).slice(0, 7);
    if (!daily.has(ym)) {
      const { s } = monthSummary(ym, src);
      daily.set(ym, Math.floor(usualBudget(s) / daysInMonth(ym) / 100) * 100);
      if (s.eventsAuto) auto.add(ym);
    }
    usual += daily.get(ym)!;
  }
  const base = usual + Math.max(0, sum(list.filter((t) => isEvent(t) && auto.has(String(t.date).slice(0, 7)))));
  const diff = base - total;
  const top = rowsOf(list);
  const lines: string[] = [];
  const good = base > 0 ? diff >= 0 : null;
  if (!all.length) lines.push("적어두신 지출이 없어요. 빠진 게 있으면 지금 적어주세요.");
  else {
    if (base > 0) lines.push(verdict(diff, usual));
    // 한 건이 절반 가까이면 그걸 먼저 (환불한 결제는 빼고)
    const refunded = new Set(src.txs.map((t) => t.refundOf).filter(Boolean));
    const one = list.filter((t) => !refunded.has(t.id)).sort((a, b) => amountOf(b) - amountOf(a))[0];
    const prevFrom = addDays(monday, -7);
    const prevOk = !!src.firstRecord && src.firstRecord <= prevFrom;
    if (one && amountOf(one) >= 50000 && amountOf(one) >= total * 0.4 && amountOf(one) <= total) {
      lines.push(`${one.memo || nameOf(normalizeCategory(one.category))} ${formatKRW(amountOf(one))} 한 건이 가장 컸어요.`);
    } else {
      // 두 주를 같은 기준으로: 전주에 경조사비를 뺐으면 이번 주도 빼고 견줘요
      const same = (t: Transaction) => inPace(t, prevFrom.slice(0, 7));
      const line = prevOk ? changeLine(biggestChange(all.filter(same), between(prevFrom, addDays(monday, -1)).filter(same), 20000), "전주", good) : null;
      if (line) lines.push(line);
    }
  }
  const outlook = monthOutlook(sunday, src);
  if (outlook) lines.push(outlook);
  const best = top[0];
  const [m1, d1, m2, d2] = [monday.slice(5, 7), monday.slice(8), sunday.slice(5, 7), sunday.slice(8)].map(Number);
  return {
    kind: "week", key: monday, from: monday, to: sunday,
    range: m1 === m2 ? `${m1}월 ${d1}~${d2}일` : `${m1}월 ${d1}일 ~ ${m2}월 ${d2}일`,
    total, base, spent: total, diff, lines, top: top.slice(0, 4), outside: sum(all.filter((t) => !inPace(t))), saved: null,
    push: {
      title: `📮 지난주 보고 · ${formatKRW(total)}`,
      body: [!all.length ? "적어두신 지출이 없어요. 빠진 게 있으면 적어주세요." : base > 0 ? diffLine(diff, "기준") : "",
        best ? `${josa(nameOf(best.key), "이", "가")} ${formatKRW(best.amount)}으로 가장 컸어요.` : ""].filter(Boolean).join(" ")
    }
  };
}

/** 그 주가 끝난 뒤, 남은 날 하루에 얼마면 되는지 */
function monthOutlook(sunday: string, src: BriefSource): string | null {
  const ym = sunday.slice(0, 7), m = Number(ym.slice(5));
  const { txs, s } = monthSummary(ym, src);
  if (usualBudget(s) <= 0) return null;
  const days = daysInMonth(ym) - Number(sunday.slice(8));
  // ✉️ 달이 남았으면 경조사비는 예산 · 지출 둘 다에서 빼요 (앞날로 미리 적은 축의금 몫까지 '하루 얼마'로 나누지 않게)
  const left = days === 0 ? s.paceBudget - s.paceSpent
    : usualBudget(s) - sum(txs.filter((t) => inPace(t) && !isEvent(t) && t.date <= sunday));
  if (days === 0) return left >= 0 ? `${m}월 지출 예산은 ${formatKRW(left)} 남기고 마치셨어요.` : `${m}월 지출 예산은 ${formatKRW(-left)} 넘기고 끝났어요.`;
  if (left <= 0) return `${m}월 지출 예산은 이미 ${left < 0 ? `${formatKRW(-left)} 넘었어요` : "다 쓰셨어요"}. 남은 ${days}일은 꼭 필요한 것만 쓰시는 게 좋겠어요.`;
  return `${m}월 지출 예산은 ${formatKRW(left)} 남아서, 남은 ${days}일은 하루 ${formatKRW(Math.floor(left / days / 100) * 100)} 안쪽이면 맞출 수 있어요.`;
}
const diffLine = (diff: number, than: string) => (diff === 0 ? `${than}에 딱 맞게 쓰셨어요.` : `${than}보다 ${formatKRW(Math.abs(diff))} ${diff > 0 ? "덜" : "더"} 쓰셨어요.`);

export function monthBrief(ym: string, src: BriefSource): Brief {
  const m = Number(ym.slice(5));
  const { txs, s } = monthSummary(ym, src);
  const budget = s.budget; // ✉️ 쓴 경조사비만큼 늘어난 예산
  const pending = Math.max(0, src.pendingOf(ym));
  const total = totalSpentOf(s) + pending + src.extraOf(ym);
  const saved = s.income > 0 ? s.projectedSavings - pending : null;
  const base = Math.max(0, s.paceBudget), spent = s.paceSpent, diff = base - spent, usual = usualBudget(s);
  const variable = txs.filter(isVariable);
  const top = rowsOf(variable);
  const lines: string[] = [];
  const good = base > 0 ? diff >= 0 : null;
  if (!variable.length) lines.push("적어두신 지출이 없어요. 빠진 게 있으면 지금 적어주세요.");
  else if (base > 0) lines.push(usual > 0 && diff >= usual * 0.2 ? "예산보다 훨씬 알뜰하게 쓰셨어요." : diff >= 0 ? "지출 예산을 잘 지키셨어요." : diff >= -usual * 0.1 ? "지출 예산을 살짝 넘었어요." : "지출 예산을 많이 넘었어요.");
  if (saved !== null && s.plannedSavings > 0) {
    if (Math.abs(s.gap) >= 10000) lines.push(`저축은 계획보다 ${formatKRW(Math.abs(s.gap))} ${s.gap > 0 ? "더 하셨어요" : "모자랐어요"}.`);
  }
  // 지난달을 다 기록했을 때만 비교 (10일 넘어 시작한 달은 빼요 · 카테고리 비교와 같은 기준)
  const prev = shiftMonth(ym, -1);
  if (src.firstRecord && src.firstRecord <= `${prev}-10`) {
    const before = src.txs.filter((t) => String(t.date).slice(0, 7) === prev && !t.auto);
    const line = changeLine(biggestChange(variable, before, 30000), `${Number(prev.slice(5))}월`, good);
    if (line) lines.push(line);
  }
  // 예산을 가장 많이 넘은 항목 (💰 예비비는 받아주는 항목까지 합쳐서)
  const over = CATEGORIES.filter((c) => !isReserveMember(c.key) && budgetOf(budget, c.key) > 0)
    .map((c) => ({ key: c.key, by: pooledSpent(s.usage, c.key) - budgetOf(budget, c.key) })).sort((a, b) => b.by - a.by)[0];
  if (over && over.by >= 10000) lines.push(`${josa(nameOf(over.key), "은", "는")} 예산을 ${formatKRW(over.by)} 넘었어요. 다음 달엔 줄이거나 예산을 다시 잡아보세요.`);
  const best = top[0];
  return {
    kind: "month", key: ym, from: `${ym}-01`, to: `${ym}-${pad(daysInMonth(ym))}`, range: `${m}월 1~${daysInMonth(ym)}일`,
    total, base, spent, diff, lines, top: top.slice(0, 4), outside: 0, saved,
    push: {
      title: `📮 ${m}월 보고 · 전체 ${formatKRW(total)}`,
      body: [base > 0 && variable.length ? diffLine(diff, "지출 예산") : "", saved !== null && saved > 0 ? `${formatKRW(saved)} 모으셨어요.` : "",
        best ? `${josa(nameOf(best.key), "이", "가")} ${formatKRW(best.amount)}으로 가장 컸어요.` : ""].filter(Boolean).join(" ")
    }
  };
}

/** 이 보고서의 기록만 고르기 (줄 · 큰 숫자를 누르면 나오는 내역 · 숫자와 같은 기준으로). outside = ✉️ 주간에서 따로 뺀 줄 */
export const briefPick = (b: Pick<Brief, "kind" | "from" | "to">, category?: string, outside = false) => (t: Transaction) =>
  t.date >= b.from && t.date <= b.to && !t.company && !t.gift && isVariable(t) && (b.kind === "month" || inPace(t) !== outside)
  && (!category || normalizeCategory(t.category) === category);

/** 앱이 Worker에 미리 올려두는 알림 문구: 지난주 · 이번 주 · 지난달 · 이번 달 */
export function briefPushes(today: string, src: BriefSource): { id: string; title: string; body: string }[] {
  const cur = todayYm(new Date(`${today}T00:00:00`));
  return [weekBrief(lastWeekKey(today), src), weekBrief(mondayOf(today), src), monthBrief(shiftMonth(cur, -1), src), monthBrief(cur, src)]
    .map((b) => ({ id: briefId(b.kind, b.key), ...b.push }));
}
