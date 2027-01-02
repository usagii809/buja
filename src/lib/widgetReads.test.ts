// 📱 위젯 읽기 줄이기 (v3.2.154): 가짜 Firestore REST 서버로 loadData를 돌려서
// 1) 무엇이 바뀌어도 새로 전부 읽은 것과 같은 기록인지  2) 읽는 양이 정말 적은지 확인해요
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";

const src = readFileSync(new URL("../../widget/buja-widget.js", import.meta.url), "utf8");
const calc = src.slice(0, src.indexOf("// ── 그리기 ──"));

type Doc = Record<string, unknown>;
type Data = { at: number; fullAt: number; txs: Doc[]; settings: Doc };
const MIN = 60_000, HOUR = 60 * MIN;
const NOW = new Date(2026, 11, 24, 12).getTime();

let db: Map<string, Doc>;
let files: Map<string, string>;
let reads: number;
let logins: number;
let fail: (what: string) => boolean;
let email: string;

const enc = (v: unknown): unknown =>
  typeof v === "number" ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v })
    : typeof v === "string" ? { stringValue: v } : typeof v === "boolean" ? { booleanValue: v } : v === null ? { nullValue: null }
      : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } } : { mapValue: { fields: encFields(v as Doc) } };
const encFields = (d: Doc) => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, enc(v)]));
const inCol = (col: string) => [...db].filter(([p]) => p.startsWith(`${col}/`));
const asDoc = ([p, d]: [string, Doc]) => ({ name: `projects/x/documents/${p}`, fields: encFields(d) });

class FakeRequest {
  method = "GET"; headers = {}; body = "";
  constructor(public url: string) {}
  async loadJSON(): Promise<unknown> {
    if (this.url.includes("signInWithPassword")) { logins++; return { idToken: "t", localId: "u1" }; }
    const path = this.url.split("/ledgers/shared_household")[1];
    if (fail(path + this.body)) return { error: { code: 503, message: "unavailable" } };
    type Q = { from: { collectionId: string }[]; where?: { fieldFilter: { field: { fieldPath: string }; op: string; value: Record<string, string> } }; orderBy?: unknown[]; limit?: number };
    const run = (q: Q) => {
      let list = inCol(q.from[0].collectionId);
      const f = q.where?.fieldFilter;
      if (f) list = list.filter(([, d]) => {
        const v = d[f.field.fieldPath];
        return f.op === "EQUAL" ? v === f.value.stringValue : typeof v === "number" && v >= Number(f.value.integerValue);
      });
      if (q.orderBy) list.sort((a, b) => String(a[1].date).localeCompare(String(b[1].date)));
      return q.limit ? list.slice(0, q.limit) : list;
    };
    if (path === ":runQuery") {
      const list = run(JSON.parse(this.body).structuredQuery);
      reads += list.length || 1; // 결과가 없어도 1번
      return list.length ? list.map((x) => ({ document: asDoc(x) })) : [{ readTime: "" }];
    }
    if (path === ":runAggregationQuery") {
      const n = run(JSON.parse(this.body).structuredAggregationQuery.structuredQuery).length;
      reads += Math.max(1, Math.ceil(n / 1000));
      return [{ result: { aggregateFields: { n: { integerValue: String(n) } } } }];
    }
    const [col, query] = path.slice(1).split("?");
    if (query) { const list = inCol(col); reads += list.length || 1; return { documents: list.map(asDoc) }; }
    reads++;
    const d = db.get(col);
    return d ? asDoc([col, d]) : { error: { code: 404, message: "not found" } };
  }
}
const FileManager = { local: () => ({
  cacheDirectory: () => "/c", joinPath: (a: string, b: string) => `${a}/${b}`,
  fileExists: (p: string) => files.has(p), readString: (p: string) => files.get(p), writeString: (p: string, s: string) => { files.set(p, s); }
}) };
const Keychain = { get: () => email, contains: () => true };
const { loadData, summaryInput, summarize } = new Function("Color", "Request", "FileManager", "Keychain", `${calc}\nreturn { loadData, summaryInput, summarize };`)(
  class { static dynamic() { return {}; } }, FakeRequest, FileManager, Keychain
) as { loadData: (now: Date, fresh?: boolean) => Promise<Data>; summaryInput: (d: Data) => unknown; summarize: (x: unknown, now: Date) => unknown };

let seq = 0;
const tx = (id: string, date: string, amount: number, extra: Doc = {}) =>
  db.set(`transactions/${id}`, { date, yearMonth: date.slice(0, 7), category: "foodDining", spender: "태형", amount, memo: id, createdBy: "u1", createdAt: NOW - 5 * 24 * HOUR + seq++, ...extra });
const sorted = (d: Data) => [...d.txs].sort((a, b) => String(a.id).localeCompare(String(b.id)));
/** 읽은 수와 함께 */
const load = async (ms: number, fresh = false) => { reads = 0; const d = await loadData(new Date(ms), fresh); return { d, reads }; };
/** 저장해둔 걸 안 쓰고 전부 새로 읽은 것과 같은지 (비교용이라 저장 파일은 그대로 둬요) */
async function same(d: Data, ms: number) {
  const keep = new Map(files);
  const full = await loadData(new Date(ms), true);
  files = keep;
  expect(sorted(d)).toEqual(sorted(full));
  const show = (x: Data) => JSON.parse(JSON.stringify(summarize(summaryInput(x), new Date(ms))));
  expect(show(d)).toEqual(show(full));
}

beforeEach(() => {
  db = new Map(); files = new Map(); logins = 0; fail = () => false; email = "a@b.c";
  for (let i = 0; i < 150; i++) {
    tx(`n${i}`, `2026-11-${String(1 + (i % 30)).padStart(2, "0")}`, 1000 + i);
    tx(`d${i}`, `2026-12-${String(1 + (i % 24)).padStart(2, "0")}`, 2000 + i);
  }
  db.set("config/defaultBudget", { income: 4000000, foodDining: 300000, v29: true });
  db.set("config/coin", { amount: 10000, time: "14:30", base: { date: "2026-12-20", won: 500000, qty: 0.01 }, from: "2026-12-21", days: {} });
  db.set("profiles/u1", { name: "태형" });
  for (let i = 0; i < 8; i++) db.set(`recurring/r${i}`, { amount: 10000, day: 25, postedMonths: [] });
  for (let i = 0; i < 3; i++) db.set(`goals/g${i}`, { name: `목표${i}`, target: 100, saved: 10, createdAt: i });
});

describe("📱 위젯 읽기 줄이기", () => {
  it("처음엔 전부, 5분 안엔 0번, 그 뒤로는 바뀐 것만", async () => {
    const a = await load(NOW);
    expect(a.reads).toBeGreaterThan(300);
    const b = await load(NOW + 4 * MIN);
    expect([b.reads, logins]).toEqual([0, 1]);
    const c = await load(NOW + 15 * MIN);
    expect(c.reads).toBe(4);
    await same(c.d, NOW + 15 * MIN);
  });

  it("새 기록 · 고치기 · 지우기 · 다른 달로 옮기기 · 되살리기", async () => {
    let t = NOW;
    await load(t);
    const step = async (max: number) => { t += 15 * MIN; const r = await load(t); expect(r.reads).toBeLessThanOrEqual(max); await same(r.d, t); };
    tx("new", "2026-12-24", 9900, { createdAt: t + MIN }); await step(30);
    tx("d3", "2026-12-04", 777, { updatedAt: t + MIN }); await step(30);
    const gone = db.get("transactions/d5")!;
    db.delete("transactions/d5"); await step(180); // 지운 달만 다시 (지난달은 안 읽어요)
    db.set("transactions/d5", gone); await step(180);
    tx("d7", "2026-08-08", 1, { updatedAt: t + MIN }); await step(30);
    tx("n9", "2026-12-08", 5000, { updatedAt: t + MIN }); await step(30);
    // 하나 지우고 하나 새로 적어서 건수가 같아도
    db.delete("transactions/n1"); tx("swap", "2026-11-30", 3, { createdAt: t + MIN }); await step(180);
  });

  it("정기 결제가 남겨지면 규칙도 바로 다시 읽어요 (두 번 세지 않게)", async () => {
    await load(NOW);
    db.set("recurring/r0", { amount: 10000, day: 24, postedMonths: ["2026-12"] });
    tx("rec_r0_2026-12", "2026-12-24", 10000, { auto: true, createdAt: NOW + MIN });
    const r = await load(NOW + 15 * MIN);
    await same(r.d, NOW + 15 * MIN);
  });

  it("예산만 바꾸면 30분 안에 · 하루 지나면 · 달이 바뀌면 · 직접 실행하면 전부 새로", async () => {
    await load(NOW);
    db.set("config/defaultBudget", { income: 1, v29: true });
    const r = await load(NOW + 30 * MIN);
    expect(r.reads).toBeLessThan(30);
    await same(r.d, NOW + 30 * MIN);
    expect((await load(NOW + 31 * MIN, true)).reads).toBeGreaterThan(300);
    expect((await load(NOW + 25 * HOUR)).reads).toBeGreaterThan(300);
    const jan = new Date(2027, 0, 1, 0, 1).getTime();
    await load(jan - 2 * MIN);
    await same((await load(jan)).d, jan);
  });

  it("못 읽은 게 있으면 저장하지 않고, 다른 계정이면 저장해둔 걸 안 써요", async () => {
    fail = (w) => w.includes("2026-11"); // 지난달만 못 읽음
    expect((await load(NOW)).d.txs.length).toBe(150);
    expect(files.size).toBe(0);
    fail = () => false;
    await load(NOW);
    fail = (w) => w.includes("Aggregation"); // 건수를 못 세면 예전처럼 전부
    await same((await load(NOW + 15 * MIN)).d, NOW + 15 * MIN);
    fail = () => false; email = "x@y.z";
    expect((await load(NOW + 16 * MIN)).reads).toBeGreaterThan(300);
  });

  it("하루 동안 (15분마다 · 기록 10번 · 지우기 1번)", async () => {
    let total = 0;
    for (let i = 0; i < 96; i++) {
      const t = NOW + i * 15 * MIN;
      if (i % 9 === 4) tx(`x${i}`, "2026-12-24", 100 + i, { createdAt: t - MIN });
      if (i === 50) db.delete("transactions/d1");
      const r = await load(t); total += r.reads;
      if (i % 12 === 0) await same(r.d, t);
    }
    console.log("위젯 하나 하루 읽기:", total, "(예전 약", 96 * 316, ")");
    expect(total).toBeLessThan(2500);
  });
});
