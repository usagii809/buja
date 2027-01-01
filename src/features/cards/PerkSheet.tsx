// 💳 혜택 하나 (카드 창에서 누르면 · v3.5.197): 어느 결제에서 받았는지 · 빠진 결제 추가 · 식사권 신청
import { useState, type ReactNode } from "react";
import { setCardGift, setCardMonth, setCardPick } from "../../data/db";
import { formatKRW, formatShort } from "../../lib/format";
import type { CardGift, GiftState } from "../../lib/types";
import { Sheet } from "../../ui/Sheet";
import { GIFT_LABEL, giftRows, giftUntil, matches, perkOpen, type CardView, type Extra } from "./benefits";
import { chip, md, MoneyEdit, useCardWrite } from "./cardUi";
import { dayText } from "./CardsCard";
import type { Pay } from "./estimate";

const Stat = ({ label, value }: { label: string; value: string }) => (
  <div className="flex-1 min-w-0 p-3.5 rounded-2xl bg-toss-bg"><div className="text-xs text-toss-sub">{label}</div><div className="text-lg font-bold text-toss-text num">{value}</div></div>
);
const Part = ({ title, sub, name, children }: { title: string; sub?: string; name: string; children: ReactNode }) => (
  <section className={name}><h4 className="text-base font-bold text-toss-text">{title}</h4>{sub && <p className="text-xs text-toss-sub num">{sub}</p>}<div className="mt-2">{children}</div></section>
);

export function PerkSheet({ v, item, today, onOpenPay, onClose }: {
  v: CardView; item: string; today: string;
  /** 그 지출 열기 */
  onOpenPay: (pay: Pay) => void;
  onClose: () => void;
}) {
  const { write, change, confirm } = useCardWrite();
  const [edit, setEdit] = useState(false);
  const c = v.card, r = v.rules, m = `${Number(v.ym.slice(5))}월`, thisYear = today.slice(0, 4), yearName = v.ym.slice(0, 4) === thisYear ? "올해" : `${v.ym.slice(0, 4)}년`;

  /** 결제 한 줄 (이름을 누르면 그 지출) */
  const payRow = (p: Pay, right?: string, button?: ReactNode) => (
    <div key={p.id} className="pay-row flex items-center gap-2 py-2.5 border-b border-toss-border last:border-0">
      <button type="button" onClick={() => onOpenPay(p)} className="min-w-0 flex-1 text-left active:opacity-70">
        <span className="block truncate text-sm font-semibold text-toss-text">{p.memo || "사용처 없음"}</span>
        <span className="block text-xs text-toss-sub num">{md(p.date)} · {formatKRW(p.paid)}</span>
      </button>
      {right && <b className="shrink-0 text-sm text-toss-green num">{right}</b>}
      {button}
    </div>
  );
  const list = (rows: ReactNode) => <div className="px-4 rounded-2xl bg-toss-bg">{rows}</div>;
  const empty = (text: string) => <p className="px-4 py-4 rounded-2xl bg-toss-bg text-sm text-toss-sub">{text}</p>;

  // 🍽️ 식사권
  const g = item.startsWith("gift") ? giftRows(c, today).find((x) => x.year === item.slice(4)) : undefined;
  if (r?.gift && g) {
    const old = g.year !== thisYear, last = String(Number(thisYear) - 1), min = `${g.year}-01-01`, max = old ? `${g.year}-12-31` : today;
    const save = (gift: CardGift | undefined) => write(() => setCardGift(c.id, g.year, gift));
    const pick = (st: GiftState) => save(st === "before" || st === "none" ? { state: st } : { state: st, at: g.at ?? today, usedAt: st === "used" ? today : undefined });
    return (
      <Sheet title={`${r.gift.icon} ${old ? "작년에 신청한" : "올해"} ${r.gift.label}`} subtitle="1년에 1번" onClose={onClose}>
        <div className="info-gift space-y-4">
          <div className="grid grid-cols-2 gap-2">
            {(old ? (["asked", "used"] as GiftState[]) : (Object.keys(GIFT_LABEL) as GiftState[])).map((st) => (
              <button key={st} type="button" data-gift={st} aria-pressed={g.state === st} className={chip(g.state === st)} onClick={() => { if (g.state !== st) pick(st); }}>{GIFT_LABEL[st]}</button>
            ))}
          </div>
          {g.state === "asked" && g.at && (
            <div className="flex flex-wrap items-center justify-between gap-2 p-4 rounded-2xl bg-toss-bg text-sm">
              <label className="flex items-center gap-2 whitespace-nowrap text-toss-sub">신청일
                <input type="date" aria-label="식사권 신청일" value={g.at} min={min} max={max} onChange={(e) => { const at = e.target.value; if (at >= min && at <= max) save({ state: "asked", at }); }}
                  className="bg-white text-toss-text text-base rounded-xl px-2 py-1.5 outline-none" /></label>
              <span className="gift-until whitespace-nowrap font-semibold text-toss-text num">{dayText(giftUntil(g.at))}까지</span>
            </div>
          )}
          {g.state === "before" && <p className="text-sm text-toss-sub">신청 조건: 작년 {formatShort(c.yearlyGoal || r.yearlyGoal)} 이상 사용 (발급 첫해는 50만원)</p>}
          {!old && !c.gifts?.[last] && (
            <button type="button" data-gift="last" onClick={() => { write(() => setCardGift(c.id, last, { state: "asked", at: `${last}-12-31` })); onClose(); }}
              className="w-full py-3 rounded-xl bg-toss-bg text-sm font-semibold text-toss-sub active:scale-[0.99]">작년 신청분 추가 (아직 미사용)</button>
          )}
          {old && <button type="button" data-gift="delete" onClick={async () => { if (await confirm({ title: "작년 식사권을 지울까요?", message: `신청일 ${dayText(g.at!)}`, okText: "지우기" })) { save(undefined); onClose(); } }}
            className="w-full py-3 rounded-xl bg-toss-bg text-sm font-semibold text-toss-sub active:scale-[0.99]">삭제</button>}
        </div>
      </Sheet>
    );
  }

  // 한도로 받는 할인 (신한)
  const l = v.limits.find((x) => x.group.key === item);
  if (l) {
    return (
      <Sheet title={`${l.group.icon} ${l.group.label}`} subtitle={`${c.name} · ${m}`} onClose={onClose}>
        <div className="space-y-6">
          <div className="flex gap-2"><Stat label={l.hand ? "받은 할인" : "예상 할인"} value={formatKRW(l.got)} /><Stat label="남은 한도" value={l.limit ? formatKRW(Math.max(0, l.limit - l.got)) : "없음"} /></div>
          <Part name="perk-pays" title="할인받은 결제" sub={l.hits.length ? "사용처 이름으로 계산한 예상 금액" : undefined}>
            {l.hits.length ? list(l.hits.map((h) => payRow(h.pay, formatKRW(h.off)))) : empty("없음")}
            {l.limit > 0 && <button type="button" data-fit="got" aria-expanded={edit} onClick={() => setEdit(!edit)} className="w-full mt-2 py-3 rounded-xl bg-toss-bg text-sm font-semibold text-toss-sub active:scale-[0.99]">카드사 앱 금액 반영</button>}
            {edit && <MoneyEdit id={`got_${item}`} label={`${m}에 받은 할인 금액`} start={l.got} onClose={() => setEdit(false)}
              onSave={(n) => change(`${l.group.label} 받은 금액`, l.got, n, () => setCardMonth(c.id, v.ym, `got.${item}`, n === l.auto ? undefined : { n, auto: l.auto }))} />}
          </Part>
          <Part name="perk-where" title="할인 대상"><ul className="space-y-1.5 text-sm text-toss-sub leading-relaxed">{l.group.where.map((w) => <li key={w}>{w}</li>)}</ul></Part>
        </div>
      </Sheet>
    );
  }

  // 횟수로 받는 혜택
  const p = v.perks.find((x) => x.perk.key === item);
  if (!p) return <Sheet title="혜택" onClose={onClose}>{empty("없음")}</Sheet>;
  const { perk } = p, open = perkOpen(v, perk), closed = open === false;
  const setPay = (x: Pay, on: boolean) => write(() => setCardPick(c.id, item, x.id, (matches(perk, x) && x.paid >= (perk.min || 1)) === on ? undefined : on));
  const setExtra = (e: Extra, d: number) => write(() => setCardMonth(c.id, e.ym, `uses.${item}`, e.n + d <= 0 ? undefined : { n: e.auto + e.n + d, auto: e.auto }));
  const nameOf = (x: Pay) => `${x.memo || "사용처 없음"} ${md(x.date)}`;
  const btn = (text: string, label: string, onClick: () => void, main: boolean, disabled = false) => (
    <button type="button" aria-label={label} disabled={disabled} onClick={onClick} className={`shrink-0 px-3.5 py-2.5 rounded-xl text-sm font-bold active:scale-95 transition disabled:opacity-40 ${main ? "bg-toss-blue text-white" : "bg-white text-toss-sub"}`}>{text}</button>
  );
  return (
    <Sheet title={`${perk.icon} ${perk.label}`} subtitle={perk.info} onClose={onClose}>
      <div className="space-y-6">
        <div className="perk-stats flex gap-2">
          {perk.month && <Stat label={m} value={closed ? "없음" : `${Math.min(p.left, perk.month - p.usedMonth)}번 남음`} />}
          {perk.year && <Stat label={yearName} value={`${perk.year - p.usedYear}번 남음`} />}
        </div>
        {open === null && <p className="text-xs font-semibold text-toss-amber">지난달 실적 확인 필요</p>}
        {perk.unsure && <p className="text-xs font-semibold text-toss-amber">횟수 · 조건은 카드사 확인 필요</p>}
        <Part name="perk-pays" title={perk.off ? "할인받은 결제" : "사용 기록"}>
          {p.pays.length || p.extras.length ? list(<>
            {p.pays.map((x) => payRow(x, perk.off && open !== null ? formatKRW(perk.off) : undefined, btn("제외", `${nameOf(x)} 제외`, () => setPay(x, false), false)))}
            {p.extras.map((e) => <div key={e.ym} className="extra-row flex items-center gap-2 py-2.5 border-b border-toss-border last:border-0"><span className="flex-1 text-sm font-semibold text-toss-text">{perk.month ? "" : `${Number(e.ym.slice(5))}월 `}{perk.match ? "기록에 없는 결제" : "사용"} {e.n}번</span>{btn("제외", `${Number(e.ym.slice(5))}월 기록에 없는 사용 제외`, () => setExtra(e, -1), false)}</div>)}
          </>) : empty(closed ? "지난달 실적 미달로 할인 없음" : "없음")}
        </Part>
        {!closed && (
          <Part name="perk-others" title={perk.match ? "빠진 결제 추가" : "사용 추가"} sub={perk.match ? `${m}${(perk.min || 1) > 1 ? ` · ${formatShort(perk.min!)} 이상` : ""} 결제` : undefined}>
            {p.others.length > 0 && list(p.others.map((x) => payRow(x, undefined, btn("추가", `${nameOf(x)} 추가`, () => setPay(x, true), true, p.left <= 0))))}
            <button type="button" data-extra="add" disabled={p.left <= 0} onClick={() => setExtra(p.now, 1)} className="w-full mt-2 py-3 rounded-xl bg-toss-bg text-sm font-semibold text-toss-sub disabled:opacity-40 active:scale-[0.99]">{perk.match ? "기록에 없는 결제에서 사용" : "1번 사용 추가"}</button>
          </Part>
        )}
      </div>
    </Sheet>
  );
}
