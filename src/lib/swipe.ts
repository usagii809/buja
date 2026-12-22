// 👆 옆으로 밀기 계산 (v3.2.138 · 하루살이 lib/swipe.ts를 부자 탭에 맞게). 화면에 붙이는 쪽은 ui/usePager.ts · ui/useSwipeBack.ts
import type { AnalysisTab, Tab } from "../ui/TabBar";

export interface Stop { tab: Tab; sub?: AnalysisTab }

/** 옆으로 넘기는 순서 = 아래 탭 순서. 분석 안에서는 작은 탭 순서대로 */
export const STOPS: Stop[] = [
  { tab: "home" },
  { tab: "list" },
  { tab: "analysis", sub: "budget" },
  { tab: "analysis", sub: "compare" },
  { tab: "analysis", sub: "trend" },
  { tab: "analysis", sub: "report" },
  { tab: "me" }
];

/** 순서에서 몇 번째인지 (분석이 아니면 작은 탭은 안 봐요) */
export const stopIndex = (tab: Tab, sub?: AnalysisTab) => STOPS.findIndex((s) => s.tab === tab && (s.sub === undefined || s.sub === sub));

/** 지금 자리에서 다음(1) · 이전(-1) 자리. 끝이면 null */
export const nextStop = (tab: Tab, sub: AnalysisTab, dir: 1 | -1): Stop | null => STOPS[stopIndex(tab, sub) + dir] ?? null;

/** 손가락이 움직인 방향: 옆(h) · 위아래(v) · 아직 모름(null). 엄지는 둥글게 움직여서 40도쯤 비스듬해도 옆으로 봐요 (lean이 작을수록 너그러워요) */
export function axisOf(dx: number, dy: number, lean = 1.2): "h" | "v" | null {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 10) return null;
  return Math.abs(dx) > Math.abs(dy) * lean ? "h" : "v";
}

/** 놓았을 때 넘어갈지: 40% 넘게 밀었거나 그쪽으로 빠르게 튕기면 넘어가고, 되돌리듯 튕기면 제자리 (v는 px/ms · 가려는 쪽이 +) */
export const lands = (dist: number, v: number, width: number) =>
  dist > 0 && v > -0.3 && (dist >= width * 0.4 || (dist >= 20 && v >= 0.3));

/** 놓기 직전 0.1초의 빠르기 (px/ms · 멈췄다 놓으면 0) */
export function speedMeter() {
  let marks: [number, number][] = [];
  const recent = (at: number) => marks.filter(([, t]) => at - t < 100);
  return {
    add: (x: number, at: number) => { marks = [...recent(at), [x, at]]; },
    at: (at: number) => {
      const r = recent(at);
      const [a, b] = [r[0], r[r.length - 1]];
      return a && b && b[1] > a[1] ? (b[0] - a[0]) / (b[1] - a[1]) : 0;
    }
  };
}
