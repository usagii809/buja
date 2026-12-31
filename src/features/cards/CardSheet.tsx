// 💳 카드 등록 · 고치기 · 지우기 (나 탭 › 카드 · v3.2.185). 카드 번호는 적지 않아요
import { useState } from "react";
import { addCard, deleteCard, restoreCard, updateCard, type CardInput } from "../../data/db";
import { changeText, editConfirm } from "../../lib/changes";
import { CATEGORY_MAP, normalizeCategory, visibleCategories } from "../../lib/categories";
import { todayStr } from "../../lib/dates";
import { formatKRW, formatShort } from "../../lib/format";
import { offlineBlocked } from "../../lib/online";
import type { PayCard } from "../../lib/types";
import { MoneyInput } from "../../ui/controls";
import { useFeedback } from "../../ui/feedback";
import { useReveal } from "../../ui/reveal";
import { Sheet, useOnce, useSubmitOnce } from "../../ui/Sheet";
import { SPENDER_BADGE } from "../expenses/TxRows";
import { CARD_PRESETS, feeDayLabel, feeDays, sortCards } from "./calc";

const emptyForm = (owner: PayCard["owner"]): CardInput => ({ name: "", owner, fee: 0, feeMonth: 0, feeDay: 0, feeCategory: "livingOther", monthlyGoal: 0, yearlyGoal: 0, yearlyName: "", yearlyFrom: 1 });
const formOf = (c: PayCard): CardInput => ({
  name: c.name, owner: c.owner, fee: Number(c.fee) || 0, feeMonth: Number(c.feeMonth) || 0, feeDay: Number(c.feeDay) || 0, feeCategory: normalizeCategory(c.feeCategory || "livingOther"),
  monthlyGoal: Number(c.monthlyGoal) || 0, yearlyGoal: Number(c.yearlyGoal) || 0, yearlyName: c.yearlyName || "", yearlyFrom: Number(c.yearlyFrom) || 1, kind: c.kind
});
const catName = (k?: string) => CATEGORY_MAP[normalizeCategory(k || "livingOther")].short;
const money = (n: number) => (n > 0 ? formatKRW(n) : "");

export function CardSheet({ cards, myName, onClose }: { cards: PayCard[]; myName?: string; onClose: () => void }) {
  const { toast, confirm } = useFeedback();
  const me: PayCard["owner"] = myName === "경은" ? "경은" : "태형";
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<CardInput>(() => emptyForm(me));
  const [formBox, revealForm] = useReveal<HTMLFormElement>();
  const [yearBox, revealYear] = useReveal();
  const set = (patch: Partial<CardInput>) => setForm((f) => ({ ...f, ...patch }));
  const reset = () => { setEditingId(null); setForm(emptyForm(me)); };
  const list = sortCards(cards);
  // 숨긴 항목은 빼되, 지금 고른 항목은 보여요
  const cats = visibleCategories();
  const feeCat = normalizeCategory(form.feeCategory || "livingOther");
  if (!cats.some((c) => c.key === feeCat)) cats.push(CATEGORY_MAP[feeCat]);
  // 아직 등록 안 한 우리 카드 (눌러서 채우기)
  const presets = editingId ? [] : CARD_PRESETS.filter((p) => !cards.some((c) => c.kind === p.kind || c.name === p.name));

  const submit = useSubmitOnce(async () => {
    if (offlineBlocked()) return;
    const name = form.name.trim();
    if (!name) { toast("카드 이름을 적어 주세요"); return; }
    if (!form.feeMonth !== !form.feeDay) { toast("연회비 나가는 월과 일을 모두 골라 주세요"); return; }
    if (form.feeMonth && !form.fee) { toast("연회비 금액을 적어 주세요"); return; }
    const yearly = form.yearlyGoal > 0;
    const data: CardInput = { ...form, name, yearlyName: yearly ? form.yearlyName?.trim() || undefined : undefined, yearlyFrom: yearly ? form.yearlyFrom : undefined };
    const before = cards.find((c) => c.id === editingId);
    if (editingId && !before) { toast("지워진 카드예요"); reset(); return; }
    // 연회비 날짜를 새로 정했으면 오늘부터만 자동 기록 (이미 지난 날짜로는 안 남겨요)
    if (data.fee > 0 && data.feeMonth && !(before && before.fee > 0 && before.feeMonth === data.feeMonth && before.feeDay === data.feeDay)) data.feeSince = todayStr();
    if (before) {
      const b = formOf(before), wasYearly = b.yearlyGoal > 0;
      const changes = changeText([
        ["이름", b.name, name],
        ["누구 카드", b.owner, data.owner],
        ["연회비", money(b.fee), money(data.fee)],
        ["나가는 날", feeDayLabel(b), feeDayLabel(data)],
        ["연회비 항목", catName(b.feeCategory), catName(data.feeCategory)],
        ["월 실적", money(b.monthlyGoal), money(data.monthlyGoal)],
        ["연간 실적", money(b.yearlyGoal), money(data.yearlyGoal)],
        wasYearly && yearly && ["연간 혜택", b.yearlyName || "", data.yearlyName || ""],
        wasYearly && yearly && ["시작하는 달", `${b.yearlyFrom}월`, `${data.yearlyFrom}월`]
      ]);
      if (changes && !(await confirm(editConfirm(changes)))) return;
    }
    try {
      if (editingId) await updateCard(editingId, data); else await addCard(data);
      toast(editingId ? "카드를 수정했어요" : `💳 ${name} 등록했어요`);
      reset();
    } catch (err) {
      console.error("카드 저장 오류:", err);
      toast("저장하지 못했어요. 다시 시도해 주세요");
    }
  });

  const remove = useOnce(async (c: PayCard) => {
    if (offlineBlocked()) return;
    if (!(await confirm({ title: "이 카드를 지울까요?", message: `${c.name}\n이 카드로 적은 지출은 그대로 남아요.`, okText: "지우기" }))) return;
    try {
      await deleteCard(c.id);
      if (editingId === c.id) reset();
      toast("카드를 지웠어요", {
        label: "되돌리기",
        onClick: () => { restoreCard(c).then(() => toast("되살렸어요")).catch(() => toast("되살리지 못했어요. 다시 시도해 주세요")); }
      });
    } catch { toast("지우지 못했어요. 다시 시도해 주세요"); }
  });

  const box = "bg-white text-toss-text text-base font-medium rounded-xl outline-none focus:ring-2 focus:ring-toss-blue";
  const label = "block text-xs font-medium text-toss-sub mb-1";
  const moneyField = (id: string, text: string, value: number, onChange: (v: number) => void, placeholder = "없음") => (
    <div>
      <label htmlFor={id} className={label}>{text}</label>
      <div className="relative">
        <MoneyInput id={id} placeholder={placeholder} value={value} onChange={onChange} className={`${box} w-full font-bold num pl-3.5 pr-9 py-2.5`} />
        <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-toss-sub">원</span>
      </div>
    </div>
  );
  return (
    <Sheet title="💳 카드" onClose={onClose} nextOnDone={editingId ? undefined : "empty"}>
      <div className="space-y-4">
        {list.length > 0 && (
          <div className="space-y-2">
            {list.map((c) => {
              const goals = [c.monthlyGoal > 0 && `월 ${formatShort(c.monthlyGoal)}`, c.yearlyGoal > 0 && `연 ${formatShort(c.yearlyGoal)}`].filter(Boolean).join(" · ");
              const fee = [c.fee > 0 && `연회비 ${formatKRW(c.fee)}`, feeDayLabel(c) && `매년 ${feeDayLabel(c)}`].filter(Boolean).join(" · ");
              return (
                <div key={c.id} className={`card-row p-3 rounded-2xl border border-toss-border flex items-center gap-2 ${editingId === c.id ? "ring-2 ring-toss-blue" : ""}`}>
                  <button type="button" onClick={() => { setEditingId(c.id); setForm(formOf(c)); revealForm(null, true); }} className="flex-1 min-w-0 text-left">
                    <span className="flex items-center gap-2">
                      <span className={`shrink-0 px-1.5 py-0.5 rounded text-xs font-bold ${SPENDER_BADGE[c.owner]}`}>{c.owner}</span>
                      <span className="min-w-0 truncate text-base font-bold text-toss-text">{c.name}</span>
                    </span>
                    {fee && <span className="card-fee block text-xs text-toss-sub num mt-1">{fee}</span>}
                    {goals && <span className="block text-xs text-toss-sub num mt-0.5">{goals}</span>}
                  </button>
                  <button type="button" onClick={() => remove(c)} aria-label={`${c.name} 지우기`}
                    className="w-8 h-8 shrink-0 rounded-lg bg-toss-bg text-toss-sub hover:text-toss-red flex items-center justify-center">✕</button>
                </div>
              );
            })}
          </div>
        )}

        <form ref={formBox} onSubmit={submit} className="card-form p-4 rounded-2xl bg-toss-bg space-y-3">
          <p className="text-sm font-bold text-toss-text">{editingId ? "카드 수정" : "새 카드"}</p>
          {presets.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {presets.map(({ kind, ...p }) => (
                <button key={kind} type="button" data-preset={kind} onClick={(e) => { setForm({ ...emptyForm(p.owner), ...p, kind }); revealYear(e.currentTarget); }}
                  className="px-3 py-1.5 rounded-full bg-toss-blueLight text-sm font-semibold text-toss-blue active:scale-95 transition">{p.name}</button>
              ))}
            </div>
          )}
          <div>
            <label htmlFor="cardName" className={label}>카드 이름</label>
            <input id="cardName" maxLength={30} autoComplete="off" value={form.name} onChange={(e) => set({ name: e.target.value })} className={`${box} w-full px-3.5 py-2.5`} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            {(["태형", "경은"] as const).map((o) => (
              <button key={o} type="button" data-owner={o} aria-pressed={form.owner === o} onClick={() => set({ owner: o })}
                className={`py-2.5 rounded-xl text-sm font-bold transition active:scale-95 ${form.owner === o ? "bg-toss-blue text-white" : "bg-white text-toss-sub"}`}>{o}</button>
            ))}
          </div>
          {moneyField("cardFee", "연회비", form.fee, (fee) => set({ fee }), "모름")}
          <div>
            <span className={label}>연회비 나가는 날</span>
            <div className="grid grid-cols-2 gap-2">
              <select id="cardFeeMonth" aria-label="연회비 나가는 월" value={form.feeMonth} onChange={(e) => { const feeMonth = Number(e.target.value); set({ feeMonth, feeDay: feeMonth ? Math.min(form.feeDay, feeDays(feeMonth)) : 0 }); }} className={`${box} px-2 py-2.5`}>
                <option value={0}>모름</option>
                {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => <option key={m} value={m}>{m}월</option>)}
              </select>
              <select id="cardFeeDay" aria-label="연회비 나가는 일" value={form.feeDay} disabled={!form.feeMonth} onChange={(e) => set({ feeDay: Number(e.target.value) })} className={`${box} px-2 py-2.5 disabled:opacity-50`}>
                <option value={0}>{form.feeMonth ? "일" : "모름"}</option>
                {Array.from({ length: feeDays(form.feeMonth) }, (_, i) => i + 1).map((d) => <option key={d} value={d}>{d}일</option>)}
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="cardFeeCategory" className={label}>연회비 항목</label>
            <select id="cardFeeCategory" value={feeCat} onChange={(e) => set({ feeCategory: e.target.value })} className={`${box} w-full px-2 py-2.5`}>
              {cats.map((c) => <option key={c.key} value={c.key}>{c.short}</option>)}
            </select>
          </div>
          {moneyField("cardMonthly", "한 달 실적 목표", form.monthlyGoal, (monthlyGoal) => set({ monthlyGoal }))}
          <div ref={yearBox} className="space-y-3">
            {moneyField("cardYearly", "1년 실적 목표", form.yearlyGoal, (yearlyGoal) => { set({ yearlyGoal }); revealYear(document.activeElement); })}
            {form.yearlyGoal > 0 && (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="cardYearlyName" className={label}>채우면 받는 것</label>
                  <input id="cardYearlyName" data-optional maxLength={12} placeholder="예: 호텔 식사권" autoComplete="off" value={form.yearlyName} onChange={(e) => set({ yearlyName: e.target.value })} className={`${box} w-full px-3.5 py-2.5`} />
                </div>
                <div>
                  <label htmlFor="cardYearlyFrom" className={label}>세기 시작하는 달</label>
                  <select id="cardYearlyFrom" value={form.yearlyFrom} onChange={(e) => set({ yearlyFrom: Number(e.target.value) })} className={`${box} w-full px-2 py-2.5`}>
                    {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => <option key={m} value={m}>{m}월</option>)}
                  </select>
                </div>
              </div>
            )}
          </div>
          <div className="flex gap-2">
            {editingId && <button type="button" onClick={reset} className="px-4 py-3 rounded-xl bg-white text-sm font-bold text-toss-sub">취소</button>}
            <button type="submit" id="cardSubmitBtn" className="flex-1 py-3 rounded-xl bg-toss-blue hover:bg-toss-blueDark text-white text-base font-bold transition">{editingId ? "수정하기" : "등록하기"}</button>
          </div>
        </form>
      </div>
    </Sheet>
  );
}
