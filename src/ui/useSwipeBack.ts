import { useEffect, useRef, type RefObject } from "react";
import { flushSync } from "react-dom";
import { axisOf, lands, speedMeter } from "../lib/swipe";
import { isIosHomeApp } from "../lib/homeApp";
import { calmMotion, noSwipe } from "./noSwipe";

const EDGE = 32; // 왼쪽 끝에서 이만큼 안에서 시작해야 해요
const BEZEL = 12; // 사파리 탭에선 아이폰이 스스로 '뒤로'를 하는 자리라 먼저 막아요 (안 막으면 두 번 뒤로 가요 · 홈 화면 앱은 방문 기록이 없어서 괜찮아요)
const MS = 200;

/**
 * 👈 왼쪽 끝에서 오른쪽으로 밀면 뒤로 (v3.2.138 · 하루살이 ui/useSwipe.ts를 부자 창에 맞게).
 * box = 화면을 덮는 판(어두운 배경), panel = 손가락을 따라오는 창 (같으면 통째로).
 * onReveal(true)이면 바로 앞 창을 뒤에 그려요: 있으면 true, 없으면 앱 화면이 보이게 배경을 걷어요.
 * 돌려주는 값은 지금 옆으로 미는 중인지 (창 머리를 아래로 끌어 닫기와 겹치지 않게)
 */
export function useSwipeBack(box: RefObject<HTMLElement>, panel: RefObject<HTMLElement>, onBack: () => void, onReveal?: (on: boolean) => boolean, off = false) {
  const latest = useRef({ onBack, onReveal, off });
  latest.current = { onBack, onReveal, off };
  const swiping = useRef(false);
  useEffect(() => {
    const root = box.current;
    if (!root) return;
    let from: { x: number; y: number } | null = null;
    let on: HTMLElement | null = null; // 옆으로 밀기로 정해진 뒤 움직이는 창
    let lower = false; // 뒤에 앞 창이 있는지
    let dx = 0;
    let timer = 0;
    let speed = speedMeter();
    const dim = (left: number) => {
      if (on !== root) root.style.backgroundColor = lower ? "transparent" : `rgb(0 0 0 / ${0.45 * left})`;
    };
    const settle = (go: boolean) => {
      const t = on;
      from = null;
      if (!t) return;
      const ms = calmMotion() ? 0 : MS;
      t.style.transition = `transform ${ms}ms ease-out`;
      if (t !== root) root.style.transition = `background-color ${ms}ms ease-out`;
      t.style.transform = go ? `translateX(${window.innerWidth}px)` : "translateX(0)";
      dim(go ? 0 : 1);
      timer = window.setTimeout(() => {
        timer = 0;
        on = null;
        swiping.current = false;
        // 이미 옆으로 나갔으니 닫히는 움직임(아래로 스르륵)은 안 보여줘요
        if (go) root.dataset.swiped = "";
        flushSync(() => {
          if (go) latest.current.onBack();
          latest.current.onReveal?.(false);
        });
        if (!go) clearSwipe(root, t);
      }, ms);
    };
    const start = (e: TouchEvent) => {
      if (timer) { if (e.cancelable) e.preventDefault(); return; }
      if (latest.current.off) return;
      if (e.touches.length > 1) return settle(false);
      const { clientX, clientY } = e.touches[0];
      from = null;
      if (clientX > EDGE || noSwipe(e.target as Element, root)) return;
      if (clientX <= BEZEL && e.cancelable && !isIosHomeApp()) e.preventDefault();
      from = { x: clientX, y: clientY };
      dx = 0;
      speed = speedMeter();
      speed.add(clientX, e.timeStamp);
    };
    const drag = (e: TouchEvent) => {
      if (!from) return;
      const t = e.touches[0];
      speed.add(t.clientX, e.timeStamp);
      if (!on) {
        const axis = axisOf(t.clientX - from.x, t.clientY - from.y);
        if (!axis) return;
        if (axis === "v" || t.clientX < from.x || !e.cancelable || !panel.current) { from = null; return; }
        on = panel.current;
        from.x += 10; // 정해질 때까지 움직인 만큼은 빼서 툭 튀지 않게
        swiping.current = true;
        flushSync(() => { lower = latest.current.onReveal?.(true) ?? false; });
        for (const n of [root, on]) { n.style.transition = "none"; n.style.animation = "none"; }
        on.style.boxShadow = "-8px 0 24px rgba(0,0,0,.18)";
        if (on !== root) root.style.setProperty("backdrop-filter", "none"), root.style.setProperty("-webkit-backdrop-filter", "none");
      }
      if (e.cancelable) e.preventDefault(); // 미는 동안은 위아래로 안 움직이고, 놓아도 버튼이 안 눌려요
      dx = Math.max(0, t.clientX - from.x);
      on.style.transform = `translateX(${dx}px)`;
      dim(1 - Math.min(1, dx / window.innerWidth));
    };
    const end = (e: TouchEvent) => { if (from) settle(lands(dx, speed.at(e.timeStamp), window.innerWidth)); };
    const cancel = () => settle(false);
    root.addEventListener("touchstart", start, { passive: false });
    root.addEventListener("touchmove", drag, { passive: false });
    root.addEventListener("touchend", end);
    root.addEventListener("touchcancel", cancel);
    return () => {
      clearTimeout(timer);
      if (on) latest.current.onReveal?.(false);
      swiping.current = false;
      root.removeEventListener("touchstart", start);
      root.removeEventListener("touchmove", drag);
      root.removeEventListener("touchend", end);
      root.removeEventListener("touchcancel", cancel);
    };
  }, [box, panel]);
  return swiping;
}

/** 밀면서 직접 바꾼 모습 되돌리기 */
export function clearSwipe(root: HTMLElement, panel: HTMLElement) {
  delete root.dataset.swiped;
  for (const p of ["transition", "background-color", "backdrop-filter", "-webkit-backdrop-filter"]) root.style.removeProperty(p);
  for (const p of ["transition", "transform", "box-shadow"]) panel.style.removeProperty(p);
}
