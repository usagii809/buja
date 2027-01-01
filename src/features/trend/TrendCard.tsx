import { useMemo, useState } from "react";
import { shiftMonth, type PeriodInfo } from "../../lib/dates";
import { compactKRW, formatKRW, formatShort } from "../../lib/format";
import { setPref, usePref } from "../../lib/prefs";
import type { ListTarget, Transaction } from "../../lib/types";
import { Card, Segmented } from "../../ui/controls";
import { comparablePrev, sumByCategory, sumUsage } from "../budget/calc";
import { averageOf, buildDayBars, buildMonthBars, buildWeekBars, monthToBar, type Bar } from "./calc";
import { Skeleton } from "../../ui/Loading";

interface Props {
  period: PeriodInfo;
  prevTxs: Transaction[];
  /** 보고 있는 달 (YYYY-MM) */
  ym: string;
  /** 보고 있는 달 기록 (회사 돈 뺀 것) */
  txs: Transaction[];
  /** 보고 있는 달 이전 최대 11개월 기록 (회사 돈 뺀 것) */
  recentTxs: Transaction[];
  /** 이 달보다 앞선 달은 아직 받는 중 (반짝이는 막대로) */
  pendingBefore?: string | null;
  /** 오늘 (YYYY-MM-DD) */
  today: string;
  /** 🧾 눌러서 이 달 내역 */
  onOpenList?: (t: ListTarget) => void;
  /** 다른 달은 그 달 내역 탭으로 */
  onGoMonth?: (ym: string) => void;
}

/** 지난달 오늘과 비교 + 일별 · 주별 · 월별 지출 막대 */
export function TrendCard({ period, prevTxs, ym, txs, recentTxs, pendingBefore, today, onOpenList, onGoMonth }: Props) {
  if (period.state === "future") return null;
  const isCurrent = period.state === "current";
  // 🔁 정기 결제가 고정지출인 달이면 지난달도 정기 결제를 빼고 비교해요
  const prevSoFar = sumUsage(sumByCategory(comparablePrev(prevTxs, period.key), isCurrent ? period.day : null));
  // 두 쪽 다 같은 날짜까지: 앞날로 미리 적은 기록은 빼고 견줘요 (v3.2.193 · 1/1 태형)
  const spentSoFar = sumUsage(sumByCategory(txs, isCurrent ? period.day : null));
  const diff = spentSoFar - prevSoFar;
  const hasPrev = prevTxs.length > 0;
  const scope = isCurrent ? "지난달 오늘" : "지난달";

  return (
    <Card>
      <h2 className="text-base font-bold text-toss-text">지출 흐름</h2>

      {/* 1) 지난달 오늘과 비교 */}
      {hasPrev ? (
        <>
          <p className={`text-lg font-bold mt-1 leading-snug ${diff < 0 ? "text-toss-green" : diff > 0 ? "text-toss-red" : "text-toss-text"}`}>
            {diff < 0 ? `${scope}보다 ${formatShort(-diff)} 적게 썼어요 👍` : diff > 0 ? `${scope}보다 ${formatShort(diff)} 많이 썼어요 💸` : `${scope}랑 똑같이 썼어요`}
          </p>
          <div className="mt-3 space-y-2">
            <CompareRow label={isCurrent ? `${period.m}월 오늘까지` : `${period.m}월`} value={spentSoFar} max={Math.max(spentSoFar, prevSoFar, 1)} cls="bg-toss-blue"
              onClick={onOpenList && (() => onOpenList({ title: `${period.m}월 변동지출`, range: { from: 1, to: isCurrent ? period.day : period.dim }, subtitle: isCurrent ? `${period.m}월 1~${period.day}일` : `${period.m}월` }))} />
            <CompareRow label={isCurrent ? `지난달 ${period.day}일까지` : "지난달"} value={prevSoFar} max={Math.max(spentSoFar, prevSoFar, 1)} cls="bg-toss-muted/60"
              onClick={onGoMonth && (() => onGoMonth(shiftMonth(ym, -1)))} />
          </div>
        </>
      ) : (
        <p className="text-sm text-toss-sub mt-1">지난달 기록이 쌓이면 오늘까지 지출을 비교해 드려요</p>
      )}

      {/* 2) 일별 · 주별 · 월별 막대 */}
      <SpendChart ym={ym} txs={txs} recentTxs={recentTxs} pendingBefore={pendingBefore} today={today} onOpenList={onOpenList} onGoMonth={onGoMonth} />
    </Card>
  );
}

function CompareRow({ label, value, max, cls, onClick }: { label: string; value: number; max: number; cls: string; onClick?: () => void }) {
  const Box = onClick ? "button" : "div";
  return (
    <Box {...(onClick ? { type: "button" as const, onClick } : {})} className={`compare-row w-full flex items-center gap-3 text-left ${onClick ? "rounded-lg active:bg-toss-bg transition" : ""}`}>
      <span className="w-24 shrink-0 text-xs text-toss-sub">{label}</span>
      <div className="flex-1 h-3 bg-toss-bg rounded-full overflow-hidden">
        <div className={`h-full rounded-full progress-fill ${cls}`} style={{ width: `${(value / max) * 100}%` }} />
      </div>
      <span className="w-24 shrink-0 text-right text-sm font-bold num text-toss-text">{formatKRW(value)}{onClick && <span className="text-toss-sub"> ›</span>}</span>
    </Box>
  );
}

type Mode = "day" | "week" | "month";

/** 막대 그래프: 일별(그달 날짜) · 주별(그달 주) · 월별(3 · 6 · 12개월). 막대를 누르면 자세히 */
function SpendChart({ ym, txs, recentTxs, pendingBefore, today, onOpenList, onGoMonth }: {
  ym: string; txs: Transaction[]; recentTxs: Transaction[]; pendingBefore?: string | null; today: string;
  onOpenList?: (t: ListTarget) => void; onGoMonth?: (ym: string) => void;
}) {
  // 고른 보기 방식은 계정에 저장 → 폰 · 웹 어디서나 같게
  const savedMode = usePref("trendMode");
  const savedMonths = usePref("trendMonths");
  const mode: Mode = savedMode && ["day", "week", "month"].includes(savedMode) ? savedMode : "month";
  const months = savedMonths && [3, 6, 12].includes(savedMonths) ? savedMonths : 6;
  const [picked, setPicked] = useState<string | null>(null);
  const setMode = (m: Mode) => { setPref("trendMode", m); setPicked(null); };
  const setMonths = (n: number) => { setPref("trendMonths", n); setPicked(null); };

  const bars: Bar[] = useMemo(() => {
    if (mode === "day") return buildDayBars(ym, txs, today);
    if (mode === "week") return buildWeekBars(ym, txs, today);
    return buildMonthBars(ym, months, recentTxs, txs, today.slice(0, 7)).map(monthToBar);
  }, [mode, months, ym, txs, recentTxs, today]);

  // 평균: 끝난 날 · 주 · 달만 (월별은 기록이 있는 달만)
  const avg = useMemo(() => {
    if (mode === "month") return averageOf(bars.map((b) => ({ ym: b.key, m: 0, total: b.total, inProgress: b.inProgress, hasData: b.count > 0 })));
    const done = bars.filter((b) => !b.future && !b.inProgress);
    return done.length ? Math.round(done.reduce((s, b) => s + b.total, 0) / done.length) : null;
  }, [bars, mode]);
  const max = Math.max(1, avg || 0, ...bars.map((b) => b.total));

  // 기본으로 고른 막대: 월별 = 보고 있는 달, 일별·주별 = 오늘(이 달이 아니면 마지막)
  const fallback = mode === "month" ? bars[bars.length - 1] : bars.find((b) => b.inProgress) || [...bars].reverse().find((b) => !b.future) || bars[bars.length - 1];
  const sel = bars.find((b) => b.key === picked) || fallback;
  const dense = bars.length > 7; // 막대가 많으면 금액은 고른 막대만
  const unit = mode === "day" ? "하루" : mode === "week" ? "주" : "월";
  const showLabel = (i: number) => mode !== "day" || i === 0 || (i + 1) % 5 === 0 || i === bars.length - 1;

  return (
    <div className="mt-5 pt-4 border-t border-toss-border">
      <div className="flex items-center justify-between gap-2 mb-3">
        <Segmented options={[["day", "일별"], ["week", "주별"], ["month", "월별"]]} value={mode} onChange={setMode} />
        {mode === "month" && (
          <Segmented options={[["3", "3개월"], ["6", "6개월"], ["12", "1년"]]} value={String(months)} onChange={(v) => setMonths(Number(v))} />
        )}
      </div>
      <div className="flex items-baseline justify-between mb-2">
        <span className="text-sm font-bold text-toss-text">{mode === "month" ? `최근 ${months === 12 ? "1년" : `${months}개월`}` : `${Number(ym.slice(5))}월 ${mode === "day" ? "날짜별" : "주별"}`}</span>
        {avg !== null && <span className="text-xs text-toss-sub num">{unit} 평균 <b className="text-toss-text">{formatShort(avg)}</b></span>}
      </div>
      <div className="relative h-36">
        {avg !== null && avg > 0 && (
          <div className="absolute left-0 right-0 border-t-2 border-dashed border-toss-amber/70 z-10 pointer-events-none" style={{ bottom: `calc((100% - 20px) * ${((avg / max) * 0.78).toFixed(4)} + 20px)` }}>
            <span className="absolute -top-2.5 -left-1 text-[11px] font-bold text-toss-amber bg-white px-1 rounded leading-5">평균</span>
          </div>
        )}
        <div className={`absolute inset-0 flex items-end ${mode === "day" ? "gap-[2px]" : "gap-2"}`}>
          {bars.map((b, i) => {
            const on = b.key === sel.key;
            const has = b.count > 0;
            // 아직 받는 중인 달: 반짝이는 막대 (높이는 들쭉날쭉하게)
            if (mode === "month" && pendingBefore && b.key < pendingBefore) {
              return (
                <div key={b.key} className="flex-1 min-w-0 flex flex-col items-center justify-end h-full" aria-label={`${b.title} 불러오는 중`}>
                  <Skeleton className={`w-full max-w-9 rounded-t-lg ${["h-[38%]", "h-[55%]", "h-[30%]", "h-[47%]"][i % 4]}`} />
                  <span className="block h-5 pt-1.5 text-[11px] leading-none whitespace-nowrap text-toss-sub">{showLabel(i) ? b.label : ""}</span>
                </div>
              );
            }
            return (
              <button key={b.key} type="button" onClick={() => setPicked(b.key)} disabled={b.future}
                aria-label={`${b.title} ${formatKRW(b.total)}`}
                className="flex-1 min-w-0 flex flex-col items-center justify-end h-full">
                {!dense && (
                  <span className={`text-[11px] num mb-1 leading-none ${on ? "font-bold text-toss-blue" : "text-toss-sub"}`}>{has ? compactKRW(b.total) : "-"}</span>
                )}
                <div className={`w-full ${mode === "day" ? "max-w-3 rounded-t" : "max-w-9 rounded-t-lg"} progress-fill ${on ? "bg-toss-blue" : b.future ? "bg-toss-border/60" : "bg-toss-blue/25"} ${b.inProgress && on ? "opacity-70" : ""}`}
                  style={{ height: `calc((100% - 20px) * ${((Math.max(0, b.total) / max) * 0.78).toFixed(4)})`, minHeight: has ? 4 : 2 }} />
                <span className={`block h-5 pt-1.5 text-[11px] leading-none whitespace-nowrap ${on ? "font-bold text-toss-text" : "text-toss-sub"}`}>{showLabel(i) ? b.label : ""}</span>
              </button>
            );
          })}
        </div>
      </div>
      {/* 🧾 고른 막대의 내역: 일별 = 그날 · 주별 = 그 주 · 월별 = 이 달은 내역 창, 다른 달은 그 달 내역 탭 */}
      {(() => {
        if (sel.future || sel.count === 0) return null;
        const open = mode === "day" ? onOpenList && (() => onOpenList({ title: sel.title, date: sel.key }))
          : mode === "week" ? onOpenList && sel.from && (() => onOpenList({ title: `${Number(ym.slice(5))}월 ${sel.label}`, range: { from: sel.from!, to: sel.to! }, subtitle: sel.title }))
          : sel.key === ym ? onOpenList && (() => onOpenList({ title: `${Number(ym.slice(5))}월 변동지출`, range: { from: 1, to: 31 }, subtitle: sel.title }))
          : onGoMonth && (() => onGoMonth(sel.key));
        return open ? (
          <button type="button" onClick={open} className="trend-open float-right mt-2.5 ml-2 px-2.5 py-1 rounded-lg bg-toss-bg text-xs font-bold text-toss-blue active:scale-95 transition">
            {mode === "month" && sel.key !== ym ? "그 달 내역 →" : "내역 보기 ›"}
          </button>
        ) : null;
      })()}
      <p className="text-xs text-toss-sub mt-3 num">
        <b className="text-toss-text">{sel.title}</b>{" "}
        {sel.future ? "아직이에요" : sel.count > 0
          ? <>{formatKRW(sel.total)}{mode !== "month" && ` · ${sel.count}건`}
              {avg ? (sel.inProgress ? ` · 지금까지 평균의 ${Math.round((sel.total / avg) * 100)}%`
                : sel.total <= avg ? ` · 평균보다 ${formatShort(avg - sel.total)} 적게 👏` : ` · 평균보다 ${formatShort(sel.total - avg)} 많이`) : ""}</>
          : mode === "month" ? "기록이 없어요" : "무지출 🌱"}
      </p>
      <p className="text-xs text-toss-muted mt-1 clear-both">막대를 고르고 '내역 보기'를 누르면 그때 쓴 기록이 나와요 · 정기 결제(고정지출)는 뺀 변동지출 기준이에요</p>
    </div>
  );
}
