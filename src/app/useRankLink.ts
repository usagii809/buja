import { useEffect, useState } from "react";

/** 🏆 등수 알림을 눌러서 들어오면 우리 등수 창을 (?ranks=1 · 이미 열린 앱이면 서비스 워커가 메시지로 · public/push-sw.js) */
export function useRankLink(ready: boolean, open: () => void) {
  const [want, setWant] = useState(() => new URLSearchParams(window.location.search).has("ranks"));
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.has("ranks")) {
      url.searchParams.delete("ranks");
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    }
    const onMsg = (e: MessageEvent) => { if (e.data?.type === "buja-open-ranks") setWant(true); };
    navigator.serviceWorker?.addEventListener("message", onMsg);
    return () => navigator.serviceWorker?.removeEventListener("message", onMsg);
  }, []);
  useEffect(() => {
    if (!want || !ready) return;
    setWant(false);
    open();
  }, [want, ready, open]);
}
