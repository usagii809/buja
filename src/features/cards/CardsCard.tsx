// 💳 홈: 이번 달 카드 실적 (시안 A '한 칸에 모두' · 2027-01-01 태형)
import type { PeriodInfo } from "../../lib/dates";
import { formatKRW, formatShort } from "../../lib/format";
import type { PayCard } from "../../lib/types";
import { Card, ProgressBar } from "../../ui/controls";
import { SPENDER_BADGE } from "../expenses/TxRows";

export interface CardStat {
  card: PayCard;
  /** 이 달에 결제한 금액 */
  month: number;
  /** 연간 목표가 있는 카드만. spent = null이면 아직 읽는 중 */
  year: { spent: number | null; word: string } | null;
}

/** 80만 · 1,234원 (만 아래는 버려요: 599만 9천원이 600만으로 보이지 않게) */
const man = (n: number) => (Math.abs(n) >= 10000 ? `${n < 0 ? "-" : ""}${Math.floor(Math.abs(n) / 10000).toLocaleString("ko-KR")}만` : formatKRW(n));
const goalText = (n: number) => formatShort(n).replace(/만원$/, "만");

export function CardsCard({ stats, period, onOpen, onOpenYear }: {
  stats: CardStat[]; period: PeriodInfo;
  /** 이 달에 그 카드로 결제한 내역 */
  onOpen: (c: PayCard) => void;
  /** 연간 실적에 들어간 내역 */
  onOpenYear: (c: PayCard) => void;
}) {
  return (
    <Card className="cards-card">
      <h2 className="text-base font-bold text-toss-text mb-3">💳 {period.m}월 카드 실적</h2>
      <div className="space-y-2.5">
        {stats.map(({ card: c, month, year }) => {
          const goal = c.monthlyGoal, done = goal > 0 && month >= goal;
          return (
            <div key={c.id} className="card-tile rounded-2xl bg-toss-bg">
              <button type="button" onClick={() => onOpen(c)} className="card-month block w-full px-3.5 py-3 text-left active:opacity-70">
                <span className="flex items-center gap-2">
                  <span className={`shrink-0 px-1.5 py-0.5 rounded text-xs font-bold ${SPENDER_BADGE[c.owner]}`}>{c.owner}</span>
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold text-toss-text">{c.name}</span>
                  <b className="shrink-0 text-sm text-toss-blue">›</b>
                </span>
                {goal > 0 && <span className="block mt-2"><ProgressBar pct={(month / goal) * 100} barClass={done ? "bg-toss-green" : "bg-toss-blue"} track="bg-white" /></span>}
                <span className="mt-1.5 flex flex-wrap items-baseline justify-between gap-x-2 text-sm num">
                  <span className="whitespace-nowrap text-toss-sub"><b className="text-toss-text">{formatKRW(month)}</b>{goal > 0 && <span className="text-xs"> / {goalText(goal)}</span>}</span>
                  {goal > 0 && (done ? <b className="whitespace-nowrap text-toss-green">채움 ✓</b>
                    : <b className={`whitespace-nowrap ${period.state === "past" ? "text-toss-sub" : "text-toss-blue"}`}>{formatKRW(goal - month)} {period.state === "past" ? "모자람" : "남음"}</b>)}
                </span>
              </button>
              {year && (
                <button type="button" onClick={() => onOpenYear(c)} disabled={year.spent === null} className="card-year block w-full px-3.5 pb-3 text-left active:opacity-70">
                  <span className="flex items-baseline justify-between gap-2 border-t border-toss-border pt-2.5 text-xs text-toss-sub num">
                    <span className="min-w-0 truncate">{(c.yearlyName || "").includes("식사") ? "🍽️" : "🎯"} {c.yearlyName || "연간 실적"} · {year.word}</span>
                    <span className="shrink-0 whitespace-nowrap">{year.spent === null ? "…" : <b className={year.spent >= c.yearlyGoal ? "text-toss-green" : "text-toss-text"}>{man(year.spent)}</b>} / {goalText(c.yearlyGoal)}</span>
                  </span>
                  <span className="block mt-1.5"><ProgressBar pct={((year.spent ?? 0) / c.yearlyGoal) * 100} barClass={(year.spent ?? 0) >= c.yearlyGoal ? "bg-toss-green" : "bg-gray-500"} track="bg-white" className="h-1.5" /></span>
                </button>
              )}
            </div>
          );
        })}
      </div>
    </Card>
  );
}
