// 지금 보고 있는 앱 버전 · 서버에 올라간 최신 버전 확인
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
declare const __APP_VERSION__: string;
declare const __APP_SHA__: string;
declare const __APP_BUILT_AT__: number;

/** 예) v2.8.76 (package.json 버전 = docs/CHANGELOG.md 맨 윗줄 번호) */
export const APP_VERSION: string = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "dev";
/** 커밋 앞 7자리 (GitHub 커밋 목록과 맞춰볼 때) */
export const APP_SHA: string = typeof __APP_SHA__ === "string" ? __APP_SHA__ : "";
export const APP_BUILT_AT: number = typeof __APP_BUILT_AT__ === "number" ? __APP_BUILT_AT__ : 0;

export interface ServerVersion { version: string; builtAt: number }

/** 서버에 올라간 최신 버전 (캐시 없이). 못 가져오면 null */
export async function fetchServerVersion(): Promise<ServerVersion | null> {
  try {
    const res = await fetch(`./version.json?t=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) return null;
    const v = await res.json();
    return typeof v?.version === "string" ? { version: v.version, builtAt: Number(v.builtAt) || 0 } : null;
  } catch {
    return null;
  }
}

/** 서버 버전이 지금 것보다 새로운지 */
export const isNewer = (server: ServerVersion | null) => !!server && server.version !== APP_VERSION && server.builtAt > APP_BUILT_AT;

const JUST_UPDATED = "buja_justUpdated";
const TRIED = "buja_autoUpdateTried";

/** 새 버전을 받는 데 기다리는 시간. 넘으면 로딩 화면을 걷고 지금 버전을 그대로 써요 */
export const UPDATE_TIMEOUT = 10_000;

/** 앱을 열 때 새 버전이 있는지 확인을 기다리는 시간. 넘으면 앱을 열고, 늦게 알게 된 새 버전은 빨간 점만 */
export const FIRST_CHECK_TIMEOUT = 3_000;

/** 지금 새로고침해도 되는지: 창이 열려 있거나 글자를 쓰는 중이면 false (닫히는 중인 창은 빼요) */
export function canReloadNow(): boolean {
  const el = document.activeElement;
  return !document.querySelector('[role="dialog"]:not([aria-hidden="true"]), [role="alertdialog"]')
    && !(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement);
}

// ⏳ 받는 중인지 (로딩 화면의 '업데이트 중이에요'가 봐요). 새 버전이 있는지 확인만 할 때는 false
let updating = false;
let stop: (() => void) | null = null;
const listeners = new Set<() => void>();
const setUpdating = (v: boolean) => { updating = v; listeners.forEach((f) => f()); };
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
export const useUpdating = () => useSyncExternalStore(subscribe, () => updating);

/** 받는 도중에 쓰기 시작했어요 → 로딩 화면을 걷고 새로고침하지 않아요 */
export const stopUpdate = () => stop?.();

/** 새 서비스 워커를 받아서 켜요. 켜졌으면 true, 받다가 깨지면 false (오류를 던지기도 해요) */
async function receiveNewWorker(): Promise<boolean> {
  const reg = await navigator.serviceWorker?.getRegistration();
  if (!reg) return true; // 서비스 워커가 없으면 새로고침만으로 새 버전이 열려요
  await reg.update();
  const sw = reg.installing || reg.waiting;
  if (!sw) return true;
  return new Promise<boolean>((done) => {
    const step = () => {
      if (sw.state === "installed") sw.postMessage({ type: "SKIP_WAITING" });
      if (sw.state === "activated") done(true);
      if (sw.state === "redundant") done(false);
    };
    sw.addEventListener("statechange", step);
    step();
  });
}

/** reload = 곧 새로고침 · failed = 못 받음(실패 · 10초 넘음) · stopped = 쓰는 중이라 그만둠 */
export type UpdateResult = "reload" | "failed" | "stopped";

/**
 * 새 버전을 다 받은 뒤에만 새로고침해요. 새로고침 뒤에 '업데이트됐어요'를 띄우려고 어디로 · 어떻게 바꿨는지 적어둬요.
 * 실패하거나 10초가 넘거나, 받는 도중에 쓰기 시작하면 새로고침하지 않아요
 */
export async function updateToLatest(to?: string, auto = false, canReload: () => boolean = canReloadNow): Promise<UpdateResult> {
  if (updating) return "stopped";
  // 한 번 해본 버전은 저절로 다시 하지 않아요 (무한 새로고침 방지)
  if (to) { try { sessionStorage.setItem(TRIED, to); } catch { /* 저장 못 해도 괜찮아요 */ } }
  setUpdating(true);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let result = await Promise.race<UpdateResult>([
    receiveNewWorker().then((ok) => ok ? "reload" : "failed", () => "failed"),
    new Promise((done) => { timer = setTimeout(() => done("failed"), UPDATE_TIMEOUT); }),
    new Promise((done) => { stop = () => done("stopped"); })
  ]);
  clearTimeout(timer);
  stop = null;
  if (result === "reload" && !canReload()) result = "stopped";
  if (result !== "reload") {
    // 쓰느라 그만둔 건 실패가 아니니까, 다음에 앱을 다시 볼 때 또 해봐요
    if (result === "stopped") { try { sessionStorage.removeItem(TRIED); } catch { /* 괜찮아요 */ } }
    setUpdating(false);
    return result;
  }
  if (to) { try { sessionStorage.setItem(JUST_UPDATED, JSON.stringify({ to, auto })); } catch { /* 저장 못 해도 괜찮아요 */ } }
  location.reload();
  return result;
}

/** 배포 시각을 "11/26 22:16"처럼 (한국 시간) */
export function builtAtLabel(at: number): string {
  if (!at) return "";
  const k = new Date(at + 9 * 3600000).toISOString();
  return `${Number(k.slice(5, 7))}/${Number(k.slice(8, 10))} ${k.slice(11, 16)}`;
}

/**
 * 🔴 새 버전이 올라왔는지 (프로필 사진 오른쪽 위 빨간 점) + 🔄 자동 업데이트
 * - 앱을 열 때 · 다시 볼 때(탭/앱 전환)에 새 버전이 있으면 바로 새 버전으로 바꿔요
 *   단, 창이 열려 있거나 글자를 쓰는 중이면(canAuto가 false) 건드리지 않고 빨간 점만
 * - 앱을 열 때 첫 확인은 checked가 true가 될 때까지 로딩 화면이 기다려요 (최대 3초 · 오프라인이면 안 기다려요).
 *   3초가 넘은 뒤에 알게 된 새 버전은 빨간 점만 (홈이 보이다가 로딩 화면이 다시 뜨지 않게)
 * - 쓰는 도중(30분마다 확인)에 올라온 건 빨간 점만 → 다음에 다시 열 때 자동으로
 * - 받다가 실패하거나 10초가 넘으면 새로고침 없이 빨간 점만 (onFailed로 알려줘요)
 * - 같은 버전으로 두 번 바꾸려 하면(캐시가 안 풀렸을 때) 무한 새로고침이 안 되게 빨간 점만
 */
export function useUpdateAvailable(canAuto: () => boolean = canReloadNow, onFailed?: (version: string) => void): { newer: string | null; checked: boolean } {
  /** 새 버전 번호 (없으면 null) */
  const [newer, setNewer] = useState<string | null>(null);
  /** 열 때 첫 확인이 끝났는지 */
  const [checked, setChecked] = useState(() => !navigator.onLine);
  const canAutoRef = useRef(canAuto);
  canAutoRef.current = canAuto;
  useEffect(() => {
    let alive = true;
    let late = false;
    const check = (auto: boolean, first = false) => {
      if (!navigator.onLine) { if (first) setChecked(true); return; }
      fetchServerVersion().then((v) => {
        if (!alive || updating) return; // 받는 중이면 끝난 뒤에 정해요
        const yes = isNewer(v);
        if (yes && v && auto && !(first && late) && canAutoRef.current()) {
          let tried = "";
          try { tried = sessionStorage.getItem(TRIED) || ""; } catch { /* 저장 못 해도 괜찮아요 */ }
          if (tried !== v.version) {
            void updateToLatest(v.version, true, () => canAutoRef.current()).then((result) => {
              if (!alive || result === "reload") return; // 곧 새로고침되니까 빨간 점 · 알림은 안 띄워요
              if (result === "failed") onFailed?.(v.version);
              setNewer(v.version);
            });
            return;
          }
        }
        setNewer(yes ? v!.version : null);
      }).finally(() => { if (alive && first) setChecked(true); }); // 새 버전을 받기 시작했으면 updating이 먼저 켜져 있어요
    };
    const wait = window.setTimeout(() => { late = true; setChecked(true); }, FIRST_CHECK_TIMEOUT);
    check(true, true);
    const onVisible = () => { if (document.visibilityState === "visible") check(true); };
    document.addEventListener("visibilitychange", onVisible);
    const timer = window.setInterval(() => check(false), 30 * 60 * 1000);
    return () => { alive = false; document.removeEventListener("visibilitychange", onVisible); window.clearInterval(timer); window.clearTimeout(wait); };
  }, []);
  return { newer, checked };
}

/** 방금 업데이트돼서 새로 열린 거면 { auto } (한 번만 알려줘요) */
export function takeJustUpdated(): { auto: boolean } | null {
  try {
    const raw = sessionStorage.getItem(JUST_UPDATED);
    if (!raw) return null;
    sessionStorage.removeItem(JUST_UPDATED);
    const v = JSON.parse(raw) as { to: string; auto: boolean };
    return v.to === APP_VERSION ? { auto: !!v.auto } : null;
  } catch {
    return null;
  }
}

/** 🔴 홈 화면 앱 아이콘 배지 (지원하는 기기만 · 아이폰은 알림을 허락해야 보여요) */
export function setAppUpdateBadge(on: boolean) {
  const nav = navigator as Navigator & { setAppBadge?: () => Promise<void>; clearAppBadge?: () => Promise<void> };
  (on ? nav.setAppBadge?.() : nav.clearAppBadge?.())?.catch(() => { /* 지원 안 하면 그냥 넘어가요 */ });
}
