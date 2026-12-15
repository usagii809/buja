// 🌱 홈 카드: 무지출 챌린지 · 💪 운동 기록 · 🍺 술 기록 (12/15 태형: 운동 · 술은 챌린지가 아니라 기록)
// 고른 탭은 계정에 저장돼서 폰 · 웹이 같아요 (사람마다 따로)
import { useRef, useState, type ComponentProps } from "react";
import { saveHabits } from "../../data/db";
import { todayStr, type PeriodInfo } from "../../lib/dates";
import { offlineBlocked } from "../../lib/online";
import { setPref, usePref } from "../../lib/prefs";
import type { Profile } from "../../lib/types";
import { Card, Segmented } from "../../ui/controls";
import { useFeedback } from "../../ui/feedback";
import { NoSpendCard } from "./NoSpendCard";
import { countInMonth, drinkMarkOf, setDrinkMark, readHabits, toggleDate, type HabitKind } from "./habits";

type Tab = "spend" | HabitKind;
const TABS: [Tab, string][] = [["spend", "무지출"], ["exercise", "운동"], ["drink", "금주"]];

export function ChallengeCard({ uid, profiles, ...spend }: ComponentProps<typeof NoSpendCard> & { uid: string; profiles: Profile[] }) {
  const saved = usePref("challengeTab");
  const tab: Tab = saved === "exercise" || saved === "drink" ? saved : "spend";
  const tabs = <Segmented<Tab> options={TABS} value={tab} onChange={(v) => setPref("challengeTab", v)} />;
  if (tab === "spend") return <NoSpendCard {...spend} tabs={tabs} />;
  if (spend.period.state === "future") return null;
  return <HabitCard kind={tab} period={spend.period} now={spend.now} uid={uid} profiles={profiles} tabs={tabs} />;
}

const md = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일`;

function HabitCard({ kind, period, now, uid, profiles, tabs }: {
  kind: HabitKind; period: PeriodInfo; now: Date; uid: string; profiles: Profile[]; tabs: React.ReactNode;
}) {
  const { toast, choose } = useFeedback();
  const today = todayStr(now);
  const me = profiles.find((p) => p.uid === uid);
  const partner = profiles.find((p) => p.uid !== uid && p.name);
  const server = readHabits(me?.habits);
  // 누르자마자 화면에 (저장은 뒤에서) · 서버 값이 바뀌면 그걸로
  const serverKey = JSON.stringify(server);
  const [local, setLocal] = useState<{ h: typeof server; base: string } | null>(null);
  const mine = local && local.base === serverKey ? local.h : server;
  const mineRef = useRef(mine);
  mineRef.current = mine;

  // 저장: 화면에 먼저 보이고 뒤에서 저장 (merge라 다른 기록은 그대로)
  const save = async (next: typeof mine) => {
    setLocal({ h: next, base: serverKey });
    try {
      await saveHabits(uid, kind === "exercise" ? { exercise: next.exercise } : { drink: next.drink, sober: next.sober });
    } catch (err) {
      console.error("기록 저장 오류:", err);
      setLocal(null);
      toast("저장하지 못했어요. 다시 시도해 주세요");
    }
  };
  const tap = async (ds: string) => {
    if (offlineBlocked()) return;
    const title = `${md(ds)} (${"일월화수목금토"[new Date(`${ds}T00:00:00`).getDay()]})`;
    if (kind === "exercise") {
      // 💪 운동도 골라서: 잘못 눌러도 바로 바뀌지 않게 (12/15 태형)
      const did = mine.exercise.includes(ds);
      const pick = await choose({
        title,
        message: did ? "지금: 💪 운동한 날" : "아직 기록이 없어요",
        choices: [
          { key: "did", label: `💪 운동했어요${did ? " ✓" : ""}`, ...(did ? { tone: "primary" as const } : {}) },
          ...(did ? [{ key: "clear", label: "기록 지우기" }] : [])
        ]
      });
      if (!pick || (pick === "did") === did) return;
      return save({ ...mineRef.current, exercise: toggleDate(mineRef.current.exercise, ds) });
    }
    // 🍺 술은 골라서: 잘못 눌러도 바로 바뀌지 않게 (12/15 태형)
    const cur = drinkMarkOf(mine, ds);
    const pick = await choose({
      title,
      message: cur === "sober" ? "지금: 🍵 안 마신 날" : cur === "drink" ? "지금: 🍺 마신 날" : "아직 기록이 없어요",
      choices: [
        { key: "sober", label: `🍵 안 마셨어요${cur === "sober" ? " ✓" : ""}`, ...(cur === "sober" ? { tone: "primary" as const } : {}) },
        { key: "drink", label: `🍺 마셨어요${cur === "drink" ? " ✓" : ""}`, ...(cur === "drink" ? { tone: "primary" as const } : {}) },
        ...(cur ? [{ key: "clear", label: "기록 지우기" }] : [])
      ]
    });
    if (!pick) return;
    const mark = pick === "clear" ? null : (pick as "sober" | "drink");
    if (mark === cur) return;
    // 고르는 사이 서버 값이 바뀌었을 수 있어서 지금 값 기준으로
    await save({ ...mineRef.current, ...setDrinkMark(mineRef.current, ds, mark) });
  };

  // 이 달 며칠 (오늘까지)
  const n = (days: string[]) => countInMonth(days, period, today);
  const countLabel = kind === "exercise" ? `${period.m}월 운동 ${n(mine.exercise)}일` : `🍵 ${n(mine.sober)}일 · 🍺 ${n(mine.drink)}일`;
  const todayMark = kind === "exercise" ? (mine.exercise.includes(today) ? "on" : null) : drinkMarkOf(mine, today);
  const msg = period.state !== "current"
    ? (kind === "exercise" ? `${period.m}월 운동 기록` : `${period.m}월 술 기록`)
    : kind === "exercise" ? (todayMark ? "오늘 운동했어요 💪" : "운동한 날을 눌러서 기록해요")
    : todayMark === "sober" ? "오늘은 안 마셨어요 🍵" : todayMark === "drink" ? "오늘은 마셨어요 🍺" : "마신 날 · 안 마신 날을 눌러서 기록해요";
  // 상대 이 달 기록 (있을 때만 한 줄)
  const theirs = partner ? readHabits(partner.habits) : null;
  const theirLine = !theirs ? null
    : kind === "exercise" ? (theirs.exercise.length ? `${period.m}월 운동 ${n(theirs.exercise)}일` : null)
    : (theirs.drink.length || theirs.sober.length ? `${period.m}월 🍵 ${n(theirs.sober)}일 · 🍺 ${n(theirs.drink)}일` : null);

  const firstDow = new Date(period.y, period.m - 1, 1).getDay();
  const days = Array.from({ length: period.dim }, (_, i) => i + 1);

  return (
    <Card>
      <div className="flex items-center justify-between gap-2">
        {tabs}
        <span className="habit-count text-sm font-bold text-toss-text num whitespace-nowrap">{countLabel}</span>
      </div>
      <p className="habit-msg text-sm font-semibold text-toss-text mt-2">{msg}</p>
      {theirLine && partner?.name && <p className="text-xs text-toss-sub mt-1 num">{partner.name}: {theirLine}</p>}

      <div className="grid grid-cols-7 gap-1 text-center text-xs font-medium text-toss-sub mb-1 mt-3">
        <span className="text-toss-red">일</span><span>월</span><span>화</span><span>수</span><span>목</span><span>금</span><span className="text-toss-blue">토</span>
      </div>
      <div className="grid grid-cols-7 gap-1">
        {Array.from({ length: firstDow }, (_, i) => <div key={`b${i}`} />)}
        {days.map((d) => {
          const ds = `${period.key}-${String(d).padStart(2, "0")}`;
          const future = ds > today;
          const mark = kind === "exercise" ? (mine.exercise.includes(ds) ? "on" : null) : drinkMarkOf(mine, ds);
          const emoji = mark === "on" ? "💪" : mark === "sober" ? "🍵" : mark === "drink" ? "🍺" : "";
          const bg = mark === "on" || mark === "sober" ? "bg-green-50" : mark === "drink" ? "bg-amber-50" : future ? "bg-transparent" : "bg-toss-bg/70";
          const state = kind === "exercise" ? (mark ? "운동함" : "기록 없음") : mark === "sober" ? "안 마심" : mark === "drink" ? "마심" : "기록 없음";
          return (
            <button type="button" key={d} disabled={future} onClick={() => tap(ds)} data-mark={mark ?? ""}
              aria-label={`${md(ds)} ${state}`}
              className={`habit-day aspect-square rounded-xl active:scale-95 transition disabled:active:scale-100 flex flex-col items-center justify-center gap-0.5 ${bg} ${ds === today ? "ring-2 ring-toss-blue" : ""}`}>
              <span className={`text-[11px] num leading-none ${future ? "text-toss-muted" : "text-toss-sub"}`}>{d}</span>
              {emoji && <span className="text-base leading-none">{emoji}</span>}
            </button>
          );
        })}
      </div>

      <p className="text-xs text-toss-sub mt-3 leading-relaxed">
        {kind === "exercise"
          ? "날짜를 눌러서 💪 운동한 날을 기록하거나 지워요 · 각자 따로 기록돼요"
          : "날짜를 눌러서 🍵 안 마신 날 · 🍺 마신 날을 골라요 · 각자 따로 기록돼요"}
      </p>
    </Card>
  );
}
