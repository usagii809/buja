// 📮 주간 · 월간 보고서 창 (v3.2.169 · 12/27 태형)
import { formatKRW } from "../../lib/format";
import { Segmented } from "../../ui/controls";
import { Sheet } from "../../ui/Sheet";
import { SkeletonRows } from "../../ui/Loading";
import type { Brief, BriefKind } from "./calc";

export function BriefSheet({ brief: b, loading, isLatest, onKind, onOpenList, onOpenTotal, onClose }: {
  brief: Brief; loading: boolean;
  /** 바로 지난주 보고서인지 (제목 '지난주 보고' / 더 예전 것은 '주간 보고') */
  isLatest: boolean;
  onKind: (k: BriefKind) => void;
  /** 큰 숫자(주간) · 많이 쓴 곳 · 경조사비 → 쓴 내역 */
  onOpenList: (title: string, category?: string, outside?: boolean) => void;
  /** 월간의 전체 쓴 돈 → 그 달 도넛 */
  onOpenTotal: () => void;
  onClose: () => void;
}) {
  const week = b.kind === "week";
  const over = b.diff < 0;
  return (
    <Sheet title={week ? (isLatest ? "지난주 보고" : "주간 보고") : `${Number(b.key.slice(5))}월 보고`} subtitle={b.range} onClose={onClose}>
      <div className="mb-4"><Segmented<BriefKind> options={[["week", "주간"], ["month", "월간"]]} value={b.kind} onChange={onKind} size="md" /></div>
      {loading ? <SkeletonRows n={4} /> : (
        <div className="brief">
          <button type="button" onClick={() => (week ? onOpenList(b.range) : onOpenTotal())} className="brief-total block text-left active:opacity-70">
            {!week && <span className="block text-sm text-toss-sub">전체 지출</span>}
            <span className="text-2xl font-bold num text-toss-text">{formatKRW(b.total)}<b className="ml-1.5 text-base text-toss-blue">›</b></span>
          </button>
          {b.base > 0 && (
            <p className={`brief-diff text-sm font-semibold num mt-0.5 ${over ? "text-toss-red" : "text-toss-green"}`}>
              {week ? "기준" : "지출 예산"} {formatKRW(b.base)}{b.diff === 0 ? "에 딱 맞게 썼어요" : `보다 ${formatKRW(Math.abs(b.diff))} ${over ? "더" : "덜"} 썼어요`}
            </p>
          )}
          {b.lines.length > 0 && <p className="brief-text mt-4 p-4 rounded-2xl bg-toss-bg text-[15px] leading-relaxed text-toss-text break-keep">{b.lines.join(" ")}</p>}
          {b.saved !== null && (
            <p className="brief-saved mt-4 flex items-center justify-between gap-2 px-1 text-sm">
              <span className="text-toss-sub font-medium">모은 돈</span>
              <span className={`font-bold num ${b.saved >= 0 ? "text-toss-blue" : "text-toss-red"}`}>{formatKRW(b.saved)}</span>
            </p>
          )}
          {b.top.length > 0 && (
            <div className="mt-5">
              <h3 className="px-1 mb-1 text-sm font-bold text-toss-text">많이 쓴 곳</h3>
              <div className="divide-y divide-toss-border">
                {b.top.map((r) => <Row key={r.key} label={r.label} amount={r.amount} onClick={() => onOpenList(r.label, r.key)} />)}
              </div>
            </div>
          )}
          {b.outside !== 0 && <div className="mt-3 rounded-xl bg-toss-bg px-2"><Row label="✉️ 경조사비 (따로)" amount={b.outside} onClick={() => onOpenList("경조사비", "livingEvents", true)} /></div>}
        </div>
      )}
    </Sheet>
  );
}

const Row = ({ label, amount, onClick }: { label: string; amount: number; onClick: () => void }) => (
  <button type="button" onClick={onClick} className="brief-row w-full flex items-center justify-between gap-2 px-1 py-3 text-sm text-left active:opacity-70">
    <span className="min-w-0 truncate text-toss-text">{label}</span>
    <span className="font-bold num text-toss-text whitespace-nowrap">{formatKRW(amount)}<b className="ml-1.5 text-toss-blue">›</b></span>
  </button>
);
