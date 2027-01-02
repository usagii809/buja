import { onAuthStateChanged, type User } from "firebase/auth";
import { onSnapshot, type FirestoreError } from "firebase/firestore";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { auth } from "../lib/firebase";
import { applyCategoryConfig, getCategoryVersion, asDefaultBudget, normalizeBudget, ZERO_BUDGET, type Budget } from "../lib/categories";
import { shiftMonth } from "../lib/dates";
import { isOffline } from "../lib/online";
import { normalizeCoin, type Coin } from "../features/coin/calc";
import type { Goal, Inflow, LotteryTicket, PayCard, Profile, Reaction, RecurringRule, Settlement, Transaction } from "../lib/types";
import type { StreakRecord } from "../features/noSpend/calc";
import { buildRefundIndex, type RefundIndex } from "../features/expenses/refunds";
import { EMPTY_RANKS, normalizeRanks, type Ranks } from "../features/rank/calc";
import { useLocalTickets } from "../features/lottery/local";
import { checkTicket, COUPON_TIERS, couponQuery, FEED_DAYS, inflowMonthQuery, historyQuery, historyStart, loadFirstRecordDate, loadMonthTransactions, loadOldMonthCached, loadOldTransactions, loadRefundFamily, getOldMonthVersion, subscribeOldMonths, lotteryQuery, monthQuery, recentInflowQuery, refs, saveMonthSummary, withId } from "./db";

/** undefined = 확인 중, null = 로그아웃 */
export function useAuthUser() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  useEffect(() => onAuthStateChanged(auth, setUser), []);
  return user;
}

const errorMessage = (err: FirestoreError) =>
  err.code === "permission-denied"
    ? "데이터를 불러올 권한이 없어요. Firebase의 Firestore 규칙에 지금 계정(UID)이 등록돼 있는지 확인해 주세요."
    : "동기화가 잠깐 끊겼어요. 인터넷 연결을 확인해 주세요.";

const byDateDesc = (a: Transaction, b: Transaction) =>
  a.date !== b.date ? b.date.localeCompare(a.date) : (b.createdAt || 0) - (a.createdAt || 0);

/** 최근 기록 (실시간 하나로 받아서 여러 곳이 나눠 써요) */
export interface HistoryFeed {
  txs: Transaction[];
  /** 이 날짜(YYYY-MM-01)부터 받아요 */
  start: string;
  loaded: boolean;
}

const ymOf = (t: Transaction) => t.yearMonth || String(t.date || "").slice(0, 7);

/**
 * 보고 있는 달의 예산 · 내역 · 지난달 내역
 * - 최근 몇 달 안이면 '최근 기록' 실시간 구독에서 꺼내 써요 (따로 읽지 않아요)
 * - 그보다 오래된 달만 그 달을 따로 실시간으로 받아요 (열 때만) → 받으면서 그 달 요약도 새로 맞춰요
 */
export function useMonthData(ym: string, hist: HistoryFeed) {
  const [defaultBudget, setDefaultBudget] = useState<Budget>(ZERO_BUDGET);
  const [override, setOverride] = useState<Budget | null>(null);
  const [overrideLoaded, setOverrideLoaded] = useState(false);
  const [ownTxs, setOwnTxs] = useState<Transaction[]>([]);
  const [ownLoaded, setOwnLoaded] = useState(false);
  const [ownPrev, setOwnPrev] = useState<Transaction[]>([]);
  const [error, setError] = useState<string | null>(null);
  const startYm = hist.start.slice(0, 7);
  const inWindow = ym >= startYm;
  const prevYm = shiftMonth(ym, -1);
  const prevInWindow = prevYm >= startYm;

  useEffect(() => onSnapshot(refs.defaultBudget(), (snap) => {
    setError(null);
    // ✉️ 경조사비처럼 그 달에만 잡는 예산은 기본 예산에서 비워요 (예전에 옮겨진 값이 있어도)
    setDefaultBudget(snap.exists() ? asDefaultBudget(normalizeBudget(snap.data())) : ZERO_BUDGET);
  }, (err) => setError(errorMessage(err))), []);

  useEffect(() => {
    // 달을 바꾸는 순간 이전 달 데이터가 잠깐 보이지 않도록 비움
    setOverride(null);
    setOverrideLoaded(false);
    setOwnTxs([]);
    setOwnLoaded(false);
    setOwnPrev([]);
    let alive = true;

    const unsubMonth = onSnapshot(refs.month(ym), (snap) => {
      setError(null);
      setOverride(snap.exists() ? normalizeBudget(snap.data()) : null);
      setOverrideLoaded(true);
    }, (err) => setError(errorMessage(err)));

    // 오래된 달: 그 달만 따로 받아요
    const unsubTx = inWindow ? () => {} : onSnapshot(monthQuery(ym), { includeMetadataChanges: true }, (snap) => {
      setError(null);
      const list = snap.docs.map((d) => ({ ...withId<Transaction>(d.id, d.data()), ...(d.metadata.hasPendingWrites ? { pending: true } : {}) })).sort(byDateDesc);
      setOwnTxs(list);
      setOwnLoaded(true);
      // 서버에서 받은 진짜 기록으로 그 달 요약을 맞춰둬요 (낡은 요약 바로잡기)
      if (!snap.metadata.fromCache && !snap.metadata.hasPendingWrites) saveMonthSummary(ym, list).catch((err) => console.warn("달 요약 저장 참고:", err));
    }, (err) => { setError(errorMessage(err)); setOwnLoaded(true); });

    if (!prevInWindow) {
      loadMonthTransactions(prevYm)
        .then((list) => { if (alive) setOwnPrev(list); })
        .catch((err) => console.warn("지난달 내역 조회 참고:", err));
    }
    return () => { alive = false; unsubMonth(); unsubTx(); };
  }, [ym, inWindow, prevInWindow, prevYm]);

  const fromHist = (key: string) => hist.txs.filter((t) => ymOf(t) === key).sort(byDateDesc);
  const txs = useMemo(() => (inWindow ? fromHist(ym) : ownTxs), [inWindow, hist.txs, ym, ownTxs]);
  const prevTxs = useMemo(() => (prevInWindow ? fromHist(prevYm) : ownPrev), [prevInWindow, hist.txs, prevYm, ownPrev]);
  const txsLoaded = inWindow ? hist.loaded : ownLoaded;
  const budget = useMemo(() => (override ? { ...defaultBudget, ...override } : defaultBudget), [defaultBudget, override]);
  return { defaultBudget, override, overrideLoaded, budget, txs, prevTxs, error, txsLoaded };
}

/**
 * 보고 있는 달 이전 (n-1)개월 기록 (월별 그래프 · 카테고리 비교용)
 * - 최근 몇 달은 '최근 기록'에서, 그보다 오래된 달은 달 요약(문서 1개씩)에서 가져와요
 * - enabled가 false면 오래된 달은 아직 안 읽어요 (그래프가 화면에 보일 때 읽어요)
 */
export function useRecentMonths(ym: string, n: number, hist: HistoryFeed, enabled: boolean) {
  const startYm = hist.start.slice(0, 7);
  const months = useMemo(() => Array.from({ length: n - 1 }, (_, i) => shiftMonth(ym, i - (n - 1))), [ym, n]);
  const oldMonths = useMemo(() => months.filter((m) => m < startYm), [months, startYm]);
  const [old, setOld] = useState<Transaction[]>([]);
  const [oldLoaded, setOldLoaded] = useState(false);
  // 오래된 달 기록을 고치면 그 달만 다시 읽어요
  const version = useSyncExternalStore(subscribeOldMonths, getOldMonthVersion, getOldMonthVersion);
  useEffect(() => {
    let alive = true;
    setOld([]);
    setOldLoaded(false);
    if (!enabled || !oldMonths.length) return;
    Promise.all(oldMonths.map(loadOldMonthCached))
      .then((lists) => { if (alive) { setOld(lists.flat()); setOldLoaded(true); } })
      .catch((err) => { console.warn("지난 달 요약 조회 참고:", err); if (alive) setOldLoaded(true); });
    return () => { alive = false; };
  }, [enabled, oldMonths.join(","), version]);
  const recent = useMemo(() => {
    const set = new Set(months.filter((m) => m >= startYm));
    return hist.txs.filter((t) => set.has(ymOf(t)));
  }, [hist.txs, months, startYm]);
  const txs = useMemo(() => [...old, ...recent], [old, recent]);
  // 아직 받는 중인 오래된 달: 이 달(YYYY-MM)보다 앞선 달들 (그래프에서 반짝이는 막대로 보여줘요)
  const pendingBefore = oldMonths.length && !oldLoaded ? startYm : null;
  return { txs, pendingBefore };
}

/** 달과 상관없는 공유 데이터: 자동 기록 규칙, 저축 목표, 최근 기록(자동완성) */
export function useSharedData() {
  const [recurring, setRecurring] = useState<RecurringRule[]>([]);
  const [recurringLoaded, setRecurringLoaded] = useState(false);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [history, setHistory] = useState<Transaction[]>([]);
  // 받기 시작한 날짜는 앱을 연 순간 한 번 정해요 (그 뒤로는 실시간으로 바뀐 것만 받아요)
  const [start] = useState(() => historyStart());
  const [historyFromCache, setHistoryFromCache] = useState(false);
  const [firstRecord, setFirstRecord] = useState<string | null>(null);
  const [firstRecordLoaded, setFirstRecordLoaded] = useState(false);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [noSpendBest, setNoSpendBest] = useState<StreakRecord | null>(null);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  // 🤵👰 신랑감 등수 · 주부 단수 (문서 하나)
  const [ranks, setRanks] = useState<Ranks>(EMPTY_RANKS);
  const [ranksLoaded, setRanksLoaded] = useState(false);
  // 💳 카드 (몇 장이라 실시간으로)
  const [cards, setCards] = useState<PayCard[]>([]);
  // ₿ 비트코인 모으기 (문서 하나 · 없으면 null)
  const [coin, setCoin] = useState<Coin | null>(null);
  const [coinLoaded, setCoinLoaded] = useState(false);
  const [categoryConfig, setCategoryConfig] = useState<{ raw: unknown; version: number } | null>(null);

  useEffect(() => {
    const unsubRec = onSnapshot(refs.recurring(), (snap) => {
      setRecurring(snap.docs.map((d) => withId<RecurringRule>(d.id, d.data())).sort((a, b) => (Number(a.day) || 0) - (Number(b.day) || 0)));
      setRecurringLoaded(true);
    }, (err) => console.warn("자동 기록 구독 참고:", err));
    const unsubGoals = onSnapshot(refs.goals(), (snap) => {
      setGoals(snap.docs.map((d) => withId<Goal>(d.id, d.data())).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0)));
    }, (err) => console.warn("저축 목표 구독 참고:", err));
    loadFirstRecordDate()
      .then((d) => { setFirstRecord(d); setFirstRecordLoaded(true); })
      .catch((err) => console.warn("첫 기록 조회 참고:", err));
    const unsubBest = onSnapshot(refs.noSpendBest(), (snap) => {
      const d = snap.exists() ? snap.data() : null;
      setNoSpendBest(d && Number(d.days) > 0 && typeof d.from === "string" && typeof d.to === "string" ? { days: Number(d.days), from: d.from, to: d.to } : null);
    }, (err) => console.warn("무지출 최장 기록 구독 참고:", err));
    const unsubRanks = onSnapshot(refs.ranks(), (snap) => {
      setRanks(normalizeRanks(snap.exists() ? snap.data() : null));
      setRanksLoaded(true);
    }, (err) => { console.warn("등수 구독 참고:", err); setRanksLoaded(true); });
    const unsubCards = onSnapshot(refs.cards(), (snap) => {
      setCards(snap.docs.map((d) => withId<PayCard>(d.id, d.data())));
    }, (err) => console.warn("카드 구독 참고:", err));
    const unsubCoin = onSnapshot(refs.coin(), (snap) => {
      setCoin(normalizeCoin(snap.exists() ? snap.data() : null));
      setCoinLoaded(true);
    }, (err) => console.warn("비트코인 구독 참고:", err));
    const unsubProfiles = onSnapshot(refs.profiles(), (snap) => {
      setProfiles(snap.docs.map((d) => ({ uid: d.id, ...d.data() }) as Profile));
    }, (err) => console.warn("프로필 구독 참고:", err));
    // 직접 추가한 항목: 받으면 바로 적용하고, 화면이 다시 계산되게 version을 올려요
    const unsubCats = onSnapshot(refs.categories(), (snap) => {
      const raw = snap.exists() ? snap.data() : {};
      applyCategoryConfig(raw);
      setCategoryConfig({ raw, version: getCategoryVersion() });
    }, (err) => { console.warn("카테고리 구독 참고:", err); setCategoryConfig((c) => c ?? { raw: {}, version: getCategoryVersion() }); });
    // 📦 최근 기록 (실시간): 이번 달 · 지난달 · 무지출 · 자동완성 · 같이 보기가 모두 이걸 나눠 써요
    const unsubHist = onSnapshot(historyQuery(start), { includeMetadataChanges: true }, (snap) => {
      setHistory(snap.docs.map((d) => ({ ...withId<Transaction>(d.id, d.data()), ...(d.metadata.hasPendingWrites ? { pending: true } : {}) })));
      setHistoryFromCache(snap.metadata.fromCache);
      setHistoryLoaded(true);
    }, (err) => { console.warn("최근 기록 구독 참고:", err); setHistoryLoaded(true); });
    return () => { unsubRec(); unsubGoals(); unsubBest(); unsubRanks(); unsubCards(); unsubCoin(); unsubProfiles(); unsubCats(); unsubHist(); };
  }, []);

  return {
    recurring, recurringLoaded, goals, history, historyLoaded, historyStart: start, historyFromCache, firstRecord, firstRecordLoaded, noSpendBest, profiles, ranks, ranksLoaded, cards, coin, coinLoaded,
    categoryConfig: categoryConfig?.raw ?? null, categoriesLoaded: !!categoryConfig, categoryVersion: categoryConfig?.version ?? 0
  };
}

/**
 * 💳 연간 실적용: 최근 기록보다 오래된 기록 (from 달부터 · 달 묶음에서 한 달에 문서 1개씩)
 * from이 최근 기록 안이면 아무것도 안 읽어요. 아직 안 읽었거나 못 읽었으면 null · enabled가 한 번 켜지면 그때부터 읽어요 (홈을 볼 때)
 */
export function useOlderTxs(from: string | null, hist: HistoryFeed, enabled: boolean): Transaction[] | null {
  const startYm = hist.start.slice(0, 7);
  const need = from && from < startYm ? from : null;
  const [on, setOn] = useState(enabled);
  if (enabled && !on) setOn(true);
  const version = useSyncExternalStore(subscribeOldMonths, getOldMonthVersion, getOldMonthVersion);
  const [state, setState] = useState<{ key: string; txs: Transaction[] } | null>(null);
  useEffect(() => {
    if (!need || !on) return;
    let alive = true;
    loadOldTransactions(startYm, need)
      .then((txs) => { if (alive) setState({ key: need, txs }); })
      .catch((err) => console.warn("연간 실적 조회 참고:", err));
    return () => { alive = false; };
  }, [need, startYm, version, on]);
  return !need ? NO_TXS : state?.key === need ? state.txs : null;
}
const NO_TXS: Transaction[] = [];

/** 구독이 오류로 끊겼으면(Firestore는 오류가 나면 그 구독을 끝내요) 앱으로 돌아올 때 다시 걸어요 */
function useResubscribe(wake: number) {
  const failed = useRef(false);
  const [turn, setTurn] = useState(0);
  useEffect(() => { if (failed.current) { failed.current = false; setTurn((n) => n + 1); } }, [wake]);
  return { turn, failed };
}

/**
 * 이번 달 복권 기록 (오늘 결과 · 이달 치맥 횟수)
 * - 이 기기에서 긁은 결과는 구독을 기다리지 않고 바로 보여줘요 (lottery/local.ts)
 * - 앱으로 돌아왔는데 3초가 지나도 오늘 복권을 안 긁은 걸로 보이면 서버에 한 번 물어봐요
 */
export function useLottery(monthStart: string, uid: string, today: string, wake: number) {
  const [list, setList] = useState<LotteryTicket[]>([]);
  const { turn, failed } = useResubscribe(wake);
  useEffect(() => onSnapshot(lotteryQuery(monthStart), (snap) => {
    setList(snap.docs.map((d) => withId<LotteryTicket>(d.id, d.data())));
  }, (err) => { failed.current = true; console.warn("복권 구독 참고:", err); }), [monthStart, turn, failed]);
  const keep = useCallback((t: LotteryTicket) => t.date >= monthStart, [monthStart]);
  const tickets = useLocalTickets(list, keep);

  const played = tickets.some((t) => t.uid === uid && t.date === today && t.revealed);
  const firstWake = useRef(wake);
  useEffect(() => {
    if (played || wake === firstWake.current) return; // 처음 켤 때는 구독이 받아와요
    const timer = window.setTimeout(() => {
      if (!isOffline()) checkTicket(uid, today).catch((err) => console.warn("복권 확인 참고:", err));
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [played, wake, uid, today]);
  return tickets;
}

/**
 * ↩️ 기록 창에서 쓰는 환불 연결: 최근 기록 범위 밖의 결제를 열면 연결된 환불까지 읽어서 합쳐요
 * ready가 false면 아직 읽는 중 (환불하기 · 지우기를 잠깐 막아요)
 */
export function useRefundFamily(tx: Transaction | undefined, index: RefundIndex | undefined): { index: RefundIndex | undefined; ready: boolean } {
  const need = !!tx && !!index && (tx.refundOf ? !index.byId.has(tx.refundOf) : (Number(tx.amount) || 0) > 0 && tx.date < historyStart());
  const [extra, setExtra] = useState<Transaction[] | null>(null);
  const id = need ? tx.id : null;
  useEffect(() => {
    setExtra(null);
    if (!id || !tx) return;
    let alive = true;
    loadRefundFamily(tx)
      .then((list) => { if (alive) setExtra(list); })
      .catch((err) => { console.warn("환불 연결 조회 참고:", err); if (alive) setExtra([]); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  const merged = useMemo(() => (index && extra?.length ? buildRefundIndex(extra, [...index.byId.values()]) : index), [index, extra]);
  return { index: merged, ready: !need || extra !== null };
}

/** '오늘' 기준 시계: 앱으로 돌아올 때 · 켜둔 채 자정이 지날 때 다시 잡아요 */
export function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === "visible") setNow(new Date()); };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);
  // 화면을 켠 채 자정이 지나도 (PC) 오늘이 바뀌게
  useEffect(() => {
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1);
    const t = window.setTimeout(() => setNow(new Date()), Math.max(1000, next.getTime() - Date.now()));
    return () => window.clearTimeout(t);
  }, [now]);
  return now;
}

const isOpenCoupon = (t: LotteryTicket) => t.revealed && (COUPON_TIERS as readonly string[]).includes(t.tier);
/**
 * 복권 쿠폰 (1등 · 2~5등 · 하트) 전부
 * synced = 서버 답을 한 번이라도 받았는지 (폰 사본만 보고 이미 확인한 쿠폰 알림을 또 띄우지 않게)
 */
export function useCoupons(wake: number) {
  const [list, setList] = useState<LotteryTicket[]>([]);
  const [synced, setSynced] = useState(false);
  const { turn, failed } = useResubscribe(wake);
  useEffect(() => onSnapshot(couponQuery(), { includeMetadataChanges: true }, (snap) => {
    if (!snap.metadata.fromCache) setSynced(true);
    setList(snap.docs.map((d) => withId<LotteryTicket>(d.id, d.data())));
  }, (err) => { failed.current = true; console.warn("쿠폰 구독 참고:", err); }), [turn, failed]);
  const merged = useLocalTickets(list, isOpenCoupon);
  const coupons = useMemo(() => merged.filter((t) => t.revealed), [merged]);
  return { list: coupons, synced };
}

/** 새 소식 피드용: 최근 30일 안에 남긴 기록 (따로 읽지 않고 '최근 기록'에서 꺼내요) */
export function useFeedTxs(hist: HistoryFeed) {
  const txs = useMemo(() => {
    const since = Date.now() - FEED_DAYS * 86400000;
    return hist.txs.filter((t) => (Number(t.createdAt) || 0) >= since);
  }, [hist.txs]);
  return { txs, loaded: hist.loaded };
}

/** 💵 새 소식 피드용: 최근 30일 안에 적은 들어온 돈 */
export function useRecentInflows() {
  const [list, setList] = useState<Inflow[]>([]);
  const [since] = useState(() => Date.now() - FEED_DAYS * 86400000);
  useEffect(() => onSnapshot(recentInflowQuery(since), (snap) => {
    setList(snap.docs.map((d) => withId<Inflow>(d.id, d.data())));
  }, (err) => console.warn("부가 수입 소식 구독 참고:", err)), [since]);
  return list;
}

/** 같이 보기: 복권 · 쿠폰 · 저축 소식에 달린 반응 (소식 id → uid → 반응) */
export function useFeedReactions() {
  const [map, setMap] = useState<Record<string, Record<string, Reaction>>>({});
  useEffect(() => onSnapshot(refs.feedReactions(), (snap) => {
    const next: Record<string, Record<string, Reaction>> = {};
    snap.docs.forEach((d) => { next[d.id] = d.data() as Record<string, Reaction>; });
    setMap(next);
  }, (err) => console.warn("반응 구독 참고:", err)), []);
  return map;
}

/** 어떤 달의 정산 기록과 그 달 예산 (월말 정산용) */
export function useSettlement(ym: string) {
  const [settlement, setSettlement] = useState<Settlement | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [override, setOverride] = useState<Budget | null>(null);
  useEffect(() => {
    setLoaded(false);
    setSettlement(null);
    setOverride(null);
    const u1 = onSnapshot(refs.settlement(ym), (snap) => {
      setSettlement(snap.exists() ? (snap.data() as Settlement) : null);
      setLoaded(true);
    }, (err) => { console.warn("정산 구독 참고:", err); setLoaded(true); });
    const u2 = onSnapshot(refs.month(ym), (snap) => setOverride(snap.exists() ? normalizeBudget(snap.data()) : null),
      (err) => console.warn("지난달 예산 구독 참고:", err));
    return () => { u1(); u2(); };
  }, [ym]);
  return { settlement, loaded, override };
}

/**
 * 💵 그 달 들어온 돈 (보너스 · 성과급 · v3.2.123). 달마다 몇 건이라 실시간으로 받아요
 * 못 읽으면(규칙 · 인터넷) 빈 목록 그대로 · 예산 계산은 들어온 돈 없이
 */
export function useInflows(ym: string) {
  const [list, setList] = useState<Inflow[]>([]);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    setList([]);
    setLoaded(false);
    return onSnapshot(inflowMonthQuery(ym), (snap) => {
      setList(snap.docs.map((d) => withId<Inflow>(d.id, d.data()))
        .sort((a, b) => (a.date !== b.date ? b.date.localeCompare(a.date) : (b.createdAt || 0) - (a.createdAt || 0))));
      setLoaded(true);
    }, (err) => { console.warn("부가 수입 구독 참고:", err); setLoaded(true); });
  }, [ym]);
  return { list, loaded };
}

/** 어떤 달의 예산만 (📮 보고서용 · 보고 있는 달과 상관없이 · 같은 문서를 이미 받고 있으면 따로 읽지 않아요) */
export function useMonthOverride(ym: string) {
  const [state, setState] = useState<{ ym: string; override: Budget | null } | null>(null);
  useEffect(() => onSnapshot(refs.month(ym), (snap) => setState({ ym, override: snap.exists() ? normalizeBudget(snap.data()) : null }),
    (err) => console.warn("보고서 예산 구독 참고:", err)), [ym]);
  return state?.ym === ym ? { override: state.override, loaded: true } : { override: null, loaded: false };
}
