// 🍩 항목별 예산을 얼마나 썼는지 한눈에: 고른 항목마다 색 조각 + 남은 예산은 회색
// - 아래 항목 이름을 누르면 도넛에 넣고 빼요 (뺀 항목은 회색 글씨) · 묶음 이름을 누르면 묶음째로
// - 도넛 조각을 누르면 그 항목 기록을 보여줘요
// - 고른 항목은 계정에 저장돼서 폰 · 웹이 같아요
import { compactKRW, formatKRW, formatShort } from "../../lib/format";

export interface DonutCat {
  key: string;
  label: string;
  short: string;
  group: string;
  spent: number;
  budget: number;
  color: string;
}
export interface DonutGroup { key: string; label: string }


const REST = "rgb(var(--toss-border))";

const won = (n: number) => `${compactKRW(n)}원`;

export function CategoryDonut({ cats, pools = [], groups, selected, showBudget, onToggle, onToggleGroup, onToggleBudget, onPick, total }: {
  cats: DonutCat[]; groups: DonutGroup[]; selected: Set<string>;
  /** 📦 여러 항목이 같이 쓰는 예산 (묶음 나머지): 그 항목이 하나라도 들어가면 예산에 더해요 */
  pools?: { keys: string[]; budget: number }[];
  /** 남은 예산(회색)까지 넣어서 볼지: 넣으면 비율이 '예산 대비', 빼면 '쓴 돈 대비' */
  showBudget: boolean;
  /** 💳 '전체 쓴 돈' 창: 예산 줄 없이 가운데에 고른 항목 합계를 원 단위까지 (환불이 더 많은 항목은 합계에서만 빼요) */
  total?: boolean;
  onToggle: (key: string) => void; onToggleGroup: (keys: string[], on: boolean) => void; onToggleBudget?: () => void; onPick?: (key: string) => void;
}) {
  const used = cats.filter((c) => selected.has(c.key));
  const spent = used.reduce((s, c) => s + Math.max(0, c.spent), 0);
  const budget = used.reduce((s, c) => s + c.budget, 0) + pools.reduce((s, p) => s + (p.keys.some((k) => selected.has(k)) ? p.budget : 0), 0);
  const over = budget > 0 && spent > budget;
  const rest = Math.max(0, budget - spent);
  // 한 바퀴 = 예산을 넣으면 예산(넘으면 쓴 돈), 빼면 쓴 돈
  const whole = Math.max(showBudget ? Math.max(budget, spent) : spent, 1);
  const pct = budget > 0 ? Math.round((spent / budget) * 100) : null;
  const share = (n: number) => { const p = (n / whole) * 100; return p > 0 && p < 1 ? "1%" : `${Math.round(p)}%`; };
  const R = 52, C = 2 * Math.PI * R;
  let offset = 0;
  return (
    <div className="category-donut mb-4">
      <div className="flex justify-center">
        <div className={`relative shrink-0 ${total ? "w-44 h-44" : "w-36 h-36"}`}>
          <svg viewBox="0 0 128 128" className="w-full h-full -rotate-90" role="img" aria-label={showBudget ? `고른 항목 예산 ${pct ?? 0}% 사용` : "고른 항목 쓴 돈 비율"}>
            <circle cx="64" cy="64" r={R} fill="none" stroke={REST} strokeWidth="16" />
            {used.filter((c) => c.spent > 0).map((c) => {
              const len = (c.spent / whole) * C;
              const el = (
                <circle key={c.key} cx="64" cy="64" r={R} fill="none" stroke={c.color} strokeWidth="16"
                  strokeDasharray={`${Math.max(0, len - 1.5)} ${C}`} strokeDashoffset={-offset}
                  className="donut-seg cursor-pointer transition-[stroke-dasharray,stroke-dashoffset] duration-300" onClick={() => onPick?.(c.key)}>
                  <title>{`${c.label} ${won(c.spent)}`}</title>
                </circle>
              );
              offset += len;
              return el;
            })}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
            {total ? <>
              <span className="donut-pct text-base font-bold num text-toss-text">{formatKRW(used.reduce((s, c) => s + c.spent, 0))}</span>
              <span className="donut-sub text-[11px] leading-tight text-toss-sub text-center">{!used.length ? "항목을 골라주세요" : used.length === cats.length ? "전체" : "고른 항목"}</span>
            </> : showBudget && pct !== null ? <>
              <span className={`donut-pct text-xl font-bold num ${over ? "text-toss-red" : "text-toss-text"}`}>{pct}%</span>
              <span className="donut-sub text-[11px] leading-tight text-toss-sub num text-center">{won(spent)}<br />/ {won(budget)}</span>
            </> : <>
              <span className="donut-pct text-base font-bold num text-toss-text">{won(spent)}</span>
              <span className="donut-sub text-[11px] leading-tight text-toss-sub text-center">{used.length ? "쓴 돈" : "항목을 골라주세요"}</span>
            </>}
          </div>
        </div>
      </div>

      {/* 넣고 빼기: 이름을 누르면 바뀌어요 · 마지막 줄 '예산'은 남은 예산(회색)을 넣고 빼요 */}
      <div className="mt-3 space-y-1.5">
        {groups.map((g) => {
          const list = cats.filter((c) => c.group === g.key);
          if (!list.length) return null;
          const allOn = list.every((c) => selected.has(c.key));
          const someOn = list.some((c) => selected.has(c.key));
          return (
            <div key={g.key} className="flex items-start gap-1">
              <button type="button" onClick={() => onToggleGroup(list.map((c) => c.key), !allOn)} aria-pressed={allOn}
                className={`donut-group shrink-0 w-12 py-1 text-left text-xs font-bold active:opacity-60 ${someOn ? "text-toss-text" : "text-toss-muted"}`}>{g.label}</button>
              <div className="flex flex-wrap gap-1 min-w-0">
              {list.map((c) => {
                const on = selected.has(c.key);
                return (
                  <button key={c.key} type="button" onClick={() => onToggle(c.key)} aria-pressed={on}
                    className={`donut-chip flex items-center gap-1 px-2 py-1 rounded-lg text-xs transition active:scale-95 ${on ? "bg-toss-bg text-toss-text" : "text-toss-muted"}`}>
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ background: on ? c.color : "transparent", boxShadow: on ? undefined : "inset 0 0 0 1.5px currentColor" }} />
                    {c.short}
                    {on && c.spent > 0 && <span className="text-toss-sub num">{share(c.spent)}</span>}
                  </button>
                );
              })}
              </div>
            </div>
          );
        })}
        {!total && <div className="flex items-start gap-1">
          <button type="button" onClick={onToggleBudget} aria-pressed={showBudget}
            className={`donut-group donut-budget-label shrink-0 w-12 py-1 text-left text-xs font-bold active:opacity-60 ${showBudget ? "text-toss-text" : "text-toss-muted"}`}>남은<br />예산</button>
          <div className="flex flex-wrap items-center gap-x-1.5 min-w-0">
          <button type="button" onClick={onToggleBudget} aria-pressed={showBudget}
            className={`donut-chip donut-budget flex items-center gap-1 whitespace-nowrap px-2 py-1 rounded-lg text-xs transition active:scale-95 ${showBudget ? "bg-toss-bg text-toss-text" : "text-toss-muted"}`}>
            <span className="w-2 h-2 rounded-full shrink-0" style={{ background: showBudget ? REST : "transparent", boxShadow: showBudget ? "inset 0 0 0 1px rgb(var(--toss-sub) / 0.4)" : "inset 0 0 0 1.5px currentColor" }} />
            {/* 남은 예산(회색 조각)을 넣고 빼요 · 다 쓰고 넘었으면 얼마나 넘었는지 */}
            {over ? <span className={showBudget ? "text-toss-red font-semibold" : ""}>없음 · {formatShort(spent - budget)} 넘었어요</span> : `${formatShort(budget - spent)} 남음`}
            {showBudget && !over && budget > 0 && <span className="text-toss-sub num">{share(rest)}</span>}
          </button>
          </div>
        </div>}
      </div>
    </div>
  );
}
