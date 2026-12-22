import { describe, expect, it } from "vitest";
import { TABS } from "../ui/TabBar";
import { axisOf, lands, nextStop, speedMeter, stopIndex, STOPS } from "./swipe";

describe("👆 옆으로 밀기 (v3.2.138)", () => {
  it("순서는 아래 탭 순서 그대로, 분석 안은 작은 탭 순서", () => {
    expect([...new Set(STOPS.map((s) => s.tab))]).toEqual(TABS);
    expect(STOPS.filter((s) => s.sub).map((s) => s.sub)).toEqual(["budget", "compare", "trend", "report"]);
  });
  it("다음 · 이전 자리 (양 끝은 없음)", () => {
    expect(nextStop("home", "trend", 1)).toEqual({ tab: "list" });
    expect(nextStop("list", "trend", 1)).toEqual({ tab: "analysis", sub: "budget" });
    expect(nextStop("analysis", "budget", 1)).toEqual({ tab: "analysis", sub: "compare" });
    expect(nextStop("analysis", "budget", -1)).toEqual({ tab: "list" });
    expect(nextStop("analysis", "report", 1)).toEqual({ tab: "me" });
    expect(nextStop("me", "budget", -1)).toEqual({ tab: "analysis", sub: "report" });
    expect(nextStop("home", "budget", -1)).toBeNull();
    expect(nextStop("me", "budget", 1)).toBeNull();
    expect(stopIndex("me", "trend")).toBe(6);
  });
  it("옆 · 위아래 구분: 비스듬하면 스크롤", () => {
    expect(axisOf(5, 5)).toBeNull();
    expect(axisOf(-20, 5)).toBe("h");
    expect(axisOf(20, 18)).toBe("v");
    expect(axisOf(2, 30)).toBe("v");
    expect(axisOf(-20, 15)).toBe("h"); // 엄지로 비스듬히
    expect(axisOf(-20, 28)).toBe("v");
    expect(axisOf(-20, 28, 0.6)).toBe("h"); // 스크롤할 게 없는 화면은 더 너그럽게
  });
  it("40% 넘게 밀거나 튕기면 넘어가고, 되돌리면 제자리", () => {
    expect(lands(156, 0, 390)).toBe(true);
    expect(lands(150, 0, 390)).toBe(false);
    expect(lands(40, 0.5, 390)).toBe(true); // 짧게 튕김
    expect(lands(10, 2, 390)).toBe(false);
    expect(lands(300, -0.5, 390)).toBe(false); // 많이 밀었다가 되돌리듯 튕김
    expect(lands(-200, 1, 390)).toBe(false);
  });
  it("빠르기는 놓기 직전 0.1초만 (멈췄다 놓으면 0)", () => {
    const s = speedMeter();
    s.add(0, 0); s.add(50, 50); s.add(100, 100);
    expect(s.at(110)).toBeCloseTo(1);
    expect(s.at(400)).toBe(0);
  });
});
