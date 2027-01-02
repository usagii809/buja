// 📮 주간 · 월간 보고서: 계산 재료 모으기 · 알림 문구 미리 올려두기 · 알림을 눌러 들어오면 열기 (v3.2.169)
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useInflows, useMonthOverride, type useSharedData } from "../data/hooks";
import { briefPushes, monthBrief, parseBriefId, weekBrief, type BriefKind, type BriefSource } from "../features/brief/calc";
import { extraSpentOf } from "../features/budget/calc";
import { buildRefundIndex } from "../features/expenses/refunds";
import { coinMonth } from "../features/coin/calc";
import { inflowTotal } from "../features/inflow/calc";
import { recurringForMonth } from "../features/recurring/calc";
import type { Budget } from "../lib/categories";
import { getPeriodInfo, shiftMonth, todayYm } from "../lib/dates";
import { uploadBriefs } from "../lib/push";
import { isHousehold } from "../lib/types";
import type { OpenSheet } from "./sheetNav";

/** 기록을 잇달아 고칠 때 한 번만 올리게 기다리는 시간 */
const UPLOAD_WAIT_MS = 5000;

export function useBriefs({ shared, defaultBudget, now, today, offline, setSheet }: {
  shared: ReturnType<typeof useSharedData>; defaultBudget: Budget; now: Date; today: string; offline: boolean; setSheet: (s: OpenSheet) => void;
}) {
  // 보고 있는 달과 상관없이 늘 이번 달 · 지난달 기준
  const cur = todayYm(now), prev = shiftMonth(cur, -1);
  const curBudget = useMonthOverride(cur), prevBudget = useMonthOverride(prev);
  const curIn = useInflows(cur), prevIn = useInflows(prev);
  const { history, recurring, firstRecord, categoryVersion, coin } = shared;
  const source = useMemo<BriefSource>(() => {
    const txs = history.filter(isHousehold);
    const { pending, pendingHelp } = recurringForMonth(getPeriodInfo(cur, now), recurring, txs.filter((t) => t.date.slice(0, 7) === cur));
    const over: Record<string, Budget | null> = { [cur]: curBudget.override, [prev]: prevBudget.override };
    const inflow: Record<string, number> = { [cur]: inflowTotal(curIn.list), [prev]: inflowTotal(prevIn.list) };
    const refunds = buildRefundIndex(history).totals;
    return {
      txs, firstRecord,
      extraOf: (ym) => extraSpentOf(history.filter((t) => t.date.slice(0, 7) === ym), refunds, ym === cur ? pendingHelp : 0).total,
      budgetOfMonth: (ym) => ({ ...defaultBudget, ...(over[ym] || {}) }),
      inflowOf: (ym) => inflow[ym] || 0,
      pendingOf: (ym) => (ym === cur ? pending : 0),
      coinOf: (ym) => coinMonth(coin, ym).won
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [history, recurring, firstRecord, cur, prev, curBudget.override, prevBudget.override, curIn.list, prevIn.list, defaultBudget, categoryVersion, coin]);
  const ready = shared.historyLoaded && shared.recurringLoaded && shared.categoriesLoaded && shared.firstRecordLoaded && shared.coinLoaded
    && curBudget.loaded && prevBudget.loaded && curIn.loaded && prevIn.loaded;

  // 서버에서 받은 최신 기록일 때만 올려요 (폰 사본으로 만든 낡은 문구가 가지 않게)
  // 기다리는 동안 또 바뀌어도 시간을 다시 세지 않고, 올리는 순간의 최신 값으로 한 번만 보내요
  const fresh = ready && !offline && !shared.historyFromCache;
  const latest = useRef<(() => void) | null>(null);
  latest.current = fresh ? () => void uploadBriefs(briefPushes(today, source)) : null;
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!fresh || timer.current !== undefined) return;
    timer.current = window.setTimeout(() => { timer.current = undefined; latest.current?.(); }, UPLOAD_WAIT_MS);
  }, [fresh, today, source]);
  useEffect(() => () => { window.clearTimeout(timer.current); timer.current = undefined; }, []);

  // 🔔 보고서 알림을 눌러서 들어오면 그 보고서를 (?report=week-2026-12-21 · 이미 열린 앱이면 서비스 워커가 메시지로)
  const [want, setWant] = useState(() => new URLSearchParams(window.location.search).get("report"));
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.has("report")) {
      url.searchParams.delete("report");
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    }
    const onMsg = (e: MessageEvent) => { if (e.data?.type === "buja-open-report") setWant(String(e.data.report || "")); };
    navigator.serviceWorker?.addEventListener("message", onMsg);
    return () => navigator.serviceWorker?.removeEventListener("message", onMsg);
  }, []);
  useEffect(() => {
    if (want === null || !ready) return;
    setWant(null);
    const id = parseBriefId(want, today);
    if (id) setSheet({ type: "brief", ...id });
  }, [want, ready, today, setSheet]);

  const make = useCallback((kind: BriefKind, key: string) => (kind === "week" ? weekBrief(key, source) : monthBrief(key, source)), [source]);
  return { make, ready };
}
