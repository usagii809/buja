import type { User } from "firebase/auth";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { markCouponSeen, migrateBudgetsV29, pinMonthBudget, restNet, runCardFees, runRecurring, saveProfile } from "./data/db";
import { useAuthUser, useCoupons, useInflows, useLottery, useMonthData, useNow, useOlderTxs, useRecentMonths, useSettlement, useSharedData } from "./data/hooks";
import { inflowTotal } from "./features/inflow/calc";
import { askPushOnTap, setPushSender, syncPushDevice } from "./lib/push";
import { isOffline, offlineBlocked, reportFromCache, setOfflineToaster, useOffline, useResting } from "./lib/online";
import { restWhenHidden } from "./lib/restNet";
import { getPrefs, setPref, syncPrefs, usePref } from "./lib/prefs";
import { Splash } from "./ui/Splash";
import { LiveBanner } from "./features/feed/LiveBanner";
import { couponAlerts, groupCoupons } from "./features/lottery/coupons";
import { CouponAlert } from "./features/lottery/CouponAlert";
import { InsightCard } from "./features/report/InsightCard";
import { buildInsights } from "./features/report/insights";
import { canSettle, settleOptions } from "./features/settle/calc";
import { SettlePanel } from "./features/settle/SettlePanel";
import { LoginView } from "./features/auth/LoginView";
import { AllowanceCard } from "./features/budget/AllowanceCard";
import { benefitNews, cardView, earliestNeeded } from "./features/cards/benefits";
import { CardsCard } from "./features/cards/CardsCard";
import { sortCards } from "./features/cards/calc";
import { CoinCard } from "./features/coin/CoinCard";
import { coinMonth } from "./features/coin/calc";
import { useCoinFill } from "./features/coin/useCoinFill";
import { CategoryBudgetCard } from "./features/budget/CategoryBudgetCard";
import { alertFor, computeSummary, extraSpentOf, totalSpentOf } from "./features/budget/calc";
import { SavingsCard } from "./features/budget/SavingsCard";
import { TransactionList } from "./features/expenses/TransactionList";
import { GoalsCard } from "./features/goals/GoalsCard";
import { goalsAsOf, monthlyPlan } from "./features/goals/calc";
import { ChallengeCard } from "./features/noSpend/ChallengeCard";
import { recurringForMonth, rulesTotal } from "./features/recurring/calc";
import { LotteryCard } from "./features/lottery/LotteryCard";
import { breaksDiningBan, diningBanDays, upcomingDiningBan } from "./features/lottery/ticket";
import { buildRefundIndex } from "./features/expenses/refunds";
import { QuipBubble } from "./features/quips/QuipBubble";
import { ReportSection } from "./features/report/ReportSection";
import { SettingsSheet, type QuickAction } from "./features/settings/SettingsSheet";
import { DEFAULT_SEARCH } from "./features/search/calc";
import { CategoryTrendCard } from "./features/trend/CategoryTrend";
import { TrendCard } from "./features/trend/TrendCard";
import { CATEGORIES, CATEGORY_MAP, inAllowance, plannedSavingsOf, type CategoryKey } from "./lib/categories";
import { supportUsed } from "./lib/support";
import { companyLine, companyMonths } from "./features/company/calc";
import { getPeriodInfo, shiftMonth, toDateStr, todayStr, todayYm } from "./lib/dates";
import { isHousehold, recurringIsFixed, type Goal, type ListTarget, type PayCard, type Transaction } from "./lib/types";
import { nameForEmail } from "./lib/people";
import { confetti } from "./features/fun/confetti";
import { isOurDay } from "./features/fun/eggs";
import { useFeedback } from "./ui/feedback";
import { useSheetNav } from "./app/sheetNav";
import { Sheets } from "./app/Sheets";
import { useBriefs } from "./app/useBriefs";
import { lastWeekKey } from "./features/brief/calc";
import { useAppUpdate } from "./app/useAppUpdate";
import { useFeedInbox } from "./app/useFeedInbox";
import { useRankLink } from "./app/useRankLink";
import { useNoSpendRecord } from "./app/useNoSpendRecord";
import { AppHeader } from "./app/AppHeader";
import { MonthSkeleton, TopProgress } from "./ui/Loading";
import { SubTabs, TABS, TabBar, type AnalysisTab, type Tab } from "./ui/TabBar";
import { usePager } from "./ui/usePager";

export default function App() {
  const user = useAuthUser();
  // 로그인 확인 중에는 index.html과 같은 로딩 화면을 그대로 이어서 보여줘요
  if (user === undefined) return <Splash />;
  if (!user) return <LoginView />;
  return <Dashboard user={user} />;
}

function Dashboard({ user }: { user: User }) {
  const { toast } = useFeedback();
  const now = useNow();
  const [ym, setYm] = useState(() => todayYm());
  // 🧭 v3 아래 탭: 고른 탭은 이 창에서만 기억해요 (자동 업데이트로 다시 열려도 같은 탭)
  const [tab, setTabState] = useState<Tab>(() => {
    try { const t = sessionStorage.getItem("buja.tab") as Tab | null; return t && TABS.includes(t) ? t : "home"; } catch { return "home"; }
  });
  const [aTab, setATabState] = useState<AnalysisTab>(() => {
    try { const t = sessionStorage.getItem("buja.atab") as AnalysisTab | null; return t && ["budget", "compare", "trend", "report"].includes(t) ? t : "budget"; } catch { return "budget"; }
  });
  const setTab = useCallback((t: Tab, sub?: AnalysisTab) => {
    setTabState(t);
    if (sub) setATabState(sub);
    window.scrollTo(0, 0);
    try { sessionStorage.setItem("buja.tab", t); if (sub) sessionStorage.setItem("buja.atab", sub); } catch { /* 저장 못 해도 괜찮아요 */ }
  }, []);
  // 👆 옆으로 밀어 넘기기 (v3.2.138 · 12/22 태형): 홈 → 내역 → 분석(예산 → 비교 → 흐름 → 결산) → 나
  const mainRef = useRef<HTMLElement>(null);
  const pager = usePager(mainRef, tab, aTab, (s) => setTab(s.tab, s.sub));

  const nav = useSheetNav();
  const { sheet, setSheet, view } = nav;

  // 🗓️ 켜둔 채 달이 바뀌면 새 달로 (이번 달을 보고 있었을 때만 · 창이 열려 있으면 닫은 뒤에)
  // 안 그러면 1월 1일에도 12월 화면이 남아서 ＋ 기록이 12월 1일로 들어갔어요 (v3.2.150)
  const curYm = todayYm(now);
  const lastYm = useRef(curYm);
  useEffect(() => {
    if (sheet || lastYm.current === curYm) return;
    const was = lastYm.current;
    lastYm.current = curYm;
    setYm((v) => (v === was ? curYm : v));
  }, [curYm, sheet]);

  // 🤫 프로젝트 이름을 빠르게 7번 누르면…
  const titleTaps = useRef<number[]>([]);
  const onTitleTap = () => {
    const t = Date.now();
    titleTaps.current = [...titleTaps.current.filter((x) => t - x < 3000), t];
    if (titleTaps.current.length >= 7) {
      titleTaps.current = [];
      confetti();
      toast("🔓 비밀 발견! 태형♥경은 부자 클럽 회원 인증 완료");
    }
  };


  const shared = useSharedData();
  // 📦 최근 기록 (실시간 하나): 이번 달 · 지난달 · 무지출 · 자동완성 · 같이 보기 · 비교가 나눠 써요
  // 📴 오프라인 모드: 폰 연결 상태 + 서버 답을 받았는지 같이 봐요
  const offline = useOffline();
  // 😴 화면이 숨은 지 1분이 지나면 서버 연결을 쉬어요 (숨은 화면 여러 개가 구독을 계속 다시 걸던 것 · v3.8.208)
  const resting = useResting();
  // 저절로 남기는 일(정기 결제 · 연회비 · 예산 옮기기)은 서버의 최신 내용을 볼 때만: 쉬다 깬 직후엔 낡은 사본이에요
  const stale = offline || resting || !shared.historyLoaded || shared.historyFromCache;
  useEffect(() => restWhenHidden(restNet), []);
  useEffect(() => { reportFromCache(shared.historyFromCache); }, [shared.historyFromCache]);
  const wasOffline = useRef(false);
  useEffect(() => {
    if (offline) wasOffline.current = true;
    else if (wasOffline.current) { wasOffline.current = false; toast("✅ 다시 연결됐어요. 최신 내용으로 맞췄어요"); }
  }, [offline, toast]);
  useEffect(() => { setOfflineToaster(toast); }, [toast]);
  const hist = useMemo(() => ({ txs: shared.history, start: shared.historyStart, loaded: shared.historyLoaded }),
    [shared.history, shared.historyStart, shared.historyLoaded]);
  const month = useMonthData(ym, hist);
  // ↔ 달을 넘기면 다음 달은 오른쪽에서, 이전 달은 왼쪽에서 밀려 들어와요 (끝나면 transform이 남지 않게 Web Animations로)
  const monthRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const shownYm = useRef(ym);
  useEffect(() => {
    const prev = shownYm.current;
    shownYm.current = ym;
    if (prev === ym || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const dir = ym > prev ? 1 : -1;
    const ease = "cubic-bezier(0.22, 1, 0.36, 1)";
    monthRef.current?.animate?.([{ transform: `translateX(${dir * 36}px)`, opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 320, easing: ease });
    titleRef.current?.animate?.([{ transform: `translateX(${dir * 14}px)`, opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 260, easing: ease });
  }, [ym]);
  // 🌱 첫 로딩: 이 달 기록 · 예산을 받고 새 버전 확인(useAppUpdate)도 끝나면 로딩 화면을 걷어요 (인터넷이 느려도 4초면 걷어요 · 달을 넘길 땐 다시 안 띄워요)
  const [booted, setBooted] = useState(false);
  useEffect(() => { if (!booted && month.txsLoaded && month.overrideLoaded) setBooted(true); }, [booted, month.txsLoaded, month.overrideLoaded]);
  useEffect(() => { const t = window.setTimeout(() => setBooted(true), 4000); return () => window.clearTimeout(t); }, []);
  // 👯 같은 지출 경고에 쓸 이름 (uid → 태형/경은)
  const nameOf = useCallback((uid?: string) => shared.profiles.find((p) => p.uid === uid)?.name, [shared.profiles]);
  // 지출 흐름 그래프의 '1년' 보기까지 11개월 전부터 (최근 몇 달은 실시간 기록에서, 그 전은 달 요약에서)
  // ④ 오래된 달 요약은 그래프가 화면에 보이거나, 카테고리 비교에 필요할 때만 읽어요
  const [trendSeen, setTrendSeen] = useState(false);
  const needOlderForInsights = shiftMonth(ym, -3) < shared.historyStart.slice(0, 7);
  const { txs: recentTxs, pendingBefore: olderPending } = useRecentMonths(ym, 12, hist, trendSeen || needOlderForInsights);
  // 그래프 카드가 화면 근처에 오면 그때 오래된 달 요약을 읽어요 (한 번 보면 계속 유지)
  const trendObserver = useRef<IntersectionObserver | null>(null);
  const trendRef = useCallback((el: HTMLDivElement | null) => {
    trendObserver.current?.disconnect();
    if (!el || trendSeen) return;
    if (typeof IntersectionObserver === "undefined") { setTrendSeen(true); return; }
    trendObserver.current = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { setTrendSeen(true); trendObserver.current?.disconnect(); }
    }, { rootMargin: "300px 0px" });
    trendObserver.current.observe(el);
  }, [trendSeen]);

  // 프로필 (내 사진·이름, 상대 사진)
  const me = shared.profiles.find((p) => p.uid === user.uid) || null;
  // 로그인 계정으로 태형/경은을 알아내서 내 프로필에 저장 (상대 폰에서도 이름이 보이게)
  const [emailName, setEmailName] = useState<"태형" | "경은" | null>(null);
  useEffect(() => { nameForEmail(user.email).then(setEmailName).catch(() => setEmailName(null)); }, [user.email]);
  useEffect(() => {
    if (emailName && me?.name !== emailName) saveProfile(user.uid, { name: emailName }).catch((err) => console.warn("프로필 이름 저장 참고:", err));
  }, [emailName, me?.name, user.uid]);

  // 🎟️ 오늘의 복권
  const today = todayStr(now);
  // 지난달 마지막 두 주 것까지 불러와요 (지난달 말에 터진 폭탄 → 이번 달 첫 주 외식 금지)
  const lotteryFrom = toDateStr(new Date(now.getFullYear(), now.getMonth(), -13));
  const tickets = useLottery(lotteryFrom, user.uid, today, now.getTime());
  const jackpotToday = tickets.some((t) => t.date === today && t.tier === "jackpot" && t.revealed);
  // 💣 폭탄 → 다음 주 월~일 외식·배달 금지
  const bans = useMemo(() => diningBanDays(tickets, shared.profiles), [tickets, shared.profiles]);
  const todayBan = bans[today] ?? null;
  const nextBan = useMemo(() => upcomingDiningBan(bans, today), [bans, today]);

  // 🎫 쿠폰함
  const { list: coupons, synced: couponsSynced } = useCoupons(now.getTime());
  const myCoupons = useMemo(() => groupCoupons(coupons, user.uid).mine.length, [coupons, user.uid]);

  // 🎫 상대가 쿠폰을 쓰면 전체 화면으로 (확인을 누를 때까지 · 여러 장이면 한 장씩)
  const [couponsOk, setCouponsOk] = useState<string[]>([]);
  const alerts = useMemo(() => couponsSynced ? couponAlerts(coupons, user.uid).filter((t) => !couponsOk.includes(t.id)) : [], [couponsSynced, coupons, user.uid, couponsOk]);
  const okCoupon = (id: string) => {
    setCouponsOk((ids) => [...ids, id]);
    // 오프라인이면 화면만 닫아요 (저장을 못 했으니 다음에 앱을 열 때 다시 알려줘요)
    if (!isOffline()) markCouponSeen(id).catch((err) => console.warn("쿠폰 확인 저장 참고:", err));
  };

  // 🔄 새 버전 (창이 열려 있으면 자동으로 안 바꾸고 빨간 점만)
  const { updateReady, updating, opened } = useAppUpdate(!!view || alerts.length > 0, booted, toast);
  // 💌 같이 보기 (소식 · 안 읽은 수 · 앱 안 알림)
  const { feed, feedTxs, feedLoaded, unseen, openFeed, markFeedSeen, liveQueue, setLiveQueue } = useFeedInbox({ uid: user.uid, me, shared, hist, tickets, coupons, sheet, setSheet, toast });

  // 🤫 생일·기념일에는 그날 처음 앱을 열 때 꽃가루 (계정에 기억 → 폰에서 봤으면 웹에선 다시 안 터져요)
  const prefsReady = !!me;
  useEffect(() => {
    const today = todayStr(now);
    if (!prefsReady || !isOurDay(today) || getPrefs().ourDaySeen === today) return;
    setPref("ourDaySeen", today);
    setTimeout(confetti, 600);
  }, [now, prefsReady]);

  // 🔄 내 설정(화면 모드 · 탭 · 알림 종류 등)은 계정과 맞춰요 → 폰 · 웹 어디서 열어도 같게
  useEffect(() => {
    if (me) syncPrefs(user.uid, (patch) => saveProfile(user.uid, { prefs: patch }), me.prefs);
  }, [me, user.uid]);

  // 🔔 알림 켜짐/꺼짐도 계정 하나로: 다른 기기에서 켜고 끄면 이 기기도 맞춰요
  const pushWant = me ? (me.prefs?.pushOn as boolean | undefined) : null;
  useEffect(() => {
    if (pushWant === null) return;
    syncPushDevice(user.uid, pushWant, (on) => setPref("pushOn", on)).catch((err) => console.warn("알림 맞추기 참고:", err));
  }, [pushWant, user.uid]);
  // 켜져 있는데 이 기기는 아직 안 물어봤으면, 화면을 처음 누를 때 허락 창 (설정에 버튼을 따로 두지 않아요 · v3.2.181)
  useEffect(() => {
    if (pushWant !== true) return;
    return askPushOnTap(user.uid, (r) => {
      if (r === "on") toast("🔔 이제 이 기기에서도 알림을 받아요");
      else if (r === "error") toast("알림을 켜지 못했어요. 앱을 다시 열면 한 번 더 해볼게요");
    });
  }, [pushWant, user.uid, toast]);

  // 알림 문구에 들어갈 내 이름
  useEffect(() => { setPushSender(me?.name); }, [me?.name]);

  // 🏢 회사 돈은 기록만 하고, 예산·저축·무지출·그래프·성적표 계산에서는 전부 빼요
  const txs = useMemo(() => month.txs.filter(isHousehold), [month.txs]);
  const prevTxs = useMemo(() => month.prevTxs.filter(isHousehold), [month.prevTxs]);
  // 이번 주 외식 금지 중에 한 외식 횟수 (이번 달 화면에서만 셀 수 있어요: 지난달 말~이번 달 기록)
  const banBroken = useMemo(() => {
    if (!todayBan || ym !== todayYm(now)) return 0;
    return [...month.prevTxs, ...month.txs].filter((tx) => tx.date >= todayBan.from && tx.date <= todayBan.to && breaksDiningBan(tx, bans)).length;
  }, [todayBan, bans, month.prevTxs, month.txs, ym, now]);
  const recentHousehold = useMemo(() => recentTxs.filter(isHousehold), [recentTxs]);

  const period = useMemo(() => getPeriodInfo(ym, now), [ym, now]);
  // 카테고리를 추가·숨기면 계산을 다시 해요
  const cv = shared.categoryVersion;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  // 🔁 정기 결제는 고정지출 (2026년 12월부터): 이미 나간 것 + 이번 달 아직 안 나간 것
  const recMonth = useMemo(() => recurringForMonth(period, shared.recurring, txs), [period, shared.recurring, txs]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  // 💵 그 달 들어온 돈 (보너스 · 성과급): 가용 예산에 더하고 저축률은 기본 수입 + 들어온 돈 기준
  const inflows = useInflows(ym);
  const inflowSum = useMemo(() => inflowTotal(inflows.list), [inflows.list]);
  // ₿ 비트코인으로 나가는 돈 (2027년 1월부터 고정지출)
  const coinOut = useMemo(() => coinMonth(shared.coin, ym), [shared.coin, ym]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const summary = useMemo(() => computeSummary(month.budget, txs, period, recMonth.pending, inflowSum, coinOut.won), [month.budget, txs, period, recMonth.pending, inflowSum, coinOut.won, cv]);
  // 📮 주간 · 월간 보고서 (알림 문구를 미리 올려두고 · 알림을 눌러 들어오면 열어요)
  const briefs = useBriefs({ shared, defaultBudget: month.defaultBudget, now, today, offline, setSheet });
  // 🏆 등수 알림을 눌러 들어오면 우리 등수 창으로
  useRankLink(shared.ranksLoaded, useCallback(() => setSheet({ type: "ranks" }), [setSheet]));
  /** 보고 있는 달에 기록하면: 이 금액으로 항목 예산 80% · 100%를 처음 넘는지 */
  const budgetAlertFor = useCallback((category: CategoryKey, date: string, added: number) =>
    date.slice(0, 7) === ym ? alertFor(month.budget, summary.usage, category, added, ym) : null, [ym, month.budget, summary]);
  // 저축 목표 예상에 쓰는 '이번 달 계획 저축액'
  // (✉️ 이번 달에 저절로 늘어난 경조사비 예산은 매달 있는 게 아니라서 도로 더해요 · 목표 예상이 한 번의 경조사로 안 밀리게)
  const planned = period.state === "current" ? summary.plannedSavings + summary.eventAuto
    : plannedSavingsOf(month.defaultBudget) - (recurringIsFixed(todayYm(now)) ? rulesTotal(shared.recurring) : 0) - coinMonth(shared.coin, todayYm(now)).won;
  // 💰 월말 정산: 보고 있는 달(지난 달 화면) + 이번 달 화면에서는 지난달
  const viewedSettle = useSettlement(ym);
  const prevYm = shiftMonth(ym, -1);
  const prevSettle = useSettlement(prevYm);
  const prevInflows = useInflows(prevYm);
  const prevInflowSum = useMemo(() => inflowTotal(prevInflows.list), [prevInflows.list]);
  const prevSummary = useMemo(() => computeSummary({ ...month.defaultBudget, ...(prevSettle.override || {}) }, prevTxs, getPeriodInfo(prevYm, now), 0, prevInflowSum, coinMonth(shared.coin, prevYm).won),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [month.defaultBudget, prevSettle.override, prevTxs, prevYm, now, prevInflowSum, shared.coin, cv]);
  const prevOptions = settleOptions(prevSummary);
  const showPrevSettle = period.state === "current" && prevSettle.loaded && shared.coinLoaded && !prevSettle.settlement && canSettle(prevOptions, prevTxs.length > 0);
  const newGoal = () => setSheet({ type: "goal", goalId: null, mode: "edit" });

  // 📊 카테고리 비교 (지난달 한 달 전체를 기준선으로 · 진행 중인 달은 오늘 위치와 같이)
  const insights = useMemo(() => period.state === "future" ? null : buildInsights(ym, txs, recentHousehold, period.state === "current" ? period.day : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ym, txs, recentHousehold, period.state, period.day, cv]);

  // 자동완성: 최근 120일 + 지금 보는 달 (id 중복 제거)
  const history = useMemo(() => [...new Map([...shared.history, ...month.txs].map((t) => [t.id, t])).values()], [shared.history, month.txs]);
  // ↩️ 결제 ↔ 환불 연결 (불러온 기록 전부에서: 최근 120일 · 이번 달 · 지난 12개월 · 새 소식)
  // (요약에서 만든 '합계 기록'은 환불 연결이 없어서 빼요)
  const refundIndex = useMemo(() => buildRefundIndex(shared.history, month.prevTxs, month.txs),
    [shared.history, month.prevTxs, month.txs]);


  // 💳 카드 실적 · 혜택 (오래된 달은 홈에서 1년 실적 · 1년 횟수를 세는 카드가 있을 때만 읽어요)
  const yearFrom = useMemo(() => (period.state !== "future" ? earliestNeeded(shared.cards, ym) : null), [period.state, shared.cards, ym]);
  const older = useOlderTxs(yearFrom, hist, tab === "home" && booted);
  const { cardViews, benefitFor } = useMemo(() => {
    if (!shared.cards.length) return { cardViews: [], benefitFor: () => null };
    const index = older?.length ? buildRefundIndex(older, [...refundIndex.byId.values()]) : refundIndex;
    const pool = [...index.byId.values()];
    const viewOf = (c: PayCard, list = pool) => cardView(c, ym, list, index.byId, !!older, index.totals, today);
    const cardViews = sortCards(shared.cards).map((c) => viewOf(c));
    /** 새 지출로 저절로 센 혜택 (보고 있는 달만) */
    const benefitFor = (added: Transaction[]) => {
      const before = cardViews.find((v) => v.card.id === added[0]?.card);
      return before && added[0].date.slice(0, 7) === ym ? benefitNews(before, viewOf(before.card, [...pool, ...added])) : null;
    };
    return { cardViews, benefitFor };
  }, [shared.cards, ym, older, refundIndex, today]);

  // 🌱 무지출 시작일 · 🏆 최장 기록
  const { noSpendStart, best } = useNoSpendRecord({ shared, month, feedTxs, now, toast });

  /** 첫 지출이 생기는 달은 그때 예산을 그 달에 고정 */
  const pinIfNeeded = useCallback(async (targetYm: string) => {
    if (targetYm !== ym || !month.overrideLoaded || month.override) return;
    await pinMonthBudget(targetYm, month.budget);
  }, [ym, month.overrideLoaded, month.override, month.budget]);

  // 📦 v2.9 예산 옮기기 (한 번만): 경조사비 → 변동지출 항목 · 정기 결제 금액만큼 그 항목 예산 줄이기
  const migrated = useRef(false);
  useEffect(() => {
    if (migrated.current || stale || !shared.recurringLoaded || !month.overrideLoaded) return;
    migrated.current = true;
    migrateBudgetsV29(todayYm(now), shared.recurring)
      .then((n) => { if (n) console.info("v2.9 예산 옮김:", n); })
      .catch((err) => { migrated.current = false; console.warn("v2.9 예산 옮기기 참고:", err); });
  }, [stale, shared.recurringLoaded, shared.recurring, month.overrideLoaded, now]);

  // 매달 자동 기록: 규칙이 바뀌거나 앱으로 돌아올 때 확인
  useEffect(() => {
    // 직접 추가한 카테고리를 받기 전에 기록하면 '기타 생활비'로 들어가니까 기다려요
    if (!shared.recurringLoaded || !shared.categoriesLoaded) return;
    // 오프라인일 땐 자동 기록도 안 남겨요 (연결되면 그때)
    if (stale) return;
    runRecurring(shared.recurring, user.uid, pinIfNeeded).then((n) => { if (n) toast(`정기 결제 ${n}건을 기록했어요 🔁`); });
    // pinIfNeeded는 일부러 빼요: 예산이 바뀔 때마다 다시 돌 필요는 없어서
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shared.recurringLoaded, shared.categoriesLoaded, shared.recurring, now, user.uid, toast, stale]);

  // 💳 연회비 나가는 달이 되면 나가는 날 날짜로 미리 지출에 (1년에 한 번)
  useEffect(() => {
    if (!shared.categoriesLoaded || stale || !shared.cards.length) return;
    runCardFees(shared.cards, user.uid, pinIfNeeded).then((names) => {
      if (names.length) toast(names.length === 1 ? `💳 ${names[0]}에 기록했어요` : `💳 연회비 ${names.length}건을 기록했어요`);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shared.categoriesLoaded, shared.cards, now, user.uid, toast, stale]);

  // ₿ 산 날마다 저절로 쌓기 · 현재가는 홈이나 비트코인 창을 볼 때만
  useCoinFill(shared.coin, !stale, (!!shared.coin && tab === "home" && period.state === "current") || sheet?.type === "coin");

  const openGoal = (g: Goal, prefill = 0) => setSheet({ type: "goal", goalId: g.id, mode: "deposit", prefill });


  // 홈 카드들 (이번 달 / 지난달 화면에서 순서만 달라요)
  // 🧾 어디서 눌러도 같은 '쓴 내역' 창 (보고 있는 달 기록에서)
  // 🏢 회사에서 받을 돈: 늘 오늘이 있는 달 기준 (보고 있는 달과 상관없이)
  const companyGot = usePref("companyGot");
  const companyList = useMemo(() => companyMonths(history, toDateStr(now).slice(0, 7), shared.historyStart, companyGot, refundIndex.totals), [history, now, shared.historyStart, companyGot, refundIndex]);
  const openList = (t: ListTarget) => setSheet({ type: "txlist", ym, ...t });
  const openCategory = (key: string, label?: string) => openList({ title: label ?? CATEGORY_MAP[key as CategoryKey]?.label ?? key, categories: [key] });
  // 다른 달 기록은 그 달 '내역' 탭으로 가요 (그 달 기록을 그때 받아서)
  const goMonthList = (target: string) => { setSheet(null); setYm(target); setTab("list"); };
  const monthVariable = () => openList({ title: `${period.m}월 변동지출`, range: { from: 1, to: 31 },
    subtitle: period.state === "current" ? `${period.m}월 1~${period.day}일` : `${period.m}월` });

  const reportEl = (peek = false) => (
    <ReportSection peek={peek} period={period} s={summary} txs={txs} prevTxs={prevTxs} now={now} noSpendStart={noSpendStart} onOpen={openList}
      onOpenLastMonth={() => { setYm(shiftMonth(todayYm(now), -1)); setTab("analysis", "report"); }}
      settle={period.state === "past" && viewedSettle.loaded && shared.coinLoaded && (viewedSettle.settlement || canSettle(settleOptions(summary), txs.length > 0))
        ? <SettlePanel key={ym} ym={ym} options={settleOptions(summary)} settlement={viewedSettle.settlement} goals={shared.goals} myName={me?.name} onNewGoal={newGoal} />
        : null} />
  );
  const prevSettleEl = showPrevSettle && (
    <SettlePanel key={`prev_${prevYm}`} ym={prevYm} options={prevOptions} settlement={null} goals={shared.goals} myName={me?.name} standalone onNewGoal={newGoal} />
  );
  const openInflows = () => setSheet({ type: "inflows", ym });
  const savingsEl = <SavingsCard s={summary} period={period} onEditBudget={() => setSheet({ type: "budget" })} onOpenVariable={monthVariable} onOpenInflows={openInflows} />;
  // 🐷 홈의 예상 저축액 → 분석 › 예산의 저축액 카드 (항목별 예산 아래라 거기까지 내려가요 · 화면이 바뀐 뒤에)
  const openSavings = () => {
    pager.flush(); setTab("analysis", "budget");
    requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById("savingsCard")?.scrollIntoView({ block: "center" })));
  };
  const openRecurring = () => setSheet({ type: "recurring" });

  // 🚀 '나' 탭의 바로 가기 (탭으로 한 번에 가는 건 빼고, 창을 여는 것만)
  const quick: QuickAction[] = [
    { key: "budget", emoji: "💰", label: "기본 예산", run: () => setSheet({ type: "budget", mode: "default" }) },
    { key: "coupons", emoji: "🎟️", label: "쿠폰함", run: () => setSheet({ type: "coupons" }) },
    { key: "year", emoji: "📅", label: "연간 결산", run: () => setSheet({ type: "year", year: period.y }) },
    { key: "search", emoji: "🔍", label: "전체 검색", run: () => setSheet({ type: "search", state: { ...DEFAULT_SEARCH, query: "" } }) }
  ];
  // 지난 달이면 그 달 말일 기준으로 (그 뒤에 만든 목표는 빼요 · 예: 11월에 만든 비트코인은 10월 화면에 없어요)
  const goalsAsOfTs = period.state === "past" ? new Date(Number(ym.slice(0, 4)), Number(ym.slice(5)), 1).getTime() : null;
  const goalsForPlan = goalsAsOfTs ? goalsAsOf(shared.goals, goalsAsOfTs) : shared.goals;
  const goalsEl = (
    <GoalsCard goals={shared.goals} asOf={goalsAsOfTs} planned={planned} now={now}
      plan={period.state === "future" ? null : monthlyPlan(goalsForPlan, summary.income > 0 ? summary.totalIncome : 0, summary.fixedTotal, summary.totalVariableBudget + summary.inflow, summary.totalVariableSpent, period.state === "current" ? period.daysLeft : null)} onOpen={(g) => openGoal(g)}
      onNew={() => setSheet({ type: "goal", goalId: null, mode: "edit" })} />
  );
  // 홈 탭: 가용 예산 / 분석 탭: 항목별 예산 (하루 · 이번 주 · 이번 달은 계정에 저장돼서 둘이 같이 움직여요)
  const budgetProps = { budget: summary.budget, s: summary, period, txs, prevTxs, inflows: inflows.list, onOpenInflows: openInflows,
    onOpenCategory: (categories: string[], title: string) => setSheet({ type: "txlist", title, ym, categories }),
    onEditBudget: () => setSheet({ type: "budget" }), recurring: recMonth, onOpenRecurring: openRecurring,
    // 🏠 홈 가용 예산의 '예산 설정' = 기본 예산 (+ 이 달 예산에도 적용)
    onEditDefault: () => setSheet({ type: "budget", mode: "default" }),
    onOpenAllowance: (range: { from: number; to: number }, title: string, subtitle: string) =>
      openList({ title, range, subtitle,
        // ✉️ 지출 칸에서 경조사비를 빼는 달(2026년 12월까지)은 내역도 빼요
        categories: CATEGORIES.filter((c) => inAllowance(c.key, ym)).map((c) => c.key) }) };
  // 📚 자기계발비 한도는 태형 폰에서만 (회사 지원을 태형만 받아요)
  const isTaehyung = (me?.name ?? emailName) === "태형";
  const allowanceEl = <AllowanceCard {...budgetProps}
    company={isTaehyung && period.state === "current" ? companyLine(companyList) : null} onOpenCompany={() => setSheet({ type: "company" })}
    support={isTaehyung && period.state !== "future" ? supportUsed(month.txs, ym, refundIndex.totals) : null}
    onOpenSavings={openSavings}
    onOpenSupport={() => openList({ title: `${period.m}월 자기계발비`, support: true, subtitle: "" })} />;
  // 💳 카드를 등록했을 때만 · 지난 달은 카드로 적은 기록이 있는 달만 (예전 기록엔 카드가 없어서 0원으로 보여요)
  const cardsEl = cardViews.length > 0 && (period.state === "current" || (period.state === "past" && month.txs.some((t) => t.card))) && (
    <CardsCard views={cardViews} period={period} today={today} onOpen={(id) => setSheet({ type: "card", id })} onOpenEvents={() => setSheet({ type: "events" })} />
  );
  // ₿ 등록했을 때만 · 이번 달 홈에만 (지금 시세라서)
  const coinEl = shared.coin && <CoinCard coin={shared.coin} onOpen={() => setSheet({ type: "coin" })} />;
  const categoriesEl = <CategoryBudgetCard {...budgetProps} monthTxs={month.txs} refunds={refundIndex.totals}
    onOpenExtra={(title, subtitle, pick, support) => openList({ title, subtitle: `${subtitle} · 별도 지출`, txs: month.txs.filter(pick), pick, support })} />;
  // 살짝 보이는 중엔 오래된 달 요약을 안 읽어요 (넘어간 뒤에)
  const catTrend = { period, txs, recentTxs: recentHousehold, pendingBefore: olderPending, today: toDateStr(now), firstRecord: shared.firstRecord, version: cv };
  const trendEl = (peek: boolean) => <div ref={peek ? undefined : trendRef}><TrendCard period={period} prevTxs={prevTxs} ym={ym} txs={txs} recentTxs={recentHousehold} pendingBefore={olderPending} today={toDateStr(now)}
    onOpenList={openList} onGoMonth={goMonthList} />
    <CategoryTrendCard {...catTrend} prevTxs={prevTxs} onOpenList={openList} onOpen={(key) => setSheet({ type: "catTrend", ym, key })} /></div>;
  const yearEl = (
    <button type="button" id="openYearBtn" onClick={() => setSheet({ type: "year", year: period.y })}
      className="w-full mb-4 px-5 py-4 rounded-3xl bg-white shadow-sm border border-toss-border/60 flex items-center justify-between active:scale-[0.99] transition">
      <span className="text-left">
        <span className="block text-base font-bold text-toss-text">📅 {period.y}년 결산</span>
        <span className="block text-xs text-toss-sub mt-0.5">올해 모은 돈 · 카테고리 순위 · 단골 · 무지출을 한눈에</span>
      </span>
      <span className="text-sm font-bold text-toss-blue">보기 →</span>
    </button>
  );
  // 📮 알림을 안 받아도 여기서 볼 수 있게
  const briefEl = (
    <button type="button" id="openBriefBtn" onClick={() => setSheet({ type: "brief", kind: "week", key: lastWeekKey(today) })}
      className="w-full mb-4 px-5 py-4 rounded-3xl bg-white shadow-sm border border-toss-border/60 flex items-center justify-between active:scale-[0.99] transition">
      <span className="text-base font-bold text-toss-text">📮 주간 · 월간 보고서</span>
      <span className="text-sm font-bold text-toss-blue">보기 →</span>
    </button>
  );
  // 🌱 무지출 · 💪 운동 · 🍺 금주 챌린지 (탭으로)
  const noSpendEl = <ChallengeCard uid={user.uid} profiles={shared.profiles} period={period} txs={txs} prevTxs={prevTxs} now={now} start={noSpendStart} best={best}
    onOpenDay={(date) => setSheet({ type: "txlist", title: `${Number(date.slice(5, 7))}월 ${Number(date.slice(8))}일`, ym, date })} />;
  /** 분석 안의 작은 탭 하나 (peek = 옆으로 미는 동안 살짝 보이는 쪽) */
  const analysisView = (sub: AnalysisTab, peek: boolean) => (
    <>
      {sub === "budget" && <>{categoriesEl}<div id={peek ? undefined : "savingsCard"} className="scroll-mt-20">{savingsEl}</div></>}
      {sub === "compare" && (insights ? <InsightCard data={insights} onOpenCategory={openCategory} /> : (
        <div className="insight-empty mb-4 p-5 rounded-3xl bg-white text-sm text-toss-sub leading-relaxed">
          {period.state === "future" ? "다음 달은 아직 비교할 게 없어요" : "비교할 지난 달 기록이 아직 없어요. 한 달 쓰고 나면 여기서 같이 봐요"}
        </div>
      ))}
      {sub === "trend" && trendEl(peek)}
      {sub === "report" && <>
        {period.state === "past" ? reportEl(peek) : (
          <button type="button" onClick={() => setYm(shiftMonth(todayYm(now), -1))}
            className="last-report w-full mb-4 px-5 py-4 rounded-3xl bg-white shadow-sm border border-toss-border/60 flex items-center justify-between active:scale-[0.99] transition">
            <span className="text-left">
              <span className="block text-base font-bold text-toss-text">📋 {Number(shiftMonth(todayYm(now), -1).slice(5))}월 성적표 · 정산</span>
              <span className="block text-xs text-toss-sub mt-0.5">지난달 얼마나 모았는지 · 남은 돈 정산</span>
            </span>
            <span className="text-sm font-bold text-toss-blue">보기 →</span>
          </button>
        )}
        {briefEl}
        {yearEl}
      </>}
    </>
  );
  /** 아래 탭 하나의 화면 (cur = 지금 탭, 아니면 옆으로 미는 동안 살짝 보이는 쪽) */
  const tabScreen = (t: Tab, cur: boolean) => {
    const sub = cur ? aTab : pager.peek?.sub ?? aTab;
    return (
    <>
      {t !== "me" && (
        <AppHeader period={period} titleRef={cur ? titleRef : undefined} onTitleTap={onTitleTap} unseen={unseen} onFeed={openFeed}
          onPrev={() => setYm(shiftMonth(ym, -1))} onNext={() => setYm(shiftMonth(ym, 1))}
          onSearch={() => setSheet({ type: "search", state: { ...DEFAULT_SEARCH, query: "" } })} />
      )}

      {t === "me" ? (
        <div className="pt-2">
          <SettingsSheet page uid={user.uid} me={me} toVersion={cur && updateReady} nameLocked={!!emailName} email={user.email} ym={ym} txs={month.txs} defaultBudget={month.defaultBudget} rules={shared.recurring}
            onOpenRecurring={openRecurring} cards={shared.cards} onOpenCards={() => setSheet({ type: "cards" })} coin={shared.coin} onOpenCoin={() => setSheet({ type: "coin" })} onOpenCategories={() => setSheet({ type: "categories" })} onOpenPatchNotes={() => setSheet({ type: "patchNotes" })}
            ranks={shared.ranks} ranksLoaded={shared.ranksLoaded} today={today} onOpenRanks={() => setSheet({ type: "ranks" })} onClose={() => setTab("home")} quick={quick} />
        </div>
      ) : (
      <div ref={cur ? monthRef : undefined}>
      {offline && month.txsLoaded && txs.length === 0 && (
        <div className="offline-empty mb-4 p-3.5 rounded-2xl bg-toss-bg border border-toss-border text-sm text-toss-sub leading-relaxed">
          📴 이 달 기록은 이 폰에 저장돼 있지 않아요. 인터넷에 연결되면 볼 수 있어요
        </div>
      )}
      {month.error && <div className="mb-4 p-3.5 rounded-2xl bg-red-50 border border-red-200 text-sm text-toss-red font-medium leading-relaxed">{month.error}</div>}

      {t === "list" ? (
        <TransactionList loading={!month.txsLoaded} txs={month.txs} inflows={inflows.list} ym={ym} now={now} refundIndex={refundIndex} onEdit={(tx) => setSheet({ type: "expense", tx })}
          onEditInflow={(item) => setSheet({ type: "inflow", item })}
          total={period.state === "future" ? 0 : totalSpentOf(summary) + extraSpentOf(month.txs, refundIndex.totals, recMonth.pendingHelp).total} onOpenTotal={() => setSheet({ type: "total", ym })}
          onSearchAll={(query) => setSheet({ type: "search", state: { ...DEFAULT_SEARCH, query } })} />
      ) : booted && !month.txsLoaded ? <MonthSkeleton /> : t === "analysis" ? (
        <>
          <SubTabs value={(cur && pager.peek?.tapped && pager.peek.sub) || sub} onChange={(sub) => pager.go({ tab: "analysis", sub })} />
          {/* 작은 탭끼리 밀 땐 이 아래만 움직여요 */}
          <div className="relative">
            {(cur && pager.peek?.tab === t ? [aTab, pager.peek.sub ?? aTab] : [sub]).map((v) => (
              <div key={v} data-view={v === sub ? "cur" : "next"} aria-hidden={v !== sub || undefined}
                className={v === sub ? "" : "pointer-events-none absolute inset-x-0 top-0"}>{analysisView(v, !cur || v !== sub)}</div>
            ))}
          </div>
        </>
      ) : (
        <>
          <QuipBubble s={summary} period={period} now={now}
            override={jackpotToday ? { text: "🍗🍺 오늘은 복권 1등! 묻지도 따지지도 않고 치맥 GO GO!", fx: { kind: "pop", emojis: ["🍗", "🍺"] } } : null}
            ban={todayBan ? { to: todayBan.to, by: todayBan.by } : null} />
          {/* 🏠 홈: 이번 달은 날마다 바뀌는 것(복권 · 가용 예산 · 무지출)과 목표 / 지난 달은 성적표 바로가기 · 모은 돈이 먼저 */}
          {period.state === "current" ? (
            <>
              <LotteryCard uid={user.uid} today={today} tickets={tickets} profiles={shared.profiles} ban={todayBan} nextBan={nextBan} banBroken={banBroken} couponCount={myCoupons}
                onOpen={() => setSheet({ type: "lottery" })} onOpenCoupons={() => setSheet({ type: "coupons" })} />
              {reportEl() /* '지난달 성적표 나왔어요' 알림 (안 본 경우) */}
              {prevSettleEl}
              {allowanceEl}
              {cardsEl}
              {noSpendEl}
              {coinEl}
              {goalsEl}
            </>
          ) : (
            <>
              {period.state === "past" && txs.length > 0 && (
                <button type="button" onClick={() => setTab("analysis", "report")}
                  className="open-report w-full text-left mb-4 p-4 rounded-3xl bg-toss-blue text-white shadow-sm active:scale-[0.99] transition">
                  <p className="text-base font-bold">📋 {period.m}월 성적표 · 정산</p>
                  <p className="text-sm text-white/80 mt-0.5">분석 › 결산에서 볼 수 있어요 →</p>
                </button>
              )}
              {savingsEl}
              {goalsEl}
              {allowanceEl}
              {cardsEl}
              {noSpendEl}
            </>
          )}
        </>
      )}
      </div>
      )}
    </>
    );
  };
  return (
    <>
    {/* 🌱 이 달 기록 · 예산을 받고 새 버전 확인이 끝날 때까지 로딩 화면. 새 버전을 받는 동안에도 이 화면이에요 */}
    <Splash done={opened && !updating} updating={updating} />
    {/* ⏳ 오래된 달로 넘겨서 그 달 기록을 받는 중이면 맨 위에 얇은 막대가 왔다 갔다 */}
    <TopProgress show={booted && !month.txsLoaded} />
    {/* 맨 아래 여백 = 아래 탭(4rem) + ＋ 버튼이 튀어나온 만큼 조금 (예전엔 body 여백 96px이 겹쳐서 손가락 두 마디만큼 비었어요 · v3.1.108) */}
    {/* 내용이 짧아도 화면 끝까지 채워요: 카드 아래 빈 곳에서 밀어도 옆 탭으로 넘어가게 (v3.2.140) */}
    <div className={`max-w-lg mx-auto pt-3 flex flex-col ${opened ? "animate-app-in" : "opacity-0"}`}
      style={{ minHeight: "calc(100dvh - env(safe-area-inset-top))", paddingBottom: "calc(5.75rem + env(safe-area-inset-bottom))" }}>
      {offline && (
        <div role="status" data-cover="top" className="offline-banner sticky top-0 z-40 mb-2 px-4 py-2 bg-gray-900 text-white text-xs font-bold text-center" style={{ paddingTop: "max(0.5rem, env(safe-area-inset-top))" }}>
          📴 오프라인 모드 · 보기만 할 수 있어요
        </div>
      )}
      {/* 미는 동안엔 옆 탭도 같이 그려요. key가 탭이라 넘어간 뒤에도 그 화면이 그대로 이어져요 */}
      <main ref={mainRef} className="flex-1">
        {(pager.peek && pager.peek.tab !== tab ? [tab, pager.peek.tab] : [tab]).map((t) => {
          const cur = t === tab;
          return (
            <div key={t} aria-hidden={!cur || undefined} className={cur ? "overflow-x-clip" : "pointer-events-none fixed inset-0 z-10 overflow-hidden"}>
              <div data-pane={cur ? "cur" : "next"} className="max-w-lg mx-auto px-4">{tabScreen(t, cur)}</div>
            </div>
          );
        })}
      </main>

      <TabBar tab={tab} onTab={(t) => { pager.flush(); setTab(t); }} offline={offline} me={me} dot={updateReady}
        onAdd={() => { if (offlineBlocked()) return; setSheet({ type: "expense" }); }} />

      <LiveBanner note={sheet?.type === "feed" ? null : liveQueue[0] || null} onOpen={() => { setLiveQueue([]); openFeed(); }}
        onDone={() => setLiveQueue((q) => q.slice(1))} />

      <Sheets nav={nav} user={user} me={me} now={now} today={today} ym={ym} setYm={setYm} period={period} month={month} shared={shared} recMonth={recMonth}
        history={history} refundIndex={refundIndex} bans={bans} nameOf={nameOf} budgetAlertFor={budgetAlertFor} pinIfNeeded={pinIfNeeded}
        noSpendStart={noSpendStart} coupons={coupons} feed={feed} feedLoaded={feedLoaded} markFeedSeen={markFeedSeen} planned={planned} inflows={inflows.list} catTrend={catTrend} onGoMonth={goMonthList} summary={summary} briefs={briefs} cardViews={cardViews} benefitFor={benefitFor} companyList={companyList} />

      {alerts[0] && <CouponAlert key={alerts[0].id} ticket={alerts[0]} more={alerts.length - 1}
        who={shared.profiles.find((p) => p.uid === alerts[0].uid)?.name || alerts[0].name || "상대"} onOk={() => okCoupon(alerts[0].id)} />}
    </div>
    </>
  );
}
