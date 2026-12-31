// 💳 지출 창의 결제 카드 고르기 (하나만 · 다시 누르면 꺼짐)
import type { PayCard } from "../../lib/types";
import { SPENDER_BADGE } from "../expenses/TxRows";

export function CardPicker({ cards, value, onChange }: { cards: PayCard[]; value: string; onChange: (id: string) => void }) {
  return (
    <div className="card-picker mt-5">
      <span className="block text-sm font-medium text-toss-sub mb-1.5">어떤 카드로 냈나요? <span className="font-normal">(선택)</span></span>
      <div className="flex flex-wrap gap-2">
        {cards.map((c) => {
          const on = c.id === value;
          return (
            <button key={c.id} type="button" role="switch" aria-checked={on} data-card={c.id} onClick={() => onChange(on ? "" : c.id)}
              className={`max-w-full flex items-center gap-1.5 px-2.5 py-2 rounded-xl border text-sm font-bold transition active:scale-95 ${on ? "bg-toss-blueLight border-toss-blue text-toss-blue" : "bg-white border-toss-border text-toss-sub"}`}>
              <span className={`shrink-0 px-1 py-0.5 rounded text-[11px] leading-none ${SPENDER_BADGE[c.owner]}`}>{c.owner}</span>
              <span className="min-w-0 truncate">{c.name}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
