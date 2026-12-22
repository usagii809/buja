/**
 * 여기서 시작한 손가락은 밀기로 안 봐요 (v3.2.138):
 * 입력 칸 · 옆으로 끌어서 쓰는 것(data-noswipe) · 가로로 스크롤되는 줄 · 직접 끄는 것(⠿ 손잡이 · 색 원 · 복권 긁기처럼 touch-action을 정해둔 곳)
 * (창 내용의 "pan-y pinch-zoom"은 밀기를 도우려고 우리가 단 거라 막지 않아요)
 */
export function noSwipe(target: Element, root: Element): boolean {
  if (target.closest("input, textarea, select, [contenteditable=true], [data-noswipe]")) return true;
  for (let el: Element | null = target; el && el !== root; el = el.parentElement) {
    const s = getComputedStyle(el);
    if (s.touchAction === "none" || s.touchAction === "pan-y") return true;
    if ((s.overflowX === "auto" || s.overflowX === "scroll") && el.scrollWidth > el.clientWidth + 1) return true;
  }
  return false;
}

export const calmMotion = () => !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
