// ₿ 홈: 지금 얼마가 됐는지 (v3.4.196 · 2027-01-01 태형). 누르면 비트코인 창
import { useEffect, useState } from "react";
import { formatKRW } from "../../lib/format";
import { Card } from "../../ui/controls";
import { coinTotal, coinValue, kstDate, signedKRW, signedPct, upDown, type Coin } from "./calc";
import { useQuote, type Quote } from "./upbit";

/** 현재가 + 어제보다. 방금 받은 게 아니면 언제 것인지 */
export function PriceNow({ quote }: { quote: Quote | null }) {
  // 시세가 끊기면 화면을 다시 그릴 일이 없어서, 오래된 걸 알아보게 스스로 다시 봐요
  const [, again] = useState(0);
  useEffect(() => { const t = window.setInterval(() => again((n) => n + 1), 30_000); return () => window.clearInterval(t); }, []);
  if (!quote) return <span className="coin-price text-toss-sub">시세 받는 중</span>;
  const old = Date.now() - quote.at > 90_000, at = new Date(quote.at);
  const when = `${kstDate(quote.at) === kstDate(Date.now()) ? "" : `${at.getMonth() + 1}/${at.getDate()} `}${at.getHours()}:${String(at.getMinutes()).padStart(2, "0")}`;
  return (
    <span className="coin-price whitespace-nowrap num text-toss-text">{formatKRW(quote.price)}{" "}
      {old ? <span className="text-toss-sub">{when}</span> : quote.change !== null && <span className={upDown(quote.change)}>{signedPct(quote.change)}</span>}</span>
  );
}

/** 지금 금액 · 수익 (홈 · 창 같이) */
export function CoinNow({ coin, quote }: { coin: Coin; quote: Quote | null }) {
  const t = coinTotal(coin), v = quote && coinValue(t, quote.price);
  return (
    <>
      <span className="coin-value block text-2xl font-bold num text-toss-text">{v ? formatKRW(v.value) : "…"}</span>
      {v && t.won > 0 && <span className={`coin-profit block text-sm font-bold num ${upDown(v.profit)}`}>{signedKRW(v.profit)} ({signedPct(v.pct)})</span>}
    </>
  );
}

export function CoinCard({ coin, onOpen }: { coin: Coin; onOpen: () => void }) {
  const quote = useQuote(), t = coinTotal(coin);
  return (
    <Card className="coin-card">
      <div className="flex items-baseline justify-between gap-2 mb-3">
        <h2 className="shrink-0 text-base font-bold text-toss-text">₿ 비트코인</h2>
        <span className="min-w-0 text-xs"><PriceNow quote={quote} /></span>
      </div>
      <button type="button" onClick={onOpen} className="coin-tile block w-full px-3.5 py-3 rounded-2xl bg-toss-bg text-left active:opacity-70">
        <span className="flex items-center justify-between gap-2">
          <span className="min-w-0"><CoinNow coin={coin} quote={quote} /></span>
          <b className="shrink-0 text-sm text-toss-blue">›</b>
        </span>
        <span className="block mt-2.5 pt-2.5 border-t border-toss-border space-y-1.5">
          {[["모은 돈", formatKRW(t.won)], ["평균 매수가", t.avg ? formatKRW(t.avg) : "없음"]].map(([label, value]) => (
            <span key={label} className="flex items-baseline justify-between gap-3 text-xs"><span className="text-toss-sub">{label}</span><span className="num font-semibold text-toss-text">{value}</span></span>
          ))}
        </span>
      </button>
    </Card>
  );
}
