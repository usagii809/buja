// 💳 홈: 이번 달 얼마 더 쓰면 무엇이 열리는지 + 지금 남은 혜택 (v3.3.194 · 2027-01-01 태형). 누르면 카드 창
import type { PeriodInfo } from "../../lib/dates";
import { shiftMonth } from "../../lib/dates";
import { formatKRW } from "../../lib/format";
import { Card } from "../../ui/controls";
import { SPENDER_BADGE } from "../expenses/TxRows";
import { dayText, man } from "./cardUi";
import { eventLine } from "./EventSheets";
import { eventsDue, eventState } from "./events";
import { discountOpen, GIFT_LABEL, giftRows, giftUntil, leftToSpend, type CardView } from "./benefits";

const monthOf = (ym: string) => `${Number(ym.slice(5))}월`;

/** 쓴 금액 막대 + 목표 줄 */
function StepBars({ v, past }: { v: CardView; past: boolean }) {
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
          {s.done ? <b className="whitespace-nowrap text-toss-green">달성 ✓</b>
            : <b className={`whitespace-nowrap ${past ? "text-toss-sub" : "text-toss-blue"}`}>{formatKRW(s.left)} {past ? "부족" : "남음"}</b>}
        </span>
      ))}
    </>
  );
}

/** 이번 달 혜택 한 줄 */
function perkLine(v: CardView): { text: string; ask?: boolean } | null {
  if (!v.rules || !v.card.monthlyGoal) return null;
  const prev = monthOf(shiftMonth(v.ym, -1));
  if (v.reached === null) return { text: `${prev} 실적 확인 필요`, ask: true };
  if (v.limits.length) {
    const limit = v.limits.reduce((s, l) => s + l.limit, 0), left = v.limits.reduce((s, l) => s + Math.max(0, l.limit - l.got), 0);
    return { text: limit ? (left ? `${formatKRW(left)} 남음` : "모두 사용 ✓") : `없음 (${prev} 실적 미달)` };
  }
  const shown = v.perks.filter((p) => p.perk.home);
  if (!discountOpen(v)) return { text: `없음 (${prev} 실적 미달)` };
  const left = shown.filter((p) => p.left > 0);
  return { text: left.length ? left.map((p) => `${p.perk.label.replace("인천", "")} ${p.left}번`).join(" · ") : "모두 사용 ✓" };
}

export function CardsCard({ views, period, today, onOpen, onOpenEvents }: { views: CardView[]; period: PeriodInfo; today: string; onOpen: (id: string) => void; onOpenEvents: () => void }) {
  const past = period.state === "past";
  // 🎁 이벤트: 아직 받을 것 중 먼저 챙길 것 하나 (지급 확인 → 마감이 가까운 것)
  const waiting = past ? [] : views.flatMap((v) => v.events).filter((e) => ["open", "pay", "late"].includes(eventState(e, today)));
  const order = { late: 0, open: 1, pay: 2 } as Record<string, number>, first = [...waiting].sort((a, b) => order[eventState(a, today)] - order[eventState(b, today)] || Number(a.own) - Number(b.own) || (a.e.due || "9999").localeCompare(b.e.due || "9999"))[0];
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
        {!past && withGoal.length > 1 && views.every((v) => v.year?.spent !== null) && <span className="cards-left text-xs text-toss-sub num">{left > 0 ? <>남은 실적 <b className="text-toss-text">{formatKRW(left)}</b></> : "모두 달성 ✓"}</span>}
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
                  {perk && line(`${period.m}월 할인`, perk.text, perk.ask)}
                  {gifts.filter((g) => g.year === today.slice(0, 4) || g.state === "asked").map((g) => <span key={g.year} className="block">{line(`${g.year === today.slice(0, 4) ? "올해" : "작년"} ${v.rules!.gift!.label}`, g.state === "asked" && g.at ? `${dayText(giftUntil(g.at))}까지` : GIFT_LABEL[g.state])}</span>)}
                </span>
              )}
            </button>
          );
        })}
        {first && (
          <button type="button" onClick={onOpenEvents} className="events-line flex items-center gap-2 w-full px-3.5 py-3 rounded-2xl bg-toss-bg text-left active:opacity-70">
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-toss-text">🎁 이벤트로 받을 돈</span>
              <span className={`block text-xs num break-keep ${eventLine(first, today).tone}`}>{first.e.name} · {eventLine(first, today).text}</span>
            </span>
            <b className="shrink-0 text-sm text-toss-text num">{formatKRW(eventsDue(waiting, today))}</b><b className="shrink-0 text-sm text-toss-blue">›</b>
          </button>
        )}
      </div>
    </Card>
  );
}
