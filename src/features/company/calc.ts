// 🏢 회사에서 받을 돈 (v3.7.202 · 2027-01-02 태형: 통신비 7만원 · 식사비는 다음 달 10일쯤 따로 받아요)
// - 회사 돈 + 📚 자기계발비 중 회사 몫 + 🏢 회사 지원(통신비 등). 태형 것만 (회사가 태형에게 주는 돈이라)
// - 처음부터 지출에서 빠져 있는 돈이라, 받아도 부가 수입 · 예산 · 저축엔 안 더해요 (더하면 두 번 세요)
import { normalizeSpender } from "../../lib/categories";
import { dateInMonth, shiftMonth } from "../../lib/dates";
import { isHelped, isSupported, netCompanyShare } from "../../lib/support";
import type { Transaction } from "../../lib/types";

/** 이 달에 쓴 것부터 세요 (그 전엔 통신비 지원을 적는 칸이 없었어요) */
export const COMPANY_FROM = "2027-01";
/** 다음 달 며칠쯤 들어오는지 */
export const COMPANY_DAY = 10;
/** 지난 달을 몇 달 전까지 보여줄지 (실시간으로 받는 기록이 120일이라) */
const PAST_MONTHS = 3;

export type CompanyPart = "company" | "help" | "support";
export const COMPANY_PARTS: [CompanyPart, string][] = [["company", "회사 돈"], ["help", "회사 지원"], ["support", "자기계발비"]];
const PICK: Record<CompanyPart, (t: Transaction) => boolean> = { company: (t) => !!t.company, help: (t) => !t.company && isHelped(t), support: (t) => !t.company && isSupported(t) };
export const companyPick = (ym: string, part: CompanyPart) => (t: Transaction) =>
  String(t.date).slice(0, 7) === ym && normalizeSpender(t.spender) === "태형" && PICK[part](t);

export interface CompanyMonth {
  ym: string;
  parts: Record<CompanyPart, number>;
  total: number;
  /** 들어올 날짜 (다음 달 10일쯤) */
  due: string;
  /** 받은 날 (아직이면 "") */
  got: string;
  /** 그 달이 끝났는지 (이번 달은 아직 쌓이는 중) */
  ended: boolean;
}

/**
 * 달마다 회사에서 받을 돈 (최근 달부터 · 0원인 달은 빼요)
 * @param since 이 날짜부터의 기록을 다 받았어요 (그보다 앞에서 시작하는 달은 일부만 있을 수 있어서 빼요)
 */
export function companyMonths(txs: Transaction[], curYm: string, since: string, got: Record<string, string> = {}, refunds?: Map<string, number>): CompanyMonth[] {
  const out: CompanyMonth[] = [];
  for (let i = 0; i <= PAST_MONTHS; i++) {
    const ym = shiftMonth(curYm, -i);
    if (ym < COMPANY_FROM || (i > 0 && `${ym}-01` < since)) break;
    const sum = (part: CompanyPart) => txs.filter(companyPick(ym, part))
      .reduce((s, t) => s + (part === "company" ? Number(t.amount) || 0 : netCompanyShare(t, refunds)), 0);
    const parts = { company: sum("company"), help: sum("help"), support: sum("support") };
    const total = parts.company + parts.help + parts.support;
    if (total > 0) out.push({ ym, parts, total, due: dateInMonth(shiftMonth(ym, 1), COMPANY_DAY), got: got[ym] || "", ended: i > 0 });
  }
  return out;
}

/** 홈 한 줄: 아직 안 받은 지난 달 것 먼저, 없으면 이번 달에 쌓인 것 (둘 다 없으면 null) */
export function companyLine(months: CompanyMonth[]): { label: string; total: number } | null {
  const wait = months.filter((m) => m.ended && !m.got);
  const list = wait.length ? wait : months.filter((m) => !m.ended);
  if (!list.length) return null;
  return { label: `${[...list].reverse().map((m) => Number(m.ym.slice(5))).join(" · ")}월분`, total: list.reduce((s, m) => s + m.total, 0) };
}
