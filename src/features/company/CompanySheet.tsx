// 🏢 회사에서 받을 돈 (태형 폰 홈의 한 줄 → 이 창): 달마다 얼마인지 · 받았는지
import { formatKRW } from "../../lib/format";
import { offlineBlocked } from "../../lib/online";
import { setPref, usePref } from "../../lib/prefs";
import { useFeedback } from "../../ui/feedback";
import { Sheet, useOnce } from "../../ui/Sheet";
import { COMPANY_PARTS, type CompanyMonth, type CompanyPart } from "./calc";

const day = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일`;

export function CompanySheet({ months, today, onOpen, onClose }: {
  months: CompanyMonth[]; today: string;
  /** 금액을 누르면 그 기록 */
  onOpen: (m: CompanyMonth, part: CompanyPart, label: string) => void;
  onClose: () => void;
}) {
  const { confirm } = useFeedback();
  const got = usePref("companyGot") || {};
  // 계정 설정은 합쳐서 저장돼서(merge) 지울 땐 빈 글자로 둬요
  const mark = useOnce(async (m: CompanyMonth) => {
    if (offlineBlocked()) return;
    if (m.got && !(await confirm({ title: "받은 기록을 지울까요?", message: `${Number(m.ym.slice(5))}월분 · ${day(m.got)}`, okText: "지우기" }))) return;
    setPref("companyGot", { ...got, [m.ym]: m.got ? "" : today });
  });
  return (
    <Sheet title="🏢 회사에서 받을 돈" onClose={onClose}>
      <div className="company-sheet space-y-3">
        {months.map((m) => (
          <section key={m.ym} data-company={m.ym} className="p-4 rounded-2xl bg-toss-bg">
            <div className="flex items-baseline justify-between gap-2">
              <h4 className="text-base font-bold text-toss-text">{Number(m.ym.slice(5))}월분</h4>
              <span className="company-total text-lg font-bold num text-toss-text">{formatKRW(m.total)}</span>
            </div>
            <p className={`company-state text-xs num ${m.got ? "text-toss-green" : m.ended && today >= m.due ? "text-toss-amber" : "text-toss-sub"}`}>{m.got ? `${day(m.got)} 받음 ✓` : `${day(m.due)}쯤`}</p>
            <div className="mt-2">
              {COMPANY_PARTS.filter(([k]) => m.parts[k] !== 0).map(([k, label]) => (
                <button key={k} type="button" data-part={k} onClick={() => onOpen(m, k, label)}
                  className="w-full flex items-center justify-between gap-2 py-2.5 border-t border-toss-border text-left active:opacity-70">
                  <span className="text-sm text-toss-sub">{label}</span>
                  <span className="text-sm font-bold num text-toss-text">{formatKRW(m.parts[k])}<b className="ml-1.5 text-toss-blue">›</b></span>
                </button>
              ))}
            </div>
            {m.ended && (
              <button type="button" onClick={() => mark(m)}
                className={`company-got mt-2 w-full py-3 rounded-xl text-sm font-bold active:scale-[0.99] transition ${m.got ? "bg-white text-toss-sub" : "bg-toss-blue text-white"}`}>{m.got ? "받음 취소" : "받음"}</button>
            )}
          </section>
        ))}
        {!months.length && <p className="px-4 py-4 rounded-2xl bg-toss-bg text-sm text-toss-sub">받을 돈 없음</p>}
      </div>
    </Sheet>
  );
}
