// 💳 카드 창 (홈 카드 칸을 누르면 · v3.3.0): 이번 달 쓸 금액 · 남은 혜택 · 식사권 · 1년 실적 · 카드사 앱 금액으로 맞추기
import { useState, type ReactNode } from "react";
import { setCardFit, setCardGift, setCardMonth } from "../../data/db";
import { editConfirm } from "../../lib/changes";
import { shiftMonth } from "../../lib/dates";
import { formatKRW, formatShort } from "../../lib/format";
import { offlineBlocked } from "../../lib/online";
import type { CardGift, GiftState } from "../../lib/types";
import { MoneyInput, ProgressBar } from "../../ui/controls";
import { useFeedback } from "../../ui/feedback";
import { HelpButton, HelpNote, useHelp } from "../../ui/Help";
import { useRevealOnMount } from "../../ui/reveal";
import { Sheet, useOnce } from "../../ui/Sheet";
import { GIFT_LABEL, giftRows, giftUntil, monthShare, perkOpen, type CardView, type PerkView } from "./benefits";
import { dayText, man, StepBars } from "./CardsCard";
import { RULES_CHECKED } from "./rules";

const signed = (n: number) => `${n > 0 ? "+" : "-"}${formatKRW(Math.abs(n))}`;
const chip = (on: boolean) => `px-3 py-1.5 rounded-full text-sm font-bold transition active:scale-95 ${on ? "bg-toss-blue text-white" : "bg-white text-toss-sub"}`;

/** 금액 하나 적고 저장 (눌렀을 때만 나와요) */
function MoneyEdit({ id, label, start, onSave, onClose }: { id: string; label: string; start: number; onSave: (n: number) => Promise<boolean>; onClose: () => void }) {
  const box = useRevealOnMount();
  const [value, setValue] = useState(Math.max(0, start));
  const save = useOnce(async () => { if (await onSave(value)) onClose(); });
  return (
    <div ref={box} className="money-edit mt-2">
      <label htmlFor={id} className="block text-xs font-medium text-toss-sub mb-1">{label}</label>
      <div className="flex gap-2">
        <div className="relative flex-1 min-w-0">
          <MoneyInput id={id} value={value} onChange={setValue} placeholder="0" className="w-full bg-white text-toss-text text-base font-bold num rounded-xl pl-3.5 pr-9 py-2.5 outline-none focus:ring-2 focus:ring-toss-blue" />
          <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-toss-sub">원</span>
        </div>
        <button type="button" onClick={() => save()} className="shrink-0 px-4 rounded-xl bg-toss-blue text-white text-sm font-bold">저장</button>
      </div>
    </div>
  );
}

const Box = ({ title, right, children, className = "" }: { title: string; right?: ReactNode; children: ReactNode; className?: string }) => (
  <section className={`p-4 rounded-2xl bg-toss-bg ${className}`}>
    <div className="flex items-center justify-between gap-2 mb-2"><h4 className="text-sm font-bold text-toss-text">{title}</h4>{right}</div>
    {children}
  </section>
);

export function CardInfoSheet({ v, today, past, onOpenList, onEdit, onClose }: {
  v: CardView; today: string; past: boolean;
  onOpenList: (title: string, subtitle: string, part: "month" | "skipped" | "year") => void;
  /** 카드 등록 창으로 */
  onEdit: () => void;
  onClose: () => void;
}) {
  const { toast, confirm } = useFeedback();
  const [help, toggleHelp] = useHelp();
  const [edit, setEdit] = useState<string | null>(null);
  /** 지난달 실적을 이미 알면 질문을 접어 둬요 */
  const [asking, setAsking] = useState(false);
  const c = v.card, r = v.rules, m = `${Number(v.ym.slice(5))}월`, prevYm = shiftMonth(v.ym, -1), prev = `${Number(prevYm.slice(5))}월`;
  const thisYear = today.slice(0, 4), yearName = v.ym.slice(0, 4) === thisYear ? "올해" : `${v.ym.slice(0, 4)}년`, lastYear = String(Number(thisYear) - 1);

  const write = useOnce(async (fn: () => Promise<unknown>) => {
    if (offlineBlocked()) return;
    try { await fn(); } catch (err) { console.error("카드 혜택 저장 오류:", err); toast("저장하지 못했어요. 다시 시도해 주세요"); }
  });
  /** 숫자 고치기: 물어보고 저장 (안 바뀌면 그냥 닫기) */
  const change = async (label: string, before: number, after: number, fn: () => Promise<unknown>) => {
    if (before === after) return true;
    if (offlineBlocked() || !(await confirm(editConfirm(`${label} ${formatKRW(before)} → ${formatKRW(after)}`)))) return false;
    try { await fn(); toast("저장했어요"); return true; } catch (err) { console.error("카드 금액 저장 오류:", err); toast("저장하지 못했어요. 다시 시도해 주세요"); return false; }
  };
  const row = (label: string, onClick: () => void, value = "", cls = "") => (
    <button type="button" onClick={onClick} className={`${cls} w-full flex items-center justify-between gap-2 py-2 text-sm text-left active:opacity-70`}>
      <span className="text-toss-sub">{label}</span><span className="num font-semibold text-toss-text">{value} <b className="text-toss-blue">›</b></span>
    </button>
  );
  const fitBtn = (key: string) => (
    <button type="button" onClick={() => setEdit(edit === key ? null : key)} aria-expanded={edit === key} data-fit={key}
      className="w-full mt-1 py-2 rounded-xl bg-white text-sm font-semibold text-toss-sub active:scale-[0.99]">카드사 앱 금액으로 맞추기</button>
  );

  const perkRow = (p: PerkView) => {
    const { perk } = p, open = perkOpen(v, perk);
    const set = (d: number) => write(() => setCardMonth(c.id, v.ym, `uses.${perk.key}`, p.usedMonth + d === p.auto ? undefined : { n: p.usedMonth + d, auto: p.auto }));
    const used = perk.month ? p.usedMonth : p.usedYear, total = perk.month ?? perk.year ?? 0;
    return (
      <div key={perk.key} data-perk={perk.key} className={`perk-row flex items-center gap-2 py-2 ${open === false ? "opacity-50" : ""}`}>
        <span className="text-lg shrink-0" aria-hidden="true">{perk.icon}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-toss-text">{perk.label}{perk.unsure && <span className="ml-1 text-[11px] font-semibold text-toss-amber whitespace-nowrap">확인 필요</span>}</span>
          <span className="block text-xs text-toss-sub num">{perk.info}</span>
          <span className="perk-count block text-xs text-toss-sub num">{perk.month ? (past ? m : "이번 달") : yearName} <b className="text-toss-text">{used}</b> / {total}번{perk.month && perk.year ? ` · ${yearName} ${p.usedYear} / ${perk.year}번` : ""}</span>
        </span>
        <button type="button" aria-label={`${perk.label} 한 번 빼기`} disabled={p.usedMonth <= 0} onClick={() => set(-1)} className="w-9 h-9 shrink-0 rounded-full bg-white text-lg font-bold text-toss-sub disabled:opacity-40 active:scale-95">−</button>
        <button type="button" aria-label={`${perk.label} 한 번 썼어요`} disabled={p.left <= 0 || open === false} onClick={() => set(1)} className="w-9 h-9 shrink-0 rounded-full bg-toss-blue text-lg font-bold text-white disabled:opacity-40 active:scale-95">+</button>
      </div>
    );
  };

  const tierChoices: [string, number][] = !r ? [] : r.limits.length
    ? [[`${man(r.tiers[0])} 미만`, 0], ...r.tiers.map((x): [string, number] => [`${man(x)}~`, x])]
    : [["네", r.tiers[0]], ["아니요", 0]];
  const met = c.months?.[prevYm]?.met;
  const y = v.year, yFrom = y ? Number(y.from.slice(5)) : 1;
  const share = y && y.spent !== null ? monthShare(c.yearlyGoal, y.spent - v.spent, y.monthsLeft) : 0;

  return (
    <Sheet title={c.name} subtitle={`${c.owner} · ${m}`} onClose={onClose}>
      <div className="space-y-3">
        <Box title={`${m}에 쓴 금액`} className="info-month" right={<b className="text-base text-toss-text num">{formatKRW(v.spent)}</b>}>
          <StepBars v={v} past={past} />
          <div className="mt-2 border-t border-toss-border pt-1">
            {row(`${m} 내역`, () => onOpenList(c.name, m, "month"), `${v.monthTxs.length}건`, "open-month")}
            {v.adj !== 0 && <p className="text-xs text-toss-sub num pb-1">적은 지출 {formatKRW(v.spent - v.adj)} · 맞춘 차이 {signed(v.adj)}</p>}
            {v.skippedTxs.length > 0 && row("실적에서 빠진 결제", () => onOpenList("실적에서 빠진 결제", m, "skipped"), `${v.skippedTxs.length}건`, "open-skipped")}
            {fitBtn("month")}
            {edit === "month" && <MoneyEdit id="cardFitMonth" label={`카드사 앱에 나온 ${m} 이용금액`} start={v.spent} onClose={() => setEdit(null)}
              onSave={(n) => change(`${m}에 쓴 금액`, v.spent, n, () => {
                const adj = n - (v.spent - v.adj);
                // 이 달에 1년 실적도 맞췄으면 거기엔 이미 들어 있으니까 그만큼 빼서, 맞춰 둔 1년 금액은 그대로
                return setCardFit(c.id, { month: { ym: v.ym, n: adj }, ...(y && y.fitYm === v.ym ? { year: { from: y.from, n: y.adj - (adj - v.adj), ym: v.ym } } : {}) });
              })} />}
          </div>
        </Box>

        {r && (
          <Box title={`${m} 혜택`} className="info-perks">
            {!v.fresh && v.reached !== null && !asking ? (
              <div className="prev-known mb-1 flex items-center justify-between gap-2 text-sm">
                <span className={v.reached ? "font-semibold text-toss-green" : "text-toss-sub"}>{v.reached ? `${prev}에 ${formatShort(v.reached)} 이상 썼어요 ✓` : `${prev}에 ${formatShort(r.tiers[0])}을 못 채워서 할인이 없어요`}</span>
                <button type="button" onClick={() => setAsking(true)} className="ask-again shrink-0 px-2 py-1 text-xs font-semibold text-toss-sub">바꾸기</button>
              </div>
            ) : v.fresh ? <p className="text-xs text-toss-sub mb-1">새 카드라 {Number(shiftMonth(c.issued!, 1).slice(5))}월까지는 실적 없이 받아요</p> : (
              <div className="ask-prev mb-1">
                <p className="text-sm text-toss-text mb-1.5">{r.limits.length ? `${prev} 실적` : `${prev}에 ${formatShort(r.tiers[0])} 이상 썼나요?`}{v.prevSpent > 0 && <span className="ml-1 text-xs text-toss-sub num">적은 지출 {formatKRW(v.prevSpent)}</span>}</p>
                <div className="flex flex-wrap gap-1.5">
                  {tierChoices.map(([label, n]) => {
                    const on = v.reached === n;
                    return <button key={n} type="button" aria-pressed={on} data-met={n} className={chip(on)}
                      onClick={() => { setAsking(false); if (met !== n) write(() => setCardMonth(c.id, prevYm, "met", n)); }}>{label}</button>;
                  })}
                </div>
              </div>
            )}
            {v.limits.map(({ group: g, limit, got, auto, hand }) => (
              <div key={g.key} data-limit={g.key} className="limit-row py-2">
                <button type="button" disabled={!limit} onClick={() => setEdit(edit === g.key ? null : g.key)} aria-expanded={edit === g.key} className="w-full text-left active:opacity-70">
                  <span className="flex items-baseline justify-between gap-2 text-sm"><span className="font-semibold text-toss-text">{g.icon} {g.label}</span>
                    <span className="num text-toss-sub whitespace-nowrap">{!hand && got > 0 && "예상 "}<b className="text-toss-text">{formatKRW(got)}</b> / {limit ? formatKRW(limit) : "없음"}</span></span>
                  {limit > 0 && <span className="block mt-1.5"><ProgressBar pct={(got / limit) * 100} barClass={got >= limit ? "bg-toss-green" : "bg-toss-blue"} track="bg-white" className="h-1.5" /></span>}
                </button>
                {edit === g.key && (
                  <>
                    <MoneyEdit id={`got_${g.key}`} label={`${m}에 받은 할인 금액`} start={got} onClose={() => setEdit(null)}
                      onSave={(n) => change(`${g.label} 받은 금액`, got, n, () => setCardMonth(c.id, v.ym, `got.${g.key}`, n === auto ? undefined : { n, auto }))} />
                    <ul className="mt-2 space-y-1 text-xs text-toss-sub leading-relaxed">{g.where.map((w) => <li key={w}>{w}</li>)}</ul>
                  </>
                )}
              </div>
            ))}
            {v.perks.map(perkRow)}
          </Box>
        )}

        {r?.gift && !past && giftRows(c, today).map((g) => {
          const old = g.year !== thisYear;
          const save = (gift: CardGift | undefined) => write(() => setCardGift(c.id, g.year, gift));
          const pick = (st: GiftState) => save(st === "before" || st === "none" ? { state: st } : { state: st, at: g.at ?? today, usedAt: st === "used" ? today : undefined });
          const min = `${g.year}-01-01`, max = old ? `${g.year}-12-31` : today;
          return (
            <Box key={g.year} title={`${r.gift!.icon} ${old ? "작년에 신청한" : "올해"} ${r.gift!.label}`} className="info-gift">
              <div className="flex flex-wrap gap-1.5">
                {(old ? (["asked", "used"] as GiftState[]) : (Object.keys(GIFT_LABEL) as GiftState[])).map((st) => (
                  <button key={st} type="button" data-gift={st} aria-pressed={g.state === st} className={chip(g.state === st)} onClick={() => { if (g.state !== st) pick(st); }}>{GIFT_LABEL[st]}</button>
                ))}
                {old && <button type="button" data-gift="delete" className={chip(false)} onClick={async () => { if (await confirm({ title: "작년 식사권을 지울까요?", message: `신청한 날 ${dayText(g.at!)}`, okText: "지우기" })) save(undefined); }}>지우기</button>}
              </div>
              {g.state === "asked" && g.at && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                  <label className="flex items-center gap-2 whitespace-nowrap text-toss-sub">신청한 날
                    <input type="date" aria-label="식사권 신청한 날" value={g.at} min={min} max={max} onChange={(e) => { const at = e.target.value; if (at >= min && at <= max) save({ state: "asked", at }); }}
                      className="bg-white text-toss-text text-base rounded-xl px-2 py-1.5 outline-none" /></label>
                  <span className="gift-until whitespace-nowrap font-semibold text-toss-text num">{dayText(giftUntil(g.at))}까지</span>
                </div>
              )}
              {g.state === "before" && <p className="mt-2 text-xs text-toss-sub">작년에 {formatShort(c.yearlyGoal || r.yearlyGoal)} 이상 썼으면 신청할 수 있어요 (발급 첫해는 50만원)</p>}
              {!old && !c.gifts?.[lastYear] && (
                <button type="button" data-gift="last" onClick={() => write(() => setCardGift(c.id, lastYear, { state: "asked", at: `${lastYear}-12-31` }))}
                  className="w-full mt-2 py-2 rounded-xl bg-white text-sm font-semibold text-toss-sub active:scale-[0.99]">작년에 신청하고 아직 안 썼어요</button>
              )}
            </Box>
          );
        })}

        {y && (
          <Box title={r?.gift ? `${y.name} 실적` : y.name} className="info-year"
            right={<span className="text-sm text-toss-sub num"><b className="text-toss-text">{y.spent === null ? "…" : formatKRW(y.spent)}</b> / {man(c.yearlyGoal)}</span>}>
            {y.spent !== null && (
              <>
                <ProgressBar pct={(y.spent / c.yearlyGoal) * 100} barClass={y.left ? "bg-toss-blue" : "bg-toss-green"} track="bg-white" />
                <p className="year-left mt-2 text-sm num">{y.left ? <><b className="text-toss-text">{formatKRW(y.left)}</b> 남음{!past && share > 0 && <span className="text-toss-sub"> · {y.monthsLeft > 1 ? `${y.monthsLeft}달 동안 한 달 ${formatShort(share)}씩` : "이번 달까지"}</span>}</> : <b className="text-toss-green">채움 ✓</b>}</p>
                <p className="mt-1 text-xs text-toss-sub">{yFrom === 1 ? "1~12월" : `${yFrom}월부터 1년`}로 세고 있어요{r?.gift && <span className="ml-1 font-semibold text-toss-amber">확인 필요</span>}</p>
                <div className="mt-2 border-t border-toss-border pt-1">
                  {row("1년 내역", () => onOpenList(c.name, `${Number(y.from.slice(0, 4))}년 ${yFrom}월부터`, "year"), `${v.yearTxs.length}건`, "open-year")}
                  {fitBtn("year")}
                  {edit === "year" && <MoneyEdit id="cardFitYear" label={`카드사 앱에 나온 ${yFrom}월부터 이용금액`} start={y.spent} onClose={() => setEdit(null)}
                    onSave={(n) => change("1년 실적", y.spent!, n, () => setCardFit(c.id, { year: { from: y.from, n: n - (y.spent! - y.adj), ym: v.ym } }))} />}
                </div>
              </>
            )}
          </Box>
        )}

        {r && !past && (v.received > 0 || c.fee > 0) && (
          <div className="info-received flex items-center justify-between gap-2 px-4 py-3 rounded-2xl bg-toss-bg text-sm num">
            <span className="text-toss-sub">올해 받은 혜택{c.fee > 0 && ` · 연회비 ${formatKRW(c.fee)}`}</span><b className="text-toss-text">{formatKRW(v.received)}</b>
          </div>
        )}

        {r && (
          <div className="px-1">
            <div className="flex items-center justify-between"><span className="text-xs text-toss-sub">혜택 확인한 날 {RULES_CHECKED.replaceAll("-", ".")}</span><HelpButton open={help} onClick={toggleHelp} label="카드 혜택 설명 보기" /></div>
            {help && (
              <HelpNote onClose={toggleHelp} className="mt-2">
                {r.notes.map((n) => <p key={n}>{n}</p>)}
                {r.gift && <p>식사권은 1년에 한 번이고, 기간 안에 신청하지 않으면 사라져요. 받은 혜택에는 {man(r.gift.value)}원으로 넣어요</p>}
                <p className="pt-1 font-bold text-toss-text">카드사에 확인할 것</p>
                {r.checks.map((n) => <p key={n}>{n}</p>)}
              </HelpNote>
            )}
          </div>
        )}
        <button type="button" onClick={onEdit} className="w-full py-3 rounded-xl bg-toss-bg text-sm font-bold text-toss-sub active:scale-[0.99]">카드 정보 고치기</button>
      </div>
    </Sheet>
  );
}
