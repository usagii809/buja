import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { SheetLayerContext } from "./SheetLayers";
import { nextOnKeyboardDone, toTop, type NextOnDone } from "./reveal";
import { clearSwipe, useSwipeBack } from "./useSwipeBack";

interface SheetProps {
  title: ReactNode;
  subtitle?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  /** 하단 고정 영역 (저장 버튼 등) */
  footer?: ReactNode;
  /** 이 값이 바뀌면 내용이 통째로 바뀐 거라 맨 위부터 보여줘요 (기록 창의 탭 · 결산의 연도) */
  view?: string | number;
  /** 칸을 적고 키보드의 ✓를 누르면 다음 칸으로 (새로 적는 창만 · 안 적으면 그대로) */
  nextOnDone?: NextOnDone;
}

// ── 뒤 화면 스크롤 잠금 ──
// 아이폰 사파리는 body의 overflow: hidden을 무시하고 뒤 화면을 같이 끌어요.
// 그래서 body를 지금 스크롤 위치에 '고정'해 두고, 닫을 때 그 위치로 되돌려요.
// (시트가 바로 다른 시트로 바뀌어도 꼬이지 않게 몇 개가 열려 있는지 세요)
let locks = 0;
let savedY = 0;
function lockScroll() {
  if (locks++ > 0) return;
  savedY = window.scrollY;
  const b = document.body.style;
  b.position = "fixed";
  b.top = `-${savedY}px`;
  b.left = "0";
  b.right = "0";
  b.width = "100%";
  b.overflow = "hidden";
}
function unlockScroll() {
  if (--locks > 0) return;
  locks = 0;
  const b = document.body.style;
  b.position = b.top = b.left = b.right = b.width = b.overflow = "";
  window.scrollTo(0, savedY);
}

/** 시트가 닫히는 중인지 (App이 닫힌 시트를 0.22초 더 그려두면서 알려줘요 → 아래로 스르륵) */
export const SheetExitContext = createContext(false);
/** 닫히는 애니메이션 길이 (App과 맞춰요) */
export const SHEET_EXIT_MS = 220;

/** 창 안에서 다른 창을 열었을 때: ‹ 뒤로 = 한 단계, ✕ = 전부 닫기 */
export const SheetNavContext = createContext<{ canGoBack: boolean; closeAll: () => void } | null>(null);

/** 아래에서 올라오는 시트. 바깥 탭 · ESC · 손잡이를 아래로 끌기 · 왼쪽 끝에서 오른쪽으로 밀기로 닫기 (모두 한 단계 뒤로) */
export function Sheet({ title, subtitle, onClose, children, footer, view, nextOnDone }: SheetProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const nav = useContext(SheetNavContext);
  const canGoBack = !!nav?.canGoBack;
  const drag = useRef<{ startY: number; dy: number } | null>(null);
  const exiting = useContext(SheetExitContext);
  const layer = useContext(SheetLayerContext);
  const peek = !!layer?.peek;
  // 뒤에 미리 그려진 창은 올라오는 움직임 없이 (맨 앞이 된 뒤에도)
  const still = useRef(peek).current;
  const fresh = useRef(layer ? layer.fresh() : true).current;

  // 👈 왼쪽 끝에서 밀면 뒤로 (v3.2.138): 앞 창이 있으면 그 창이, 없으면 앱 화면이 뒤에 보여요
  const swiping = useSwipeBack(rootRef, sheetRef, onClose, layer?.reveal, exiting || peek);
  useLayoutEffect(() => {
    const root = rootRef.current, panel = sheetRef.current;
    if (!root || !panel || (exiting && "swiped" in root.dataset)) return;
    if (!exiting) clearSwipe(root, panel);
    root.style.animation = panel.style.animation = "";
  }, [exiting]);
  // 앞 창으로 돌아오면 보던 자리부터 (창마다 스크롤 위치를 기억해요)
  useLayoutEffect(() => {
    const body = bodyRef.current;
    if (!body || !layer) return;
    const y = layer.scrollFrom();
    if (y) body.scrollTop = y;
    return () => layer.saveScroll(body.scrollTop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const shownView = useRef(view);
  useLayoutEffect(() => {
    if (shownView.current === view) return;
    shownView.current = view;
    if (bodyRef.current) toTop(bodyRef.current);
  }, [view]);

  // 뒤 화면 잠금은 열릴 때 한 번만 (onClose가 바뀔 때마다 풀었다 잠그면 화면이 튀어요)
  useEffect(() => {
    lockScroll();
    return unlockScroll;
  }, []);
  useEffect(() => {
    if (peek) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, peek]);

  const onTouchStart = (e: React.TouchEvent) => {
    drag.current = { startY: e.touches[0].clientY, dy: 0 };
    if (sheetRef.current) sheetRef.current.style.transition = "none";
  };
  const onTouchMove = (e: React.TouchEvent) => {
    if (swiping.current) { drag.current = null; return; } // 옆으로 미는 중이면 아래로 끌기는 안 해요
    if (!drag.current || !sheetRef.current) return;
    drag.current.dy = Math.max(0, e.touches[0].clientY - drag.current.startY);
    sheetRef.current.style.transform = `translateY(${drag.current.dy}px)`;
  };
  const onTouchEnd = () => {
    const el = sheetRef.current;
    if (!el || !drag.current) return;
    el.style.transition = "";
    if (drag.current.dy > 90) {
      // 끌어내린 자리에서 이어서 내려가요
      el.style.setProperty("--drag-y", `${drag.current.dy}px`);
      onClose();
    } else el.style.transform = "";
    drag.current = null;
  };

  return (
    <div ref={rootRef} style={{ touchAction: "pan-y pinch-zoom" }} {...(peek ? { inert: "", "aria-hidden": true } : {})}
      className={`fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 overscroll-none ${exiting ? "animate-backdrop-out" : still || !fresh ? "" : "animate-backdrop-in"}`}
      // 닫히는 0.22초 동안은 누른 걸 그냥 삼켜요: 두 번 누르면 두 번째가 뒤 화면 카드를 눌러 다른 창이 열렸어요 (v3.1.108)
      onClick={(e) => { if (!exiting && e.target === e.currentTarget) onClose(); }}
    >
      <div ref={sheetRef} role="dialog" aria-modal="true" aria-hidden={exiting || undefined}
        className={`sheet ${exiting ? "animate-sheet-down pointer-events-none" : still ? "" : "animate-sheet-up"} w-full max-w-md bg-white rounded-t-3xl sm:rounded-3xl max-h-[90vh] flex flex-col overflow-hidden shadow-xl`}>
        <div className="shrink-0 bg-white border-b border-toss-border" onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd}>
          <div className="flex justify-center pt-2.5 sm:hidden"><span className="w-10 h-1.5 rounded-full bg-toss-border" /></div>
          <div className="flex items-center justify-between gap-3 px-5 pt-3 pb-3.5">
            {canGoBack && (
              <button type="button" onClick={onClose} aria-label="뒤로"
                className="sheet-back w-8 h-8 shrink-0 -ml-1 rounded-full flex items-center justify-center text-xl text-toss-sub hover:bg-toss-bg transition">‹</button>
            )}
            <div className="min-w-0 flex-1">
              <h3 className="text-lg font-bold text-toss-text truncate">{title}</h3>
              {subtitle && <p className="text-xs text-toss-sub mt-0.5">{subtitle}</p>}
            </div>
            <button type="button" onClick={canGoBack ? nav!.closeAll : onClose} aria-label={canGoBack ? "모두 닫기" : "닫기"}
              className="w-8 h-8 shrink-0 rounded-full bg-toss-bg flex items-center justify-center text-toss-sub hover:bg-gray-200 transition">✕</button>
          </div>
        </div>
        {/* --room: 새로 나온 칸을 보여줄 때 잠깐 생기는 빈자리 (ui/reveal.ts) */}
        <div ref={bodyRef} data-scroller onBlur={nextOnDone && ((e) => nextOnKeyboardDone(e.target, e.relatedTarget, nextOnDone))} style={{ touchAction: "pan-y pinch-zoom", paddingBottom: "calc(1rem + var(--room, 0px))" }} className="flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-5 py-4">{children}</div>
        {footer && <div className="shrink-0 flex gap-2 px-5 py-3.5 border-t border-toss-border bg-white">{footer}</div>}
      </div>
    </div>
  );
}

/**
 * 🔒 저장은 한 번만: 키보드 엔터 + 저장 버튼을 같이 누르거나 두 번 눌러도 저장이 겹쳐 시작되지 않게.
 * (state로 막으면 다음 화면 그리기 전까지 틈이 있어서 ref로 바로 잠가요. 닫히는 중인 창에서도 안 받아요)
 */
export function useOnce<A extends unknown[]>(fn: (...args: A) => Promise<unknown>) {
  const lock = useRef(false);
  const exiting = useContext(SheetExitContext);
  const latest = useRef(fn);
  latest.current = fn;
  return useCallback(async (...args: A) => {
    if (lock.current || exiting) return;
    lock.current = true;
    try { await latest.current(...args); } finally { lock.current = false; }
  }, [exiting]);
}

/** form onSubmit용 (새로고침 막기는 잠겨 있어도 꼭 해요) */
export function useSubmitOnce<E extends { preventDefault: () => void }>(fn: (e: E) => Promise<unknown>) {
  const run = useOnce(fn);
  return useCallback((e: E) => { e.preventDefault(); return run(e); }, [run]);
}
