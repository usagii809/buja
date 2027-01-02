import { useState } from "react";
import { sortCards } from "../cards/calc";
import { changeText, editConfirm } from "../../lib/changes";
import { addRecurring, catchUpRecurring, deleteRecurring, updateRecurring, type RecurringInput } from "../../data/db";
import { dueDateInMonth, todayStr, todayYm } from "../../lib/dates";
import { CATEGORY_MAP, SPENDERS, normalizeCategory, normalizeSpender, visibleCategories } from "../../lib/categories";
import { formatKRW } from "../../lib/format";
import { companyShare, isHelped, paidPrice, splitBill } from "../../lib/support";
import type { PayCard, RecurringRule, Transaction } from "../../lib/types";
import { MoneyInput } from "../../ui/controls";
import { useFeedback } from "../../ui/feedback";
import { useReveal } from "../../ui/reveal";
import { Sheet, useSubmitOnce } from "../../ui/Sheet";
import { offlineBlocked } from "../../lib/online";

export const dayLabel = (day: number) => (Number(day) >= 31 ? "말일" : `${day}일`);

/** 적는 칸: amount = 전체 요금 (저장할 땐 회사 지원을 뺀 내 부담) */
const emptyForm = (): RecurringInput => ({ memo: "", amount: 0, companyPaid: 0, day: new Date().getDate(), category: "livingTelecom", spender: "공동", card: "" });

/**
 * @param monthTxs 이번 달 기록 (이번 달 화면일 때만) → 이번 달을 건너뛴 정기 결제를 알려주고 지금 기록할 수 있어요
 */
export function RecurringSheet({ rules, cards = [], monthTxs, onClose }: { rules: RecurringRule[]; cards?: PayCard[]; monthTxs?: Transaction[]; onClose: () => void }) {
  const { toast, confirm } = useFeedback();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<RecurringInput>(emptyForm);
  const [formBox, revealForm] = useReveal<HTMLFormElement>();
  // 이번 달 날짜가 지난 새 정기 결제: 이번 달 것도 기록할지 (null = 알아서: 직접 쓴 같은 기록이 없으면 켜요)
  const [postNow, setPostNow] = useState<boolean | null>(null);
  const set = <K extends keyof RecurringInput>(k: K, v: RecurringInput[K]) => setForm((f) => ({ ...f, [k]: v }));
  const reset = () => { setEditingId(null); setForm(emptyForm()); setPostNow(null); };

  const cardName = (id?: string) => cards.find((c) => c.id === id)?.name ?? "";
  const ym = todayYm();
  const today = todayStr();
  const mm = Number(ym.slice(5));
  /** 이번 달에 직접 쓴 같은 항목 · 같은 금액 기록 (자동 기록 말고) */
  const manualMatch = (category: string, amount: number) => !!monthTxs?.some((t) =>
    !t.auto && String(t.date || "").startsWith(ym) && normalizeCategory(t.category) === normalizeCategory(category) && paidPrice(t) === (Number(amount) || 0));
  /** 이번 달을 건너뛴 규칙 (추가할 때 날짜가 지나서): 기록이 없을 때만 */
  const skippedThisMonth = (r: RecurringRule) => !!monthTxs && (r.postedMonths || []).includes(ym)
    && dueDateInMonth(r.day, ym) <= today && !monthTxs.some((t) => t.recurringId === r.id);
  // 🏢 회사 지원은 태형만 (v3.7.202)
  const canHelp = form.spender === "태형";
  const split = splitBill(form.amount, canHelp ? Number(form.companyPaid) || 0 : 0);
  const formPassed = !editingId && dueDateInMonth(form.day, ym) < today;
  const postNowOn = postNow ?? !manualMatch(form.category, form.amount);

  const catchUp = async (r: RecurringRule) => {
    if (offlineBlocked()) return;
    try {
      await catchUpRecurring(r.id);
    } catch { toast("기록하지 못했어요. 다시 시도해 주세요"); }
  };

  const startEdit = (r: RecurringRule) => {
    setEditingId(r.id);
    setForm({ memo: r.memo || "", amount: paidPrice(r), companyPaid: companyShare(r), day: Math.min(31, Number(r.day) || 1), category: normalizeCategory(r.category), spender: normalizeSpender(r.spender), card: r.card || "" });
    revealForm(null, true); // 고치는 칸은 목록 아래라 거기까지 내려가요
  };

  const submit = useSubmitOnce(async (e: React.FormEvent) => {
    e.preventDefault();
    if (offlineBlocked()) return;
    if (form.amount <= 0) { toast("금액을 입력해 주세요"); return; }
    const data = { ...form, ...split, memo: form.memo.trim() };
    const before = rules.find((r) => r.id === editingId);
    if (before) {
      const changes = changeText([
        ["이름", before.memo || "", data.memo],
        ["금액", formatKRW(paidPrice(before)), formatKRW(form.amount)],
        ["회사 지원", isHelped(before) ? formatKRW(companyShare(before)) : "", split.companyPaid ? formatKRW(split.companyPaid) : ""],
        ["날짜", dayLabel(before.day), dayLabel(data.day)],
        ["항목", CATEGORY_MAP[normalizeCategory(before.category)].short, CATEGORY_MAP[normalizeCategory(data.category)].short],
        ["누가", normalizeSpender(before.spender), normalizeSpender(data.spender)],
        ["카드", cardName(before.card), cardName(data.card)]
      ]);
      if (changes && !(await confirm(editConfirm(changes)))) return;
    }
    try {
      if (editingId) {
        await updateRecurring(editingId, data);
        toast("정기 결제를 수정했어요");
      } else {
        const { startsNextMonth, postedNow } = await addRecurring(data, formPassed && postNowOn);
        toast(postedNow ? `${mm}월 ${dayLabel(data.day)} 것도 기록하고, 다음 달부터 자동으로 기록돼요`
          : startsNextMonth ? `다음 달 ${dayLabel(data.day)}부터 자동으로 기록돼요` : `이번 달 ${dayLabel(data.day)}부터 자동으로 기록돼요`);
      }
      reset();
    } catch (err) {
      console.error("자동 기록 저장 오류:", err);
      toast("저장하지 못했어요. 다시 시도해 주세요");
    }
  });

  const remove = async (id: string) => {
    if (offlineBlocked()) return;
    if (!(await confirm({ title: "이 정기 결제를 그만 기록할까요?", message: "이미 기록된 내역은 그대로 남아요.", okText: "그만하기" }))) return;
    try {
      await deleteRecurring(id);
      if (editingId === id) reset();
      toast("정기 결제를 껐어요");
    } catch { toast("지우지 못했어요"); }
  };

  const select = "bg-white text-toss-text text-base font-medium rounded-xl px-2 py-2.5 outline-none focus:ring-2 focus:ring-toss-blue";
  return (
    <Sheet title="정기 결제 🔁" subtitle="정해진 날 알아서 기록되고, 고정지출로 계산해요" onClose={onClose} nextOnDone={editingId ? undefined : "empty"}>
      <div className="space-y-4">
        {rules.length === 0 ? (
          <div className="py-6 text-center">
            <p className="text-base font-bold text-toss-text">아직 정기 결제가 없어요</p>
            <p className="text-sm text-toss-sub mt-1">휴대폰 요금, OTT 구독료를 등록해 보세요</p>
          </div>
        ) : (
          <div className="space-y-2">
            {rules.map((r) => {
              const cat = CATEGORY_MAP[normalizeCategory(r.category)];
              const skipped = skippedThisMonth(r);
              const manual = skipped && manualMatch(r.category, paidPrice(r));
              return (
                <div key={r.id} className={`rec-rule p-3 rounded-2xl border border-toss-border ${editingId === r.id ? "ring-2 ring-toss-blue" : ""}`}>
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => startEdit(r)} className="flex-1 min-w-0 text-left">
                    <p className="text-base font-bold text-toss-text truncate">{r.memo || cat.label}</p>
                    <p className="text-xs text-toss-sub mt-0.5">매달 {dayLabel(r.day)} · {cat.short} · {normalizeSpender(r.spender)}{cardName(r.card) && ` · 💳 ${cardName(r.card)}`}</p>
                  </button>
                  <span className="shrink-0 text-right num">
                    <span className="block text-base font-bold text-toss-text">{formatKRW(r.amount)}</span>
                    {isHelped(r) && <span className="rec-bill block text-xs text-toss-sub">요금 {formatKRW(paidPrice(r))}</span>}
                  </span>
                  <button type="button" onClick={() => remove(r.id)} aria-label="삭제"
                    className="w-8 h-8 shrink-0 rounded-lg bg-toss-bg text-toss-sub hover:text-toss-red flex items-center justify-center">✕</button>
                </div>
                {/* 추가할 때 날짜가 지나서 이번 달은 건너뛴 규칙 */}
                {skipped && (
                  <div className="rec-skipped mt-2.5 flex items-center justify-between gap-2 rounded-xl bg-toss-bg px-3 py-2">
                    <span className="text-xs text-toss-sub min-w-0">
                      {manual ? `${mm}월 것은 직접 쓴 기록이 있어서 건너뛰었어요` : `${mm}월 ${dayLabel(r.day)} 것은 아직 기록 안 됐어요`}
                    </span>
                    <button type="button" onClick={() => catchUp(r)}
                      className="rec-catchup shrink-0 text-xs font-bold text-toss-blue bg-white px-2.5 py-1.5 rounded-lg active:scale-95 transition">
                      {manual ? "그래도 기록" : "지금 기록"}
                    </button>
                  </div>
                )}
                </div>
              );
            })}
          </div>
        )}

        <form ref={formBox} onSubmit={submit} className="p-4 rounded-2xl bg-toss-bg space-y-3">
          <p className="text-sm font-bold text-toss-text">{editingId ? "정기 결제 수정" : "새 정기 결제 추가"}</p>
          <input id="recMemo" maxLength={30} placeholder="이름 (예: 휴대폰 요금)" autoComplete="off" value={form.memo} onChange={(e) => set("memo", e.target.value)}
            className="w-full bg-white text-toss-text text-base font-medium rounded-xl px-3.5 py-2.5 outline-none focus:ring-2 focus:ring-toss-blue" />
          <div className="relative">
            <MoneyInput id="recAmount" placeholder="금액" value={form.amount} onChange={(v) => set("amount", v)}
              className="w-full bg-white text-toss-text text-base font-bold num rounded-xl pl-3.5 pr-9 py-2.5 outline-none focus:ring-2 focus:ring-toss-blue" />
            <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-toss-sub">원</span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <select id="recDay" value={form.day} onChange={(e) => { set("day", Number(e.target.value)); revealForm(e.currentTarget); }} className={select}>
              {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => <option key={d} value={d}>{d === 31 ? "매달 말일" : `매달 ${d}일`}</option>)}
            </select>
            <select id="recCategory" value={form.category} onChange={(e) => set("category", e.target.value)} className={select}>
              {[...visibleCategories(), ...(CATEGORY_MAP[form.category] && !visibleCategories().some((c) => c.key === form.category) ? [CATEGORY_MAP[form.category]] : [])].map((c) => <option key={c.key} value={c.key}>{c.short}</option>)}
            </select>
            <select id="recSpender" value={form.spender} onChange={(e) => { set("spender", e.target.value); revealForm(e.currentTarget); }} className={select}>
              {SPENDERS.map((sp) => <option key={sp} value={sp}>{sp}</option>)}
            </select>
          </div>
          {canHelp && (
            <div className="rec-help px-3.5 py-2.5 rounded-xl bg-white">
              <div className="flex items-center gap-3">
                <label htmlFor="recHelp" className="shrink-0 text-sm font-medium text-toss-sub">🏢 회사 지원</label>
                <MoneyInput id="recHelp" data-optional placeholder="없음" value={Number(form.companyPaid) || 0} onChange={(v) => set("companyPaid", v)}
                  className="flex-1 min-w-0 bg-toss-bg text-toss-text text-right text-base font-bold num rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-toss-blue" />
              </div>
              {split.companyPaid > 0 && <p className="rec-share mt-2 text-sm text-toss-sub num">내 부담 <b className="text-toss-text">{formatKRW(split.amount)}</b> · 회사 {formatKRW(split.companyPaid)}</p>}
            </div>
          )}
          {cards.length > 0 && (
            <select id="recCard" aria-label="결제 카드" value={cardName(form.card) ? form.card : ""} onChange={(e) => set("card", e.target.value)} className={`${select} w-full`}>
              <option value="">결제 카드 (선택)</option>
              {sortCards(cards).map((c) => <option key={c.id} value={c.id}>{c.owner} · {c.name}</option>)}
            </select>
          )}
          {formPassed && (
            <label className="flex items-start gap-2.5 cursor-pointer px-1">
              <input type="checkbox" id="recPostNow" checked={postNowOn} onChange={(e) => setPostNow(e.target.checked)}
                className="w-4 h-4 mt-0.5 rounded text-toss-blue focus:ring-toss-blue shrink-0" />
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-toss-text">{mm}월 {dayLabel(form.day)} 것도 지금 기록하기</span>
                <span className="block text-xs text-toss-sub mt-0.5">
                  {manualMatch(form.category, form.amount) ? "이번 달에 직접 쓴 같은 기록이 있어요 · 끄면 다음 달부터" : "이번 달 날짜가 지났어요 · 끄면 다음 달부터 기록돼요"}
                </span>
              </span>
            </label>
          )}
          <div className="flex gap-2">
            {editingId && <button type="button" onClick={reset} className="px-4 py-3 rounded-xl bg-white text-sm font-bold text-toss-sub">취소</button>}
            <button type="submit" id="recSubmitBtn" className="flex-1 py-3 rounded-xl bg-toss-blue hover:bg-toss-blueDark text-white text-base font-bold transition">
              {editingId ? "수정하기" : "추가하기"}
            </button>
          </div>
        </form>
      </div>
    </Sheet>
  );
}
