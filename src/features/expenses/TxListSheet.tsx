// 📋 골라 본 내역: 항목별 예산을 누르면 그 항목 기록 · 무지출 달력의 날짜를 누르면 그날 기록
import { netCompanyShare } from "../../lib/support";
import { formatKRW, moneyTone } from "../../lib/format";
import { isFixedRecurring, isGift, isHousehold, type Transaction } from "../../lib/types";
import { Sheet } from "../../ui/Sheet";
import type { RefundIndex } from "./refunds";
import { groupByDate, TxDayGroups } from "./TxRows";

export function TxListSheet({ title, subtitle, txs, now, refundIndex, onEdit, onClose, empty = "기록이 없어요", oneDay = false, support = false, paidOf }: {
  title: string; subtitle?: string; txs: Transaction[]; now: Date; refundIndex?: RefundIndex;
  onEdit: (tx: Transaction) => void; onClose: () => void; empty?: string;
  /** 하루치면 날짜 머리줄은 빼요 (제목에 날짜가 있으니까) */
  oneDay?: boolean;
  /** 📚 홈 자기계발비: 합계 · 줄 금액을 회사가 내준 돈으로 */
  support?: boolean;
  /** 💳 카드 실적: 합계 · 줄 금액을 카드에 결제된 금액으로 (홈 카드 칸의 숫자와 같게) */
  paidOf?: (tx: Transaction) => number;
}) {
  const sorted = [...txs].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0)));
  // 🔁 고정지출로 치는 정기 결제는 목록엔 보이고, 합계에선 따로
  const household = sorted.filter((t) => isHousehold(t) && !isFixedRecurring(t));
  const recurringTotal = sorted.filter((t) => isHousehold(t) && isFixedRecurring(t)).reduce((s, t) => s + (Number(t.amount) || 0), 0);
  const hasRecurring = sorted.some((t) => isHousehold(t) && isFixedRecurring(t));
  const company = sorted.filter((t) => t.company);
  const giftTotal = sorted.filter(isGift).reduce((s, t) => s + (Number(t.amount) || 0), 0);
  const paidTotal = paidOf ? sorted.reduce((s, t) => s + paidOf(t), 0) : 0;
  const total = household.reduce((s, t) => s + (Number(t.amount) || 0), 0);
  const companyTotal = company.reduce((s, t) => s + (Number(t.amount) || 0), 0);
  const onlyRecurring = hasRecurring && household.length === 0;
  // 회사 돈 · 상품권만 있는 목록은 '0원 · ○○ 별도' 대신 그 합계를 크게
  const onlyExtra = household.length === 0 && !hasRecurring && !support && (company.length > 0 || giftTotal > 0);
  return (
    <Sheet title={title} subtitle={subtitle} onClose={onClose}>
      <div className="tx-list-summary flex items-baseline justify-between mb-3">
        <span className="text-sm text-toss-sub">{sorted.length}건</span>
        <span className="text-lg font-bold num text-toss-text">
          {/* 🔁 정기 결제만 있는 목록(통신비 · 구독료)은 0원 대신 정기 결제 합계를 크게 (12/15 태형: "0원이 무슨 뜻이지?") */}
          {paidOf ? <span className={moneyTone(paidTotal)}>{formatKRW(paidTotal)}</span>
            : support ? <span className="text-indigo-600">{formatKRW(sorted.reduce((s, t) => s + netCompanyShare(t, refundIndex?.totals), 0))}</span>
            : onlyExtra ? <span className={company.length ? "text-indigo-600" : "text-pink-500"}>{formatKRW(companyTotal + giftTotal)}</span>
            : onlyRecurring
            ? <><span className={moneyTone(recurringTotal)}>{formatKRW(recurringTotal)}</span><span className="ml-1.5 text-xs font-semibold text-toss-green">🔁 정기 결제 · 고정지출</span></>
            : <span className={moneyTone(total)}>{formatKRW(total)}</span>}
          {!paidOf && !onlyExtra && companyTotal > 0 && <span className="ml-1.5 text-xs font-semibold text-indigo-500">· 🏢 회사 돈 {formatKRW(companyTotal)} 별도</span>}
          {!paidOf && !onlyExtra && giftTotal > 0 && <span className="ml-1.5 text-xs font-semibold text-pink-500">· 🎁 상품권 {formatKRW(giftTotal)} 별도</span>}
          {!paidOf && !support && recurringTotal > 0 && !onlyRecurring && <span className="ml-1.5 text-xs font-semibold text-toss-green">· 🔁 정기 결제 {formatKRW(recurringTotal)} 별도</span>}
        </span>
      </div>
      {sorted.length === 0
        ? <p className="py-10 text-center text-sm text-toss-sub">{empty}</p>
        : <TxDayGroups groups={groupByDate(sorted)} now={now} refundIndex={refundIndex} onEdit={onEdit} showDate={!oneDay} companyView={support} plainAmount={support} paidOf={paidOf} />}
    </Sheet>
  );
}
