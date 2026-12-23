import { useEffect, useRef } from "react";
import type { LotteryTicket } from "../../lib/types";
import { CouponTicket } from "./CouponSheet";

/** 뜨자마자 눌린 건 다른 걸 누르려던 손가락이라 안 받아요 */
const IGNORE_MS = 500;

/**
 * 🎫 상대가 쿠폰을 썼을 때 가운데 알림 창 (v3.2.144 · 12/23 태형 A안 · v3.2.145 흰 창 + 반투명 배경)
 * 쿠폰은 쿠폰함과 같은 모양, 문구는 푸시 알림과 같게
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
      className="coupon-alert fixed inset-0 z-[85] flex items-center justify-center p-4 bg-black/45 backdrop-blur-sm outline-none touch-none animate-coupon-alert">
      <div className="coupon-alert-card w-full max-w-xs bg-white rounded-3xl p-5 shadow-xl text-center">
        <h2 id="couponAlertTitle" className="text-lg font-bold text-toss-text break-keep">{who} 님이 쿠폰을 썼어요</h2>
        <div className="mt-4 text-left"><CouponTicket t={ticket} wrap /></div>
        <p className="mt-3.5 text-sm text-toss-sub">내 차례예요 😇</p>
        {more > 0 && <p className="mt-1 text-xs text-toss-muted">{more}장 더 있어요</p>}
        <button type="button" onClick={press}
          className="coupon-alert-ok mt-4 w-full py-3 rounded-xl bg-toss-blue text-white text-sm font-bold active:scale-[0.98] transition">확인</button>
      </div>
    </div>
  );
}
