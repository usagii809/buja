// 📈 분석 › 흐름: 항목마다 작은 꺾은선 → 누르면 크게 (이 달에 쌓이는 돈 vs 지난달 · 달별 흐름)
// 항목마다 금액대가 달라서 한 그래프에 겹치지 않고 눈금을 따로 써요 (v3.2.158 · 12/26 태형)
import { useMemo, useState } from "react";
import { categoryColor, CATEGORY_MAP } from "../../lib/categories";
import { daysInMonth, shiftMonth, type PeriodInfo } from "../../lib/dates";
import { compactKRW, formatKRW, formatShort } from "../../lib/format";
import type { ListTarget, Transaction } from "../../lib/types";
import { Card } from "../../ui/controls";
import { Skeleton } from "../../ui/Loading";
import { Sheet } from "../../ui/Sheet";
import { catAverage, catMonths, cumulative, inCatMonth, lastDayOf, niceMax, partialMonthOf, SHEET_MONTHS, TILE_MONTHS, trendCategories, type CatMonth } from "./category";

export interface CatTrendData {
  period: PeriodInfo;
  /** 보고 있는 달 기록 */
  txs: Transaction[];
  /** 보고 있는 달 이전 최대 11개월 */
  recentTxs: Transaction[];
  /** 이 달보다 앞선 달은 아직 받는 중 */
  pendingBefore?: string | null;
  /** 오늘 (YYYY-MM-DD) */
  today: string;
  /** 가계부 첫 기록 날짜 */
  firstRecord: string | null;
  /** 카테고리가 바뀌면 다시 계산 */
  version: number;
}

type P = { x: number; y: number };
const path = (pts: P[]) => pts.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
const won = (n: number) => (n < 0 ? `-${compactKRW(-n)}` : compactKRW(n));

/** 달별 꺾은선: 다 기록한 달끼리는 실선, 중간부터 기록한 달 · 안 끝난 달로 이어지는 곳은 점선 */
function MonthLine({ list, pts, color, width }: { list: CatMonth[]; pts: P[]; color: string; width: number }) {
  return <>{pts.slice(1).map((p, i) => {
    const whole = list[i].state === "done" && list[i + 1].state === "done";
    return <path key={list[i + 1].ym} d={path([pts[i], p])} fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeDasharray={whole ? undefined : "3 4"} />;
  })}</>;
}

/** 분석 › 흐름의 카드: 항목마다 작은 꺾은선 */
export function CategoryTrendCard({ onOpen, ...d }: CatTrendData & { onOpen: (key: string) => void }) {
  const { period, txs, recentTxs, pendingBefore, today, firstRecord, version } = d;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const map = useMemo(() => catMonths(period.key, TILE_MONTHS, recentTxs, txs, today.slice(0, 7), firstRecord), [period.key, recentTxs, txs, today, firstRecord, version]);
  const cats = trendCategories(map);
  if (period.state === "future" || !cats.length) return null;
  const loading = !!pendingBefore && shiftMonth(period.key, 1 - TILE_MONTHS) < pendingBefore;
  return (
    <Card className="cat-trend">
      <h2 className="text-base font-bold text-toss-text mb-3">항목별 흐름</h2>
      <div className="grid grid-cols-2 gap-2.5">
        {cats.map((c) => {
          const list = map.get(c.key)!;
          const cur = list[list.length - 1];
          return (
            <button key={c.key} type="button" data-cat-trend={c.key} onClick={() => onOpen(c.key)}
              aria-label={`${c.label} 흐름 · ${cur.m}월 ${formatKRW(cur.total)}`}
              className="min-w-0 rounded-2xl bg-toss-bg p-3 text-left active:scale-[0.98] transition">
              <span className="block text-xs text-toss-sub truncate">{c.short || c.label} ›</span>
              <span className="cat-trend-amount block text-sm font-bold num text-toss-text mt-0.5 whitespace-nowrap">{formatKRW(cur.total)}</span>
              {loading ? <Skeleton className="h-10 mt-2 rounded-lg" /> : <Spark list={list} color={categoryColor(c.key)} />}
              <span className="flex justify-between text-[11px] leading-none text-toss-sub mt-1">
                <span>{list.length > 1 && !loading ? `${list[0].m}월` : ""}</span><span>{cur.m}월</span>
              </span>
            </button>
          );
        })}
      </div>
    </Card>
  );
}

function Spark({ list, color }: { list: CatMonth[]; color: string }) {
  const W = 140, H = 40, pad = 5;
  const max = Math.max(1, ...list.map((x) => x.total)), min = Math.min(0, ...list.map((x) => x.total));
  const pts = list.map((x, i) => ({
    x: list.length === 1 ? W - pad : pad + (i / (list.length - 1)) * (W - pad * 2),
    y: pad + ((max - x.total) / (max - min)) * (H - pad * 2)
  }));
  const end = pts[pts.length - 1];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto mt-2 block" aria-hidden="true">
      <MonthLine list={list} pts={pts} color={color} width={2.2} />
      <circle cx={end.x} cy={end.y} r={3.6} fill={color} />
    </svg>
  );
}

// ── 큰 화면 ──
const W = 320, H = 170, PAD = { l: 38, r: 10, t: 10, b: 22 };
const PW = W - PAD.l - PAD.r, PH = H - PAD.t - PAD.b;
const GRAY = "rgb(var(--toss-sub))";

/** 눈금 · 가로줄 · 누르는 칸 (n칸 중 하나 고르기) */
function Plot({ max, min, n, center, onPick, label, name, children }: {
  max: number; min: number; n: number; center?: boolean; onPick: (i: number) => void; label: string; name: string;
  children: (x: (i: number) => number, y: (v: number) => number) => React.ReactNode;
}) {
  const x = (i: number) => center ? PAD.l + ((i + 0.5) / n) * PW : PAD.l + (n === 1 ? PW / 2 : (i / (n - 1)) * PW);
  const y = (v: number) => PAD.t + ((max - v) / (max - min)) * PH;
  const tap = (e: React.MouseEvent<SVGRectElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    if (!r.width) return;
    const ratio = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    onPick(center ? Math.min(n - 1, Math.floor(ratio * n)) : Math.round(ratio * (n - 1)));
  };
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto select-none block" role="img" aria-label={label} data-plot={name}>
      {[max, max / 2, 0].map((v) => (
        <g key={v}>
          <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} stroke="rgb(var(--toss-border))" strokeWidth={v ? 0.6 : 1} strokeDasharray={v ? "2 3" : undefined} />
          <text x={PAD.l - 5} y={y(v) + 3.5} textAnchor="end" fontSize={10} fill={GRAY} className="num">{won(v)}</text>
        </g>
      ))}
      {children(x, y)}
      <rect x={PAD.l} y={PAD.t} width={PW} height={PH} fill="transparent" className="plot-hit cursor-pointer" onClick={tap} />
    </svg>
  );
}

export function CategoryTrendSheet({ catKey, prevTxs, realFrom, onOpenList, onGoMonth, onClose, ...d }: CatTrendData & {
  catKey: string;
  /** 지난달 기록 (진짜 기록) */
  prevTxs: Transaction[];
  /** 이 달부터는 기록이 하나하나 있어요 (그 전은 달 요약이라 그 달 내역 탭으로) */
  realFrom: string;
  onOpenList: (t: ListTarget) => void; onGoMonth: (ym: string) => void; onClose: () => void;
}) {
  const cat = CATEGORY_MAP[catKey];
  return (
    <Sheet title={cat?.label ?? "항목별 흐름"} onClose={onClose}>
      <div className="cat-trend-sheet space-y-6 pb-6">
        <MonthPace key={`p${d.period.key}`} catKey={catKey} prevTxs={prevTxs} onOpenList={onOpenList} {...d} />
        <Monthly key={`m${d.period.key}`} catKey={catKey} prevTxs={prevTxs} realFrom={realFrom} onOpenList={onOpenList} onGoMonth={onGoMonth} {...d} />
      </div>
    </Sheet>
  );
}

const listTarget = (key: string, ym: string, pool: Transaction[], toDay?: number): ListTarget => {
  const m = Number(ym.slice(5));
  const mine = inCatMonth(key, ym);
  const pick = (t: Transaction) => mine(t) && (!toDay || Number(t.date.slice(8, 10)) <= toDay);
  return { title: CATEGORY_MAP[key]?.label ?? key, subtitle: toDay ? `${m}월 1~${toDay}일` : `${m}월`, txs: pool.filter(pick), pick };
};

/** 1) 한 달 안에서 쌓이는 돈: 이 달(색) vs 지난달(회색 점선) */
function MonthPace({ catKey, period, txs, prevTxs, firstRecord, onOpenList }: CatTrendData & { catKey: string; prevTxs: Transaction[]; onOpenList: (t: ListTarget) => void }) {
  const color = categoryColor(catKey);
  const ym = period.key, prevYm = shiftMonth(ym, -1);
  const prevDim = daysInMonth(prevYm), pm = Number(prevYm.slice(5));
  const n = Math.max(period.dim, prevDim);
  const endDay = Math.min(period.dim, Math.max(period.day, lastDayOf(txs, catKey, ym)));
  // 지난달이 중간부터 기록한 달이면 그날부터만 그리고, 비교 문구 대신 안내
  const partial = partialMonthOf(firstRecord) === prevYm;
  const hasPrev = prevTxs.length > 0 && (!firstRecord || firstRecord.slice(0, 7) <= prevYm);
  const from = partial ? Number(firstRecord!.slice(8, 10)) : 1;
  const cur = useMemo(() => cumulative(txs, catKey, ym, endDay), [txs, catKey, ym, endDay]);
  const prev = useMemo(() => (hasPrev ? cumulative(prevTxs, catKey, prevYm, prevDim, from) : []), [hasPrev, prevTxs, catKey, prevYm, prevDim, from]);
  const prevAt = (day: number) => (day < from || !prev.length ? null : prev[Math.min(day, prevDim) - from]);

  const [picked, setPicked] = useState<number | null>(null);
  const day = Math.min(picked ?? endDay, n);
  const curAt = day <= endDay ? cur[day - 1] : null;
  const total = cur[cur.length - 1] || 0;
  const all = [...cur, ...prev];
  const max = niceMax(Math.max(...all, 0)), min = Math.min(0, ...all);
  // 끝난 달은 한 달끼리, 진행 중인 달은 같은 날짜까지
  const whole = endDay >= period.dim;
  const base = whole ? prev[prev.length - 1] ?? null : prevAt(endDay);
  const span = whole ? `${pm}월` : `${pm}월 1~${Math.min(endDay, prevDim)}일`;
  const diff = base === null ? 0 : total - base;
  const ticks = [1, 10, 20, n];
  return (
    <section>
      <button type="button" onClick={() => onOpenList(listTarget(catKey, ym, txs))} className="cat-total block text-left active:opacity-60">
        <span className="text-xs text-toss-sub">{whole ? `${period.m}월` : `${period.m}월 1~${endDay}일`}</span>
        <span className="block text-2xl font-bold num text-toss-text leading-tight">{formatKRW(total)} <span className="text-toss-sub text-lg">›</span></span>
      </button>
      {hasPrev && partial && <p className="cat-partial text-xs font-semibold text-toss-amber mt-1">⚠️ {pm}월은 {from}일부터 기록했어요</p>}
      {hasPrev && !partial && base !== null && (
        <p className={`cat-diff text-sm font-bold mt-1 ${diff > 0 ? "text-toss-red" : diff < 0 ? "text-toss-green" : "text-toss-sub"}`}>
          {base === 0 && total === 0 ? `${span}에도 안 썼어요` : diff === 0 ? `${span}과 똑같이 썼어요` : `${span}보다 ${formatShort(Math.abs(diff))} ${diff > 0 ? "더" : "덜"} 썼어요`}
        </p>
      )}
      <div className="flex items-center gap-3 text-xs text-toss-sub mt-3 mb-1">
        <Legend color={color} label={`${period.m}월`} />
        {prev.length > 0 && <Legend color={GRAY} label={`${pm}월`} dashed />}
      </div>
      <Plot name="pace" n={n} max={max} min={min} onPick={(i) => setPicked(i + 1)} label={`${period.m}월에 쌓인 돈 ${formatKRW(total)}${prev.length ? ` · ${pm}월 ${formatKRW(prev[prev.length - 1])}` : ""}`}>
        {(x, y) => {
          const cp = cur.map((v, i) => ({ x: x(i), y: y(v) }));
          const pp = prev.map((v, i) => ({ x: x(i + from - 1), y: y(v) }));
          const pv = prevAt(day);
          return <>
            {ticks.map((t) => <text key={t} x={x(t - 1)} y={H - 6} textAnchor={t === 1 ? "start" : t === n ? "end" : "middle"} fontSize={11} fill={GRAY} className="num">{t}일</text>)}
            <line x1={x(day - 1)} x2={x(day - 1)} y1={PAD.t} y2={PAD.t + PH} stroke={GRAY} strokeOpacity={0.35} strokeDasharray="3 3" />
            {pp.length > 0 && <path data-line="prev" d={path(pp)} fill="none" stroke={GRAY} strokeWidth={2} strokeOpacity={0.7} strokeDasharray="2 4" strokeLinecap="round" strokeLinejoin="round" />}
            <path data-line="cur" d={path(cp)} fill="none" stroke={color} strokeWidth={2.8} strokeLinecap="round" strokeLinejoin="round" />
            {pv !== null && <circle cx={x(day - 1)} cy={y(pv)} r={3.6} fill={GRAY} stroke="rgb(var(--toss-card))" strokeWidth={1.5} />}
            {curAt !== null && <circle cx={x(day - 1)} cy={y(curAt)} r={5} fill={color} stroke="rgb(var(--toss-card))" strokeWidth={2} />}
          </>;
        }}
      </Plot>
      <p className="pace-readout text-xs text-toss-sub mt-2 num" aria-live="polite">
        <b className="text-toss-text">{day}일까지</b>
        {curAt !== null && <> {period.m}월 <b className="text-toss-text">{formatKRW(curAt)}</b></>}
        {prevAt(day) !== null && <>{curAt !== null ? " · " : " "}{pm}월 {formatKRW(prevAt(day)!)}</>}
      </p>
    </section>
  );
}

function Legend({ color, label, dashed }: { color: string; label: string; dashed?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <svg width="20" height="6" aria-hidden="true"><line x1="1" x2="19" y1="3" y2="3" stroke={color} strokeWidth={2.5} strokeLinecap="round" strokeDasharray={dashed ? "2 4" : undefined} /></svg>
      {label}
    </span>
  );
}

/** 2) 달별: 매일 쓰는 항목은 꺾은선, 가끔 크게 쓰는 항목(의류 · 경조사비 …)은 막대 */
function Monthly({ catKey, period, txs, recentTxs, prevTxs, pendingBefore, today, firstRecord, version, realFrom, onOpenList, onGoMonth }: CatTrendData & {
  catKey: string; prevTxs: Transaction[]; realFrom: string; onOpenList: (t: ListTarget) => void; onGoMonth: (ym: string) => void;
}) {
  const color = categoryColor(catKey);
  const ym = period.key;
  const list = useMemo(() => catMonths(ym, SHEET_MONTHS, recentTxs, txs, today.slice(0, 7), firstRecord).get(catKey) || [],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ym, recentTxs, txs, today, firstRecord, catKey, version]);
  const [picked, setPicked] = useState<string | null>(null);
  if (pendingBefore && shiftMonth(ym, 1 - SHEET_MONTHS) < pendingBefore) return <Skeleton className="h-44 rounded-2xl" />;
  if (list.length < 2) return null; // 한 달뿐이면 위 그래프로 충분해요
  const line = !!CATEGORY_MAP[catKey]?.paced;
  const avg = catAverage(list);
  const n = list.length;
  const sel = list.find((x) => x.ym === picked) || list[n - 1];
  const max = niceMax(Math.max(...list.map((x) => x.total), avg || 0)), min = Math.min(0, ...list.map((x) => x.total));
  const real = sel.ym === ym || sel.ym === shiftMonth(ym, -1) || sel.ym >= realFrom;
  const open = () => real
    ? onOpenList(listTarget(catKey, sel.ym, sel.ym === ym ? txs : sel.ym === shiftMonth(ym, -1) ? prevTxs : recentTxs))
    : onGoMonth(sel.ym);
  return (
    <section className="cat-monthly pt-5 border-t border-toss-border">
      <div className="flex items-center justify-between gap-2 min-h-9 mb-2">
        <div className="flex items-baseline gap-2 min-w-0">
          <h3 className="text-sm font-bold text-toss-text">달별</h3>
          {avg !== null && <span className="cat-avg text-xs text-toss-sub num">월 평균 <b className="text-toss-text">{formatShort(avg)}</b></span>}
        </div>
        {sel.total !== 0 && (
          <button type="button" onClick={open} className="monthly-open shrink-0 px-3 py-2 rounded-xl bg-toss-blue/10 text-[13px] font-bold text-toss-blue num active:scale-95 transition">
            {sel.m}월 {real ? "내역 보기 ›" : "내역 →"}
          </button>
        )}
      </div>
      <Plot name="monthly" n={n} center max={max} min={min} onPick={(i) => setPicked(list[i].ym)} label={`달별 ${list.map((x) => `${x.m}월 ${formatKRW(x.total)}`).join(" · ")}`}>
        {(x, y) => {
          const pts = list.map((v, i) => ({ x: x(i), y: y(v.total) }));
          const bw = Math.min(26, (PW / n) * 0.62);
          return <>
            {line
              ? <MonthLine list={list} pts={pts} color={color} width={2.8} />
              : list.map((v, i) => <rect key={v.ym} data-bar={v.ym} x={x(i) - bw / 2} y={Math.min(y(v.total), y(0))} width={bw} height={Math.max(v.total ? 2 : 0, Math.abs(y(0) - y(v.total)))} rx={3} fill={color} fillOpacity={v.ym === sel.ym ? 1 : 0.35} />)}
            {avg !== null && avg > 0 && <line data-avg x1={PAD.l} x2={W - PAD.r} y1={y(avg)} y2={y(avg)} stroke={GRAY} strokeWidth={1.3} strokeDasharray="6 4" />}
            {list.map((v, i) => (
              <g key={v.ym}>
                {line && <circle data-dot={v.ym} cx={pts[i].x} cy={pts[i].y} r={v.ym === sel.ym ? 5 : 3.4} fill={v.state === "done" ? color : "rgb(var(--toss-card))"} stroke={v.state === "done" ? "rgb(var(--toss-card))" : color} strokeWidth={2} />}
                <text x={x(i)} y={H - 6} textAnchor="middle" fontSize={n > 9 ? 9.5 : 11} fontWeight={v.ym === sel.ym ? 700 : 400} fill={v.ym === sel.ym ? "rgb(var(--toss-text))" : GRAY} className="num">{v.m}월</text>
              </g>
            ))}
          </>;
        }}
      </Plot>
      <p className="monthly-readout mt-2 text-xs text-toss-sub num" aria-live="polite">
        <b className="text-toss-text">{sel.ym.slice(0, 4) !== ym.slice(0, 4) ? `${sel.ym.slice(0, 4)}년 ` : ""}{sel.m}월</b> {formatKRW(sel.total)}
        {sel.state === "done" && avg !== null && sel.total !== avg && ` · 평균보다 ${formatShort(Math.abs(sel.total - avg))} ${sel.total > avg ? "많이" : "적게"}`}
        {sel.state === "partial" && ` · ${Number(firstRecord!.slice(8, 10))}일부터 기록`}
        {sel.state === "live" && " · 진행 중"}
      </p>
    </section>
  );
}
