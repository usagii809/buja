// ₿ 사는 시각이 지난 날마다 그 시각 시세로 쌓고, 화면을 볼 때만 현재가를 받아요 (등록하지 않았으면 비트코인 창을 열 때만)
import { useEffect } from "react";
import { addCoinDay } from "../../data/db";
import { dayOf, pendingDays, type Coin } from "./calc";
import { askDays, setLive } from "./upbit";

const saving = new Set<string>();

export function useCoinFill(coin: Coin | null, online: boolean, watching: boolean) {
  useEffect(() => {
    if (!coin || !online) { askDays([], "", () => {}); return; }
    const { amount, time } = coin;
    const check = () => askDays(pendingDays(coin, Date.now()), time, (date, price) => {
      const key = `${date} ${time} ${amount}`;
      if (saving.has(key)) return;
      saving.add(key);
      // 못 남겼으면 다음에 볼 때 다시
      addCoinDay(date, dayOf(price, amount), time).catch((err) => console.warn("비트코인 쌓기 참고:", err)).finally(() => { window.setTimeout(() => saving.delete(key), 5000); });
    });
    check();
    // 켜둔 채 사는 시각이 지나도 쌓이게 30초마다 다시 봐요
    const t = window.setInterval(check, 30_000);
    document.addEventListener("visibilitychange", check);
    return () => { window.clearInterval(t); document.removeEventListener("visibilitychange", check); };
  }, [coin, online]);

  const on = online && watching;
  useEffect(() => { setLive(on); return () => setLive(false); }, [on]);
}
