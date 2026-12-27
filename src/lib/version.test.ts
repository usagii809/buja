// ⏳ 새 버전 받기: 다 받았을 때만 새로고침 · 실패 / 10초 / 쓰는 중이면 그대로 (v3.2.166)
import { afterEach, describe, expect, it, vi } from "vitest";

const JUST = "buja_justUpdated", TRIED = "buja_autoUpdateTried";
const free = () => true;

/** 서비스 워커 · 새로고침 흉내 */
function fake(getRegistration: () => Promise<unknown>) {
  const reload = vi.fn();
  const saved = new Map<string, string>();
  vi.stubGlobal("navigator", { serviceWorker: { getRegistration } });
  vi.stubGlobal("location", { reload });
  vi.stubGlobal("sessionStorage", {
    getItem: (k: string) => saved.get(k) ?? null,
    setItem: (k: string, v: string) => void saved.set(k, v),
    removeItem: (k: string) => void saved.delete(k)
  });
  return { reload, saved };
}
/** 상태를 바꿀 수 있는 가짜 서비스 워커 */
function worker(state: string) {
  let changed = () => {};
  const sw = { state, postMessage: vi.fn(), addEventListener: (_: string, f: () => void) => { changed = f; } };
  return { sw, to: (s: string) => { sw.state = s; changed(); } };
}
const reg = (sw: unknown, update = () => Promise.resolve()) => () => Promise.resolve({ update, installing: sw, waiting: null });

describe("새 버전 받기 (updateToLatest)", () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  // '받는 중' 상태가 모듈 안에 남으니까 시험마다 새로 불러와요
  const load = async () => { vi.resetModules(); return import("./version"); };

  it("다 받은 뒤에 새로고침하고, 업데이트됐다고 적어둬요", async () => {
    const v = await load(), w = worker("installing"), f = fake(reg(w.sw));
    const done = v.updateToLatest("v9.9.9", true, free);
    await new Promise((r) => setTimeout(r));
    expect(f.reload).not.toHaveBeenCalled(); // 아직 받는 중
    w.to("installed");
    expect(w.sw.postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" });
    w.to("activated");
    expect(await done).toBe("reload");
    expect(f.reload).toHaveBeenCalledOnce();
    expect(JSON.parse(f.saved.get(JUST)!)).toEqual({ to: "v9.9.9", auto: true });
  });

  it("못 받으면 새로고침하지 않고, 저절로 다시 하지도 않아요", async () => {
    const offline = () => Promise.reject(new Error("offline"));
    for (const get of [reg(worker("redundant").sw), reg(null, offline), offline]) {
      const v = await load(), f = fake(get);
      expect(await v.updateToLatest("v9.9.9", true, free)).toBe("failed");
      expect(f.reload).not.toHaveBeenCalled();
      expect(f.saved.has(JUST)).toBe(false);
      expect(f.saved.get(TRIED)).toBe("v9.9.9");
    }
  });

  it("10초가 넘으면 그만두고, 나중에 다 받아도 새로고침하지 않아요", async () => {
    const v = await load();
    vi.useFakeTimers();
    const w = worker("installing"), f = fake(reg(w.sw));
    let result = "";
    void v.updateToLatest("v9.9.9", true, free).then((r) => { result = r; });
    await vi.advanceTimersByTimeAsync(v.UPDATE_TIMEOUT - 1);
    expect(result).toBe("");
    await vi.advanceTimersByTimeAsync(1);
    expect(result).toBe("failed");
    w.to("activated");
    await vi.advanceTimersByTimeAsync(0);
    expect(f.reload).not.toHaveBeenCalled();
  });

  it("다 받았을 때 쓰는 중이면 새로고침하지 않고, 다음에 다시 해봐요", async () => {
    const v = await load(), f = fake(reg(worker("activated").sw));
    expect(await v.updateToLatest("v9.9.9", true, () => false)).toBe("stopped");
    expect(f.reload).not.toHaveBeenCalled();
    expect(f.saved.has(TRIED)).toBe(false);
    expect(f.saved.has(JUST)).toBe(false);
  });

  it("받는 도중에 쓰기 시작하면 바로 그만둬요 (금방 다 써도 새로고침 안 함)", async () => {
    const v = await load(), w = worker("installing"), f = fake(reg(w.sw));
    const done = v.updateToLatest("v9.9.9", true, free);
    await new Promise((r) => setTimeout(r));
    v.stopUpdate();
    expect(await done).toBe("stopped");
    w.to("activated");
    await new Promise((r) => setTimeout(r));
    expect(f.reload).not.toHaveBeenCalled();
  });
});
