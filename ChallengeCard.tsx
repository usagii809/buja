// 🌱 홈 챌린지 카드: 무지출 · 💪 운동 · 🍺 금주 (12/15 태형)
// 고른 탭은 계정에 저장돼서 폰 · 웹이 같아요 (사람마다 따로)
import { useState, type ComponentProps } from "react";
import { saveHabits } from "../../data/db";
import { todayStr, type PeriodInfo } from "../../lib/dates";
import { offlineBlocked } from "../../lib/online";
import { setPref, usePref } from "../../lib/prefs";
import type { Profile } from "../../lib/types";
import { Card, Segmented } from "../../ui/controls";
import { useFeedback } from "../../ui/feedback";
import { useOnce } from "../../ui/Sheet";
import { NoSpendCard } from "./NoSpendCard";
import { countInMonth, exerciseStreak, readHabits, soberDaysInMonth, soberStreak, toggleDate, type HabitKind } from "./habits";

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
  const { toast } = useFeedback();
  const today = todayStr(now);
  const me = profiles.find((p) => p.uid === uid);
  const partner = profiles.find((p) => p.uid !== uid && p.name);
  const mine = readHabits(me?.habits);
  // 누르자마자 화면에 (저장은 뒤에서) · 서버 값이 오면 그걸로
  const [local, setLocal] = useState<{ list: string[]; base: string } | null>(null);
  const serverList = kind === "exercise" ? mine.exercise : mine.drink;
  const list = local && local.base === serverList.join() ? local.list : serverList;
  const start = mine.drinkStart;
  const isCurrent = period.state === "current";

  const toggle = useOnce(async (ds: string) => {
    if (offlineBlocked()) return;
    const next = toggleDate(list, ds);
    setLocal({ list: next, base: serverList.join() });
    try {
      await saveHabits(uid, kind === "exercise" ? { exercise: next } : { drink: next });
    } catch (err) {
      console.error("챌린지 저장 오류:", err);
      setLocal(null);
      toast("저장하지 못했어요. 다시 시도해 주세요");
    }
  });
  const begin = useOnce(async () => {
    if (offlineBlocked()) return;
    try { await saveHabits(uid, { drinkStart: today }); toast("오늘부터 금주 시작! 마신 날만 눌러주세요 🍵"); }
    catch { toast("저장하지 못했어요. 다시 시도해 주세요"); }
  });

  // 문구 · 이 달 일수
  let msg: string;
  let count: number;
  let countLabel: string;
  if (kind === "exercise") {
    count = countInMonth(list, period, today);
    countLabel = `${period.m}월 운동 ${count}일`;
    const st = exerciseStreak(list, today);
    if (!isCurrent) msg = count ? `${period.m}월엔 ${count}일 운동했어요 💪` : "이 달엔 운동 기록이 없어요";
    else if (st.untilToday) msg = st.days >= 2 ? `오늘도 운동 완료! ${st.days}일 연속 💪` : "오늘 운동 완료! 💪";
    else if (st.days >= 1) msg = `어제까지 ${st.days}일 연속이에요. 오늘도 해볼까요?`;
    else msg = "운동한 날을 눌러서 표시해요 💪";
  } else {
    count = soberDaysInMonth(list, start, period, today);
    countLabel = `${period.m}월 금주 ${count}일`;
    const streak = soberStreak(list, start, today);
    if (!start) msg = "시작한 날부터 마신 날만 눌러요. 안 누른 날은 금주로 쳐요";
    else if (!isCurrent) msg = count ? `${period.m}월엔 ${count}일 금주했어요 🍵` : "이 달엔 금주한 날이 없어요";
    else if (list.includes(today)) msg = "오늘은 마셨어요. 내일부터 다시 🍺";
    else msg = streak >= 2 ? `${streak}일째 금주 중 🍵` : "오늘 하루 금주 도전 중이에요 🍵";
  }
  // 상대 이 달 기록 (있을 때만 한 줄)
  const theirs = partner ? readHabits(partner.habits) : null;
  const theirCount = !theirs ? 0 : kind === "exercise" ? countInMonth(theirs.exercise, period, today) : soberDaysInMonth(theirs.drink, theirs.drinkStart, period, today);
  const theirStarted = !!theirs && (kind === "exercise" ? theirs.exercise.length > 0 : !!theirs.drinkStart);

  const firstDow = new Date(period.y, period.m - 1, 1).getDay();
  const days = Array.from({ length: period.dim }, (_, i) => i + 1);
  const marked = new Set(list);
  const needStart = kind === "drink" && !start;

  return (
    <Card>
      <div className="flex items-center justify-between gap-2">
        {tabs}
        {!needStart && <span className="text-sm font-bold text-toss-green num whitespace-nowrap">{countLabel}</span>}
      </div>
      <p className="habit-msg text-sm font-semibold text-toss-text mt-2">{msg}</p>
      {theirStarted && partner?.name && (
        <p className="text-xs text-toss-sub mt-1 num">{partner.name}: {period.m}월 {kind === "exercise" ? "운동" : "금주"} {theirCount}일</p>
      )}

      {needStart ? (
        <button type="button" onClick={() => begin()} className="habit-start mt-3 w-full py-3 rounded-2xl bg-toss-blue text-white text-sm font-bold active:scale-[0.99] transition">
          오늘부터 금주 시작 🍵
        </button>
      ) : <>
        <div className="grid grid-cols-7 gap-1 text-center text-xs font-medium text-toss-sub mb-1 mt-3">
          <span className="text-toss-red">일</span><span>월</span><span>화</span><span>수</span><span>목</span><span>금</span><span className="text-toss-blue">토</span>
        </div>
        <div className="grid grid-cols-7 gap-1">
          {Array.from({ length: firstDow }, (_, i) => <div key={`b${i}`} />)}
          {days.map((d) => {
            const ds = `${period.key}-${String(d).padStart(2, "0")}`;
            const future = ds > today;
            const before = kind === "drink" && !!start && ds < start;
            const on = marked.has(ds);
            // 운동: 한 날 = 💪 초록 / 금주: 마신 날 = 🍺, 안 마신 날 = 초록
            const good = kind === "exercise" ? on : !on && !future && !before;
            return (
              <button type="button" key={d} disabled={future || before} onClick={() => toggle(ds)}
                aria-pressed={on} aria-label={`${md(ds)} ${kind === "exercise" ? "운동" : "마신 날"} ${on ? "지우기" : "표시"}`}
                className={`habit-day aspect-square rounded-xl active:scale-95 transition disabled:active:scale-100 flex flex-col items-center justify-center gap-0.5 ${good ? "bg-green-50" : before || future ? "bg-transparent" : "bg-toss-bg/70"} ${ds === today ? "ring-2 ring-toss-blue" : ""}`}>
                <span className={`text-[11px] num leading-none ${future || before ? "text-toss-muted" : "text-toss-sub"}`}>{d}</span>
                {on && <span className="text-base leading-none">{kind === "exercise" ? "💪" : "🍺"}</span>}
              </button>
            );
          })}
        </div>
      </>}

      <p className="text-xs text-toss-sub mt-3 leading-relaxed">
        {kind === "exercise"
          ? "운동한 날을 누르면 💪, 다시 누르면 지워요 · 각자 따로 기록돼요"
          : start ? `마신 날만 눌러요 · 안 누른 날은 금주로 쳐요 · ${md(start)}부터 세는 중` : "각자 따로 기록돼요"}
      </p>
    </Card>
  );
}
