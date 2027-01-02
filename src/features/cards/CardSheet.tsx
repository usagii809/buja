// 💳 카드 등록 · 고치기 · 지우기 (나 탭 › 카드). 아는 카드는 고르면 조건을 앱이 채워요 (rules.ts · v3.3.194). 카드 번호는 적지 않아요
import { useState } from "react";
import { addCard, deleteCard, restoreCard, updateCard, type CardInput } from "../../data/db";
import { changeText, editConfirm } from "../../lib/changes";
import { CATEGORY_MAP, normalizeCategory, visibleCategories } from "../../lib/categories";
import { shiftMonth, todayStr } from "../../lib/dates";
import { formatKRW, formatShort } from "../../lib/format";
import { offlineBlocked } from "../../lib/online";
import type { CardMonth, GiftState, PayCard } from "../../lib/types";
import { MoneyInput } from "../../ui/controls";
import { useFeedback } from "../../ui/feedback";
import { useReveal } from "../../ui/reveal";
import { Sheet, useOnce, useSubmitOnce } from "../../ui/Sheet";
import { SPENDER_BADGE } from "../expenses/TxRows";
import { GIFT_LABEL, isFresh } from "./benefits";
import { feeDayLabel, feeDays, sortCards } from "./calc";
import { CARD_RULES, limitSum, rulesOf, type CardRules } from "./rules";

const emptyForm = (owner: PayCard["owner"]): CardInput => ({ name: "", owner, fee: 0, feeMonth: 0, feeDay: 0, feeCategory: "livingOther", monthlyGoal: 0, yearlyGoal: 0, yearlyName: "", yearlyFrom: 1 });
const formOf = (c: PayCard): CardInput => ({
  name: c.name, owner: c.owner, fee: Number(c.fee) || 0, feeMonth: Number(c.feeMonth) || 0, feeDay: Number(c.feeDay) || 0, feeCategory: normalizeCategory(c.feeCategory || "livingOther"),
  monthlyGoal: Number(c.monthlyGoal) || 0, yearlyGoal: Number(c.yearlyGoal) || 0, yearlyName: c.yearlyName || "", yearlyFrom: Number(c.yearlyFrom) || 1, kind: c.kind, issued: c.issued
});
const formOfRules = (r: CardRules): CardInput => ({
  ...emptyForm(r.owner), name: r.name, kind: r.kind, monthlyGoal: r.monthlyGoal, yearlyGoal: r.yearlyGoal, yearlyName: r.yearlyName || "", fee: r.fees.length === 1 ? r.fees[0][1] : 0
});
const issuedLabel = (v?: string) => (v ? `${v.slice(0, 4)}년 ${Number(v.slice(5))}월` : "");
/** 발급한 달 (앞날은 이번 달로) */
const issuedOf = (y: string, m: string) => { const v = `${y}-${m}`, now = todayStr().slice(0, 7); return v > now ? now : v; };
const pill = (on: boolean) => `py-2 rounded-xl text-sm font-bold transition active:scale-95 ${on ? "bg-toss-blue text-white" : "bg-white text-toss-sub"}`;
const catName = (k?: string) => CATEGORY_MAP[normalizeCategory(k || "livingOther")].short;
const money = (n: number) => (n > 0 ? formatKRW(n) : "");

export function CardSheet({ cards, myName, editId, onClose }: { cards: PayCard[]; myName?: string; editId?: string; onClose: () => void }) {
  const { toast, confirm } = useFeedback();
  const me: PayCard["owner"] = myName === "경은" ? "경은" : "태형";
  const first = cards.find((c) => c.id === editId);
  const [editingId, setEditingId] = useState<string | null>(first?.id ?? null);
  const [form, setForm] = useState<CardInput>(() => (first ? formOf(first) : emptyForm(me)));
  /** 새 카드: 카드를 골랐는지 (고르기 전엔 고르는 버튼만) */
  const [picked, setPicked] = useState(false);
  /** 아는 카드의 이름 · 목표까지 직접 바꾸기 */
  const [more, setMore] = useState(false);
  /** 새로 등록할 때만 묻는 것: 지난달 실적을 채웠는지 · 식사권 */
  const [met, setMet] = useState<number | null>(null);
  const [gift, setGift] = useState<GiftState>("before");
  const [giftAt, setGiftAt] = useState(todayStr());
  const [formBox, revealForm] = useReveal<HTMLFormElement>();
  const [yearBox, revealYear] = useReveal();
  const set = (patch: Partial<CardInput>) => setForm((f) => ({ ...f, ...patch }));
  const start = (id: string | null, next: CardInput, on: boolean) => { setEditingId(id); setForm(next); setPicked(on); setMore(false); setMet(null); setGift("before"); setGiftAt(todayStr()); };
  const reset = () => start(null, emptyForm(me), false);
  const rules = rulesOf(form.kind);
  const today = todayStr(), thisYm = today.slice(0, 7), prevYm = shiftMonth(thisYm, -1);
  /** 이름 · 주인 · 목표 칸이 보이는지 (직접 적는 카드는 늘) */
  const open = !rules || more;
  const askMet = !editingId && !!rules && !rules.limits.length && rules.monthlyGoal > 0 && !isFresh(form, thisYm);
  const list = sortCards(cards);
  // 숨긴 항목은 빼되, 지금 고른 항목은 보여요
  const cats = visibleCategories();
  const feeCat = normalizeCategory(form.feeCategory || "livingOther");
  if (!cats.some((c) => c.key === feeCat)) cats.push(CATEGORY_MAP[feeCat]);
  // 아직 등록 안 한 우리 카드 (눌러서 채우기)
  const presets = editingId ? [] : CARD_RULES.filter((p) => !cards.some((c) => c.kind === p.kind || c.name === p.name));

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
        [rules?.issuedLabel ?? "발급한 달", issuedLabel(b.issued), issuedLabel(data.issued)],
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
      if (editingId) await updateCard(editingId, data);
      else {
        const months: Record<string, CardMonth> | undefined = askMet && met !== null ? { [prevYm]: { met } } : undefined;
        const gifts = rules?.gift && gift !== "before" ? { [thisYm.slice(0, 4)]: { state: gift, ...(gift === "none" ? {} : { at: giftAt }), ...(gift === "used" ? { usedAt: today } : {}) } } : undefined;
        await addCard({ ...data, months, gifts });
      }
      toast(editingId ? "카드를 수정했어요" : `💳 ${name} 등록했어요`);
      // 카드 창에서 고치러 왔으면 그 창으로
      if (editId && editingId === editId) onClose(); else reset();
    } catch (err) {
      console.error("카드 저장 오류:", err);
      toast("저장하지 못했어요. 다시 시도해 주세요");
    }
  });

  const remove = useOnce(async (c: PayCard) => {
    if (offlineBlocked()) return;
    if (!(await confirm({ title: "이 카드를 지울까요?", message: `${c.name}\n이 카드로 적은 지출은 그대로 남아요.${Object.keys(c.events ?? {}).length ? `\n이벤트 ${Object.keys(c.events!).length}건은 같이 지워져요.` : ""}`, okText: "지우기" }))) return;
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
                  <button type="button" onClick={() => { start(c.id, formOf(c), true); revealForm(null, true); }} className="flex-1 min-w-0 text-left">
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
          {!editingId && !picked ? (
            <div className="space-y-2">
              {presets.map((p) => (
                <button key={p.kind} type="button" data-preset={p.kind} onClick={() => { start(null, formOfRules(p), true); revealForm(null, true); }}
                  className="w-full flex items-center gap-2 px-3.5 py-3 rounded-xl bg-white text-left active:scale-[0.99] transition">
                  <span className={`shrink-0 px-1.5 py-0.5 rounded text-xs font-bold ${SPENDER_BADGE[p.owner]}`}>{p.owner}</span>
                  <span className="flex-1 min-w-0 truncate text-base font-bold text-toss-text">{p.name}</span><b className="text-toss-blue">›</b>
                </button>
              ))}
              <button type="button" data-preset="custom" onClick={() => { start(null, emptyForm(me), true); revealForm(null, true); }}
                className="w-full px-3.5 py-3 rounded-xl bg-white text-left text-base font-semibold text-toss-sub active:scale-[0.99] transition">다른 카드 직접 적기</button>
            </div>
          ) : <>
          {rules && (
            <div className="card-summary p-3 rounded-xl bg-white space-y-1">
              <p className="text-base font-bold text-toss-text">{form.name}</p>
              {form.monthlyGoal > 0 && <p className="text-xs text-toss-sub num">한 달 {formatShort(form.monthlyGoal)} → 다음 달 {rules.limits.length ? `할인 최대 ${formatShort(limitSum(rules, form.monthlyGoal))}` : `${rules.perks.filter((p) => p.home).map((p) => p.label).join(" · ")} 할인`}</p>}
              {form.yearlyGoal > 0 && <p className="text-xs text-toss-sub num">1년 {formatShort(form.yearlyGoal)} → 다음 해 {form.yearlyName || "혜택"}</p>}
              {!form.monthlyGoal && !form.yearlyGoal && <p className="text-xs text-toss-sub">매달 채울 금액 없음</p>}
            </div>
          )}
          {rules?.goalChoices && (
            <div>
              <span className={label}>한 달 실적 목표</span>
              <div className="grid grid-cols-2 gap-1.5">
                {rules.goalChoices.map((n) => (
                  <button key={n} type="button" data-goal={n} aria-pressed={form.monthlyGoal === n} onClick={() => set({ monthlyGoal: n })}
                    className={`py-2 rounded-xl text-sm font-bold num transition active:scale-95 ${form.monthlyGoal === n ? "bg-toss-blue text-white" : "bg-white text-toss-sub"}`}>{formatShort(n)}<span className="block text-xs font-medium opacity-80">할인 최대 {formatShort(limitSum(rules, n))}</span></button>
                ))}
              </div>
            </div>
          )}
          {open && <>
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
          </>}
          {rules && (
            <div>
              <span className={label}>{rules.issuedLabel}</span>
              <div className="grid grid-cols-2 gap-2">
                <select id="cardIssuedYear" aria-label="발급한 해" value={form.issued?.slice(0, 4) ?? ""} onChange={(e) => set({ issued: e.target.value ? issuedOf(e.target.value, form.issued?.slice(5) ?? "01") : undefined })} className={`${box} px-2 py-2.5`}>
                  <option value="">모름</option>
                  {Array.from({ length: 20 }, (_, i) => String(Number(thisYm.slice(0, 4)) - i)).map((n) => <option key={n} value={n}>{n}년</option>)}
                </select>
                <select id="cardIssuedMonth" aria-label="발급한 달" disabled={!form.issued} value={form.issued?.slice(5) ?? ""} onChange={(e) => set({ issued: issuedOf(form.issued!.slice(0, 4), e.target.value) })} className={`${box} px-2 py-2.5 disabled:opacity-50`}>
                  {!form.issued && <option value="">모름</option>}
                  {Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, "0")).map((n) => <option key={n} value={n}>{Number(n)}월</option>)}
                </select>
              </div>
            </div>
          )}
          {askMet && (
            <div>
              <span className={label}>{Number(prevYm.slice(5))}월 {formatShort(rules!.monthlyGoal)} 이상 사용</span>
              <div className="grid grid-cols-3 gap-1.5">
                {([["네", rules!.monthlyGoal], ["아니요", 0], ["모름", null]] as [string, number | null][]).map(([t, n]) => (
                  <button key={t} type="button" data-ask-met={t} aria-pressed={met === n} onClick={() => setMet(n)} className={pill(met === n)}>{t}</button>
                ))}
              </div>
            </div>
          )}
          {!editingId && rules?.gift && (
            <div>
              <span className={label}>올해 {rules.gift.label}</span>
              <div className="grid grid-cols-2 gap-1.5">
                {(Object.keys(GIFT_LABEL) as GiftState[]).map((g) => (
                  <button key={g} type="button" data-ask-gift={g} aria-pressed={gift === g} onClick={() => setGift(g)} className={pill(gift === g)}>{GIFT_LABEL[g]}</button>
                ))}
              </div>
              {gift === "asked" && (
                <label className="mt-2 flex items-center justify-between gap-2 text-sm text-toss-sub">신청한 날
                  <input type="date" value={giftAt} min={`${thisYm.slice(0, 4)}-01-01`} max={today} onChange={(e) => e.target.value.slice(0, 4) === thisYm.slice(0, 4) && e.target.value <= today && setGiftAt(e.target.value)} className={`${box} px-3 py-2`} /></label>
              )}
            </div>
          )}
          {rules && rules.fees.length > 1 && (
            <div>
              <span className={label}>연회비 종류</span>
              <div className="grid grid-cols-2 gap-1.5">
                {rules.fees.map(([t, n]) => (
                  <button key={t} type="button" data-fee={n} aria-pressed={form.fee === n} onClick={() => set({ fee: n })} className={pill(form.fee === n)}>{t}<span className="block text-xs font-medium num opacity-80">{formatKRW(n)}</span></button>
                ))}
              </div>
            </div>
          )}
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
          {rules && <button type="button" id="cardMoreBtn" aria-expanded={more} onClick={(e) => { setMore(!more); revealYear(e.currentTarget); }} className="w-full py-2 text-sm font-semibold text-toss-sub">이름 · 실적 직접 바꾸기 {more ? "▴" : "▾"}</button>}
          {open && moneyField("cardMonthly", "한 달 실적 목표", form.monthlyGoal, (monthlyGoal) => set({ monthlyGoal }))}
          <div ref={yearBox} className="space-y-3">
            {open && moneyField("cardYearly", "1년 실적 목표", form.yearlyGoal, (yearlyGoal) => { set({ yearlyGoal }); revealYear(document.activeElement); })}
            {open && form.yearlyGoal > 0 && (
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
            <button type="button" onClick={() => (editId && editingId === editId ? onClose() : reset())} className="px-4 py-3 rounded-xl bg-white text-sm font-bold text-toss-sub">취소</button>
            <button type="submit" id="cardSubmitBtn" className="flex-1 py-3 rounded-xl bg-toss-blue hover:bg-toss-blueDark text-white text-base font-bold transition">{editingId ? "수정하기" : "등록하기"}</button>
          </div>
          </>}
        </form>
      </div>
    </Sheet>
  );
}
