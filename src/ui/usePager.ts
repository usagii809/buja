import { useEffect, useRef, useState, type RefObject } from "react";
import { flushSync } from "react-dom";
import { axisOf, lands, nextStop, speedMeter, stopIndex, type Stop } from "../lib/swipe";
import { calmMotion, noSwipe } from "./noSwipe";
import type { AnalysisTab, Tab } from "./TabBar";

/**
 * 👆 옆으로 밀어 탭 넘기기 (v3.2.138 · 12/22 태형, 하루살이 v0.12.74와 같게): 옆 화면이 손가락을 따라 같이 나와요.
 * - 밀기 시작하면 옆 화면(peek)을 같이 그려두고, 놓으면 넘어가거나 제자리로
 * - 아래 탭끼리는 화면 통째로 (data-pane), 분석 안의 작은 탭끼리는 그 아래 내용만 (data-view)
 * - 손가락은 화면 전체(document)에서 받아요 (v3.2.142): 카드 · 카드 사이 회색 · 빈 곳 · 맨 위 어디서 시작해도 똑같이.
 *   창 · 아래 탭 · 알림은 이 상자의 안도 바깥 칸도 아니라서 빠져요. 입력 칸 · 가로 스크롤은 noSwipe
 */
export function usePager(box: RefObject<HTMLElement>, tab: Tab, sub: AnalysisTab, onGo: (s: Stop) => void) {
  const [peek, setPeek] = useState<(Stop & { tapped?: boolean }) | null>(null);
  const latest = useRef({ tab, sub, onGo });
  latest.current = { tab, sub, onGo };
  const api = useRef({ go: (_: Stop) => { /* 준비 전 */ }, flush: () => { /* 준비 전 */ } });

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let to: Stop | null = null; // 옆 화면 (양 끝이면 null · 살짝만 당겨져요)
    let dir: 1 | -1 = 1;
    let same = false; // 분석 안에서 작은 탭끼리
    let cur: HTMLElement | null = null;
    let next: HTMLElement | null = null;
    let width = 0;
    let x = 0;
    let drop = 0; // 아래로 스크롤한 채 작은 탭을 밀 때, 옆 내용의 맨 위가 화면에 보이게 내려 그린 만큼
    let raf = 0;
    let going = false; // 놓은 뒤 넘어가는 중인지 (중간에 또 누르면 바로 끝내요)

    const clean = () => {
      for (const n of [cur, next]) if (n) n.style.transform = "";
      if (next?.dataset.pane) next.parentElement!.style.paddingTop = "";
    };
    const open = (d: 1 | -1, stop: (Stop & { tapped?: boolean }) | null) => {
      clean();
      dir = d;
      to = stop;
      same = !!to && to.tab === latest.current.tab;
      flushSync(() => setPeek(stop));
      const kind = same ? "view" : "pane";
      cur = el.querySelector(`[data-${kind}="cur"]`);
      next = to ? el.querySelector(`[data-${kind}="next"]`) : null;
      width = same ? (cur?.offsetWidth ?? 0) + 32 : window.innerWidth; // 카드는 화면 양옆 여백(16px씩)까지
      // 맨 위에서 화면 내용이 시작하는 자리 (노치 여백 · 오프라인 띠 아래)
      const top = el.getBoundingClientRect().top + window.scrollY;
      if (!same && next) next.parentElement!.style.paddingTop = `${top}px`;
      drop = same && cur ? Math.max(0, top - cur.getBoundingClientRect().top) : 0;
    };
    const paint = (v: number, down = drop) => {
      x = v;
      if (cur) cur.style.transform = `translateX(${x}px)`;
      if (next) next.style.transform = `translate(${x + dir * width}px, ${down}px)`;
    };
    const finish = (ok: boolean) => {
      cancelAnimationFrame(raf);
      raf = 0;
      const s = to;
      flushSync(() => {
        setPeek(null);
        if (ok && s) latest.current.onGo(s);
      });
      clean();
      cur = next = to = null;
      if (ok && s) window.scrollTo(0, 0);
    };
    const settle = (ok: boolean) => {
      going = ok && !!to;
      const from = x;
      const end = going ? -dir * width : 0;
      const ms = calmMotion() ? 0 : 260;
      // 작은 탭은 넘어가면서 맨 위로 올라가는 것도 같이 움직여요
      const y = going && same ? window.scrollY : 0;
      const t0 = performance.now();
      const step = (t: number) => {
        const p = ms ? Math.min(1, Math.max(0, t - t0) / ms) : 1;
        if (p >= 1) return finish(going);
        const e = 1 - (1 - p) ** 3;
        paint(from + (end - from) * e, going ? drop * (1 - e) : drop);
        if (y) window.scrollTo(0, y * (1 - e));
        raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    };
    const flush = () => { if (raf) finish(going); };

    api.current = {
      flush,
      go: (s) => {
        flush();
        const d = stopIndex(s.tab, s.sub) - stopIndex(latest.current.tab, latest.current.sub);
        if (!d) return;
        open(d > 0 ? 1 : -1, { ...s, tapped: true }); // 눌러서 가는 거면 작은 탭 표시는 바로 바뀌게
        paint(0);
        settle(true);
      }
    };

    let undo: (() => void) | null = null; // 지금 손가락을 따라가는 중이면 그걸 떼는 함수
    const start = (e: TouchEvent) => {
      if (e.touches.length > 1) {
        if (undo) { undo(); if (cur) settle(false); }
        return;
      }
      flush();
      const target = e.target as Element;
      if (!el.contains(target) && !target.contains(el)) return;
      if (noSwipe(target, document.documentElement)) return;
      // 위아래로 스크롤할 게 없는 화면(결산 · 흐름)은 비스듬히 밀어도, 살짝 위아래로 갔다가 옆으로 가도 받아요
      const still = document.documentElement.scrollHeight <= window.innerHeight + 1;
      const { clientX: x0, clientY: y0 } = e.touches[0];
      let base: number | null = null; // 옆으로 밀기로 정해진 자리
      const speed = speedMeter(); // 누른 순간부터 재요 (옆 화면을 처음 그리느라 한두 번 놓쳐도 튕긴 걸 알게)
      speed.add(x0, e.timeStamp);
      const move = (m: TouchEvent) => {
        const { clientX, clientY } = m.touches[0];
        speed.add(clientX, m.timeStamp);
        if (base === null) {
          const axis = axisOf(clientX - x0, clientY - y0, still ? 0.6 : undefined);
          if (!axis) return;
          if (axis === "v") { if (!still) undo?.(); return; }
          base = clientX > x0 ? x0 + 10 : x0 - 10; // 정해질 때까지 움직인 만큼은 빼서 툭 튀지 않게
        }
        if (m.cancelable) m.preventDefault(); // 미는 동안은 위아래로 안 움직이고, 놓아도 버튼이 안 눌려요
        const dx = clientX - base;
        const d = (dx || clientX - x0) < 0 ? 1 : -1;
        if (!cur || d !== dir) open(d, nextStop(latest.current.tab, latest.current.sub, d));
        paint(to ? Math.max(-width, Math.min(width, dx)) : dx * 0.25);
      };
      const end = (m: TouchEvent) => {
        undo?.();
        if (cur) settle(m.type === "touchend" && !!to && lands(-dir * x, -dir * speed.at(m.timeStamp), width));
      };
      // 누른 자리에 직접 달아요: 그 줄이 다시 그려져서 사라져도 손가락을 놓치지 않게
      target.addEventListener("touchmove", move as EventListener, { passive: false });
      target.addEventListener("touchend", end as EventListener);
      target.addEventListener("touchcancel", end as EventListener);
      undo = () => {
        undo = null;
        target.removeEventListener("touchmove", move as EventListener);
        target.removeEventListener("touchend", end as EventListener);
        target.removeEventListener("touchcancel", end as EventListener);
      };
    };
    document.addEventListener("touchstart", start, { passive: true });
    // 아이폰은 손가락을 댄 순간 그 자리에 '막을 수 있는' touchmove가 있는지 보고 움직임을 넘겨줄 방식을 정해요. 누른 뒤에 다는 것만으론 자리마다 달라서 늘 켜둬요
    const keep = () => { /* 받기만 해요 */ };
    document.addEventListener("touchmove", keep, { passive: false });
    return () => {
      cancelAnimationFrame(raf);
      undo?.();
      document.removeEventListener("touchstart", start);
      document.removeEventListener("touchmove", keep);
    };
  }, [box]);

  return { peek, go: (s: Stop) => api.current.go(s), flush: () => api.current.flush() };
}
