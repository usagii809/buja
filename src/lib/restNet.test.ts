import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// 화면 없이 돌리니까 document · window를 흉내 내요
let vis = "visible";
let doc: EventTarget, win: EventTarget;
const log: string[] = [];
let flush: () => Promise<unknown>;
const net = { flush: () => flush(), pause: async () => { log.push("pause"); }, resume: async () => { log.push("resume"); } };
let mod: typeof import("./restNet"), online: typeof import("./online");
let stop: () => void = () => {};
const see = (v: string) => { vis = v; doc.dispatchEvent(new Event("visibilitychange")); };
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(async () => {
  vi.useFakeTimers(); vi.resetModules();
  vis = "visible"; log.length = 0; flush = async () => {};
  doc = new EventTarget(); Object.defineProperty(doc, "visibilityState", { get: () => vis });
  win = Object.assign(new EventTarget(), { setTimeout: (...a: Parameters<typeof setTimeout>) => setTimeout(...a), clearTimeout: (t: number) => clearTimeout(t) });
  vi.stubGlobal("document", doc); vi.stubGlobal("window", win); vi.stubGlobal("navigator", { onLine: true });
  mod = await import("./restNet"); online = await import("./online");
});
afterEach(() => { stop(); stop = () => {}; vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("😴 숨으면 연결 쉬기", () => {
  it("보고 있으면 안 쉬고, 숨은 지 1분 뒤 한 번만 쉬고, 다시 보면 바로 이어요", async () => {
    stop = mod.restWhenHidden(net);
    await pass(600_000); expect(log).toEqual([]);
    see("hidden"); await pass(59_000); expect(log).toEqual([]);
    await pass(2_000); expect(log).toEqual(["pause"]);
    await pass(3_600_000); expect(log).toEqual(["pause"]);
    see("visible"); expect(log).toEqual(["pause", "resume"]);
  });
  it("1분 안에 돌아오면 아무 일도 없어요 · 처음부터 숨어 있어도 쉬어요", async () => {
    stop = mod.restWhenHidden(net);
    see("hidden"); await pass(50_000); see("visible"); await pass(600_000); expect(log).toEqual([]);
    stop(); vis = "hidden"; stop = mod.restWhenHidden(net); await pass(61_000); expect(log).toEqual(["pause"]);
  });
  it("숨은 채 누르면 바로 잇고, 그때부터 다시 1분", async () => {
    stop = mod.restWhenHidden(net);
    see("hidden"); await pass(61_000);
    doc.dispatchEvent(new Event("pointerdown")); expect(log).toEqual(["pause", "resume"]);
    await pass(40_000); doc.dispatchEvent(new Event("input")); await pass(40_000); expect(log).toEqual(["pause", "resume"]);
    await pass(21_000); expect(log).toEqual(["pause", "resume", "pause"]);
  });
  it("저장이 다 올라간 뒤에 쉬고, 기다리는 사이 다시 보면 안 쉬어요", async () => {
    let done = () => {};
    flush = () => new Promise<void>((r) => { done = r; });
    stop = mod.restWhenHidden(net);
    see("hidden"); await pass(300_000); expect(log).toEqual([]);
    done(); await pass(0); expect(log).toEqual(["pause"]);
    see("visible"); see("hidden"); await pass(61_000); see("visible"); done(); await pass(0);
    expect(log).toEqual(["pause", "resume"]);
  });
  it("저장 확인이 실패하면 1분 뒤 다시 해봐요", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    flush = async () => { throw new Error("x"); };
    stop = mod.restWhenHidden(net);
    see("hidden"); await pass(61_000); expect(log).toEqual([]);
    flush = async () => {}; await pass(60_000); expect(log).toEqual(["pause"]);
  });
  it("쉬는 동안은 오프라인이 아니고, 이은 뒤 10초 넘게 답이 없으면 오프라인", async () => {
    stop = mod.restWhenHidden(net);
    online.reportFromCache(false);
    see("hidden"); await pass(61_000); online.reportFromCache(true); await pass(3_600_000);
    expect(online.isOffline()).toBe(false);
    see("visible"); await pass(9_900); expect(online.isOffline()).toBe(false);
    await pass(200); expect(online.isOffline()).toBe(true);
    online.reportFromCache(false); expect(online.isOffline()).toBe(false);
  });
});
