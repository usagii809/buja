import { useRef, useState } from "react";
import { saveBudget, saveCategoryOrder, saveDefaultBudget } from "../../data/db";
import { CATEGORIES, CATEGORY_MAP, RESERVE_KEY, isReserveMember, reserveMemberKeys, FIXED_FIELDS, LEGACY_FIXED_FIELDS, MONTH_ONLY, BUDGET_KEYS, budgetOf, isHiddenCategory, GROUPS, moveInOrder, ZERO_BUDGET, fixedTotalOf, plannedSavingsOf, variableBudgetOf, type Budget, type BudgetKey } from "../../lib/categories";
import type { PeriodInfo } from "../../lib/dates";
import { formatKRW } from "../../lib/format";
import { MoneyInput, primaryButton } from "../../ui/controls";
import { useFeedback } from "../../ui/feedback";
import { Sheet, useSubmitOnce } from "../../ui/Sheet";
import { offlineBlocked } from "../../lib/online";
import type { RecurringMonth } from "../recurring/calc";
import { dayLabel } from "../recurring/RecurringSheet";

const inputCls = "w-36 shrink-0 bg-white text-right text-base font-bold num rounded-xl px-3 py-2 outline-none focus:ring-2 focus:ring-toss-blue placeholder:text-toss-muted placeholder:font-medium";

function Field({ id, label, value, onChange, hint, empty = "0", handle }: { id: string; label: string; value: number; onChange: (v: number) => void; hint?: string; empty?: string; handle?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2">
      {handle}
      <label htmlFor={id} className="text-sm font-medium text-toss-text min-w-0 flex-1">
        {label}
        {hint && <span className="block text-[11px] font-normal text-toss-sub">{hint}</span>}
      </label>
      <MoneyInput id={id} value={value} onChange={onChange} placeholder={empty} className={inputCls} />
    </div>
  );
}

export function BudgetSheet({ period, budget, defaultBudget, recurring, onOpenRecurring, onClose, mode = "month" }: {
  period: PeriodInfo;
  /** 이 달 예산 */
  budget: Budget;
  /** month = 이 달 예산 (+ 다음 달에도) · default = 기본 예산 (+ 이 달 예산에도) */
  mode?: "month" | "default";
  /** 기본 예산 (이 달 예산이 기본과 다르면 '다음 달에도'를 끈 채로 열어요) */
  defaultBudget?: Budget;
  /** 🔁 이 달 정기 결제 (고정지출에 같이 들어가요 · 정기 결제 창에서만 고쳐요) */
  recurring?: RecurringMonth;
  onOpenRecurring?: () => void;
  onClose: () => void;
}) {
  const { toast } = useFeedback();
  const isDefault = mode === "default";
  const [draft, setDraft] = useState<Budget>(isDefault && defaultBudget ? defaultBudget : budget);
  // 이 달 예산이 기본 예산과 같은지 (✉️ 경조사비처럼 그 달에만 잡는 건 빼고 비교)
  const keys = [...new Set([...BUDGET_KEYS, ...CATEGORIES.map((c) => c.key)])].filter((k) => !MONTH_ONLY.includes(k));
  const sameAsDefault = !defaultBudget || keys.every((k) => budgetOf(budget, k) === budgetOf(defaultBudget, k));
  // 체크칸: 이 달 예산 모드 = '다음 달에도(기본 예산도)' · 기본 예산 모드 = '이 달 예산에도'
  // 지난달이거나 이 달만 따로 정해둔 예산이면 꺼진 채로 (예전엔 늘 켜진 채로 열려서 헷갈렸어요)
  const [alsoDefault, setAlsoDefault] = useState(period.state !== "past" && sameAsDefault);
  const canApplyMonth = period.state !== "past";
  const [busy, setBusy] = useState(false);
  // ↕️ 항목 순서 (⠿를 끌어서 · 저장하기를 눌러야 반영 · 모든 화면의 항목 순서가 같이 바뀌어요)
  const [order, setOrder] = useState<string[]>(() => CATEGORIES.map((c) => c.key));
  const orderChanged = order.some((k, i) => k !== CATEGORIES[i]?.key);
  const drag = useDragSort((shown, from, to) => setOrder((o) => moveInOrder(o, shown, from, to)));
  const set = (k: BudgetKey) => (v: number) => setDraft((d) => ({ ...d, [k]: v }));
  const setCat = (k: string) => (v: number) => setDraft((d) => ({ ...d, [k]: v }));

  const rec = recurring?.total || 0;
  const fixedAll = fixedTotalOf(draft) + rec;
  const planned = plannedSavingsOf(draft) - rec;
  // 🔁 정기 결제가 있는 항목: 고정지출로 따로 잡히니까, 예산엔 정기 결제 말고 더 쓰는 돈만 (통신비는 비워둬요)
  const recurringHint = (key: string) => {
    const mine = (recurring?.items || []).filter((i) => i.category === key);
    if (!mine.length) return undefined;
    return `🔁 ${mine.map((i) => i.label).join(" · ")} ${formatKRW(mine.reduce((t, i) => t + i.amount, 0))}은 고정지출로 따로 · ${budgetOf(draft, key) ? "정기 결제 말고 더 쓰는 돈만" : "예산은 비워둬요"}`;
  };
  // 💰 예비비: 어디서 쓴 돈이 빠지는지 · 예비비에서 쓰는 항목은 비워둬도 돼요
  const reserveHint = (key: string) => {
    if (key === RESERVE_KEY) {
      const names = reserveMemberKeys().map((k) => CATEGORY_MAP[k]?.short).filter(Boolean);
      return names.length ? `💰 ${names.join(" · ")}에 쓴 돈이 여기서 빠져요 · 매달 조금씩` : "💰 예상 못 한 돈용 · 카테고리 관리에서 '예비비에서 쓰기'를 켠 항목이 여기서 빠져요";
    }
    return isReserveMember(key) && !budgetOf(draft, key) ? "💰 예비비에서 써요 · 비워둬도 돼요" : undefined;
  };
  // 예전 고정지출 경조사비는 값이 남아 있는 달(11월까지)에만 보여요
  const legacy = LEGACY_FIXED_FIELDS.filter(([k]) => (Number(draft[k]) || 0) > 0);
  const rate = draft.income > 0 ? ` (${((planned / draft.income) * 100).toFixed(1)}%)` : "";

  const submit = useSubmitOnce(async (e: React.FormEvent) => {
    e.preventDefault();
    if (offlineBlocked()) return;
    setBusy(true);
    try {
      if (orderChanged) await saveCategoryOrder(order);
      if (isDefault) {
        await saveDefaultBudget(draft, canApplyMonth && alsoDefault ? period.key : null);
        toast(canApplyMonth && alsoDefault ? `기본 예산을 저장하고 ${period.m}월에도 적용했어요 👍` : "기본 예산을 저장했어요 👍");
      } else {
        await saveBudget(period.key, draft, alsoDefault);
        toast("예산을 저장했어요 👍");
      }
      onClose();
    } catch (err) {
      console.error("예산 저장 오류:", err);
      toast("저장하지 못했어요. 다시 시도해 주세요");
    } finally {
      setBusy(false);
    }
  });

  return (
    <Sheet title={isDefault ? "기본 예산 설정" : `${period.m}월 예산 설정`}
      subtitle={isDefault ? "예산을 따로 정하지 않은 달에 써요 · 새 달이 시작되면 이 예산으로" : `${period.y}년 ${period.m}월에만 적용돼요`} onClose={onClose}
      footer={<>
        <button type="button" onClick={() => { setDraft(ZERO_BUDGET); toast("모두 비웠어요. 저장해야 반영돼요"); }}
          className="px-4 py-3 rounded-xl bg-toss-bg text-sm font-bold text-toss-sub hover:bg-gray-200 transition">비우기</button>
        <button type="submit" form="budgetForm" disabled={busy} className={primaryButton}>{busy ? "저장하는 중..." : "저장하기"}</button>
      </>}>
      <form id="budgetForm" onSubmit={submit} className="space-y-4">
        <div>
          <label htmlFor="edit_income" className="block text-sm font-bold text-toss-blue mb-1.5">한 달 수입 <span className="font-medium">(세후)</span></label>
          <MoneyInput id="edit_income" value={draft.income} onChange={set("income")}
            className="w-full bg-toss-blueLight/70 text-toss-text text-lg font-bold num rounded-xl px-3.5 py-2.5 outline-none focus:ring-2 focus:ring-toss-blue" />
        </div>

        {/* 한눈에 보기: 수입 = 고정 + 변동 + 저축 */}
        <BudgetFlow income={draft.income} fixed={fixedAll} variable={variableBudgetOf(draft)} planned={planned} rate={rate} />

        <section className="rounded-2xl bg-toss-bg p-3.5 space-y-2.5">
          <div className="flex items-end justify-between">
            <div>
              <p className="text-base font-bold text-toss-text">📌 고정지출</p>
              <p className="text-xs text-toss-sub">매달 꼭 나가는 돈 · 가용 예산에서 빠져요</p>
            </div>
            <span className="text-base font-bold num text-toss-text">{formatKRW(fixedAll)}</span>
          </div>
          {FIXED_FIELDS.map(([key, label]) => <Field key={key} id={`edit_${key}`} label={label} value={draft[key]} onChange={set(key)} />)}
          {legacy.map(([key, label]) => <Field key={key} id={`edit_${key}`} label={label} value={draft[key]} onChange={set(key)}
            hint="12월부터는 변동지출 '경조사비'로 그때그때 기록해요" />)}
          {/* 🔁 정기 결제: 정해진 날 자동으로 기록되고, 고정지출로 계산해요 (금액은 정기 결제 창에서) */}
          {recurring && (recurring.items.length > 0 || onOpenRecurring) && (
            <div className="recurring-fixed pt-2 border-t border-dashed border-toss-border space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-toss-text">🔁 정기 결제</span>
                <span className="text-sm font-bold num text-toss-text">{formatKRW(rec)}</span>
              </div>
              {recurring.items.map((it, i) => (
                <div key={i} className="flex items-center justify-between text-xs text-toss-sub pl-1">
                  <span className="truncate min-w-0">{it.label} · {dayLabel(it.day)}{it.posted ? " ✓" : ""}</span>
                  <span className="num shrink-0 ml-2">{formatKRW(it.amount)}</span>
                </div>
              ))}
              {onOpenRecurring && (
                <button type="button" onClick={onOpenRecurring} className="text-xs font-bold text-toss-blue">
                  {recurring.items.length ? "정기 결제에서 바꾸기 →" : "통신비 · 구독료는 정기 결제로 등록해요 →"}
                </button>
              )}
            </div>
          )}
        </section>

        <section className="rounded-2xl bg-toss-blueLight/60 border border-blue-100 p-3.5 space-y-4">
          <div className="flex items-end justify-between">
            <div>
              <p className="text-base font-bold text-toss-blue">🛒 변동지출 예산</p>
              <p className="text-xs text-toss-sub">이번 달에 나눠 쓸 돈 · 기록하면 여기서 빠져요</p>
            </div>
            <span id="variableTotal" className="text-lg font-bold num text-toss-blue">{formatKRW(variableBudgetOf(draft))}</span>
          </div>
          {GROUPS.map((g) => {
            // 숨긴 항목은 예산이 남아 있을 때만 보여요
            // 기본 예산엔 ✉️ 경조사비처럼 그 달에만 잡는 항목은 칸 없이 안내만
            const cats = CATEGORIES.filter((c) => c.group === g.key && !(isDefault && MONTH_ONLY.includes(c.key)) && (!isHiddenCategory(c.key) || budgetOf(draft, c.key) > 0))
              .sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
            const shown = cats.map((c) => c.key);
            const monthOnly = isDefault ? CATEGORIES.filter((c) => c.group === g.key && MONTH_ONLY.includes(c.key) && !isHiddenCategory(c.key)) : [];
            if (!cats.length && !monthOnly.length) return null; // 항목이 없는 묶음 (새로 만든 묶음)
            return (
              <div key={g.key} className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className={`px-2 py-0.5 rounded-md text-xs font-bold ${g.badge}`}>{g.label}</span>
                  <span className="text-xs font-bold text-toss-sub num">소계 {formatKRW(cats.reduce((t, c) => t + budgetOf(draft, c.key), 0))}</span>
                </div>
                <div data-sort-group={g.key} className="space-y-2.5">
                {cats.map((c, i) => (
                  <div key={c.key} data-sort-row={c.key} style={drag.styleOf(g.key, i)}>
                  <Field id={`edit_${c.key}`} label={c.label} value={budgetOf(draft, c.key)} onChange={setCat(c.key)} empty="기록만"
                    handle={cats.length > 1 ? (
                      <button type="button" aria-label={`${c.short} 순서 바꾸기`} className="sort-handle -ml-1.5 w-6 self-stretch shrink-0 flex items-center justify-center text-toss-muted text-base cursor-grab active:cursor-grabbing select-none"
                        style={{ touchAction: "none" }} onPointerDown={(e) => drag.start(e, g.key, i, shown)}>⠿</button>
                    ) : undefined}
                    hint={recurringHint(c.key)
                      ?? reserveHint(c.key)
                      ?? (MONTH_ONLY.includes(c.key) ? `✉️ 경조사가 있는 달만 적어요 · ${period.m}월에만 쓰고 다음 달로 안 넘어가요` : undefined)
                      ?? (NO_LIMIT_OK.includes(c.key) && !budgetOf(draft, c.key) ? "비워두면 예산 없이 기록만 해요" : undefined)} />
                  </div>
                ))}
                </div>
                {monthOnly.map((c) => (
                  <p key={c.key} className="month-only-hint px-3 py-2.5 rounded-xl bg-white/70 text-xs text-toss-sub leading-relaxed">
                    ✉️ <b className="text-toss-text">{c.label}</b>는 기본 예산엔 없어요. 경조사가 있는 달에 <b>분석 › 예산 › 예산 설정</b>에서 그 달에만 적어요
                  </p>
                ))}
              </div>
            );
          })}
        </section>

        {isDefault ? canApplyMonth && (
        <label className="flex items-start gap-2 pt-1 cursor-pointer select-none">
          <input type="checkbox" checked={alsoDefault} onChange={(e) => setAlsoDefault(e.target.checked)} className="w-4 h-4 mt-0.5 rounded text-toss-blue focus:ring-toss-blue" />
          <span className="text-sm font-medium text-toss-sub leading-snug">
            {period.m}월 예산에도 적용
            <span className={`block text-xs font-normal ${!alsoDefault && !sameAsDefault ? "month-only-note text-toss-blue" : ""}`}>
              {alsoDefault ? `${period.m}월 예산도 이걸로 바뀌어요 (✉️ 경조사비는 그대로)`
                : sameAsDefault ? `${period.m}월 예산은 그대로 둬요` : `${period.m}월은 따로 정해둔 예산이라 그대로 둬요`}
            </span>
          </span>
        </label>
        ) : (
        <label className="flex items-start gap-2 pt-1 cursor-pointer select-none">
          <input type="checkbox" checked={alsoDefault} onChange={(e) => setAlsoDefault(e.target.checked)} className="w-4 h-4 mt-0.5 rounded text-toss-blue focus:ring-toss-blue" />
          <span className="text-sm font-medium text-toss-sub leading-snug">
            다음 달에도 이 예산 쓰기
            <span className="block text-xs font-normal">
              {alsoDefault ? "기본 예산도 이걸로 바뀌어서, 예산을 따로 정하지 않은 달에 자동으로 적용돼요" : `${period.m}월에만 저장돼요 · 기본 예산(다음 달)은 그대로예요`}
            </span>
            {!sameAsDefault && period.state !== "past" && (
              <span className="month-only-note block text-xs font-normal text-toss-blue mt-0.5">지금 {period.m}월은 기본 예산과 다르게 따로 정해둔 예산이에요</span>
            )}
          </span>
        </label>
        )}
      </form>
    </Sheet>
  );
}

/**
 * ↕️ 손가락(또는 마우스)으로 ⠿를 끌어서 순서 바꾸기. 아이폰 사파리는 HTML 끌어놓기를 터치로 못 써서 pointer 이벤트로 직접 해요.
 * 끄는 줄은 손가락을 따라가고, 지나친 줄은 그 줄 높이만큼 비켜줘요. 손을 떼면 onMove(보이는 항목, 원래 자리, 새 자리)
 */
function useDragSort(onMove: (shown: string[], from: number, to: number) => void) {
  const [st, setSt] = useState<{ group: string; from: number; to: number; dy: number; h: number } | null>(null);
  const ref = useRef<{ group: string; from: number; shown: string[]; y0: number; mids: number[]; h: number; to: number } | null>(null);
  const start = (e: React.PointerEvent<HTMLElement>, group: string, from: number, shown: string[]) => {
    if (e.button !== 0) return;
    const box = e.currentTarget.closest("[data-sort-group]");
    if (!box) return;
    e.preventDefault();
    const rows = [...box.querySelectorAll<HTMLElement>(":scope > [data-sort-row]")].map((r) => r.getBoundingClientRect());
    const gap = rows.length > 1 ? rows[1].top - rows[0].bottom : 0;
    const h = rows[from].height + gap;
    ref.current = { group, from, shown, y0: e.clientY, mids: rows.map((r) => r.top + r.height / 2), h, to: from };
    setSt({ group, from, to: from, dy: 0, h });
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      const d = ref.current; if (!d) return;
      const dy = ev.clientY - d.y0;
      const mid = d.mids[d.from] + dy;
      let to = d.from;
      while (to < d.mids.length - 1 && mid > d.mids[to + 1]) to++;
      while (to > 0 && mid < d.mids[to - 1]) to--;
      d.to = to;
      setSt({ group: d.group, from: d.from, to, dy, h: d.h });
    };
    const end = () => {
      el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", end); el.removeEventListener("pointercancel", end);
      const d = ref.current; ref.current = null; setSt(null);
      if (d && d.to !== d.from) onMove(d.shown, d.from, d.to);
    };
    el.addEventListener("pointermove", move); el.addEventListener("pointerup", end); el.addEventListener("pointercancel", end);
  };
  const styleOf = (group: string, i: number): React.CSSProperties | undefined => {
    if (!st || st.group !== group) return undefined;
    if (i === st.from) return { transform: `translateY(${st.dy}px)`, position: "relative", zIndex: 10, borderRadius: 12, background: "rgb(var(--toss-card, 255 255 255))", boxShadow: "0 6px 18px rgba(0,0,0,.12)" };
    const shift = st.from < st.to && i > st.from && i <= st.to ? -st.h : st.from > st.to && i < st.from && i >= st.to ? st.h : 0;
    return { transform: `translateY(${shift}px)`, transition: "transform .15s" };
  };
  return { start, styleOf };
}

/** 통신비·교통비처럼 정해두기 어려운 항목은 0으로 둬도 돼요 (경조사비는 그 달에만: MONTH_ONLY) */
const NO_LIMIT_OK: string[] = ["livingTelecom", "livingTransport"];

/** 수입이 어디로 가는지 막대 하나로 */
function BudgetFlow({ income, fixed, variable, planned, rate }: { income: number; fixed: number; variable: number; planned: number; rate: string }) {
  const base = Math.max(income, fixed + variable, 1);
  const w = (n: number) => `${Math.max(0, (n / base) * 100)}%`;
  const row = (dot: string, label: string, value: number, cls = "text-toss-text") => (
    <div className="flex items-center justify-between text-sm">
      <span className="flex items-center gap-1.5 text-toss-sub"><span className={`w-2.5 h-2.5 rounded-sm ${dot}`} />{label}</span>
      <span className={`font-bold num ${cls}`}>{value < 0 ? "-" : ""}{formatKRW(Math.abs(value))}</span>
    </div>
  );
  return (
    <div className="p-3.5 rounded-2xl border border-toss-border space-y-2">
      <div className="flex h-3 rounded-full overflow-hidden bg-toss-bg">
        <div className="bg-gray-400" style={{ width: w(fixed) }} />
        <div className="bg-toss-blue" style={{ width: w(variable) }} />
        {planned > 0 && <div className="bg-toss-green" style={{ width: w(planned) }} />}
      </div>
      {row("bg-gray-400", "📌 고정지출", fixed)}
      {row("bg-toss-blue", "🛒 변동지출 예산", variable, "text-toss-blue")}
      <div className="pt-1.5 border-t border-toss-border">
        {row(planned < 0 ? "bg-toss-red" : "bg-toss-green", planned < 0 ? "💸 수입보다 많이 잡았어요" : "💰 매달 모이는 돈", planned, planned < 0 ? "text-toss-red" : "text-toss-green")}
        {rate && planned >= 0 && <p className="text-right text-xs text-toss-sub num">수입의{rate.replace(/[()]/g, "")}</p>}
      </div>
    </div>
  );
}
