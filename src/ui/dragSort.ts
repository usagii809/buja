// ↕️ 끌어서 순서 바꾸기 (예산 설정 · 카테고리 관리에서 같이 써요)
// 쓰는 법: 줄들을 감싼 곳에 data-sort-group, 줄마다 data-sort-row + style={styleOf(묶음, i)}, 손잡이에 onPointerDown={(e) => start(e, 묶음, i, 보이는 키들)}
import { useRef, useState } from "react";

/**
 * ↕️ 손가락(또는 마우스)으로 ⠿를 끌어서 순서 바꾸기. 아이폰 사파리는 HTML 끌어놓기를 터치로 못 써서 pointer 이벤트로 직접 해요.
 * 끄는 줄은 손가락을 따라가고, 지나친 줄은 그 줄 높이만큼 비켜줘요. 손을 떼면 onMove(보이는 항목, 원래 자리, 새 자리)
 */
export function useDragSort(onMove: (shown: string[], from: number, to: number) => void) {
  const [st, setSt] = useState<{ group: string; from: number; to: number; dy: number; h: number } | null>(null);
  const ref = useRef<{ group: string; from: number; shown: string[]; y0: number; mids: number[]; h: number; to: number } | null>(null);
  const start = (e: React.PointerEvent<HTMLElement>, group: string, from: number, shown: string[]) => {
    if (e.button !== 0) return;
    const box = e.currentTarget.closest("[data-sort-group]");
    if (!box) return;
    e.preventDefault();
    const rows = [...box.querySelectorAll<HTMLElement>(":scope > [data-sort-row]")].map((r) => r.getBoundingClientRect());
    const gap = rows.length > 1 ? rows[1].top - rows[0].bottom : 0;
    const h = rows[from].height + gap;
    ref.current = { group, from, shown, y0: e.clientY, mids: rows.map((r) => r.top + r.height / 2), h, to: from };
    setSt({ group, from, to: from, dy: 0, h });
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      const d = ref.current; if (!d) return;
      const dy = ev.clientY - d.y0;
      const mid = d.mids[d.from] + dy;
      let to = d.from;
      while (to < d.mids.length - 1 && mid > d.mids[to + 1]) to++;
      while (to > 0 && mid < d.mids[to - 1]) to--;
      d.to = to;
      setSt({ group: d.group, from: d.from, to, dy, h: d.h });
    };
    const end = () => {
      el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", end); el.removeEventListener("pointercancel", end);
      const d = ref.current; ref.current = null; setSt(null);
      if (d && d.to !== d.from) onMove(d.shown, d.from, d.to);
    };
    el.addEventListener("pointermove", move); el.addEventListener("pointerup", end); el.addEventListener("pointercancel", end);
  };
  const styleOf = (group: string, i: number): React.CSSProperties | undefined => {
    if (!st || st.group !== group) return undefined;
    if (i === st.from) return { transform: `translateY(${st.dy}px)`, position: "relative", zIndex: 10, borderRadius: 12, background: "rgb(var(--toss-card, 255 255 255))", boxShadow: "0 6px 18px rgba(0,0,0,.12)" };
    const shift = st.from < st.to && i > st.from && i <= st.to ? -st.h : st.from > st.to && i < st.from && i >= st.to ? st.h : 0;
    return { transform: `translateY(${shift}px)`, transition: "transform .15s" };
  };
  return { start, styleOf };
}

