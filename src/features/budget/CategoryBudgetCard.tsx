// 📊 분석 › 예산: 항목별 예산 (도넛 · 묶음 · 항목 줄 · 나머지 · 정기 결제) (BudgetCard part="categories"에서 나눔 · v3.1.105)
import { CATEGORIES, CATEGORY_MAP, GROUPS, RESERVE_KEY, budgetOf, categoryColor, groupPlanOf, isNoBudget, isReserveMember, remainderPlanFor, reserveUnit, tieReserve, type Budget, type Category, type GroupInfo, type GroupPlan } from "../../lib/categories";
import type { PeriodInfo } from "../../lib/dates";
import { formatKRW } from "../../lib/format";
import { setPref, usePref } from "../../lib/prefs";
import type { Transaction } from "../../lib/types";
import { Card, ProgressBar, Segmented } from "../../ui/controls";
import type { RecurringMonth } from "../recurring/calc";
import { budgetView, type BudgetView, type Scoped } from "./budgetView";
import { getStatus, STATUS, type ExtraSpent, type Summary } from "./calc";
import { CategoryDonut } from "./CategoryDonut";
import { HelpButton, HelpNote, useHelp } from "../../ui/Help";

export interface CategoryBudgetProps {
  budget: Budget; s: Summary; period: PeriodInfo; txs: Transaction[]; prevTxs: Transaction[];
  /** 🔁 이 달 정기 결제 (고정지출이라 여기 계산에선 빠져요) */
  recurring?: RecurringMonth;
  onOpenRecurring?: () => void;
  /** 그 달 기록 전체 (회사 돈 · 상품권까지) · 결제 id → 환불 합계: 막대 뒤에 옅게 보여줘요 */
  monthTxs?: Transaction[]; refunds?: Map<string, number>;
  /** 옅은 줄을 누르면 그 기록 (support = 자기계발비 · 회사 지원이 섞여 있어서 회사가 낸 돈으로 보여줘요) */
  onOpenExtra?: (label: string, subtitle: string, pick: (t: Transaction) => boolean, support: boolean) => void;
  /** ✏️ 예산 설정 창 열기 */
  onEditBudget?: () => void;
  /** 항목(이나 묶음)을 누르면 그 기록 보기 */
  onOpenCategory?: (keys: string[], title: string) => void;
}

export function CategoryBudgetCard(props: CategoryBudgetProps) {
  const { budget, period, recurring, onOpenRecurring, onEditBudget } = props;
  // 이번 주 / 이번 달 (처음엔 이번 달 · 계정에 저장)
  const catScope = usePref("catScope") || "month";
  const v = budgetView({ ...props, scope: catScope });
  const [help, toggleHelp] = useHelp();
  return (
    <Card>
      <div className="flex items-center justify-between mb-2">
        <h2 className="text-base font-bold text-toss-text">항목별 예산</h2>
        {!v.isPast && <Segmented<"week" | "month"> options={[["week", "이번 주"], ["month", `${period.m}월`]]} value={catScope} onChange={(x) => setPref("catScope", x)} />}
      </div>
      <div className="flex items-center justify-between gap-2 mb-3">
        <span className="flex items-center gap-2 min-w-0">
          <span className="budget-scope text-sm font-semibold text-toss-sub whitespace-nowrap">{v.scopeLabel}</span>
          {v.rowMarker !== null && <TodayMark />}
          <HelpButton open={help} onClick={toggleHelp} label="항목별 예산 설명" />
        </span>
        {onEditBudget && (
          <button type="button" onClick={onEditBudget}
            className="budget-edit text-xs font-semibold text-toss-sub bg-toss-bg hover:bg-gray-200/70 px-2.5 py-1.5 rounded-xl active:scale-95 transition shrink-0">
            예산 설정
          </button>
        )}
      </div>

      {help && (
        <HelpNote onClose={toggleHelp} className="mb-3">
          <p>막대의 세로선은 오늘 위치예요. 조금씩 자주 쓰는 항목이 오늘 위치보다 10% 넘게 앞서면 '빨라요'.</p>
          <p>📦 <b>묶음 예산</b>이 있으면 묶음 막대가 위에, 세부 예산이 없는 항목은 <b>나머지</b>를 같이 써요.</p>
          <p>💰 <b>예비비</b> 줄엔 '예비비에서 쓰기' 항목(병원비 등)의 지출도 들어가요.</p>
          <p>🔁 <b>정기 결제</b>는 고정지출이라 여기 계산엔 안 들어가요.</p>
        </HelpNote>
      )}

      <DonutBlock budget={budget} v={v} onOpenCategory={props.onOpenCategory} />

      <div className="space-y-5">
        {GROUPS.map((g) => <GroupBlock key={g.key} g={g} v={v} {...props} />)}
      </div>

      {/* 🔁 정기 결제는 고정지출이라 위 계산엔 안 들어가요 */}
      {recurring && recurring.total > 0 && (
        <button type="button" onClick={onOpenRecurring}
          className="recurring-note mt-5 w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-toss-bg text-left active:opacity-70">
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-toss-text">🔁 정기 결제 {formatKRW(recurring.total)}</span>
            <span className="block text-xs text-toss-sub truncate">{recurring.items.map((i) => i.label).join(" · ")}</span>
          </span>
          {onOpenRecurring && <span className="text-sm font-bold text-toss-blue shrink-0">›</span>}
        </button>
      )}
    </Card>
  );
}

const TodayMark = () => <span className="text-xs text-toss-sub flex items-center gap-1"><span className="inline-block w-0.5 h-3 bg-toss-text/50" />오늘 위치</span>;

/** 🍩 도넛: 처음엔 예산이 있는 항목 + 📦 묶음 나머지를 쓰는 항목 · 이름을 눌러 넣고 빼요 (계정에 저장) */
function DonutBlock({ budget, v, onOpenCategory }: { budget: Budget; v: BudgetView; onOpenCategory?: (keys: string[], title: string) => void }) {
  const donutPick = usePref("donutPick");
  const donutBudget = usePref("donutBudget");
  const cats = v.shownCategories().filter((c) => !v.recurringOnly(c.key)).map((c) => {
    const sc = v.scopeOf(c.key, false);
    return { key: c.key, label: c.label, short: c.short || c.label, group: c.group, spent: Math.max(0, sc.spent), budget: sc.budget, color: categoryColor(c.key) };
  });
  if (!cats.length) return null;
  // 💰 예비비와 '예비비에서 쓰기' 항목은 한 묶음으로 (조각은 각자 색 그대로)
  const selected = tieReserve(donutPick ?? CATEGORIES.filter((c) => budgetOf(budget, c.key) > 0 || !!remainderPlanFor(budget, c.key)).map((c) => c.key));
  const save = (next: Set<string>) => setPref("donutPick", [...tieReserve(next)]);
  const unit = (keys: string[]) => [...new Set(keys.flatMap(reserveUnit))];
  // 📦 묶음 나머지 예산: 나머지를 쓰는 항목이 하나라도 들어가면 도넛 예산에 더해요
  const pools = GROUPS.map((g) => groupPlanOf(budget, g.key)).filter((p): p is GroupPlan => !!p && p.remainder > 0)
    .map((p) => ({ keys: v.expand(p.remainderKeys), budget: v.remainderScope(p).budget }));
  return (
    <CategoryDonut cats={cats} pools={pools} showBudget={donutBudget !== false}
      onToggleBudget={() => setPref("donutBudget", donutBudget === false)} groups={GROUPS.map((g) => ({ key: g.key, label: g.shortLabel }))} selected={selected}
      onToggle={(k) => { const n = new Set(selected); const on = !n.has(k); unit([k]).forEach((x) => (on ? n.add(x) : n.delete(x))); save(n); }}
      onToggleGroup={(keys, on) => { const n = new Set(selected); unit(keys).forEach((k) => (on ? n.add(k) : n.delete(k))); save(n); }}
      onPick={(k) => onOpenCategory?.([k], CATEGORY_MAP[k]?.label ?? k)} />
  );
}

/** 묶음 하나: 머리(묶음 예산이 있으면 막대) · 항목 줄 · 📦 나머지 */
function GroupBlock({ g, v, budget, onOpenCategory, onOpenRecurring, onOpenExtra }: CategoryBudgetProps & { g: GroupInfo; v: BudgetView }) {
  const cats = v.shownRows(g.key);
  if (!cats.length) return null;
  const plan = groupPlanOf(budget, g.key);
  const onRemainder = (k: string) => !!plan && (plan.remainderKeys.includes(k) || (isReserveMember(k) && plan.remainderKeys.includes(RESERVE_KEY)));
  const sum = (f: (c: Category) => number) => cats.reduce((t, c) => t + f(c), 0);
  return (
    <div>
      {plan ? (
        <GroupPlanHeader g={g} sc={v.groupScope(plan)} v={v} onOpen={() => onOpenCategory?.(v.expand(plan.units), g.label)} />
      ) : (
        <div className="flex items-center justify-between mb-2.5">
          <button type="button" onClick={() => onOpenCategory?.(cats.map((c) => c.key), g.label)}
            className={`budget-group px-2 py-0.5 rounded-md text-xs font-bold active:opacity-60 ${g.badge}`}>{g.label} ›</button>
          <GroupTotal budget={sum((c) => v.scopeOf(c.key, false).budget)} spent={sum((c) => v.scopeOf(c.key, false).spent)} />
        </div>
      )}
      <div className="space-y-3.5">
        {cats.map((cat) => {
          const sc = v.scopeOf(cat.key);
          const extra = v.extraBy.get(cat.key)!;
          const row = sc.budget > 0
            ? <CategoryBarRow key={cat.key} cat={cat} sc={sc} v={v} extra={extra.total} reserveNames={cat.key === RESERVE_KEY ? v.reserveNames : null}
                onOpen={() => onOpenCategory?.(cat.key === RESERVE_KEY ? v.expand([cat.key]) : [cat.key], cat.label)} />
            : <NoBudgetRow key={cat.key} cat={cat} sc={sc} v={v} onRemainder={onRemainder(cat.key)}
                onOpenCategory={onOpenCategory} onOpenRecurring={onOpenRecurring} />;
          return extra.total > 0
            ? <div key={cat.key}>{row}<ExtraLine extra={extra} inset={sc.budget <= 0} onOpen={() => onOpenExtra?.(cat.label, v.scopeLabel, v.extraPickOf(cat.key), extra.support > 0 || extra.help > 0)} /></div>
            : row;
        })}
        {/* 세부 예산이 하나도 없으면 묶음 막대와 같아서 빼요 */}
        {plan && plan.subTotal > 0 && <RemainderRow plan={plan} g={g} v={v} onOpenCategory={onOpenCategory} />}
      </div>
    </div>
  );
}

const GroupTotal = ({ budget, spent }: { budget: number; spent: number }) => (
  <span className="text-xs text-toss-sub num">{budget > 0 ? `${formatKRW(spent)} / ${formatKRW(budget)}` : `${formatKRW(spent)} 썼어요`}</span>
);

/** 가계부 밖에서 쓴 돈 한 줄 (있을 때만 · 누르면 그 기록) */
function ExtraLine({ extra, inset, onOpen }: { extra: ExtraSpent; inset: boolean; onOpen: () => void }) {
  const parts = [["🏢 회사 돈", extra.company], ["🎁 상품권", extra.gift], ["📚 자기계발 지원", extra.support], ["🏢 회사 지원", extra.help]] as const;
  return (
    <button type="button" onClick={onOpen} className={`budget-extra block text-left text-xs text-toss-sub num py-0.5 active:opacity-60 ${inset ? "px-2" : ""}`}>
      {parts.filter(([, n]) => n !== 0).map(([l, n]) => `${l} ${formatKRW(n)}`).join(" · ")} 별도 ›
    </button>
  );
}

/** 막대 한 줄 (항목 · 묶음 · 나머지가 같이 써요): 이름 · 남음/넘었어요 · 막대 · 쓴 돈/예산 · % */
function BarRow({ className, title, sc, statusOf, marker, onOpen, suffix = "", extra = 0, children }: {
  className: string; suffix?: string; /** 막대 뒤에 옅게 붙일 금액 */ extra?: number; title: React.ReactNode; sc: Scoped; statusOf: (spent: number, budget: number) => ReturnType<typeof getStatus>;
  marker: number | null; onOpen: () => void; children?: React.ReactNode;
}) {
  const remain = sc.budget - sc.spent;
  const pct = Math.max(0, sc.budget > 0 ? Math.round((sc.spent / sc.budget) * 100) : sc.spent > 0 ? 100 : 0);
  const st = statusOf(sc.spent, sc.budget);
  return (
    <button type="button" onClick={onOpen} className={`${className} block w-full text-left rounded-xl -mx-1 px-1 py-0.5 active:bg-toss-bg transition`}>
      <div className="flex items-center justify-between text-sm mb-1.5">
        {title}
        <span className={`font-bold num shrink-0 ml-2 ${remain < 0 ? "text-toss-red" : "text-toss-text"}`}>
          {remain < 0 ? `${formatKRW(-remain)} 넘었어요` : `${formatKRW(remain)} 남음`}
        </span>
      </div>
      <ProgressBar pct={pct} barClass={st.bar} marker={marker} extraPct={sc.budget > 0 ? (extra / sc.budget) * 100 : 0} />
      <div className="flex justify-between items-center text-xs text-toss-sub num mt-1 gap-2">
        <span className="truncate">{formatKRW(sc.spent)} / {formatKRW(sc.budget)}{suffix}</span>
        <span className={`font-bold shrink-0 ${st.text}`}>{st === STATUS.fast ? "빨라요 · " : ""}{pct}%</span>
      </div>
      {children}
    </button>
  );
}

/** 📦 묶음 예산이 있으면 묶음 머리에 막대 (한 항목이 넘쳐도 묶음 안에서 메워져요 · 오늘 위치 없이) */
function GroupPlanHeader({ g, sc, v, onOpen }: { g: GroupInfo; sc: Scoped; v: BudgetView; onOpen: () => void }) {
  return (
    <div className="mb-3">
      <BarRow className="budget-group-plan" sc={sc} marker={null} onOpen={onOpen} suffix=" · 묶음 예산"
        statusOf={(sp, b) => getStatus(sp, b, v.statusPeriod, false)}
        title={<span className={`budget-group px-2 py-0.5 rounded-md text-xs font-bold ${g.badge}`}>{g.label} ›</span>} />
    </div>
  );
}

/** 예산이 있는 항목 줄 */
function CategoryBarRow({ cat, sc, v, extra, reserveNames, onOpen }: { cat: Category; sc: Scoped; v: BudgetView; extra: number; reserveNames: string[] | null; onOpen: () => void }) {
  const mt = v.momText(cat.key);
  return (
    <BarRow className="budget-row" sc={sc} extra={extra} marker={cat.paced ? v.rowMarker : null} onOpen={onOpen}
      statusOf={(sp, b) => getStatus(sp, b, v.statusPeriod, cat.paced)}
      title={<span className="font-semibold text-toss-text truncate min-w-0">{cat.label}</span>}>
      {/* 💰 예비비: 어디서 쓴 돈이 들어오는지 */}
      {reserveNames && reserveNames.length > 0 && <p className="budget-reserve text-xs text-toss-sub mt-0.5 truncate">💰 {reserveNames.join(" · ")} 포함</p>}
      {/* 지난달 같은 기간과 비교: 잘리지 않게 한 줄 따로 */}
      {mt && !reserveNames && <p className={`budget-mom text-xs num mt-0.5 ${mt.tone}`}>{mt.text}</p>}
    </BarRow>
  );
}

/** 예산이 없는 항목 줄: 막대 없이 쓴 돈만 (🔁 정기 결제 · 💰 예비비에서 · 📦 나머지에서 · 기록만) */
function NoBudgetRow({ cat, sc, v, onRemainder, onOpenCategory, onOpenRecurring }: {
  cat: Category; sc: Scoped; v: BudgetView; onRemainder: boolean;
  onOpenCategory?: (keys: string[], title: string) => void; onOpenRecurring?: () => void;
}) {
  const rec = v.recurringBy.get(cat.key);
  // 예비비가 예산 없이 나머지를 쓰면, 예비비에서 쓰는 항목은 각자 줄에 있으니 예비비 줄은 자기 것만
  const own = cat.key === RESERVE_KEY && onRemainder ? v.scopeOf(cat.key, false).spent : null;
  if (own === 0 && !rec && !(v.extraBy.get(cat.key)!.total > 0)) return null;
  const spent = own ?? sc.spent;
  const recOnly = !!rec && sc.spent === 0;
  const mt = v.momText(cat.key);
  // 날짜는 정기 결제 창에 있으니 여기선 빼요 (여러 개면 정신없어서 · 12/15 태형)
  // 경고만 글로: 아직 안 나간 정기 결제가 있을 때 (v3.1.106 설명 줄이기)
  const recText = rec && !rec.posted ? "아직 안 나간 것 있어요" : null;
  // 아직 안 나간 정기 결제뿐이면 기록이 없으니 정기 결제 창을 열어요
  const open = recOnly && !rec.posted && onOpenRecurring ? onOpenRecurring : () => onOpenCategory?.([cat.key], cat.label);
  // 꼬리표는 셋만: 🔁 정기 결제 · 💰 예비비 · 📦 나머지 ('기록만'은 빼요)
  const tag = recOnly || isNoBudget(cat.key) ? "🔁 정기 결제" : isReserveMember(cat.key) ? "💰 예비비" : onRemainder ? "📦 나머지" : null;
  return (
    <button type="button" onClick={open}
      className="budget-row w-full text-left flex items-center justify-between gap-2 py-1 px-3 -mx-1 rounded-xl bg-toss-bg/70 active:opacity-70">
      <div className="min-w-0">
        <span className="text-sm font-semibold text-toss-text">{cat.label}</span>
        {tag && <span className="ml-1.5 px-1.5 py-0.5 rounded text-[10px] font-bold bg-white text-toss-sub align-middle">{tag}</span>}
        {recOnly ? recText && <span className="budget-rec block text-xs text-toss-amber num">{recText}</span>
          : mt && <span className={`budget-mom block text-xs num ${mt.tone}`}>{mt.text}</span>}
      </div>
      <span className="text-sm font-bold num shrink-0 text-toss-text">{recOnly ? formatKRW(rec.amount) : spent > 0 ? `${formatKRW(spent)} 썼어요` : "아직 없어요"}</span>
    </button>
  );
}

/** 📦 나머지: 세부 예산이 없는 항목이 같이 쓰는 돈 */
function RemainderRow({ plan, g, v, onOpenCategory }: { plan: GroupPlan; g: GroupInfo; v: BudgetView; onOpenCategory?: (keys: string[], title: string) => void }) {
  const sc = v.remainderScope(plan);
  if (!(plan.remainder > 0 || sc.spent !== 0)) return null;
  const names = v.expand(plan.remainderKeys).map((k) => CATEGORY_MAP[k]?.short).filter(Boolean);
  return (
    <BarRow className="budget-remainder" sc={sc} marker={null} onOpen={() => onOpenCategory?.(v.expand(plan.remainderKeys), `${g.label} 나머지`)}
      statusOf={(sp, b) => getStatus(sp, b, v.statusPeriod, false)}
      title={<span className="font-semibold text-toss-text truncate min-w-0">📦 나머지</span>}>
      {names.length > 0 && <p className="text-xs text-toss-sub mt-0.5 truncate">{names.join(" · ")}</p>}
    </BarRow>
  );
}
