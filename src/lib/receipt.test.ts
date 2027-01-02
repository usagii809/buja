import { afterEach, describe, expect, it, vi } from "vitest";
import { cardFor, receiptFill, validDay, type ReceiptReply } from "../features/receipt/fill";
import type { PayCard, Transaction } from "./types";
// @ts-expect-error Worker는 대시보드에 붙여넣는 js 파일이라 타입이 없어요
import worker from "../../worker/push-worker.js";

const card = (id: string, name: string, owner: "태형" | "경은", kind?: string) => ({ id, name, owner, kind, fee: 0, feeMonth: 0, feeDay: 0, monthlyGoal: 0, yearlyGoal: 0 }) as PayCard;
const CARDS = [card("a", "신한 Discount Plan+", "태형", "shinhan-discount-plan-plus"), card("b", "삼성 THE 1", "태형", "samsung-the1"), card("c", "& MILEAGE PLATINUM", "경은", "samsung-mileage-platinum")];
const reply = (o: Partial<ReceiptReply> = {}): ReceiptReply => ({ readable: true, canceled: false, date: "2027-01-02", place: "오징어참치", items: "활어모듬회(중) 포장", total: 28000, category: "foodDining", issuer: "삼성", ...o });
const tx = (memo: string, category: string, createdAt = 1, amount = 1000) => ({ id: memo + createdAt, memo, category, amount, createdAt, date: "2026-12-20" }) as Transaction;
const fill = (r: ReceiptReply, history: Transaction[] = [], owner = "태형") => receiptFill(r, { today: "2027-01-02", history, cards: CARDS, owner, categories: ["foodIngredients", "foodDining", "foodCafe", "livingOther"] });

describe("📷 영수증 → 지출 창", () => {
  it("읽은 대로 채워요", () => {
    expect(fill(reply())).toEqual({ amount: 28000, date: "2027-01-02", memo: "오징어참치", items: "활어모듬회(중) 포장", category: "foodDining", card: "b" });
  });
  it("못 읽은 칸은 아예 안 넣어요 (창의 값 그대로)", () => {
    expect(fill(reply({ date: "", place: " ", items: "", category: "없는항목", issuer: "모름" }))).toEqual({ amount: 28000 });
  });
  it("금액이 없으면 채우지 않아요", () => {
    for (const r of [reply({ total: 0 }), reply({ total: -5 }), reply({ total: NaN }), reply({ readable: false })]) expect(fill(r)).toBeNull();
  });
  it("날짜: 없는 날 · 앞날 · 1년 넘은 날은 버려요", () => {
    const ok = (d: string) => validDay(d, "2027-01-02");
    expect(["2027-01-02", "2026-12-31", "2026-01-03"].map(ok)).toEqual(["2027-01-02", "2026-12-31", "2026-01-03"]);
    expect(["2027-01-03", "2026-01-02", "2026-02-30", "2027-13-01", "27-01-02", ""].map(ok)).toEqual(Array(6).fill(undefined));
  });
  it("카드: 쓴 사람의 그 카드사 카드가 한 장일 때만", () => {
    expect(cardFor("삼성", CARDS, "태형")).toBe("b");
    expect(cardFor("삼성", CARDS, "경은")).toBe("c");
    expect(cardFor("KB국민", CARDS, "태형")).toBe("");
    expect(cardFor("현금", CARDS, "태형")).toBe("");
    expect(cardFor("모름", CARDS, "태형")).toBeUndefined();
    expect(cardFor("삼성", [...CARDS, card("d", "삼성 iD", "태형")], "태형")).toBeUndefined();
  });
  it("사용처: 적던 이름으로 · 이마트24는 이마트가 아니에요", () => {
    const h = [tx("이마트", "foodIngredients", 1), tx("이마트", "livingOther", 2)];
    expect(fill(reply({ place: "이마트 천호점", category: "foodIngredients" }), h)).toMatchObject({ memo: "이마트", category: "foodIngredients" });
    expect(fill(reply({ place: "이마트24 천호점" }), h)?.memo).toBe("이마트24 천호점");
  });
  it("항목: 늘 같은 항목으로 적던 곳이면 그 항목 (한 번뿐이면 영수증 쪽)", () => {
    expect(fill(reply({ place: "GS25 길동점", category: "foodIngredients" }), [tx("gs25", "foodCafe", 1), tx("gs25", "foodCafe", 2)])).toMatchObject({ memo: "gs25", category: "foodCafe" });
    expect(fill(reply({ place: "GS25", category: "foodIngredients" }), [tx("gs25", "foodCafe", 1)])?.category).toBe("foodIngredients");
  });
});

describe("📷 Worker /receipt", () => {
  afterEach(() => vi.unstubAllGlobals());
  const env = { FIREBASE_PROJECT_ID: "p", VAPID_PUBLIC: "x", VAPID_PRIVATE: "x", VAPID_SUBJECT: "x", ANTHROPIC_API_KEY: "sk-test" };
  const body = { image: "AAAA", today: "2027-01-02", categories: [{ key: "foodDining", label: "외식 · 배달" }, { key: "나쁜 키", label: "x" }] };
  const post = (b: object = body, e: object = env, origin = "https://usagii809.github.io") => worker.fetch(new Request("https://w.test/receipt", { method: "POST", headers: { Origin: origin, Authorization: "Bearer tok" }, body: JSON.stringify(b) }), e) as Promise<Response>;
  /** Firestore 답 · Claude 답을 흉내 내고, Claude로 간 요청을 모아요 */
  const stub = (claude: () => Response, firestore = 200) => {
    const calls: { headers: Record<string, string>; body: any }[] = [];
    vi.stubGlobal("fetch", async (u: string, o: any) => {
      if (String(u).startsWith("https://firestore")) return new Response("{}", { status: firestore });
      expect(String(u)).toBe("https://api.anthropic.com/v1/messages");
      calls.push({ headers: o.headers, body: JSON.parse(o.body) });
      return claude();
    });
    return calls;
  };
  const answer = (text: string, stop_reason = "end_turn") => () => new Response(JSON.stringify({ stop_reason, content: [{ type: "thinking", thinking: "" }, { type: "text", text }] }));

  it("우리 둘이면 읽어서 돌려줘요 · 키는 답에 안 나와요", async () => {
    const calls = stub(answer(JSON.stringify(reply())));
    const res = await post();
    const text = await res.text();
    expect([res.status, JSON.parse(text)]).toEqual([200, reply()]);
    expect(text).not.toContain("sk-test");
    expect(calls[0].headers.Authorization).toBe("Bearer sk-test");
    expect(calls[0].body.output_config.format.schema.properties.category.enum).toEqual(["foodDining"]);
    expect(calls[0].body.messages[0].content[0].source).toEqual({ type: "base64", media_type: "image/jpeg", data: "AAAA" });
  });
  it("다른 사람 · 다른 사이트 · 키 없음 · 이상한 사진은 Claude를 안 불러요", async () => {
    const calls = stub(answer("{}"), 403);
    expect((await post()).status).toBe(403);
    expect((await post(body, env, "https://evil.example")).status).toBe(403);
    expect((await post(body, { ...env, ANTHROPIC_API_KEY: "" })).status).toBe(501);
    for (const image of ["", "한글", "A".repeat(4_000_001)]) expect((await post({ ...body, image })).status).toBe(400);
    expect((await post({ ...body, categories: [] })).status).toBe(400);
    expect(calls).toEqual([]);
  });
  it("실패 이유를 나눠서 알려줘요", async () => {
    const err = (status: number, message: string) => () => new Response(JSON.stringify({ type: "error", error: { message } }), { status });
    const code = async (claude: () => Response) => { stub(claude); return ((await (await post()).json()) as { error: string }).error; };
    vi.spyOn(console, "log").mockImplementation(() => {});
    expect(await code(err(400, "Your credit balance is too low to access the Anthropic API."))).toBe("credit");
    expect(await code(err(402, "billing"))).toBe("credit");
    expect(await code(err(400, "You have reached your specified API usage limits."))).toBe("credit");
    expect(await code(err(401, "invalid key"))).toBe("key");
    expect(await code(err(529, "overloaded"))).toBe("busy");
    expect(await code(answer("{", "max_tokens"))).toBe("unreadable");
    expect(await code(answer("", "refusal"))).toBe("unreadable");
    expect(await code(() => { throw new Error("timeout"); })).toBe("busy");
  });
  it("켜졌는지는 주소를 열면 나와요", async () => {
    const get = async (e: object) => ((await (await worker.fetch(new Request("https://w.test/"), e)).json()) as { receipt: boolean }).receipt;
    expect([await get(env), await get({})]).toEqual([true, false]);
  });
});
