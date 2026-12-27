// ❔ 설명은 화면에 늘 띄우지 않고 '?'를 눌렀을 때만 (v3.1.106 · 설명 줄이기)
// 쓰는 법: const [open, toggle] = useHelp(); 제목 옆에 <HelpButton open={open} onClick={toggle} />, 아래에 {open && <HelpNote onClose={toggle}>…</HelpNote>}
import { useState, type ReactNode } from "react";
import { useRevealOnMount } from "./reveal";

export function useHelp(): [boolean, () => void] {
  const [open, setOpen] = useState(false);
  return [open, () => setOpen((v) => !v)];
}

export function HelpButton({ open, onClick, label = "설명 보기", className = "" }: { open: boolean; onClick: () => void; label?: string; className?: string }) {
  return (
    <button type="button" aria-label={label} aria-pressed={open} onClick={onClick}
      className={`help-btn w-6 h-6 shrink-0 inline-flex items-center justify-center rounded-full text-[11px] font-bold transition ${open ? "bg-toss-blue text-white" : "bg-toss-bg text-toss-sub"} ${className}`}>?</button>
  );
}

/** 펼친 설명: 한 줄씩 (• 없이) */
export function HelpNote({ children, onClose, className = "" }: { children: ReactNode; onClose: () => void; className?: string }) {
  const box = useRevealOnMount();
  return (
    <div ref={box} className={`help-note relative p-3 pr-8 rounded-xl bg-toss-bg text-xs text-toss-sub leading-relaxed space-y-1 animate-sheet-up ${className}`}>
      <button type="button" onClick={onClose} aria-label="설명 닫기" className="absolute top-2 right-2 px-1 text-toss-sub">✕</button>
      {children}
    </div>
  );
}
