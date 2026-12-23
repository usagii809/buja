import { prizeText } from "./ticket";
import type { LotteryTicket } from "../../lib/types";

/** 쿠폰에 적을 이름 */
export function couponLabel(t: LotteryTicket): string {
  if (t.tier === "jackpot") return "🍗🍺 치맥 쿠폰";
  if (t.tier === "love") return "💋 뽀뽀 쿠폰";
  return prizeText(t);
}

/** 이때부터 쓴 쿠폰만 전체 화면으로 알려요 (예전에 쓴 쿠폰이 한꺼번에 뜨지 않게 · v3.2.144) */
export const COUPON_ALERT_FROM = Date.parse("2026-12-23T11:00:00+09:00");

/** 상대가 썼는데 내가 아직 [확인]을 안 누른 쿠폰 (먼저 쓴 것부터) */
export function couponAlerts(coupons: LotteryTicket[], uid: string, from = COUPON_ALERT_FROM): LotteryTicket[] {
  return coupons
    .filter((t) => t.uid !== uid && (t.usedAt || 0) >= from && !t.usedSeenAt)
    .sort((a, b) => (a.usedAt || 0) - (b.usedAt || 0));
}

export interface CouponGroups {
  /** 내가 가진, 아직 안 쓴 쿠폰 (최근에 받은 순) */
  mine: LotteryTicket[];
  /** 상대가 가진, 아직 안 쓴 쿠폰 = 내가 해줘야 할 것 */
  partner: LotteryTicket[];
  /** 쓴 쿠폰 (최근에 쓴 순) */
  used: LotteryTicket[];
}

export function groupCoupons(coupons: LotteryTicket[], uid: string): CouponGroups {
  const fresh = coupons.filter((t) => t.revealed && !t.usedAt).sort((a, b) => b.date.localeCompare(a.date));
  return {
    mine: fresh.filter((t) => t.uid === uid),
    partner: fresh.filter((t) => t.uid !== uid),
    used: coupons.filter((t) => t.usedAt).sort((a, b) => (b.usedAt || 0) - (a.usedAt || 0))
  };
}
