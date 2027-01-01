// 🧭 v3: 아래 탭 (홈 · 내역 · ＋ · 분석 · 나)
// 가운데 ＋는 지출 기록 창을 열어요 (예전 떠 있던 '지출 기록' 버튼 자리)
import type { ReactNode } from "react";
import type { Profile } from "../lib/types";
import { Avatar } from "./Avatar";

export type Tab = "home" | "list" | "analysis" | "me";
export const TABS: Tab[] = ["home", "list", "analysis", "me"];

const ICON: Record<Exclude<Tab, "me">, ReactNode> = {
  home: <path strokeLinecap="round" strokeLinejoin="round" d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />,
  list: <path strokeLinecap="round" strokeLinejoin="round" d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01" />,
  analysis: <path strokeLinecap="round" strokeLinejoin="round" d="M5 20V11M12 20V5M19 20v-6" />
};

export function TabBar({ tab, onTab, onAdd, offline, me, dot }: {
  tab: Tab;
  onTab: (t: Tab) => void;
  /** ＋ 지출 기록 */
  onAdd: () => void;
  offline: boolean;
  me: Profile | null;
  /** 🔴 새 버전이 있으면 '나' 사진에 빨간 점 */
  dot?: boolean;
}) {
  const item = (t: Exclude<Tab, "me">, label: string) => {
    const on = tab === t;
    return (
      <button type="button" data-tab={t} aria-current={on ? "page" : undefined} onClick={() => onTab(t)}
        className={`flex flex-col items-center justify-center gap-0.5 text-[11px] active:scale-95 transition ${on ? "text-toss-blue font-bold" : "text-toss-sub font-medium"}`}>
        <span className="tab-glow" data-on={on || undefined}>
          <svg className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth={on ? 2.4 : 2} viewBox="0 0 24 24" aria-hidden="true">{ICON[t]}</svg>
        </span>
        {label}
      </button>
    );
  };
  const meOn = tab === "me";
  return (
    <nav aria-label="메뉴" data-cover="bottom" className="tab-bar fixed bottom-0 inset-x-0 z-30 bg-white border-t border-toss-border"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
      <div className="max-w-lg mx-auto h-16 grid grid-cols-5">
        {item("home", "홈")}
        {item("list", "내역")}
        <div className="flex justify-center">
          <button type="button" data-cover="bottom" aria-label="지출 기록" aria-disabled={offline || undefined} onClick={onAdd}
            className={`tab-add -mt-5 w-14 h-14 rounded-full border-4 border-white dark:border-[rgb(var(--toss-card))] text-white flex items-center justify-center shadow-lg active:scale-95 transition ${offline ? "bg-gray-400 shadow-black/10" : "bg-toss-blue hover:bg-toss-blueDark shadow-blue-500/30"}`}>
            <svg className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="2.8" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" d="M12 5v14M5 12h14" /></svg>
          </button>
        </div>
        {item("analysis", "분석")}
        <button type="button" data-tab="me" aria-label="나 · 프로필과 설정" aria-current={meOn ? "page" : undefined} onClick={() => onTab("me")}
          className={`relative flex flex-col items-center justify-center gap-0.5 text-[11px] active:scale-95 transition ${meOn ? "text-toss-blue font-bold" : "text-toss-sub font-medium"}`}>
          <span className={`tab-glow rounded-full transition ${meOn ? "ring-2 ring-toss-blue" : ""}`} data-on={meOn || undefined}>
            <Avatar profile={me} size={24} />
            {dot && <span className="update-dot absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-toss-red ring-2 ring-white" aria-label="새 버전이 있어요" />}
          </span>
          나
        </button>
      </div>
    </nav>
  );
}

/** 분석 탭 안의 작은 탭 (예산 · 비교 · 흐름 · 결산) */
export type AnalysisTab = "budget" | "compare" | "trend" | "report";
export function SubTabs({ value, onChange }: { value: AnalysisTab; onChange: (v: AnalysisTab) => void }) {
  const opts: [AnalysisTab, string][] = [["budget", "예산"], ["compare", "비교"], ["trend", "흐름"], ["report", "결산"]];
  return (
    <div role="tablist" aria-label="분석" className="sub-tabs grid grid-cols-4 gap-1 p-1 mb-3 rounded-2xl bg-gray-200/70">
      {opts.map(([v, label]) => (
        <button key={v} type="button" role="tab" aria-selected={value === v} data-sub={v} onClick={() => onChange(v)}
          className={`py-2 rounded-xl text-sm transition ${value === v ? "bg-white text-toss-text font-bold shadow-sm" : "text-toss-sub font-semibold"}`}>
          {label}
        </button>
      ))}
    </div>
  );
}
