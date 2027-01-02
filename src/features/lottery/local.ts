import { useMemo, useSyncExternalStore } from "react";
import type { LotteryTicket } from "../../lib/types";

// 🎟️ 이 기기에서 방금 확인 · 긁기 · 쓴 복권 (앱을 켜둔 동안만 기억)
// 복권 창은 서버에 직접 물어보지만 홈 카드 · 쿠폰함은 실시간 구독만 봐요.
// 아이폰에서 앱을 다시 열면 구독이 늦거나 끊겨 있을 때가 있어서, 여기서 안 결과를 구독 결과 위에 덧대요.
let known: ReadonlyMap<string, LotteryTicket> = new Map();
const listeners = new Set<() => void>();
const put = (t: LotteryTicket) => { known = new Map(known).set(t.id, t); listeners.forEach((l) => l()); };

/** 서버에서 직접 받은 복권을 기억해요 (먼저 물어본 답이 늦게 와도 이미 긁은 걸 안 긁은 걸로 되돌리지 않게 합쳐요) */
export const rememberTicket = (t: LotteryTicket) => {
  const prev = known.get(t.id);
  put(prev ? mergeTickets([t], [prev], () => true)[0] : t);
};
/** 이미 기억하는 복권의 일부만 바꿔요 (모르는 복권이면 그대로) */
export function patchTicket(id: string, patch: Partial<LotteryTicket>) {
  const t = known.get(id);
  if (t) put({ ...t, ...patch });
}

/**
 * 구독으로 받은 복권 + 이 기기가 아는 복권.
 * 구독에 있으면 구독 값이 먼저예요. 긁음 · 씀은 되돌릴 수 없는 일이라 한쪽만 알아도 그렇게 봐요
 */
export function mergeTickets(list: LotteryTicket[], local: Iterable<LotteryTicket>, keep: (t: LotteryTicket) => boolean): LotteryTicket[] {
  const extra = [...local].filter(keep);
  if (!extra.length) return list;
  const byId = new Map(list.map((t) => [t.id, t]));
  for (const t of extra) {
    const s = byId.get(t.id);
    if (!s) { byId.set(t.id, t); continue; }
    const revealedAt = s.revealedAt ?? t.revealedAt;
    const usedAt = s.usedAt ?? t.usedAt;
    byId.set(t.id, { ...s, revealed: s.revealed || t.revealed, ...(revealedAt ? { revealedAt } : {}), ...(usedAt ? { usedAt } : {}) });
  }
  return [...byId.values()];
}

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
const snapshot = () => known;
/** keep은 늘 같은 함수(useCallback · 모듈 함수)로 넘겨요 */
export function useLocalTickets(list: LotteryTicket[], keep: (t: LotteryTicket) => boolean): LotteryTicket[] {
  const local = useSyncExternalStore(subscribe, snapshot, snapshot);
  return useMemo(() => mergeTickets(list, local.values(), keep), [list, local, keep]);
}
