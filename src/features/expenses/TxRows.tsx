// 📋 날짜별로 묶은 기록 줄 (지출 내역 · 항목별 내역 · 그날 내역이 같이 써요)
import { CATEGORY_MAP, categoryColor, normalizeCategory, normalizeSpender } from "../../lib/categories";
import { isDiscounted } from "../../lib/discount";
import { companyShare, isHelped, isShared, isSupported, netCompanyShare, paidPrice } from "../../lib/support";
import { formatDateHeader } from "../../lib/dates";
import { formatKRW, formatShort, moneyTone } from "../../lib/format";
import { isGift, isHousehold, isRefund, type Inflow, type Spender, type Transaction } from "../../lib/types";
import { normalizeInflowPerson } from "../inflow/calc";
import { mergedRefundIds, refundStatus, type RefundIndex } from "./refunds";

export const SPENDER_BADGE: Record<Spender, string> = {
  태형: "bg-blue-50 text-toss-blue",
  경은: "bg-rose-50 text-rose-600",
  공동: "bg-gray-100 text-toss-sub"
};
const sum = (list: Transaction[]) => list.reduce((s, tx) => s + (Number(tx.amount) || 0), 0);

export interface TxDayGroup { date: string; items: Transaction[]; inflows?: Inflow[] }

/** 날짜 내림차순으로 정렬된 기록을 날짜별로 묶어요 */
export function groupByDate(txs: Transaction[]): TxDayGroup[] {
  const groups: TxDayGroup[] = [];
  txs.forEach((tx) => {
    const last = groups[groups.length - 1];
    if (last && last.date === tx.date) last.items.push(tx);
    else groups.push({ date: tx.date, items: [tx] });
  });
  return groups;
}

/** 💵 들어온 돈을 같은 날짜 묶음에 넣어요 (지출이 없는 날은 새 묶음 · 날짜 내림차순) */
export function withInflows(groups: TxDayGroup[], inflows: Inflow[]): TxDayGroup[] {
  if (!inflows.length) return groups;
  const byDate = new Map(groups.map((g) => [g.date, { ...g }]));
  for (const x of inflows) {
    const g = byDate.get(x.date) ?? { date: x.date, items: [] };
    g.inflows = [...(g.inflows ?? []), x];
    byDate.set(x.date, g);
  }
  return [...byDate.values()].sort((a, b) => b.date.localeCompare(a.date));
}

export function TxDayGroups({ groups, now, refundIndex, onEdit, onEditInflow, isFresh, showDate = true, companyView = false, plainAmount = false, paidOf }: {
  groups: TxDayGroup[]; now: Date; refundIndex?: RefundIndex; onEdit: (tx: Transaction) => void;
  onEditInflow?: (item: Inflow) => void;
  isFresh?: (x: { createdAt?: number }) => boolean; showDate?: boolean;
  /** 🏢 회사가 낸 돈으로 보기: 📚 자기계발비 · 회사 지원을 내 부담 대신 회사 금액으로 (회사 돈 필터 · 홈 자기계발비) */
  companyView?: boolean;
  /** 📚 자기계발비 내역 창: 회사가 내준 돈이라 줄 금액에 마이너스를 안 붙여요 */
  plainAmount?: boolean;
  /** 💳 카드 실적 내역: 줄 금액 · 날짜 합계를 카드에 결제된 금액으로 (회사 돈 · 자기계발비 정가도 한 합계로) */
  paidOf?: (tx: Transaction) => number;
}) {
  return <>{groups.map((g) => {
        const dayHousehold = paidOf ? g.items.reduce((s, tx) => s + paidOf(tx), 0) : companyView ? 0 : sum(g.items.filter(isHousehold));
        const dayCompany = paidOf ? 0 : sum(g.items.filter((tx) => tx.company)) + (companyView ? g.items.reduce((s, tx) => s + netCompanyShare(tx, refundIndex?.totals), 0) : 0);
        const dayGift = paidOf ? 0 : sum(g.items.filter(isGift));
        // ↩️ 같은 날 환불은 결제 줄에 합쳐서 (합계엔 그대로 들어가요)
        const merged = mergedRefundIds(g.items);
        const rows = merged.size ? g.items.filter((tx) => !merged.has(tx.id)) : g.items;
        return (
          <div key={g.date} className="pt-4 first:pt-0">
            {showDate && <div className="flex items-center justify-between text-xs font-semibold text-toss-sub pb-1 border-b border-toss-border">
              <span>{formatDateHeader(g.date, now)}</span>
              <span className="num">
                {dayHousehold > 0 && <span className={moneyTone(dayHousehold)}>-{formatKRW(dayHousehold)}</span>}
                {dayHousehold < 0 && <span className="text-toss-sub">↩️ +{formatKRW(-dayHousehold)}</span>}
                {dayHousehold !== 0 && dayCompany > 0 && " · "}
                {dayCompany > 0 && <span className="text-indigo-600">🏢 {formatKRW(dayCompany)}</span>}
                {(dayHousehold !== 0 || dayCompany > 0) && dayGift > 0 && " · "}
                {dayGift > 0 && <span className="text-pink-600">🎁 {formatKRW(dayGift)}</span>}
              </span>
            </div>}
            <div className="divide-y divide-toss-border/70">
              {/* 날짜 옆 합계는 쓴 돈만 · 들어온 돈은 줄에서만 */}
              {g.inflows?.map((x) => {
                const who = normalizeInflowPerson(x.who);
                return (
                  <button key={x.id} type="button" onClick={() => onEditInflow?.(x)}
                    className={`inflow-day-row w-[calc(100%+1rem)] text-left py-3 px-2 -mx-2 flex items-center justify-between gap-3 rounded-xl hover:bg-toss-bg active:bg-toss-bg transition ${isFresh?.(x) ? "animate-row-in" : ""}`}>
                    <div className="min-w-0 flex-1">
                      <p className="text-base font-bold text-toss-text truncate">{x.memo || "부가 수입"}</p>
                      <div className="flex items-center mt-0.5"><span className={`px-1.5 py-0.5 rounded text-xs font-bold ${SPENDER_BADGE[who]}`}>{who}</span></div>
                    </div>
                    <span className="shrink-0 text-base font-bold num text-toss-green">+{formatKRW(Number(x.amount) || 0)}</span>
                  </button>
                );
              })}
              {rows.map((tx) => {
                const cat = CATEGORY_MAP[normalizeCategory(tx.category)];
                const sp = normalizeSpender(tx.spender);
                // ↩️ 환불 연결: 결제엔 "환불됨", 환불엔 "○/○ 결제 환불"
                const rs = refundStatus(tx, refundIndex);
                const byCompany = companyView && isShared(tx);
                const orig = tx.refundOf ? refundIndex?.byId.get(tx.refundOf) : undefined;
                return (
                  <button key={tx.id} type="button" onClick={() => onEdit(tx)}
                    className={`tx-row w-[calc(100%+1rem)] text-left py-3 px-2 -mx-2 flex items-center justify-between gap-3 rounded-xl hover:bg-toss-bg active:bg-toss-bg transition ${isFresh?.(tx) ? "animate-row-in" : ""}`}>
                    <div className="min-w-0 flex-1">
                      <p className="text-base font-bold text-toss-text truncate">{tx.memo || tx.items || cat.label}</p>
                      {tx.memo && tx.items && <p className="text-sm text-toss-sub truncate">{tx.items}</p>}
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className={`px-1.5 py-0.5 rounded text-xs font-bold ${SPENDER_BADGE[sp]}`}>{sp}</span>
                        {tx.company && <span className="px-1.5 py-0.5 rounded text-xs font-bold bg-indigo-50 text-indigo-600">🏢 회사</span>}
                        {isGift(tx) && <span className="px-1.5 py-0.5 rounded text-xs font-bold bg-pink-50 text-pink-600 whitespace-nowrap">🎁 상품권</span>}
                        {isSupported(tx) && <span className="px-1.5 py-0.5 rounded text-xs font-bold bg-violet-50 text-violet-600 whitespace-nowrap">📚 자기계발비</span>}
                        <span className="min-w-0 flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-bold bg-gray-100 text-toss-sub">
                          <span className="shrink-0 w-2 h-2 rounded-full" style={{ background: categoryColor(cat.key) }} />
                          <span className="truncate">{cat.label}</span>
                        </span>
                        {tx.auto && <span className="px-1.5 py-0.5 rounded text-xs font-bold bg-green-50 text-toss-green">🔁 정기 결제</span>}
                        {isRefund(tx) && <span className="px-1.5 py-0.5 rounded text-xs font-bold bg-toss-bg text-toss-sub whitespace-nowrap">↩️ {orig ? `${Number(orig.date.slice(5, 7))}/${Number(orig.date.slice(8))} 결제 환불` : "환불"}</span>}
                        {rs && <span className="px-1.5 py-0.5 rounded text-xs font-bold bg-toss-bg text-toss-sub whitespace-nowrap">↩️ {rs.full ? "전액 환불됨" : `${formatShort(rs.refunded)} 환불됨`}</span>}
                        {tx.pending && <span className="px-1.5 py-0.5 rounded text-xs font-bold bg-amber-50 text-amber-700" title="연결되면 올라가요">⏳ 올리는 중</span>}
                        {tx.reactions && Object.values(tx.reactions).some((r) => r?.e) && (
                          <span className="px-1.5 py-0.5 rounded-full text-xs bg-rose-50 leading-none">{Object.values(tx.reactions).map((r) => r?.e).filter(Boolean).join("")}</span>
                        )}
                      </div>
                    </div>
                    <span className="shrink-0 text-right">
                      <span className={`block text-base font-bold num ${isRefund(tx) ? "text-toss-sub" : rs?.full ? "text-toss-muted line-through" : tx.company || byCompany ? "text-indigo-500" : isGift(tx) ? "text-pink-500" : moneyTone(Number(tx.amount))}`}>{isRefund(tx) ? "+" : (byCompany && plainAmount) || (!byCompany && !paidOf && !Number(tx.amount)) ? "" : "-"}{formatKRW(byCompany ? companyShare(tx) : Math.abs(paidOf ? paidOf(tx) : Number(tx.amount) || 0))}</span>
                      {(byCompany || (paidOf && isShared(tx))) && <span className="block text-xs text-toss-sub num">내 부담 {formatKRW(Number(tx.amount) || 0)}</span>}
                      {isSupported(tx) && !paidOf && <span className="block text-xs text-toss-sub num">정가 {formatKRW(Number(tx.fullPrice))}</span>}
                      {isHelped(tx) && !paidOf && <span className="block text-xs text-toss-sub num">요금 {formatKRW(paidPrice(tx))}</span>}
                      {isDiscounted(tx) && <span className="block text-xs text-toss-sub num">정가 {formatKRW(Number(tx.listPrice))}</span>}
                      {rs && !rs.full && <span className="block text-xs text-toss-sub num">실제 {formatKRW(byCompany ? netCompanyShare(tx, refundIndex?.totals) : paidOf ? Math.round((paidOf(tx) * rs.remaining) / Number(tx.amount)) : rs.remaining)}</span>}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}</>;
}
