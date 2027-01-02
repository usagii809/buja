// 📱 아이폰 위젯(widget/buja-widget.js)은 앱 계산을 따로 베껴 써요. 같은 기록 · 예산이면 숫자가 같아야 해요 (v3.1.105)
// 위젯 파일에서 계산 부분(// ── 그리기 ── 앞)만 꺼내 돌려서 앱 computeSummary와 비교해요. 배포 전 npm test에서도 돌아요.
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { coinMonth, dayOf, normalizeCoin } from "../features/coin/calc";
import { computeSummary } from "../features/budget/calc";
import { applyCategoryConfig, asDefaultBudget, normalizeBudget, type CategoryConfig } from "./categories";
import { getPeriodInfo } from "./dates";
import { isHousehold, type Transaction } from "./types";

const src = readFileSync(new URL("../../widget/buja-widget.js", import.meta.url), "utf8");
const cut = src.indexOf("// ── 그리기 ──");
// Scriptable 전용 Color는 계산에 안 써서 빈 걸로
const summarize = new Function("Color", `${src.slice(0, cut)}\nreturn summarize;`)(class { static dynamic() { return {}; } }) as (input: unknown, now: Date) => {
  varBudget: number; spent: number; weekSpent: number; todaySpent: number; plannedSavings: number; projectedSavings: number;
};

const ym = "2026-12";
const T = (id: string, d: number, category: string, amount: number, extra: Partial<Transaction> = {}) =>
  ({ id, date: `${ym}-${String(d).padStart(2, "0")}`, yearMonth: ym, category, amount, memo: id, spender: "태형", createdBy: "u1", createdAt: d, ...extra }) as Transaction;

const cfg: CategoryConfig = {
  custom: [{ key: "c_hosp1", label: "병원비", group: "EXTRA", paced: false }, { key: "c_soc01", label: "사회생활", group: "EXTRA", paced: false }, { key: "c_sub01", label: "구독료", group: "LIVING", paced: false }],
  groups: [{ key: "EXTRA", label: "예비비" }], overrides: { livingReserve: { group: "EXTRA" } },
  reserveFrom: ["c_hosp1", "c_soc01"], noBudget: ["livingTelecom", "c_sub01"]
};
const def = { v29: true, income: 4000000, fixedLoan: 500000, fixedMaintenance: 200000, foodIngredients: 400000, foodDining: 300000, foodCafe: 100000, grp_LIVING: 500000, livingTransport: 150000, livingOther: 200000, grp_EXTRA: 100000 };
// v3.1 전에 저장한 그 달 예산 (항목은 다 있고 grp_ 없음)
const oldMonth = { v29: true, income: 4000000, fixedLoan: 500000, fixedMaintenance: 200000, fixedEvents: 0, foodIngredients: 450000, foodDining: 300000, foodCafe: 100000, livingTelecom: 0, livingTransport: 150000, livingOther: 200000, livingEvents: 0, livingReserve: 0, essentialConsumables: 0, essentialClothing: 0 };

const cases: { name: string; cfg: CategoryConfig; month: Record<string, number | boolean> | null; txs: Transaction[]; inflows?: number[] }[] = [
  { name: "묶음 예산 안 (교통비 넘침 · 예비비 8만)", cfg, month: null, txs: [T("a", 2, "foodIngredients", 152000), T("b", 3, "livingTransport", 180000), T("c", 4, "livingOther", 60000), T("d", 5, "livingTelecom", 12000), T("e", 6, "c_hosp1", 50000), T("f", 7, "c_soc01", 30000)] },
  { name: "묶음 넘침 · 경조사비 · 정기 결제 · 회사 돈 · 상품권 · 환불", cfg, month: { ...def, livingEvents: 300000, grp_LIVING: 400000 },
    txs: [T("b", 3, "livingTransport", 300000), T("c", 4, "livingOther", 250000), T("g", 8, "livingEvents", 500000), T("e", 6, "c_hosp1", 150000), T("r", 1, "livingTelecom", 27500, { auto: true }),
      T("s", 9, "c_sub01", 13500, { auto: true }), T("h", 10, "foodDining", 12000, { company: true }), T("i", 11, "foodCafe", 6000, { gift: true }), T("j", 12, "foodDining", 28000), T("k", 12, "foodDining", -8000)] },
  { name: "v3.1 전에 저장한 그 달 예산 (기본 예산의 묶음 예산이 안 새요)", cfg: {}, month: oldMonth, txs: [T("b", 3, "livingTransport", 180000), T("c", 4, "livingOther", 60000)] },
  { name: "묶음 예산 없이 (예전 방식)", cfg: {}, month: null, txs: [T("a", 2, "foodIngredients", 500000), T("b", 3, "livingOther", 10000)] },
  // 💵 들어온 돈 (v3.2.123): 가용 예산에 더하고, 넘친 만큼 먼저 메워요
  { name: "💵 부가 수입 · 예산 안", cfg, month: null, txs: [T("a", 2, "foodIngredients", 152000)], inflows: [500000, 300000] },
  // ✉️ 쓴 경조사비만큼 예산도 (v3.5.199)
  { name: "✉️ 경조사비 예산 없이 · 부가 수입 · 일부 환불", cfg, month: null, txs: [T("a", 2, "foodIngredients", 152000), T("g", 31, "livingEvents", 300000), T("h", 8, "livingEvents", 100000), T("r", 9, "livingEvents", -30000)], inflows: [500000] },
  { name: "✉️ 적어둔 경조사비 예산이 더 클 때", cfg, month: { ...def, livingEvents: 300000 }, txs: [T("g", 8, "livingEvents", 50000)] },
  { name: "✉️ 묶음 예산만 있고 세부 예산 없이", cfg: {}, month: { ...oldMonth, foodIngredients: 0, foodDining: 0, foodCafe: 0, livingTransport: 0, livingOther: 0, grp_LIVING: 500000 }, txs: [T("g", 8, "livingEvents", 50000)] },
  { name: "✉️ 예산을 하나도 안 정함", cfg: {}, month: { ...oldMonth, foodIngredients: 0, foodDining: 0, foodCafe: 0, livingTransport: 0, livingOther: 0 }, txs: [T("g", 8, "livingEvents", 50000)] },
  { name: "✉️ 경조사비 환불만", cfg, month: null, txs: [T("g", 8, "livingEvents", -50000)] },
  { name: "💵 부가 수입 · 넘친 만큼 메우기", cfg, month: { ...def, grp_LIVING: 400000 }, txs: [T("b", 3, "livingTransport", 600000), T("c", 4, "foodDining", 500000)], inflows: [200000] }
];

describe("📱 위젯 ↔ 앱 같은 숫자", () => {
  afterEach(() => applyCategoryConfig({}));
  // ✉️ 경조사비가 지출에 들어가기 전(12월) · 뒤(1월) 둘 다 (v3.2.191)
  for (const ym of ["2026-12", "2027-01"]) for (const c0 of cases) it(`${ym} · ${c0.name}`, () => {
    const now = ym === "2026-12" ? new Date(2026, 11, 15, 12) : new Date(2027, 0, 15, 12);
    const c = { ...c0, txs: c0.txs.map((t) => ({ ...t, date: t.date.replace("2026-12", ym), yearMonth: ym })) };
    applyCategoryConfig(c.cfg);
    const base = c.name.includes("예전 방식") ? { ...def, grp_LIVING: 0, grp_EXTRA: 0 } : def;
    const dflt = asDefaultBudget(normalizeBudget(base));
    const budget = c.month ? { ...dflt, ...normalizeBudget(c.month) } : dflt;
    const inflows = (c.inflows || []).map((amount, i) => ({ id: `in${i}`, date: `${ym}-10`, yearMonth: ym, amount, who: "태형" }));
    const app = computeSummary(budget, c.txs.filter(isHousehold), getPeriodInfo(ym, now), 0, inflows.reduce((s, x) => s + x.amount, 0));
    const w = summarize({ defaultBudget: base, monthBudget: c.month, catConfig: c.cfg, txs: c.txs, goals: [], rules: [], inflows }, now);
    expect({ 예산: w.varBudget, 쓴돈: w.spent, 계획저축: w.plannedSavings, 예상저축: w.projectedSavings })
      .toEqual({ 예산: app.paceBudget, 쓴돈: app.paceSpent, 계획저축: app.plannedSavings, 예상저축: app.projectedSavings });
  });
  // ₿ 비트코인도 고정지출 (v3.7.204): 위젯은 저장된 문서를 그대로 읽고 앱은 normalizeCoin을 거쳐요
  const base = { date: "2027-01-01", won: 1000000, qty: 0.02 }, one = { amount: 20000, time: "14:30", base, from: "2027-01-02" };
  const day = dayOf(5e7, 20000);
  const coins: [string, unknown][] = [
    ["없음", null], ["그냥", one], ["쌓은 날 · 금액 바꿈", { ...one, amount: 5000, days: { "2027-01-02": day, "2027-01-03": day } }],
    ["멈춤", { ...one, until: "2027-01-10", days: { "2027-01-02": day } }], ["다시 시작 · 맞춤", { ...one, from: "2027-01-11", base: { ...base, date: "2027-01-13" }, days: { "2027-01-02": day } }],
    ["처음 시작", { ...one, base: { date: "2027-01-10", won: 50000, qty: 0.001 }, from: "2027-01-11" }],
    ["맞춰서 커진 금액", { ...one, base: { date: "2027-01-20", won: 90000, qty: 0.002 }, from: "2027-01-18", days: { "2027-01-18": day, "2027-01-19": day, "2027-01-20": day } }],
    ["칸이 이상함", { ...one, from: undefined, until: "x", days: { "2027-01-05": { p: 0, w: 1, q: 1 }, bad: day } }], ["금액 없음", { ...one, amount: 0 }], ["맞춘 금액 없음", { amount: 20000, time: "14:30" }]
  ];
  for (const [name, coin] of coins) it(`₿ 비트코인 · ${name}`, () => {
    applyCategoryConfig(cfg);
    for (const now of [new Date(2026, 11, 15, 12), new Date(2027, 0, 15, 12), new Date(2027, 1, 15, 12)]) {
      const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
      const app = computeSummary(asDefaultBudget(normalizeBudget(def)), [], getPeriodInfo(ym, now), 0, 0, coinMonth(normalizeCoin(coin), ym).won);
      const w = summarize({ defaultBudget: def, monthBudget: null, catConfig: cfg, txs: [], goals: [], rules: [], inflows: [], coin }, now);
      expect([ym, w.plannedSavings, w.projectedSavings, w.varBudget]).toEqual([ym, app.plannedSavings, app.projectedSavings, app.paceBudget]);
    }
  });
  it("✉️ 이번 주 지출: 두 달에 걸친 주는 기록한 달 기준 (12월 경조사비는 빼고 1월 것은 넣고)", () => {
    const at = (date: string, category: string, amount: number) => ({ ...T(date, 1, category, amount), date, yearMonth: date.slice(0, 7) });
    const w = summarize({ defaultBudget: def, monthBudget: null, catConfig: {}, goals: [], rules: [], inflows: [],
      prevTxs: [at("2026-12-30", "livingEvents", 100000), at("2026-12-31", "foodDining", 10000)],
      txs: [at("2027-01-01", "livingEvents", 50000), at("2027-01-01", "foodCafe", 3000)] }, new Date(2027, 0, 1, 12));
    expect([w.weekSpent, w.todaySpent, w.spent]).toEqual([63000, 53000, 53000]);
  });
});
