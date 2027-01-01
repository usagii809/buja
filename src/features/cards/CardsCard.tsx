// 💳 홈: 이번 달 얼마 더 쓰면 무엇이 열리는지 + 지금 남은 혜택 (v3.3.0 · 2027-01-01 태형). 누르면 카드 창
import type { PeriodInfo } from "../../lib/dates";
import { shiftMonth } from "../../lib/dates";
import { formatKRW, formatShort } from "../../lib/format";
import { Card } from "../../ui/controls";
import { SPENDER_BADGE } from "../expenses/TxRows";
import { GIFT_LABEL, giftRows, giftUntil, leftToSpend, perkOpen, type CardView } from "./benefits";

export const man = (n: number) => formatShort(n).replace(/만원$/, "만");
export const dayText = (d: string) => `${Number(d.slice(0, 4))}년 ${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`;
const monthOf = (ym: string) => `${Number(ym.slice(5))}월`;

/** 쓴 금액 막대 + 목표 줄 (홈 · 카드 창 같이) */
export function StepBars({ v, past }: { v: CardView; past: boolean }) {
  const top = Math.max(0, ...v.steps.map((s) => s.need));
  const all = v.steps.length > 0 && v.steps.every((s) => s.done);
  return (
    <>
      {top > 0 && (
        <span className="relative block mt-2 h-2 rounded-full bg-white overflow-hidden">
          <span className={`progress-fill absolute inset-y-0 left-0 rounded-full ${all ? "bg-toss-green" : "bg-toss-blue"}`} style={{ width: `${Math.min(100, Math.max(0, (v.spent / top) * 100))}%` }} />
          {v.steps.filter((s) => s.need > 0 && s.need < top).map((s) => <span key={s.key} className="absolute inset-y-0 w-0.5 bg-toss-text/40" style={{ left: `calc(${(s.need / top) * 100}% - 1px)` }} />)}
        </span>
      )}
      {v.steps.map((s) => (
        <span key={s.key} data-step={s.key} className="card-step mt-1.5 flex flex-wrap items-baseline justify-between gap-x-2 text-xs num">
          <span className="text-toss-sub"><b className="text-toss-text font-semibold">{s.label}</b>{s.need > 0 && ` · ${s.key === "year" ? `${past ? monthOf(v.ym) : "이번 달"} ` : ""}${man(s.need)}`}</span>
          {s.done ? <b className="whitespace-nowrap text-toss-green">채움 ✓</b>
            : <b className={`whitespace-nowrap ${past ? "text-toss-sub" : "text-toss-blue"}`}>{formatKRW(s.left)} {past ? "모자람" : "남음"}</b>}
        </span>
      ))}
    </>
  );
}

/** 이번 달 혜택 한 줄 */
function perkLine(v: CardView): { text: string; ask?: boolean } | null {
  if (!v.rules || !v.card.monthlyGoal) return null;
  const prev = monthOf(shiftMonth(v.ym, -1)), first = v.rules.limits.length ? v.rules.limits[0].by[0][0] : v.rules.tiers[0];
  if (v.reached === null) return { text: `${prev}에 ${formatShort(first)} 이상 썼나요?`, ask: true };
  if (v.limits.length) {
    const limit = v.limits.reduce((s, l) => s + l.limit, 0), left = v.limits.reduce((s, l) => s + Math.max(0, l.limit - l.got), 0);
    return { text: limit ? (left ? `${formatKRW(left)} 남음` : "다 받았어요 ✓") : `없음 (${prev} ${formatShort(first)} 미만)` };
  }
  const shown = v.perks.filter((p) => p.perk.home);
  if (!shown.some((p) => perkOpen(v, p.perk))) return { text: `없음 (${prev} ${formatShort(first)} 미만)` };
  const left = shown.filter((p) => p.left > 0);
  return { text: left.length ? left.map((p) => `${p.perk.label.replace("인천", "")} ${p.left}번`).join(" · ") : "다 썼어요 ✓" };
}

export function CardsCard({ views, period, today, onOpen }: { views: CardView[]; period: PeriodInfo; today: string; onOpen: (id: string) => void }) {
  const past = period.state === "past";
  const withGoal = views.filter((v) => v.steps.length > 0);
  const left = withGoal.reduce((s, v) => s + leftToSpend(v), 0);
  const line = (label: string, value: string, blue = false) => (
    <span className="flex items-baseline justify-between gap-3 text-xs">
      <span className="shrink-0 text-toss-sub">{label}</span>
      <span className={`text-right num font-semibold ${blue ? "text-toss-blue" : "text-toss-text"}`}>{value}</span>
    </span>
  );
  return (
    <Card className="cards-card">
      <div className="flex items-baseline justify-between gap-2 mb-3">
        <h2 className="text-base font-bold text-toss-text">💳 {period.m}월 카드</h2>
        {!past && withGoal.length > 1 && views.every((v) => v.year?.spent !== null) && <span className="cards-left text-xs text-toss-sub num">{left > 0 ? <>모두 채우려면 <b className="text-toss-text">{formatKRW(left)}</b></> : "모두 채움 ✓"}</span>}
      </div>
      <div className="space-y-2.5">
        {views.map((v) => {
          const c = v.card, perk = past ? null : perkLine(v), gifts = past || !v.rules?.gift ? [] : giftRows(c, today);
          return (
            <button key={c.id} type="button" onClick={() => onOpen(c.id)} className="card-tile block w-full px-3.5 py-3 rounded-2xl bg-toss-bg text-left active:opacity-70">
              <span className="flex items-center gap-2">
                <span className={`shrink-0 px-1.5 py-0.5 rounded text-xs font-bold ${SPENDER_BADGE[c.owner]}`}>{c.owner}</span>
                <span className="min-w-0 flex-1 truncate text-sm font-semibold text-toss-text">{c.name}</span>
                <b className="card-spent shrink-0 text-sm text-toss-text num">{formatKRW(v.spent)}</b>
                <b className="shrink-0 text-sm text-toss-blue">›</b>
              </span>
              <StepBars v={v} past={past} />
              {(perk || gifts.length > 0) && (
                <span className="card-perks block mt-2.5 pt-2.5 border-t border-toss-border space-y-1.5">
                  {perk && line(`${period.m}월 혜택`, perk.text, perk.ask)}
                  {gifts.filter((g) => g.year === today.slice(0, 4) || g.state === "asked").map((g) => <span key={g.year} className="block">{line(`${g.year === today.slice(0, 4) ? "올해" : "작년"} ${v.rules!.gift!.label}`, g.state === "asked" && g.at ? `${dayText(giftUntil(g.at))}까지` : GIFT_LABEL[g.state])}</span>)}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </Card>
  );
}
