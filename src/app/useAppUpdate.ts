// 🔄 새 버전: 열 때 · 다시 볼 때 새 버전이면 자동으로 바꾸고, 못 바꾸면 빨간 점 (App.tsx에서 옮겨옴 · v3.1.105)
import { useEffect } from "react";
import { APP_VERSION, canReloadNow, setAppUpdateBadge, stopUpdate, takeJustUpdated, useUpdateAvailable, useUpdating } from "../lib/version";

const NOTICED = "buja_newVersionNoticed";

/** @param busy 지금 창이 열려 있으면 true (자동으로 안 바꾸고 빨간 점만) */
export function useAppUpdate(busy: boolean, toast: (msg: string) => void) {
  // ⏳ 새 버전을 받는 중 (화면 가운데 '업데이트 중이에요')
  const updating = useUpdating();
  // 🔴 새 버전이 올라왔는지 (프로필 사진 빨간 점)
  // 🔄 열 때 · 다시 볼 때 새 버전이면 자동으로 바꿔요 (창이 열려 있거나 글자를 쓰는 중이면 빨간 점만)
  const newVersion = useUpdateAvailable(() => !busy && canReloadNow(), (v) => {
    // 못 받았으면 빨간 점만 (알림은 이미 본 걸로)
    try { sessionStorage.setItem(NOTICED, v); } catch { /* 괜찮아요 */ }
  });
  // 받는 도중에 창이 열리거나 쓰기 시작하면 바로 그만둬요
  useEffect(() => {
    if (!updating) return;
    if (busy) { stopUpdate(); return; }
    const onFocus = () => { if (!canReloadNow()) stopUpdate(); };
    document.addEventListener("focusin", onFocus);
    return () => document.removeEventListener("focusin", onFocus);
  }, [updating, busy]);
  const updateReady = !!newVersion;
  // 방금 업데이트돼서 열린 거면 한 번 알려줘요
  useEffect(() => {
    const done = takeJustUpdated();
    if (done) setTimeout(() => toast(done.auto ? `✨ ${APP_VERSION}로 자동 업데이트됐어요` : `✨ ${APP_VERSION}로 업데이트됐어요`), 600);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // 새 버전이 나왔는데 바로 못 바꿀 때(창이 열려 있음 · 쓰는 중): 한 번 알려주고 프로필 · 앱 아이콘에 빨간 점
  useEffect(() => {
    setAppUpdateBadge(!!newVersion);
    if (!newVersion) return;
    try { if (sessionStorage.getItem(NOTICED) === newVersion) return; sessionStorage.setItem(NOTICED, newVersion); } catch { /* 괜찮아요 */ }
    toast(`🆕 새 버전(${newVersion})이 나왔어요 · 프로필 → 맨 아래에서 업데이트`);
  }, [newVersion]); // eslint-disable-line react-hooks/exhaustive-deps
  return { newVersion, updateReady, updating: updating && !busy };
}
