import { useEffect, useMemo, useRef, useState } from "react";
import { notify } from "../feed/notify";
import { localFirst, saveRank } from "../../data/db";
import { offlineBlocked } from "../../lib/online";
import { Segmented } from "../../ui/controls";
import { useFeedback } from "../../ui/feedback";
import { Sheet } from "../../ui/Sheet";
import {
  currentRank, levelChange, levelOf, RANK_MAX, RANK_MIN, RANK_WHO, RANK_WHOS, rankRangeStart, seriesFrom, stepRank,
  type RankPoint, type Ranks, type RankWho
} from "./calc";

interface Props {
  ranks: Ranks;
  loaded: boolean;
  /** 오늘 (YYYY-MM-DD) */
  today: string;
}

type Span = "7" | "30" | "all";
// 겹쳐도 구분되게: 태형 파랑 실선 · 동그라미 / 경은 분홍 점선 · 네모 (12/21 태형)
const LINE: Record<RankWho, string> = { groom: "rgb(var(--toss-blue))", wife: "#ec4899" };

/** 나 탭 › 🏆 우리 등수: 태형 몇 등 신랑감 · 경은 주부 몇 단 + 두 사람 같이 보는 꺾은선 그래프 */
export function RankSheet({ ranks, loaded, today, onClose }: Props & { onClose: () => void }) {
  return (
    <Sheet title="🏆 우리 등수" onClose={onClose}>
      <RankBody ranks={ranks} loaded={loaded} today={today} />
    </Sheet>
  );
}

function RankBody({ ranks, loaded, today }: Props) {
  const { toast } = useFeedback();
  const [span, setSpan] = useState<Span>("all");
  // 방금 누른 값을 서버 답이 오기 전에도 바로 보여줘요 (빠르게 여러 번 눌러도 한 칸씩 가게)
  const [opt, setOpt] = useState<Partial<Record<RankWho, number>>>({});

  const valueOf = (w: RankWho) => opt[w] ?? currentRank(w, ranks[w], today);

  // 서버 값이 따라오면 임시 값은 치워요
  useEffect(() => {
    setOpt((o) => {
      const next = { ...o };
      let changed = false;
      for (const w of RANK_WHOS) {
        if (w in next && currentRank(w, ranks[w], today) === next[w]) { delete next[w]; changed = true; }
      }
      return changed ? next : o;
    });
  }, [ranks, today]);

  // 🔔 연달아 누르면 마지막 결과만 한 번: 5초 쉬거나 창을 닫거나 앱을 내리면 보내요 (원래 값으로 돌아왔으면 안 보내요)
  const changed = useRef<Partial<Record<RankWho, { before: number; after: number }>>>({});
  const timer = useRef<number>();
  const flush = useRef(() => {
    window.clearTimeout(timer.current);
    const list = RANK_WHOS.flatMap((w) => {
      const c = changed.current[w];
      return c && c.before !== c.after ? [{ who: w, ...c }] : [];
    });
    changed.current = {};
    if (list.length) notify.rank(list);
  }).current;
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === "hidden") flush(); };
    document.addEventListener("visibilitychange", onHide);
    return () => { document.removeEventListener("visibilitychange", onHide); flush(); };
  }, [flush]);
  const remember = (w: RankWho, before: number, after: number) => {
    changed.current[w] = { before: changed.current[w]?.before ?? before, after };
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, 5000);
  };

  const step = async (w: RankWho, dir: "up" | "down") => {
    if (!loaded || offlineBlocked()) return;
    const cur = valueOf(w);
    const next = stepRank(w, cur, dir);
    if (next === cur) return;
    setOpt((o) => ({ ...o, [w]: next }));
    remember(w, cur, next); // 누른 순서대로 (저장이 끝난 순서로 적으면 느린 인터넷에서 전 · 후가 뒤섞여 알림이 안 갔어요 · v3.2.180)
    try {
      await localFirst(saveRank(w, today, next));
    } catch (err) {
      const c = changed.current[w];
      if (c && c.after === next) c.after = cur;
      console.error("등수 저장 오류:", err);
      setOpt((o) => { const n = { ...o }; delete n[w]; return n; });
      toast("저장하지 못했어요. 다시 해주세요");
    }
  };

  return (
    <div className="rank-card">
      <div className="grid grid-cols-2 gap-2.5">
        {RANK_WHOS.map((w) => (
          <RankTile key={w} who={w} value={valueOf(w)} change={levelChange(w, ranks[w], today)} pending={opt[w] !== undefined} loaded={loaded} onStep={(d) => step(w, d)} />
        ))}
      </div>

      <div className="mt-5">
        <div className="rank-toggles flex flex-wrap items-center justify-between gap-x-2 gap-y-2 mb-3">
          <div className="rank-legend flex items-center gap-3 text-xs font-bold text-toss-sub">
            <LegendItem who="groom" />
            <LegendItem who="wife" />
          </div>
          <Segmented options={[["7", "7일"], ["30", "30일"], ["all", "전체"]]} value={span} onChange={setSpan} />
        </div>
        <RankChart key={span} ranks={ranks} live={opt} today={today} span={span === "all" ? null : Number(span)} loaded={loaded} />
      </div>
    </div>
  );
}

function LegendItem({ who }: { who: RankWho }) {
  const color = LINE[who];
  return (
    <span className="inline-flex items-center gap-1.5" data-legend={who}>
      <svg width="22" height="10" aria-hidden="true">
        <line x1="1" x2="21" y1="5" y2="5" stroke={color} strokeWidth={2.5} strokeLinecap="round" strokeDasharray={who === "wife" ? "4 3" : undefined} />
        {who === "groom" ? <circle cx="11" cy="5" r="3.2" fill={color} /> : <rect x="8" y="2" width="6" height="6" fill={color} />}
      </svg>
      {RANK_WHO[who].person}
    </span>
  );
}

function RankTile({ who, value, change, pending, loaded, onStep }: {
  who: RankWho; value: number; change: number; pending: boolean; loaded: boolean; onStep: (d: "up" | "down") => void;
}) {
  const info = RANK_WHO[who];
  const atBest = value === info.best;
  const atWorst = value === info.worst;
  const btn = "flex-1 py-2 rounded-xl text-xs font-bold active:scale-95 transition disabled:opacity-35 disabled:active:scale-100 whitespace-nowrap";
  return (
    <div data-rank={who} className="rank-tile rounded-2xl bg-toss-bg p-3.5 text-center">
      <p className="text-xs text-toss-sub">{info.emoji} {info.person}</p>
      <p aria-live="polite" className={`rank-value text-2xl max-[359px]:text-xl font-bold num leading-tight mt-1.5 whitespace-nowrap ${pending ? "opacity-70" : ""}`} style={{ color: LINE[who] }}>
        {loaded ? info.full(value) : "–"}
      </p>
      <p className="rank-change h-4 mt-0.5 text-[11px] font-bold num">
        {loaded && change > 0 && <span className="text-toss-green">어제보다 ▲{change}</span>}
        {loaded && change < 0 && <span className="text-toss-red">어제보다 ▼{-change}</span>}
      </p>
      <div className="flex gap-1.5 mt-2.5">
        <button type="button" data-step="up" disabled={!loaded || atBest} onClick={() => onStep("up")}
          aria-label={`${info.person} ${info.title} 올리기`} className={`${btn} bg-toss-blueLight text-toss-blue`}>▲<span className="max-[359px]:hidden"> 올리기</span></button>
        <button type="button" data-step="down" disabled={!loaded || atWorst} onClick={() => onStep("down")}
          aria-label={`${info.person} ${info.title} 내리기`} className={`${btn} bg-toss-card text-toss-sub`}>▼<span className="max-[359px]:hidden"> 내리기</span></button>
      </div>
    </div>
  );
}

// 그래프 크기 (viewBox) · 위쪽이 늘 '좋은 쪽' (신랑감 1등 · 주부 9단)
const W = 300, H = 176, PAD = { l: 50, r: 10, t: 10, b: 24 };
const PW = W - PAD.l - PAD.r, PH = H - PAD.t - PAD.b;
const yOf = (level: number) => PAD.t + ((RANK_MAX - level) / (RANK_MAX - RANK_MIN)) * PH;
const mdOf = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8))}`;
const DAY = ["일", "월", "화", "수", "목", "금", "토"];
const dayOf = (date: string) => DAY[new Date(`${date}T00:00:00`).getDay()];

function RankChart({ ranks, live, today, span, loaded }: {
  ranks: Ranks; live: Partial<Record<RankWho, number>>; today: string; span: number | null; loaded: boolean;
}) {
  // 두 사람 같은 날짜로 · 방금 누른 값도 오늘 점에 바로
  const series = useMemo(() => {
    const from = rankRangeStart([ranks.groom, ranks.wife], today, span);
    const out = {} as Record<RankWho, RankPoint[]>;
    for (const w of RANK_WHOS) {
      const pts = seriesFrom(ranks[w], from, today);
      const lv = live[w];
      out[w] = lv === undefined ? pts : pts.map((p, i) => (i === pts.length - 1 ? { ...p, value: lv, changed: p.value !== lv || p.changed } : p));
    }
    return out;
  }, [ranks, today, span, live]);
  const dates = series.groom.map((p) => p.date);
  const n = dates.length;
  const [picked, setPicked] = useState<number | null>(null);
  const selIdx = picked !== null && picked < n ? picked : n - 1;
  const xOf = (i: number) => PAD.l + (n === 1 ? PW / 2 : (i / (n - 1)) * PW);

  const drawnOf = (w: RankWho) => series[w]
    .map((p, i) => (p.value === null ? null : { x: xOf(i), y: yOf(levelOf(w, p.value)), p, i }))
    .filter((d): d is NonNullable<typeof d> => d !== null);
  const hasAny = RANK_WHOS.some((w) => drawnOf(w).length > 0);

  const ticks = n <= 2 ? [0, n - 1] : [0, Math.round((n - 1) / 2), n - 1];
  const tickAnchor = (i: number) => (i === 0 ? "start" : i === n - 1 ? "end" : "middle");

  const onTap = (e: React.MouseEvent<SVGRectElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    if (!r.width) return;
    const ratio = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    setPicked(n === 1 ? 0 : Math.round(ratio * (n - 1)));
  };

  // 점: 바뀐 날 · 오늘 · 고른 날. 태형 동그라미 · 경은 네모
  const marker = (w: RankWho, x: number, y: number, big: boolean, key: string, date?: string) => {
    const color = LINE[w];
    const stroke = { stroke: "rgb(var(--toss-card))", strokeWidth: big ? 2 : 1.5 };
    if (w === "groom") return <circle key={key} cx={x} cy={y} r={big ? 5.5 : 3.8} fill={color} {...stroke} data-point={date} />;
    const s = big ? 9.5 : 6.5;
    return <rect key={key} x={x - s / 2} y={y - s / 2} width={s} height={s} fill={color} {...stroke} data-point={date} />;
  };

  const sel = { groom: series.groom[selIdx], wife: series.wife[selIdx] };

  return (
    <div className="rank-chart" data-rank-chart="both">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto select-none" role="img" aria-label="태형 신랑감 · 경은 주부 날짜별 변화">
        {Array.from({ length: RANK_MAX }, (_, k) => RANK_MAX - k).map((level) => {
          const y = yOf(level);
          const edge = level === RANK_MAX || level === RANK_MIN;
          // 같은 높이 = 신랑감 (10 − 칸)등 · 주부 칸단
          const label = level % 2 === 1 ? `${RANK_WHO.groom.unit(RANK_MAX + RANK_MIN - level)}·${RANK_WHO.wife.unit(level)}` : null;
          return (
            <g key={level}>
              <line x1={PAD.l} x2={W - PAD.r} y1={y} y2={y} stroke="rgb(var(--toss-border))" strokeWidth={edge ? 1 : 0.6} strokeDasharray={edge ? undefined : "2 3"} />
              {label && <text x={PAD.l - 5} y={y + 3.5} textAnchor="end" fontSize={10} fill="rgb(var(--toss-sub))" className="num">{label}</text>}
            </g>
          );
        })}
        {ticks.map((i) => (
          <text key={i} x={xOf(i)} y={H - 6} textAnchor={tickAnchor(i)} fontSize={11} fill="rgb(var(--toss-sub))" className="num">{mdOf(dates[i])}</text>
        ))}
        {hasAny && <line x1={xOf(selIdx)} x2={xOf(selIdx)} y1={PAD.t} y2={PAD.t + PH} stroke="rgb(var(--toss-sub))" strokeOpacity={0.35} strokeWidth={1} strokeDasharray="3 3" />}
        {/* 태형 실선을 먼저 · 경은 점선을 위에: 같은 자리여도 점선 틈으로 파란 선이 보여요 */}
        {RANK_WHOS.map((w) => {
          const drawn = drawnOf(w);
          const d = drawn.map((p, k) => `${k ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
          return drawn.length > 1 ? (
            <path key={w} data-line={w} d={d} fill="none" stroke={LINE[w]} strokeWidth={w === "groom" ? 3 : 2.5} strokeLinejoin="round" strokeLinecap="round"
              strokeDasharray={w === "wife" ? "5 4" : undefined} />
          ) : null;
        })}
        {RANK_WHOS.map((w) => drawnOf(w).filter((d) => d.p.changed || d.i === n - 1 || d.i === selIdx)
          .map((d) => marker(w, d.x, d.y, d.i === selIdx, `${w}-${d.i}`, d.p.changed || d.i === n - 1 ? d.p.date : undefined)))}
        {/* 눌러서 그날 고르기 */}
        <rect x={PAD.l} y={PAD.t} width={PW} height={PH} fill="transparent" className="rank-hit cursor-pointer" onClick={onTap} />
      </svg>
      {loaded && !hasAny && <p className="rank-empty text-xs text-toss-muted text-center -mt-1 mb-1">▲ ▼를 누르면 날짜별로 여기에 쌓여요</p>}
      <p className="rank-readout text-xs text-toss-sub mt-2 num">
        <b className="text-toss-text">{mdOf(dates[selIdx])} ({dayOf(dates[selIdx])})</b>
        {RANK_WHOS.map((w) => (
          <span key={w} data-readout={w}>
            {w === "wife" ? " · " : " "}
            {RANK_WHO[w].person}{" "}
            {sel[w].value === null ? <span className="text-toss-muted">기록 전</span> : <span style={{ color: LINE[w] }} className="font-bold">{RANK_WHO[w].full(sel[w].value)}</span>}
          </span>
        ))}
      </p>
    </div>
  );
}
