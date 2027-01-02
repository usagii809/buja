// ₿ 비트코인 창: 지금 금액 · 산 기록 · 업비트 금액으로 맞추기 · 등록 · 고치기 (v3.4.196)
import { useState } from "react";
import { createCoin, deleteCoin, updateCoin } from "../../data/db";
import { changeText, editConfirm } from "../../lib/changes";
import { nextDay } from "../../lib/dates";
import { formatKRW } from "../../lib/format";
import { offlineBlocked } from "../../lib/online";
import { MoneyInput, primaryButton } from "../../ui/controls";
import { useFeedback } from "../../ui/feedback";
import { useReveal, useRevealOnMount } from "../../ui/reveal";
import { Sheet, useOnce, useSubmitOnce } from "../../ui/Sheet";
import { buyingNow, coinTotal, dateLabel, fitDate, fiveMinutes, formatQty, lastDue, nextDue, parseQty, pendingDays, timeLabel, type Coin } from "./calc";
import { CoinNow, PriceNow } from "./CoinCard";
import { useQuote } from "./upbit";

const SAVE_FAIL = "저장하지 못했어요. 다시 시도해 주세요";
const BUYING = "지금 사는 중이에요. 몇 분 뒤에 다시 해주세요";
const WAIT = "아직 쌓는 중이에요. 잠시 뒤에 다시 해주세요";
const PASSED = "적는 사이에 사는 시각이 지났어요. 업비트 금액을 다시 확인해 주세요";
const field = "w-full bg-toss-bg text-toss-text text-lg font-bold num rounded-xl px-3.5 py-2.5 outline-none focus:ring-2 focus:ring-toss-blue";
const label = "block text-sm font-medium text-toss-sub mb-1.5";

/** 업비트에 나온 누적금액 · 누적수량 적는 칸 (등록 · 맞추기 같이) */
function TotalFields({ won, qty, onWon, onQty }: { won: number; qty: string; onWon: (n: number) => void; onQty: (s: string) => void }) {
  const q = parseQty(qty);
  const [avg, reveal] = useReveal<HTMLParagraphElement>();
  return (
    <>
      <div>
        <label htmlFor="coinWon" className={label}>업비트 누적금액</label>
        <MoneyInput id="coinWon" value={won} onChange={(n) => { onWon(n); reveal(document.activeElement); }} className={field} />
      </div>
      <div>
        <label htmlFor="coinQty" className={label}>업비트 누적수량</label>
        <input id="coinQty" type="text" inputMode="decimal" autoComplete="off" placeholder="0.00000000" value={qty} className={field}
          onChange={(e) => { onQty(e.target.value.replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1").slice(0, 16)); reveal(e.target); }} />
        {won > 0 && q > 0 && <p ref={avg} className="coin-avg text-xs text-toss-sub num mt-1.5">평균 매수가 <b className="text-toss-text">{formatKRW(won / q)}</b></p>}
      </div>
    </>
  );
}
/** 적은 금액 · 수량이 이상하면 그 이유 */
function wrongTotal(won: number, qty: number, price: number | undefined): string | null {
  if (!won !== !qty) return won ? "누적수량을 적어 주세요" : "누적금액을 적어 주세요";
  const avg = qty ? won / qty : 0;
  // 0을 하나 빠뜨리면 열 배가 되니까, 지금 시세와 너무 다르면 막아요
  return avg && price && (avg > price * 6 || avg < price / 6) ? "금액이나 수량의 자릿수를 확인해 주세요" : null;
}

export function CoinSheet({ coin, onEdit, onClose }: { coin: Coin; onEdit: () => void; onClose: () => void }) {
  const quote = useQuote(), t = coinTotal(coin);
  const [fit, setFit] = useState(false);
  const [shown, setShown] = useState(10);
  const days = Object.entries(coin.days ?? {}).sort(([a], [b]) => b.localeCompare(a));
  const row = (name: string, value: string, cls = "") => (
    <div className={`${cls} flex items-baseline justify-between gap-3 py-1.5 text-sm`}><span className="shrink-0 text-toss-sub">{name}</span><span className="text-right num font-semibold text-toss-text">{value}</span></div>
  );
  return (
    <Sheet title="₿ 비트코인" subtitle={coin.until ? "모으기 멈춤" : `매일 ${timeLabel(coin.time)} · ${formatKRW(coin.amount)}`} onClose={onClose}>
      <div className="space-y-3">
        <section className="coin-now p-4 rounded-2xl bg-toss-bg">
          <CoinNow coin={coin} quote={quote} />
          <div className="mt-2.5 pt-1.5 border-t border-toss-border">
            {row("모은 돈", formatKRW(t.won), "coin-won")}
            {row("모은 수량", formatQty(t.qty), "coin-qty")}
            {row("평균 매수가", t.avg ? formatKRW(t.avg) : "없음", "coin-avgprice")}
            <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm font-semibold"><span className="shrink-0 font-normal text-toss-sub">현재가</span><PriceNow quote={quote} /></div>
            {!coin.until && row("다음에 사는 날", `${dateLabel(nextDue(Date.now(), coin.time))} ${timeLabel(coin.time)}`, "coin-next")}
          </div>
        </section>
        <section className="p-4 rounded-2xl bg-toss-bg">
          <p className="coin-based text-sm text-toss-sub">{dateLabel(coin.base.date)}까지 업비트 금액{t.added > 0 && <> · 그 뒤 <b className="text-toss-text">{t.added}번</b>은 예상값</>}</p>
          <button type="button" onClick={() => setFit(!fit)} aria-expanded={fit} className="coin-fit w-full mt-2 py-2.5 rounded-xl bg-white text-sm font-semibold text-toss-text active:scale-[0.99]">업비트 금액으로 맞추기</button>
          {fit && <FitForm coin={coin} price={quote?.price} onDone={() => setFit(false)} />}
        </section>
        {days.length > 0 && (
          <section className="p-4 rounded-2xl bg-toss-bg">
            <h4 className="text-sm font-bold text-toss-text mb-1">산 기록 <span className="font-normal text-toss-sub">예상값</span></h4>
            <div className="divide-y divide-toss-border">
              {days.slice(0, shown).map(([d, x]) => (
                <div key={d} data-day={d} className="coin-day flex items-center justify-between gap-3 py-2 text-sm num">
                  <span className="text-toss-sub">{dateLabel(d)}</span>
                  <span className="text-right"><b className="block text-toss-text">{formatKRW(x.p)}</b><span className="block text-xs text-toss-sub">{formatKRW(x.w)} · {formatQty(x.q)}</span></span>
                </div>
              ))}
            </div>
            {days.length > shown && <button type="button" onClick={() => setShown(shown + 30)} className="w-full mt-1 py-2 text-sm font-semibold text-toss-sub">더 보기</button>}
          </section>
        )}
        <button type="button" onClick={onEdit} className="w-full py-3 rounded-xl bg-toss-bg text-sm font-bold text-toss-sub active:scale-[0.99]">모으기 고치기</button>
      </div>
    </Sheet>
  );
}

function FitForm({ coin, price, onDone }: { coin: Coin; price?: number; onDone: () => void }) {
  const { toast, confirm } = useFeedback();
  const box = useRevealOnMount();
  const [won, setWon] = useState(0);
  const [qty, setQty] = useState("");
  // 적는 사이에 사는 시각이 지나면 금액을 다시 보게 (calc.ts의 fitDate)
  const [opened, setOpened] = useState(() => Date.now());
  const save = useOnce(async () => {
    if (offlineBlocked()) return;
    const q = parseQty(qty), now = coinTotal(coin);
    if (!won && !q) { toast("업비트에 나온 금액을 적어 주세요"); return; }
    const wrong = wrongTotal(won, q, price);
    if (wrong) { toast(wrong); return; }
    const at = Date.now(), date = fitDate(coin, coin.time, opened, at);
    if (date === "buying") { toast(BUYING); return; }
    if (date === "passed") { toast(PASSED); setOpened(at); return; }
    // 못 쌓은 날이 맞춘 날짜 앞으로 들어가면 그날 기록이 영영 안 남아서, 나중에 금액 · 시각을 바꿀 때 지난달 고정지출이 달라져요
    if (pendingDays(coin, at).length) { toast(WAIT); return; }
    const changes = changeText([["모은 돈", formatKRW(now.won), formatKRW(won)], ["수량", formatQty(now.qty), formatQty(q)]]);
    if (changes && !(await confirm(editConfirm(changes)))) return;
    if (fitDate(coin, coin.time, at, Date.now()) !== date) { toast(PASSED); setOpened(Date.now()); return; }
    try { await updateCoin({ base: { date, won, qty: q } }); toast("업비트 금액으로 맞췄어요"); onDone(); }
    catch (err) { console.error("비트코인 맞추기 오류:", err); toast(SAVE_FAIL); }
  });
  return (
    <div ref={box} className="coin-fit-form mt-3 space-y-3 [&_input]:bg-white">
      <TotalFields won={won} qty={qty} onWon={setWon} onQty={setQty} />
      <button type="button" onClick={() => save()} className={`${primaryButton} w-full`}>맞추기</button>
    </div>
  );
}

/** 처음 등록 (coin = null) · 고치기 */
export function CoinFormSheet({ coin, onClose, onDeleted }: { coin: Coin | null; onClose: () => void; onDeleted: () => void }) {
  const { toast, confirm } = useFeedback();
  const quote = useQuote();
  const [isNew] = useState(!coin);
  const [won, setWon] = useState(0);
  const [qty, setQty] = useState("");
  const [amount, setAmount] = useState(coin?.amount ?? 0);
  const [time, setTime] = useState(coin?.time ?? "");
  /** 사는 중이거나 아직 못 쌓은 날이 있으면 기다리게 (지금 바꾸면 그날이 빠지거나 새 금액으로 쌓여요) */
  const notYet = (c: Coin) => {
    const now = Date.now(), wait = buyingNow(now, c.time) ? BUYING : pendingDays(c, now).length ? WAIT : "";
    if (wait) toast(wait);
    return !!wait;
  };
  const [opened, setOpened] = useState(() => Date.now());

  const submit = useSubmitOnce(async () => {
    if (offlineBlocked()) return;
    const q = parseQty(qty);
    if (isNew) { const wrong = wrongTotal(won, q, quote?.price); if (wrong) { toast(wrong); return; } }
    if (amount <= 0) { toast("한 번에 사는 금액을 적어 주세요"); return; }
    if (!time) { toast("사는 시각을 골라 주세요"); return; }
    const at = fiveMinutes(time);
    try {
      if (isNew) {
        const now = Date.now(), date = fitDate(null, at, opened, now);
        if (date === "buying") { toast(BUYING); return; }
        if (date === "passed") { toast(PASSED); setOpened(now); return; }
        await createCoin({ amount, time: at, base: { date, won, qty: q }, from: nextDay(date) });
        toast("₿ 비트코인 모으기를 등록했어요");
        return; // 등록되면 이 자리에서 비트코인 창으로 바뀌어요 (Sheets.tsx)
      } else {
        if (!coin) { toast("지워진 기록이에요"); return; }
        const changes = changeText([["한 번에", formatKRW(coin.amount), formatKRW(amount)], ["사는 시각", timeLabel(coin.time), timeLabel(at)]]);
        if (changes) {
          if (notYet(coin)) return;
          if (!(await confirm(editConfirm(changes)))) return;
          // 시각을 바꾸면 다음에 사는 날부터 (지난 날을 새 시각으로 또 쌓지 않게)
          await updateCoin({ amount, time: at, ...(at !== coin.time ? { from: nextDue(Date.now(), at) } : {}) });
          toast("모으기를 수정했어요");
        }
      }
      onClose();
    } catch (err) { console.error("비트코인 저장 오류:", err); toast(SAVE_FAIL); }
  });

  const pause = useOnce(async () => {
    if (!coin || offlineBlocked() || notYet(coin)) return;
    try {
      if (coin.until) { await updateCoin({ until: null, from: nextDue(Date.now(), coin.time) }); toast("다시 쌓아요"); }
      else { await updateCoin({ until: lastDue(Date.now(), coin.time) }); toast("쌓기를 멈췄어요"); }
    } catch { toast(SAVE_FAIL); }
  });
  const remove = useOnce(async () => {
    if (!coin || offlineBlocked()) return;
    if (!(await confirm({ title: "비트코인 모으기를 지울까요?", message: "부자에 쌓은 기록이 사라지고 고정지출에서도 빠져요. 업비트에는 영향이 없어요.", okText: "지우기" }))) return;
    try {
      await deleteCoin();
      onDeleted();
      toast("비트코인 모으기를 지웠어요", { label: "되돌리기", onClick: () => { createCoin(coin).then(() => toast("되살렸어요")).catch(() => toast("되살리지 못했어요. 다시 시도해 주세요")); } });
    } catch { toast("지우지 못했어요. 다시 시도해 주세요"); }
  });

  return (
    <Sheet title={isNew ? "₿ 비트코인 모으기" : "모으기 고치기"} onClose={onClose} nextOnDone={isNew ? "empty" : undefined}
      footer={<>
        {!isNew && <button type="button" onClick={remove} className="px-4 py-3.5 rounded-2xl bg-red-50 text-toss-red text-sm font-bold">지우기</button>}
        <button type="submit" form="coinForm" className={primaryButton}>{isNew ? "등록하기" : "저장하기"}</button>
      </>}>
      <form id="coinForm" onSubmit={submit} className="space-y-4">
        {isNew && <TotalFields won={won} qty={qty} onWon={setWon} onQty={setQty} />}
        <div>
          <label htmlFor="coinAmount" className={label}>매일 사는 금액</label>
          <MoneyInput id="coinAmount" value={amount} onChange={setAmount} className={field} />
        </div>
        <div>
          <label htmlFor="coinTime" className={label}>사는 시각</label>
          <input id="coinTime" type="time" step={300} value={time} onChange={(e) => setTime(e.target.value)} className={`${field} block min-w-0 appearance-none text-left`} />
        </div>
        {!isNew && coin && <button type="button" id="coinPause" onClick={pause} className="w-full py-3 rounded-xl bg-toss-bg text-sm font-bold text-toss-text active:scale-[0.99]">{coin.until ? "다시 쌓기" : "쌓기 멈추기"}</button>}
      </form>
    </Sheet>
  );
}
