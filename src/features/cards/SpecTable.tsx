// 💳 혜택 조건 표 · 영역 목록 · 카드 질문 (혜택 창과 조건 전체 창이 같이 써요 · 2027-01-02 태형: "카드 혜택을 아주 상세하게")
import { useState } from "react";
import { setCardAnswer } from "../../data/db";
import { useReveal } from "../../ui/reveal";
import type { AreaView, CardView } from "./benefits";
import { md, useCardWrite } from "./cardUi";
import { answerOf, areaSpec, type Area, type Ask } from "./rules";

/** [이름, 내용] 표 · unsure = 공식 문서에 없는 것 */
export const SpecTable = ({ rows, unsure }: { rows: [string, string][]; unsure?: string }) => (
  <dl className="spec space-y-1.5 text-sm leading-relaxed">
    {rows.map(([k, text]) => (
      <div key={k} className="flex gap-3"><dt className="w-[4.5rem] shrink-0 text-toss-sub">{k}</dt><dd className="min-w-0 flex-1 text-toss-text break-keep">{text}</dd></div>
    ))}
    {unsure && <div className="flex gap-3"><dt className="w-[4.5rem] shrink-0 font-semibold text-toss-amber">확인 안 됨</dt><dd className="min-w-0 flex-1 text-toss-text break-keep">{unsure}</dd></div>}
  </dl>
);

/** 영역마다 한 줄: 누르면 자세한 조건. views를 주면 이번 달 남은 횟수도 */
export function AreaList({ areas, double, views, left, asks = [], v }: {
  areas: Area[]; double?: boolean;
  views?: AreaView[];
  /** 묶음에 남은 한도 (없으면 이번 달 것을 안 보여요) */
  left?: number;
  asks?: Ask[]; v?: CardView;
}) {
  const [open, setOpen] = useState<string | null>(areas.length === 1 ? areas[0].key : null);
  const [box, reveal] = useReveal();
  return (
    <div className="area-list px-4 rounded-2xl bg-toss-bg">
      {areas.map((a) => {
        const x = views?.find((k) => k.area.key === a.key), on = open === a.key, ask = asks.find((k) => k.key === a.ask), yes = v ? answerOf(v.card, a.ask) : true;
        const state = !x || left === undefined ? "" : yes === false ? "대상 아님" : yes === null ? "확인 필요" : left <= 0 || x.left === 0 ? "모두 사용 ✓" : x.left !== null ? `${x.left}번 남음` : x.used ? `${x.used}번 사용` : "";
        return (
          <div key={a.key} ref={on ? box : undefined} data-area={a.key} className="border-b border-toss-border last:border-0">
            <button type="button" aria-expanded={on} onClick={(e) => { setOpen(on ? null : a.key); if (!on) reveal(e.currentTarget, true); }} className="w-full flex items-center gap-2 py-3 text-left active:opacity-70">
              <span className={`min-w-0 flex-1 ${yes === false ? "opacity-50" : ""}`}>
                <span className="block text-sm font-semibold text-toss-text">{a.label} <b className="text-toss-blue num">{a.off ? `${a.off.toLocaleString("ko-KR")}원` : `${a.rate}%`}</b></span>
                <span className="block truncate text-xs text-toss-sub">{a.where}</span>
              </span>
              {state && <span className={`shrink-0 text-xs font-semibold num ${state.endsWith("✓") ? "text-toss-green" : yes === null ? "text-toss-amber" : "text-toss-sub"}`}>{state}</span>}
              <span className="shrink-0 text-xs text-toss-sub" aria-hidden="true">{on ? "▴" : "▾"}</span>
            </button>
            {on && (
              <div className="area-detail pb-4 space-y-3">
                <SpecTable rows={[...areaSpec(a, double), ...(x && x.used ? [["이번 달", `${x.used}번 할인 · 마지막 ${md(x.last)}`] as [string, string]] : [])]} unsure={a.unsure} />
                {ask && v && <AskBox v={v} ask={ask} inner />}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** 카드 질문 하나 (다시 누르면 모름으로) */
export function AskBox({ v, ask, inner }: { v: CardView; ask: Ask; inner?: boolean }) {
  const { write } = useCardWrite();
  const now = answerOf(v.card, ask.key);
  return (
    <div data-ask={ask.key} className={`ask-box p-4 rounded-2xl ${inner ? "bg-toss-card" : "bg-toss-bg"}`}>
      <p className="text-sm font-semibold text-toss-text">{ask.label}{now === null && <b className="ml-1.5 text-xs font-semibold text-toss-amber">확인 필요</b>}</p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {([[ask.yes, true], [ask.no, false]] as [string, boolean][]).map(([text, yes]) => (
          <button key={text} type="button" data-answer={yes ? "yes" : "no"} aria-pressed={now === yes} onClick={() => write(() => setCardAnswer(v.card.id, ask.key, now === yes ? undefined : yes))}
            className={`px-2 py-2.5 rounded-xl text-sm font-bold break-keep transition active:scale-95 ${now === yes ? "bg-toss-blue text-white" : `${inner ? "bg-toss-bg" : "bg-toss-card"} text-toss-sub`}`}>{text}</button>
        ))}
      </div>
    </div>
  );
}
