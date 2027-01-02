// 💳 카드 창 · 혜택 창이 같이 쓰는 것
import { useState } from "react";
import { editConfirm } from "../../lib/changes";
import { formatKRW, formatShort } from "../../lib/format";
import { offlineBlocked } from "../../lib/online";
import { MoneyInput } from "../../ui/controls";
import { useFeedback } from "../../ui/feedback";
import { useRevealOnMount } from "../../ui/reveal";
import { useOnce } from "../../ui/Sheet";

export const chip = (on: boolean) => `px-3 py-2 rounded-full text-sm font-bold transition active:scale-95 ${on ? "bg-toss-blue text-white" : "bg-toss-bg text-toss-sub"}`;
export const man = (n: number) => formatShort(n).replace(/만원$/, "만");
export const dayText = (d: string) => `${Number(d.slice(0, 4))}년 ${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`;
/** 해 없이 (3월 31일) */
export const shortDay = (d: string) => dayText(d).replace(/^\d+년 /, "");
/** 1/9처럼 짧은 날짜 */
export const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;

/** 금액 하나 적고 저장 (눌렀을 때만 나와요) */
export function MoneyEdit({ id, label, start, onSave, onClose }: { id: string; label: string; start: number; onSave: (n: number) => Promise<boolean>; onClose: () => void }) {
  const box = useRevealOnMount();
  const [value, setValue] = useState(Math.max(0, start));
  const save = useOnce(async () => { if (await onSave(value)) onClose(); });
  return (
    <div ref={box} className="money-edit mt-2">
      <label htmlFor={id} className="block text-xs font-medium text-toss-sub mb-1">{label}</label>
      <div className="flex gap-2">
        <div className="relative flex-1 min-w-0">
          <MoneyInput id={id} value={value} onChange={setValue} placeholder="0" className="w-full bg-toss-bg text-toss-text text-base font-bold num rounded-xl pl-3.5 pr-9 py-2.5 outline-none focus:ring-2 focus:ring-toss-blue" />
          <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-toss-sub">원</span>
        </div>
        <button type="button" onClick={() => save()} className="shrink-0 px-4 rounded-xl bg-toss-blue text-white text-sm font-bold">저장</button>
      </div>
    </div>
  );
}

/** 저장하기: write = 바로(되돌리기 쉬운 것), change = 금액 고치기라 먼저 물어봐요 */
export function useCardWrite() {
  const { toast, confirm } = useFeedback();
  const failed = (err: unknown) => { console.error("카드 저장 오류:", err); toast("저장하지 못했어요. 다시 시도해 주세요"); };
  // 정해진 값을 쓰는 것뿐이라 잠그지 않아요 (앞 저장이 끝나기 전에 다른 줄을 눌러도 되게 · 같은 걸 두 번 눌러도 같은 값)
  // 저장했으면 true (못 했으면 적던 칸을 닫지 않게)
  const write = async (fn: () => Promise<unknown>): Promise<boolean> => {
    if (offlineBlocked()) return false;
    try {
      if ((await fn()) === false) { toast("그사이 지워졌어요"); return false; }
      return true;
    } catch (err) { failed(err); return false; }
  };
  const change = async (label: string, before: number, after: number, fn: () => Promise<unknown>) => {
    if (before === after) return true;
    if (offlineBlocked() || !(await confirm(editConfirm(`${label} ${formatKRW(before)} → ${formatKRW(after)}`)))) return false;
    try { await fn(); toast("저장했어요"); return true; } catch (err) { failed(err); return false; }
  };
  return { write, change, confirm };
}
