// 🏠 홈: 이번 달 가용 예산 (💸 지출) · 하루 / 이번 주 / 이번 달 + 🐷 예상 저축액 한 줄 (BudgetCard part="allowance"에서 나눔 · v3.1.105)
import { useEffect, useState } from "react";
import { inAllowance, normalizeCategory, outsideAllowance } from "../../lib/categories";
import type { PeriodInfo } from "../../lib/dates";
import { formatKRW, formatShort } from "../../lib/format";
import { SUPPORT_LIMIT } from "../../lib/support";
import { setPref, usePref } from "../../lib/prefs";
import type { Inflow, Transaction } from "../../lib/types";
import { inflowByPerson } from "../inflow/calc";
import { Card, ProgressBar, Segmented } from "../../ui/controls";
import { useRevealOnMount } from "../../ui/reveal";
import { computeAllowance, lastSpentDay, type Allowance, type AvailableMode, type Summary } from "./calc";

const TITLES: Record<AvailableMode, string> = { day: "하루 가용 예산", week: "이번 주 가용 예산", month: "이번 달 가용 예산" };

export function AllowanceCard({ s, period, txs, inflows = [], support = null, onOpenSupport, company = null, onOpenCompany, onOpenInflows, onOpenCategory, onOpenAllowance, onOpenSavings, onEditDefault }: {
  s: Summary; period: PeriodInfo; txs: Transaction[];
  /** 💵 그 달 들어온 돈 (💸 지출 칸 예산에 더해져 있어요) · 줄을 누르면 목록 */
  inflows?: Inflow[];
  onOpenInflows?: () => void;
  /** 📚 그 달 회사가 내준 자기계발비 (태형 폰만 · 없으면 null) · 줄을 누르면 목록 */
  support?: number | null;
  onOpenSupport?: () => void;
  /** 🏢 회사에서 받을 돈 (태형 폰 · 이번 달 홈만 · 없으면 null) */
  company?: { label: string; total: number } | null;
  onOpenCompany?: () => void;
  /** ✉️ 경조사비 줄을 누르면 그 기록 */
  onOpenCategory?: (keys: string[], title: string) => void;
  /** 🐷 예상 저축액 줄을 누르면 분석 › 예산의 저축액 카드 */
  onOpenSavings?: () => void;
  /** 지출 칸을 누르면 그 기간(하루 · 이번 주 · 이번 달)에 쓴 내역 */
  onOpenAllowance?: (range: { from: number; to: number }, title: string, subtitle: string) => void;
  /** 🏠 '예산 설정' → 기본 예산 설정 */
  onEditDefault?: () => void;
}) {
  const saved = usePref("periodMode");
  const [mode, setMode] = useState<AvailableMode>(() => {
    const v = saved || "day";
    return v === "week" || v === "month" ? v : "day";
  });
  // 다른 기기에서 바꾸면 따라가요
  useEffect(() => { if (saved && saved !== mode) setMode(saved); }, [saved]); // eslint-disable-line react-hooks/exhaustive-deps
  const changeMode = (m: AvailableMode) => { setMode(m); setPref("periodMode", m); };
  const [help, setHelp] = useState(false);

  const isPast = period.state === "past";
  const effective: AvailableMode = isPast ? "month" : mode;
  // ✉️ 2026년 12월까지는 경조사비를 빼고 아래 한 줄로 따로. 2027년 1월부터는 지출에 넣고, 쓴 만큼 예산도 늘어요 (1/2 태형)
  const all = computeAllowance(s.paceBudget, txs, period, effective, (t) => inAllowance(normalizeCategory(t.category), period.key), s.eventsAuto ? s.eventBudget : null);
  const outsideSpent = s.totalVariableSpent - s.paceSpent;
  // 🧾 이번 달 칸은 앞날로 미리 적은 기록까지 더해서, 누르면 나오는 내역도 그날까지 (v3.2.192)
  const listRange = { from: all.from, to: effective === "month" ? lastSpentDay(txs, period) : all.to };
  const segmented = !isPast && <Segmented<AvailableMode> options={[["day", "하루"], ["week", "이번 주"], ["month", "이번 달"]]} value={mode} onChange={changeMode} />;
  return (
    <Card>
      <div className="flex items-center justify-between gap-2 mb-3">
        <h2 className="text-base max-[359px]:text-sm font-bold text-toss-text whitespace-nowrap">{isPast ? "이 달은 마감됐어요" : TITLES[mode]}</h2>
        {segmented}
      </div>

      {/* 홈은 그냥 '지출' (정기 결제를 뺀 돈 · 12/15 태형). 예상 저축액 · 예산 설정은 고정지출과 나란히라 '변동지출' 그대로 */}
      <AllowanceBox title="💸 지출" a={all} mode={effective} period={period} help={help} onHelp={() => setHelp((h) => !h)}
        onOpen={onOpenAllowance && (() => onOpenAllowance(listRange, `${scopeWord(effective, period)} 지출`, rangeLabel(listRange, period)))} />

      {/* 🐷 예상 저축액: 식비 칸 대신 (v3.2.175 · 태형). 한 달 기준이라 하루 · 이번 주 버튼과 상관없이 그대로.
          지난 달 · 다음 달 홈엔 저축액 카드가 따로 있어서 이번 달만 · 수입을 안 적었으면 숨겨요 */}
      {period.state === "current" && s.income > 0 && (
        <button type="button" onClick={onOpenSavings}
          className="savings-line w-full mt-3 flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-toss-blueLight/80 text-left active:opacity-70">
          <span className="text-sm font-semibold text-toss-text whitespace-nowrap">🐷 {period.m}월 예상 저축액</span>
          <span className="text-sm num whitespace-nowrap"><b className={s.projectedSavings >= 0 ? "text-toss-blue" : "text-toss-red"}>{formatKRW(s.projectedSavings)}</b><b className="ml-1.5 text-toss-blue">›</b></span>
        </button>
      )}

      {/* 💵 이 달 들어온 돈 (보너스 · 성과급): 💸 지출 칸 예산에 더했어요 (v3.2.123) */}
      {s.inflow > 0 && (
        <button type="button" onClick={onOpenInflows}
          className="inflow-line w-full mt-3 flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-green-50 text-left active:opacity-70">
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-toss-text">💵 {period.m}월 부가 수입 <span className="num text-toss-green">+{formatKRW(s.inflow)}</span></span>
            <span className="block text-xs text-toss-sub num leading-snug">{inflowByPerson(inflows).map((p) => `${p.who} ${formatShort(p.total)}`).join(" · ")}</span>
          </span>
          <span className="text-sm font-bold text-toss-blue shrink-0">›</span>
        </button>
      )}

      {/* ✉️ 이 달 경조사비: 2026년 12월까지만 가용 예산과 따로 (예상 저축액 · 항목별 예산엔 그대로) */}
      {outsideSpent !== 0 && (
        <button type="button" onClick={() => onOpenCategory?.([...outsideAllowance(period.key)], "경조사비")}
          className={`outside-allowance w-full mt-3 flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-toss-bg text-left active:opacity-70`}>
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-toss-text">✉️ {period.m}월 경조사비 {formatKRW(outsideSpent)}</span>
            <span className="block text-xs text-toss-sub leading-snug">가용 예산 계산에선 빼요 · 이 달 저축은 그만큼 줄어요</span>
          </span>
          <span className="text-sm font-bold text-toss-blue shrink-0">›</span>
        </button>
      )}

      {/* 📚 자기계발비: 회사 지원 한도 중 쓴 만큼 (v3.2.167 · 태형만) */}
      {support !== null && (
        <button type="button" onClick={onOpenSupport} className="support-limit w-full mt-3 px-3 py-2.5 rounded-xl bg-toss-bg text-left active:opacity-70">
          <span className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-toss-text whitespace-nowrap">📚 {period.m}월 자기계발비</span>
            <span className="text-sm text-toss-sub num whitespace-nowrap"><b className="text-toss-text">{formatKRW(support)}</b> / {formatShort(SUPPORT_LIMIT)}<b className="ml-1.5 text-toss-blue">›</b></span>
          </span>
          <span className="block mt-2"><ProgressBar pct={(support / SUPPORT_LIMIT) * 100} barClass="bg-violet-500" track="bg-white" className="h-1.5" /></span>
        </button>
      )}

      {/* 🏢 회사에서 받을 돈: 안 받은 지난 달 것 먼저 (v3.7.202 · 태형만) */}
      {company && (
        <button type="button" onClick={onOpenCompany} className="company-due w-full mt-3 px-3 py-2.5 rounded-xl bg-toss-bg flex flex-wrap items-center justify-between gap-x-2 text-left active:opacity-70">
          <span className="text-sm font-semibold text-toss-text whitespace-nowrap">🏢 회사에서 받을 돈</span>
          <span className="text-sm text-toss-sub num whitespace-nowrap">{company.label} <b className="text-toss-text">{formatKRW(company.total)}</b><b className="ml-1.5 text-toss-blue">›</b></span>
        </button>
      )}

      {help && <CalcHelp a={all} inflow={s.inflow} mode={effective} period={period} onClose={() => setHelp(false)} />}

      {/* 🏠 홈에선 기본 예산 설정 (이 달 예산에도 적용할 수 있어요) */}
      {onEditDefault && (
        <div className="flex justify-end mt-3">
          <button type="button" onClick={onEditDefault}
            className="budget-default text-xs font-semibold text-toss-sub bg-toss-bg hover:bg-gray-200/70 px-2.5 py-1.5 rounded-xl active:scale-95 transition">
            예산 설정
          </button>
        </div>
      )}
    </Card>
  );
}

const PERIOD_WORD: Record<AvailableMode, string> = { day: "하루", week: "이번 주", month: "이번 달" };
/** 내역 창 제목: 오늘 · 이번 주 · 이번 달 (지난 달은 "12월") */
const scopeWord = (mode: AvailableMode, period: PeriodInfo) =>
  period.state !== "current" ? `${period.m}월` : mode === "day" ? "오늘" : mode === "week" ? "이번 주" : "이번 달";
/** 내역 창 부제목: 12월 14일 · 12월 14~20일 · 12월 1~14일 */
const rangeLabel = (a: { from: number; to: number }, period: PeriodInfo) =>
  a.from === a.to ? `${period.m}월 ${a.from}일` : `${period.m}월 ${a.from}~${a.to}일`;

/** 위쪽 지출 칸: 기준 금액 · 쓴 돈 · 더/덜 썼는지 */
function AllowanceBox({ title, a, mode, period, help, onHelp, onOpen }: {
  title: string; a: Allowance; mode: AvailableMode; period: PeriodInfo; help: boolean; onHelp: () => void;
  /** 칸을 누르면 그 기간 내역 (? 는 계산 방법) */
  onOpen?: () => void;
}) {
  const past = period.state !== "current";
  const big = mode === "month" ? a.monthBudget : a.limit;
  const barBase = mode === "month" ? a.monthBudget : a.limit;
  const pct = barBase > 0 ? Math.round((a.spent / barBase) * 100) : a.spent > 0 ? 100 : 0;
  const over = a.diff < 0;
  // ✉️ 위 금액에 들어 있는 경조사비 (이번 달 = 예산 전체 · 하루 / 이번 주 = 그 기간에 쓴 만큼)
  const events = mode === "month" ? a.eventBudget : a.events;
  const spentLabel = mode === "day" ? "오늘" : mode === "week" ? `이번 주 (${a.from}~${a.to}일)` : past ? "이 달" : "지금까지";
  // "○원 덜 썼어요 👍" 한 줄만 (무엇보다인지는 칸 제목 · ? 계산 방법에 · v3.1.106 설명 줄이기)
  // 칸 전체가 '내역 보기' 버튼, ? 는 그 위 오른쪽 위에 따로 (버튼 안에 버튼은 못 넣어서)
  const Box = onOpen ? "button" : "div";
  return (
    <div className="relative">
    <Box {...(onOpen ? { type: "button" as const, onClick: onOpen, "aria-label": `${title.replace(/^\P{L}+/u, "").trim()} 쓴 내역 보기` } : {})}
      className={`allowance block w-full h-full text-left rounded-2xl p-3.5 max-[359px]:p-3 bg-toss-bg ${onOpen ? "active:scale-[0.98] transition" : ""}`}>
      <span className="text-sm block pr-6 font-medium text-toss-sub">
        {title}
      </span>
      <span className="text-[11px] text-toss-sub block mt-0.5">{PERIOD_WORD[mode]} {mode === "month" ? "예산" : "기준"}{events > 0 && <span className="allowance-events num"> · 경조사비 {formatKRW(events)} 포함</span>}</span>
      <span className="text-lg max-[359px]:text-base font-bold num block text-toss-text leading-tight">{formatKRW(big)}</span>
      <div className="mt-2">
        <ProgressBar pct={pct} barClass={pct > 100 ? "bg-toss-red" : "bg-gray-500"}
          marker={mode === "month" && !past ? period.elapsedPct : null} track="bg-white" />
      </div>
      <span className="text-xs text-toss-sub num mt-1.5 block leading-snug">{spentLabel} {formatKRW(a.spent)} 썼어요{onOpen && <b className="ml-0.5 text-toss-blue">›</b>}</span>
      <span className={`allowance-diff text-sm font-bold num block mt-0.5 leading-snug ${over ? "text-toss-red" : "text-toss-green"}`}>
        {/* 금액 · 문구 · 이모지를 한 줄로: 칸이 좁으면 글자가 칸 너비에 맞춰 작아져요.
            그래도 안 들어가면(아주 좁은 폰 · 큰 금액) 금액 / "덜 썼어요 👍" 두 덩어리로만 나뉘어요 (👍 혼자 내려가지 않게) */}
        <span className="block [container-type:inline-size]">
          <span className="flex flex-wrap gap-x-1 text-[clamp(10px,7.6cqw,14px)] tracking-tight">
            {a.diff === 0 ? <span className="whitespace-nowrap">딱 맞게 썼어요 👌</span> : <>
              <span className="whitespace-nowrap">{formatKRW(Math.abs(a.diff))}</span>
              <span className="whitespace-nowrap">{over ? "더 썼어요" : "덜 썼어요 👍"}</span>
            </>}
          </span>
        </span>
      </span>
    </Box>
    <button type="button" aria-label="계산 방법" aria-pressed={help} onClick={onHelp}
      className={`absolute top-2 right-2 w-7 h-7 inline-flex items-center justify-center rounded-full text-[11px] font-bold ${help ? "bg-toss-blue text-white" : "bg-white text-toss-sub"}`}>?</button>
    </div>
  );
}

/** ? 를 누르면 나오는 계산식 */
function CalcHelp({ a, inflow = 0, mode, period, onClose }: { a: Allowance; inflow?: number; mode: AvailableMode; period: PeriodInfo; onClose: () => void }) {
  const box = useRevealOnMount();
  const past = period.state !== "current";
  const line = (label: string, value: string, strong = false) => (
    <div className={`flex justify-between gap-2 ${strong ? "font-bold text-toss-text" : "text-toss-sub"}`}><span>{label}</span><span className="num shrink-0">{value}</span></div>
  );
  const withEvents = inAllowance("livingEvents", period.key);
  const budgetLabel = `이번 달 지출 예산${withEvents && a.eventBudget <= 0 ? "" : " (경조사비 빼고)"}`;
  const eventLine = a.events > 0 && line("+ ✉️ 경조사비", formatKRW(a.events));
  const diffText = a.diff >= 0 ? `${formatKRW(a.diff)} 덜 씀` : `${formatKRW(-a.diff)} 더 씀`;
  return (
    <div ref={box} className="calc-help mt-3 p-3.5 rounded-2xl bg-toss-bg text-sm space-y-1 animate-sheet-up">
      <div className="flex items-center justify-between mb-1">
        <p className="font-bold text-toss-text">지출은 이렇게 계산해요</p>
        <button type="button" onClick={onClose} aria-label="닫기" className="text-toss-sub px-1">✕</button>
      </div>
      {inflow > 0 ? <>
        {line(budgetLabel, formatKRW(a.monthBudget - a.eventBudget - inflow))}
        {line("+ 💵 부가 수입", formatKRW(inflow))}
      </> : line(budgetLabel, formatKRW(a.monthBudget - a.eventBudget))}
      {line(`÷ ${period.m}월 일수`, `${period.dim}일`)}
      {line("= 하루 기준 (한 달 내내 같아요)", formatKRW(a.daily), true)}
      <div className="pt-1.5 mt-1 border-t border-toss-border space-y-1">
        {mode === "day" && <>{eventLine}{line(a.events > 0 ? "= 오늘 기준" : "오늘 기준", formatKRW(a.limit))}{line("− 오늘 지출", formatKRW(a.spent))}</>}
        {mode === "week" && <>{line(`× 이번 주 ${a.from}~${a.to}일`, `${a.days}일`)}{eventLine}{line("= 이번 주 기준", formatKRW(a.limit))}{line("− 이번 주 지출", formatKRW(a.spent))}</>}
        {mode === "month" && !past && <>{line(`× 오늘까지 (1~${a.to}일)`, `${a.days}일`)}{eventLine}{line("= 오늘까지 기준", formatKRW(a.limit))}{line("− 지금까지 지출", formatKRW(a.spent))}</>}
        {mode === "month" && past && <>{eventLine}{line("이 달 예산", formatKRW(a.limit))}{line("− 이 달 지출", formatKRW(a.spent))}</>}
        {line("= 차이", diffText, true)}
      </div>
      <p className="text-xs text-toss-sub pt-1.5 leading-relaxed">
        {withEvents ? "🔁 정기 결제는 고정지출이라 빼요. ✉️ 경조사비는 쓴 만큼 예산에 더해요(이 달 저축은 그만큼 줄어요). 생필품처럼" : "🔁 정기 결제는 고정지출이라 빼고, ✉️ 경조사비도 빼요(이 달 저축은 그만큼 줄어요). 생필품처럼"} 한 번에 나가는 돈은 그날 지출로 쳐요.{" "}
        {mode === "month" && !past ? `이번 달 예산은 ${formatKRW(a.monthBudget - a.monthSpent)} 남았어요.` : "덜 쓴 날이 있어도 하루 기준은 바뀌지 않아요."}
      </p>
    </div>
  );
}
