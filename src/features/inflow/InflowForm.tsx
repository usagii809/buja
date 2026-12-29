// 💵 들어온 돈 기록 · 수정 · 목록 (보너스 · 성과급 · v3.2.123 · 12/20 태형)
// 새로 적을 땐 지출 기록 창 위 '지출 기록 | 환불 기록 | 들어온 돈' 탭에서, 고칠 땐 가용 예산 카드의 '들어온 돈' 줄 → 목록에서
import { changeText, dayChange, editConfirm } from "../../lib/changes";
import { useState, type ReactNode } from "react";
import { addInflow, deleteInflow, localFirst, restoreInflow, updateInflow } from "../../data/db";
import { defaultDateForMonth } from "../../lib/dates";
import { formatKRW, formatShort } from "../../lib/format";
import { offlineBlocked } from "../../lib/online";
import { INFLOW_PEOPLE, type Inflow, type InflowPerson } from "../../lib/types";
import { CalcMoneyInput, QuickAddChips, inputClass, primaryButton } from "../../ui/controls";
import { useFeedback } from "../../ui/feedback";
import { HelpButton, HelpNote, useHelp } from "../../ui/Help";
import { Sheet, useOnce, useSubmitOnce } from "../../ui/Sheet";
import { notify } from "../feed/notify";
import { inflowByPerson, inflowTotal, normalizeInflowPerson } from "./calc";

interface FormOptions {
  /** 있으면 수정, 없으면 새 기록 */
  item?: Inflow;
  viewedYm: string;
  uid: string;
  /** 내 이름 (프로필) — 처음 기록할 때 기본 '누가' */
  myName?: string;
  /** 다른 달 날짜로 저장했을 때 그 달로 이동 */
  onMovedMonth: (ym: string) => void;
  onClose: () => void;
}

/** 입력 칸 · 아래 버튼 (지출 기록 창의 탭 안에서도, 따로 연 수정 창에서도 같이 써요) */
export function useInflowForm({ item, viewedYm, uid, myName, onMovedMonth, onClose }: FormOptions): { form: ReactNode; footer: ReactNode } {
  const { toast, confirm } = useFeedback();
  const [amount, setAmount] = useState(item ? Number(item.amount) || 0 : 0);
  const [date, setDate] = useState(item?.date || defaultDateForMonth(viewedYm));
  const [who, setWho] = useState<InflowPerson>(normalizeInflowPerson(item ? item.who : myName));
  const [memo, setMemo] = useState(item?.memo || "");
  const [busy, setBusy] = useState(false);

  const submit = useSubmitOnce(async () => {
    if (offlineBlocked()) return;
    if (amount <= 0) { toast("금액을 입력해 주세요"); return; }
    const input = { date, amount, who, memo: memo.trim() };
    const ym = date.slice(0, 7);
    if (item) {
      const changes = changeText([
        ["금액", formatKRW(Number(item.amount) || 0), formatKRW(amount)],
        dayChange("날짜", item.date || "", date),
        ["누가", normalizeInflowPerson(item.who), who],
        ["메모", (item.memo || "").trim(), input.memo]
      ]);
      if (changes && !(await confirm(editConfirm(changes)))) return;
    }
    setBusy(true);
    try {
      const saved = await localFirst(item ? updateInflow(item.id, input) : addInflow(input, uid));
      if (!item) notify.inflow(input); // 🔔 상대 폰에 알림
      onClose();
      if (ym !== viewedYm) {
        onMovedMonth(ym);
        toast(`${Number(ym.slice(5))}월에 기록하고 그 달로 이동했어요`);
      } else if (saved === "queued") {
        toast("📴 인터넷이 약해서 폰에 먼저 저장했어요. 연결되면 알아서 올라가요");
      } else {
        toast(item ? "수정했어요" : `💵 ${formatShort(amount)} 들어왔어요 · 지출 가용 예산에 더했어요`);
      }
    } catch (err) {
      console.error("부가 수입 저장 오류:", err);
      toast("저장하지 못했어요. 다시 시도해 주세요");
    } finally {
      setBusy(false);
    }
  });

  const remove = useOnce(async () => {
    if (!item || offlineBlocked()) return;
    if (!(await confirm({ title: "이 기록을 지울까요?", message: "그 달 가용 예산에서도 빠져요.", okText: "지우기" }))) return;
    try {
      const saved = await localFirst(deleteInflow(item.id));
      onClose();
      toast(saved === "queued" ? "지웠어요 (연결되면 반영돼요)" : "지웠어요", {
        label: "되돌리기",
        onClick: () => {
          localFirst(restoreInflow(item)).then(() => toast("되살렸어요")).catch(() => toast("되살리지 못했어요. 다시 시도해 주세요"));
        }
      });
    } catch {
      toast("지우지 못했어요. 다시 시도해 주세요");
    }
  });

  const chip = (on: boolean) => `py-2.5 rounded-xl text-sm font-bold transition active:scale-95 ${on ? "bg-toss-blue text-white" : "bg-toss-bg text-toss-sub hover:bg-gray-200"}`;

  const form = (
    <form id="inflowForm" onSubmit={submit} className="inflow-form space-y-5">
      <div>
        <label htmlFor="inflowDate" className="block text-sm font-medium text-toss-sub mb-1.5">언제 들어왔나요?</label>
        <input id="inflowDate" type="date" required value={date} onChange={(e) => setDate(e.target.value)} className={`${inputClass} num block min-w-0 max-w-full appearance-none`} />
      </div>
      <div>
        <label htmlFor="inflowMemo" className="block text-sm font-medium text-toss-sub mb-1.5">무슨 돈인가요? <span className="font-normal">(선택)</span></label>
        <input id="inflowMemo" data-optional maxLength={30} placeholder="예: 연말 보너스, 성과급" autoComplete="off" value={memo} onChange={(e) => setMemo(e.target.value)} className={inputClass} />
      </div>
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <label htmlFor="inflowAmount" className="text-sm font-medium text-toss-sub">얼마 들어왔나요?</label>
          <button type="button" onClick={() => setAmount(0)} aria-label="금액 비우기" className="text-xs font-semibold text-toss-sub hover:text-toss-text">금액 비우기</button>
        </div>
        <CalcMoneyInput id="inflowAmount" value={amount} onChange={setAmount} />
        <QuickAddChips amounts={[[100000, "+10만"], [500000, "+50만"], [1000000, "+100만"]]} onAdd={(n) => setAmount((a) => a + n)} />
      </div>
      <div>
        <span className="block text-sm font-medium text-toss-sub mb-1.5">누가 받았나요?</span>
        <div className="grid grid-cols-2 gap-2">
          {INFLOW_PEOPLE.map((p) => (
            <button key={p} type="button" data-who={p} onClick={() => setWho(p)} className={chip(p === who)}>{p}</button>
          ))}
        </div>
      </div>
    </form>
  );
  const footer = (
    <>
      {item && <button type="button" onClick={remove} className="px-4 py-3.5 rounded-2xl bg-red-50 hover:bg-red-100 text-toss-red text-sm font-bold transition">지우기</button>}
      <button type="submit" form="inflowForm" disabled={busy} className={primaryButton}>{busy ? "저장하는 중..." : item ? "수정하기" : "기록하기"}</button>
    </>
  );
  return { form, footer };
}

/** 들어온 돈 하나 고치기 (또는 목록 창의 '＋ 기록'으로 새로) */
export function InflowSheet(props: FormOptions) {
  const { form, footer } = useInflowForm(props);
  return <Sheet title={props.item ? "부가 수입 수정" : "💵 부가 수입"} onClose={props.onClose} footer={footer} nextOnDone={props.item ? undefined : "empty"}>{form}</Sheet>;
}

/** 그 달 들어온 돈 목록: 누르면 고치기 */
export function InflowListSheet({ ym, list, onEdit, onAdd, onClose }: {
  ym: string; list: Inflow[];
  onEdit: (item: Inflow) => void;
  onAdd: () => void;
  onClose: () => void;
}) {
  const [help, toggleHelp] = useHelp();
  const m = Number(ym.slice(5));
  const total = inflowTotal(list);
  const people = inflowByPerson(list);
  return (
    <Sheet title={<span className="inline-flex items-center gap-2 align-middle">💵 {m}월 부가 수입<HelpButton open={help} onClick={toggleHelp} label="부가 수입 설명" /></span>}
      subtitle={list.length ? `${formatKRW(total)}${people.length > 1 ? ` · ${people.map((p) => `${p.who} ${formatShort(p.total)}`).join(" · ")}` : ""}` : undefined}
      onClose={onClose}
      footer={<button type="button" onClick={onAdd} className={primaryButton}>＋ 부가 수입 기록</button>}>
      {help && (
        <HelpNote onClose={toggleHelp} className="mb-3">
          <p>그 달 💸 지출 가용 예산에 더해요.</p>
          <p>예상 저축액 · 성적표 저축률은 기본 수입 + 부가 수입으로 계산해요. 다 안 쓰면 남은 만큼 저축이에요.</p>
        </HelpNote>
      )}
      {list.length === 0 ? (
        <p className="inflow-empty py-10 text-center text-sm text-toss-sub">이 달엔 부가 수입이 없어요</p>
      ) : (
        <ul className="divide-y divide-toss-border">
          {list.map((x) => (
            <li key={x.id}>
              <button type="button" onClick={() => onEdit(x)} className="inflow-row w-full flex items-center justify-between gap-3 py-3 text-left active:bg-toss-bg transition">
                <span className="min-w-0">
                  <span className="block text-base font-semibold text-toss-text truncate">{x.memo || "부가 수입"}</span>
                  <span className="block text-xs text-toss-sub num mt-0.5">{Number(x.date.slice(5, 7))}/{Number(x.date.slice(8))} · {normalizeInflowPerson(x.who)}</span>
                </span>
                <span className="shrink-0 text-base font-bold num text-toss-green">+{formatKRW(Number(x.amount) || 0)}<span className="text-toss-sub font-semibold"> ›</span></span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}
