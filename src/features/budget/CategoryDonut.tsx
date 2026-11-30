// 🍩 항목별 예산을 얼마나 썼는지 한눈에: 고른 항목마다 색 조각 + 남은 예산은 회색
// - 아래 항목 이름을 누르면 도넛에 넣고 빼요 (뺀 항목은 회색 글씨) · 묶음 이름을 누르면 묶음째로
// - 도넛 조각을 누르면 그 항목 기록을 보여줘요
// - 고른 항목은 계정에 저장돼서 폰 · 웹이 같아요
import { compactKRW } from "../../lib/format";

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

/** 항목 색 (항목 순서대로 고정 · 넣고 빼도 색이 안 바뀌어요) */
export const DONUT_COLORS = ["#3182F6", "#F04452", "#FFB331", "#00B386", "#8B5CF6", "#EC4899", "#14B8A6", "#F97316", "#64748B", "#A3E635"];
const REST = "rgb(var(--toss-border))";

const won = (n: number) => `${compactKRW(n)}원`;

export function CategoryDonut({ cats, groups, selected, onToggle, onToggleGroup, onPick }: {
  cats: DonutCat[]; groups: DonutGroup[]; selected: Set<string>;
  onToggle: (key: string) => void; onToggleGroup: (keys: string[], on: boolean) => void; onPick?: (key: string) => void;
}) {
  const used = cats.filter((c) => selected.has(c.key));
  const spent = used.reduce((s, c) => s + Math.max(0, c.spent), 0);
  const budget = used.reduce((s, c) => s + c.budget, 0);
  const rest = Math.max(0, budget - spent);
  // 예산을 넘으면 쓴 돈 전체를 한 바퀴로
  const whole = Math.max(budget, spent, 1);
  const pct = budget > 0 ? Math.round((spent / budget) * 100) : null;
  const R = 52, C = 2 * Math.PI * R;
  let offset = 0;
  return (
    <div className="category-donut mb-4">
      <div className="flex items-center gap-4">
        <div className="relative w-32 h-32 shrink-0">
          <svg viewBox="0 0 128 128" className="w-full h-full -rotate-90" role="img" aria-label={`고른 항목 예산 ${pct ?? 0}% 사용`}>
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
            {pct !== null
              ? <span className={`donut-pct text-xl font-bold num ${pct > 100 ? "text-toss-red" : "text-toss-text"}`}>{pct}%</span>
              : <span className="donut-pct text-base font-bold num text-toss-text">{won(spent)}</span>}
            <span className="donut-sub text-[11px] leading-tight text-toss-sub num text-center">
              {pct !== null ? <>{won(spent)}<br />/ {won(budget)}</> : used.length ? "예산 없는 항목" : "항목을 골라주세요"}
            </span>
          </div>
        </div>
        <div className="min-w-0 flex-1 space-y-1.5 text-[clamp(12px,3.6vw,14px)]">
          <div className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: "conic-gradient(#3182F6 0 40%, #F04452 0 70%, #FFB331 0 85%, #00B386 0)" }} />
            <span className="text-toss-sub whitespace-nowrap">쓴 돈</span><span className="ml-auto pl-2 font-bold num text-toss-text">{won(spent)}</span></div>
          <div className="donut-rest flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: REST }} />
            <span className="text-toss-sub whitespace-nowrap">{spent > budget && budget > 0 ? "넘은 돈" : "남은 예산"}</span>
            <span className={`ml-auto pl-2 font-bold num ${spent > budget && budget > 0 ? "text-toss-red" : "text-toss-text"}`}>{won(spent > budget ? spent - budget : rest)}</span></div>
          <div className="flex items-center gap-1.5 text-xs text-toss-sub"><span className="w-2.5 shrink-0" />
            <span>예산</span><span className="ml-auto num">{won(budget)}</span></div>
        </div>
      </div>

      {/* 넣고 빼기: 이름을 누르면 바뀌어요 */}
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
                    {on && c.spent > 0 && <span className="text-toss-sub num">{spent > 0 ? `${Math.max(1, Math.round((c.spent / spent) * 100))}%` : ""}</span>}
                  </button>
                );
              })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
