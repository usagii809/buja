// ₿ 업비트 공개 시세 (계정 · 키 없이). 브라우저에서 부르면 같은 와이파이를 통틀어 10초에 한 번만 받아줘요 (REST · 웹소켓 연결 합쳐서)
// 그래서 부르는 일은 모두 이 파일의 한 줄로 서요: 현재가는 웹소켓 한 번 연결로 계속 받고, 산 가격은 5분 봉을 하나씩
import { useSyncExternalStore } from "react";
import { store } from "../../lib/storage";
import { buyAt, candleAt, candlePrice, type Candle } from "./calc";

const GAP = 10_600;
const API = "https://api.upbit.com/v1", WS = "wss://api.upbit.com/websocket/v1";
const FIVE = 5 * 60_000;

export interface Quote { price: number; /** 어제보다 (%) · 모르면 null */ change: number | null; at: number }
let quote: Quote | null = (() => {
  try { const q = JSON.parse(store.get("buja.btc", "null")); return q && Number(q.price) > 0 ? { price: Number(q.price), change: null, at: Number(q.at) || 0 } : null; } catch { return null; }
})();
let shown = quote;
const listeners = new Set<() => void>();
let showTimer: number | undefined;
/** 화면은 1초에 한 번만 다시 그려요 */
function setQuote(q: Quote) {
  quote = q;
  if (showTimer !== undefined) return;
  const show = () => { shown = quote; listeners.forEach((l) => l()); };
  show();
  store.set("buja.btc", JSON.stringify({ price: q.price, at: q.at }));
  showTimer = window.setTimeout(() => { showTimer = undefined; if (shown !== quote) { setQuote(quote!); } }, 1000);
}
export const useQuote = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => shown, () => null);

// ── 부탁받은 일 ──
let live = false;
let want: { dates: string[]; time: string; found: (date: string, price: number) => void } = { dates: [], time: "", found: () => {} };
/** 이 시각 것은 이미 찾았어요 (저장이 늦어도 또 안 불러요) */
const found = new Map<string, number>();
const keyOf = (date: string, time: string) => `${date} ${time}`;

/** 현재가를 계속 받을지 (홈 · 비트코인 창을 볼 때만) */
export function setLive(on: boolean) { live = on; kick(); }
/** 산 가격이 필요한 날들. 찾으면 found로 알려줘요 */
export function askDays(dates: string[], time: string, onFound: (date: string, price: number) => void) {
  want = { dates, time, found: onFound };
  for (const d of dates) { const p = found.get(keyOf(d, time)); if (p) onFound(d, p); }
  kick();
}

// ── 줄 서서 하나씩 ──
let socket: WebSocket | null = null;
let heard = 0;
let fails = 0;
let busy = false;
let timer: number | undefined;
let tried = ""; // 최근 봉을 이미 받아본 날 목록
let restLeft = 0; // 웹소켓이 안 되면 몇 번은 REST로 (그 뒤에 웹소켓을 다시 해봐요)
let restAt = 0;
let lastAt = 0; // 마지막으로 부른 때 (localStorage를 못 쓰는 폰에서도 간격을 지키게 여기에도)
let cancel: (() => void) | null = null;
const visible = () => document.visibilityState === "visible";
const fresh = () => (!!socket && socket.readyState <= WebSocket.OPEN && Date.now() - heard < 20_000) || Date.now() - restAt < 20_000;
const missing = () => want.dates.filter((d) => !found.has(keyOf(d, want.time)));

function closeSocket() { const s = socket; socket = null; if (s) { s.onmessage = s.onclose = s.onerror = null; s.close(); } cancel?.(); }

function kick() {
  window.clearTimeout(timer);
  if (!visible() || navigator.onLine === false) { closeSocket(); return; }
  if (!live) closeSocket();
  if (busy) return;
  const need = missing().length > 0 || (live && !fresh());
  if (!need) { if (live) timer = window.setTimeout(kick, 10_000); return; }
  // 실패하면 조금씩 더 늦게 (둘이 같은 와이파이면 서로 밀어내서 · 조금씩 어긋나게)
  const last = Math.min(Date.now(), Math.max(lastAt, Number(store.get("buja.btcAt", "0")) || 0));
  const wait = last + GAP + (fails ? Math.min(300_000, 3000 * 2 ** fails) * (0.5 + Math.random() / 2) : 0) - Date.now();
  if (wait > 0) { timer = window.setTimeout(kick, wait); return; }
  lastAt = Date.now();
  store.set("buja.btcAt", String(lastAt));
  busy = true;
  step().then((ok) => { fails = ok ? 0 : fails + 1; }, (err) => { fails++; console.info("업비트 시세 참고:", err); }).finally(() => { busy = false; kick(); });
}

async function get<T>(path: string): Promise<T> {
  const stop = new AbortController(), t = window.setTimeout(() => stop.abort(), 10_000);
  try {
    const r = await fetch(API + path, { signal: stop.signal, cache: "no-store" });
    if (!r.ok) throw new Error(`업비트 ${r.status}`);
    return await r.json() as T;
  } finally { window.clearTimeout(t); }
}
const note = (date: string, time: string, price: number) => { found.set(keyOf(date, time), price); if (want.time === time && want.dates.includes(date)) want.found(date, price); };

async function step(): Promise<boolean> {
  const need = missing(), time = want.time;
  // ① 쌓을 날이 있으면 최근 봉(약 16시간)부터: 오늘 산 가격과 현재가를 한 번에 알 수 있어요
  if (need.length && tried !== need.join()) {
    const list = (await get<Candle[]>("/candles/minutes/5?market=KRW-BTC&count=200")).filter((c) => c.trade_price > 0);
    tried = need.join();
    if (list[0] && !fresh()) setQuote({ price: list[0].trade_price, change: quote?.change ?? null, at: Date.now() });
    for (const d of need) { const c = list.find((x) => candleAt(x) === buyAt(d, time)); if (c) note(d, time, candlePrice(c)); }
    tried = missing().join();
    return list.length > 0;
  }
  // ② 현재가
  if (live && !fresh()) {
    if (restLeft > 0) {
      restLeft--;
      const [t] = await get<{ trade_price: number; signed_change_rate: number }[]>("/ticker?markets=KRW-BTC");
      if (t?.trade_price > 0) restAt = Date.now();
      if (t?.trade_price > 0) setQuote({ price: t.trade_price, change: t.signed_change_rate * 100, at: Date.now() });
      return !!t;
    }
    const ok = await connect();
    if (!ok) restLeft = 5;
    return ok;
  }
  // ③ 더 오래된 날은 그 시각의 봉 하나씩
  if (need.length) {
    const at = buyAt(need[0], time);
    const [c] = await get<Candle[]>(`/candles/minutes/5?market=KRW-BTC&to=${new Date(at + FIVE).toISOString().slice(0, 19)}Z&count=1`);
    // 폰 시계가 빨라서 아직 안 끝난 봉이면 조금 뒤에 다시
    if (c && candleAt(c) < at && Date.now() - at < 30 * 60_000) throw new Error("아직 그 시각 시세가 없어요");
    // 거래소 점검으로 그 봉이 없으면 바로 앞 것으로 (하루 안일 때만)
    if (!c || candleAt(c) > at || at - candleAt(c) > 24 * 3600_000) throw new Error("그 시각 시세가 없어요");
    note(need[0], time, candlePrice(c));
    tried = missing().join();
  }
  return true;
}

/** 웹소켓 연결: 첫 가격을 받으면 성공 */
function connect(): Promise<boolean> {
  closeSocket();
  return new Promise((done) => {
    const s = new WebSocket(WS);
    socket = s; heard = Date.now();
    s.binaryType = "arraybuffer";
    const end = (ok: boolean) => { window.clearTimeout(t); if (cancel === stop) cancel = null; done(ok); };
    const stop = () => end(true); // 화면을 떠나 일부러 끊은 건 실패가 아니에요
    cancel = stop;
    const fail = () => { end(false); if (socket === s) closeSocket(); kick(); };
    const t = window.setTimeout(fail, 10_000);
    s.onopen = () => s.send(JSON.stringify([{ ticket: `buja-${Math.random().toString(36).slice(2)}` }, { type: "ticker", codes: ["KRW-BTC"] }]));
    s.onmessage = (e) => {
      try {
        const d = JSON.parse(typeof e.data === "string" ? e.data : new TextDecoder().decode(e.data));
        if (!(d.trade_price > 0)) return;
        heard = Date.now();
        setQuote({ price: d.trade_price, change: Number.isFinite(d.signed_change_rate) ? d.signed_change_rate * 100 : null, at: heard });
        end(true);
      } catch { /* 모르는 글은 넘겨요 */ }
    };
    s.onclose = s.onerror = fail;
  });
}

if (typeof document !== "undefined") {
  // 앱을 잠깐 내렸다 올리면 다시 (내린 동안엔 안 받아요)
  document.addEventListener("visibilitychange", () => { if (visible()) { fails = 0; restLeft = 0; } kick(); });
  window.addEventListener("online", () => { fails = 0; kick(); });
  window.addEventListener("offline", kick);
}
