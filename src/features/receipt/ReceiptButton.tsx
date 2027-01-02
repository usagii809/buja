// 📷 영수증으로 채우기 (v3.8.207 · 2027-01-02 태형): 찍거나 고르면 읽어서 지출 창을 채워요. 저장은 늘 사람이 눌러요
import { useEffect, useRef, useState } from "react";
import { todayStr } from "../../lib/dates";
import { offlineBlocked } from "../../lib/online";
import { useFeedback } from "../../ui/feedback";
import type { ReceiptReply } from "./fill";
import { readReceipt } from "./read";

export function ReceiptButton({ categories, onRead }: { categories: { key: string; label: string }[]; onRead: (r: ReceiptReply) => void }) {
  const { toast } = useFeedback();
  const input = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const job = useRef<AbortController | null>(null);
  // 읽는 사이에 적은 내용까지 보고 채우게, 늘 지금 화면의 함수로
  const done = useRef(onRead);
  done.current = onRead;
  // 창을 닫거나 환불 · 부가 수입 탭으로 가면 그만둬요
  useEffect(() => () => job.current?.abort(), []);

  const pick = async (file: File | undefined) => {
    if (!file || job.current || offlineBlocked()) return;
    const mine = (job.current = new AbortController());
    setReading(true);
    try {
      const r = await readReceipt(file, categories, todayStr(), mine);
      if (!mine.signal.aborted) done.current(r);
    } catch (err) {
      if (!mine.signal.aborted) toast((err as Error).message);
    } finally {
      job.current = null;
      if (!mine.signal.aborted) setReading(false);
    }
  };

  return (
    <div>
      {/* 아이폰은 여기서 '사진 찍기 · 사진 보관함'을 골라요 */}
      <input ref={input} type="file" accept="image/*" aria-label="영수증 사진" className="receipt-input hidden"
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; void pick(f); }} />
      <button type="button" disabled={reading} aria-busy={reading} onClick={() => { if (!offlineBlocked()) input.current?.click(); }}
        className="receipt-btn w-full py-3 rounded-2xl bg-toss-blueLight text-sm font-bold text-toss-blue active:scale-[0.99] transition">
        {reading ? <span className="animate-pulse">영수증 읽는 중...</span> : "📷 영수증으로 채우기"}
      </button>
    </div>
  );
}
