import { useEffect, useRef } from "react";
import type { LotteryTicket } from "../../lib/types";
import { couponLabel } from "./coupons";
import { symbolsOf } from "./ticket";

/** 뜨자마자 눌린 건 다른 걸 누르려던 손가락이라 안 받아요 */
const IGNORE_MS = 500;

/**
 * 🎫 상대가 쿠폰을 썼을 때 화면 가득 (v3.2.144 · 12/23 태형 A안)
 * [확인]을 눌러야만 닫혀요: 바깥 누르기 · ESC · 엔터 · 옆으로 밀기로는 안 닫혀요
 */
export function CouponAlert({ ticket, who, more, onOk }: { ticket: LotteryTicket; who: string; more: number; onOk: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const shownAt = useRef(Date.now());

  useEffect(() => {
    // 글자를 쓰는 중이었으면 키보드를 내려요 (적던 내용은 뒤 창에 그대로)
    box.current?.focus({ preventScroll: true });
    // 뒤 창이 키보드에 반응하지 않게 막고, Tab은 [확인]으로
    const onKey = (e: KeyboardEvent) => {
      const btn = box.current?.querySelector("button");
      if (e.target === btn && (e.key === "Enter" || e.key === " ")) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.key === "Tab") btn?.focus();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  const press = () => {
    if (Date.now() - shownAt.current >= IGNORE_MS) { onOk(); return; }
    box.current?.focus({ preventScroll: true }); // 버튼에 포커스가 남으면 이어서 친 엔터가 확인이 돼요
  };

  return (
    <div ref={box} tabIndex={-1} role="alertdialog" aria-modal="true" aria-labelledby="couponAlertTitle" data-noswipe
      className="coupon-alert fixed inset-0 z-[85] flex flex-col bg-toss-blue text-white text-center outline-none touch-none animate-coupon-alert"
      style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "calc(1.5rem + env(safe-area-inset-bottom))" }}>
      <div className="flex-1 min-h-0 flex flex-col items-center justify-center px-6">
        <span className="text-7xl leading-none">🎫</span>
        <h2 id="couponAlertTitle" className="mt-6 text-2xl font-bold break-keep">{who} 님이 쿠폰을 썼어요</h2>
        <div className="mt-7 w-full max-w-sm rounded-3xl border-2 border-dashed border-white/60 bg-white/15 px-5 py-7">
          <p className="text-2xl leading-none">{symbolsOf(ticket).join(" ")}</p>
          <p className="coupon-alert-label mt-4 text-2xl font-extrabold leading-snug break-keep">{couponLabel(ticket)}</p>
        </div>
        <p className="mt-7 text-lg font-bold">내 차례예요 😇</p>
      </div>
      <div className="px-6">
        {more > 0 && <p className="mb-3 text-sm font-semibold text-white/80">{more}장 더 있어요</p>}
        <button type="button" onClick={press}
          style={{ backgroundColor: "#fff", color: "#1b64da" }}
          className="coupon-alert-ok w-full max-w-sm mx-auto block py-4 rounded-2xl text-lg font-bold active:scale-[0.98] transition">확인</button>
      </div>
    </div>
  );
}
