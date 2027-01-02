// Firestore 읽기/쓰기는 전부 이 파일에서. 화면 코드는 여기 함수만 불러요.
import {
  addDoc, arrayRemove, arrayUnion, collection, deleteDoc, deleteField, disableNetwork, doc, documentId, enableNetwork, getDoc, getDocs, increment, limit,
  orderBy, query, runTransaction, setDoc, updateDoc, waitForPendingWrites, where, writeBatch, type DocumentData, type WriteBatch
} from "firebase/firestore";
import { auth, db } from "../lib/firebase";
import { asDefaultBudget, MONTH_ONLY, applyCategoryConfig, CATEGORY_MAP, DEFAULT_NO_BUDGET, isCustomKey, BUDGET_KEYS, normalizeBudget, normalizeCategory, normalizeSpender, type Budget, type CategoryConfig } from "../lib/categories";
import { dueDateInMonth, shiftMonth, todayStr, todayYm } from "../lib/dates";
import { patchTicket, rememberTicket } from "../features/lottery/local";
import type { RestNet } from "../lib/restNet";
import type { CardEvent, CardGift, Goal, Inflow, LotteryTicket, PayCard, Profile, RecurringRule, Settlement, Transaction } from "../lib/types";
import { dueFees } from "../features/cards/calc";
import { normalizeCoin, pendingDays, type Coin, type CoinDay } from "../features/coin/calc";
import { dueRecurring } from "../features/recurring/calc";
import { hasRanks, normalizeRanks, type Ranks, type RankWho } from "../features/rank/calc";

const BASE = "ledgers/shared_household";

/** 😴 숨은 화면의 실시간 연결 쉬기 · 잇기 (lib/restNet.ts) */
export const restNet: RestNet = { flush: () => waitForPendingWrites(db), pause: () => disableNetwork(db), resume: () => enableNetwork(db) };

/** 우리가 일부러 멈춘 이유(한글 메시지)는 그대로 보여주고, 그 외 오류는 기본 문구로 */
export function userMessage(err: unknown, fallback: string): string {
  const m = err instanceof Error ? err.message : "";
  return /[가-힣]/.test(m) ? m : fallback;
}
export const refs = {
  transactions: () => collection(db, `${BASE}/transactions`),
  transaction: (id: string) => doc(db, `${BASE}/transactions/${id}`),
  months: () => collection(db, `${BASE}/months`),
  month: (ym: string) => doc(db, `${BASE}/months/${ym}`),
  defaultBudget: () => doc(db, `${BASE}/config/defaultBudget`),
  recurring: () => collection(db, `${BASE}/recurring`),
  recurringRule: (id: string) => doc(db, `${BASE}/recurring/${id}`),
  goals: () => collection(db, `${BASE}/goals`),
  goal: (id: string) => doc(db, `${BASE}/goals/${id}`),
  noSpendBest: () => doc(db, `${BASE}/config/noSpendBest`),
  /** 🤵👰 태형 신랑감 등수 · 경은 주부 단수 (날짜별 · v3.2.134) */
  ranks: () => doc(db, `${BASE}/config/ranks`),
  categories: () => doc(db, `${BASE}/config/categories`),
  /** ₿ 비트코인 모으기 (v3.4.196) */
  coin: () => doc(db, `${BASE}/config/coin`),
  settlements: () => collection(db, `${BASE}/settlements`),
  profiles: () => collection(db, `${BASE}/profiles`),
  profile: (uid: string) => doc(db, `${BASE}/profiles/${uid}`),
  lotteries: () => collection(db, `${BASE}/lottery`),
  lottery: (id: string) => doc(db, `${BASE}/lottery/${id}`),
  // 같이 보기: 복권 · 쿠폰 · 저축 소식에 단 반응 (문서 id = 소식 id)
  feedReactions: () => collection(db, `${BASE}/feedReactions`),
  feedReaction: (id: string) => doc(db, `${BASE}/feedReactions/${id}`),
  // 🔔 알림 받을 기기 (문서 id = 기기 구독 주소의 해시)
  pushSub: (id: string) => doc(db, `${BASE}/pushSubs/${id}`),
  pushSubs: () => collection(db, `${BASE}/pushSubs`),
  // 📦 오래된 달의 요약 (그래프 · 비교용. 진짜 기록에서 언제든 다시 만들 수 있어요)
  monthSummary: (ym: string) => doc(db, `${BASE}/monthSummaries/${ym}`),
  // 🔎 오래된 달의 기록 묶음 (전체 기간 검색 · 연간 결산용 · 한 달 = 문서 1개. 이것도 진짜 기록에서 다시 만들 수 있어요)
  monthArchives: () => collection(db, `${BASE}/monthArchives`),
  monthArchive: (ym: string) => doc(db, `${BASE}/monthArchives/${ym}`),
  // 예산 문서(months)와 섞이지 않게 따로 둬요
  settlement: (ym: string) => doc(db, `${BASE}/settlements/${ym}`),
  /** 💵 들어온 돈 (보너스 · 성과급 · v3.2.123) */
  inflows: () => collection(db, `${BASE}/inflows`),
  inflow: (id: string) => doc(db, `${BASE}/inflows/${id}`),
  /** 💳 카드 (실적 목표 · 연회비 · v3.2.185) */
  cards: () => collection(db, `${BASE}/cards`),
  card: (id: string) => doc(db, `${BASE}/cards/${id}`)
};

export const monthQuery = (ym: string) => query(refs.transactions(), where("yearMonth", "==", ym));

export const withId = <T>(id: string, data: DocumentData) => ({ id, ...data }) as T;

// ── 지출 ──
export type ExpenseInput = Pick<Transaction, "date" | "category" | "spender" | "amount" | "memo" | "items" | "company" | "gift" | "refundOf" | "fullPrice" | "companyPaid" | "listPrice" | "card">;

/** Firestore는 undefined 값을 못 받아서 빼고 보내요 */
const clean = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

/**
 * 오프라인이면 서버 확인을 기다리지 않아요.
 * 기록은 이미 폰 안에 저장돼서 화면에 바로 보이고, 연결되면 알아서 올라가요.
 * 반환값: "synced" = 서버까지 저장됨 / "queued" = 폰에 저장, 연결되면 올라감
 */
export async function localFirst(write: Promise<unknown>, waitMs = 2500): Promise<"synced" | "queued"> {
  write.catch((err) => console.error("서버 저장 오류:", err));
  if (typeof navigator !== "undefined" && navigator.onLine === false) return "queued";
  const timer = new Promise<"queued">((r) => setTimeout(() => r("queued"), waitMs));
  return Promise.race([write.then(() => "synced" as const), timer]);
}

// ── 방금 이 기기에서 고친 기록 ──
// 최근 120일보다 오래된 기록은 실시간으로 안 받아서, 연간 결산에서 연 내역 창처럼 '들고 있던 목록'은
// 지우거나 고쳐도 그대로였어요 (v3.2.150). 이 기기에서 바꾼 것만 기억해뒀다가 그 목록에 입혀요
const localEdits = new Map<string, Transaction | null>();
/** 들고 있던 기록의 지금 모습 (지웠으면 null · 이 기기에서 안 바꿨으면 그대로) */
export const withLocalEdit = (t: Transaction): Transaction | null => (localEdits.has(t.id) ? localEdits.get(t.id)! : t);
/** 저장에 실패하면 되돌려요 */
function rememberEdits(entries: [string, Transaction | null][], write: Promise<void>) {
  const before = entries.map(([id]) => [id, localEdits.has(id), localEdits.get(id)] as const);
  entries.forEach(([id, t]) => localEdits.set(id, t));
  write.catch(() => before.forEach(([id, had, t]) => (had ? localEdits.set(id, t ?? null) : localEdits.delete(id))));
  return write;
}

/** id를 주면 그 id로 저장해요 (↩️ 바로 환불의 '되돌리기'처럼 저장한 기록을 곧 다시 찾아야 할 때) */
export function addExpense(input: ExpenseInput, uid: string, id?: string) {
  // 기록과 '오래된 달 요약 다시 만들기' 표시를 한 묶음으로 (둘 중 하나만 저장되는 일 없게)
  const batch = writeBatch(db);
  staleInBatch(batch, [input.date]);
  // 문서 id를 먼저 만들고 저장해요 (오프라인에서도 바로 화면에 나와요)
  batch.set(id ? refs.transaction(id) : doc(refs.transactions()), {
    ...clean(input),
    yearMonth: input.date.slice(0, 7),
    createdBy: uid,
    createdAt: Date.now()
  });
  return batch.commit();
}
/** 🧾 한 번 결제를 여러 항목으로 나눠 저장 (전부 같이 저장되거나 함께 안 돼요) */
export function addSplitExpense(inputs: ExpenseInput[], uid: string) {
  const batch = writeBatch(db);
  staleInBatch(batch, inputs.map((x) => x.date));
  const splitId = `sp${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  const at = Date.now();
  // 목록에서 적은 순서대로 보이게 시각을 1씩 줄여요 (최신순이라)
  inputs.forEach((input, i) => batch.set(doc(refs.transactions()), { ...clean(input), splitId, yearMonth: input.date.slice(0, 7), createdBy: uid, createdAt: at - i }));
  return batch.commit();
}
/** 고치기. refundOf가 빈 문자열이면 원래 결제와의 연결을 끊고, fullPrice · companyPaid · listPrice가 0이면 자기계발비 · 회사 지원 · 바우처 표시를, card가 빈 문자열이면 결제 카드를 지워요 */
export function updateExpense(id: string, input: ExpenseInput, prev?: Transaction) {
  const batch = writeBatch(db);
  staleInBatch(batch, [input.date, prev?.date]);
  const { refundOf, fullPrice, companyPaid, listPrice, card, ...rest } = input;
  const link = refundOf ? { refundOf } : refundOf === "" ? { refundOf: deleteField() } : {};
  const full = fullPrice ? { fullPrice } : fullPrice === 0 ? { fullPrice: deleteField() } : {};
  const help = companyPaid ? { companyPaid } : companyPaid === 0 ? { companyPaid: deleteField() } : {};
  const list = listPrice ? { listPrice } : listPrice === 0 ? { listPrice: deleteField() } : {};
  const cardPatch = card ? { card } : card === "" ? { card: deleteField() } : {};
  batch.update(refs.transaction(id), { ...clean(rest), ...link, ...full, ...help, ...list, ...cardPatch, yearMonth: input.date.slice(0, 7), updatedAt: Date.now() });
  const write = batch.commit();
  if (!prev) return write;
  const after: Transaction = { ...prev, ...clean(rest), yearMonth: input.date.slice(0, 7) };
  if (refundOf) after.refundOf = refundOf; else if (refundOf === "") delete after.refundOf;
  if (fullPrice) after.fullPrice = fullPrice; else if (fullPrice === 0) delete after.fullPrice;
  if (companyPaid) after.companyPaid = companyPaid; else if (companyPaid === 0) delete after.companyPaid;
  if (listPrice) after.listPrice = listPrice; else if (listPrice === 0) delete after.listPrice;
  if (card) after.card = card; else if (card === "") delete after.card;
  return rememberEdits([[id, after]], write);
}
/** 한 건 지우기도 '오래된 달 요약 낡음' 표시와 한 묶음으로 (따로 지우면 오래된 달 그래프 · 결산에 지운 금액이 남았어요 · v3.1.121) */
export const deleteExpense = (t: Pick<Transaction, "id" | "date">) => deleteExpenses([t]);
/** 지운 기록 되살리기 (같은 id · 같은 내용으로 다시 저장) */
export function restoreExpenses(txs: Transaction[]) {
  const batch = writeBatch(db);
  staleInBatch(batch, txs.map((t) => t.date));
  txs.forEach(({ id, pending: _pending, ...data }) => batch.set(refs.transaction(id), clean(data as Record<string, unknown>)));
  return rememberEdits(txs.map((t) => [t.id, t]), batch.commit());
}
/** 결제와 연결된 환불까지 한 번에 지워요 (따로 지우면 중간에 한쪽만 남을 수 있어서) */
export function deleteExpenses(txs: Pick<Transaction, "id" | "date">[]) {
  const batch = writeBatch(db);
  staleInBatch(batch, txs.map((t) => t.date));
  txs.forEach((t) => batch.delete(refs.transaction(t.id)));
  return rememberEdits(txs.map((t) => [t.id, null]), batch.commit());
}

// ── 💵 들어온 돈 (보너스 · 성과급 · v3.2.123) ──
// 지출 기록(transactions)과 따로 둬요: 지출 합계 · 무지출 · 내역 · 그래프 · 알림이 지출만 보게
export type InflowInput = Pick<Inflow, "date" | "amount" | "who" | "memo">;
export const inflowMonthQuery = (ym: string) => query(refs.inflows(), where("yearMonth", "==", ym));
/** 최근에 적은 들어온 돈 (같이 보기 소식용 · 몇 건이라 실시간으로) */
export const recentInflowQuery = (since: number) => query(refs.inflows(), where("createdAt", ">=", since));
export function addInflow(input: InflowInput, uid: string) {
  return setDoc(doc(refs.inflows()), { ...clean(input), yearMonth: input.date.slice(0, 7), createdBy: uid, createdAt: Date.now() });
}
export function updateInflow(id: string, input: InflowInput) {
  return updateDoc(refs.inflow(id), { ...clean(input), yearMonth: input.date.slice(0, 7), updatedAt: Date.now() });
}
export const deleteInflow = (id: string) => deleteDoc(refs.inflow(id));
/** 지운 들어온 돈 되살리기 (같은 id · 같은 내용) */
export const restoreInflow = ({ id, ...data }: Inflow) => setDoc(refs.inflow(id), clean(data as Record<string, unknown>));

// ── 💳 카드 (실적 목표 · 연회비 · v3.2.185) ──
export type CardInput = Omit<PayCard, "id" | "createdAt" | "feeYears" | "months" | "yearAdj" | "gifts" | "picks" | "answers" | "events">;
export const addCard = (input: CardInput & Pick<PayCard, "months" | "gifts">) => setDoc(doc(refs.cards()), { ...clean(input), createdAt: Date.now() });
/** 고치기: 비운 칸(undefined)은 지워요 */
export const updateCard = (id: string, input: CardInput) =>
  updateDoc(refs.card(id), { ...Object.fromEntries(Object.entries(input).map(([k, v]) => [k, v === undefined ? deleteField() : v])), updatedAt: Date.now() });
const orDelete = (v: unknown) => (v === undefined ? deleteField() : v);
/** 그 달에 손으로 적은 것 하나 (met · uses.이름 · got.이름). 그 칸만 써서 둘이 같이 고쳐도 다른 칸은 그대로 · 없애려면 undefined */
export const setCardMonth = (id: string, ym: string, key: "met" | `uses.${string}` | `got.${string}`, value: number | { n: number; auto: number; at?: number } | undefined) =>
  updateDoc(refs.card(id), { [`months.${ym}.${key}`]: orDelete(value), updatedAt: Date.now() });
/** 혜택에 결제 하나 추가(true · 한도형 할인은 영역 이름) · 제외(false) · 저절로 세는 대로(undefined). clear = 같은 결제를 넣어 둔 다른 묶음 (한 결제는 한 할인만) */
export const setCardPick = (id: string, perk: string, pay: string, on: boolean | string | undefined, clear: string[] = []) =>
  updateDoc(refs.card(id), { ...Object.fromEntries(clear.map((k) => [`picks.${k}.${pay}`, deleteField()])), [`picks.${perk}.${pay}`]: orDelete(on), updatedAt: Date.now() });
/** 카드 질문의 답 하나 (모름 = undefined) */
export const setCardAnswer = (id: string, key: string, yes: boolean | undefined) => updateDoc(refs.card(id), { [`answers.${key}`]: orDelete(yes), updatedAt: Date.now() });
/** 발급한(사용 등록한) 달만 */
export const setCardIssued = (id: string, ym: string) => updateDoc(refs.card(id), { issued: ym, updatedAt: Date.now() });
/** 카드사 앱 금액으로 맞춘 차이: 그 달 · 1년 (from = 세기 시작하는 달). 둘 다 바뀌면 한 번에 */
export const setCardFit = (id: string, fit: { month?: { ym: string; n: number }; year?: { from: string; n: number; ym: string } }) =>
  updateDoc(refs.card(id), {
    ...(fit.month ? { [`months.${fit.month.ym}.adj`]: fit.month.n } : {}),
    ...(fit.year ? { [`yearAdj.${fit.year.from}`]: { n: fit.year.n, ym: fit.year.ym } } : {}),
    updatedAt: Date.now()
  });
/** 그 해 식사권 상태 (없애려면 undefined) */
export const setCardGift = (id: string, year: string, gift: CardGift | undefined) =>
  updateDoc(refs.card(id), { [`gifts.${year}`]: gift ? clean(gift) : deleteField(), updatedAt: Date.now() });
// 🎁 이벤트로 받을 돈: 카드 문서의 events 안에 (새로 읽는 문서가 없게). 이벤트 하나 · 칸 하나씩만 써서 둘이 같이 고쳐도 다른 이벤트는 그대로
export const newCardEventId = () => doc(refs.cards()).id;
/** 새 이벤트 · 지운 이벤트 되살리기 */
export const saveCardEvent = (cardId: string, id: string, event: CardEvent) => updateDoc(refs.card(cardId), { [`events.${id}`]: clean(event), updatedAt: Date.now() });
/**
 * 이벤트 고치기 (from = 지금 들어 있는 카드 · 다른 카드로 옮기면 한 번에). 그사이 상대가 지웠으면 되살리지 않고 false
 * 내가 바꾼 칸(was → event)만 서버 것 위에 얹어요: 고치는 동안 상대가 바꾼 칸 · 조건 완료 · 받은 기록은 그대로
 */
export const editCardEvent = (from: string, id: string, cardId: string, was: CardEvent, event: CardEvent) => runTransaction(db, async (tr) => {
  const now = (await tr.get(refs.card(from))).data()?.events?.[id] as CardEvent | undefined, at = Date.now();
  if (!now) return false;
  const keys = ["name", "amount", "condition", "spend", "from", "due", "payAt", "needs", "memo"] as const;
  const mine = Object.fromEntries(keys.filter((k) => was[k] !== event[k]).map((k) => [k, event[k]]));
  tr.update(refs.card(cardId), { [`events.${id}`]: clean({ ...now, ...mine }), updatedAt: at });
  if (from !== cardId) tr.update(refs.card(from), { [`events.${id}`]: deleteField(), updatedAt: at });
  return true;
});
/** 여러 이벤트를 한 번에 (이미 있는 것은 부르는 쪽에서 빼요) */
export const addCardEvents = (cardId: string, events: Record<string, CardEvent>) =>
  updateDoc(refs.card(cardId), { ...Object.fromEntries(Object.entries(events).map(([id, e]) => [`events.${id}`, clean(e)])), updatedAt: Date.now() });
/** 조건 완료 체크 · 받은 돈 (없애려면 undefined). 그사이 상대가 지운 이벤트면 이름 없는 이벤트가 생기지 않게 false */
export const setCardEvent = (cardId: string, id: string, key: "met" | "got", value: CardEvent["met"] | CardEvent["got"]) => runTransaction(db, async (tr) => {
  if (!(await tr.get(refs.card(cardId))).data()?.events?.[id]) return false;
  tr.update(refs.card(cardId), { [`events.${id}.${key}`]: orDelete(value), updatedAt: Date.now() });
  return true;
});
export const deleteCardEvent = (cardId: string, id: string) => updateDoc(refs.card(cardId), { [`events.${id}`]: deleteField(), updatedAt: Date.now() });
/** 카드만 지워요. 이 카드로 적은 기록은 그대로 (되돌리면 다시 이어져요) */
export const deleteCard = (id: string) => deleteDoc(refs.card(id));
export const restoreCard = ({ id, ...data }: PayCard) => setDoc(refs.card(id), clean(data as Record<string, unknown>));

let feePosting = false;
/**
 * 🔁 이번 달에 나가는 연회비를 나가는 날 날짜로 미리 지출에 (1년에 한 번 · 정기 결제처럼 고정지출). "○○ 연회비 1월 30일"들을 돌려줘요
 * 카드 실적엔 연회비가 안 들어가서 card는 안 적어요. 폰 · PC가 동시에 열어도 한 번만 (트랜잭션 · 문서 id 고정)
 */
export async function runCardFees(cards: PayCard[], uid: string, beforeFirstPost?: (ym: string) => Promise<void>): Promise<string[]> {
  if (feePosting) return [];
  feePosting = true;
  const posted: string[] = [];
  try {
    for (const c of cards) {
      for (const { year } of dueFees(c, todayStr())) {
        const done = await runTransaction(db, async (tr) => {
          const snap = await tr.get(refs.card(c.id));
          if (!snap.exists()) return null;
          // 그사이 다른 기기에서 고쳤을 수 있어서 서버 값으로 다시 봐요
          const now = withId<PayCard>(c.id, snap.data());
          const due = dueFees(now, todayStr()).find((x) => x.year === year);
          if (!due) return null;
          const ym = due.date.slice(0, 7);
          tr.set(refs.transaction(`fee_${c.id}_${year}`), {
            date: due.date, yearMonth: ym, category: normalizeCategory(now.feeCategory || "livingOther"), spender: normalizeSpender(now.owner),
            amount: Number(now.fee) || 0, memo: `${now.name} 연회비`, auto: true, recurringId: `fee_${c.id}`, createdBy: uid, createdAt: Date.now()
          });
          tr.update(refs.card(c.id), { feeYears: arrayUnion(year) });
          return { name: now.name, date: due.date, ym };
        });
        if (!done) continue;
        posted.push(`${done.name} 연회비 ${Number(done.date.slice(5, 7))}월 ${Number(done.date.slice(8))}일`);
        await beforeFirstPost?.(done.ym).catch(() => undefined);
        markSummariesStale([done.date]); // 넉 달 넘게 아무도 안 열었으면 오래된 달이라
      }
    }
  } catch (err) {
    console.warn("연회비 기록 참고:", err);
  } finally {
    feePosting = false;
  }
  return posted;
}

// ── 📦 기록 읽기 줄이기 ──
// - 최근 몇 달(오늘로부터 120일 전이 속한 달의 1일부터 · 앞으로 날짜 포함)은 실시간 구독 하나로 받아서
//   이번 달 · 지난달 · 무지출 · 자동완성 · 같이 보기 · 비교가 모두 나눠 써요
// - 그보다 오래된 달은 '달 요약' 문서 하나만 읽어요 (그래프 · 카테고리 비교용)
//   요약은 진짜 기록에서 다시 만들 수 있어서, 없거나 · 낡았거나(stale) · 그 달을 열면 새로 만들어요
export const HISTORY_DAYS = 120;
export const SUMMARY_VERSION = 1;

/** 실시간으로 받는 기록의 시작일 (YYYY-MM-01) */
export function historyStart(now = new Date()): string {
  return `${todayStr(new Date(now.getTime() - HISTORY_DAYS * 86400000)).slice(0, 7)}-01`;
}
export const historyQuery = (start: string) => query(refs.transactions(), where("date", ">=", start));

/** 요약에 넣는 기록: 가계부 기록만 (회사 돈 · 쿠폰/상품권 빼고) */
const summaryKey = (t: Transaction) =>
  `${String(t.date).slice(8, 10)}|${normalizeCategory(t.category)}|${normalizeSpender(t.spender)}|${t.auto ? 1 : 0}`;

/** 한 달 기록 → 요약 (날짜 · 카테고리 · 사람 · 자동 기록별 합계) */
export function summarizeMonth(txs: Transaction[]): Record<string, number> {
  const rows: Record<string, number> = {};
  for (const t of txs) {
    if (t.company || t.gift || !t.date) continue;
    const k = summaryKey(t);
    rows[k] = (rows[k] || 0) + (Number(t.amount) || 0);
  }
  return rows;
}

/** 요약 → 계산에 그대로 쓸 수 있는 '합계 기록' (그래프 · 비교는 합계만 보니까 결과가 같아요) */
export function summaryToTxs(ym: string, rows: Record<string, number>): Transaction[] {
  return Object.entries(rows).map(([k, amount]) => {
    const [dd, category, spender, auto] = k.split("|");
    return {
      id: `sum:${ym}:${k}`, date: `${ym}-${dd}`, yearMonth: ym, category, spender, amount, memo: "",
      ...(auto === "1" ? { auto: true } : {}), createdBy: "", createdAt: 0
    } as unknown as Transaction;
  });
}

/** 요약 저장 (그 달 진짜 기록으로) */
export const saveMonthSummary = (ym: string, txs: Transaction[]) =>
  setDoc(refs.monthSummary(ym), { v: SUMMARY_VERSION, ym, rows: summarizeMonth(txs), builtAt: Date.now() });

/**
 * 오래된 달 하나의 '합계 기록' (가계부 기록만)
 * 요약이 있으면 문서 1개만 읽고, 없거나 낡았으면 그 달 기록을 읽어서 요약을 새로 만들어 둬요
 */
const oldMonthCache = new Map<string, Promise<Transaction[]>>();
let oldMonthVersion = 0;
const oldMonthListeners = new Set<() => void>();
export const subscribeOldMonths = (l: () => void) => { oldMonthListeners.add(l); return () => { oldMonthListeners.delete(l); }; };
/** 오래된 달 기록을 고칠 때마다 1씩 올라가요 (그래프가 그 달을 다시 읽는 신호) */
export const getOldMonthVersion = () => oldMonthVersion;
/** 한 번 읽은 달은 기억해두고, 그 달 기록을 고치면 다시 읽어요 */
export function loadOldMonthCached(ym: string): Promise<Transaction[]> {
  let p = oldMonthCache.get(ym);
  if (!p) {
    p = loadOldMonth(ym);
    oldMonthCache.set(ym, p);
    const mine = p;
    mine.catch(() => { if (oldMonthCache.get(ym) === mine) oldMonthCache.delete(ym); });
  }
  return p;
}
function forgetOldMonths(yms: string[]) {
  if (!yms.length) return;
  yms.forEach((ym) => oldMonthCache.delete(ym));
  oldTxCache.clear();
  oldMonthVersion++;
  // 저장이 시작된 뒤에 다시 읽게 한 박자 늦춰요
  setTimeout(() => oldMonthListeners.forEach((l) => l()), 0);
}

export async function loadOldMonth(ym: string): Promise<Transaction[]> {
  const snap = await getDoc(refs.monthSummary(ym));
  const d = snap.exists() ? snap.data() : null;
  if (d && d.v === SUMMARY_VERSION && !d.stale && d.rows && typeof d.rows === "object") return summaryToTxs(ym, d.rows as Record<string, number>);
  const got = await getDocs(monthQuery(ym));
  const txs = got.docs.map((x) => withId<Transaction>(x.id, x.data()));
  // 서버에서 받은 진짜 기록일 때만 요약을 남겨요 (폰 사본이면 빠진 기록이 있을 수 있어요)
  if (!got.metadata.fromCache && !got.metadata.hasPendingWrites) saveMonthSummary(ym, txs).catch((err) => console.warn("달 요약 저장 참고:", err));
  return txs.filter((t) => !t.company && !t.gift);
}

/** 고친 기록 중 '최근 기록' 범위보다 오래된 달 (요약을 다시 만들어야 하는 달) */
function staleMonths(dates: (string | undefined)[]) {
  const start = historyStart().slice(0, 7);
  return [...new Set(dates.filter((d): d is string => !!d && d.length >= 7).map((d) => d.slice(0, 7)).filter((ym) => ym < start))];
}
/** 달 묶음(검색 · 연간 결산) 낡음 표시. rev는 '묶음을 다시 만드는 사이 또 고쳤는지' 알아보는 번호 */
const archiveStale = () => ({ stale: true, rev: increment(1) });
/** 같은 묶음(batch) 안에서 그 달 요약을 '낡음'으로 표시 → 기록과 함께 저장되거나 함께 안 돼요 */
export function staleInBatch(batch: WriteBatch, dates: (string | undefined)[]) {
  const yms = staleMonths(dates);
  yms.forEach((ym) => {
    batch.set(refs.monthSummary(ym), { stale: true }, { merge: true });
    batch.set(refs.monthArchive(ym), archiveStale(), { merge: true });
  });
  forgetOldMonths(yms);
}
/** 묶음 밖에서 쓰는 곳용 (카테고리 정리 · 백업 불러오기) */
export function markSummariesStale(dates: (string | undefined)[]) {
  const yms = staleMonths(dates);
  yms.forEach((ym) => Promise.all([
    setDoc(refs.monthSummary(ym), { stale: true }, { merge: true }), setDoc(refs.monthArchive(ym), archiveStale(), { merge: true })
  ]).catch((err) => console.warn("달 요약 표시 참고:", err)));
  forgetOldMonths(yms);
}

// ── 같이 보기: 반응 ──
/** 최근 30일 안에 남긴 기록 (새 소식 피드) */
export const FEED_DAYS = 30;
export const feedQuery = (since: number) => query(refs.transactions(), where("createdAt", ">=", since));
/** emoji가 null이면 반응 지우기 */
export const setReaction = (txId: string, uid: string, emoji: string | null) =>
  updateDoc(refs.transaction(txId), { [`reactions.${uid}`]: emoji ? { e: emoji, at: Date.now() } : deleteField() });

/** 복권 · 쿠폰 · 저축 소식에 반응 (emoji가 null이면 지우기) */
export const setActivityReaction = (itemId: string, uid: string, emoji: string | null) =>
  setDoc(refs.feedReaction(itemId), { [uid]: emoji ? { e: emoji, at: Date.now() } : deleteField() }, { merge: true });

/** 최근 120일 기록 (자동완성 · 무지출 최장 기록용) */
export async function loadRecentTransactions(days = HISTORY_DAYS): Promise<Transaction[]> {
  const since = todayStr(new Date(Date.now() - days * 86400000));
  const snap = await getDocs(query(refs.transactions(), where("date", ">=", since)));
  return snap.docs.map((d) => withId<Transaction>(d.id, d.data()));
}

/** fromYm 1일 ~ toYm 말일 기록 (월별 그래프용) */
export async function loadRangeTransactions(fromYm: string, toYm: string): Promise<Transaction[]> {
  const snap = await getDocs(query(refs.transactions(), where("date", ">=", `${fromYm}-01`), where("date", "<=", `${toYm}-31`)));
  return snap.docs.map((d) => withId<Transaction>(d.id, d.data()));
}

/** 가장 처음 남긴 기록의 날짜 (무지출 챌린지는 이 날부터 세요) */
export async function loadFirstRecordDate(): Promise<string | null> {
  const snap = await getDocs(query(refs.transactions(), orderBy("date"), limit(1)));
  const d = snap.docs[0]?.data().date;
  return typeof d === "string" ? d : null;
}

/**
 * ↩️ 최근 기록 범위 밖의 결제 · 환불 연결: 원래 결제와 거기 연결된 환불 전부
 * (전체 검색 · 연간 결산에서 오래된 결제를 열면 환불된 걸 몰라서 또 환불할 수 있었어요 · v3.2.150)
 */
export async function loadRefundFamily(tx: Pick<Transaction, "id" | "refundOf" | "splitId">): Promise<Transaction[]> {
  const root = tx.refundOf || tx.id;
  const [orig, linked, split] = await Promise.all([
    getDoc(refs.transaction(root)),
    getDocs(query(refs.transactions(), where("refundOf", "==", root))),
    // 🧾 나눠 적은 기록이면 같이 적은 것들도
    tx.splitId ? getDocs(query(refs.transactions(), where("splitId", "==", tx.splitId))) : null
  ]);
  return [
    ...(orig.exists() ? [withId<Transaction>(root, orig.data())] : []),
    ...linked.docs.map((d) => withId<Transaction>(d.id, d.data())),
    ...(split?.docs ?? []).map((d) => withId<Transaction>(d.id, d.data()))
  ];
}

// ── 🔎 전체 기간 검색 · 연간 결산: 오래된 기록 (v3.2.154 · 연간 결산은 v3.2.155) ──
// 예전엔 창을 열 때마다 기록을 다시 읽었어요. 최근 기록은 실시간으로 받아둔 걸 쓰고,
// 그보다 오래된 달은 그 달 기록을 통째로 담은 묶음 문서(monthArchives) 하나씩만 읽어요
export const ARCHIVE_VERSION = 1;
/** 창을 곧 다시 열면(기록을 고치고 돌아올 때) 서버에 안 물어봐요 · 오래된 기록을 고치면 비워요 */
const OLD_TX_CACHE_MS = 5 * 60 * 1000;
const oldTxCache = new Map<string, { at: number; txs: Promise<Transaction[]> }>();
const oldTxKey = (fromYm: string, beforeYm: string) => `${fromYm}~${beforeYm}`;
const cachedOldTxs = (key: string) => {
  const c = oldTxCache.get(key);
  return c && Date.now() - c.at < OLD_TX_CACHE_MS ? c.txs : null;
};

/** beforeYm(YYYY-MM)보다 앞선 달의 모든 기록 (fromYm을 주면 그 달부터) */
export function loadOldTransactions(beforeYm: string, fromYm = ""): Promise<Transaction[]> {
  const key = oldTxKey(fromYm, beforeYm);
  const hit = cachedOldTxs(key);
  if (hit) return hit;
  const mine = { at: Date.now(), txs: readOldTransactions(beforeYm, fromYm) };
  oldTxCache.set(key, mine);
  mine.txs.catch(() => { if (oldTxCache.get(key) === mine) oldTxCache.delete(key); });
  return mine.txs;
}

/** 그 해 기록 중 최근 기록(recentYm부터)보다 오래된 달 것만. 방금 전체 검색에서 읽었으면 그걸 나눠 써요 */
async function loadOldYearTransactions(year: number, recentYm: string): Promise<Transaction[]> {
  const from = `${year}-01`, next = `${year + 1}-01`;
  const before = recentYm < next ? recentYm : next;
  if (from >= before) return [];
  const all = cachedOldTxs(oldTxKey("", recentYm));
  if (all) return (await all).filter((t) => t.date >= from && t.date < before);
  return loadOldTransactions(before, from);
}

async function readOldTransactions(beforeYm: string, fromYm: string): Promise<Transaction[]> {
  const first = await loadFirstRecordDate();
  if (!first || first.slice(0, 7) >= beforeYm) return [];
  // 날짜가 이상한 기록이 있으면 달로 나눌 수 없어서 예전처럼 전부 읽어요
  if (!/^20\d\d-(0[1-9]|1[0-2])-/.test(first)) {
    const snap = await getDocs(query(refs.transactions(), where("date", ">=", fromYm), where("date", "<", `${beforeYm}-01`)));
    return snap.docs.map((d) => withId<Transaction>(d.id, d.data()));
  }
  const start = first.slice(0, 7) > fromYm ? first.slice(0, 7) : fromYm;
  // 문서 이름(YYYY-MM)으로 골라요. ym 칸으로 고르면 낡음 표시만 있는 달이 빠져서 rev를 몰라요 → 묶음을 못 만들어요
  const archives = await getDocs(query(refs.monthArchives(), where(documentId(), ">=", start), where(documentId(), "<", beforeYm)));
  const byYm = new Map(archives.docs.map((d) => [d.id, d.data()]));
  const out: Transaction[] = [];
  // 묶음이 없거나 낡은 달은 이어진 달끼리 한 번에 읽어요
  const gaps: string[][] = [];
  let prevMissing = false;
  for (let ym = start; ym < beforeYm; ym = shiftMonth(ym, 1)) {
    const txs = archivedTxs(byYm.get(ym));
    if (txs) out.push(...txs);
    else if (prevMissing) gaps[gaps.length - 1].push(ym);
    else gaps.push([ym]);
    prevMissing = !txs;
  }
  await Promise.all(gaps.map(async (yms) => {
    const snap = await getDocs(query(refs.transactions(), where("date", ">=", `${yms[0]}-01`), where("date", "<=", `${yms[yms.length - 1]}-31`)));
    const txs = snap.docs.map((d) => withId<Transaction>(d.id, d.data()));
    out.push(...txs);
    // 서버에서 받은 진짜 기록일 때만 묶음을 만들어요 (오프라인이면 폰 사본이라 빠진 게 있을 수 있어요)
    if (archives.metadata.fromCache || snap.metadata.fromCache || snap.metadata.hasPendingWrites) return;
    for (const ym of yms) {
      const list = txs.filter((t) => t.date.startsWith(ym));
      if (list.length) saveMonthArchive(ym, list, Number(byYm.get(ym)?.rev) || 0).catch((err) => console.warn("달 묶음 저장 참고:", err));
    }
  }));
  return out;
}

/** 묶음 문서 → 기록 (없거나 · 낡았거나 · 못 읽으면 null) */
export function archivedTxs(d: DocumentData | undefined): Transaction[] | null {
  if (!d || d.stale || d.v !== ARCHIVE_VERSION || typeof d.json !== "string") return null;
  try {
    const list = JSON.parse(d.json);
    return Array.isArray(list) ? (list as Transaction[]) : null;
  } catch { return null; }
}

/** 그 달 기록을 묶음으로 저장. 읽는 사이 누가 그 달을 고쳤으면(rev가 달라짐) 저장하지 않아요 → 다음에 열 때 다시 */
export const saveMonthArchive = (ym: string, txs: Transaction[], rev: number) => runTransaction(db, async (tr) => {
  const cur = await tr.get(refs.monthArchive(ym));
  if ((Number(cur.data()?.rev) || 0) !== rev) return false;
  // 목록을 그대로 넣으면 칸마다 색인이 생겨서 글자 하나로 담아요 (한 달 150건이면 40KB쯤 · 문서 한도 1MB)
  tr.set(refs.monthArchive(ym), { v: ARCHIVE_VERSION, ym, rev, json: JSON.stringify(txs), builtAt: Date.now() });
  return true;
});

/**
 * 연간 결산용: 그 해의 오래된 기록 · 달별 예산 · 복권 · 들어온 돈
 * 최근 기록(recentYm부터)은 화면이 실시간으로 받아둔 걸 합쳐요 (`mergeYearTxs`)
 */
export async function loadYearData(year: number, recentYm: string) {
  const y = String(year);
  const [old, monthSnap, lotterySnap, inflowList] = await Promise.all([
    loadOldYearTransactions(year, recentYm),
    getDocs(refs.months()),
    getDocs(query(refs.lotteries(), where("date", ">=", `${y}-01-01`), where("date", "<=", `${y}-12-31`))),
    // 💵 들어온 돈 (못 읽어도 결산은 보여요)
    getDocs(query(refs.inflows(), where("date", ">=", `${y}-01-01`), where("date", "<=", `${y}-12-31`)))
      .then((snap) => snap.docs.map((d) => withId<Inflow>(d.id, d.data())))
      .catch((err) => { console.warn("부가 수입 조회 참고:", err); return [] as Inflow[]; })
  ]);
  const months: Record<string, Budget> = {};
  monthSnap.docs.forEach((d) => { if (d.id.startsWith(y)) months[d.id] = normalizeBudget(d.data()); });
  return {
    old,
    months,
    tickets: lotterySnap.docs.map((d) => withId<LotteryTicket>(d.id, d.data())),
    inflows: inflowList
  };
}

export async function loadMonthTransactions(ym: string): Promise<Transaction[]> {
  const snap = await getDocs(monthQuery(ym));
  return snap.docs.map((d) => withId<Transaction>(d.id, d.data()));
}

// ── 예산 ──
/**
 * 📝 기본 예산 저장 (나 탭 · 홈 '예산 설정'): 예산을 따로 정하지 않은 달에 써요.
 * alsoYm을 주면 그 달 예산도 같이 (✉️ 경조사비처럼 그 달에만 잡는 값은 그 달 것을 그대로 둬요)
 */
export async function saveDefaultBudget(budget: Budget, alsoYm: string | null) {
  const payload = budgetPayload(budget);
  const batch = writeBatch(db);
  batch.set(refs.defaultBudget(), { ...payload, ...asDefaultBudget(budget) }, { merge: true });
  if (alsoYm) {
    const forMonth: Record<string, unknown> = { ...payload };
    MONTH_ONLY.forEach((k) => { delete forMonth[k]; });
    batch.set(refs.month(alsoYm), forMonth, { merge: true });
  }
  await batch.commit();
}

const budgetPayload = (budget: Budget) => ({
  ...budget,
  updatedAt: Date.now(),
  v29: true,
  // 예전 키 정리
  essentialReserve: deleteField(),
  miscLiving: deleteField(),
  misc_living: deleteField()
});

export async function saveBudget(ym: string, budget: Budget, alsoDefault: boolean) {
  const payload = {
    ...budget,
    updatedAt: Date.now(),
    v29: true,
    // 예전 키 정리
    essentialReserve: deleteField(),
    miscLiving: deleteField(),
    misc_living: deleteField()
  };
  // 기본 예산과 이 달 예산을 한 묶음으로 (하나만 바뀌는 일 없게)
  const batch = writeBatch(db);
  // ✉️ 경조사비처럼 그 달에만 잡는 예산은 기본 예산(다음 달)으로 안 넘겨요
  if (alsoDefault) batch.set(refs.defaultBudget(), { ...payload, ...asDefaultBudget(budget) }, { merge: true });
  batch.set(refs.month(ym), payload, { merge: true });
  await batch.commit();
}

/** 첫 지출이 생기는 달은 그 시점 예산을 고정 → 나중에 기본 예산을 바꿔도 지난달 결과가 변하지 않음 */
export async function pinMonthBudget(ym: string, budget: Budget) {
  if (!BUDGET_KEYS.some((k) => budget[k] > 0)) return;
  // 이 화면이 낡은 사본을 보고 있을 수 있어서 서버에 정말 없을 때만 (그새 상대가 정한 그 달 예산을 덮어쓰지 않게 · v3.8.208)
  await runTransaction(db, async (tr) => {
    if ((await tr.get(refs.month(ym))).exists()) return;
    tr.set(refs.month(ym), { ...budget, pinnedAt: Date.now(), v29: true });
  });
}

/**
 * 📦 v2.9 예산 옮기기 (한 번만): 기본 예산 · 이번 달 예산
 * - 고정지출 경조사비(fixedEvents)는 비워요 (경조사비는 있는 달에만 그 달 예산에: MONTH_ONLY)
 * - 통신비는 예산 없이 정기 결제만 있어요 → 통신비 예산은 비워요 (12/14 태형)
 * - 다른 항목의 정기 결제는 이제 고정지출로 따로 잡히니까, 그 금액만큼 그 항목 예산에서 빼요 (0 아래로는 안 내려가요 · 예산이 없던 항목은 그대로)
 * 새로 저장하는 예산엔 v29 표시가 붙어서 다시 옮기지 않아요. 두 기기가 동시에 열어도 트랜잭션이라 한 번만.
 * 지난 달 예산은 그대로 둬요 (그땐 경조사비 기록이 없었고, 정기 결제도 변동지출로 계산했으니까)
 */
export function migrateBudgetsV29(ym: string, rules: Pick<RecurringRule, "category" | "amount">[]) {
  const byCat: Record<string, number> = {};
  rules.forEach((r) => { const k = normalizeCategory(r.category); byCat[k] = (byCat[k] || 0) + (Number(r.amount) || 0); });
  return runTransaction(db, async (tr) => {
    const targets = [refs.defaultBudget(), refs.month(ym)];
    const snaps = await Promise.all(targets.map((r) => tr.get(r)));
    let changed = 0;
    snaps.forEach((snap, i) => {
      if (!snap.exists()) return;
      const d = snap.data();
      if (d.v29) return;
      tr.set(targets[i], budgetPatchV29(d, byCat), { merge: true });
      changed++;
    });
    return changed;
  });
}

/** v2.9로 옮길 때 고칠 값 (테스트용으로 따로) */
export function budgetPatchV29(d: DocumentData, recurringByCat: Record<string, number>): Record<string, unknown> {
  const patch: Record<string, unknown> = { v29: true };
  const ev = Number(d.fixedEvents) || 0;
  if (ev > 0) patch.fixedEvents = 0;
  for (const [k, amt] of Object.entries(recurringByCat)) {
    const cur = Number(d[k]) || 0;
    if (cur > 0 && amt > 0) patch[k] = Math.max(0, cur - amt);
  }
  if ((Number(d.livingTelecom) || 0) > 0) patch.livingTelecom = 0;
  return patch;
}

// ── 카테고리 직접 추가 · 숨기기 ──
const configDoc = (cfg: CategoryConfig) => ({ custom: cfg.custom || [], hidden: cfg.hidden || [], overrides: cfg.overrides || {}, groups: cfg.groups || [], reserveFrom: cfg.reserveFrom || [], order: cfg.order || [], noBudget: cfg.noBudget ?? [...DEFAULT_NO_BUDGET], groupOrder: cfg.groupOrder || [], updatedAt: Date.now() });
export const saveCategoryConfig = (cfg: CategoryConfig) => setDoc(refs.categories(), configDoc(cfg));
/** ↕️ 항목 순서만 저장 (다른 설정은 그대로 · 합치기 쓰기라 읽을 필요 없어요) */
export const saveCategoryOrder = (order: string[]) => setDoc(refs.categories(), { order, updatedAt: Date.now() }, { merge: true });
/** ↕️ 묶음 순서 + 그 순서로 다시 줄 세운 항목 순서 (합치기 쓰기) */
export const saveGroupOrder = (groupOrder: string[], order: string[]) => setDoc(refs.categories(), { groupOrder, order, updatedAt: Date.now() }, { merge: true });

/** 이 카테고리를 쓰는 기록 · 자동 기록 규칙이 있는지 */
export async function categoryInUse(key: string): Promise<{ txs: number; rules: number }> {
  const [t, r] = await Promise.all([
    getDocs(query(refs.transactions(), where("category", "==", key))),
    getDocs(query(refs.recurring(), where("category", "==", key)))
  ]);
  return { txs: t.size ?? t.docs.length, rules: r.size ?? r.docs.length };
}

/** 카테고리 지우기: 쓰던 기록 · 자동 기록 · 예산 · 연회비 항목을 다른 카테고리(to)로 옮기고 목록에서 빼요 */
export async function removeCategory(key: string, to: string, next: CategoryConfig) {
  const [t, r, m, d, cards] = await Promise.all([
    getDocs(query(refs.transactions(), where("category", "==", key))),
    getDocs(query(refs.recurring(), where("category", "==", key))),
    getDocs(refs.months()),
    getDoc(refs.defaultBudget()),
    getDocs(query(refs.cards(), where("feeCategory", "==", key)))
  ]);
  const ops: ((b: ReturnType<typeof writeBatch>) => void)[] = [];
  t.docs.forEach((x) => ops.push((b) => b.update(x.ref, { category: to, updatedAt: Date.now() })));
  r.docs.forEach((x) => ops.push((b) => b.update(x.ref, { category: to })));
  cards.docs.forEach((x) => ops.push((b) => b.update(x.ref, { feeCategory: to })));
  // 예산은 옮길 카테고리에 더해요
  const moveBudget = (ref: ReturnType<typeof refs.month>, data: DocumentData | undefined) => {
    const v = Number(data?.[key]) || 0;
    if (data && key in data) ops.push((b) => b.set(ref, { [key]: deleteField(), ...(v ? { [to]: (Number(data[to]) || 0) + v } : {}) }, { merge: true }));
  };
  m.docs.forEach((x) => moveBudget(x.ref, x.data()));
  if (d.exists()) moveBudget(refs.defaultBudget(), d.data());
  ops.push((b) => b.set(refs.categories(), configDoc(next)));
  for (let i = 0; i < ops.length; i += 400) {
    const batch = writeBatch(db);
    ops.slice(i, i + 400).forEach((fn) => fn(batch));
    await batch.commit();
  }
  // 다 옮긴 뒤에 표시해요 (먼저 표시하면 옮기는 사이 옛 항목으로 요약이 다시 만들어질 수 있어요)
  markSummariesStale(t.docs.map((x) => String(x.data().date || "")));
  return { txs: t.docs.length, rules: r.docs.length };
}

// ── 매달 자동 기록 ──
export type RecurringInput = Pick<RecurringRule, "memo" | "amount" | "companyPaid" | "day" | "category" | "spender" | "card">;

/**
 * 이번 달 날짜가 이미 지났으면: postNow면 이번 달 것도 바로 기록, 아니면 이번 달은 건너뜀 (직접 기록했을 때)
 * (postedMonths를 비워두면 앱의 자동 기록이 곧바로 이번 달 것을 남겨요)
 */
export async function addRecurring(input: RecurringInput, postNow = false) {
  const ym = todayYm();
  const passed = dueDateInMonth(input.day, ym) < todayStr();
  const skip = passed && !postNow;
  await addDoc(refs.recurring(), { ...clean({ ...input, card: input.card || undefined, companyPaid: input.companyPaid || undefined }), postedMonths: skip ? [ym] : [], createdAt: Date.now() });
  return { startsNextMonth: skip, postedNow: passed && postNow };
}
/** 이번 달을 건너뛴 정기 결제를 지금 기록: '이번 달 남김' 표시를 지우면 자동 기록이 곧바로 남겨요 */
export const catchUpRecurring = (id: string) => updateDoc(refs.recurringRule(id), { postedMonths: arrayRemove(todayYm()) });
/**
 * 🔁 정기 결제 고치기: 이번 달에 이미 남긴 기록도 항목 · 이름 · 누가 · 결제 카드를 같이 맞춰요
 * (규칙만 바꾸면 이번 달 기록은 예전 항목에 남아서, 분석 › 항목별 예산과 정기 결제가 어긋나 보였어요 · 12/15 태형)
 * 금액은 이미 나간 돈이라 그대로 두고 다음 달부터 바뀌어요. 지난 달 기록도 그대로예요
 */
export async function updateRecurring(id: string, input: RecurringInput) {
  const batch = writeBatch(db);
  batch.update(refs.recurringRule(id), { ...input, card: input.card || deleteField(), companyPaid: input.companyPaid || deleteField() });
  await syncPostedThisMonth(batch, [id], { category: input.category, memo: input.memo, spender: input.spender, card: input.card || "" });
  await batch.commit();
}
/** 🔗 카테고리 관리에서 정기 결제를 이 항목으로 가져오기 (이번 달 기록도 같이) */
export async function moveRecurringToCategory(ids: string[], category: string) {
  if (!ids.length) return;
  const batch = writeBatch(db);
  ids.forEach((id) => batch.update(refs.recurringRule(id), { category }));
  await syncPostedThisMonth(batch, ids, { category });
  await batch.commit();
}
/**
 * 정기 결제를 옮길 항목 키: 방금 만든 항목(c_…)은 항목 목록에 아직 안 들어왔을 수 있어서 그대로 써요
 * (예전엔 목록에 없으면 기타 생활비로 바뀌어서, 새 항목으로 가져온 정기 결제의 이번 달 기록이 안 옮겨졌어요 · v3.0.101)
 */
const recurringTarget = (k: string) => (k in CATEGORY_MAP || isCustomKey(k) ? k : normalizeCategory(k));
async function syncPostedThisMonth(batch: WriteBatch, ids: string[], patch: Partial<Pick<RecurringInput, "category" | "memo" | "spender" | "card">>) {
  const ym = todayYm();
  const txRefs = ids.map((id) => refs.transaction(`rec_${id}_${ym}`));
  const snaps = await Promise.all(txRefs.map((r) => getDoc(r)));
  const dates: string[] = [];
  snaps.forEach((snap, i) => {
    if (!snap.exists() || !snap.data().auto) return;
    const d = snap.data();
    const next: Record<string, unknown> = {};
    if (patch.category !== undefined && recurringTarget(patch.category) !== d.category) next.category = recurringTarget(patch.category);
    if (patch.memo !== undefined && patch.memo !== (d.memo || "")) next.memo = patch.memo;
    if (patch.spender !== undefined && normalizeSpender(patch.spender) !== d.spender) next.spender = normalizeSpender(patch.spender);
    // 🏢 회사 지원은 태형만: 다른 사람으로 바꾸면 이번 달 기록도 전부 내 부담으로 (규칙과 같게 · 안 그러면 받을 돈에서만 빠져요)
    if (next.spender && next.spender !== "태형" && Number(d.companyPaid) > 0) {
      next.amount = (Number(d.amount) || 0) + Number(d.companyPaid);
      next.companyPaid = deleteField();
    }
    if (patch.card !== undefined && patch.card !== (d.card || "")) next.card = patch.card || deleteField();
    if (!Object.keys(next).length) return;
    batch.update(txRefs[i], { ...next, updatedAt: Date.now() });
    dates.push(String(d.date || ""));
  });
  if (dates.length) staleInBatch(batch, dates);
}
export const deleteRecurring = (id: string) => deleteDoc(refs.recurringRule(id));

let autoPosting = false;
/**
 * 날짜가 된 자동 기록을 이번 달 내역으로 남겨요. 앱을 열 때마다 확인해요.
 * 문서 id를 고정해서 두 폰이 동시에 열어도 한 건만 생겨요.
 */
export async function runRecurring(rules: RecurringRule[], uid: string, beforeFirstPost?: (ym: string) => Promise<void>) {
  // 같은 기기에서 겹쳐 부르는 것만 막아요 (다른 기기와 겹치는 건 아래 트랜잭션이 막아요)
  if (autoPosting) return 0;
  autoPosting = true;
  try {
    return await postRecurring(rules, uid, beforeFirstPost);
  } finally {
    autoPosting = false;
  }
}
/** 매달 자동 기록 남기기 (기기 잠금 없이 · 시험용으로도 써요) */
export async function postRecurring(rules: RecurringRule[], uid: string, beforeFirstPost?: (ym: string) => Promise<void>) {
  let posted = 0;
  try {
    const pinned = new Set<string>();
    for (const r of rules) {
      // 이번 달 것 + 아무도 앱을 안 열어서 못 남긴 지난 달 것
      for (const { ym, date } of dueRecurring(r, todayStr())) {
        if (beforeFirstPost && !pinned.has(ym)) { pinned.add(ym); await beforeFirstPost(ym).catch(() => undefined); }
        // 폰 · PC가 동시에 열어도 한 번만, 기록과 '남김 표시'가 같이 저장되게 (따로 저장하면 지운 자동 기록이 되살아날 수 있어요)
        const done = await runTransaction(db, async (tr) => {
          const rule = await tr.get(refs.recurringRule(r.id));
          if (!rule.exists() || ((rule.data().postedMonths as string[] | undefined) || []).includes(ym)) return false;
          tr.set(refs.transaction(`rec_${r.id}_${ym}`), {
            date,
            yearMonth: ym,
            category: normalizeCategory(r.category),
            spender: normalizeSpender(r.spender),
            amount: Number(r.amount) || 0,
            ...(Number(r.companyPaid) > 0 ? { companyPaid: Number(r.companyPaid) } : {}),
            memo: r.memo || "",
            ...(r.card ? { card: r.card } : {}),
            auto: true,
            recurringId: r.id,
            createdBy: uid,
            createdAt: Date.now()
          });
          tr.update(refs.recurringRule(r.id), { postedMonths: arrayUnion(ym) });
          return true;
        });
        if (done) posted++;
      }
    }
  } catch (err) {
    console.warn("자동 기록 참고:", err);
  }
  return posted;
}

// ── 저축 목표 ──
export type GoalInput = Pick<Goal, "name" | "emoji" | "target" | "saved" | "monthly">;
/** 지금 로그인한 계정 (같이 보기에 '누가 했는지' 남기려고) */
const myUid = () => auth.currentUser?.uid;
const withBy = <T extends object>(o: T) => { const by = myUid(); return by ? { ...o, by } : o; };

export const addGoal = (input: GoalInput) =>
  addDoc(refs.goals(), { ...input, history: [], createdAt: Date.now(), ...(myUid() ? { createdBy: myUid() } : {}) });
/**
 * 목표 수정. '모은 돈'은 고친 만큼만 더하고 빼요 (savedDelta)
 * 숫자를 통째로 저장하면, 고치는 사이 상대가 넣은 돈이 사라졌어요 (v3.2.150)
 */
export const updateGoal = (id: string, { saved: _saved, ...input }: GoalInput, savedDelta: number) =>
  updateDoc(refs.goal(id), { ...input, ...(savedDelta ? { saved: increment(savedDelta) } : {}) });
export const deleteGoal = (id: string) => deleteDoc(refs.goal(id));
/** amount > 0 모으기, < 0 꺼내기 */
/** 모으기(+) · 꺼내기(−). 꺼낼 땐 지금 모은 돈을 확인하고 같은 트랜잭션에서 빼요 (둘이 동시에 꺼내도 마이너스가 안 되게) */
export async function moveGoalMoney(id: string, amount: number) {
  if (amount >= 0) return moveGoalMoneyRaw(id, amount);
  await runTransaction(db, async (tr) => {
    const g = await tr.get(refs.goal(id));
    if (!g.exists()) throw new Error("목표가 없어요");
    const saved = Number(g.data().saved) || 0;
    if (saved + amount < 0) throw new Error("모은 돈보다 많이 꺼낼 수 없어요");
    tr.update(refs.goal(id), { saved: increment(amount), history: arrayUnion(withBy({ at: Date.now(), amount })) });
  });
}
const moveGoalMoneyRaw = (id: string, amount: number) =>
  updateDoc(refs.goal(id), { saved: increment(amount), history: arrayUnion(withBy({ at: Date.now(), amount })) });

// ── 무지출 최장 기록 (두 사람이 같이 봐요) ──
export const saveNoSpendBest = (best: { days: number; from: string; to: string }) =>
  setDoc(refs.noSpendBest(), { ...best, updatedAt: Date.now() });

// ── 🤵👰 신랑감 등수 · 주부 단수 (두 사람이 서로 올리고 내려요) ──
/** 그 날짜의 값으로 저장해요 (같은 날 또 바꾸면 덮어써서 그날 마지막 값만 남아요). 사람 칸만 합쳐서 두 사람이 동시에 바꿔도 안 섞여요 */
export const saveRank = (who: RankWho, date: string, value: number) =>
  setDoc(refs.ranks(), { [who]: { [date]: value }, updatedAt: Date.now() }, { merge: true });

// ── ₿ 비트코인 모으기 (문서 하나 · 업비트 계정과는 연결하지 않아요) ──
export const createCoin = (c: Coin) => setDoc(refs.coin(), { ...clean(c as unknown as Record<string, unknown>), createdAt: Date.now(), updatedAt: Date.now() });
/** 바뀐 칸만. until이 null이면 다시 시작 */
export const updateCoin = ({ until, ...patch }: Partial<Pick<Coin, "amount" | "time" | "base" | "from">> & { until?: string | null }) =>
  updateDoc(refs.coin(), { ...patch, ...(until === undefined ? {} : { until: until ?? deleteField() }), updatedAt: Date.now() });
export const deleteCoin = () => deleteDoc(refs.coin());
/** 그날 산 것 쌓기: 두 폰이 같이 열어도 하루 한 번 (이미 있거나 · 그새 지웠거나 · 멈췄거나 · 금액 · 시각을 바꿨으면 그대로 두기) */
export const addCoinDay = (date: string, day: CoinDay, time: string) => runTransaction(db, async (tr) => {
  const snap = await tr.get(refs.coin());
  const c = normalizeCoin(snap.exists() ? snap.data() : null);
  // 폰 사본이 낡았을 수 있어서(그새 멈췄거나 맞췄거나) 서버 것으로 한 번 더 봐요
  if (!c || c.amount !== day.w || c.time !== time || !pendingDays(c, Date.now()).includes(date)) return;
  tr.update(refs.coin(), { [`days.${date}`]: day, updatedAt: Date.now() });
});

// ── 프로필 ──
export const saveProfile = (uid: string, data: Partial<Omit<Profile, "uid">>) =>
  setDoc(refs.profile(uid), { ...data, updatedAt: Date.now() }, { merge: true });
/** 💪 운동 · 🍺 금주 챌린지: 바뀐 칸만 (내 프로필 habits 안에 합쳐서 저장) */
export const saveHabits = (uid: string, patch: Partial<NonNullable<Profile["habits"]>>) =>
  setDoc(refs.profile(uid), { habits: patch, updatedAt: Date.now() }, { merge: true });
export const removeProfilePhoto = (uid: string) => setDoc(refs.profile(uid), { photo: deleteField() }, { merge: true });

// ── 오늘의 복권 ──
export const lotteryQuery = (fromDate: string) => query(refs.lotteries(), where("date", ">=", fromDate));

/** 오늘 복권이 이미 있으면 그대로, 없으면 새로 뽑아 저장 (다시 뽑기 방지) */
export async function getOrCreateTicket(uid: string, date: string, draw: () => Omit<LotteryTicket, "id" | "uid" | "date" | "revealed">, name?: string): Promise<LotteryTicket> {
  const id = `${date}_${uid}`;
  // 폰 · PC에서 동시에 열어도 복권은 한 장만: 확인과 뽑기를 한 트랜잭션으로 (따로 하면 나중 기기가 먼저 뽑은 걸 덮어써요)
  const ticket = await runTransaction(db, async (tr) => {
    const snap = await tr.get(refs.lottery(id));
    if (snap.exists()) return withId<LotteryTicket>(id, snap.data());
    const ticket = { ...draw(), uid, date, revealed: false, createdAt: Date.now(), ...(name ? { name } : {}) };
    tr.set(refs.lottery(id), ticket);
    return { id, ...ticket };
  });
  rememberTicket(ticket);
  return ticket;
}
/** 긁었어요: 실시간 구독이 늦어도 홈 카드 · 쿠폰함이 바로 바뀌게 먼저 기억하고 저장해요 (저장이 거절되면 되돌려요) */
export async function revealTicket(id: string) {
  const revealedAt = Date.now();
  patchTicket(id, { revealed: true, revealedAt });
  try {
    await updateDoc(refs.lottery(id), { revealed: true, revealedAt });
  } catch (err) {
    patchTicket(id, { revealed: false, revealedAt: undefined });
    throw err;
  }
}
/** 오늘 복권을 다른 기기에서 이미 긁었는지 서버에 한 번 물어봐요 (뽑지는 않아요 · 읽기 1). 트랜잭션은 실시간 연결이 막혀도 따로 가요 */
export async function checkTicket(uid: string, date: string) {
  const id = `${date}_${uid}`;
  const t = await runTransaction(db, async (tr) => {
    const snap = await tr.get(refs.lottery(id));
    return snap.exists() ? withId<LotteryTicket>(id, snap.data()) : null;
  });
  if (t) rememberTicket(t);
}

// ── 복권 쿠폰함 ──
export const COUPON_TIERS = ["jackpot", "prize", "love"] as const;
export const couponQuery = () => query(refs.lotteries(), where("tier", "in", [...COUPON_TIERS]));
/** 쿠폰 쓰기: 둘이 동시에 눌러도 한 번만 (이미 썼으면 알려줘요) */
export async function markCouponUsed(id: string) {
  const used = await runTransaction(db, async (tr) => {
    const t = await tr.get(refs.lottery(id));
    if (!t.exists()) throw new Error("쿠폰이 없어요");
    if (t.data().usedAt) throw new Error("이미 쓴 쿠폰이에요");
    const usedAt = Date.now();
    tr.update(refs.lottery(id), { usedAt });
    return { ...withId<LotteryTicket>(id, t.data()), usedAt };
  });
  rememberTicket(used);
}
/** 상대가 쓴 쿠폰 알림에서 [확인] */
export const markCouponSeen = (id: string) => updateDoc(refs.lottery(id), { usedSeenAt: Date.now() });

// ── 월말 정산 ──
/** 남은 돈을 저축 목표에 넣고, 그 달에 '정산 완료'를 남겨요 (한 번에 저장) */
export async function settleMonth(ym: string, goal: Pick<Goal, "id" | "name">, amount: number, by?: string) {
  // 둘이 동시에 정산해도 한 번만: 정산 기록이 이미 있으면 멈춰요 (아니면 목표에 두 번 들어가요)
  await runTransaction(db, async (tr) => {
    const done = await tr.get(refs.settlement(ym));
    if (done.exists()) throw new Error("이미 정산한 달이에요");
    const at = Date.now();
    tr.update(refs.goal(goal.id), { saved: increment(amount), history: arrayUnion(withBy({ at, amount, settle: ym })) });
    const settlement: Settlement = { at, goalId: goal.id, goalName: goal.name, amount, ...(by ? { by } : {}) };
    tr.set(refs.settlement(ym), settlement);
  });
}
/** 이번 달은 안 옮기기: 이미 정산한 달이면 덮어쓰지 않아요 (정산 기록이 '건너뜀'으로 바뀌는 일 없게) */
export async function skipSettlement(ym: string, by?: string) {
  await runTransaction(db, async (tr) => {
    const done = await tr.get(refs.settlement(ym));
    if (done.exists()) throw new Error("이미 정산한 달이에요");
    tr.set(refs.settlement(ym), { at: Date.now(), skipped: true, ...(by ? { by } : {}) });
  });
}

// ── 백업 / 복원 ──
const docsOf = (snap: { docs: { id: string; data: () => DocumentData }[] }) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));

/** 전체 백업 (v5): 기록 · 예산 · 설정 · 💵 들어온 돈 (v3.2.150부터) · 💳 카드 (v3.2.185부터) · ₿ 비트코인 (v3.4.196부터) */
export async function exportBackup(defaultBudget: Budget) {
  const [txSnap, monthSnap, recSnap, goalSnap, settleSnap, lotterySnap, profileSnap, bestSnap, catSnap, rankSnap, inflowSnap, cardSnap, coinSnap] = await Promise.all([
    getDocs(refs.transactions()), getDocs(refs.months()), getDocs(refs.recurring()), getDocs(refs.goals()),
    getDocs(refs.settlements()), getDocs(refs.lotteries()), getDocs(refs.profiles()), getDoc(refs.noSpendBest()), getDoc(refs.categories()),
    getDoc(refs.ranks()), getDocs(refs.inflows()), getDocs(refs.cards()), getDoc(refs.coin())
  ]);
  const months: Record<string, Budget> = {};
  monthSnap.forEach((d) => { months[d.id] = normalizeBudget(d.data()); });
  const settlements: Record<string, DocumentData> = {};
  settleSnap.docs.forEach((d) => { settlements[d.id] = d.data(); });
  return {
    version: 5,
    /** 예산이 이미 v2.9로 옮겨진 것 (복원한 뒤 정기 결제만큼 또 줄어들지 않게) */
    budgetV29: true,
    exportedAt: new Date().toISOString(),
    defaultBudget,
    months,
    transactions: docsOf(txSnap),
    recurring: docsOf(recSnap),
    goals: docsOf(goalSnap),
    /** 💵 들어온 돈 */
    inflows: docsOf(inflowSnap),
    /** 💳 카드 */
    cards: docsOf(cardSnap),
    /** 월말 정산 기록 (없으면 복원 후 정산을 또 해서 목표에 두 번 들어갈 수 있어요) */
    settlements,
    /** 복권 · 쿠폰 */
    lottery: docsOf(lotterySnap),
    /** 프로필 (이름 · 사진) */
    profiles: docsOf(profileSnap),
    noSpendBest: bestSnap.exists() ? bestSnap.data() : null,
    /** 직접 추가한 카테고리 · 숨긴 카테고리 */
    categories: catSnap.exists() ? catSnap.data() : null,
    /** 🤵👰 신랑감 등수 · 주부 단수 (날짜별) */
    ranks: rankSnap.exists() ? normalizeRanks(rankSnap.data()) : null,
    /** ₿ 비트코인 모으기 */
    coin: coinSnap.exists() ? normalizeCoin(coinSnap.data()) : null
  };
}

export interface ParsedBackup {
  defaultBudget: Budget | null;
  months: [string, Budget][];
  transactions: Record<string, unknown>[];
  recurring: Record<string, unknown>[];
  goals: Record<string, unknown>[];
  inflows: Record<string, unknown>[];
  cards: Record<string, unknown>[];
  /** 예산이 이미 v2.9로 옮겨진 백업인지 */
  budgetV29: boolean;
  settlements: [string, Record<string, unknown>][];
  lottery: Record<string, unknown>[];
  profiles: Record<string, unknown>[];
  noSpendBest: Record<string, unknown> | null;
  categories: CategoryConfig | null;
  ranks: Ranks | null;
  coin: Coin | null;
}

export function parseBackup(raw: unknown): ParsedBackup {
  const p = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const arr = (v: unknown) => (Array.isArray(v) ? (v as Record<string, unknown>[]) : []);
  const obj = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
  return {
    defaultBudget: p.defaultBudget && typeof p.defaultBudget === "object" ? normalizeBudget(p.defaultBudget) : null,
    months: p.months && typeof p.months === "object"
      ? Object.entries(p.months as Record<string, unknown>).filter(([ym]) => /^\d{4}-\d{2}$/.test(ym)).map(([ym, b]) => [ym, normalizeBudget(b)])
      : [],
    // 0원이 아닌 기록 (음수 = 환불 · 회사가 요금을 다 내준 기록은 내 부담이 0원)
    transactions: arr(p.transactions).filter((t) => t && t.date && (Number(t.amount) || Number(t.companyPaid) > 0) && Number.isFinite(Number(t.amount))),
    recurring: arr(p.recurring).filter((r) => r && r.id),
    goals: arr(p.goals).filter((g) => g && g.id),
    inflows: arr(p.inflows).filter((x) => x && x.id && x.date && Number(x.amount) > 0),
    cards: arr(p.cards).filter((c) => c && c.id && c.name),
    // 표시가 없던 예전 백업은 만든 날짜로 (예산 옮기기는 2026-12-14)
    budgetV29: p.budgetV29 === true || String(p.exportedAt || "") >= "2026-12-15",
    settlements: Object.entries(obj(p.settlements) || {})
      .filter(([ym, v]) => /^\d{4}-\d{2}$/.test(ym) && obj(v)).map(([ym, v]) => [ym, v as Record<string, unknown>]),
    lottery: arr(p.lottery).filter((t) => t && t.id && t.uid && t.date),
    profiles: arr(p.profiles).filter((x) => x && x.id),
    noSpendBest: obj(p.noSpendBest) && Number((p.noSpendBest as Record<string, unknown>).days) > 0 ? (p.noSpendBest as Record<string, unknown>) : null,
    categories: obj(p.categories) as CategoryConfig | null,
    // 기록이 하나도 없으면 안 불러와요
    ranks: obj(p.ranks) && hasRanks(normalizeRanks(p.ranks)) ? normalizeRanks(p.ranks) : null,
    coin: normalizeCoin(p.coin)
  };
}

/** 같은 id는 덮어써서 여러 번 불러와도 중복되지 않음 */
export async function importBackup(b: ParsedBackup) {
  const ops: ((batch: ReturnType<typeof writeBatch>) => void)[] = [];
  // 직접 추가한 카테고리를 먼저 적용해야 기록의 카테고리가 '기타 생활비'로 바뀌지 않아요
  if (b.categories) {
    const cats = b.categories;
    applyCategoryConfig(cats);
    ops.push((x) => x.set(refs.categories(), cats));
  }
  b.settlements.forEach(([ym, s]) => ops.push((x) => x.set(refs.settlement(ym), s)));
  b.lottery.forEach(({ id, ...rest }) => ops.push((x) => x.set(refs.lottery(String(id)), rest)));
  b.profiles.forEach(({ id, ...rest }) => ops.push((x) => x.set(refs.profile(String(id)), rest, { merge: true })));
  if (b.noSpendBest) { const best = b.noSpendBest; ops.push((x) => x.set(refs.noSpendBest(), best)); }
  if (b.ranks) { const ranks = b.ranks; ops.push((x) => x.set(refs.ranks(), { ...ranks, updatedAt: Date.now() }, { merge: true })); }
  if (b.coin) { const coin = b.coin; ops.push((x) => x.set(refs.coin(), { ...coin, updatedAt: Date.now() })); }
  const v29 = b.budgetV29 ? { v29: true } : {};
  if (b.defaultBudget) { const d = b.defaultBudget; ops.push((x) => x.set(refs.defaultBudget(), { ...d, ...v29 }, { merge: true })); }
  b.months.forEach(([ym, budget]) => ops.push((x) => x.set(refs.month(ym), { ...budget, ...v29 }, { merge: true })));
  b.inflows.forEach(({ id, ...rest }) => ops.push((x) => x.set(refs.inflow(String(id)), { ...rest, yearMonth: String(rest.date).slice(0, 7) })));
  b.cards.forEach(({ id, ...rest }) => ops.push((x) => x.set(refs.card(String(id)), rest)));
  b.recurring.forEach(({ id, ...rest }) => ops.push((x) => x.set(refs.recurringRule(String(id)), rest)));
  b.goals.forEach(({ id, ...rest }) => ops.push((x) => x.set(refs.goal(String(id)), rest)));
  b.transactions.forEach((item) => {
    const ref = item.id ? refs.transaction(String(item.id)) : doc(refs.transactions());
    const date = String(item.date);
    ops.push((x) => x.set(ref, {
      date,
      yearMonth: date.slice(0, 7),
      category: normalizeCategory(item.category as string),
      spender: normalizeSpender(item.spender as string),
      amount: Number(item.amount) || 0,
      memo: String(item.memo || ""),
      items: String(item.items || ""),
      ...(item.company ? { company: true } : {}),
      ...(item.gift && !item.company ? { gift: true } : {}),
      ...(Number(item.fullPrice) > 0 ? { fullPrice: Number(item.fullPrice) } : {}),
      ...(Number(item.companyPaid) > 0 ? { companyPaid: Number(item.companyPaid) } : {}),
      ...(Number(item.listPrice) > 0 ? { listPrice: Number(item.listPrice) } : {}),
      ...(item.card ? { card: String(item.card) } : {}),
      ...(item.auto ? { auto: true, recurringId: String(item.recurringId || "") } : {}),
      ...(item.splitId ? { splitId: String(item.splitId) } : {}),
      ...(item.refundOf ? { refundOf: String(item.refundOf) } : {}),
      ...(item.reactions && typeof item.reactions === "object" ? { reactions: item.reactions } : {}),
      ...(item.createdBy ? { createdBy: String(item.createdBy) } : {}),
      createdAt: Number(item.createdAt) || Date.now()
    }));
  });
  for (let i = 0; i < ops.length; i += 400) {
    const batch = writeBatch(db);
    ops.slice(i, i + 400).forEach((fn) => fn(batch));
    await batch.commit();
  }
  markSummariesStale(b.transactions.map((item) => String(item.date)));
}
