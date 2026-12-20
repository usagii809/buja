import { useEffect, useMemo, useState } from "react";
import { localFirst, saveRank } from "../../data/db";
import { offlineBlocked } from "../../lib/online";
import { Card, Segmented } from "../../ui/controls";
import { HelpButton, HelpNote, useHelp } from "../../ui/Help";
import { useFeedback } from "../../ui/feedback";
import {
  buildRankSeries, currentRank, levelChange, levelOf, RANK_MAX, RANK_MIN, RANK_WHO, RANK_WHOS, stepRank,
  type RankPoint, type Ranks, type RankWho
} from "./calc";

interface Props {
  ranks: Ranks;
  loaded: boolean;
  /** 오늘 (YYYY-MM-DD) */
  today: string;
}

type Span = "7" | "30" | "all";
const LINE: Record<RankWho, string> = { groom: "rgb(var(--toss-blue))", wife: "#ec4899" };

/** 🏆 나 탭 맨 위: 태형은 몇 등 신랑감 · 경은은 주부 몇 단 + 날짜별 꺾은선 그래프 */
export function RankCard({ ranks, loaded, today }: Props) {
  const { toast } = useFeedback();
  const [help, toggleHelp] = useHelp();
  const [who, setWho] = useState<RankWho>("groom");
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

  const step = async (w: RankWho, dir: "up" | "down") => {
    if (!loaded || offlineBlocked()) return;
    const cur = valueOf(w);
    const next = stepRank(w, cur, dir);
    if (next === cur) return;
    setOpt((o) => ({ ...o, [w]: next }));
    try {
      await localFirst(saveRank(w, today, next));
    } catch (err) {
      console.error("등수 저장 오류:", err);
      setOpt((o) => { const n = { ...o }; delete n[w]; return n; });
      toast("저장하지 못했어요. 다시 해주세요");
    }
  };

  return (
    <Card className="rank-card">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-toss-text">🏆 우리 등수</h2>
        <HelpButton open={help} onClick={toggleHelp} />
      </div>
      {help && (
        <HelpNote onClose={toggleHelp} className="mt-2.5">
          <p>서로 잘한 일이 있으면 ▲로 올려주고, 아쉬우면 ▼로 내려요</p>
          <p>신랑감은 1등이 최고 · 9등이 맨 아래, 주부는 9단이 최고 · 1단이 맨 아래예요. 처음엔 맨 아래에서 시작해요</p>
          <p>하루에 여러 번 바꾸면 그날 마지막 값이 남고, 날짜별로 쌓여서 그래프로 보여요</p>
        </HelpNote>
      )}

      <div className="grid grid-cols-2 gap-2.5 mt-3">
        {RANK_WHOS.map((w) => (
          <RankTile key={w} who={w} value={valueOf(w)} change={levelChange(w, ranks[w], today)} pending={opt[w] !== undefined} loaded={loaded} onStep={(d) => step(w, d)} />
        ))}
      </div>

      <div className="mt-4 pt-4 border-t border-toss-border">
        <div className="rank-toggles flex flex-wrap items-center justify-between gap-x-2 gap-y-2 mb-3">
          <Segmented options={RANK_WHOS.map((w) => [w, `${RANK_WHO[w].emoji} ${RANK_WHO[w].person}`] as [RankWho, string])} value={who} onChange={setWho} />
          <Segmented options={[["7", "7일"], ["30", "30일"], ["all", "전체"]]} value={span} onChange={setSpan} />
        </div>
        <RankChart key={`${who}-${span}`} who={who} log={ranks[who]} liveValue={opt[who]} today={today} span={span === "all" ? null : Number(span)} loaded={loaded} />
      </div>
    </Card>
  );
}

function RankTile({ who, value, change, pending, loaded, onStep }: {
  who: RankWho; value: number; change: number; pending: boolean; loaded: boolean; onStep: (d: "up" | "down") => void;
}) {
  const info = RANK_WHO[who];
  const atBest = value === info.best;
  const atWorst = value === info.worst;
  const btn = "flex-1 py-2 rounded-xl text-xs font-bold active:scale-95 transition disabled:opacity-35 disabled:active:scale-100";
  return (
    <div data-rank={who} className="rank-tile rounded-2xl bg-toss-bg p-3.5 text-center">
      <p className="text-xs text-toss-sub">{info.emoji} {info.person}</p>
      <p className="text-xs text-toss-sub mt-2">{info.title}</p>
      <p aria-live="polite" className={`rank-value text-3xl font-bold num leading-tight text-toss-text ${pending ? "opacity-70" : ""}`}>
        {loaded ? info.unit(value) : "–"}
      </p>
      <p className="rank-change h-4 mt-0.5 text-[11px] font-bold num">
        {loaded && change > 0 && <span className="text-toss-green">어제보다 ▲{change}</span>}
        {loaded && change < 0 && <span className="text-toss-red">어제보다 ▼{-change}</span>}
      </p>
      <div className="flex gap-1.5 mt-2.5">
        <button type="button" data-step="up" disabled={!loaded || atBest} onClick={() => onStep("up")}
          aria-label={`${info.person} ${info.title} 올리기`} className={`${btn} bg-toss-blueLight text-toss-blue whitespace-nowrap`}>▲<span className="max-[359px]:hidden"> 올리기</span></button>
        <button type="button" data-step="down" disabled={!loaded || atWorst} onClick={() => onStep("down")}
          aria-label={`${info.person} ${info.title} 내리기`} className={`${btn} bg-white text-toss-sub whitespace-nowrap`}>▼<span className="max-[359px]:hidden"> 내리기</span></button>
      </div>
    </div>
  );
}

// 그래프 크기 (viewBox) · 위쪽이 늘 '좋은 쪽'이에요 (신랑감 1등 · 주부 9단)
const W = 300, H = 176, PAD = { l: 34, r: 10, t: 10, b: 24 };
const PW = W - PAD.l - PAD.r, PH = H - PAD.t - PAD.b;
const yOf = (level: number) => PAD.t + ((RANK_MAX - level) / (RANK_MAX - RANK_MIN)) * PH;
const mdOf = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8))}`;
const DAY = ["일", "월", "화", "수", "목", "금", "토"];
const dayOf = (date: string) => DAY[new Date(`${date}T00:00:00`).getDay()];

function RankChart({ who, log, liveValue, today, span, loaded }: {
  who: RankWho; log: Ranks[RankWho]; liveValue?: number; today: string; span: number | null; loaded: boolean;
}) {
  const info = RANK_WHO[who];
  const color = LINE[who];
  // 방금 누른 값도 오늘 점에 바로 반영
  const points: RankPoint[] = useMemo(() => {
    const pts = buildRankSeries(log, today, span);
    if (liveValue === undefined) return pts;
    return pts.map((p, i) => (i === pts.length - 1 ? { ...p, value: liveValue, changed: p.value !== liveValue || p.changed } : p));
  }, [log, today, span, liveValue]);
  const n = points.length;
  const [picked, setPicked] = useState<number | null>(null);
  const selIdx = picked !== null && picked < n ? picked : n - 1;
  const sel = points[selIdx];
  const xOf = (i: number) => PAD.l + (n === 1 ? PW / 2 : (i / (n - 1)) * PW);

  const drawn = points.map((p, i) => (p.value === null ? null : { x: xOf(i), y: yOf(levelOf(who, p.value)), p, i })).filter((d): d is NonNullable<typeof d> => d !== null);
  const line = drawn.map((d, k) => `${k ? "L" : "M"}${d.x.toFixed(1)} ${d.y.toFixed(1)}`).join(" ");
  const hasAny = drawn.length > 0;

  // 날짜 눈금: 처음 · 가운데 · 마지막
  const ticks = n <= 2 ? [0, n - 1] : [0, Math.round((n - 1) / 2), n - 1];
  const tickAnchor = (i: number) => (i === 0 ? "start" : i === n - 1 ? "end" : "middle");

  const onTap = (e: React.MouseEvent<SVGRectElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    if (!r.width) return;
    const ratio = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    setPicked(n === 1 ? 0 : Math.round(ratio * (n - 1)));
  };

  return (
    <div className="rank-chart" data-rank-chart={who}>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto select-none" role="img" aria-label={`${info.person} ${info.title} 날짜별 변화`}>
        {Array.from({ length: RANK_MAX }, (_, k) => RANK_MAX - k).map((level) => {
          const y = yOf(level);
          const raw = who === "groom" ? RANK_MAX + RANK_MIN - level : level;
          const label = level % 2 === 1 || level === RANK_MAX;
          return (
            <g key={level}>
              <line x1={PAD.l} x2={W - PAD.r} y1={y} y2={y} stroke="rgb(var(--toss-border))" strokeWidth={level === RANK_MAX || level === RANK_MIN ? 1 : 0.6} strokeDasharray={level === RANK_MAX || level === RANK_MIN ? undefined : "2 3"} />
              {label && <text x={PAD.l - 6} y={y + 3.5} textAnchor="end" fontSize={11} fill="rgb(var(--toss-sub))" className="num">{info.unit(raw)}</text>}
            </g>
          );
        })}
        {ticks.map((i) => (
          <text key={i} x={xOf(i)} y={H - 6} textAnchor={tickAnchor(i)} fontSize={11} fill="rgb(var(--toss-sub))" className="num">{mdOf(points[i].date)}</text>
        ))}
        {hasAny && (
          <>
            {sel?.value != null && <line x1={xOf(selIdx)} x2={xOf(selIdx)} y1={PAD.t} y2={PAD.t + PH} stroke={color} strokeOpacity={0.35} strokeWidth={1} strokeDasharray="3 3" />}
            {drawn.length > 1 && <path d={line} fill="none" stroke={color} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />}
            {drawn.filter((d) => d.p.changed || d.i === n - 1).map((d) => (
              <circle key={d.i} cx={d.x} cy={d.y} r={d.i === selIdx ? 5.5 : 3.5} fill={color} stroke="rgb(var(--toss-card))" strokeWidth={d.i === selIdx ? 2 : 1.5} data-point={d.p.date} />
            ))}
            {sel?.value != null && !(sel.changed || selIdx === n - 1) && (
              <circle cx={xOf(selIdx)} cy={yOf(levelOf(who, sel.value))} r={5.5} fill={color} stroke="rgb(var(--toss-card))" strokeWidth={2} />
            )}
          </>
        )}
        {/* 눌러서 그날 고르기 */}
        <rect x={PAD.l} y={PAD.t} width={PW} height={PH} fill="transparent" className="rank-hit cursor-pointer" onClick={onTap} />
      </svg>
      {loaded && !hasAny && <p className="rank-empty text-xs text-toss-muted text-center -mt-1 mb-1">▲ ▼를 누르면 날짜별로 여기에 쌓여요</p>}
      <p className="rank-readout text-xs text-toss-sub mt-2 num">
        <b className="text-toss-text">{mdOf(sel.date)} ({dayOf(sel.date)})</b>{" "}
        {sel.value === null ? "기록 전이에요" : <span style={{ color }} className="font-bold">{info.full(sel.value)}</span>}
        {sel.value !== null && sel.changed && <span className="text-toss-muted"> · 이 날 바뀌었어요</span>}
      </p>
    </div>
  );
}
