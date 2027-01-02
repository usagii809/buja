// 🪟 지금 열린 창(시트) 그리기: 어떤 창을 어떤 값으로 여는지 한 곳에서 (App.tsx에서 옮겨옴 · v3.1.105)
import type { User } from "firebase/auth";
import { withLocalEdit } from "../data/db";
import type { useCoupons, useMonthData, useSharedData } from "../data/hooks";
import { useMemo } from "react";
import { BriefSheet } from "../features/brief/BriefSheet";
import { briefPick, lastWeekKey } from "../features/brief/calc";
import type { CardView } from "../features/cards/benefits";
import { CardGuideSheet } from "../features/cards/CardGuideSheet";
import { EventFormSheet, EventSheet, EventsSheet } from "../features/cards/EventSheets";
import { CardInfoSheet } from "../features/cards/CardInfoSheet";
import { PerkSheet } from "../features/cards/PerkSheet";
import { CardSheet } from "../features/cards/CardSheet";
import { cardPaid } from "../features/cards/calc";
import { coinMonth } from "../features/coin/calc";
import { CoinFormSheet, CoinSheet } from "../features/coin/CoinSheet";
import { BudgetSheet } from "../features/budget/BudgetSheet";
import type { Summary } from "../features/budget/calc";
import { extraSpentOf } from "../features/budget/calc";
import { TotalSheet } from "../features/budget/TotalSheet";
import { spendAverage } from "../features/budget/suggest";
import { ExpenseSheet } from "../features/expenses/ExpenseSheet";
import { buildRefundIndex } from "../features/expenses/refunds";
import { TxListSheet } from "../features/expenses/TxListSheet";
import { FeedSheet } from "../features/feed/FeedSheet";
import type { buildFeed } from "../features/feed/calc";
import { GoalSheet } from "../features/goals/GoalSheet";
import { InflowListSheet, InflowSheet } from "../features/inflow/InflowForm";
import { CouponSheet } from "../features/lottery/CouponSheet";
import { LotterySheet } from "../features/lottery/LotterySheet";
import type { diningBanDays } from "../features/lottery/ticket";
import type { RecurringMonth } from "../features/recurring/calc";
import { RankSheet } from "../features/rank/RankCard";
import { RecurringSheet } from "../features/recurring/RecurringSheet";
import { SearchSheet } from "../features/search/SearchSheet";
import { CategorySheet } from "../features/settings/CategorySheet";
import { PatchNotesSheet } from "../features/settings/PatchNotesSheet";
import { CategoryTrendSheet, type CatTrendData } from "../features/trend/CategoryTrend";
import { YearSheet } from "../features/yearly/YearSheet";
import { inAllowance, normalizeCategory, normalizeSpender, type CategoryKey } from "../lib/categories";
import { shiftMonth, type PeriodInfo } from "../lib/dates";
import { isHelped, isSupported } from "../lib/support";
import { companyPick, type CompanyMonth } from "../features/company/calc";
import { CompanySheet } from "../features/company/CompanySheet";
import { isGift, isHousehold, isVariable, type Inflow, type Profile, type Transaction } from "../lib/types";
import { Sheet, SheetExitContext, SheetNavContext } from "../ui/Sheet";
import { SheetLayers } from "../ui/SheetLayers";
import type { useBriefs } from "./useBriefs";
import { sheetDepth, type OpenSheet, type SheetKind, type useSheetNav } from "./sheetNav";

export interface SheetsProps {
  nav: ReturnType<typeof useSheetNav>;
  user: User; me: Profile | null; now: Date; today: string;
  ym: string; setYm: (ym: string) => void; period: PeriodInfo;
  month: ReturnType<typeof useMonthData>; shared: ReturnType<typeof useSharedData>; recMonth: RecurringMonth;
  /** 자동완성 · 최신 기록 찾기용 (최근 120일 + 보고 있는 달) */
  history: Transaction[];
  refundIndex: ReturnType<typeof buildRefundIndex>;
  bans: ReturnType<typeof diningBanDays>;
  nameOf: (uid?: string) => string | undefined;
  budgetAlertFor: (category: CategoryKey, date: string, added: number) => string | null;
  pinIfNeeded: (ym: string) => Promise<void>;
  noSpendStart: string | null;
  coupons: ReturnType<typeof useCoupons>["list"];
  feed: ReturnType<typeof buildFeed>; feedLoaded: boolean; markFeedSeen: () => void;
  /** 저축 목표 예상에 쓰는 이번 달 계획 저축액 */
  planned: number;
  /** 💵 보고 있는 달 들어온 돈 */
  inflows: Inflow[];
  /** 💳 카드마다 이번 달 실적 · 혜택 */
  cardViews: CardView[];
  benefitFor: (added: Transaction[]) => string | null;
  /** 🏢 달마다 회사에서 받을 돈 */
  companyList: CompanyMonth[];
  /** 📈 항목별 흐름 그래프에 쓰는 기록 */
  catTrend: CatTrendData;
  /** 보고 있는 달 예산 · 쓴 돈 요약 */
  summary: Summary;
  /** 📮 주간 · 월간 보고서 만들기 */
  briefs: ReturnType<typeof useBriefs>;
  /** 그 달 내역 탭으로 */
  onGoMonth: (ym: string) => void;
}

export function Sheets({ nav, user, me, now, today, ym, setYm, period, month, shared, recMonth, history, refundIndex, bans, nameOf, budgetAlertFor, pinIfNeeded, noSpendStart, coupons, feed, feedLoaded, markFeedSeen, planned, inflows, catTrend, onGoMonth, summary, briefs, cardViews, benefitFor, companyList }: SheetsProps) {
  const { sheet, view, setSheet, closeSheet, openOver, sheetNav } = nav;
  // 📊 예산 채우기용 평균 (예산 창을 열 때만 계산 · 카테고리가 바뀌면 다시)
  const budgetOpen = view?.type === "budget";
  const average = useMemo(() => (budgetOpen && shared.historyLoaded ? spendAverage(shared.history, today.slice(0, 7), shared.firstRecord) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [budgetOpen, shared.historyLoaded, shared.history, shared.firstRecord, today, shared.categoryVersion]);
  const prevTxs = useMemo(() => month.prevTxs.filter(isHousehold), [month.prevTxs]);
  /** 창 하나 그리기 (맨 앞 창 · 왼쪽 끝에서 밀 때 뒤에 보이는 바로 앞 창) */
  const draw = (view: NonNullable<OpenSheet>) => (
    <>
  {view.type === "expense" && (
    <ExpenseSheet cards={shared.cards} key={view.tx?.id ?? (view.refundFor ? `refund_${view.refundFor.id}` : view.copyFrom ? `copy_${view.copyFrom.id}` : "new")} tx={view.tx} refundFor={view.refundFor} copyFrom={view.copyFrom}
      onDuplicate={(orig) => setSheet({ type: "expense", copyFrom: orig })} nameOf={nameOf} budgetAlertFor={budgetAlertFor} benefitFor={benefitFor}
      onRefund={(orig) => setSheet({ type: "expense", refundFor: orig, back: view.back })} viewedYm={ym} uid={user.uid} history={history} beforeAdd={pinIfNeeded} myName={me?.name} bans={bans}
      refundIndex={refundIndex} onEditOriginal={(orig) => setSheet({ type: "expense", tx: orig })} onMovedMonth={setYm} onClose={closeSheet} />
  )}
  {view.type === "budget" && <BudgetSheet key={view.mode ?? "month"} mode={view.mode ?? "month"} period={period} budget={month.budget} usage={summary.usage} defaultBudget={month.defaultBudget} recurring={recMonth} average={average}
    coin={coinMonth(shared.coin, period.key)} onOpenCoin={() => openOver({ type: "coin" })}
    onOpenRecurring={() => openOver({ type: "recurring" })} onClose={closeSheet} />}
  {view.type === "categories" && <CategorySheet config={shared.categoryConfig} rules={shared.recurring} onClose={closeSheet} />}
  {view.type === "catTrend" && (
    <CategoryTrendSheet key={view.key} {...catTrend} catKey={view.key} prevTxs={prevTxs} realFrom={shared.historyStart.slice(0, 7)}
      onOpenList={(t) => openOver({ type: "txlist", ym, ...t })} onGoMonth={onGoMonth} onClose={closeSheet} />
  )}
  {view.type === "total" && (
    <TotalSheet budget={month.budget} s={summary} extra={extraSpentOf(month.txs, refundIndex.totals, recMonth.pendingHelp)} period={period} onClose={closeSheet}
      onOpenExtra={(key, label) => {
        const base = { type: "txlist" as const, ym, title: label, subtitle: `${period.m}월` };
        if (key === "extraSupport") return openOver({ ...base, support: true });
        if (key === "extraHelp") return openOver({ ...base, txs: month.txs.filter(isHelped), pick: isHelped, support: true });
        const pick = key === "extraCompany" ? (t: Transaction) => !!t.company : isGift;
        openOver({ ...base, txs: month.txs.filter(pick), pick });
      }}
      onOpenCategory={(key, label) => openOver({ type: "txlist", ym, title: label, categories: [key], range: { from: 1, to: 31 }, subtitle: `${period.m}월` })}
      onOpenRecurring={() => openOver({ type: "recurring" })} onOpenCoin={() => openOver({ type: "coin" })} onOpenBudget={() => openOver({ type: "budget" })} />
  )}
  {view.type === "brief" && (() => {
    const v = view;
    const b = briefs.make(v.kind, v.key);
    return (
      <BriefSheet key={v.kind} brief={b} loading={!briefs.ready} isLatest={v.key === lastWeekKey(today)} onClose={closeSheet}
        onKind={(kind) => setSheet({ ...v, kind, key: kind === "week" ? lastWeekKey(today) : shiftMonth(today.slice(0, 7), -1) })}
        onOpenList={(title, category, outside) => { const pick = briefPick(b, category, outside); openOver({ type: "txlist", ym, title, subtitle: category ? b.range : `정기 결제${b.outside === 0 ? "" : inAllowance("livingEvents", b.to.slice(0, 7)) ? " · 12월 경조사비" : " · 경조사비"} 빼고`, txs: shared.history.filter(pick), pick }); }}
        onOpenTotal={() => { setYm(b.key); openOver({ type: "total", ym: b.key }); }} />
    );
  })()}
  {view.type === "txlist" && (() => {
    const v = view;
    // 그 달 기록에서 골라요 (보고 있는 달이 바뀌면 닫혀요)
    const pool = v.ym === ym ? month.txs : [];
    const dayOf = (t: Transaction) => Number(String(t.date).slice(8, 10)) || 0;
    // 고른 기록을 그대로 받은 경우(연간 결산): 고친 기록은 최신으로 · 지운 기록은 빼요
    // (최근 기록은 실시간 목록에 없으면 지워진 것 · 오래된 기록은 이 기기에서 바꾼 것만 알 수 있어요)
    const latest = v.txs ? new Map(history.map((t) => [t.id, t])) : null;
    const nowOf = (t: Transaction) => latest!.get(t.id) ?? (shared.historyLoaded && t.date >= shared.historyStart ? null : withLocalEdit(t));
    // 💳 카드 창의 숫자와 늘 같게 그때그때 (목록에서 환불 · 고치기를 해도 · v3.3.194)
    const cardList = (id: string, part: "month" | "skipped" | "year") => {
      const c = v.ym === ym ? cardViews.find((x) => x.card.id === id) : undefined;
      return !c ? [] : part === "year" ? c.yearTxs : part === "skipped" ? c.skippedTxs : c.monthTxs;
    };
    const list = v.txs ? v.txs.map(nowOf).filter((t): t is Transaction => !!t && (!v.pick || v.pick(t)))
      : v.date
      ? pool.filter((t) => t.date === v.date)
      : v.card !== undefined ? cardList(v.card, v.cardPart ?? "month")
      : v.support ? pool.filter(isSupported)
      // 가계부 기록 중: 항목 · 기간(가용 예산 칸과 같은 기준: 변동지출만) · 누가
      : pool.filter((t) => isHousehold(t)
        && (!v.categories || v.categories.includes(normalizeCategory(t.category)))
        && (!v.range || (isVariable(t) && dayOf(t) >= v.range.from && dayOf(t) <= v.range.to))
        && (!v.spender || normalizeSpender(t.spender) === v.spender));
    // 💳 환불의 원래 결제는 고른 목록에도 있을 수 있어요 (연간 실적의 오래된 결제)
    const listIndex = v.txs || v.card !== undefined ? buildRefundIndex(list, [...refundIndex.byId.values()]) : refundIndex;
    const oneDay = !!v.date || (!!v.range && v.range.from === v.range.to);
    return (
      <TxListSheet title={v.date ? v.title : `${v.title} 내역`}
        subtitle={v.date ? (list.length && !list.some((t) => isHousehold(t) && !t.auto) ? "🌱 정기 결제·회사 돈·상품권만 있어서 무지출로 쳐요" : undefined) : v.subtitle ?? `${Number(v.ym.slice(5))}월`}
        txs={list} now={now} refundIndex={listIndex} oneDay={oneDay} support={v.support} paidOf={v.card !== undefined ? (t) => cardPaid(t, listIndex.byId) : undefined}
        empty={v.date ? "이날은 지출이 없어요 🌱" : v.range ? "이 기간엔 지출이 없어요 🌱" : "이 달엔 아직 기록이 없어요"}
        onEdit={(tx) => setSheet({ type: "expense", tx, back: v })} onClose={closeSheet} />
    );
  })()}
  {view.type === "search" && (
    <SearchSheet initial={view.state} now={now} recent={shared.history} recentLoaded={shared.historyLoaded} recentStart={shared.historyStart} onClose={closeSheet}
      onEdit={(tx, state) => setSheet({ type: "expense", tx, back: { type: "search", state } })} />
  )}
  {view.type === "year" && (
    <YearSheet initialYear={view.year} now={now} defaultBudget={month.defaultBudget} noSpendStart={noSpendStart}
      recent={shared.history} recentLoaded={shared.historyLoaded} recentStart={shared.historyStart} coin={shared.coin}
      firstYear={noSpendStart ? Number(noSpendStart.slice(0, 4)) : null}
      onOpenMonth={(target) => { setYm(target); setSheet(null); window.scrollTo({ top: 0, behavior: "smooth" }); }} onClose={closeSheet}
      onOpenList={(title, subtitle, list, year, pick) => setSheet({ type: "txlist", ym, title, subtitle, txs: list, pick, back: { ...view, year } })}
      onOpenTx={(tx, year) => setSheet({ type: "expense", tx, back: { ...view, year } })} />
  )}
  {view.type === "recurring" && <RecurringSheet cards={shared.cards} rules={shared.recurring} monthTxs={period.state === "current" ? month.txs : undefined} onClose={closeSheet} />}
  {view.type === "cards" && <CardSheet key={view.edit ?? "all"} cards={shared.cards} editId={view.edit} myName={me?.name}
    // 카드 창에서 왔는데 그 카드를 지웠으면 모두 닫기
    onClose={() => (view.edit && !shared.cards.some((c) => c.id === view.edit) ? setSheet(null) : closeSheet())} />}
  {(view.type === "card" || view.type === "perk" || view.type === "cardGuide" || view.type === "event") && (() => {
    const v = cardViews.find((x) => x.card.id === view.id);
    if (!v) return <Sheet title="💳 카드" onClose={closeSheet}><p className="py-10 text-center text-sm text-toss-sub">삭제된 카드</p></Sheet>;
    if (view.type === "cardGuide" && v.rules) return <CardGuideSheet v={v} onClose={closeSheet} />;
    if (view.type === "event") {
      // 고치면서 다른 카드로 옮겼을 수 있어요
      const e = v.events.find((x) => x.id === view.event) ?? cardViews.flatMap((x) => x.events).find((x) => x.id === view.event);
      return e ? <EventSheet key={e.id} v={e} today={today} onClose={closeSheet} onEdit={() => openOver({ type: "eventForm", id: e.card.id, event: e.id })} />
        : <Sheet title="🎁 이벤트" onClose={closeSheet}><p className="py-10 text-center text-sm text-toss-sub">삭제된 이벤트</p></Sheet>;
    }
    if (view.type === "perk") {
      return <PerkSheet key={view.item} v={v} item={view.item} today={today} onClose={closeSheet}
        onOpenPay={(p) => { const t = [...v.monthTxs, ...v.skippedTxs, ...refundIndex.byId.values()].find((x) => x.id === p.id || (!!x.splitId && x.splitId === p.id)); if (t) openOver({ type: "expense", tx: t }); }} />;
    }
    return (
      <CardInfoSheet key={v.card.id} v={v} cards={shared.cards} today={today} past={period.state === "past"} onClose={closeSheet} onEdit={() => openOver({ type: "cards", edit: v.card.id })}
        onOpenPerk={(item) => openOver({ type: "perk", id: v.card.id, item })} onOpenGuide={() => openOver({ type: "cardGuide", id: v.card.id })}
        onOpenEvent={(e) => openOver({ type: "event", id: v.card.id, event: e.id })} onAddEvent={() => openOver({ type: "eventForm", id: v.card.id })}
        onOpenList={(title, subtitle, cardPart) => openOver({ type: "txlist", ym, title, subtitle, card: v.card.id, cardPart })} />
    );
  })()}
  {view.type === "events" && <EventsSheet list={cardViews.flatMap((v) => v.events)} cards={cardViews.map((v) => v.card)} today={today} onClose={closeSheet}
    onOpen={(e) => openOver({ type: "event", id: e.card.id, event: e.id })} onAdd={() => openOver({ type: "eventForm" })} />}
  {view.type === "eventForm" && <EventFormSheet cards={cardViews.map((v) => v.card)} cardId={view.id} id={view.event} today={today} onClose={closeSheet} />}
  {view.type === "coin" && (shared.coin && !view.edit
    ? <CoinSheet coin={shared.coin} onEdit={() => openOver({ type: "coin", edit: true })} onClose={closeSheet} />
    : <CoinFormSheet coin={shared.coin} onClose={closeSheet} onDeleted={() => setSheet(null)} />)}
  {view.type === "lottery" && <LotterySheet uid={user.uid} myName={me?.name} today={today} onClose={closeSheet} onOpenCoupons={() => openOver({ type: "coupons" })} />}
  {view.type === "patchNotes" && <PatchNotesSheet onClose={closeSheet} />}
  {view.type === "company" && <CompanySheet months={companyList} today={today} onClose={closeSheet}
    onOpen={(m, part, label) => { const pick = companyPick(m.ym, part); openOver({ type: "txlist", ym, title: `${Number(m.ym.slice(5))}월 ${label}`, subtitle: "", txs: history.filter(pick), pick, support: part !== "company" }); }} />}
  {view.type === "ranks" && <RankSheet ranks={shared.ranks} loaded={shared.ranksLoaded} today={today} onClose={closeSheet} />}
  {view.type === "coupons" && <CouponSheet uid={user.uid} coupons={coupons} profiles={shared.profiles} onClose={closeSheet} />}
  {view.type === "feed" && <FeedSheet loading={!feedLoaded} uid={user.uid} items={feed} profiles={shared.profiles} lastSeen={view.lastSeen} onClose={() => { markFeedSeen(); closeSheet(); }}
    onOpenTx={(tx) => openOver({ type: "expense", tx })} onOpenInflow={(item) => openOver({ type: "inflow", item })} />}
  {view.type === "inflows" && (() => {
    const v = view;
    return (
      <InflowListSheet ym={v.ym} list={v.ym === ym ? inflows : []} onClose={closeSheet}
        onEdit={(item) => setSheet({ type: "inflow", item, back: v })} onAdd={() => openOver({ type: "inflow" })} />
    );
  })()}
  {view.type === "inflow" && (
    <InflowSheet key={view.item?.id ?? "new"} item={view.item} viewedYm={ym} uid={user.uid} myName={me?.name} onMovedMonth={setYm} onClose={closeSheet} />
  )}
  {view.type === "goal" && (
    <GoalSheet key={view.goalId ?? "new"} goal={view.goalId ? shared.goals.find((g) => g.id === view.goalId) ?? null : null} mode={view.mode} prefill={view.prefill} planned={planned} now={now}
      onEdit={() => openOver({ type: "goal", goalId: view.goalId, mode: "edit" })} onClose={closeSheet} onDone={sheetNav.closeAll} />
  )}
    </>
  );
  const back = view?.back;
  return (
    <SheetExitContext.Provider value={!sheet && !!view}>
      <SheetLayers depth={sheetDepth(view)} open={!!sheet}
        top={view && <SheetNavContext.Provider value={sheetNav}>{draw(view)}</SheetNavContext.Provider>}
        under={sheet && back ? () => <SheetNavContext.Provider value={{ canGoBack: !!back.back, closeAll: sheetNav.closeAll }}>{draw(back)}</SheetNavContext.Provider> : undefined} />
    </SheetExitContext.Provider>
  );
}

// 타입만 쓰는 import가 지워지지 않게 (OpenSheet · SheetKind는 nav 안에서 써요)
export type { OpenSheet, SheetKind };
