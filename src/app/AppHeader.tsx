// 🧭 맨 위: 프로젝트 이름 · ‹ 2026년 12월 › · 🔍 전체 검색 · 💌 같이 보기 (App.tsx에서 옮겨옴 · v3.1.105)
import type { RefObject } from "react";
import type { PeriodInfo } from "../lib/dates";

export function AppHeader({ period, titleRef, onTitleTap, onPrev, onNext, onSearch, onFeed, unseen }: {
  period: PeriodInfo; titleRef?: RefObject<HTMLHeadingElement>; onTitleTap: () => void;
  onPrev: () => void; onNext: () => void; onSearch: () => void; onFeed: () => void; unseen: number;
}) {
  return (
      <header className="flex items-center justify-between gap-2 py-2 mb-3">
        <div className="min-w-0">
          <span onClick={onTitleTap} className="block truncate text-sm max-[359px]:text-xs font-bold text-toss-blue tracking-tight select-none">태형이와 경은이의 부자 되기 프로젝트!!</span>
          <div className="flex items-center gap-2 mt-1.5">
            <NavButton label="이전 달" d="M15 19l-7-7 7-7" onClick={onPrev} />
            <h1 ref={titleRef} className="text-xl max-[359px]:text-lg font-bold text-toss-text tracking-tight num px-1 max-[359px]:px-0 whitespace-nowrap">{period.y}년 {period.m}월</h1>
            <NavButton label="다음 달" d="M9 5l7 7-7 7" onClick={onNext} />
          </div>
        </div>
        <div className="flex items-center gap-2">
        <button type="button" aria-label="전체 기간 검색" id="openSearchBtn" onClick={onSearch}
          className="w-11 h-11 max-[359px]:w-10 max-[359px]:h-10 shrink-0 rounded-full bg-white border border-toss-border flex items-center justify-center text-toss-sub active:scale-95 transition">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2.4" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7" /><path strokeLinecap="round" d="M20 20l-3.5-3.5" /></svg>
        </button>
        <button type="button" aria-label="같이 보기" onClick={onFeed}
          className="relative w-11 h-11 max-[359px]:w-10 max-[359px]:h-10 shrink-0 rounded-full bg-white border border-toss-border flex items-center justify-center text-xl active:scale-95 transition">
          💌
          {unseen > 0 && <span className="feed-badge absolute -top-1 -right-1 min-w-5 h-5 px-1 rounded-full bg-toss-red text-white text-[11px] font-bold flex items-center justify-center num">{unseen > 9 ? "9+" : unseen}</span>}
        </button>
        </div>
      </header>
  );
}

function NavButton({ label, d, onClick }: { label: string; d: string; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} onClick={onClick}
      className="w-8 h-8 rounded-full bg-white border border-toss-border flex items-center justify-center text-toss-sub hover:bg-gray-100 active:scale-95 transition">
      <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d={d} /></svg>
    </button>
  );
}
