// 📮 주간 · 월간 보고서 · 💳 전체 쓴 돈 · 예약 알림 (v3.2.169)
import { afterEach, describe, expect, it, vi } from "vitest";
import { computeSummary, extraPick, extraSpentOf, totalSpentOf } from "../features/budget/calc";
import { totalParts } from "../features/budget/TotalSheet";
import { briefPick, briefPushes, lastWeekKey, mondayOf, monthBrief, parseBriefId, weekBrief, type BriefSource } from "../features/brief/calc";
import { ZERO_BUDGET, type Budget } from "./categories";
import { getPeriodInfo } from "./dates";
import type { Transaction } from "./types";
// @ts-expect-error 타입 없는 Worker 파일
import worker from "../../worker/push-worker.js";

let n = 0;
const tx = (date: string, category: string, amount: number, extra: Partial<Transaction> = {}): Transaction =>
  ({ id: `t${n++}`, date, yearMonth: date.slice(0, 7), category, amount, spender: "공동", ...extra }) as Transaction;
const budget: Budget = { ...ZERO_BUDGET, income: 5000000, fixedLoan: 1000000, fixedMaintenance: 200000, foodDining: 310000, foodIngredients: 310000, livingOther: 310000 };
const src = (txs: Transaction[], o: Partial<BriefSource> = {}): BriefSource =>
  ({ txs, budgetOfMonth: () => budget, extraOf: () => 0, inflowOf: () => 0, pendingOf: () => 0, firstRecord: "2026-11-01", ...o });

describe("💳 전체 지출", () => {
  it("회사 돈 · 상품권 · 자기계발 지원도 더해요 (내 부담은 항목에만)", () => {
    const e = extraSpentOf([tx("2026-12-01", "foodDining", 12000, { company: true }), tx("2026-12-02", "livingOther", 30000, { gift: true }),
      tx("2026-12-03", "livingOther", 30000, { fullPrice: 100000 }), tx("2026-12-04", "foodDining", 5000)]);
    expect([e.company, e.gift, e.support, e.total]).toEqual([12000, 30000, 70000, 112000]);
    const s = computeSummary(budget, [], getPeriodInfo("2026-12", new Date(2026, 11, 27)));
    expect(totalParts(budget, s, e).reduce((a, p) => a + p.spent, 0)).toBe(totalSpentOf(s) + e.total);
  });
  it("조각을 다 더하면 전체 (대출금 · 관리비 · 정기 결제 · 경조사비 · 아직 안 나간 정기 결제까지)", () => {
    const txs = [tx("2026-12-03", "foodDining", 50000), tx("2026-12-04", "livingEvents", 100000), tx("2026-12-05", "livingTelecom", 30000, { auto: true }), tx("2026-12-06", "livingOther", -5000)];
    const s = computeSummary(budget, txs, getPeriodInfo("2026-12", new Date(2026, 11, 27)), 20000);
    const parts = totalParts(budget, s);
    expect(totalSpentOf(s)).toBe(1395000);
    expect(parts.reduce((t, c) => t + c.spent, 0)).toBe(1395000);
    expect(parts.filter((c) => c.group === "FIXED").map((c) => [c.label, c.spent])).toEqual([["대출금", 1000000], ["관리비", 200000], ["정기 결제", 50000]]);
  });
});

describe("📊 항목별 예산의 옅은 막대", () => {
  it("그 항목의 회사 돈 · 상품권 · 자기계발비만 · 이번 주면 그 날짜만", () => {
    const list = [tx("2026-12-01", "foodDining", 12000, { company: true }), tx("2026-12-22", "foodDining", 30000, { gift: true }),
      tx("2026-12-22", "foodDining", 5000), tx("2026-12-22", "livingOther", 7000, { gift: true }), tx("2026-12-23", "foodDining", 3000, { fullPrice: 10000 })];
    expect(extraSpentOf(list.filter(extraPick("foodDining")))).toEqual({ company: 12000, gift: 30000, support: 7000, help: 0, total: 49000 });
    expect(extraSpentOf(list.filter(extraPick("foodDining", { from: 21, to: 27 }))).total).toBe(37000);
  });
});

describe("📮 주간 보고서", () => {
  it("월요일 찾기 · 지난주", () => {
    expect(mondayOf("2026-12-27")).toBe("2026-12-21");
    expect(mondayOf("2026-12-28")).toBe("2026-12-28");
    expect(lastWeekKey("2026-12-28")).toBe("2026-12-21");
  });
  it("숫자: 기준 = 하루 기준 × 7 · 정기 결제와 (12월까지) 경조사비는 빼요", () => {
    const b = weekBrief("2026-12-21", src([
      tx("2026-12-20", "foodDining", 999), tx("2026-12-21", "foodDining", 100000), tx("2026-12-27", "foodIngredients", 40000), tx("2026-12-28", "foodDining", 999),
      tx("2026-12-23", "livingEvents", 100000), tx("2026-12-24", "livingTelecom", 30000, { auto: true })]));
    expect([b.total, b.base, b.diff, b.outside]).toEqual([140000, 210000, 70000, 100000]);
    expect(b.range).toBe("12월 21~27일");
    expect(b.top.map((r) => [r.key, r.amount])).toEqual([["foodDining", 100000], ["foodIngredients", 40000]]);
    expect(b.push).toEqual({ title: "📮 지난주 보고 · 140,000원", body: "기준보다 70,000원 덜 쓰셨어요. 외식 · 배달이 100,000원으로 가장 컸어요." });
  });
  it("전주보다 많이 는 항목 · 남은 날 하루", () => {
    const b = weekBrief("2026-12-14", src([tx("2026-12-08", "foodDining", 30000), tx("2026-12-08", "foodIngredients", 60000),
      ...[14, 15, 16].map((d) => tx(`2026-12-${d}`, "foodDining", 30000)), ...[17, 18].map((d) => tx(`2026-12-${d}`, "foodIngredients", 30000))]));
    expect(b.lines).toEqual(["아주 알뜰하게 쓰셨어요.", "다만 외식 · 배달이 전주보다 60,000원 늘었어요.", "12월 지출 예산은 690,000원 남아서, 남은 11일은 하루 62,700원 안쪽이면 맞출 수 있어요."]);
  });
  it("한 건이 크면 그걸 말해요 (환불한 결제는 빼고)", () => {
    const big = tx("2026-12-15", "livingOther", 90000, { memo: "다이소" });
    expect(weekBrief("2026-12-14", src([big, tx("2026-12-16", "foodDining", 20000)])).lines[1]).toBe("다이소 90,000원 한 건이 가장 컸어요.");
    expect(weekBrief("2026-12-14", src([big, tx("2026-12-15", "livingOther", -90000, { refundOf: big.id }), tx("2026-12-16", "foodDining", 60000), tx("2026-12-16", "foodIngredients", 90000)])).lines.join()).not.toContain("다이소");
  });
  it("두 달에 걸친 주는 날마다 그 달 기준", () => {
    const b = weekBrief("2026-12-28", src([], { budgetOfMonth: (ym) => (ym === "2026-12" ? budget : { ...budget, livingOther: 0 }) }));
    expect(b.base).toBe(30000 * 4 + 20000 * 3);
    expect(b.range).toBe("12월 28일 ~ 1월 3일");
    expect(b.lines[0]).toBe("적어두신 지출이 없어요. 빠진 게 있으면 지금 적어주세요.");
  });
  it("✉️ 1월부터 경조사비도 지출에: 두 달에 걸친 주는 기록한 달 기준", () => {
    const list = [tx("2026-12-30", "livingEvents", 100000), tx("2027-01-02", "livingEvents", 50000), tx("2027-01-02", "foodDining", 20000)];
    const b = weekBrief("2026-12-28", src(list));
    expect([b.total, b.outside]).toEqual([70000, 100000]);
    expect(b.top.map((r) => [r.key, r.amount])).toEqual([["livingEvents", 50000], ["foodDining", 20000]]);
    // 누르면 나오는 내역도 숫자와 같게
    const total = (...a: [string?, boolean?]) => list.filter(briefPick(b, ...a)).reduce((s, t) => s + t.amount, 0);
    expect([total(), total("livingEvents"), total("livingEvents", true)]).toEqual([70000, 50000, 100000]);
    const jan = weekBrief("2027-01-04", src([tx("2027-01-05", "livingEvents", 100000)]));
    // 평소 기준 21만 + 쓴 경조사비 10만
    expect([jan.total, jan.outside, jan.base, jan.diff]).toEqual([100000, 0, 310000, 210000]);
  });
  it("✉️ 쓴 경조사비만큼 예산도 늘어요: 기준 · 말투 · 남은 돈 · 월간 (v3.5.199)", () => {
    const list = [tx("2027-01-05", "foodDining", 100000), tx("2027-01-06", "livingEvents", 300000), tx("2027-01-31", "livingEvents", 200000)];
    const w = weekBrief("2027-01-04", src(list));
    expect([w.total, w.base, w.diff]).toEqual([400000, 510000, 110000]);
    expect(w.lines[0]).toBe("아주 알뜰하게 쓰셨어요."); // 11만 ÷ 평소 기준 21만
    // 93만 − 10만 = 83만 · 남은 21일 (1/31로 미리 적은 20만은 나눠 쓸 돈이 아니에요)
    expect(w.lines.join()).toContain("830,000원 남아서, 남은 21일은 하루 39,500원");
    // 경조사비가 없을 때와 더/덜 쓴 금액이 같아요
    expect(w.diff).toBe(weekBrief("2027-01-04", src(list.slice(0, 1))).diff);
    const last = weekBrief("2027-01-25", src(list));
    expect(last.lines.join()).toContain("1월 지출 예산은 830,000원 남기고 마치셨어요.");
    const m = monthBrief("2027-01", src(list));
    expect([m.base, m.spent, m.diff]).toEqual([1430000, 600000, 830000]);
    expect(m.lines.join()).not.toContain("경조사비는 예산을");
    // 경조사비 예산만 적은 달: 딱 맞게 쓴 걸 '훨씬 알뜰하게'라고 안 해요
    const only = src([tx("2027-01-06", "livingEvents", 200000)], { budgetOfMonth: () => ({ ...ZERO_BUDGET, livingEvents: 200000 }) });
    expect([weekBrief("2027-01-04", only), monthBrief("2027-01", only)].map((b) => [b.base, b.diff, b.lines[0]])).toEqual([[200000, 0, "전체로는 잘 지키셨어요."], [200000, 0, "지출 예산을 잘 지키셨어요."]]);
    expect(m.lines.join()).toContain("저축은 계획보다 830,000원 더 하셨어요");
  });
  it("✉️ 전주와 견줄 땐 같은 기준으로 (12월에 뺀 경조사비 때문에 늘었다고 하지 않아요)", () => {
    const food = (d: string) => [1, 2, 3].map((i) => tx(d, "foodDining", 20000 + i));
    const list = [tx("2026-12-29", "livingEvents", 50000), ...food("2026-12-30"), ...food("2027-01-05"), tx("2027-01-06", "livingEvents", 45000)];
    expect(weekBrief("2027-01-04", src(list)).lines.join()).not.toContain("전주보다");
    const later = [...food("2027-01-05"), ...food("2027-01-12"), tx("2027-01-13", "livingEvents", 45000)];
    expect(weekBrief("2027-01-11", src(later)).lines.join()).toContain("경조사비가 전주보다 45,000원 늘었어요");
  });
  it("예산을 넘은 달 · 달의 마지막 날로 끝난 주", () => {
    expect(weekBrief("2026-12-21", src([tx("2026-12-02", "foodDining", 1000000), tx("2026-12-22", "foodDining", 10000)])).lines.at(-1)).toBe("12월 지출 예산은 이미 80,000원 넘었어요. 남은 4일은 꼭 필요한 것만 쓰시는 게 좋겠어요.");
    expect(weekBrief("2027-01-25", src([tx("2027-01-26", "foodDining", 30000)])).lines.at(-1)).toBe("1월 지출 예산은 900,000원 남기고 마치셨어요.");
  });
  it("예산이 없어도 이상한 숫자가 안 나와요", () => {
    const b = weekBrief("2026-12-21", src([tx("2026-12-22", "foodDining", 10000)], { budgetOfMonth: () => ({ ...ZERO_BUDGET }) }));
    expect(b.base).toBe(0);
    expect(JSON.stringify(b)).not.toMatch(/NaN|undefined|Infinity/);
  });
});

describe("📮 월간 보고서", () => {
  const txs = [tx("2026-12-03", "foodDining", 400000), tx("2026-12-04", "livingEvents", 100000), tx("2026-12-05", "livingTelecom", 30000, { auto: true })];
  it("월간 전체 지출엔 가계부 밖에서 지출도", () => {
    const a = monthBrief("2026-12", src([])), b = monthBrief("2026-12", src([], { extraOf: () => 112000 }));
    expect([b.total - a.total, b.spent, b.saved]).toEqual([112000, a.spent, a.saved]);
  });
  it("전체 지출 = 끝난 달 화면의 전체 · 모은 돈 = 성적표와 같음", () => {
    const b = monthBrief("2026-12", src(txs));
    const s = computeSummary(budget, txs, getPeriodInfo("2026-12", new Date(2027, 0, 1)));
    expect([b.total, b.saved]).toEqual([totalSpentOf(s), s.projectedSavings]);
    expect([b.base, b.spent, b.diff]).toEqual([930000, 400000, 530000]);
    expect(b.lines.at(-1)).toBe("외식 · 배달은 예산을 90,000원 넘었어요. 다음 달엔 줄이거나 예산을 다시 잡아보세요.");
  });
  it("미리 만들 땐 아직 안 나간 정기 결제까지", () => {
    const a = monthBrief("2026-12", src(txs)), b = monthBrief("2026-12", src(txs, { pendingOf: () => 50000 }));
    expect([b.total - a.total, a.saved! - b.saved!]).toEqual([50000, 50000]);
  });
  it("앞 달을 중간부터 적었으면 비교 안 해요", () => {
    const more = [...txs, tx("2026-11-25", "foodDining", 100000)];
    expect(monthBrief("2026-12", src(more, { firstRecord: "2026-11-22" })).lines.join()).not.toContain("11월");
    expect(monthBrief("2026-12", src(more)).lines.join()).toContain("다만 외식 · 배달이 11월보다 300,000원 늘었어요.");
  });
});

describe("📮 눌러서 나오는 내역 · 알림 주소", () => {
  it("큰 숫자 = 고른 기록 합계", () => {
    const list = [tx("2026-12-21", "foodDining", 100000), tx("2026-12-22", "foodDining", 5000, { company: true }), tx("2026-12-23", "livingEvents", 7000), tx("2026-12-24", "livingTelecom", 3000, { auto: true })];
    const b = weekBrief("2026-12-21", src(list.filter((t) => !t.company)));
    expect(list.filter(briefPick(b)).reduce((s, t) => s + t.amount, 0)).toBe(b.total);
    expect(list.filter(briefPick(b, "livingEvents", true)).map((t) => t.amount)).toEqual([7000]);
    expect(list.filter(briefPick(b, "livingEvents"))).toEqual([]);
  });
  it("주소 읽기: 이상한 값 · 너무 오래된 것은 지난주 · 지난달로", () => {
    expect(parseBriefId("week-2026-12-21", "2026-12-28")).toEqual({ kind: "week", key: "2026-12-21" });
    expect(parseBriefId("week-2026-12-22", "2026-12-28")).toEqual({ kind: "week", key: "2026-12-21" });
    expect(parseBriefId("week-2026-01-05", "2026-12-28")).toEqual({ kind: "week", key: "2026-12-21" });
    expect(parseBriefId("month-2026-12", "2027-01-01")).toEqual({ kind: "month", key: "2026-12" });
    expect(parseBriefId("<script>", "2027-01-01")).toBeNull();
  });
  it("미리 올리는 문구 4개", () => {
    expect(briefPushes("2026-12-28", src([])).map((b) => b.id)).toEqual(["week-2026-12-21", "week-2026-12-28", "month-2026-11", "month-2026-12"]);
  });
});

describe("⏰ Worker 예약 발송", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("한국 월요일 = 지난주 · 1일 = 지난달 · 겹치면 둘 다", async () => {
    const due = async (iso: string) => {
      const ids: string[] = [];
      const REPORTS = { get: async (k: string) => (k === "state" ? { briefs: {}, subs: [] } : null), put: async (k: string) => { ids.push(k.replace("sent:", "")); } };
      let job: Promise<unknown> = Promise.resolve();
      await worker.scheduled({ scheduledTime: Date.parse(iso) }, { REPORTS }, { waitUntil: (p: Promise<unknown>) => { job = p; } });
      await job;
      return ids;
    };
    expect(await due("2026-12-27T23:30:00Z")).toEqual(["week-2026-12-21"]);
    expect(await due("2026-12-31T23:30:00Z")).toEqual(["month-2026-12"]);
    expect(await due("2027-01-31T23:30:00Z")).toEqual(["week-2027-01-25", "month-2027-01"]);
    expect(await due("2026-12-28T23:30:00Z")).toEqual([]);
  });
  it("올리고 → 월요일 아침에 끈 기기 빼고 한 번만 보내요", async () => {
    const { subtle } = crypto;
    const b64 = (b: ArrayBuffer) => Buffer.from(b).toString("base64url");
    const dev = await subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
    const vap = await subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    const pub = b64(await subtle.exportKey("raw", dev.publicKey));
    const sub = (id: string, mute: string[]) => ({ name: `x/${id}`, fields: { uid: { stringValue: id }, endpoint: { stringValue: `https://push.test/${id}` }, p256dh: { stringValue: pub }, auth: { stringValue: b64(new Uint8Array(16).buffer) }, mute: { arrayValue: { values: mute.map((m) => ({ stringValue: m })) } } } });
    const sent: string[] = [];
    vi.stubGlobal("fetch", async (u: string) => {
      if (String(u).startsWith("https://firestore")) return new Response(JSON.stringify({ documents: [sub("a", []), sub("b", ["report"]), sub("c", ["record"])] }));
      sent.push(String(u)); return new Response(null, { status: 201 });
    });
    const kv = new Map<string, string>();
    const env = {
      FIREBASE_PROJECT_ID: "p", VAPID_SUBJECT: "mailto:a@b.c", VAPID_PUBLIC: b64(await subtle.exportKey("raw", vap.publicKey)), VAPID_PRIVATE: (await subtle.exportKey("jwk", vap.privateKey)).d,
      REPORTS: { put: async (k: string, v: string) => { kv.set(k, v); }, get: async (k: string, t?: string) => (kv.has(k) ? (t === "json" ? JSON.parse(kv.get(k)!) : kv.get(k)) : null) }
    };
    const post = (e: object) => worker.fetch(new Request("https://w.test/report", { method: "POST", headers: { Origin: "https://usagii809.github.io", Authorization: "Bearer t" }, body: JSON.stringify({ briefs: [...briefPushes("2026-12-27", src([])), { id: "../x", title: "이상한 것" }] }) }), e);
    const res = await post(env);
    expect([res.status, await res.json()]).toEqual([200, { saved: 4, devices: 3 }]);
    expect((await post({ ...env, REPORTS: undefined })).status).toBe(501);
    const run = async (iso: string) => { const jobs: Promise<unknown>[] = []; await worker.scheduled({ scheduledTime: Date.parse(iso) }, env, { waitUntil: (p: Promise<unknown>) => jobs.push(p) }); await Promise.all(jobs); };
    await run("2026-12-28T23:30:00Z");
    expect(sent).toEqual([]);
    await run("2026-12-27T23:30:00Z");
    await run("2026-12-27T23:30:00Z");
    expect(sent.sort()).toEqual(["https://push.test/a", "https://push.test/c"]);
  });
});
