// 💳 혜택 하나 (카드 창에서 누르면 · v3.5.197): 어느 결제에서 받았는지 · 빠진 결제 추가/제외 · 자세한 조건 · 식사권 신청
import { useState, type ReactNode } from "react";
import { setCardGift, setCardMonth, setCardPick } from "../../data/db";
import { formatKRW, formatShort } from "../../lib/format";
import type { CardGift, GiftState } from "../../lib/types";
import { useFeedback } from "../../ui/feedback";
import { Sheet } from "../../ui/Sheet";
import { checkWhy, closedWhy, GIFT_LABEL, giftRows, giftUntil, matches, perkOpen, type CardView, type Extra, type OtherPay } from "./benefits";
import { chip, dayText, md, MoneyEdit, shortDay, useCardWrite } from "./cardUi";
import type { Hit, Pay } from "./estimate";
import { AreaList, AskBox, SpecTable } from "./SpecTable";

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
  const { choose } = useFeedback();
  const [edit, setEdit] = useState(false);
  /** 빠진 결제 중 할인과 상관없어 보이는 것까지 */
  const [all, setAll] = useState(false);
  const c = v.card, r = v.rules, m = `${Number(v.ym.slice(5))}월`, thisYear = today.slice(0, 4), yearName = v.ym.slice(0, 4) === thisYear ? "올해" : `${v.ym.slice(0, 4)}년`;

  /** 결제 한 줄 (이름을 누르면 그 지출) */
  const payRow = (p: Pay, right?: string, button?: ReactNode, tag?: string) => (
    <div key={p.id} className="pay-row flex items-center gap-2 py-2.5 border-b border-toss-border last:border-0">
      <button type="button" onClick={() => onOpenPay(p)} className="min-w-0 flex-1 text-left active:opacity-70">
        <span className="block truncate text-sm font-semibold text-toss-text">{p.memo || "사용처 없음"}</span>
        <span className="block text-xs text-toss-sub num">{md(p.date)} · {formatKRW(p.paid)}{tag && ` · ${tag}`}</span>
      </button>
      {right && <b className="shrink-0 text-sm text-toss-green num">{right}</b>}
      {button}
    </div>
  );
  const nameOf = (x: Pay) => `${x.memo || "사용처 없음"} ${md(x.date)}`;
  const btn = (text: string, label: string, onClick: () => void, main: boolean, disabled = false) => (
    <button type="button" aria-label={label} disabled={disabled} onClick={onClick} className={`shrink-0 px-3.5 py-2.5 rounded-xl text-sm font-bold active:scale-95 transition disabled:opacity-40 ${main ? "bg-toss-blue text-white" : "bg-white text-toss-sub"}`}>{text}</button>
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
          {!old && !c.gifts?.[last] && (
            <button type="button" data-gift="last" onClick={() => { write(() => setCardGift(c.id, last, { state: "asked", at: `${last}-12-31` })); onClose(); }}
              className="w-full py-3 rounded-xl bg-toss-bg text-sm font-semibold text-toss-sub active:scale-[0.99]">작년 신청분 추가 (아직 미사용)</button>
          )}
          {old && <button type="button" data-gift="delete" onClick={async () => { if (await confirm({ title: "작년 식사권을 지울까요?", message: `신청일 ${dayText(g.at!)}`, okText: "지우기" })) { save(undefined); onClose(); } }}
            className="w-full py-3 rounded-xl bg-toss-bg text-sm font-semibold text-toss-sub active:scale-[0.99]">삭제</button>}
          <Part name="perk-spec" title="조건"><div className="p-4 rounded-2xl bg-toss-bg"><SpecTable rows={r.gift.spec} /></div></Part>
        </div>
      </Sheet>
    );
  }

  // 💰 월 리워드 (지난달 실적만으로)
  if (item === "reward" && r?.reward && v.reward) {
    return (
      <Sheet title={`${r.reward.icon} ${r.reward.label}`} subtitle={`${c.name} · ${m}`} onClose={onClose}>
        <div className="space-y-6">
          <div className="flex gap-2"><Stat label="받을 금액" value={v.reward.off ? formatKRW(v.reward.off) : "없음"} />{v.reward.off > 0 && <Stat label="지급 예정" value={shortDay(v.reward.payAt)} />}</div>
          <Part name="perk-spec" title="조건"><div className="p-4 rounded-2xl bg-toss-bg"><SpecTable rows={r.reward.spec} /></div></Part>
        </div>
      </Sheet>
    );
  }

  // 한도로 받는 할인 (신한)
  const l = v.limits.find((x) => x.group.key === item);
  if (l) {
    const areaName = (key?: string) => l.group.areas.find((a) => a.key === key)?.label, pickPay = (pay: Pay, to: string | false | undefined) => write(() => setCardPick(c.id, item, pay.id, to, to ? v.limits.map((x) => x.group.key).filter((k) => k !== item && typeof c.picks?.[k]?.[pay.id] === "string") : []));
    const hitRow = (h: Hit) => payRow(h.pay, h.off ? formatKRW(h.off) : "0원", btn("제외", `${nameOf(h.pay)} 제외`, () => pickPay(h.pay, h.hand && !h.auto ? undefined : false), false), `${areaName(h.area)}${h.twice ? " · 매월 1일 2배" : ""}${h.off ? "" : " · 한도 초과"}`);
    const WHY = { time: "시간 확인", ask: "조건 확인", count: "횟수 초과", out: "제외함" };
    const add = async (o: OtherPay) => {
      if (o.why === "out") { pickPay(o.pay, undefined); return; }
      const area = o.area ?? (l.group.areas.length === 1 ? l.group.areas[0].key : await choose({ title: "어떤 할인인가요?", message: nameOf(o.pay), choices: l.group.areas.map((a) => ({ key: a.key, label: a.label })) }));
      if (area) pickPay(o.pay, area);
    };
    // 먼저 보여줄 것: 확인하면 넣을 수 있는 것 · 내가 뺀 것 · 넣었는데 횟수를 넘긴 것
    const isNear = (o: OtherPay) => !!o.why && (o.why !== "count" || !!o.hand), near = l.others.filter(isNear), rest = l.others.filter((o) => !isNear(o));
    const addBtn = (o: OtherPay) => (o.hand ? btn("취소", `${nameOf(o.pay)} 추가 취소`, () => pickPay(o.pay, undefined), false) : btn("추가", `${nameOf(o.pay)} 추가`, () => { add(o); }, true));
    const asks = (r?.asks ?? []).filter((a) => l.group.areas.some((x) => x.ask === a.key) && c.answers?.[a.key] === undefined);
    return (
      <Sheet title={`${l.group.icon} ${l.group.label}`} subtitle={`${c.name} · ${m}`} onClose={onClose}>
        <div className="space-y-6">
          <div className="perk-stats flex gap-2"><Stat label={l.hand ? "받은 할인" : "예상 할인"} value={formatKRW(l.got)} /><Stat label="남은 한도" value={l.limit ? formatKRW(Math.max(0, l.limit - l.got)) : "없음"} /></div>
          <Part name="perk-pays" title="할인받은 결제" sub={l.hits.length ? "사용처 이름으로 계산한 예상 금액" : undefined}>
            {l.hits.length + l.over.length ? list([...l.hits, ...l.over].map(hitRow)) : empty(l.limit ? "없음" : v.reached === null ? "지난달 실적 확인 필요" : "지난달 실적 미달로 할인 없음")}
            {l.limit > 0 && <button type="button" data-fit="got" aria-expanded={edit} onClick={() => setEdit(!edit)} className="w-full mt-2 py-3 rounded-xl bg-toss-bg text-sm font-semibold text-toss-sub active:scale-[0.99]">카드사 앱 금액 반영</button>}
            {edit && <MoneyEdit id={`got_${item}`} label={`${m}에 받은 할인 금액`} start={l.got} onClose={() => setEdit(false)}
              onSave={(n) => change(`${l.group.label} 받은 금액`, l.got, n, () => setCardMonth(c.id, v.ym, `got.${item}`, n === l.auto ? undefined : { n, auto: l.auto, at: Date.now() }))} />}
          </Part>
          {asks.map((a) => <AskBox key={a.key} v={v} ask={a} />)}
          <Part name="perk-areas" title="할인 대상" sub={l.group.double ? "매월 1일은 첫 결제 할인율 2배" : undefined}>
            <AreaList areas={l.group.areas} double={l.group.double} views={l.areas} left={l.limit ? l.limit - l.got : undefined} asks={r?.asks} v={v} />
          </Part>
          {l.others.length > 0 && (
            <Part name="perk-others" title="빠진 결제 추가" sub="무이자할부 · 간편결제 이름으로 찍힌 결제는 할인 제외">
              {(near.length > 0 || all) && list((all ? [...near, ...rest] : near).map((o) => payRow(o.pay, undefined, addBtn(o), o.why && [areaName(o.area), WHY[o.why]].filter(Boolean).join(" · "))))}
              {!all && rest.length > 0 && <button type="button" data-others="all" onClick={() => setAll(true)} className="w-full mt-2 py-3 rounded-xl bg-toss-bg text-sm font-semibold text-toss-sub active:scale-[0.99]">다른 결제 {rest.length}건 보기</button>}
            </Part>
          )}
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
  const ask = r?.asks.find((a) => a.key === perk.ask), why = closedWhy(v, perk), asking = !!ask && c.answers?.[ask.key] === undefined;
  return (
    <Sheet title={`${perk.icon} ${perk.label}`} subtitle={perk.info} onClose={onClose}>
      <div className="space-y-6">
        <div className="perk-stats flex gap-2">
          {perk.month && <Stat label={m} value={closed ? "없음" : `${Math.min(p.left, perk.month - p.usedMonth)}번 남음`} />}
          {perk.year && <Stat label={yearName} value={`${perk.year - p.usedYear}번 남음`} />}
        </div>
        {open === null && !asking && <p className="text-xs font-semibold text-toss-amber">{checkWhy(v, perk)}</p>}
        {ask && asking && <AskBox v={v} ask={ask} />}
        <Part name="perk-pays" title={perk.off ? `${perk.word ?? "할인"}받은 결제` : "사용 기록"}>
          {p.pays.length || p.extras.length ? list(<>
            {p.pays.map((x) => payRow(x, perk.off && open !== null ? formatKRW(perk.off) : undefined, btn("제외", `${nameOf(x)} 제외`, () => setPay(x, false), false)))}
            {p.extras.map((e) => <div key={e.ym} className="extra-row flex items-center gap-2 py-2.5 border-b border-toss-border last:border-0"><span className="flex-1 text-sm font-semibold text-toss-text">{perk.month ? "" : `${Number(e.ym.slice(5))}월 `}{perk.match ? "기록에 없는 결제" : "사용"} {e.n}번</span>{btn("제외", `${Number(e.ym.slice(5))}월 기록에 없는 사용 제외`, () => setExtra(e, -1), false)}</div>)}
          </>) : empty(closed ? `사용 불가 · ${why}` : "없음")}
        </Part>
        {!closed && (
          <Part name="perk-others" title={perk.match ? "빠진 결제 추가" : "사용 추가"} sub={perk.match ? `${m}${(perk.min || 1) > 1 ? ` · ${formatShort(perk.min!)} 이상` : ""} 결제` : undefined}>
            {p.others.length > 0 && list(p.others.map((x) => payRow(x, undefined, btn("추가", `${nameOf(x)} 추가`, () => setPay(x, true), true, p.left <= 0))))}
            <button type="button" data-extra="add" disabled={p.left <= 0} onClick={() => setExtra(p.now, 1)} className="w-full mt-2 py-3 rounded-xl bg-toss-bg text-sm font-semibold text-toss-sub disabled:opacity-40 active:scale-[0.99]">{perk.match ? "기록에 없는 결제에서 사용" : "1번 사용 추가"}</button>
          </Part>
        )}
        <Part name="perk-spec" title="조건"><div className="p-4 rounded-2xl bg-toss-bg"><SpecTable rows={perk.spec} unsure={perk.unsure} /></div></Part>
        {ask && !asking && <AskBox v={v} ask={ask} />}
      </div>
    </Sheet>
  );
}
