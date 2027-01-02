import { describe, expect, it } from "vitest";
import { mergeTickets } from "../features/lottery/local";
import type { LotteryTicket } from "./types";

const t = (p: Partial<LotteryTicket> = {}): LotteryTicket => ({ id: "d_me", uid: "me", date: "2027-01-02", symbols: ["💎", "💎", "💎"], tier: "prize", rank: 2, prize: "", revealed: false, ...p });
const all = () => true;

describe("🎟️ 구독이 늦을 때 이 기기가 아는 복권 덧대기", () => {
  it("구독에 아직 없는 복권을 더해요", () => {
    expect(mergeTickets([], [t({ revealed: true })], all)).toEqual([t({ revealed: true })]);
  });
  it("구독이 낡았어도 긁음 · 씀은 되돌아가지 않아요", () => {
    expect(mergeTickets([t()], [t({ revealed: true, revealedAt: 5, usedAt: 9 })], all)[0]).toMatchObject({ revealed: true, revealedAt: 5, usedAt: 9 });
  });
  it("구독이 더 새것이면 구독 값을 써요", () => {
    expect(mergeTickets([t({ revealed: true, revealedAt: 7, usedAt: 8 })], [t()], all)[0]).toMatchObject({ revealed: true, revealedAt: 7, usedAt: 8 });
  });
  it("조건에 안 맞는 복권은 안 더하고, 더할 게 없으면 같은 배열 그대로", () => {
    const list = [t({ id: "x" })];
    expect(mergeTickets(list, [t({ revealed: true })], () => false)).toBe(list);
  });
});
