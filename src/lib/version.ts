// 지금 보고 있는 앱 버전 · 서버에 올라간 최신 버전 확인
import { useEffect, useRef, useState } from "react";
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

/** 새 버전으로 바꾸기: 서비스 워커를 새로 받고 새로고침 */
const JUST_UPDATED = "buja_justUpdated";

/** 새 버전으로 바꾸고 새로고침. 새로고침 뒤에 '업데이트됐어요'를 띄우려고 어디로 · 어떻게 바꿨는지 적어둬요 */
export async function updateToLatest(to?: string, auto = false) {
  if (to) { try { sessionStorage.setItem(JUST_UPDATED, JSON.stringify({ to, auto })); } catch { /* 저장 못 해도 괜찮아요 */ } }
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) {
      // 신호가 약해 답이 없어도 '업데이트 중' 화면에 갇히지 않게 최대 8초
      await Promise.race([reg.update(), new Promise((done) => setTimeout(done, 8000))]);
      // 새 서비스 워커가 설치·활성화될 때까지 잠깐 기다려요 (최대 8초)
      const sw = reg.installing || reg.waiting;
      if (sw && sw.state !== "activated") {
        await new Promise<void>((done) => {
          const timer = setTimeout(done, 8000);
          sw.addEventListener("statechange", () => { if (sw.state === "activated" || sw.state === "redundant") { clearTimeout(timer); done(); } });
          if (reg.waiting === sw) sw.postMessage({ type: "SKIP_WAITING" });
        });
      }
    }
  } catch {
    // 서비스 워커가 없어도 새로고침은 해요
  }
  location.reload();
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
 * - 쓰는 도중(30분마다 확인)에 올라온 건 빨간 점만 → 다음에 다시 열 때 자동으로
 * - 같은 버전으로 두 번 바꾸려 하면(캐시가 안 풀렸을 때) 무한 새로고침이 안 되게 빨간 점만
 */
/** 새 버전 번호 (없으면 null) */
export function useUpdateAvailable(canAuto: () => boolean = () => true, onAuto?: () => void): string | null {
  const [newer, setNewer] = useState<string | null>(null);
  const canAutoRef = useRef(canAuto);
  canAutoRef.current = canAuto;
  useEffect(() => {
    let alive = true;
    const check = (auto: boolean) => {
      if (!navigator.onLine) return;
      fetchServerVersion().then((v) => {
        if (!alive) return;
        const yes = isNewer(v);
        if (yes && v && auto && canAutoRef.current()) {
          const key = "buja_autoUpdateTried";
          let tried = "";
          try { tried = sessionStorage.getItem(key) || ""; } catch { /* 저장 못 해도 괜찮아요 */ }
          if (tried !== v.version) {
            try { sessionStorage.setItem(key, v.version); } catch { /* 저장 못 해도 괜찮아요 */ }
            onAuto?.(); // '업데이트 중이에요' 띄우기 (새로고침될 때까지)
            updateToLatest(v.version, true);
            return; // 곧 새로고침되니까 빨간 점 · 알림은 안 띄워요
          }
        }
        setNewer(yes ? v!.version : null);
      });
    };
    check(true);
    const onVisible = () => { if (document.visibilityState === "visible") check(true); };
    document.addEventListener("visibilitychange", onVisible);
    const timer = window.setInterval(() => check(false), 30 * 60 * 1000);
    return () => { alive = false; document.removeEventListener("visibilitychange", onVisible); window.clearInterval(timer); };
  }, []);
  return newer;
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
