import { useState } from "react";
import { changeText, editConfirm, type ChangeRow } from "../../lib/changes";
import { useDragSort } from "../../ui/dragSort";
import { saveBudget, saveCategoryOrder, saveDefaultBudget } from "../../data/db";
import { CATEGORIES, CATEGORY_MAP, RESERVE_KEY, isReserveMember, reserveMemberKeys, FIXED_FIELDS, LEGACY_FIXED_FIELDS, MONTH_ONLY, BUDGET_KEYS, budgetOf, eventsAutoBudget, isHiddenCategory, isNoBudget, GROUPS, moveInOrder, groupBudgetKey, groupBudgetOf, groupPlanOf, ZERO_BUDGET, fixedTotalOf, plannedSavingsOf, variableBudgetOf, type Budget, type BudgetKey } from "../../lib/categories";
import type { PeriodInfo } from "../../lib/dates";
import { recurringIsFixed } from "../../lib/types";
import { formatKRW } from "../../lib/format";
import { MoneyInput, primaryButton } from "../../ui/controls";
import { useFeedback } from "../../ui/feedback";
import { Sheet, useSubmitOnce } from "../../ui/Sheet";
import { HelpButton, HelpNote, useHelp } from "../../ui/Help";
import { offlineBlocked } from "../../lib/online";
import { withEventBudget, type Usage } from "./calc";
import { fillBudget, suggestLabel, type SpendAverage } from "./suggest";
import type { RecurringMonth } from "../recurring/calc";
import { dayLabel } from "../recurring/RecurringSheet";

const inputCls = "w-36 shrink-0 bg-white text-right text-base font-bold num rounded-xl px-3 py-2 outline-none focus:ring-2 focus:ring-toss-blue placeholder:text-toss-muted placeholder:font-medium";

function Field({ id, label, value, onChange, hint, empty = "0", handle, locked }: { id: string; label: string; value: number; onChange: (v: number) => void; hint?: string; empty?: string; handle?: React.ReactNode;
  /** 🔁 정기 결제만 항목: 입력 칸 대신 이 글자 (예산을 못 적어요) */ locked?: string }) {
  return (
    <div className="flex items-center justify-between gap-2">
      {handle}
      <label htmlFor={id} className="text-sm font-medium text-toss-text min-w-0 flex-1">
        {label}
        {hint && <span className="block text-[11px] font-normal text-toss-sub">{hint}</span>}
      </label>
      {locked
        ? <span id={id} className="locked-budget w-36 shrink-0 text-right text-sm font-bold text-toss-sub px-3 py-2">{locked}</span>
        : <MoneyInput id={id} value={value} onChange={onChange} placeholder={empty} className={inputCls} />}
    </div>
  );
}

export function BudgetSheet({ period, budget, usage, defaultBudget, recurring, onOpenRecurring, coin, onOpenCoin, onClose, mode = "month", average }: {
  period: PeriodInfo;
  /** 이 달 예산 */
  budget: Budget;
  /** 이 달 항목별로 쓴 돈 (✉️ 적은 경조사비만큼 예산이 저절로 늘어나는 걸 합계에 보여주려고) */
  usage?: Usage;
  /** month = 이 달 예산 (+ 다음 달에도) · default = 기본 예산 (+ 이 달 예산에도) */
  mode?: "month" | "default";
  /** 기본 예산 (이 달 예산이 기본과 다르면 '다음 달에도'를 끈 채로 열어요) */
  defaultBudget?: Budget;
  /** 🔁 이 달 정기 결제 (고정지출에 같이 들어가요 · 정기 결제 창에서만 고쳐요) */
  recurring?: RecurringMonth;
  onOpenRecurring?: () => void;
  /** ₿ 이 달 비트코인 (고정지출에 같이 들어가요 · 금액은 비트코인 창에서만 고쳐요) */
  coin?: { won: number; days: number };
  onOpenCoin?: () => void;
  onClose: () => void;
  /** 📊 최근에 끝난 달 평균 (없으면 채우기 버튼을 안 보여요) */
  average?: SpendAverage | null;
}) {
  const { toast, confirm } = useFeedback();
  const isDefault = mode === "default";
  // 🔁 정기 결제만 항목은 처음부터 0으로 (합계 · 나머지에 예전 값이 안 섞이게 · 저장할 때도 0)
  const [draft, setDraft] = useState<Budget>(() => {
    const b = { ...(isDefault && defaultBudget ? defaultBudget : budget) };
    if (isDefault || recurringIsFixed(period.key)) CATEGORIES.forEach((c) => { if (isNoBudget(c.key)) b[c.key] = 0; });
    return b;
  });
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
  // 🔁 정기 결제만 항목은 칸을 잠가요 (정기 결제가 고정지출인 달부터 · 기본 예산은 늘)
  const lockNoBudget = isDefault || recurringIsFixed(period.key);
  const locked = (k: string) => lockNoBudget && isNoBudget(k);
  const set = (k: BudgetKey) => (v: number) => setDraft((d) => ({ ...d, [k]: v }));
  const setCat = (k: string) => (v: number) => setDraft((d) => ({ ...d, [k]: v }));

  /** 📊 평균으로 채우기: 저장하기 전엔 칸만 바뀌어요 */
  const fill = () => {
    if (!average) return;
    const before = draft;
    setDraft(fillBudget(draft, average.avg));
    toast("채웠어요. 저장해야 반영돼요", { label: "되돌리기", onClick: () => setDraft(before) });
  };

  const rec = recurring?.total || 0;
  const coinWon = coin?.won || 0;
  const fixedAll = fixedTotalOf(draft) + rec + coinWon;
  // ✉️ 합계는 저절로 늘어난 경조사비까지 (홈 · 분석과 같은 숫자로). 저장은 칸에 적은 값(draft)만
  const counted = !isDefault && usage ? withEventBudget(draft, usage, period.key) : draft;
  // 칸이 비었으면 칸 안에 회색으로 '지출 300,000' (묶음의 '소계 350,000'처럼), 적은 값보다 더 썼을 때만 이름 아래에 (1/2 태형: 'N원으로 계산'이 어색 · '쓴 돈' 말고 '지출')
  const eventGrown = (key: string) => (MONTH_ONLY.includes(key) && budgetOf(counted, key) > budgetOf(draft, key) ? budgetOf(counted, key) : 0);
  const eventHint = (key: string) => (eventGrown(key) && budgetOf(draft, key) ? `✉️ 지출 ${formatKRW(eventGrown(key))}` : undefined);
  const eventEmpty = (key: string) => (eventGrown(key) ? `지출 ${eventGrown(key).toLocaleString("ko-KR")}` : "쓴 만큼");
  const planned = plannedSavingsOf(counted) - rec - coinWon;
  // ✂️ v3.1.106 설명 줄이기: 줄마다 붙던 회색 설명은 빼고, 값 · 상태만 (설명은 지출 예산 옆 ? 에)
  // 🔁 정기 결제만 항목: 잠긴 칸에 그 항목 정기 결제 합계
  const lockedText = (key: string) => {
    const amt = (recurring?.items || []).filter((i) => i.category === key).reduce((t, i) => t + i.amount, 0);
    return amt ? `🔁 ${formatKRW(amt)}` : "🔁 정기 결제";
  };
  // 💰 예비비 줄: 어디서 쓴 돈이 들어오는지 이름만 한 줄
  const reserveHint = (key: string) => {
    if (key !== RESERVE_KEY) return undefined;
    const names = reserveMemberKeys().map((k) => CATEGORY_MAP[k]?.short).filter(Boolean);
    return names.length ? `💰 ${names.join(" · ")}` : undefined;
  };
  const [help, toggleHelp] = useHelp();
  // 예전 고정지출 경조사비는 값이 남아 있는 달(11월까지)에만 보여요
  const legacy = LEGACY_FIXED_FIELDS.filter(([k]) => (Number(draft[k]) || 0) > 0);
  const rate = draft.income > 0 ? ` (${((planned / draft.income) * 100).toFixed(1)}%)` : "";

  const submit = useSubmitOnce(async (e: React.FormEvent) => {
    e.preventDefault();
    if (offlineBlocked()) return;
    setBusy(true);
    // 잠긴 항목은 0으로 저장 (예전에 적어둔 값이 남지 않게)
    const toSave: Budget = { ...draft };
    CATEGORIES.forEach((c) => { if (locked(c.key)) toSave[c.key] = 0; });
    // ✏️ 바뀐 칸이 있을 때만 물어봐요 (순서만 바꾼 건 바로 저장)
    const before = isDefault && defaultBudget ? defaultBudget : budget;
    const names: Record<string, string> = Object.fromEntries([
      ["income", "수입"], ...FIXED_FIELDS, ...LEGACY_FIXED_FIELDS,
      ...CATEGORIES.map((c) => [c.key, c.short]), ...GROUPS.map((g) => [groupBudgetKey(g.key), `${g.label} 묶음`])
    ]);
    const money = (v: unknown) => formatKRW(Number(v) || 0);
    const rows = [...new Set([...Object.keys(before), ...Object.keys(toSave)])]
      .filter((k) => !locked(k) && typeof (toSave as Record<string, unknown>)[k] !== "object")
      .map((k): ChangeRow => [names[k] || "기타 설정", money((before as Record<string, unknown>)[k]), money((toSave as Record<string, unknown>)[k])]);
    let changes = changeText(rows);
    // 화면 숫자는 그대로인데 다른 쪽 예산(기본 ↔ 이 달)이 바뀌는 경우
    const other = isDefault ? budget : defaultBudget;
    if (!changes && alsoDefault && canApplyMonth && other && keys.some((k) => budgetOf(toSave, k) !== budgetOf(other, k))) {
      changes = isDefault ? `${period.m}월 예산도 이 값으로 바뀌어요` : "기본 예산도 이 값으로 바뀌어요";
    }
    if (changes && !(await confirm(editConfirm(changes)))) { setBusy(false); return; }
    try {
      if (orderChanged) await saveCategoryOrder(order);
      if (isDefault) {
        await saveDefaultBudget(toSave, canApplyMonth && alsoDefault ? period.key : null);
        toast(canApplyMonth && alsoDefault ? `기본 예산을 저장하고 ${period.m}월에도 적용했어요 👍` : "기본 예산을 저장했어요 👍");
      } else {
        await saveBudget(period.key, toSave, alsoDefault);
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
      subtitle={isDefault ? "새 달이 시작되면 이 예산으로" : `${period.y}년 ${period.m}월 예산`} onClose={onClose} nextOnDone="each"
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
        <BudgetFlow income={draft.income} fixed={fixedAll} variable={variableBudgetOf(counted)} planned={planned} rate={rate} />

        <section className="rounded-2xl bg-toss-bg p-3.5 space-y-2.5">
          <div className="flex items-end justify-between">
            <div>
              <p className="text-base font-bold text-toss-text">📌 고정지출</p>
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
          {coinWon > 0 && (
            <button type="button" onClick={onOpenCoin} className="coin-fixed w-full pt-2 border-t border-dashed border-toss-border flex items-center justify-between text-left active:opacity-70">
              <span className="text-sm font-medium text-toss-text">₿ 비트코인 <span className="text-xs text-toss-sub num">{coin!.days}일</span></span>
              <span className="text-sm font-bold num text-toss-text">{formatKRW(coinWon)} <span className="text-toss-sub">›</span></span>
            </button>
          )}
        </section>

        <section className="rounded-2xl bg-toss-blueLight/60 border border-blue-100 p-3.5 space-y-4">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <p className="text-base font-bold text-toss-blue">🛒 지출 예산</p>
              <HelpButton open={help} onClick={toggleHelp} label="지출 예산 설명" />
            </span>
            <span id="variableTotal" className="text-lg font-bold num text-toss-blue">{formatKRW(variableBudgetOf(counted))}</span>
          </div>
          {help && (
            <HelpNote onClose={toggleHelp}>
              <p>매달 나눠 쓸 돈이에요. 기록하면 여기서 빠지고, 빈 칸은 예산 없이 기록만 해요.</p>
              <p>📦 <b>묶음 예산</b>을 적으면 세부 예산이 없는 항목이 <b>나머지</b>를 같이 써요. 한 항목이 넘쳐도 묶음 안에서 메워져요.</p>
              <p>💰 <b>예비비</b>는 '예비비에서 쓰기'를 켠 항목(병원비 등)의 지출도 받아줘요.</p>
              <p>🔁 <b>정기 결제</b>는 고정지출로 따로 계산해요. '예산 없이 정기 결제만' 항목은 칸이 잠겨요.</p>
              <p>✉️ <b>경조사비</b>는 쓴 만큼 그 달 예산에 저절로 더해져요. 미리 잡아둘 땐 그 달 예산(분석 › 예산 › 예산 설정)에 적어요.</p>
            </HelpNote>
          )}
          {average && period.state !== "past" && (
            <button type="button" onClick={fill}
              className="budget-fill w-full py-2.5 rounded-xl bg-white text-sm font-bold text-toss-blue active:scale-[0.99] transition">📊 {suggestLabel(average.months)}</button>
          )}
          {GROUPS.map((g) => {
            // 숨긴 항목은 예산이 남아 있을 때만 보여요
            // 기본 예산엔 ✉️ 경조사비처럼 그 달에만 잡는 항목은 칸 없이 안내만
            const cats = CATEGORIES.filter((c) => c.group === g.key && !(isDefault && MONTH_ONLY.includes(c.key)) && (!isHiddenCategory(c.key) || budgetOf(draft, c.key) > 0))
              .sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
            const shown = cats.map((c) => c.key);
            const monthOnly = isDefault ? CATEGORIES.filter((c) => c.group === g.key && MONTH_ONLY.includes(c.key) && !isHiddenCategory(c.key)) : [];
            if (!cats.length && !monthOnly.length) return null; // 항목이 없는 묶음 (새로 만든 묶음)
            // 📦 묶음 예산: 적으면 세부 예산 없는 항목이 나머지를 같이 써요 (비우면 예전처럼 항목 합계)
            const plan = groupPlanOf(draft, g.key);
            const subTotal = cats.filter((c) => !MONTH_ONLY.includes(c.key)).reduce((t, c) => t + budgetOf(draft, c.key), 0);
            const gid = `edit_${groupBudgetKey(g.key)}`;
            // 나머지를 같이 쓰는 항목 (💰 예비비가 나머지를 쓰면 예비비에서 쓰는 항목도)
            const remainderNames = plan ? plan.remainderKeys.flatMap((k) => (k === RESERVE_KEY ? [k, ...reserveMemberKeys()] : [k])).map((k) => CATEGORY_MAP[k]?.short).filter(Boolean) : [];
            const usesRemainder = (k: string) => !!plan && (plan.units.includes(k) || (isReserveMember(k) && plan.remainderKeys.includes(RESERVE_KEY)));
            return (
              <div key={g.key} className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className={`px-2 py-0.5 rounded-md text-xs font-bold shrink-0 ${g.badge}`}>{g.label}</span>
                  <span className="flex items-center gap-2 min-w-0">
                    <label htmlFor={gid} className="text-xs font-bold text-toss-sub whitespace-nowrap">묶음 예산</label>
                    <MoneyInput id={gid} value={groupBudgetOf(draft, g.key)} onChange={set(groupBudgetKey(g.key) as BudgetKey)}
                      placeholder={`소계 ${subTotal.toLocaleString("ko-KR")}`} className={`group-budget ${inputCls} !w-32 !py-1.5 !text-sm`} />
                  </span>
                </div>
                <div data-sort-group={g.key} className="space-y-2.5">
                {cats.map((c, i) => (
                  <div key={c.key} data-sort-row={c.key} style={drag.styleOf(g.key, i)}>
                  <Field id={`edit_${c.key}`} label={c.label} value={budgetOf(draft, c.key)} onChange={setCat(c.key)}
                    empty={usesRemainder(c.key) && !budgetOf(draft, c.key) ? "나머지에서" : isReserveMember(c.key) ? "예비비에서" : MONTH_ONLY.includes(c.key) && eventsAutoBudget(period.key) ? eventEmpty(c.key) : "기록만"}
                    locked={locked(c.key) ? lockedText(c.key) : undefined}
                    handle={cats.length > 1 ? (
                      <button type="button" aria-label={`${c.short} 순서 바꾸기`} className="sort-handle -ml-1.5 w-6 self-stretch shrink-0 flex items-center justify-center text-toss-muted text-base cursor-grab active:cursor-grabbing select-none"
                        style={{ touchAction: "none" }} onPointerDown={(e) => drag.start(e, g.key, i, shown)}>⠿</button>
                    ) : undefined}
                    hint={reserveHint(c.key) ?? eventHint(c.key)} />
                  </div>
                ))}
                </div>
                {plan && (
                  <div className="group-remainder px-3 py-2.5 rounded-xl bg-white/70 text-xs leading-relaxed">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-toss-text">📦 나머지</span>
                      <span className="font-bold num text-toss-blue">{formatKRW(plan.remainder)}</span>
                    </div>
                    {remainderNames.length > 0 && <p className="text-toss-sub truncate">{remainderNames.join(" · ")}</p>}
                    {plan.overSet > 0 && (
                      <p className="group-over text-toss-red font-semibold mt-0.5">세부 예산 합계가 묶음 예산보다 {formatKRW(plan.overSet)} 많아요 · {formatKRW(plan.budget)}으로 계산해요</p>
                    )}
                  </div>
                )}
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
            <span className={`block text-xs font-normal ${!alsoDefault && !sameAsDefault && period.state !== "past" ? "month-only-note text-toss-blue" : ""}`}>
              {alsoDefault ? "기본 예산도 이걸로 바뀌어요" : !sameAsDefault && period.state !== "past" ? `${period.m}월만 따로 정해둔 예산이에요` : `${period.m}월에만 저장돼요`}
            </span>
          </span>
        </label>
        )}
      </form>
    </Sheet>
  );
}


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
      {row("bg-toss-blue", "🛒 지출 예산", variable, "text-toss-blue")}
      <div className="pt-1.5 border-t border-toss-border">
        {row(planned < 0 ? "bg-toss-red" : "bg-toss-green", planned < 0 ? "💸 수입보다 많이 잡았어요" : "💰 매달 모이는 돈", planned, planned < 0 ? "text-toss-red" : "text-toss-green")}
        {rate && planned >= 0 && <p className="text-right text-xs text-toss-sub num">수입의{rate.replace(/[()]/g, "")}</p>}
      </div>
    </div>
  );
}
