import { useState } from "react";
import { formatShort } from "../../lib/format";
import { ProgressBar } from "../../ui/controls";
import { useReveal } from "../../ui/reveal";
import type { InsightRow, Insights } from "./insights";

const TONE = { good: "bg-green-50 text-toss-green", bad: "bg-red-50 text-toss-red", info: "bg-toss-bg text-toss-sub" };
const ICON = { good: "👏", bad: "👀", info: "💡" };
const BAR = { over: "bg-toss-red", fast: "bg-toss-amber", ok: "bg-toss-blue" };
const TEXT = { over: "text-toss-red", fast: "text-toss-amber", ok: "text-toss-sub" };

/**
 * 📊 카테고리 비교: 지난달(최근 몇 달 평균) 한 달 전체를 기준선으로
 * - 진행 중인 달: 막대 끝 = 지난달 전체, 지금까지 몇 %를 썼는지 + 오늘 위치
 * - 끝난 달: 한 달 vs 한 달 ▲▼
 * embedded: 성적표 카드 안에 들어갈 때 (카드 모양 없이)
 */
export function InsightCard({ data, embedded, onOpenCategory }: {
  data: Insights; embedded?: boolean;
  /** 항목 줄 · 문구를 누르면 이 달 그 항목 내역 */
  onOpenCategory?: (key: string, label: string) => void;
}) {
  const [open, setOpen] = useState(!embedded);
  const [detail, revealDetail] = useReveal();
  const live = data.elapsedPct !== null;
  const base = data.months === 1 ? "지난달" : `최근 ${data.months}개월 평균`;
  const totalShare = data.avgTotal > 0 ? Math.round((data.curTotal / data.avgTotal) * 100) : null;
  const totalPct = data.avgTotal > 0 ? Math.round(((data.curTotal - data.avgTotal) / data.avgTotal) * 100) : null;

  const body = (
    <>
      <div className="space-y-1.5">
        {data.lines.map((l) => {
          const cat = l.key ? data.rows.find((r) => r.cat.key === l.key)?.cat : undefined;
          const cls = `insight-line block w-full text-left px-3 py-2 rounded-xl text-sm font-semibold leading-snug ${TONE[l.tone]}`;
          return cat && onOpenCategory
            ? <button key={l.text} type="button" onClick={() => onOpenCategory(cat.key, cat.label)} className={`${cls} active:opacity-70`}>{ICON[l.tone]} {l.text} <span className="opacity-60">›</span></button>
            : <p key={l.text} className={cls}>{ICON[l.tone]} {l.text}</p>;
        })}
      </div>

      <button type="button" onClick={(e) => { setOpen((v) => !v); revealDetail(e.currentTarget); }} className="insight-toggle mt-3 text-xs font-bold text-toss-sub">
        카테고리별로 자세히 {open ? "▲" : "▼"}
      </button>
      {open && (
        <div ref={detail} className="insight-detail mt-2 space-y-3">
          {data.partialNote && <p className="insight-partial text-[11px] text-toss-amber font-semibold">⚠️ {data.partialNote}</p>}
          <div className="flex items-center gap-3 text-[11px] text-toss-sub">
            <span>막대 끝 = {data.months === 1 ? "지난달 전체" : "한 달 평균"}</span>
            {live && <span className="flex items-center gap-1"><span className="inline-block w-0.5 h-3 bg-toss-text/50" />오늘 위치</span>}
          </div>
          {data.rows.map((r) => <Row key={r.cat.key} r={r} live={live} elapsedPct={data.elapsedPct} base={base}
            onOpen={onOpenCategory && r.cur !== 0 ? () => onOpenCategory(r.cat.key, r.cat.label) : undefined} />)}
        </div>
      )}
    </>
  );

  const header = (
    <div className="flex items-end justify-between mb-2.5 gap-2">
      <div className="min-w-0">
        <h2 className="text-base font-bold text-toss-text">📊 카테고리 비교</h2>
        <p className="insight-sub text-xs text-toss-sub">
          {live ? `${data.months === 1 ? "지난달 전체와" : `${base}(한 달 전체)과`} 비교 · 오늘은 이 달의 ${data.elapsedPct}% 지점` : `${base}과 비교`}
        </p>
      </div>
      {live && totalShare !== null && (
        <span className={`insight-total shrink-0 text-sm font-bold num ${totalShare > 100 ? "text-toss-red" : totalShare > (data.elapsedPct || 0) + 10 ? "text-toss-amber" : "text-toss-text"}`}>
          전체 {totalShare}%
        </span>
      )}
      {!live && totalPct !== null && (
        <span className={`insight-total shrink-0 text-sm font-bold num ${totalPct > 0 ? "text-toss-red" : "text-toss-green"}`}>
          전체 {totalPct > 0 ? "▲" : "▼"}{Math.abs(totalPct)}%
        </span>
      )}
    </div>
  );

  if (embedded) return <div className="mt-4 pt-3 border-t border-toss-border">{header}{body}</div>;
  return <section className="insight-card bg-white rounded-3xl p-5 shadow-sm mb-4">{header}{body}</section>;
}

function Row({ r, live, elapsedPct, onOpen, base }: { r: InsightRow; live: boolean; elapsedPct: number | null; onOpen?: () => void; base: string }) {
  const fill = r.share ?? (r.cur > 0 ? 100 : 0);
  // 이 달에 쓴 게 있으면 눌러서 내역 (0원이면 볼 게 없어서 그냥 줄)
  const Box = onOpen ? "button" : "div";
  return (
    <Box {...(onOpen ? { type: "button" as const, onClick: onOpen } : {})}
      className={`insight-row block w-full text-left ${onOpen ? "rounded-xl -mx-1 px-1 py-0.5 active:bg-toss-bg transition" : ""}`}>
      <div className="flex items-center justify-between text-sm">
        <span className="font-semibold text-toss-text truncate">{r.cat.short}{onOpen && <span className="text-toss-sub font-bold"> ›</span>}</span>
        <span className="num shrink-0 ml-2">
          <b className="text-toss-text">{formatShort(r.cur)}</b>
          <span className="text-toss-sub"> / {base === "지난달" ? "지난달" : "평균"} {r.avg > 0 ? formatShort(r.avg) : "0원"}</span>
          {r.avg === 0 && r.cur > 0 && <b className="ml-1.5 text-toss-sub">NEW</b>}
          {live && r.share !== null && <b className={`ml-1.5 ${TEXT[r.status]}`}>{r.share}%</b>}
          {!live && r.pct !== null && r.pct !== 0 && (
            <b className={`ml-1.5 ${r.pct > 0 ? "text-toss-red" : "text-toss-green"}`}>{r.pct > 0 ? "▲" : "▼"}{Math.abs(r.pct)}%</b>
          )}
        </span>
      </div>
      <div className="mt-1">
        <ProgressBar pct={fill} barClass={r.avg === 0 ? "bg-gray-300" : BAR[r.status]} marker={live && r.cat.paced ? elapsedPct : null} className="h-1.5" />
      </div>
    </Box>
  );
}
