import { describe, expect, it } from "vitest";
import { noSpendRecordQuiet, quietNoSpendRecord } from "../features/noSpend/quiet";

describe("무지출 최장 기록: 지우거나 고친 직후엔 조용히 (v3.1.118)", () => {
  it("부르기 전엔 축하해도 돼요", () => {
    expect(noSpendRecordQuiet(0)).toBe(false);
  });
  it("부른 뒤 15초 동안은 조용히, 그 뒤엔 다시 축하", () => {
    quietNoSpendRecord(1_000_000);
    expect(noSpendRecordQuiet(1_000_000)).toBe(true);
    expect(noSpendRecordQuiet(1_014_999)).toBe(true);
    expect(noSpendRecordQuiet(1_015_000)).toBe(false);
  });
});
