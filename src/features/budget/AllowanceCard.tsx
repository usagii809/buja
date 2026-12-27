// 🏠 홈: 이번 달 가용 예산 두 칸 (💸 지출 · 🍽️ 식비) · 하루 / 이번 주 / 이번 달 (BudgetCard part="allowance"에서 나눔 · v3.1.105)
import { useEffect, useState } from "react";
import { CATEGORIES, CATEGORY_MAP, OUTSIDE_ALLOWANCE, foodGroupLabel, groupBudgetTotal, inAllowance, normalizeCategory, type Budget } from "../../lib/categories";
import type { PeriodInfo } from "../../lib/dates";
import { formatKRW, formatShort } from "../../lib/format";
import { SUPPORT_LIMIT } from "../../lib/support";
import { josa } from "../../lib/josa";
import { setPref, usePref } from "../../lib/prefs";
import type { Inflow, Transaction } from "../../lib/types";
import { inflowByPerson } from "../inflow/calc";
import { Card, ProgressBar, Segmented } from "../../ui/controls";
import { computeAllowance, remainingDaily, type Allowance, type AvailableMode, type Summary } from "./calc";

const TITLES: Record<AvailableMode, string> = { day: "하루 가용 예산", week: "이번 주 가용 예산", month: "이번 달 가용 예산" };

export function AllowanceCard({ budget, s, period, txs, inflows = [], support = null, onOpenSupport, onOpenInflows, onOpenCategory, onOpenAllowance, onEditDefault }: {
  budget: Budget; s: Summary; period: PeriodInfo; txs: Transaction[];
  /** 💵 그 달 들어온 돈 (💸 지출 칸 예산에 더해져 있어요) · 줄을 누르면 목록 */
  inflows?: Inflow[];
  onOpenInflows?: () => void;
  /** 📚 그 달 회사가 내준 자기계발비 (태형 폰만 · 없으면 null) · 줄을 누르면 목록 */
  support?: number | null;
  onOpenSupport?: () => void;
  /** ✉️ 경조사비 줄을 누르면 그 기록 */
  onOpenCategory?: (keys: string[], title: string) => void;
  /** 지출 · 식비 칸을 누르면 그 기간(하루 · 이번 주 · 이번 달)에 쓴 내역 */
  onOpenAllowance?: (kind: "variable" | "food", range: { from: number; to: number }, title: string, subtitle: string) => void;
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
  const [help, setHelp] = useState<"variable" | "food" | null>(null);
  const toggleHelp = (k: "variable" | "food") => setHelp((h) => (h === k ? null : k));

  const isPast = period.state === "past";
  const effective: AvailableMode = isPast ? "month" : mode;
  // 📦 식비 묶음 예산이 있으면 그것, 없으면 항목 합계
  const foodBudget = groupBudgetTotal(budget, "FOOD");
  const isFood = (t: Transaction) => CATEGORY_MAP[normalizeCategory(t.category)].group === "FOOD";
  // ✉️ 지출 칸은 경조사비를 빼고 (한 번에 큰돈이라 페이스를 흐려요 · 아래 한 줄로 따로)
  const all = computeAllowance(s.paceBudget, txs, period, effective, (t) => inAllowance(normalizeCategory(t.category)));
  const outsideSpent = s.totalVariableSpent - s.paceSpent;
  const food = computeAllowance(foodBudget, txs, period, effective, isFood);
  // 🗓️ 남은 날 하루: 하루 기준은 한 달 내내 같아서, 지금까지 쓴 돈을 반영한 금액을 따로 (v3.2.169)
  const todayOf = (monthBudget: number, pick: (t: Transaction) => boolean) => computeAllowance(monthBudget, txs, period, "day", pick).spent;
  const rests = [
    { label: "지출", r: remainingDaily(all, todayOf(s.paceBudget, (t) => inAllowance(normalizeCategory(t.category))), period) },
    { label: plainName(foodGroupLabel()), r: remainingDaily(food, todayOf(foodBudget, isFood), period) }
  ].filter((x): x is { label: string; r: NonNullable<typeof x.r> } => !!x.r);
  const segmented = !isPast && <Segmented<AvailableMode> options={[["day", "하루"], ["week", "이번 주"], ["month", "이번 달"]]} value={mode} onChange={changeMode} />;
  return (
    <Card>
      <div className="flex items-center justify-between gap-2 mb-3">
        <h2 className="text-base max-[359px]:text-sm font-bold text-toss-text whitespace-nowrap">{isPast ? "이 달은 마감됐어요" : TITLES[mode]}</h2>
        {segmented}
      </div>

      <div className={`grid grid-cols-2 gap-3 items-stretch `}>
        {/* 홈은 그냥 '지출' (정기 결제 · 경조사비를 뺀 매일 쓰는 돈 · 12/15 태형). 예상 저축액 · 예산 설정은 고정지출과 나란히라 '변동지출' 그대로 */}
        <AllowanceBox title="💸 지출" a={all} mode={effective} period={period} help={help === "variable"} onHelp={() => toggleHelp("variable")}
          onOpen={onOpenAllowance && (() => onOpenAllowance("variable", { from: all.from, to: all.to }, `${scopeWord(effective, period)} 지출`, rangeLabel(all, period)))} />
        <AllowanceBox title={foodGroupLabel()} a={food} mode={effective} period={period} help={help === "food"} onHelp={() => toggleHelp("food")} blue
          onOpen={onOpenAllowance && (() => onOpenAllowance("food", { from: food.from, to: food.to }, `${scopeWord(effective, period)} ${plainName(foodGroupLabel())}`, rangeLabel(food, period)))} />
      </div>

      {/* 🗓️ 남은 날 하루에 얼마까지 (이미 넘었으면 얼마 넘었는지 · v3.2.169) */}
      {rests.length > 0 && (
        <div className="rest-daily mt-3 px-3 py-2.5 rounded-xl bg-toss-blueLight/80 space-y-1">
          {rests.map(({ label, r }) => (
            <p key={label} className="flex items-center justify-between gap-2 text-sm">
              <span className="text-toss-text whitespace-nowrap">{r.over > 0 ? `${label} 예산` : r.days > 1 ? `남은 ${r.days}일 하루 ${label}` : `오늘 하루 ${label}`}</span>
              {r.over > 0
                ? <b className="num text-toss-red whitespace-nowrap">{formatKRW(r.over)} 넘었어요</b>
                : <b className="num text-toss-text whitespace-nowrap">{formatKRW(r.daily)}</b>}
            </p>
          ))}
        </div>
      )}

      {/* 💵 이 달 들어온 돈 (보너스 · 성과급): 💸 지출 칸 예산에 더했어요 (v3.2.123) */}
      {s.inflow > 0 && (
        <button type="button" onClick={onOpenInflows}
          className="inflow-line w-full mt-3 flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-green-50 text-left active:opacity-70">
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-toss-text">💵 {period.m}월 들어온 돈 <span className="num text-toss-green">+{formatKRW(s.inflow)}</span></span>
            <span className="block text-xs text-toss-sub num leading-snug">{inflowByPerson(inflows).map((p) => `${p.who} ${formatShort(p.total)}`).join(" · ")}</span>
          </span>
          <span className="text-sm font-bold text-toss-blue shrink-0">›</span>
        </button>
      )}

      {/* ✉️ 이 달 경조사비: 가용 예산과 따로 (예상 저축액 · 항목별 예산엔 그대로) */}
      {outsideSpent !== 0 && (
        <button type="button" onClick={() => onOpenCategory?.([...OUTSIDE_ALLOWANCE], "경조사비")}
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

      {help && <CalcHelp kind={help} a={help === "food" ? food : all} inflow={help === "variable" ? s.inflow : 0} mode={effective} period={period} onClose={() => setHelp(null)} />}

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

/** 이모지를 뗀 이름 ("🍽️ 식비" → "식비") */
const plainName = (title: string) => title.replace(/^\P{L}+/u, "").trim();

const PERIOD_WORD: Record<AvailableMode, string> = { day: "하루", week: "이번 주", month: "이번 달" };
/** 내역 창 제목: 오늘 · 이번 주 · 이번 달 (지난 달은 "12월") */
const scopeWord = (mode: AvailableMode, period: PeriodInfo) =>
  period.state !== "current" ? `${period.m}월` : mode === "day" ? "오늘" : mode === "week" ? "이번 주" : "이번 달";
/** 내역 창 부제목: 12월 14일 · 12월 14~20일 · 12월 1~14일 */
const rangeLabel = (a: Allowance, period: PeriodInfo) =>
  a.from === a.to ? `${period.m}월 ${a.from}일` : `${period.m}월 ${a.from}~${a.to}일`;

/** 위쪽 두 칸: 기준 금액 · 쓴 돈 · 더/덜 썼는지 */
function AllowanceBox({ title, a, mode, period, help, onHelp, blue, onOpen }: {
  title: string; a: Allowance; mode: AvailableMode; period: PeriodInfo; help: boolean; onHelp: () => void; blue?: boolean;
  /** 칸을 누르면 그 기간 내역 (? 는 계산 방법) */
  onOpen?: () => void;
}) {
  const past = period.state !== "current";
  const big = mode === "month" ? a.monthBudget : a.limit;
  const barBase = mode === "month" ? a.monthBudget : a.limit;
  const pct = barBase > 0 ? Math.round((a.spent / barBase) * 100) : a.spent > 0 ? 100 : 0;
  const over = a.diff < 0;
  const spentLabel = mode === "day" ? "오늘" : mode === "week" ? `이번 주 (${a.from}~${a.to}일)` : past ? "이 달" : "지금까지";
  // "○원 덜 썼어요 👍" 한 줄만 (무엇보다인지는 칸 제목 · ? 계산 방법에 · v3.1.106 설명 줄이기)
  // 칸 전체가 '내역 보기' 버튼, ? 는 그 위 오른쪽 위에 따로 (버튼 안에 버튼은 못 넣어서)
  const Box = onOpen ? "button" : "div";
  return (
    <div className="relative">
    <Box {...(onOpen ? { type: "button" as const, onClick: onOpen, "aria-label": `${title.replace(/^\P{L}+/u, "").trim()} 쓴 내역 보기` } : {})}
      className={`allowance block w-full h-full text-left rounded-2xl p-3.5 max-[359px]:p-3 ${blue ? "bg-toss-blueLight/80" : "bg-toss-bg"} ${onOpen ? "active:scale-[0.98] transition" : ""}`}>
      <span className={`text-sm block pr-6 ${blue ? "font-semibold text-toss-blue" : "font-medium text-toss-sub"}`}>
        {title}
      </span>
      <span className="text-[11px] text-toss-sub block mt-0.5">{PERIOD_WORD[mode]} {mode === "month" ? "예산" : "기준"}</span>
      <span className="text-lg max-[359px]:text-base font-bold num block text-toss-text leading-tight">{formatKRW(big)}</span>
      <div className="mt-2">
        <ProgressBar pct={pct} barClass={pct > 100 ? "bg-toss-red" : blue ? "bg-toss-blue" : "bg-gray-500"}
          marker={mode === "month" && !past ? period.elapsedPct : null} track={blue ? "bg-white/70" : "bg-white"} />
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
function CalcHelp({ kind, a, inflow = 0, mode, period, onClose }: { kind: "variable" | "food"; a: Allowance; inflow?: number; mode: AvailableMode; period: PeriodInfo; onClose: () => void }) {
  const past = period.state !== "current";
  const name = kind === "food" ? plainName(foodGroupLabel()) : "지출";
  const foodCats = CATEGORIES.filter((c) => c.group === "FOOD").map((c) => c.short).join(" + ");
  const line = (label: string, value: string, strong = false) => (
    <div className={`flex justify-between gap-2 ${strong ? "font-bold text-toss-text" : "text-toss-sub"}`}><span>{label}</span><span className="num shrink-0">{value}</span></div>
  );
  const diffText = a.diff >= 0 ? `${formatKRW(a.diff)} 덜 씀` : `${formatKRW(-a.diff)} 더 씀`;
  return (
    <div className="mb-5 -mt-2 p-3.5 rounded-2xl bg-toss-bg text-sm space-y-1 animate-sheet-up">
      <div className="flex items-center justify-between mb-1">
        <p className="font-bold text-toss-text">{kind === "food" ? josa(foodGroupLabel(), "은", "는") : "지출은"} 이렇게 계산해요</p>
        <button type="button" onClick={onClose} aria-label="닫기" className="text-toss-sub px-1">✕</button>
      </div>
      {inflow > 0 ? <>
        {line(`이번 달 ${name} 예산 (경조사비 빼고)`, formatKRW(a.monthBudget - inflow))}
        {line("+ 💵 들어온 돈", formatKRW(inflow))}
      </> : line(`이번 달 ${name} 예산${kind === "variable" ? " (경조사비 빼고)" : ""}`, formatKRW(a.monthBudget))}
      {line(`÷ ${period.m}월 일수`, `${period.dim}일`)}
      {line("= 하루 기준 (한 달 내내 같아요)", formatKRW(a.daily), true)}
      <div className="pt-1.5 mt-1 border-t border-toss-border space-y-1">
        {mode === "day" && <>{line("오늘 기준", formatKRW(a.limit))}{line("− 오늘 쓴 돈", formatKRW(a.spent))}</>}
        {mode === "week" && <>{line(`× 이번 주 ${a.from}~${a.to}일`, `${a.days}일`)}{line("= 이번 주 기준", formatKRW(a.limit))}{line("− 이번 주 쓴 돈", formatKRW(a.spent))}</>}
        {mode === "month" && !past && <>{line(`× 오늘까지 (1~${a.to}일)`, `${a.days}일`)}{line("= 오늘까지 기준", formatKRW(a.limit))}{line("− 지금까지 쓴 돈", formatKRW(a.spent))}</>}
        {mode === "month" && past && <>{line("이 달 예산", formatKRW(a.limit))}{line("− 이 달에 쓴 돈", formatKRW(a.spent))}</>}
        {line("= 차이", diffText, true)}
      </div>
      <p className="text-xs text-toss-sub pt-1.5 leading-relaxed">
        {kind === "food" ? `${josa(foodCats || name, "을", "를")} 합쳐서 계산해요. ` : "🔁 정기 결제는 고정지출이라 빼고, ✉️ 경조사비도 빼요(이 달 저축은 그만큼 줄어요). 생필품처럼 한 번에 나가는 돈은 그날 쓴 돈으로 쳐요. "}
        {mode === "month" && !past ? `이번 달 예산은 ${formatKRW(a.monthBudget - a.monthSpent)} 남았어요.` : "덜 쓴 날이 있어도 하루 기준은 바뀌지 않아요."}
      </p>
    </div>
  );
}
