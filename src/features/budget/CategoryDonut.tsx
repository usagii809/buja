// 🍩 항목별 예산을 얼마나 썼는지 한눈에: 항목마다 색 조각 + 남은 예산은 회색
// 조각이나 아래 이름을 누르면 그 항목 기록을 보여줘요
import { compactKRW, formatShort } from "../../lib/format";

export interface DonutItem {
  key: string;
  label: string;
  spent: number;
  color: string;
}

/** 항목 색 (순서대로 돌려 써요) */
export const DONUT_COLORS = ["#3182F6", "#F04452", "#FFB331", "#00B386", "#8B5CF6", "#EC4899", "#14B8A6", "#F97316", "#64748B", "#A3E635"];

export function CategoryDonut({ items, budget, onPick }: { items: DonutItem[]; budget: number; onPick?: (key: string) => void }) {
  const used = items.filter((i) => i.spent > 0);
  const spent = used.reduce((s, i) => s + i.spent, 0);
  // 예산을 넘으면 쓴 돈 전체를 한 바퀴로
  const whole = Math.max(budget, spent, 1);
  const pct = budget > 0 ? Math.round((spent / budget) * 100) : 0;
  const R = 52, C = 2 * Math.PI * R;
  let offset = 0;
  return (
    <div className="category-donut flex items-center gap-4 mb-4">
      <div className="relative w-32 h-32 shrink-0">
        <svg viewBox="0 0 128 128" className="w-full h-full -rotate-90" role="img" aria-label={`항목별 예산 ${pct}% 사용`}>
          <circle cx="64" cy="64" r={R} fill="none" stroke="rgb(var(--toss-border))" strokeWidth="16" />
          {used.map((i) => {
            const len = (i.spent / whole) * C;
            const el = (
              <circle key={i.key} cx="64" cy="64" r={R} fill="none" stroke={i.color} strokeWidth="16"
                strokeDasharray={`${Math.max(0, len - 1.5)} ${C}`} strokeDashoffset={-offset}
                className="donut-seg cursor-pointer" onClick={() => onPick?.(i.key)}>
                <title>{`${i.label} ${formatShort(i.spent)}`}</title>
              </circle>
            );
            offset += len;
            return el;
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
          <span className={`text-xl font-bold num ${pct > 100 ? "text-toss-red" : "text-toss-text"}`}>{pct}%</span>
          <span className="donut-sub text-[11px] leading-tight text-toss-sub num text-center">{compactKRW(spent)}원<br />/ {compactKRW(budget)}원</span>
        </div>
      </div>
      <div className="min-w-0 flex-1 grid grid-cols-1 gap-1">
        {[...used].sort((a, b) => b.spent - a.spent).slice(0, 6).map((i) => (
          <button key={i.key} type="button" onClick={() => onPick?.(i.key)} className="flex items-center gap-1.5 text-xs text-left min-w-0 active:opacity-60">
            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: i.color }} />
            <span className="text-toss-text truncate">{i.label}</span>
            <span className="ml-auto text-toss-sub num shrink-0">{(() => { const p = spent > 0 ? (i.spent / spent) * 100 : 0; return p > 0 && p < 1 ? "1% 미만" : `${Math.round(p)}%`; })()}</span>
          </button>
        ))}
        {used.length === 0 && <span className="text-xs text-toss-sub">아직 쓴 돈이 없어요</span>}
      </div>
    </div>
  );
}
