// 👇 눌러서 새로 나온 내용이 화면 밖 · 아래 버튼 · 키보드 뒤에 가리지 않게 (v3.2.177 · 12/27 태형)
// 쓰는 법: const [box, reveal] = useReveal(); 새로 나올 칸에 ref={box}, 누를 때 setOpen(...); reveal(e.currentTarget)
// - 새로 생겼거나 커졌을 때만, 가려진 만큼만 부드럽게 내려가요 (위로 나왔으면 올라가요). 이미 다 보이면 그대로
// - 눌렀을 때만 움직여요: 처음부터 켜져 있는 칸(기록 수정)은 reveal()을 안 부르니까 가만히 있어요
// - 끄면 누른 버튼이 제자리에 있게 해요 (창 맨 아래에선 내용이 줄면서 화면이 툭 밀렸어요)
// 눌러야만 생기는 칸(설명 등)은 useRevealOnMount() 하나로 돼요
import { useCallback, useLayoutEffect, useRef, useState } from "react";

/** 새 칸과 가장자리 사이 여백 */
const GAP = 12;

// ── 보이는 자리 재기 ──
/** 지금 키보드가 차지한 높이 (없으면 0 · 주소창이 접히는 정도나 화면 확대는 빼요) */
function keyboardHeight(): number {
  const vv = window.visualViewport;
  if (!vv || vv.scale > 1.05) return 0;
  const h = document.documentElement.clientHeight - vv.height;
  return h > 120 ? h : 0;
}
const page = () => document.scrollingElement as HTMLElement;
/** 이 칸을 움직이는 스크롤: 창 안이면 창 본문(data-scroller), 아니면 앱 화면 */
const scrollerOf = (el: Element) => el.closest<HTMLElement>("[data-scroller]") ?? page();

/** 가리지 않고 보이는 위 · 아래 끝 (앱 화면은 아래 탭 · 오프라인 띠(data-cover)를 빼고) */
function visibleBand(s: HTMLElement): { top: number; bottom: number } {
  let top = 0, bottom = document.documentElement.clientHeight;
  if (s === page()) {
    document.querySelectorAll<HTMLElement>("[data-cover]").forEach((c) => {
      const r = c.getBoundingClientRect();
      if (c.dataset.cover === "top") top = Math.max(top, r.bottom);
      else bottom = Math.min(bottom, r.top);
    });
  } else {
    const r = s.getBoundingClientRect();
    top = r.top; bottom = r.bottom;
  }
  const vv = window.visualViewport;
  if (vv && keyboardHeight()) { top = Math.max(top, vv.offsetTop); bottom = Math.min(bottom, vv.offsetTop + vv.height); }
  return { top, bottom };
}
/** 자리 (나타나는 움직임으로 잠깐 밀려 있는 만큼은 빼요) */
function boxOf(el: Element): { top: number; bottom: number } {
  const r = el.getBoundingClientRect();
  const t = getComputedStyle(el).transform;
  const dy = t && t !== "none" ? new DOMMatrixReadOnly(t).m42 : 0;
  return { top: r.top - dy, bottom: r.bottom - dy };
}
const topIn = (s: HTMLElement, el: Element) => boxOf(el).top - (s === page() ? 0 : s.getBoundingClientRect().top);

// ── 창 맨 아래 빈자리(--room): 더 내려갈 곳이 없을 때 잠깐 늘려요 (키보드 위로 올릴 때 · 끈 자리를 지킬 때) ──
const rooms = new WeakMap<HTMLElement, { px: number; stop: () => void }>();
const roomOf = (s: HTMLElement) => rooms.get(s)?.px ?? 0;
/** 빈자리 없이 내려갈 수 있는 끝 (내용이 짧은 창은 빈자리만큼 창이 커지기도 해서, 커진 만큼은 음수로 나와요) */
const endOf = (s: HTMLElement) => s.scrollHeight - roomOf(s) - s.clientHeight;

/** @param at 여기서부터 움직이기 시작해요 (지금 자리) */
function setRoom(s: HTMLElement, px: number, at = s.scrollTop) {
  rooms.get(s)?.stop();
  rooms.delete(s);
  if (px < 1) { s.style.removeProperty("--room"); return; }
  s.style.setProperty("--room", `${px}px`);
  // 위로 올려서 빈자리가 안 보이면 치워요 (치워도 화면은 그대로) · 키보드가 내려가면 끝으로 돌아와요
  let last = at;
  const onScroll = () => {
    const up = s.scrollTop < last;
    last = s.scrollTop;
    const end = endOf(s);
    if (up && last <= Math.max(0, end) + 1 && (end >= 0 || !keyboardHeight())) setRoom(s, 0);
  };
  const onResize = () => {
    if (keyboardHeight()) return;
    const end = Math.max(0, endOf(s));
    if (s.scrollTop > end) glide(s, end);
    else setRoom(s, 0);
  };
  const vv = window.visualViewport;
  s.addEventListener("scroll", onScroll, { passive: true });
  vv?.addEventListener("resize", onResize);
  rooms.set(s, { px, stop: () => { s.removeEventListener("scroll", onScroll); vv?.removeEventListener("resize", onResize); } });
}

/** 부드럽게 (두 화면 뒤부터: 글자를 치면 브라우저가 그 화면에서 커서 자리를 맞추면서 움직임을 끊어요) */
let gliding = 0;
function glide(s: HTMLElement, top: number) {
  cancelAnimationFrame(gliding);
  const go = () => s.scrollTo({ top, behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  gliding = requestAnimationFrame(() => { gliding = requestAnimationFrame(go); });
}

// ── 움직이기 ──
/** 방금 보여준 칸: 누르면서 키보드가 올라오면(＋ 버튼 등) 올라온 뒤에 한 번 더 맞춰요 */
let recent: { el: HTMLElement; pressed: Element | null; at: number } | null = null;

/**
 * @param el 새로 나온 칸 (없으면 누른 버튼만 제자리에)
 * @param pressed 누른 버튼: 되도록 화면 밖으로 안 나가요 (같은 스크롤 안에 있을 때만)
 * @param was 누르기 전 버튼 자리
 */
function place(s: HTMLElement, el: HTMLElement | null, pressed: Element | null, was: number | null) {
  const from = s.scrollTop;
  const isPage = s === page();
  // 위쪽 내용이 늘거나 줄어서 버튼이 밀린 만큼 되돌려요
  const shift = pressed && was !== null ? topIn(s, pressed) - was : 0;
  if (!el && Math.abs(shift) < 1) return; // 새로 나온 것도 밀린 것도 없어요 (글자를 이어서 칠 때 등)
  const base = from + (Math.abs(shift) >= 1 ? shift : 0);
  const band = visibleBand(s);
  let move = 0;
  if (el) {
    const b = boxOf(el);
    const top = b.top - (base - from), bottom = b.bottom - (base - from);
    if (bottom > band.bottom) move = Math.max(0, Math.min(bottom + GAP - band.bottom, top - GAP - band.top));
    else if (top < band.top) move = Math.min(0, Math.max(top - GAP - band.top, bottom + GAP - band.bottom));
    if (pressed) {
      const p = boxOf(pressed);
      move = Math.min(Math.max(move, p.bottom - (base - from) - band.bottom), p.top - (base - from) - band.top);
      // 둘 다는 안 들어가는 작은 화면: 새 칸이 먼저 (새 칸이 화면보다 길면 누른 버튼이 먼저)
      if (bottom - top <= band.bottom - band.top) move = Math.min(Math.max(move, bottom - band.bottom), top - band.top);
    }
  }
  const end = endOf(s);
  const keyboard = keyboardHeight() > 0;
  let start = Math.max(0, base), to = Math.max(0, base + move);
  if (isPage) {
    // 앱 화면은 빈자리를 안 만들어요: 키보드 때문에 더 못 내려가면 키보드를 내려요
    if (el && keyboard && to > end) (document.activeElement as HTMLElement | null)?.blur();
    start = Math.min(start, end);
    to = Math.min(to, end);
  } else {
    if (el && !keyboard) to = Math.min(to, Math.max(end, start));
    // 많이 줄었으면(긴 목록 접기) 빈자리가 더 이상해서 그냥 둬요
    if (!el && start - end > (band.bottom - band.top) / 3) start = to = end;
    setRoom(s, Math.max(start, to) - end, start);
  }
  if (Math.abs(s.scrollTop - start) >= 1) s.scrollTop = start;
  if (Math.abs(to - start) >= 1) glide(s, to);
}

/** 누른 뒤 새로 나온(커진) 칸 보여주기. reveal(누른 버튼, true) = 크기가 그대로여도 (고치기를 누르면 아래 입력 칸으로) */
export function useReveal<T extends HTMLElement = HTMLDivElement>() {
  const box = useRef<T>(null);
  const press = useRef<{ height: number; pressed: Element | null; was: number | null; always: boolean } | null>(null);
  const [n, bump] = useState(0);
  const reveal = useCallback((pressed: Element | null = null, always = false) => {
    press.current = { height: box.current?.offsetHeight ?? 0, pressed, was: pressed && topIn(scrollerOf(pressed), pressed), always };
    bump((x) => x + 1);
  }, []);
  // 새 내용이 그려진 뒤, 화면에 보이기 전에 재요
  useLayoutEffect(() => {
    const p = press.current;
    press.current = null;
    if (!p) return;
    // 숫자를 이어서 치면 브라우저가 내려가던 걸 끊어요: 방금 보여주던 칸이면 마저 보여줘요
    const going = recent?.el === box.current && Date.now() - recent.at < 1000;
    const el = box.current && (p.always || box.current.offsetHeight > p.height || (going && box.current.offsetHeight === p.height)) ? box.current : null;
    const alive = p.pressed?.isConnected ? p.pressed : null;
    const s = el ? scrollerOf(el) : alive && scrollerOf(alive);
    if (!s) return;
    const pressed = alive && scrollerOf(alive) === s ? alive : null;
    if (el) recent = { el, pressed, at: Date.now() };
    place(s, el, pressed, pressed && p.was);
  }, [n]);
  return [box, reveal] as const;
}

/** 눌러야만 생기는 칸(? 설명 등): 생기는 순간 스스로 보여줘요 */
export function useRevealOnMount<T extends HTMLElement = HTMLDivElement>() {
  const box = useRef<T>(null);
  useLayoutEffect(() => { if (box.current) place(scrollerOf(box.current), box.current, null, null); }, []);
  return box;
}

/** 창 내용이 통째로 바뀌면(탭 · 연도) 맨 위부터 */
export function toTop(s: HTMLElement) {
  setRoom(s, 0);
  s.scrollTop = 0;
}

// ── 창 안의 칸에서 키보드의 ✓(완료)를 누르면 다음 칸으로 (v3.2.182 금액 칸 · v3.2.183 다른 칸도 · 12/29 태형) ──
// 아이폰은 ✓를 눌렀다고 따로 알려주지 않아요: '화면은 안 건드렸는데 입력 칸을 벗어났다'로 알아내요
let touched = -Infinity;
function watchTouch() {
  const mark = () => { touched = performance.now(); };
  for (const type of ["pointerdown", "pointerup", "touchstart", "touchend"]) document.addEventListener(type, mark, { capture: true, passive: true });
}

/** empty = 아래의 안 적은 칸을 화면 위쪽으로 (data-optional은 건너뜀) · each = 바로 다음 칸으로 (예산처럼 빈칸도 뜻이 있는 창) */
export type NextOnDone = "empty" | "each";

/** 글자를 치는 칸만 (날짜 · 고르기 · 체크 · 검색 빼고) */
const isTyped = (el: EventTarget): el is HTMLInputElement => el instanceof HTMLInputElement && el.type === "text";

type Field = HTMLInputElement | HTMLSelectElement;
const isOptional = (el: HTMLElement) => "optional" in el.dataset;
const blockOf = (el: HTMLElement) => el.closest<HTMLElement>("[data-field]") ?? el;
/** 칸의 맨 위: 이름표가 있으면 이름표부터 */
const headOf = (el: Field) => (el.closest("[data-field=box]") ?? el.labels?.[0] ?? blockOf(el)) as HTMLElement;

/** 다음 칸으로 움직이기 (empty = 이미 보여도 화면 위쪽으로 · each = 가려졌을 때만) */
function goNext(s: HTMLElement, input: HTMLElement, mode: NextOnDone) {
  const after = [...s.querySelectorAll<Field>("input[type=text], input:not([type]), select")]
    .filter((el) => !!(input.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) && !el.disabled && el.offsetParent !== null);
  if (mode === "each" && after[0]) { place(s, blockOf(after[0]), null, null); return; }
  const blank = after.filter((el) => !el.value.trim());
  const next = mode === "empty" ? blank.find((el) => !isOptional(el)) : undefined;
  if (!next) {
    // 다 적었으면 저장 버튼까지 (버튼 아래에 다른 내용이 더 있는 창만 data-done을 붙여요), 아니면 맨 아래
    const button = s.querySelector<HTMLElement>("[data-done]");
    if (button) { place(s, button, null, null); return; }
    setRoom(s, 0);
    glide(s, s.scrollHeight - s.clientHeight);
    return;
  }
  setRoom(s, 0);
  const band = visibleBand(s);
  // 사이에 빈 '(선택)' 칸이 있으면 둘 다 보일 때만 그 칸부터 (적을 수도 있는데 위로 밀려 안 보이면 불편해요)
  const head = blank[0] !== next && boxOf(blockOf(next)).bottom - boxOf(headOf(blank[0])).top + GAP * 2 <= band.bottom - band.top ? blank[0] : next;
  glide(s, Math.max(0, Math.min(s.scrollTop + boxOf(headOf(head)).top - band.top - GAP, s.scrollHeight - s.clientHeight)));
}

/** 키보드가 다 내려간 뒤 다음 칸으로 */
function whenKeyboardGone(input: HTMLElement, mode: NextOnDone) {
  const left = performance.now();
  const wait = () => {
    // 그새 화면을 건드렸거나, 다시 입력 칸을 잡았거나, 창이 닫혔거나, 확인 창이 떴거나, 앱을 벗어났으면 그만
    if (touched > left || document.activeElement === input || !input.isConnected || document.visibilityState !== "visible"
      || document.querySelector("[role=alertdialog]")) return;
    const past = performance.now() - left;
    if (past < 100 || (keyboardHeight() && past < 700)) { requestAnimationFrame(wait); return; }
    goNext(scrollerOf(input), input, mode);
  };
  requestAnimationFrame(wait);
}

/** 창(Sheet)의 onBlur에서: 다른 걸 눌러서 벗어난 게 아니면 다음 칸으로. 꼭 적어야 하는 칸이 비었으면 그대로 */
export function nextOnKeyboardDone(input: EventTarget, to: EventTarget | null, mode: NextOnDone) {
  if (!isTyped(input) || !(input.value.trim() || isOptional(input)) || to || performance.now() - touched < 500) return;
  whenKeyboardGone(input, mode);
}

/** 추천 버튼(쿠팡이츠 · 곽티슈)을 눌러 칸을 채웠을 때: 키보드를 내리고 다음 칸으로 (v3.2.184) */
export function nextAfterPick(inputId: string) {
  const input = document.getElementById(inputId);
  if (!input) return;
  (document.activeElement as HTMLElement | null)?.blur();
  whenKeyboardGone(input, "empty");
}

/** 앱을 켤 때 한 번: 키보드가 가린 높이를 --kb로 (아래에 뜨는 알림이 키보드 위로 올라와요) */
export function watchKeyboard() {
  watchTouch();
  const vv = window.visualViewport;
  if (!vv) return;
  const update = () => {
    const cover = keyboardHeight() ? Math.max(0, document.documentElement.clientHeight - vv.offsetTop - vv.height) : 0;
    document.documentElement.style.setProperty("--kb", `${Math.round(cover)}px`);
  };
  vv.addEventListener("resize", () => {
    update();
    if (keyboardHeight() && recent && Date.now() - recent.at < 1000 && recent.el.isConnected) place(scrollerOf(recent.el), recent.el, recent.pressed?.isConnected ? recent.pressed : null, null);
  });
  vv.addEventListener("scroll", update);
}
