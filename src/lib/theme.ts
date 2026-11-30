// 🌙 화면 모드: 밝게 · 어둡게 (계정에 저장 → 폰 · 웹 똑같이)
// 예전 '자동'은 없앴어요. 저장된 값이 없거나 '자동'이면 처음 한 번 아이폰 설정을 보고 밝게/어둡게로 정해요
import { store } from "./storage";
import { getPrefs, setPref, subscribePrefs } from "./prefs";

export type ThemePref = "light" | "dark";
const KEY = "themePref";
const media = () => (typeof window !== "undefined" && window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null);
const systemPref = (): ThemePref => (media()?.matches ? "dark" : "light");

// 계정에 저장된 값(prefs.theme)을 따르고, 기기의 themePref는 첫 화면용 사본 (index.html이 그려지기 전에 읽어요)
export const getThemePref = (): ThemePref => {
  const v = getPrefs().theme ?? store.get(KEY, "");
  return v === "light" || v === "dark" ? v : systemPref();
};

/** 지금 어둡게 보여야 하는지 */
export const isDark = (pref: ThemePref = getThemePref()) => pref === "dark";

/** <html class="dark">와 상태바 색을 맞춰요 */
export function applyTheme(pref: ThemePref = getThemePref()) {
  const dark = isDark(pref);
  document.documentElement.classList.toggle("dark", dark);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#101014" : "#F2F4F6");
}

export function setThemePref(pref: ThemePref) {
  store.set(KEY, pref);
  setPref("theme", pref);
  applyTheme(pref);
}

/** 앱을 열 때 한 번: 지금 모드를 입히고, 다른 기기에서 바꾸면 따라가요 */
export function initTheme() {
  applyTheme();
  subscribePrefs(() => {
    const raw = getPrefs().theme as string | undefined;
    // 계정에 예전 '자동'이 남아 있으면 지금 보이는 모드로 바꿔 저장해요
    if (raw === "auto") { setThemePref(systemPref()); return; }
    const p = getThemePref();
    store.set(KEY, p);
    applyTheme(p);
  });
}
