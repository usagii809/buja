// 🌱 무지출: 시작일(처음 기록한 날) · 🏆 최장 기록 (최근 120일로 계산 · 더 길면 서버에 저장) (App.tsx에서 옮겨옴 · v3.1.105)
import { useEffect, useMemo } from "react";
import { HISTORY_DAYS, saveNoSpendBest } from "../data/db";
import type { useMonthData, useSharedData } from "../data/hooks";
import { confetti } from "../features/fun/confetti";
import { longestStreak, pickBest, spentByDate } from "../features/noSpend/calc";
import { noSpendRecordQuiet } from "../features/noSpend/quiet";
import { todayStr } from "../lib/dates";
import { isHousehold, type Transaction } from "../lib/types";

export function useNoSpendRecord({ shared, month, feedTxs, now, toast }: {
  shared: ReturnType<typeof useSharedData>; month: ReturnType<typeof useMonthData>; feedTxs: Transaction[]; now: Date; toast: (msg: string) => void;
}) {
  // 무지출 챌린지는 '처음 기록을 남긴 날'부터 세요 (그 전엔 앱을 안 썼으니까)
  const noSpendStart = useMemo(() => {
    const dates = [...shared.history, ...month.txs].map((t) => t.date).filter(Boolean);
    if (shared.firstRecord) dates.push(shared.firstRecord);
    return dates.length ? dates.sort()[0] : null;
  }, [shared.firstRecord, shared.history, month.txs]);

  // 🏆 무지출 최장 기록: 최근 120일로 계산하고, 더 긴 기록이 나오면 서버에 저장 (두 사람 공유)
  const windowStart = useMemo(() => todayStr(new Date(now.getTime() - HISTORY_DAYS * 86400000)), [now]);
  const localBest = useMemo(() => {
    if (!shared.historyLoaded || !shared.firstRecordLoaded) return null;
    // feedTxs(최근 30일 실시간)도 넣어요: 다른 달을 보고 있으면 month.txs에 이번 달 새 지출이 없어서
    // 무지출이 길어진 것처럼 잘못 계산 → '최장 기록 경신'이 엉뚱하게 터지는 걸 막아요
    const all = [...new Map([...shared.history, ...feedTxs, ...month.prevTxs, ...month.txs].map((t) => [t.id, t])).values()].filter(isHousehold);
    return longestStreak(spentByDate(all), noSpendStart, windowStart, todayStr(now));
  }, [shared.historyLoaded, shared.firstRecordLoaded, shared.history, feedTxs, month.prevTxs, month.txs, noSpendStart, windowStart, now]);
  const best = pickBest(shared.noSpendBest, localBest, windowStart);
  useEffect(() => {
    if (!localBest || !best) return;
    const stored = shared.noSpendBest;
    if (stored && stored.days === best.days && stored.from === best.from && stored.to === best.to) return;
    // 서버 답을 받기 전(폰 사본만 볼 때)엔 상대가 쓴 기록이 빠져 있을 수 있어서 기다려요
    if (shared.historyFromCache) return;
    // 방금 지우거나 고쳐서 늘어난 기록은 저장만 하고 축하는 안 해요 (v3.1.118)
    const isNewRecord = !!stored && best.days > stored.days && !noSpendRecordQuiet();
    const save = () => saveNoSpendBest(best)
      .then(() => { if (isNewRecord) { confetti(); toast(`🏆 무지출 최장 기록 경신! ${best.days}일 연속`); } })
      .catch((err) => console.warn("최장 기록 저장 참고:", err));
    if (!isNewRecord) { save(); return; }
    // 며칠 만에 앱으로 돌아온 순간엔 그사이 상대 기록이 아직 안 와서 길어 보여요 → 5초 동안 그대로일 때만 (v3.2.150)
    const t = window.setTimeout(save, 5000);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [localBest?.days, localBest?.from, localBest?.to, best?.days, best?.from, best?.to, shared.noSpendBest, shared.historyFromCache]);

  return { noSpendStart, best };
}
