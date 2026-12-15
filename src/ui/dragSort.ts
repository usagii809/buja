// ↕️ 끌어서 순서 바꾸기 (예산 설정 · 카테고리 관리에서 같이 써요)
// 한 묶음 안: 줄들을 감싼 곳에 data-sort-group, 줄마다 data-sort-row + style={styleOf(묶음, i)}, 손잡이에 onPointerDown={(e) => start(e, 묶음, i, 보이는 키들)}
// 묶음을 넘어서(카테고리 관리): 전체를 감싼 곳에 data-cross-root, 묶음 머리 data-cross="head:묶음", 줄 data-cross="row:키", 빈 묶음 안내 data-cross="fixed:묶음"
import { useRef, useState } from "react";

/** 끄는 중인 모습: 늘어선 것(ids) 중 from번째를 to번째 자리로, 손가락은 dy만큼, 비켜주는 높이 h */
interface Live { scope: string; ids: string[]; from: number; to: number; dy: number; h: number }

/** 화면 위아래 끝 이만큼 안으로 끌면 저절로 스크롤 (항목이 많아서 창이 스크롤될 때 · 다른 묶음까지 끌고 가려고) */
const EDGE = 56;
const MAX_SPEED = 14;

function scrollParent(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const oy = getComputedStyle(p).overflowY;
    if (oy === "auto" || oy === "scroll") return p;
  }
  return null;
}

const LIFTED = (dy: number): React.CSSProperties => ({ transform: `translateY(${dy}px)`, position: "relative", zIndex: 10, borderRadius: 12, background: "rgb(var(--toss-card, 255 255 255))", boxShadow: "0 6px 18px rgba(0,0,0,.12)" });

/**
 * 끌기 공통: 늘어선 것(els)의 from번째를 손가락으로 끌어요. 지나친 것은 h만큼 비켜주고, 손을 떼면 onEnd(to).
 * 손가락이 창 위아래 끝에 가면 저절로 스크롤해요. 끄는 줄은 맨 앞(minTo) · 맨 뒤 자리 밖으로는 안 나가요
 */
function useSortCore() {
  const [st, setSt] = useState<Live | null>(null);
  const active = useRef(false);
  const begin = (e: React.PointerEvent<HTMLElement>, scope: string, els: HTMLElement[], ids: string[], from: number, h: number, minTo: number, onEnd: (to: number) => void) => {
    if (active.current || from < 0 || from >= els.length) return;
    e.preventDefault();
    active.current = true;
    const handle = e.currentTarget;
    const scroller = scrollParent(els[0]);
    const sTop = () => (scroller ? scroller.scrollTop : 0);
    const s0 = sTop();
    // 스크롤해도 맞게 '창 안 내용' 기준 위치로 기억해요
    const mids = els.map((r) => { const b = r.getBoundingClientRect(); return b.top + b.height / 2 + s0; });
    // 맨 앞 · 맨 뒤 자리보다 반 줄 더까지만 (그 밖으로 끌고 가면 창 아래가 늘어나면서 끝없이 스크롤돼요)
    const lo = mids[minTo] - mids[from] - h / 2;
    const hi = mids[mids.length - 1] - mids[from] + h / 2;
    const y0 = e.clientY;
    let y = y0;
    let to = from;
    let raf = 0;
    const update = () => {
      const dy = Math.max(lo, Math.min(hi, y - y0 + sTop() - s0));
      const mid = mids[from] + dy;
      let t = from;
      while (t < mids.length - 1 && mid > mids[t + 1]) t++;
      while (t > minTo && mid < mids[t - 1]) t--;
      to = t;
      setSt({ scope, ids, from, to, dy, h });
    };
    const tick = () => {
      raf = 0;
      if (!scroller) return;
      const r = scroller.getBoundingClientRect();
      const v = y < r.top + EDGE ? -(r.top + EDGE - y) / 3 : y > r.bottom - EDGE ? (y - (r.bottom - EDGE)) / 3 : 0;
      if (!v) return;
      const before = scroller.scrollTop;
      scroller.scrollTop = before + Math.max(-MAX_SPEED, Math.min(MAX_SPEED, v));
      if (scroller.scrollTop === before) return; // 더 갈 데가 없어요
      update();
      raf = requestAnimationFrame(tick);
    };
    setSt({ scope, ids, from, to: from, dy: 0, h });
    handle.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      y = ev.clientY;
      update();
      if (!raf) raf = requestAnimationFrame(tick);
    };
    const end = () => {
      handle.removeEventListener("pointermove", move); handle.removeEventListener("pointerup", end); handle.removeEventListener("pointercancel", end);
      if (raf) cancelAnimationFrame(raf);
      active.current = false;
      setSt(null);
      if (to !== from) onEnd(to);
    };
    handle.addEventListener("pointermove", move); handle.addEventListener("pointerup", end); handle.addEventListener("pointercancel", end);
  };
  /** 늘어선 것 중 i번째의 모습 */
  const styleAt = (scope: string, i: number): React.CSSProperties | undefined => {
    if (!st || st.scope !== scope || i < 0) return undefined;
    if (i === st.from) return LIFTED(st.dy);
    const shift = st.from < st.to && i > st.from && i <= st.to ? -st.h : st.from > st.to && i < st.from && i >= st.to ? st.h : 0;
    return { transform: `translateY(${shift}px)`, transition: "transform .15s" };
  };
  return { begin, styleAt, live: st };
}

/**
 * ↕️ 손가락(또는 마우스)으로 ⠿를 끌어서 순서 바꾸기 (한 묶음 안). 아이폰 사파리는 HTML 끌어놓기를 터치로 못 써서 pointer 이벤트로 직접 해요.
 * 끄는 줄은 손가락을 따라가고, 지나친 줄은 그 줄 높이만큼 비켜줘요. 손을 떼면 onMove(보이는 항목, 원래 자리, 새 자리)
 */
export function useDragSort(onMove: (shown: string[], from: number, to: number) => void) {
  const core = useSortCore();
  const start = (e: React.PointerEvent<HTMLElement>, group: string, from: number, shown: string[]) => {
    if (e.button !== 0) return;
    const box = e.currentTarget.closest("[data-sort-group]");
    if (!box) return;
    const rows = [...box.querySelectorAll<HTMLElement>(":scope > [data-sort-row]")];
    if (rows.length < 2 || !rows[from]) return;
    const r = rows.map((x) => x.getBoundingClientRect());
    const gap = r[1].top - r[0].bottom;
    core.begin(e, group, rows, shown, from, r[from].height + gap, 0, (to) => onMove(shown, from, to));
  };
  const styleOf = (group: string, i: number) => core.styleAt(group, i);
  return { start, styleOf };
}

/** 묶음을 넘어서 끌었을 때 놓은 자리 */
export interface CrossDrop { key: string; group: string; index: number; fromGroup: string; fromIndex: number }

/** 늘어선 것(head:묶음 · row:키 · fixed:묶음)에서 at번째 줄이 들어가는 묶음과 그 안 자리 */
export function slotOf(ids: string[], at: number): { group: string; index: number } {
  let group = "";
  let index = 0;
  for (let i = 0; i < at; i++) {
    const id = ids[i];
    if (id.startsWith("head:")) { group = id.slice(5); index = 0; }
    else if (id.startsWith("row:")) index++;
  }
  return { group, index };
}

/** from번째를 to번째로 옮긴 뒤의 줄 */
export const movedIds = (ids: string[], from: number, to: number) => {
  const next = ids.filter((_, i) => i !== from);
  next.splice(to, 0, ids[from]);
  return next;
};

/**
 * ↕️ 묶음을 넘어서 끌기 (카테고리 관리 · v3.1.107): 묶음 머리와 항목 줄을 위에서부터 한 줄로 이어 보고,
 * 줄을 다른 묶음 머리 아래로 끌어 넣어요. 사이에 있는 머리 · 줄은 끄는 줄 높이만큼 비켜줘요.
 * 손을 떼면 onDrop({ 키, 새 묶음, 그 묶음 안 자리, 원래 묶음, 원래 자리 })
 */
export function useCrossDragSort(onDrop: (d: CrossDrop) => void) {
  const core = useSortCore();
  const start = (e: React.PointerEvent<HTMLElement>, key: string) => {
    if (e.button !== 0) return;
    const root = e.currentTarget.closest("[data-cross-root]");
    if (!root) return;
    const els = [...root.querySelectorAll<HTMLElement>("[data-cross]")];
    const list = els.map((x) => x.dataset.cross || "");
    const from = list.indexOf(`row:${key}`);
    const firstHead = list.findIndex((id) => id.startsWith("head:"));
    if (from < 0 || firstHead < 0) return;
    const was = slotOf(list, from);
    core.begin(e, "cross", els, list, from, els[from].getBoundingClientRect().height, firstHead + 1, (to) => {
      const now = slotOf(movedIds(list, from, to), to);
      if (now.group && (now.group !== was.group || now.index !== was.index)) onDrop({ key, group: now.group, index: now.index, fromGroup: was.group, fromIndex: was.index });
    });
  };
  /** 머리 · 줄 · 빈 묶음 안내의 모습 (id는 data-cross 값) */
  const styleOf = (id: string) => (core.live?.scope === "cross" ? core.styleAt("cross", core.live.ids.indexOf(id)) : undefined);
  /** 끄는 중이면 지금 들어갈 묶음 (머리를 눈에 띄게) */
  const live = core.live?.scope === "cross" ? core.live : null;
  const overGroup = live ? slotOf(movedIds(live.ids, live.from, live.to), live.to).group : null;
  /** 끄는 중이면 원래 묶음 */
  const fromGroup = live ? slotOf(live.ids, live.from).group : null;
  return { start, styleOf, overGroup, fromGroup };
}
