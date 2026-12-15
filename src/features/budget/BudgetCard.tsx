import { useEffect, useState } from "react";
import { CATEGORIES, CATEGORY_MAP, GROUPS, MONTH_ONLY, RESERVE_KEY, categoryColor, foodGroupLabel, isReserveMember, reserveMemberKeys, reserveUnit, tieReserve, OUTSIDE_ALLOWANCE, budgetOf, groupBudgetTotal, groupPlanOf, remainderPlanFor, type GroupPlan, inAllowance, isHiddenCategory, normalizeCategory, type Budget } from "../../lib/categories";
import type { PeriodInfo } from "../../lib/dates";
import { formatKRW } from "../../lib/format";
import { josa } from "../../lib/josa";
import { setPref, usePref } from "../../lib/prefs";
import type { Transaction } from "../../lib/types";
import { Card, ProgressBar, Segmented } from "../../ui/controls";
import { CategoryDonut } from "./CategoryDonut";
import type { RecurringMonth } from "../recurring/calc";
import { compareWithPrev, computeAllowance, getStatus, pctChange, pooledSpent, groupSpentOf, remainderSpentOf, STATUS, type Allowance, type AvailableMode, type Summary } from "./calc";

const TITLES: Record<AvailableMode, string> = { day: "하루 가용 예산", week: "이번 주 가용 예산", month: "이번 달 가용 예산" };

export function BudgetCard({ budget, s, period, txs, prevTxs, onOpenCategory, onEditBudget, recurring, onOpenRecurring, part, onOpenAllowance, onEditDefault }: {
  budget: Budget; s: Summary; period: PeriodInfo; txs: Transaction[]; prevTxs: Transaction[];
  /** ✏️ 예산 설정 창 열기 */
  onEditBudget?: () => void;
  /** 🔁 이 달 정기 결제 (고정지출이라 여기 계산에선 빠져요) */
  recurring?: RecurringMonth;
  onOpenRecurring?: () => void;
  /** v3: 홈 탭은 가용 예산 두 칸만(allowance), 분석 탭은 항목별 예산만(categories) · 없으면 둘 다 */
  part?: "allowance" | "categories";
  /** 🏠 홈(가용 예산)의 '예산 설정' → 기본 예산 설정 */
  onEditDefault?: () => void;
  /** 변동지출 · 식비 칸을 누르면 그 기간(하루 · 이번 주 · 이번 달)에 쓴 내역 */
  onOpenAllowance?: (kind: "variable" | "food", range: { from: number; to: number }, title: string, subtitle: string) => void;
  /** 항목(이나 묶음)을 누르면 그 기록 보기 */
  onOpenCategory?: (keys: string[], title: string) => void;
}) {
  const saved = usePref("periodMode");
  const donutPick = usePref("donutPick");
  const donutBudget = usePref("donutBudget");
  const [mode, setMode] = useState<AvailableMode>(() => {
    const v = saved || "day";
    return v === "week" || v === "month" ? v : "day";
  });
  // 다른 기기에서 바꾸면 따라가요
  useEffect(() => { if (saved && saved !== mode) setMode(saved); }, [saved]);
  const changeMode = (m: AvailableMode) => { setMode(m); setPref("periodMode", m); };
  const [help, setHelp] = useState<"variable" | "food" | null>(null);
  const toggleHelp = (k: "variable" | "food") => setHelp((h) => (h === k ? null : k));

  const isPast = period.state === "past";
  const effective: AvailableMode = isPast ? "month" : mode;
  // 📦 식비 묶음 예산이 있으면 그것, 없으면 항목 합계
  const foodBudget = groupBudgetTotal(budget, "FOOD");
  const isFood = (t: Transaction) => CATEGORY_MAP[normalizeCategory(t.category)].group === "FOOD";
  // ✉️ 변동지출 칸은 경조사비를 빼고 (한 번에 큰돈이라 페이스를 흐려요 · 아래 한 줄로 따로)
  const all = computeAllowance(s.paceBudget, txs, period, effective, (t) => inAllowance(normalizeCategory(t.category)));
  const outsideSpent = s.totalVariableSpent - s.paceSpent;
  const food = computeAllowance(foodBudget, txs, period, effective, isFood);
  const marker = period.state === "current" ? period.elapsedPct : null;

  const mom = compareWithPrev(s.usage, prevTxs, period);
  // 비교 기간을 문구에 그대로: 이번 달은 "지난달 1~15일", 말일이 지났거나 지난 달 화면은 "지난달"
  const prevDim = new Date(period.y, period.m - 1, 0).getDate();
  const prevWhen = period.state === "current" && period.day < prevDim ? (period.day === 1 ? "지난달 1일" : `지난달 1~${period.day}일`) : "지난달";
  /** "지난달 1~15일보다 196% 더 썼어요" · "… 35% 덜 썼어요" · "지난달 1~15일엔 기록이 없어요" */
  const momText = (spent: number, prev: number): { text: string; tone: string } | null => {
    if (prev > 0) {
      const ch = pctChange(spent, prev) ?? 0;
      if (ch === 0) return { text: `${prevWhen}과 똑같이 썼어요`, tone: "text-toss-sub" };
      return { text: `${prevWhen}보다 ${Math.abs(ch)}% ${ch > 0 ? "더" : "덜"} 썼어요`, tone: ch > 0 ? "text-toss-red" : "text-toss-green" };
    }
    return spent > 0 ? { text: `${prevWhen}엔 기록이 없어요`, tone: "text-toss-sub" } : null;
  };

  // 📊 항목별 예산도 하루 · 이번 주 · 이번 달을 따라가요
  // 하루 = 하루치 예산(월 예산 ÷ 일수) vs 오늘 쓴 돈 · 이번 주 = 이번 주 날수만큼 vs 이번 주 쓴 돈 (위 칸과 같은 계산)
  // 이번 달 = 지금처럼 한 달 예산 전체 vs 이번 달 쓴 돈
  // 하루를 골라도 항목별은 '이번 주'로 (하루치는 너무 작고 출렁여서 · 11/30 태형 결정)
  // v3 분석 탭(categories만)에선 홈과 따로: 이번 주 / 이번 달 (처음엔 이번 달)
  const catScope = usePref("catScope") || "month";
  const catMode: AvailableMode = part === "categories" ? (isPast ? "month" : catScope) : effective === "month" ? "month" : "week";
  const scoped = catMode !== "month";
  // pool: 💰 예비비 줄은 예비비에서 쓰는 항목(병원비 · 도서 …)까지 합쳐서 (묶음 합계 · 도넛은 항목 그대로)
  const scopeOf = (key: string, pool = true) => {
    const withPool = pool && key === RESERVE_KEY;
    if (!scoped) return { spent: withPool ? pooledSpent(s.usage, key) : s.usage[key as keyof typeof s.usage] || 0, budget: budgetOf(budget, key) };
    const a = computeAllowance(budgetOf(budget, key), txs, period, catMode, (t) => { const k = normalizeCategory(t.category); return k === key || (withPool && isReserveMember(k)); });
    return { spent: a.spent, budget: a.limit };
  };
  // 📦 여러 항목을 한 예산으로 (묶음 · 나머지): 예비비가 들어 있으면 예비비에서 쓰는 항목도 같이
  const expand = (keys: string[]) => keys.flatMap((k) => (k === RESERVE_KEY ? [k, ...reserveMemberKeys()] : [k]));
  const scopeOfPool = (keys: string[], monthBudget: number, monthSpent: number) => {
    if (!scoped) return { spent: monthSpent, budget: monthBudget };
    const set = new Set(expand(keys));
    const a = computeAllowance(monthBudget, txs, period, catMode, (t) => set.has(normalizeCategory(t.category)));
    return { spent: a.spent, budget: a.limit };
  };
  const groupScope = (p: GroupPlan) => scopeOfPool(p.units, p.budget, groupSpentOf(s.usage, p));
  const remainderScope = (p: GroupPlan) => scopeOfPool(p.remainderKeys, p.remainder, remainderSpentOf(s.usage, p));
  const members = reserveMemberKeys().map((k) => CATEGORY_MAP[k]?.short).filter(Boolean);
  const scopeLabel = scoped ? "이번 주" : `${period.m}월`;
  // 오늘 위치: 이번 달은 한 달 중, 이번 주는 한 주 중
  const weekRange = computeAllowance(0, [], period, "week");
  const weekMarker = scoped && period.state === "current" ? Math.round(((period.day - weekRange.from + 1) / weekRange.days) * 100) : null;
  const rowMarker = scoped ? weekMarker : marker;
  const statusPeriod = scoped && weekMarker !== null ? { ...period, elapsedPct: weekMarker } : period;

  // 보여줄 항목: 숨긴 항목은 예산이나 지출이 있을 때만.
  // 예산 없이 정기 결제로만 나가는 항목(통신비)은 줄에 정기 결제 금액을 보여줘요 (고정지출이라 도넛엔 없어요)
  const recurringBy = new Map<string, { amount: number; count: number; posted: boolean }>();
  for (const i of recurring?.items || []) {
    const r = recurringBy.get(i.category) ?? { amount: 0, count: 0, posted: true };
    r.amount += i.amount; r.count++; r.posted = r.posted && i.posted;
    recurringBy.set(i.category, r);
  }
  const recurringOnly = (key: string) => recurringBy.has(key) && budgetOf(budget, key) <= 0 && !s.usage[key as keyof typeof s.usage];
  const showRow = (c: (typeof CATEGORIES)[number]) => {
    // 💰 예비비는 예산을 잡았거나 예비비에서 쓴 돈이 있을 때만
    if (c.key === RESERVE_KEY) return budgetOf(budget, c.key) > 0 || pooledSpent(s.usage, c.key) !== 0;
    const has = budgetOf(budget, c.key) > 0 || s.usage[c.key] !== 0;
    if (has) return true;
    if (recurringBy.has(c.key)) return !scoped; // 이번 주 보기에선 빼요 (한 달에 한 번이라)
    if (MONTH_ONLY.includes(c.key)) return false; // ✉️ 경조사비는 예산을 잡았거나 쓴 달에만
    return !isHiddenCategory(c.key);
  };

  // ✏️ 예산 설정: 항목별 예산 머리줄 오른쪽 (예상 저축액 카드의 '예산 설정'과 같은 모양)
  const editChip = onEditBudget && (
    <button type="button" onClick={onEditBudget}
      className="budget-edit text-xs font-semibold text-toss-sub bg-toss-bg hover:bg-gray-200/70 px-2.5 py-1.5 rounded-xl active:scale-95 transition shrink-0">
      예산 설정
    </button>
  );
  const showAllowance = part !== "categories";
  const showCategories = part !== "allowance";
  const segmented = !isPast && <Segmented<AvailableMode> options={[["day", "하루"], ["week", "이번 주"], ["month", "이번 달"]]} value={mode} onChange={changeMode} />;
  return (
    <Card>
      {showAllowance && <>
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-base font-bold text-toss-text">{isPast ? "이 달은 마감됐어요" : TITLES[mode]}</h2>
        {segmented}
      </div>

      <div className={`grid grid-cols-2 gap-3 items-stretch ${showCategories ? "mb-5" : ""}`}>
        {/* 홈은 그냥 '지출' (정기 결제 · 경조사비를 뺀 매일 쓰는 돈 · 12/15 태형). 예상 저축액 · 예산 설정은 고정지출과 나란히라 '변동지출' 그대로 */}
        <AllowanceBox title="💸 지출" a={all} mode={effective} period={period} help={help === "variable"} onHelp={() => toggleHelp("variable")}
          onOpen={onOpenAllowance && (() => onOpenAllowance("variable", { from: all.from, to: all.to }, `${scopeWord(effective, period)} 지출`, rangeLabel(all, period)))} />
        <AllowanceBox title={foodGroupLabel()} a={food} mode={effective} period={period} help={help === "food"} onHelp={() => toggleHelp("food")} blue
          onOpen={onOpenAllowance && (() => onOpenAllowance("food", { from: food.from, to: food.to }, `${scopeWord(effective, period)} ${plainName(foodGroupLabel())}`, rangeLabel(food, period)))} />
      </div>

      {/* ✉️ 이 달 경조사비: 가용 예산과 따로 (예상 저축액 · 항목별 예산엔 그대로) */}
      {outsideSpent !== 0 && (
        <button type="button" onClick={() => onOpenCategory?.([...OUTSIDE_ALLOWANCE], "경조사비")}
          className={`outside-allowance w-full mt-3 flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-toss-bg text-left active:opacity-70 ${showCategories ? "mb-2" : ""}`}>
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-toss-text">✉️ {period.m}월 경조사비 {formatKRW(outsideSpent)}</span>
            <span className="block text-xs text-toss-sub leading-snug">가용 예산 계산에선 빼요 · 이 달 저축은 그만큼 줄어요</span>
          </span>
          <span className="text-sm font-bold text-toss-blue shrink-0">›</span>
        </button>
      )}

      {help && <CalcHelp kind={help} a={help === "food" ? food : all} mode={effective} period={period} onClose={() => setHelp(null)} />}

      {/* 🏠 홈에선 기본 예산 설정 (이 달 예산에도 적용할 수 있어요) */}
      {onEditDefault && !showCategories && (
        <div className="flex justify-end mt-3">
          <button type="button" onClick={onEditDefault}
            className="budget-default text-xs font-semibold text-toss-sub bg-toss-bg hover:bg-gray-200/70 px-2.5 py-1.5 rounded-xl active:scale-95 transition">
            예산 설정
          </button>
        </div>
      )}
      </>}

      {showCategories && <div className={showAllowance ? "pt-4 border-t border-toss-border" : ""}>
        {showAllowance ? <>
          <div className="flex items-center justify-between mb-1">
            <span className="text-base font-bold text-toss-text">항목별 예산 <span className="budget-scope text-sm font-semibold text-toss-sub">· {scopeLabel}</span></span>
            {editChip || (rowMarker !== null && <TodayMark />)}
          </div>
          {/* 예산 설정 버튼이 머리줄 오른쪽을 쓰면 '오늘 위치'는 한 줄 아래로 */}
          {editChip && rowMarker !== null ? <div className="mb-3"><TodayMark /></div> : <div className="mb-3" />}
        </> : <>
          {/* 분석 탭: 제목 + 하루 · 이번 주 · 이번 달 / 그 아래 범위 · 오늘 위치 · 예산 설정 */}
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-base font-bold text-toss-text">항목별 예산</h2>
            {!isPast && <Segmented<"week" | "month"> options={[["week", "이번 주"], ["month", `${period.m}월`]]} value={catScope} onChange={(v) => setPref("catScope", v)} />}
          </div>
          <div className="flex items-center justify-between gap-2 mb-3">
            <span className="flex items-center gap-2 min-w-0">
              <span className="budget-scope text-sm font-semibold text-toss-sub whitespace-nowrap">{scopeLabel}</span>
              {rowMarker !== null && <TodayMark />}
            </span>
            {editChip}
          </div>
        </>}
        {(() => {
          // 🍩 도넛: 처음엔 예산을 정한 항목만 · 이름을 눌러 넣고 빼요 (계정에 저장돼서 폰 · 웹 같아요)
          const shown = CATEGORIES.filter((c) => showRow(c) && !recurringOnly(c.key));
          const cats = shown.map((c) => { const sc = scopeOf(c.key, false); return { key: c.key, label: c.label, short: c.short || c.label, group: c.group,
            spent: Math.max(0, sc.spent), budget: sc.budget,
            color: categoryColor(c.key) }; });
          if (!cats.length) return null;
          // 💰 예비비와 '예비비에서 쓰기' 항목은 한 묶음으로 (조각은 각자 색 그대로)
          // 처음엔 예산이 있는 항목 + 📦 묶음 나머지를 쓰는 항목
          const selected = tieReserve(donutPick ?? CATEGORIES.filter((c) => budgetOf(budget, c.key) > 0 || !!remainderPlanFor(budget, c.key)).map((c) => c.key));
          const save = (next: Set<string>) => setPref("donutPick", [...tieReserve(next)]);
          const unit = (keys: string[]) => [...new Set(keys.flatMap(reserveUnit))];
          // 📦 묶음 나머지 예산: 나머지를 쓰는 항목이 하나라도 들어가면 도넛 예산에 더해요
          const pools = GROUPS.map((g) => groupPlanOf(budget, g.key)).filter((p): p is GroupPlan => !!p && p.remainder > 0)
            .map((p) => ({ keys: expand(p.remainderKeys), budget: remainderScope(p).budget }));
          return <CategoryDonut cats={cats} pools={pools} showBudget={donutBudget !== false}
            onToggleBudget={() => setPref("donutBudget", donutBudget === false)} groups={GROUPS.map((g) => ({ key: g.key, label: g.shortLabel }))} selected={selected}
            onToggle={(k) => { const n = new Set(selected); const on = !n.has(k); unit([k]).forEach((x) => (on ? n.add(x) : n.delete(x))); save(n); }}
            onToggleGroup={(keys, on) => { const n = new Set(selected); unit(keys).forEach((k) => (on ? n.add(k) : n.delete(k))); save(n); }}
            onPick={(k) => onOpenCategory?.([k], CATEGORY_MAP[k as keyof typeof CATEGORY_MAP]?.label ?? k)} />;
        })()}

        <div className="space-y-5">
          {GROUPS.map((g) => {
            // 숨긴 항목은 예산이나 지출이 있을 때만
            const cats = CATEGORIES.filter((c) => c.group === g.key && showRow(c));
            if (!cats.length) return null;
            const gBudget = cats.reduce((t, c) => t + scopeOf(c.key, false).budget, 0);
            const gSpent = cats.reduce((t, c) => t + scopeOf(c.key, false).spent, 0);
            // 📦 묶음 예산이 있으면 묶음 막대 (한 항목이 넘쳐도 묶음 안에서 메워져요 · 오늘 위치 없이)
            const plan = groupPlanOf(budget, g.key);
            const gs = plan ? groupScope(plan) : null;
            const gst = gs ? getStatus(gs.spent, gs.budget, statusPeriod, false) : null;
            const gRemain = gs ? gs.budget - gs.spent : 0;
            const rs = plan ? remainderScope(plan) : null;
            const onRemainder = (k: string) => !!plan && (plan.remainderKeys.includes(k) || (isReserveMember(k) && plan.remainderKeys.includes(RESERVE_KEY)));
            return (
              <div key={g.key}>
                {gs && gst ? (
                  <button type="button" onClick={() => onOpenCategory?.(expand(plan!.units), g.label)}
                    className="budget-group-plan block w-full text-left rounded-xl -mx-1 px-1 py-0.5 mb-3 active:bg-toss-bg transition">
                    <div className="flex items-center justify-between text-sm mb-1.5">
                      <span className={`budget-group px-2 py-0.5 rounded-md text-xs font-bold ${g.badge}`}>{g.label} ›</span>
                      <span className={`font-bold num shrink-0 ml-2 ${gRemain < 0 ? "text-toss-red" : "text-toss-text"}`}>
                        {gRemain < 0 ? `${formatKRW(-gRemain)} 넘었어요` : `${formatKRW(gRemain)} 남음`}
                      </span>
                    </div>
                    <ProgressBar pct={Math.max(0, gs.budget > 0 ? Math.round((gs.spent / gs.budget) * 100) : 0)} barClass={gst.bar} marker={null} />
                    <div className="flex justify-between items-center text-xs text-toss-sub num mt-1 gap-2">
                      <span className="truncate">{formatKRW(gs.spent)} / {formatKRW(gs.budget)} · 묶음 예산</span>
                      <span className={`font-bold shrink-0 ${gst.text}`}>{gs.budget > 0 ? Math.round((gs.spent / gs.budget) * 100) : 0}%</span>
                    </div>
                  </button>
                ) : (
                <div className="flex items-center justify-between mb-2.5">
                  <button type="button" onClick={() => onOpenCategory?.(cats.map((c) => c.key), g.label)}
                    className={`budget-group px-2 py-0.5 rounded-md text-xs font-bold active:opacity-60 ${g.badge}`}>{g.label} ›</button>
                  <span className="text-xs text-toss-sub num">{gBudget > 0 ? `${formatKRW(gSpent)} / ${formatKRW(gBudget)}` : `${formatKRW(gSpent)} 썼어요`}</span>
                </div>
                )}
                <div className="space-y-3.5">
                  {cats.map((cat) => {
                    const sc = scopeOf(cat.key);
                    const b = sc.budget;
                    const spent = sc.spent;
                    const remain = b - spent;
                    const pct = Math.max(0, b > 0 ? Math.round((spent / b) * 100) : spent > 0 ? 100 : 0);
                    const st = getStatus(spent, b, statusPeriod, cat.paced);
                    // 지난달 비교는 이번 달 화면에서만
                    const cmp = scoped ? null : mom;
                    const prev = cmp?.prev[cat.key] ?? 0;
                    const mt = cmp ? momText(spent, prev) : null;
                    const prevNote = mt?.text;
                    // 예산을 안 정한 항목(통신비·교통비 등): 막대 없이 쓴 돈만
                    // 🔁 정기 결제로 나가는 항목은 그 금액도 (고정지출로 따로 계산)
                    const rec = scoped ? undefined : recurringBy.get(cat.key);
                    if (b <= 0) {
                      // 예비비가 예산 없이 나머지를 쓰면, 예비비에서 쓰는 항목은 각자 줄에 있으니 예비비 줄은 자기 것만
                      if (cat.key === RESERVE_KEY && onRemainder(cat.key)) { const own = scopeOf(cat.key, false); if (own.spent === 0 && !rec) return null; }
                      const recOnly = !!rec && spent === 0;
                      // 날짜는 정기 결제 창에 있으니 여기선 빼요 (여러 개면 정신없어서 · 12/15 태형)
                      const recText = rec && `${rec.count > 1 ? `${rec.count}건 · ` : ""}${rec.posted ? "" : "아직 안 나간 것 있어요 · "}고정지출로 따로 계산해요`;
                      // 아직 안 나간 정기 결제뿐이면 기록이 없으니 정기 결제 창을 열어요
                      const open = recOnly && !rec.posted && onOpenRecurring ? onOpenRecurring : () => onOpenCategory?.([cat.key], cat.label);
                      return (
                      <button type="button" key={cat.key} onClick={open}
                        className="budget-row w-full text-left flex items-center justify-between gap-2 py-1 px-3 -mx-1 rounded-xl bg-toss-bg/70 active:opacity-70">
                        <div className="min-w-0">
                          <span className="text-sm font-semibold text-toss-text">{cat.label}</span>
                          <span className="ml-1.5 px-1.5 py-0.5 rounded text-[10px] font-bold bg-white text-toss-sub align-middle">{recOnly ? "🔁 정기 결제" : isReserveMember(cat.key) ? "💰 예비비에서" : onRemainder(cat.key) ? "📦 나머지에서" : "기록만"}</span>
                          {recOnly ? <span className="budget-rec block text-xs text-toss-sub num">{recText}</span>
                            : <>
                              {prevNote && <span className={`budget-mom block text-xs num ${mt?.tone}`}>{prevNote}</span>}
                              {rec && <span className="budget-rec block text-xs text-toss-sub num">🔁 정기 결제 {formatKRW(rec.amount)}은 고정지출로 따로</span>}
                            </>}
                        </div>
                        <span className="text-sm font-bold num shrink-0 text-toss-text">{(() => { const sp = cat.key === RESERVE_KEY && onRemainder(cat.key) ? scopeOf(cat.key, false).spent : spent; return recOnly ? formatKRW(rec.amount) : sp > 0 ? `${formatKRW(sp)} 썼어요` : "아직 없어요"; })()}</span>
                      </button>
                      );
                    }
                    const isReserve = cat.key === RESERVE_KEY;
                    return (
                      <button type="button" key={cat.key} onClick={() => onOpenCategory?.(isReserve ? [cat.key, ...reserveMemberKeys()] : [cat.key], cat.label)}
                        className="budget-row block w-full text-left rounded-xl -mx-1 px-1 py-0.5 active:bg-toss-bg transition">
                        <div className="flex items-center justify-between text-sm mb-1.5">
                          <span className="font-semibold text-toss-text truncate min-w-0">{cat.label}</span>
                          <span className={`font-bold num shrink-0 ml-2 ${remain < 0 ? "text-toss-red" : "text-toss-text"}`}>
                            {remain < 0 ? `${formatKRW(-remain)} 넘었어요` : `${formatKRW(remain)} 남음`}
                          </span>
                        </div>
                        <ProgressBar pct={pct} barClass={st.bar} marker={cat.paced ? rowMarker : null} />
                        <div className="flex justify-between items-center text-xs text-toss-sub num mt-1 gap-2">
                          <span className="truncate">{formatKRW(spent)} / {formatKRW(b)}</span>
                          <span className={`font-bold shrink-0 ${st.text}`}>{st === STATUS.fast ? "빨라요 · " : ""}{pct}%</span>
                        </div>
                        {/* 💰 예비비: 어디서 쓴 돈이 들어오는지 */}
                        {isReserve && <p className="budget-reserve text-xs text-toss-sub mt-0.5">{members.length ? `${members.join(" · ")}에 쓴 돈도 여기서 빠져요` : "카테고리 관리에서 '예비비에서 쓰기'를 켠 항목이 여기서 빠져요"}</p>}
                        {/* 지난달 같은 기간과 비교: 잘리지 않게 한 줄 따로 */}
                        {mt && !isReserve && <p className={`budget-mom text-xs num mt-0.5 ${mt.tone}`}>{mt.text}</p>}
                      </button>
                    );
                  })}
                  {/* 📦 나머지: 세부 예산이 없는 항목이 같이 쓰는 돈 */}
                  {/* 세부 예산이 하나도 없으면 묶음 막대와 같아서 빼요 */}
                  {plan && rs && plan.subTotal > 0 && (plan.remainder > 0 || rs.spent !== 0) && (() => {
                    const rRemain = rs.budget - rs.spent;
                    const rPct = Math.max(0, rs.budget > 0 ? Math.round((rs.spent / rs.budget) * 100) : rs.spent > 0 ? 100 : 0);
                    const rst = getStatus(rs.spent, rs.budget, statusPeriod, false);
                    const names = expand(plan.remainderKeys).map((k) => CATEGORY_MAP[k]?.short).filter(Boolean);
                    return (
                      <button type="button" onClick={() => onOpenCategory?.(expand(plan.remainderKeys), `${g.label} 나머지`)}
                        className="budget-remainder block w-full text-left rounded-xl -mx-1 px-1 py-0.5 active:bg-toss-bg transition">
                        <div className="flex items-center justify-between text-sm mb-1.5">
                          <span className="font-semibold text-toss-text truncate min-w-0">📦 나머지</span>
                          <span className={`font-bold num shrink-0 ml-2 ${rRemain < 0 ? "text-toss-red" : "text-toss-text"}`}>
                            {rRemain < 0 ? `${formatKRW(-rRemain)} 넘었어요` : `${formatKRW(rRemain)} 남음`}
                          </span>
                        </div>
                        <ProgressBar pct={rPct} barClass={rst.bar} marker={null} />
                        <div className="flex justify-between items-center text-xs text-toss-sub num mt-1 gap-2">
                          <span className="truncate">{formatKRW(rs.spent)} / {formatKRW(rs.budget)}</span>
                          <span className={`font-bold shrink-0 ${rst.text}`}>{rPct}%</span>
                        </div>
                        {names.length > 0 && <p className="text-xs text-toss-sub mt-0.5 truncate">{names.join(" · ")}에 쓴 돈</p>}
                      </button>
                    );
                  })()}
                </div>
              </div>
            );
          })}
        </div>

        {/* 🔁 정기 결제는 고정지출이라 위 계산엔 안 들어가요 */}
        {recurring && recurring.total > 0 && (
          <button type="button" onClick={onOpenRecurring}
            className="recurring-note mt-5 w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-toss-bg text-left active:opacity-70">
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-toss-text">🔁 정기 결제 {formatKRW(recurring.total)}</span>
              <span className="block text-xs text-toss-sub truncate">
                {recurring.items.map((i) => i.label).join(" · ")} · 고정지출로 따로 계산해요
              </span>
            </span>
            {onOpenRecurring && <span className="text-sm font-bold text-toss-blue shrink-0">›</span>}
          </button>
        )}
      </div>}
    </Card>
  );
}

const TodayMark = () => <span className="text-xs text-toss-sub flex items-center gap-1"><span className="inline-block w-0.5 h-3 bg-toss-text/50" />오늘 위치</span>;

/** 이모지를 뗀 이름 ("🍽️ 식비" → "식비") */
const plainName = (title: string) => title.replace(/^\P{L}+/u, "").trim();

const PERIOD_WORD: Record<AvailableMode, string> = { day: "하루", week: "이번 주", month: "이번 달" };
/** 내역 창 제목: 오늘 · 이번 주 · 이번 달 (지난 달은 "12월") */
const scopeWord = (mode: AvailableMode, period: PeriodInfo) =>
  period.state !== "current" ? `${period.m}월` : mode === "day" ? "오늘" : mode === "week" ? "이번 주" : "이번 달";
/** 내역 창 부제목: 12월 14일 · 12월 14~20일 · 12월 1~14일 */
const rangeLabel = (a: Allowance, period: PeriodInfo) =>
  a.from === a.to ? `${period.m}월 ${a.from}일` : `${period.m}월 ${a.from}~${a.to}일`;

/** 위쪽 두 칸: 기준 금액 · 쓴 돈 · 더/덜 썼는지 */
function AllowanceBox({ title, a, mode, period, help, onHelp, blue, onOpen }: {
  title: string; a: Allowance; mode: AvailableMode; period: PeriodInfo; help: boolean; onHelp: () => void; blue?: boolean;
  /** 칸을 누르면 그 기간 내역 (? 는 계산 방법) */
  onOpen?: () => void;
}) {
  const past = period.state !== "current";
  const big = mode === "month" ? a.monthBudget : a.limit;
  const barBase = mode === "month" ? a.monthBudget : a.limit;
  const pct = barBase > 0 ? Math.round((a.spent / barBase) * 100) : a.spent > 0 ? 100 : 0;
  const over = a.diff < 0;
  const spentLabel = mode === "day" ? "오늘" : mode === "week" ? `이번 주 (${a.from}~${a.to}일)` : past ? "이 달" : "지금까지";
  // "이번 달 변동지출 예산보다" · "이번 주 식비 예산보다" · "하루 변동지출 예산보다" (지난 달은 "이 달")
  const name = plainName(title);
  const basis = `${mode === "month" && past ? "이 달" : PERIOD_WORD[mode]} ${name} 예산보다`;
  // 칸 전체가 '내역 보기' 버튼, ? 는 그 위 오른쪽 위에 따로 (버튼 안에 버튼은 못 넣어서)
  const Box = onOpen ? "button" : "div";
  return (
    <div className="relative">
    <Box {...(onOpen ? { type: "button" as const, onClick: onOpen, "aria-label": `${title.replace(/^\P{L}+/u, "").trim()} 쓴 내역 보기` } : {})}
      className={`allowance block w-full h-full text-left rounded-2xl p-3.5 ${blue ? "bg-toss-blueLight/80" : "bg-toss-bg"} ${onOpen ? "active:scale-[0.98] transition" : ""}`}>
      <span className={`text-sm block pr-6 ${blue ? "font-semibold text-toss-blue" : "font-medium text-toss-sub"}`}>
        {title}
      </span>
      <span className="text-[11px] text-toss-sub block mt-0.5">{PERIOD_WORD[mode]} {mode === "month" ? "예산" : "기준"}</span>
      <span className="text-lg font-bold num block text-toss-text leading-tight">{formatKRW(big)}</span>
      <div className="mt-2">
        <ProgressBar pct={pct} barClass={pct > 100 ? "bg-toss-red" : blue ? "bg-toss-blue" : "bg-gray-500"}
          marker={mode === "month" && !past ? period.elapsedPct : null} track={blue ? "bg-white/70" : "bg-white"} />
      </div>
      <span className="text-xs text-toss-sub num mt-1.5 block leading-snug">{spentLabel} {formatKRW(a.spent)} 썼어요{onOpen && <b className="ml-0.5 text-toss-blue">›</b>}</span>
      <span className={`allowance-diff text-sm font-bold num block mt-0.5 leading-snug ${over ? "text-toss-red" : "text-toss-green"}`}>
        <span className="block text-[11px] font-medium text-toss-sub">{basis}</span>
        {/* 금액 · 문구 · 이모지를 한 줄로: 칸이 좁으면 글자가 칸 너비에 맞춰 작아져요.
            그래도 안 들어가면(아주 좁은 폰 · 큰 금액) 금액 / "덜 썼어요 👍" 두 덩어리로만 나뉘어요 (👍 혼자 내려가지 않게) */}
        <span className="block [container-type:inline-size]">
          <span className="flex flex-wrap gap-x-1 text-[clamp(10px,7.6cqw,14px)] tracking-tight">
            {a.diff === 0 ? <span className="whitespace-nowrap">딱 맞게 썼어요 👌</span> : <>
              <span className="whitespace-nowrap">{formatKRW(Math.abs(a.diff))}</span>
              <span className="whitespace-nowrap">{over ? "더 썼어요" : "덜 썼어요 👍"}</span>
            </>}
          </span>
        </span>
      </span>
    </Box>
    <button type="button" aria-label="계산 방법" aria-pressed={help} onClick={onHelp}
      className={`absolute top-2 right-2 w-7 h-7 inline-flex items-center justify-center rounded-full text-[11px] font-bold ${help ? "bg-toss-blue text-white" : "bg-white text-toss-sub"}`}>?</button>
    </div>
  );
}

/** ? 를 누르면 나오는 계산식 */
function CalcHelp({ kind, a, mode, period, onClose }: { kind: "variable" | "food"; a: Allowance; mode: AvailableMode; period: PeriodInfo; onClose: () => void }) {
  const past = period.state !== "current";
  const name = kind === "food" ? plainName(foodGroupLabel()) : "지출";
  const foodCats = CATEGORIES.filter((c) => c.group === "FOOD").map((c) => c.short).join(" + ");
  const line = (label: string, value: string, strong = false) => (
    <div className={`flex justify-between gap-2 ${strong ? "font-bold text-toss-text" : "text-toss-sub"}`}><span>{label}</span><span className="num shrink-0">{value}</span></div>
  );
  const diffText = a.diff >= 0 ? `${formatKRW(a.diff)} 덜 씀` : `${formatKRW(-a.diff)} 더 씀`;
  return (
    <div className="mb-5 -mt-2 p-3.5 rounded-2xl bg-toss-bg text-sm space-y-1 animate-sheet-up">
      <div className="flex items-center justify-between mb-1">
        <p className="font-bold text-toss-text">{kind === "food" ? josa(foodGroupLabel(), "은", "는") : "지출은"} 이렇게 계산해요</p>
        <button type="button" onClick={onClose} aria-label="닫기" className="text-toss-sub px-1">✕</button>
      </div>
      {line(`이번 달 ${name} 예산${kind === "variable" ? " (경조사비 빼고)" : ""}`, formatKRW(a.monthBudget))}
      {line(`÷ ${period.m}월 일수`, `${period.dim}일`)}
      {line("= 하루 기준 (한 달 내내 같아요)", formatKRW(a.daily), true)}
      <div className="pt-1.5 mt-1 border-t border-toss-border space-y-1">
        {mode === "day" && <>{line("오늘 기준", formatKRW(a.limit))}{line("− 오늘 쓴 돈", formatKRW(a.spent))}</>}
        {mode === "week" && <>{line(`× 이번 주 ${a.from}~${a.to}일`, `${a.days}일`)}{line("= 이번 주 기준", formatKRW(a.limit))}{line("− 이번 주 쓴 돈", formatKRW(a.spent))}</>}
        {mode === "month" && !past && <>{line(`× 오늘까지 (1~${a.to}일)`, `${a.days}일`)}{line("= 오늘까지 기준", formatKRW(a.limit))}{line("− 지금까지 쓴 돈", formatKRW(a.spent))}</>}
        {mode === "month" && past && <>{line("이 달 예산", formatKRW(a.limit))}{line("− 이 달에 쓴 돈", formatKRW(a.spent))}</>}
        {line("= 차이", diffText, true)}
      </div>
      <p className="text-xs text-toss-sub pt-1.5 leading-relaxed">
        {kind === "food" ? `${josa(foodCats || name, "을", "를")} 합쳐서 계산해요. ` : "🔁 정기 결제는 고정지출이라 빼고, ✉️ 경조사비도 빼요(이 달 저축은 그만큼 줄어요). 생필품처럼 한 번에 나가는 돈은 그날 쓴 돈으로 쳐요. "}
        {mode === "month" && !past ? `이번 달 예산은 ${formatKRW(a.monthBudget - a.monthSpent)} 남았어요.` : "덜 쓴 날이 있어도 하루 기준은 바뀌지 않아요."}
      </p>
    </div>
  );
}
