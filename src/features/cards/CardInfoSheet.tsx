// 💳 카드 창 (홈 카드 칸을 누르면): 지난달 실적 → 이번 달 할인 → 이번 달 필수 실적 → 내년 식사권이 한 줄로 이어져요 (v3.5.197 · 시안 A · 2027-01-01 태형)
// - 문구는 명사형으로 ("할인 이어 받기" 말고 "1월 필수 실적" · 태형)
// - 혜택 하나를 누르면 PerkSheet (어느 결제에서 받았는지)
import { useState, type ReactNode } from "react";
import { setCardFit, setCardIssued, setCardMonth } from "../../data/db";
import { shiftMonth } from "../../lib/dates";
import { formatKRW, formatShort } from "../../lib/format";
import { useReveal } from "../../ui/reveal";
import { Sheet } from "../../ui/Sheet";
import { closedWhy, discountOpen, GIFT_LABEL, giftRows, giftUntil, leftOff, openAsks, perkOpen, type CardView, type PerkView } from "./benefits";
import { chip, dayText, man, md, MoneyEdit, shortDay, useCardWrite } from "./cardUi";
import { EventRow, PresetButton } from "./EventSheets";
import type { EventView } from "./events";
import type { PayCard } from "../../lib/types";
import { RULES_CHECKED } from "./rules";
import { AskBox } from "./SpecTable";

const num = (v: unknown) => Number(v) || 0;
const signed = (n: number) => `${n > 0 ? "+" : "-"}${formatKRW(Math.abs(n))}`;
const TONE = {
  done: "bg-toss-green text-white", now: "bg-toss-blue text-white", must: "bg-toss-card border-2 border-toss-amber text-toss-text",
  ask: "bg-toss-amber text-white", next: "bg-toss-card border-2 border-toss-border text-toss-sub"
};

/** 흐름의 한 칸: 왼쪽 동그라미 + 아래로 이어지는 줄 */
const Node = ({ name, mark, tone, title, right, last, children }: { name: string; mark: string; tone: keyof typeof TONE; title: string; right?: ReactNode; last?: boolean; children?: ReactNode }) => (
  <li className={`flow-${name} flex gap-3`}>
    <span className="flex flex-col items-center shrink-0" aria-hidden="true">
      <span className={`flex items-center justify-center w-7 h-7 rounded-full text-xs font-bold ${TONE[tone]}`}>{mark}</span>
      {!last && <span className={`flex-1 w-0.5 ${tone === "done" ? "bg-toss-green" : "bg-toss-border"}`} />}
    </span>
    <div className={`flex-1 min-w-0 ${last ? "" : "pb-6"}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 min-h-7">
        <h4 className="text-base font-bold text-toss-text leading-7">{title}</h4>
        {right && <span className="text-sm text-toss-sub num whitespace-nowrap">{right}</span>}
      </div>
      {children}
    </div>
  </li>
);
const Bar = ({ pct, done }: { pct: number; done: boolean }) => (
  <span className="relative block mt-2 h-2.5 rounded-full bg-toss-border overflow-hidden">
    <span className={`progress-fill absolute inset-y-0 left-0 rounded-full ${done ? "bg-toss-green" : "bg-toss-blue"}`} style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />
  </span>
);

export function CardInfoSheet({ v, cards, today, past, onOpenList, onOpenPerk, onOpenGuide, onOpenEvent, onAddEvent, onEdit, onClose }: {
  v: CardView; cards: PayCard[]; today: string; past: boolean;
  onOpenList: (title: string, subtitle: string, part: "month" | "skipped" | "year") => void;
  /** 혜택 하나 크게 (perk · limit 이름 또는 "gift") */
  onOpenPerk: (key: string) => void;
  /** 혜택 조건 전체 */
  onOpenGuide: () => void;
  onOpenEvent: (e: EventView) => void;
  onAddEvent: () => void;
  /** 카드 등록 창으로 */
  onEdit: () => void;
  onClose: () => void;
}) {
  const { write, change } = useCardWrite();
  const [edit, setEdit] = useState<"month" | "year" | null>(null);
  /** 지난달 실적을 이미 알면 질문을 접어 둬요 */
  const [asking, setAsking] = useState(false);
  const [rareOpen, setRareOpen] = useState(false);
  const [rareBox, revealRare] = useReveal();
  const c = v.card, r = v.rules, m = `${Number(v.ym.slice(5))}월`, next = `${Number(shiftMonth(v.ym, 1).slice(5))}월`, prevYm = shiftMonth(v.ym, -1), prev = `${Number(prevYm.slice(5))}월`;
  const thisYear = today.slice(0, 4), yearName = v.ym.slice(0, 4) === thisYear ? "올해" : `${v.ym.slice(0, 4)}년`;

  const small = (text: ReactNode, onClick: () => void, extra: Record<string, unknown> = {}, cls = "") => (
    <button type="button" onClick={onClick} {...extra} className={`${cls} px-3 py-2 rounded-xl bg-toss-bg text-xs font-semibold text-toss-sub num active:scale-95 transition`}>{text}</button>
  );
  const fitBtn = (key: "month" | "year") => small("카드사 앱 금액 반영", () => setEdit(edit === key ? null : key), { "aria-expanded": edit === key, "data-fit": key });

  // 혜택 한 줄: 누르면 어느 결제에서 받았는지
  const benefit = (key: string, icon: string, label: string, sub: string, right: string, state: "on" | "off" | "used", got = false, attr: Record<string, string> = {}) => (
    <button key={key} type="button" {...attr} onClick={() => onOpenPerk(key)} className={`benefit-row w-full flex items-center gap-3 py-3 text-left border-b border-toss-border last:border-0 active:opacity-70 ${state === "off" ? "opacity-50" : ""}`}>
      <span className="text-xl shrink-0" aria-hidden="true">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-toss-text">{label}</span>
        <span className={`block text-xs num ${got ? "font-semibold text-toss-green" : "text-toss-sub"}`}>{sub}</span>
      </span>
      <span className={`shrink-0 text-sm font-semibold num ${state === "used" ? "text-toss-green" : "text-toss-text"}`}>{right} <b className="text-toss-blue">›</b></span>
    </button>
  );
  const perkRow = (p: PerkView) => {
    const { perk } = p, open = perkOpen(v, perk), used = perk.month ? p.usedMonth : p.usedYear, got = used > 0 && open !== null;
    // 실적 미달은 위 제목에 있어서, 이번 달 할인 줄마다 되풀이하지 않아요
    const why = closedWhy(v, perk), plain = !!perk.month && !perk.rare && !!why?.startsWith("지난달");
    const sub = !got ? (plain ? perk.info : why ?? perk.info) : p.pays.length === used ? `${p.pays.map((x) => md(x.date)).join(" · ")} 결제${perk.off ? ` ${formatKRW(used * perk.off)} ${perk.word ?? "할인"}` : ""}` : `${used}번 사용`;
    return benefit(perk.key, perk.icon, perk.label, sub, open === false ? "없음" : open === null ? "확인 필요" : p.left ? `${perk.month && perk.rare ? "이번 달 " : ""}${p.left}번 남음` : "모두 사용 ✓", open === false ? "off" : p.left ? "on" : "used", got, { "data-perk": perk.key });
  };
  const monthly = v.perks.filter((p) => p.perk.month && !p.perk.rare), yearly = v.perks.filter((p) => !p.perk.month && !p.perk.rare), rare = v.perks.filter((p) => p.perk.rare);
  const asks = past ? [] : openAsks(v);
  const gifts = r?.gift && !past ? giftRows(c, today) : [];

  const tiers: [string, number][] = !r ? [] : r.limits.length ? [["미달", 0], ...r.tiers.map((x): [string, number] => [`${man(x)}`, x])] : [[`${formatShort(r.tiers[0])} 달성`, r.tiers[0]], ["미달", 0]];
  // 새 카드는 실적 면제라 안 물어보지만, 면제가 안 되는 혜택(공항 라운지)이 있는데 지난달을 모르면 물어봐요
  const realAsk = v.fresh && v.real === null && !!r?.perks.some((p) => p.realOnly), now = v.fresh ? v.real : v.reached;
  const known = (v.fresh ? !realAsk : v.reached !== null) && !asking;
  const again = <button type="button" onClick={() => setAsking(true)} className="ask-again ml-1 px-2 py-1 text-xs font-semibold text-toss-sub underline underline-offset-2">변경</button>;
  const goals = v.steps.filter((s) => s.key !== "year"), goal = goals[goals.length - 1], yearStep = v.steps.find((s) => s.key === "year");
  const opened = discountOpen(v);
  const free = !goal && num(c.monthlyGoal) > 0;
  const y = v.year, yFrom = y ? Number(y.from.slice(5)) : 1, leftWon = leftOff(v);

  return (
    <Sheet title={c.name} subtitle={`${c.owner} · ${m}`} onClose={onClose}>
      <div className="space-y-6">
        <ol className="card-flow">
          {r && (
            <Node name="prev" mark={known ? (opened ? "✓" : "–") : "?"} tone={known ? (opened ? "done" : "next") : "ask"}
              title={v.fresh && known ? "새 카드" : !known ? `${prev} 실적 확인` : opened ? `${prev} 실적 달성` : `${prev} 실적 미달`}
              right={v.fresh ? <>{Number(shiftMonth(c.issued!, 1).slice(5))}월까지 실적 면제{known && c.months?.[prevYm]?.met !== undefined && again}</> : known ? <>{v.reached ? formatShort(v.reached) : ""}{again}</> : v.prevSpent > 0 ? `기록 ${formatKRW(v.prevSpent)}` : undefined}>
              {!known && (
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {tiers.map(([label, n]) => (
                    <button key={n} type="button" aria-pressed={now === n} data-met={n} className={chip(now === n)}
                      onClick={() => { setAsking(false); if (now !== n) write(() => setCardMonth(c.id, prevYm, "met", n)); }}>{label}</button>
                  ))}
                  {r.limits.length > 0 && !c.issued && !past && <button type="button" data-met="new" className={chip(false)} onClick={() => { setAsking(false); write(() => setCardIssued(c.id, v.ym)); }}>{m}에 새로 만든 카드</button>}
                </div>
              )}
            </Node>
          )}

          {r && (v.limits.length > 0 || monthly.length > 0) && (
            <Node name="benefits" mark={opened ? "%" : "–"} tone={opened ? "now" : "next"} title={`${m} 할인`}
              right={past || !opened ? undefined : leftWon > 0 ? <><b className="text-toss-blue">{formatKRW(leftWon)}</b> 남음</> : undefined}>
              <div className="mt-2 px-4 rounded-2xl bg-toss-bg">
                {v.limits.map(({ group: g, limit, got, hand }) => benefit(g.key, g.icon, g.label, got ? `${hand ? "" : "예상 "}${formatKRW(got)} 할인` : limit ? `월 한도 ${formatKRW(limit)}` : `${prev} 실적 ${formatShort(g.by[0][0])} 이상`,
                  !limit ? "없음" : got >= limit ? "모두 사용 ✓" : `${formatKRW(limit - got)} 남음`, !limit ? "off" : got >= limit ? "used" : "on", got > 0, { "data-limit": g.key }))}
                {monthly.map(perkRow)}
                {r.reward && v.reward && benefit("reward", r.reward.icon, r.reward.label, v.reward.off ? `${shortDay(v.reward.payAt)} 지급` : `${prev} 실적 ${formatShort(r.reward.by[0][0])} 이상`, v.reward.off ? formatKRW(v.reward.off) : "없음", v.reward.off ? "on" : "off", false, { "data-reward": "" })}
              </div>
            </Node>
          )}

          <Node name="month" last={!y} mark={goal?.done || free ? "✓" : goal ? "!" : "₩"} tone={goal?.done || free ? "done" : goal ? "must" : "next"}
            title={!goal ? `${m} 사용 금액` : r ? `${m} 필수 실적` : `${m} 목표 실적`}
            right={!goal ? free ? "실적 면제" : <b className="text-toss-text">{formatKRW(v.spent)}</b> : goal.done ? <b className="text-toss-green">달성 ✓</b> : <><b className={past ? "text-toss-sub" : "text-toss-blue"}>{formatKRW(goal.left)}</b> {past ? "부족" : "남음"}</>}>
            {goal && (
              <>
                <Bar pct={(v.spent / goal.need) * 100} done={goal.done} />
                <div className="flex flex-wrap justify-between gap-x-2 mt-1.5 text-xs text-toss-sub num"><span>{formatKRW(v.spent)} / {formatShort(goal.need)}</span>{r && goals.length === 1 && <span>달성 시 {r.limits.length ? goal.label : `${next} 할인`}</span>}</div>
                {goals.length > 1 && goals.map((s) => <div key={s.key} className="flex flex-wrap justify-between gap-x-2 mt-1 text-xs text-toss-sub num"><span>{formatShort(s.need)} 달성 시 {s.label}</span><span>{formatKRW(s.left)} 남음</span></div>)}
              </>
            )}
            {!goal && free && <p className="mt-1 text-sm font-bold text-toss-text num">{formatKRW(v.spent)}</p>}
            {v.adj !== 0 && <p className="mt-1 text-xs text-toss-sub num">기록 {formatKRW(v.spent - v.adj)} · 반영한 차이 {signed(v.adj)}</p>}
            <div className="flex flex-wrap gap-1.5 mt-2.5">
              {small(<>{m} 결제 {v.monthTxs.length}건 <b className="text-toss-blue">›</b></>, () => onOpenList(c.name, m, "month"), {}, "open-month")}
              {v.skippedTxs.length > 0 && small(<>실적 제외 {v.skippedTxs.length}건 <b className="text-toss-blue">›</b></>, () => onOpenList("실적 제외 결제", m, "skipped"), {}, "open-skipped")}
              {fitBtn("month")}
            </div>
            {edit === "month" && <MoneyEdit id="cardFitMonth" label={`카드사 앱의 ${m} 이용금액`} start={v.spent} onClose={() => setEdit(null)}
              onSave={(n) => change(`${m} 이용금액`, v.spent, n, () => {
                const adj = n - (v.spent - v.adj);
                // 이 달에 1년 실적도 맞췄으면 거기엔 이미 들어 있으니까 그만큼 빼서, 맞춰 둔 1년 금액은 그대로
                return setCardFit(c.id, { month: { ym: v.ym, n: adj }, ...(y && y.fitYm === v.ym ? { year: { from: y.from, n: y.adj - (adj - v.adj), ym: v.ym } } : {}) });
              })} />}
          </Node>

          {y && (
            <Node name="year" last mark={r?.gift?.icon ?? "1년"} tone={y.spent !== null && !y.left ? "done" : "next"} title={r?.gift ? `${y.name} 실적` : y.name}
              right={y.spent === null ? "…" : !y.left ? <b className="text-toss-green">달성 ✓</b> : past ? yearStep?.done ? <b className="text-toss-green">{m} 달성 ✓</b> : <>{m} <b>{formatKRW(yearStep?.left ?? y.left)}</b> 부족</> : yearStep?.done ? <b className="text-toss-green">이번 달 달성 ✓</b> : <>이번 달 <b className="text-toss-blue">{formatKRW(yearStep?.left ?? y.left)}</b> 남음</>}>
              {y.spent !== null && (
                <>
                  <Bar pct={(y.spent / c.yearlyGoal) * 100} done={!y.left} />
                  <div className="flex flex-wrap justify-between gap-x-2 mt-1.5 text-xs text-toss-sub num">
                    <span>{formatKRW(y.spent)} / {formatShort(c.yearlyGoal)}</span>
                    <span>{yFrom === 1 ? "1~12월" : `${yFrom}월부터 1년`} 기준{r?.gift && <b className="ml-1 font-semibold text-toss-amber">확인 필요</b>}</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 mt-2.5">
                    {small(<>1년 결제 {v.yearTxs.length}건 <b className="text-toss-blue">›</b></>, () => onOpenList(c.name, `${Number(y.from.slice(0, 4))}년 ${yFrom}월부터`, "year"), {}, "open-year")}
                    {fitBtn("year")}
                  </div>
                  {edit === "year" && <MoneyEdit id="cardFitYear" label={`카드사 앱의 ${yFrom}월부터 이용금액`} start={y.spent} onClose={() => setEdit(null)}
                    onSave={(n) => change("1년 실적", y.spent!, n, () => setCardFit(c.id, { year: { from: y.from, n: n - (y.spent! - y.adj), ym: v.ym } }))} />}
                </>
              )}
            </Node>
          )}
        </ol>

        {asks.length > 0 && (
          <section className="card-asks">
            <h4 className="text-base font-bold text-toss-text">확인할 것</h4>
            <div className="mt-2 space-y-2">{asks.map((a) => <AskBox key={a.key} v={v} ask={a} />)}</div>
          </section>
        )}

        {!past && (
          <section className="card-events">
            <div className="flex items-center justify-between"><h4 className="text-base font-bold text-toss-text">🎁 이벤트로 받을 돈</h4><button type="button" onClick={onAddEvent} className="px-2 py-1 text-sm font-semibold text-toss-blue">＋ 추가</button></div>
            <div className="mt-2 space-y-2">
              <PresetButton card={c} cards={cards} today={today} />
              {v.events.length > 0 && <div className="px-4 rounded-2xl bg-toss-bg">{v.events.map((e) => <EventRow key={e.id} v={e} today={today} onOpen={() => onOpenEvent(e)} />)}</div>}
            </div>
          </section>
        )}

        {(gifts.length > 0 || yearly.length + rare.length > 0) && (
          <section className="year-benefits">
            <h4 className="text-base font-bold text-toss-text">{yearName} 혜택</h4>
            <div className="mt-2 px-4 rounded-2xl bg-toss-bg">
              {gifts.map((g) => benefit(`gift${g.year}`, r!.gift!.icon, `${g.year === thisYear ? "올해" : "작년에 신청한"} ${r!.gift!.label}`, g.state === "asked" && g.at ? `${dayText(giftUntil(g.at))}까지` : "1년에 1번", GIFT_LABEL[g.state], g.state === "none" ? "off" : g.state === "used" ? "used" : "on", false, { "data-gift-row": g.year }))}
              {yearly.map(perkRow)}
              {rareOpen && <div ref={rareBox}>{rare.map(perkRow)}</div>}
              {rare.length > 0 && <button type="button" data-rare aria-expanded={rareOpen} onClick={(e) => { setRareOpen(!rareOpen); if (!rareOpen) revealRare(e.currentTarget); }} className="w-full py-3 text-sm font-semibold text-toss-sub">가끔 쓰는 혜택 {rare.length}개 {rareOpen ? "▴" : "▾"}</button>}
            </div>
          </section>
        )}

        {r && !past && (v.received > 0 || c.fee > 0) && (
          <div className="info-received flex items-center justify-between gap-2 px-4 py-3 rounded-2xl bg-toss-bg text-sm num">
            <span className="text-toss-sub">올해 받은 혜택{c.fee > 0 && ` · 연회비 ${formatKRW(c.fee)}`}</span><b className="text-toss-text">{formatKRW(v.received)}</b>
          </div>
        )}

        {r && (
          <button type="button" id="cardGuideBtn" onClick={onOpenGuide} className="w-full flex items-center justify-between gap-2 px-4 py-3.5 rounded-2xl bg-toss-bg text-left active:opacity-70">
            <span><span className="block text-sm font-bold text-toss-text">혜택 조건 전체</span><span className="block text-xs text-toss-sub num">공식 페이지 확인 {RULES_CHECKED.replaceAll("-", ".")}</span></span><b className="text-toss-blue">›</b>
          </button>
        )}
        <button type="button" onClick={onEdit} className="w-full py-3 rounded-xl bg-toss-bg text-sm font-bold text-toss-sub active:scale-[0.99]">카드 정보 수정</button>
      </div>
    </Sheet>
  );
}
