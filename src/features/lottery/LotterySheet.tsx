import { useEffect, useRef, useState } from "react";
import { getOrCreateTicket, revealTicket } from "../../data/db";
import type { LotteryTicket } from "../../lib/types";
import { useFeedback } from "../../ui/feedback";
import { useReveal } from "../../ui/reveal";
import { Sheet } from "../../ui/Sheet";
import { useSheetPeek } from "../../ui/SheetLayers";
import { confetti, emojiFloat, emojiPop, emojiRain } from "../fun/confetti";
import { drawTicket, isJackpotSymbol, prizeText, JACKPOT_SYMBOL, LOVE_SYMBOL, LOSE_MESSAGE, symbolsOf, tierTitle, VISIBLE_PRIZES } from "./ticket";
import { notify } from "../feed/notify";
import { isOffline, OFFLINE_MSG, offlineBlocked } from "../../lib/online";
import { LoadingDots, Skeleton } from "../../ui/Loading";

interface Props {
  uid: string;
  myName?: string;
  today: string;
  onClose: () => void;
  onOpenCoupons?: () => void;
}

/** 이만큼 지나도 안 나오면 [다시 시도] */
const SLOW_MS = 10_000;

/** 마지막으로 본 복권: 쿠폰함에서 밀어서 뒤로 갈 때 뒤에 바로 보여줘요 */
let lastTicket: { key: string; t: LotteryTicket } | null = null;

/** 하루 한 장 긁는 복권. 열자마자 결과가 서버에 고정돼서 다시 뽑을 수 없어요 */
export function LotterySheet({ uid, myName, today, onClose, onOpenCoupons }: Props) {
  const { toast } = useFeedback();
  const peek = useSheetPeek();
  const [ticket, setTicket] = useState<LotteryTicket | null>(() => (peek && lastTicket?.key === `${uid}_${today}` ? lastTicket.t : null));
  const [revealed, setRevealed] = useState(!!ticket?.revealed);
  const [showTable, setShowTable] = useState(false);
  const [tableBox, revealTable] = useReveal();
  const [resultBox, revealResult] = useReveal();
  const [slow, setSlow] = useState(false);
  /** 꺼내는 중인 일과 몇 번째 시도인지 (꺼냈거나 · 창을 닫았거나 · 날이 바뀌면 비워서, 그 뒤에 온 답은 안 봐요) */
  const trying = useRef<{ nth: number } | null>(null);
  const slowTimer = useRef<number | undefined>(undefined);
  const stop = () => { trying.current = null; window.clearTimeout(slowTimer.current); };

  /** 복권 꺼내기. 여러 번 물어봐도 서버엔 한 장뿐이라 먼저 온 답 하나만 써요 */
  const load = () => {
    const job = (trying.current ??= { nth: 0 });
    const nth = ++job.nth;
    setSlow(false);
    window.clearTimeout(slowTimer.current);
    slowTimer.current = window.setTimeout(() => setSlow(true), SLOW_MS);
    getOrCreateTicket(uid, today, () => drawTicket(), myName)
      .then((t) => {
        if (trying.current !== job) return; // 늦게 온 답이 이미 긁은 복권을 안 긁은 걸로 되돌리지 않게
        stop();
        lastTicket = { key: `${uid}_${today}`, t };
        setTicket(t);
        setRevealed(t.revealed);
      })
      .catch((err) => {
        console.error("복권 오류:", err);
        if (trying.current !== job || job.nth !== nth) return; // 닫은 창 · 먼저 눌렀던 시도의 늦은 실패가 지금 창을 닫지 않게
        stop();
        toast(isOffline() ? OFFLINE_MSG : "복권을 불러오지 못했어요. 잠시 후 다시 해주세요");
        onClose();
      });
  };
  useEffect(() => {
    if (peek) return;
    load();
    return stop;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, today, peek]);

  const cardRef = useRef<HTMLDivElement>(null);
  const onReveal = () => {
    if (offlineBlocked()) return; // 결과가 서버에 고정돼야 해서 오프라인에선 못 긁어요
    if (!ticket || revealed) return;
    setRevealed(true);
    revealResult(cardRef.current);
    lastTicket = { key: `${uid}_${today}`, t: { ...ticket, revealed: true } };
    revealTicket(ticket.id).catch((err) => console.warn("복권 저장 참고:", err));
    notify.lottery(ticket); // 🔔
    // 🎉 결과에 맞는 이모지가 복권 칸 한가운데에서 터져요 (긁어서 그림이 다 보이는 순간)
    const r = cardRef.current?.getBoundingClientRect();
    const cx = r ? r.left + r.width / 2 : window.innerWidth / 2;
    const cy = r ? r.top + r.height / 2 : window.innerHeight / 3;
    const pic = symbolsOf(ticket)[0];
    if (ticket.tier === "jackpot") { emojiPop(["🍗", "🍺"], cx, cy); confetti(); setTimeout(() => emojiPop(["🍗", "🍺"], cx, cy), 700); toast("🎰🎰🎰 잭팟! 오늘은 치맥 GO!"); }
    else if (ticket.tier === "love") { emojiFloat(["💕"], cx, cy); confetti(); toast("💕 숨겨진 하트 세 개! 뽀뽀 해주기 당첨"); }
    else if (ticket.tier === "prize") { emojiPop([pic, "🎁"], cx, cy); toast(`🎁 ${ticket.rank}등 당첨! 쿠폰함에 넣어뒀어요`); }
    else if (ticket.tier === "bomb") { emojiRain(["💣", "😭"]); toast("💣 펑! 다음 주 일주일간 외식·배달 금지예요"); }
  };

  const resultBg = ticket?.tier === "jackpot" ? "ruby-panel gold-shine text-amber-50"
    : ticket?.tier === "love" ? "bg-gradient-to-br from-rose-100 via-pink-50 to-rose-100 border border-rose-200"
    : ticket?.tier === "prize" ? "bg-indigo-50" : ticket?.tier === "bomb" ? "bg-gray-900 text-white" : "bg-toss-bg";

  return (
    <Sheet title="🎟️ 오늘의 복권" subtitle="하루 한 장! 🎰🎰🎰 나오면 바로 치맥 GO" onClose={onClose}>
      {!ticket ? (
        <div className="space-y-3">
          <div className="h-36 rounded-2xl border-2 border-amber-200 bg-amber-50 flex items-center justify-center gap-3">
            <Skeleton className="w-16 h-20 rounded-xl" /><Skeleton className="w-16 h-20 rounded-xl" /><Skeleton className="w-16 h-20 rounded-xl" />
          </div>
          <LoadingDots>복권을 꺼내는 중이에요</LoadingDots>
          {slow && (
            <button type="button" onClick={() => { if (!offlineBlocked()) load(); }}
              className="w-full py-3 rounded-2xl bg-toss-bg text-toss-text text-sm font-bold">다시 시도</button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {/* ? 를 누르면 당첨표 */}
          <div className="flex justify-end -mb-2">
            <button type="button" onClick={(e) => { setShowTable((v) => !v); revealTable(e.currentTarget); }} aria-label="당첨표 보기" aria-expanded={showTable}
              className={`flex items-center gap-1.5 pl-2.5 pr-1 py-1 rounded-full text-xs font-bold transition ${showTable ? "bg-toss-blue text-white" : "bg-toss-bg text-toss-sub"}`}>
              당첨표
              <span className={`w-5 h-5 rounded-full flex items-center justify-center ${showTable ? "bg-white text-toss-blue" : "bg-white text-toss-sub"}`}>?</span>
            </button>
          </div>
          {showTable && <div ref={tableBox}><PrizeTable /></div>}
          <div ref={cardRef}><ScratchCard symbols={symbolsOf(ticket)} revealed={revealed} onReveal={onReveal} /></div>
          {!revealed && (
            <div className="flex items-center justify-between text-xs text-toss-sub">
              <span>손가락으로 그림 세 칸을 긁어보세요</span>
              <button type="button" onClick={onReveal} className="underline">한 번에 열기</button>
            </div>
          )}
          {revealed && (
            <div ref={resultBox} className={`lottery-result p-4 rounded-2xl text-center ${resultBg}`}>
              {ticket.tier === "jackpot" ? (
                // 금색 글씨 + 🎰은 원래 색 그대로
                <p className="text-xl font-bold"><span className="gold-text">👑 1등!</span> 🎰🎰🎰 <span className="gold-text">치맥 당첨</span></p>
              ) : (
                <p className={`font-bold ${ticket.tier === "love" ? "text-xl text-rose-500" : "text-lg"}`}>{ticket.tier === "almost" && symbolsOf(ticket).filter((x) => x === "💣").length === 2 ? "😮‍💨 휴, 살았다!" : tierTitle(ticket.tier, ticket.rank)}</p>
              )}
              <p className="text-base font-semibold mt-1 whitespace-pre-line leading-relaxed">{ticket.tier === "lose" ? LOSE_MESSAGE : prizeText(ticket)}</p>
              {(ticket.tier === "prize" || ticket.tier === "love" || ticket.tier === "jackpot") && onOpenCoupons && (
                <button type="button" onClick={onOpenCoupons}
                  className={`mt-2 px-3 py-1.5 rounded-full text-xs font-bold ${ticket.tier === "jackpot" ? "bg-white/15 text-amber-50" : "bg-white text-indigo-600"}`}>
                  🎫 쿠폰함에 넣어뒀어요 · 보러 가기 ›
                </button>
              )}
              {ticket.tier !== "lose" && (
                <p className={`text-xs mt-2 ${ticket.tier === "bomb" || ticket.tier === "jackpot" ? "text-white/60" : "text-toss-sub"}`}>
                  {ticket.tier === "almost" ? LOSE_MESSAGE : "내일 또 한 장이 도착해요"}
                </p>
              )}
            </div>
          )}

        </div>
      )}
    </Sheet>
  );
}

/** 등수별 그림과 상품 */
function PrizeTable() {
  return (
    <div className="rounded-2xl bg-toss-bg p-3.5 animate-sheet-up">
      <div className="space-y-2">
        {VISIBLE_PRIZES.map((row) => (
          <div key={row.symbol} className="flex items-center gap-3">
            <span className={`w-11 shrink-0 text-center text-xs font-bold rounded-full py-0.5 ${row.tier === "jackpot" ? "bg-gradient-to-b from-amber-200 to-amber-500 text-zinc-900" : row.tier === "bomb" ? "bg-gray-800 text-white" : "bg-white text-toss-sub"}`}>
              {row.rank ? `${row.rank}등` : "폭탄"}
            </span>
            <span className="w-[72px] shrink-0 text-lg leading-none tracking-tight">
              {row.tier === "jackpot"
                ? <span className="inline-block px-1.5 py-1 rounded-lg lux-cell text-base leading-none tracking-tight">{JACKPOT_SYMBOL.repeat(3)}</span>
                : row.symbol.repeat(3)}
            </span>
            <span className="text-sm text-toss-text leading-snug">
              {row.tier === "jackpot" ? "🍗🍺 치맥 GO! (묻지도 따지지도 않기)" : row.tier === "bomb" ? "🔒 다음 주 일주일간 외식·배달 금지" : row.prize}
            </span>
          </div>
        ))}
        <div className="flex items-center gap-3 pt-1.5 border-t border-toss-border">
          <span className="w-11 shrink-0 text-center text-xs font-bold rounded-full py-0.5 bg-white text-toss-sub">꽝</span>
          <span className="text-sm text-toss-sub leading-snug">그 외 · 내일 또 도전!</span>
        </div>
      </div>
    </div>
  );
}

const Symbol = ({ s }: { s: string }) =>
  s === "7" ? <span className="text-[56px] leading-none lux-seven ruby-text">7</span> : <span className="text-[42px] leading-none">{s}</span>;

const cellClass = (s: string) =>
  isJackpotSymbol(s) ? "lux-cell" : s === LOVE_SYMBOL ? "bg-rose-50 ring-2 ring-rose-200" : "bg-white shadow-sm";

/**
 * 은박을 손가락으로 긁어내는 카드.
 * 그림 세 칸이 각각 60% 넘게 드러나야 열려요 (겉만 긁어서는 안 열려요)
 */
function ScratchCard({ symbols, revealed, onReveal }: { symbols: string[]; revealed: boolean; onReveal: () => void }) {
  const jackpot = revealed && symbols.length === 3 && symbols.every(isJackpotSymbol);
  const love = revealed && symbols.length === 3 && symbols.every((s) => s === LOVE_SYMBOL);
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const boxRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const drawing = useRef(false);
  const moves = useRef(0);

  useEffect(() => {
    if (revealed) return;
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const { width, height } = wrap.getBoundingClientRect();
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    const g = ctx.createLinearGradient(0, 0, width, height);
    g.addColorStop(0, "#BFC5CE");
    g.addColorStop(0.5, "#EEF1F5");
    g.addColorStop(1, "#AEB5BF");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = "rgba(255,255,255,0.55)";
    for (let i = 0; i < 60; i++) ctx.fillRect(Math.random() * width, Math.random() * height, 2, 2);
    ctx.fillStyle = "#6B7684";
    ctx.font = "bold 17px Pretendard, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("🪙 여기를 긁어보세요", width / 2, height / 2);
  }, [revealed]);

  /** 그림 칸마다 얼마나 드러났는지 확인 */
  const checkProgress = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const cr = canvas.getBoundingClientRect();
    const scale = canvas.width / cr.width;
    const allOpen = boxRefs.current.every((box) => {
      if (!box) return false;
      const b = box.getBoundingClientRect();
      const x = Math.max(0, Math.floor((b.left - cr.left) * scale));
      const y = Math.max(0, Math.floor((b.top - cr.top) * scale));
      const w = Math.max(1, Math.floor(b.width * scale));
      const h = Math.max(1, Math.floor(b.height * scale));
      const data = ctx.getImageData(x, y, w, h).data;
      let clear = 0;
      let total = 0;
      for (let i = 3; i < data.length; i += 4 * 8) { total++; if (data[i] === 0) clear++; }
      return total > 0 && clear / total >= 0.6;
    });
    if (allOpen) onReveal();
  };

  const scratch = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const r = canvas.getBoundingClientRect();
    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath();
    ctx.arc(e.clientX - r.left, e.clientY - r.top, 22, 0, Math.PI * 2);
    ctx.fill();
    if (++moves.current % 8 === 0) checkProgress();
  };

  return (
    <div ref={wrapRef} className={`relative h-36 rounded-2xl overflow-hidden border-2 select-none ${jackpot ? "ruby-panel gold-shine border-amber-300" : love ? "border-rose-300 bg-gradient-to-br from-rose-100 to-pink-50" : "border-amber-300 bg-gradient-to-br from-amber-50 to-yellow-100"}`}>
      <div className="absolute inset-0 flex items-center justify-center gap-3">
        {symbols.map((s, i) => (
          <span key={i} ref={(el) => { boxRefs.current[i] = el; }}
            className={`w-16 h-20 rounded-xl flex items-center justify-center ${cellClass(s)}`}>
            <Symbol s={s} />
          </span>
        ))}
      </div>
      {!revealed && (
        <canvas ref={canvasRef} className="absolute inset-0 cursor-pointer" style={{ touchAction: "none" }}
          onPointerDown={(e) => { drawing.current = true; e.currentTarget.setPointerCapture(e.pointerId); scratch(e); }}
          onPointerMove={(e) => { if (drawing.current) scratch(e); }}
          onPointerUp={() => { drawing.current = false; checkProgress(); }}
          onPointerCancel={() => { drawing.current = false; }} />
      )}
    </div>
  );
}
