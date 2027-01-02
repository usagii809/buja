// 🎁 이벤트로 받을 돈 (2027-01-02 태형: "이벤트로 할인받는 돈도 체크하면 좋겠어"): 목록 · 하나 크게 · 적기/고치기
// - 받은 돈은 '올해 받은 혜택'에만 더하고 부가 수입 · 예산엔 안 넣어요
import { useEffect, useRef, useState } from "react";
import { addCardEvents, deleteCardEvent, editCardEvent, newCardEventId, saveCardEvent, setCardEvent } from "../../data/db";
import { changeText, dayChange, editConfirm } from "../../lib/changes";
import { formatKRW, formatShort } from "../../lib/format";
import { offlineBlocked } from "../../lib/online";
import type { CardEvent, PayCard } from "../../lib/types";
import { inputClass, MoneyInput, primaryButton } from "../../ui/controls";
import { useFeedback } from "../../ui/feedback";
import { useReveal } from "../../ui/reveal";
import { Sheet, useOnce, useSubmitOnce } from "../../ui/Sheet";
import { SPENDER_BADGE } from "../expenses/TxRows";
import { dayText, shortDay, useCardWrite } from "./cardUi";
import { daysTo, eventsDue, eventsGot, eventState, presetEvents, presetLeft, type EventView } from "./events";
import { rulesOf } from "./rules";
import { SpecTable } from "./SpecTable";

/** 3월 31일 (해가 다르면 해까지) */
const day = (d: string, today: string) => (d.slice(0, 4) === today.slice(0, 4) ? shortDay(d) : dayText(d));
/** 목록에 보이는 한 줄 상태 */
export function eventLine(v: EventView, today: string): { text: string; tone: string } {
  const st = eventState(v, today), { e } = v;
  if (st === "got") return { text: `${day(e.got!.at, today)} 받음 ✓`, tone: "text-toss-green" };
  if (st === "late") return { text: `지급 확인 필요 · ${day(e.payAt!, today)} 예정`, tone: "text-toss-amber" };
  if (st === "pay") return { text: `조건 완료${e.payAt ? ` · ${day(e.payAt, today)} 지급 예정` : ""}`, tone: "text-toss-green" };
  if (st === "miss") return { text: `조건 마감 지남 (${day(e.due!, today)})`, tone: "text-toss-amber" };
  const left = e.due ? daysTo(e.due, today) : -1;
  return { text: [v.own ? "내 조건 완료" : v.left > 0 ? `${formatKRW(v.left)} 더 사용` : "조건 남음", e.due && `${day(e.due, today)}까지${left <= 7 ? ` (${left ? `${left}일 남음` : "오늘"})` : ""}`].filter(Boolean).join(" · "), tone: left >= 0 && left <= 7 ? "text-toss-amber" : "text-toss-sub" };
}

/** 이벤트 한 줄 (카드 창 · 목록 창) */
export function EventRow({ v, today, showCard, onOpen }: { v: EventView; today: string; showCard?: boolean; onOpen: () => void }) {
  const { text, tone } = eventLine(v, today), st = eventState(v, today);
  return (
    <button type="button" data-event={v.id} onClick={onOpen} className={`event-row w-full flex items-center gap-3 py-3 text-left border-b border-toss-border last:border-0 active:opacity-70 ${st === "miss" ? "opacity-60" : ""}`}>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-toss-text">{v.e.name}</span>
        {showCard && <span className="block truncate text-xs text-toss-sub">{v.card.name}</span>}
        <span className={`block text-xs num break-keep ${tone}`}>{text}</span>
      </span>
      <span className={`shrink-0 text-sm font-bold num ${st === "got" ? "text-toss-green" : "text-toss-text"}`}>{formatKRW(v.e.got?.amount ?? v.e.amount)} <b className="text-toss-blue">›</b></span>
    </button>
  );
}

/** 정해진 이벤트 묶음을 한 번에 넣는 버튼 (이미 다 있거나 마감이 지났으면 없음) */
export function PresetButton({ card, cards, today }: { card: PayCard; cards: PayCard[]; today: string }) {
  const { toast, confirm } = useFeedback();
  const preset = rulesOf(card.kind)?.events, items = presetLeft(cards, preset, today), total = items.reduce((s, x) => s + x.amount, 0);
  const add = useOnce(async () => {
    if (offlineBlocked()) return;
    if (!(await confirm({ title: `이벤트 ${items.length}건을 추가할까요?`, message: `${items.map((x) => `${x.name} ${formatKRW(x.amount)}`).join("\n")}\n조건 마감 ${day(items[0].due, today)} · 지급 예정 ${day(items[0].payAt, today)}`, okText: "추가하기", danger: false }))) return;
    try { await addCardEvents(card.id, presetEvents(items, Date.now())); toast(`🎁 이벤트 ${items.length}건을 추가했어요`); }
    catch (err) { console.error("이벤트 저장 오류:", err); toast("저장하지 못했어요. 다시 시도해 주세요"); }
  });
  if (!preset || !items.length) return null;
  return (
    <button type="button" data-event-preset={card.id} onClick={() => add()} className="w-full flex items-center gap-2 px-4 py-3.5 rounded-2xl bg-toss-blueLight text-left active:scale-[0.99] transition">
      <span className="min-w-0 flex-1"><span className="block text-sm font-bold text-toss-blue">{preset.label} {items.length}건 추가</span><span className="block text-xs text-toss-sub num">최대 {formatKRW(total)}</span></span>
      <b className="text-toss-blue">＋</b>
    </button>
  );
}

const Stat = ({ label, value, tone = "text-toss-text" }: { label: string; value: string; tone?: string }) => (
  <div className="flex-1 min-w-0 p-3.5 rounded-2xl bg-toss-bg"><div className="text-xs text-toss-sub">{label}</div><div className={`text-lg font-bold num ${tone}`}>{value}</div></div>
);

/** 모든 카드의 이벤트 */
export function EventsSheet({ list, cards, today, onOpen, onAdd, onClose }: { list: EventView[]; cards: PayCard[]; today: string; onOpen: (v: EventView) => void; onAdd: () => void; onClose: () => void }) {
  const parts: [string, EventView[]][] = [
    ["받을 돈", list.filter((v) => ["open", "pay", "late"].includes(eventState(v, today)))],
    ["받은 돈", list.filter((v) => v.e.got).sort((a, b) => b.e.got!.at.localeCompare(a.e.got!.at))],
    ["조건 마감 지남", list.filter((v) => eventState(v, today) === "miss")]
  ];
  return (
    <Sheet title="🎁 이벤트로 받을 돈" onClose={onClose}>
      <div className="events-sheet space-y-6">
        <div className="events-stats flex gap-2"><Stat label="받을 돈" value={formatKRW(eventsDue(list, today))} tone="text-toss-blue" /><Stat label="올해 받은 돈" value={formatKRW(eventsGot(list, today.slice(0, 4)))} /></div>
        {cards.map((c) => <PresetButton key={c.id} card={c} cards={cards} today={today} />)}
        {parts.filter(([, l]) => l.length).map(([title, l]) => (
          <section key={title}>
            <h4 className="text-base font-bold text-toss-text">{title}</h4>
            <div className="mt-2 px-4 rounded-2xl bg-toss-bg">{l.map((v) => <EventRow key={`${v.card.id}-${v.id}`} v={v} today={today} showCard onOpen={() => onOpen(v)} />)}</div>
          </section>
        ))}
        {!list.length && <p className="px-4 py-4 rounded-2xl bg-toss-bg text-sm text-toss-sub">등록한 이벤트 없음</p>}
        <button type="button" id="eventAddBtn" onClick={onAdd} className="w-full py-3 rounded-xl bg-toss-bg text-sm font-bold text-toss-sub active:scale-[0.99]">이벤트 직접 추가</button>
      </div>
    </Sheet>
  );
}

/** 저장을 기다리는 동안 이미 닫았으면 또 닫지 않아요 (뒤의 창까지 닫히지 않게) */
function useAlive() {
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  return alive;
}
/** 이 이벤트를 먼저 채워야 하는 이벤트 수 */
const waiters = (c: PayCard | undefined, id?: string) => (id ? Object.entries(c?.events ?? {}).filter(([k, e]) => k !== id && e.needs === id).length : 0);

/** 이벤트 하나: 조건 · 지급 · 받음 */
export function EventSheet({ v, today, onEdit, onClose }: { v: EventView; today: string; onEdit: () => void; onClose: () => void }) {
  const { write } = useCardWrite();
  const { toast, confirm } = useFeedback();
  const { e } = v, line = eventLine(v, today), need = Number(e.spend) || 0;
  const [form, setForm] = useState<{ at: string; amount: number } | null>(null);
  const [box, reveal] = useReveal();
  const saveGot = useOnce(async () => {
    if (!form) return;
    if (!form.at || form.at > today) { toast("받은 날을 확인해 주세요"); return; }
    if (form.amount <= 0) { toast("받은 금액을 적어 주세요"); return; }
    if (e.got) {
      const changes = changeText([dayChange("받은 날", e.got.at, form.at), ["받은 금액", formatKRW(e.got.amount), formatKRW(form.amount)]]);
      if (!changes) { setForm(null); return; }
      if (!(await confirm(editConfirm(changes)))) return;
    }
    if (await write(() => setCardEvent(v.card.id, v.id, "got", form))) setForm(null);
  });
  const undoGot = async () => { if (await confirm({ title: "받은 기록을 지울까요?", message: `${day(e.got!.at, today)} · ${formatKRW(e.got!.amount)}`, okText: "지우기" })) write(() => setCardEvent(v.card.id, v.id, "got", undefined)); };
  const remove = useOnce(async () => {
    const n = waiters(v.card, v.id);
    if (offlineBlocked() || !(await confirm({ title: "이 이벤트를 지울까요?", message: `${e.name} · ${formatKRW(e.amount)}${n ? `\n다른 ${n}건의 '먼저 채울 이벤트'에서도 빠져요.` : ""}`, okText: "지우기" }))) return;
    onClose();
    try {
      await deleteCardEvent(v.card.id, v.id);
      toast("이벤트를 지웠어요", { label: "되돌리기", onClick: () => { saveCardEvent(v.card.id, v.id, e).then(() => toast("되살렸어요")).catch(() => toast("되살리지 못했어요. 다시 시도해 주세요")); } });
    } catch { toast("지우지 못했어요. 다시 시도해 주세요"); }
  });
  const gray = "flex-1 py-3 rounded-xl bg-toss-bg text-sm font-bold text-toss-sub active:scale-[0.99]";
  return (
    <Sheet title={e.name} subtitle={v.card.name} onClose={onClose}>
      <div className="event-sheet space-y-6">
        <div className="flex gap-2"><Stat label={e.got ? "받은 금액" : "받을 금액"} value={formatKRW(e.got?.amount ?? e.amount)} tone={e.got ? "text-toss-green" : "text-toss-blue"} />{e.got ? <Stat label="받은 날" value={day(e.got.at, today)} /> : e.payAt ? <Stat label="지급 예정" value={day(e.payAt, today)} /> : null}</div>
        <p className={`event-state text-sm font-semibold num ${line.tone}`}>{line.text}</p>

        <section className="event-cond">
          <h4 className="text-base font-bold text-toss-text">조건</h4>
          <div className="mt-2 p-4 rounded-2xl bg-toss-bg space-y-3">
            {need > 0 && !e.got && (
              <div>
                <span className="relative block h-2.5 rounded-full bg-toss-border overflow-hidden"><span className={`progress-fill absolute inset-y-0 left-0 rounded-full ${v.left ? "bg-toss-blue" : "bg-toss-green"}`} style={{ width: `${Math.min(100, Math.max(0, (v.spent / need) * 100))}%` }} /></span>
                <div className="flex flex-wrap justify-between gap-x-2 mt-1.5 text-xs text-toss-sub num"><span>{formatKRW(v.spent)} / {formatShort(need)}</span><b className={v.left ? "text-toss-blue" : "text-toss-green"}>{v.left ? `${formatKRW(v.left)} 남음` : "달성 ✓"}</b></div>
              </div>
            )}
            <SpecTable rows={([
              e.condition && ["조건", e.condition],
              (e.from || e.due) && ["기간", [e.from && dayText(e.from), e.due && dayText(e.due)].filter(Boolean).join(" ~ ") + (e.from && !e.due ? "부터" : !e.from && e.due ? "까지" : "")],
              need > 0 && ["금액 기준", "앱에 이 카드로 적은 지출 (실적 제외 결제는 빼고)"],
              v.wait && ["먼저", `'${v.wait}' 조건부터`],
              e.memo && ["주의", e.memo]
            ].filter(Boolean)) as [string, string][]} />
            {!e.got && !(need > 0 && !v.left) && (
              <button type="button" data-event-met aria-pressed={!!e.met} onClick={() => write(() => setCardEvent(v.card.id, v.id, "met", e.met ? undefined : true))}
                className={`w-full py-3 rounded-xl text-sm font-bold transition active:scale-[0.99] ${e.met ? "bg-toss-green text-white" : "bg-toss-card text-toss-sub"}`}>{e.met ? "조건 완료 ✓" : "조건 완료로 표시"}</button>
            )}
          </div>
        </section>

        <section ref={box} className="event-got">
          {form ? (
            <div className="p-4 rounded-2xl bg-toss-bg space-y-3">
              <label className="flex items-center justify-between gap-2 text-sm text-toss-sub">받은 날
                <input type="date" aria-label="받은 날" value={form.at} max={today} onChange={(x) => setForm({ ...form, at: x.target.value })} className="bg-toss-card text-toss-text text-base rounded-xl px-3 py-2 outline-none" /></label>
              <label className="flex items-center justify-between gap-2 text-sm text-toss-sub">받은 금액
                <span className="relative"><MoneyInput id="eventGotAmount" value={form.amount} onChange={(amount) => setForm((f) => f && { ...f, amount })} className="w-40 bg-toss-card text-toss-text text-base font-bold num rounded-xl pl-3 pr-8 py-2 text-right outline-none focus:ring-2 focus:ring-toss-blue" /><span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm font-bold text-toss-sub">원</span></span></label>
              <div className="flex gap-2"><button type="button" onClick={() => setForm(null)} className="px-4 py-3 rounded-xl bg-toss-card text-sm font-bold text-toss-sub">취소</button><button type="button" id="eventGotSave" onClick={() => saveGot()} className="flex-1 py-3 rounded-xl bg-toss-blue text-white text-sm font-bold">저장</button></div>
            </div>
          ) : e.got ? (
            <div className="flex gap-2"><button type="button" onClick={(x) => { setForm(e.got!); reveal(x.currentTarget); }} className={gray}>받은 기록 수정</button><button type="button" onClick={undoGot} className={gray}>받은 기록 삭제</button></div>
          ) : (
            <button type="button" id="eventGotBtn" onClick={() => { setForm({ at: today, amount: e.amount }); reveal(null); }} className={`w-full ${v.met ? primaryButton : gray}`}>받은 날 · 금액 기록</button>
          )}
        </section>

        <div className="flex gap-2"><button type="button" id="eventEditBtn" onClick={onEdit} className={gray}>이벤트 수정</button><button type="button" id="eventDeleteBtn" onClick={() => remove()} className={`${gray} text-toss-red`}>삭제</button></div>
      </div>
    </Sheet>
  );
}

type Form = { card: string; name: string; amount: number; condition: string; spend: number; from: string; due: string; payAt: string; needs: string; memo: string };

/** 이벤트 적기 · 고치기 */
export function EventFormSheet({ cards, cardId, id, today, onClose }: { cards: PayCard[]; cardId?: string; id?: string; today: string; onClose: () => void }) {
  const { toast, confirm } = useFeedback();
  // 처음 열었을 때 것으로 (저장하는 동안 · 상대가 지워도 '추가' 창으로 바뀌지 않게)
  const [was] = useState(() => (id ? cards.find((c) => c.id === cardId)?.events?.[id] : undefined));
  const alive = useAlive();
  const [f, setF] = useState<Form>(() => ({
    card: cardId ?? cards[0]?.id ?? "", name: was?.name ?? "", amount: Number(was?.amount) || 0, condition: was?.condition ?? "", spend: Number(was?.spend) || 0,
    from: was ? was.from ?? "" : today, due: was?.due ?? "", payAt: was?.payAt ?? "", needs: was?.needs ?? "", memo: was?.memo ?? ""
  }));
  const [box, reveal] = useReveal();
  const set = (patch: Partial<Form>) => setF((x) => ({ ...x, ...patch }));
  const others = Object.entries(cards.find((c) => c.id === f.card)?.events ?? {}).filter(([k, e]) => k !== id && (!id || e.needs !== id));
  const submit = useSubmitOnce(async () => {
    if (offlineBlocked()) return;
    const name = f.name.trim();
    if (!name) { toast("이벤트 이름을 적어 주세요"); return; }
    if (f.amount <= 0) { toast("받을 금액을 적어 주세요"); return; }
    if (f.spend > 0 && f.due && f.from && f.due < f.from) { toast("마감일이 시작일보다 빨라요"); return; }
    const needs = others.some(([k]) => k === f.needs) ? f.needs : undefined;
    const next: CardEvent = {
      ...was, name, amount: f.amount, condition: f.condition.trim() || undefined, spend: f.spend > 0 ? f.spend : undefined, from: (f.spend > 0 && f.from) || undefined,
      due: f.due || undefined, payAt: f.payAt || undefined, needs, memo: f.memo.trim() || undefined, createdAt: was?.createdAt ?? Date.now()
    };
    if (was) {
      const nameOf = (k?: string) => (k ? cards.flatMap((c) => Object.entries(c.events ?? {})).find(([x]) => x === k)?.[1].name ?? "" : "");
      const changes = changeText([
        ["이름", was.name, name], ["카드", cards.find((c) => c.id === cardId)?.name, cards.find((c) => c.id === f.card)?.name], ["받을 금액", formatKRW(was.amount), formatKRW(next.amount)],
        ["조건", was.condition, next.condition], ["이용 금액", was.spend ? formatKRW(was.spend) : "", next.spend ? formatKRW(next.spend) : ""], dayChange("시작일", was.from ?? "", next.from ?? ""),
        dayChange("조건 마감", was.due ?? "", next.due ?? ""), dayChange("지급 예정", was.payAt ?? "", next.payAt ?? ""), ["먼저 채울 것", nameOf(was.needs), nameOf(next.needs)], ["주의할 점", was.memo, next.memo],
        f.card !== cardId && waiters(cards.find((c) => c.id === cardId), id) > 0 && "남은 이벤트의 '먼저 채울 것' 연결 해제"
      ]);
      if (!changes) { onClose(); return; }
      if (!(await confirm(editConfirm(changes)))) return;
    }
    try {
      if (was) { if (!(await editCardEvent(cardId!, id!, f.card, was, next))) { toast("그사이 지워진 이벤트예요"); return; } }
      else await saveCardEvent(f.card, newCardEventId(), next);
      toast(was ? "이벤트를 수정했어요" : `🎁 ${name} 추가했어요`);
      if (alive.current) onClose();
    }
    catch (err) { console.error("이벤트 저장 오류:", err); toast("저장하지 못했어요. 다시 시도해 주세요"); }
  });
  const label = "block text-sm font-medium text-toss-sub mb-1.5";
  const text = (key: "name" | "condition" | "memo", title: string, placeholder: string, max: number, optional = true) => (
    <div><label htmlFor={`event-${key}`} className={label}>{title}{optional && <span className="font-normal"> (선택)</span>}</label>
      <input id={`event-${key}`} {...(optional ? { "data-optional": true } : {})} maxLength={max} autoComplete="off" placeholder={placeholder} value={f[key]} onChange={(e) => set({ [key]: e.target.value })} className={inputClass} /></div>
  );
  const money = (key: "amount" | "spend", title: string, placeholder: string, optional = false) => (
    <div><label htmlFor={`event-${key}`} className={label}>{title}{optional && <span className="font-normal"> (선택)</span>}</label>
      <div className="relative"><MoneyInput id={`event-${key}`} {...(optional ? { "data-optional": true } : {})} placeholder={placeholder} value={f[key]} onChange={(n) => { set({ [key]: n }); if (key === "spend") reveal(document.activeElement); }} className={`${inputClass} font-bold num pr-9`} /><span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-toss-sub">원</span></div></div>
  );
  const date = (key: "from" | "due" | "payAt", title: string) => (
    <div className="min-w-0"><label htmlFor={`event-${key}`} className={label}>{title}</label><input id={`event-${key}`} type="date" value={f[key]} onChange={(e) => set({ [key]: e.target.value })} className={`${inputClass} num block min-w-0 max-w-full appearance-none`} /></div>
  );
  return (
    <Sheet title={was ? "이벤트 수정" : "🎁 이벤트 추가"} onClose={onClose} nextOnDone={was ? undefined : "empty"} footer={<button type="submit" form="eventForm" className={primaryButton}>{was ? "수정하기" : "추가하기"}</button>}>
      <form id="eventForm" onSubmit={submit} className="event-form space-y-5">
        {cards.length > 1 && (
          <div><span className={label}>카드</span>
            <div className="flex flex-wrap gap-2">
              {cards.map((c) => (
                <button key={c.id} type="button" data-event-card={c.id} aria-pressed={f.card === c.id} onClick={() => { if (f.card !== c.id) set({ card: c.id, needs: "" }); }} className={`max-w-full flex items-center gap-1.5 px-2.5 py-2 rounded-xl border text-sm font-bold transition active:scale-95 ${f.card === c.id ? "bg-toss-blueLight border-toss-blue text-toss-blue" : "bg-toss-card border-toss-border text-toss-sub"}`}>
                  <span className={`shrink-0 px-1 py-0.5 rounded text-[11px] leading-none ${SPENDER_BADGE[c.owner]}`}>{c.owner}</span><span className="min-w-0 truncate">{c.name}</span>
                </button>
              ))}
            </div></div>
        )}
        {text("name", "이벤트 이름", "예: 신규 발급 캐시백", 30, false)}
        {money("amount", "받을 금액", "0")}
        {text("condition", "조건", "예: 관리비 자동납부", 60)}
        <div ref={box} className="space-y-5">
          {money("spend", "카드 이용 금액 조건", "없음", true)}
          {f.spend > 0 && date("from", "이용 금액을 세기 시작하는 날")}
        </div>
        <div className="grid grid-cols-2 gap-2">{date("due", "조건 마감일")}{date("payAt", "지급 예정일")}</div>
        {others.length > 0 && (
          <div><label htmlFor="event-needs" className={label}>먼저 채울 이벤트 <span className="font-normal">(선택)</span></label>
            <select id="event-needs" value={f.needs} onChange={(e) => set({ needs: e.target.value })} className={inputClass}><option value="">없음</option>{others.map(([k, e]) => <option key={k} value={k}>{e.name}</option>)}</select></div>
        )}
        {text("memo", "주의할 점", "예: 마케팅 동의 유지", 120)}
      </form>
    </Sheet>
  );
}
