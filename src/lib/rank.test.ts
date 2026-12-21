// 🤵👰 신랑감 등수 · 주부 단수 (v3.2.134): 값 찾기 · 한 칸 올리기/내리기 · 날짜별 점 · 백업
import { describe, expect, it, vi } from "vitest";

// db.ts를 불러올 때 진짜 Firebase에 연결하지 않게
vi.mock("./firebase", () => ({ db: {}, auth: {}, app: {} }));

import { parseBackup } from "../data/db";
import {
  addDays, buildRankSeries, rankRangeStart, seriesFrom, currentRank, hasRanks, levelChange, levelOf, normalizeRankLog, normalizeRanks, RANK_WHO, stepRank, valueOn
} from "../features/rank/calc";

describe("처음 값 · 지금 값", () => {
  it("기록이 없으면 맨 아래에서 시작해요 (신랑감 9등 · 주부 1단)", () => {
    expect(currentRank("groom", {}, "2026-12-20")).toBe(9);
    expect(currentRank("wife", {}, "2026-12-20")).toBe(1);
  });
  it("그 날짜까지 가장 마지막으로 정한 값이에요 · 이후 날짜 기록은 안 봐요", () => {
    const log = { "2026-12-10": 8, "2026-12-15": 5, "2026-12-25": 1 };
    expect(valueOn(log, "2026-12-09")).toBeNull();
    expect(valueOn(log, "2026-12-10")).toBe(8);
    expect(valueOn(log, "2026-12-14")).toBe(8);
    expect(currentRank("groom", log, "2026-12-20")).toBe(5);
  });
});

describe("한 칸 올리기 · 내리기", () => {
  it("신랑감은 숫자가 작아져야 올라가요 (1등이 최고)", () => {
    expect(stepRank("groom", 9, "up")).toBe(8);
    expect(stepRank("groom", 4, "down")).toBe(5);
    expect(stepRank("groom", 1, "up")).toBe(1);
    expect(stepRank("groom", 9, "down")).toBe(9);
  });
  it("주부는 숫자가 커져야 올라가요 (9단이 최고)", () => {
    expect(stepRank("wife", 1, "up")).toBe(2);
    expect(stepRank("wife", 6, "down")).toBe(5);
    expect(stepRank("wife", 9, "up")).toBe(9);
    expect(stepRank("wife", 1, "down")).toBe(1);
  });
  it("좋을수록 큰 값으로 맞춰요 (신랑감 1등 = 9 · 주부 9단 = 9)", () => {
    expect(levelOf("groom", 1)).toBe(9);
    expect(levelOf("groom", 9)).toBe(1);
    expect(levelOf("wife", 9)).toBe(9);
    expect(levelOf("wife", 1)).toBe(1);
  });
  it("이름표", () => {
    expect(RANK_WHO.groom.full(3)).toBe("3등 신랑감");
    expect(RANK_WHO.wife.full(7)).toBe("주부 7단");
  });
});

describe("어제보다", () => {
  it("올랐으면 +, 내려갔으면 −, 그대로면 0 (신랑감은 등수가 줄어야 +)", () => {
    expect(levelChange("groom", { "2026-12-19": 6, "2026-12-20": 4 }, "2026-12-20")).toBe(2);
    expect(levelChange("groom", { "2026-12-19": 4, "2026-12-20": 5 }, "2026-12-20")).toBe(-1);
    expect(levelChange("wife", { "2026-12-19": 3, "2026-12-20": 6 }, "2026-12-20")).toBe(3);
    expect(levelChange("wife", { "2026-12-10": 3 }, "2026-12-20")).toBe(0);
  });
  it("첫 기록은 맨 아래에서 올린 걸로 봐요", () => {
    expect(levelChange("groom", { "2026-12-20": 8 }, "2026-12-20")).toBe(1);
    expect(levelChange("wife", {}, "2026-12-20")).toBe(0);
  });
});

describe("날짜별 꺾은선", () => {
  const log = { "2026-12-10": 8, "2026-12-15": 5 };
  it("기록 없는 날은 그 전 값을 이어가고, 바뀐 날만 changed예요", () => {
    const s = buildRankSeries(log, "2026-12-17", null);
    expect(s[0]).toEqual({ date: "2026-12-10", value: 8, changed: true });
    expect(s).toHaveLength(8);
    expect(s.filter((p) => p.changed).map((p) => p.date)).toEqual(["2026-12-10", "2026-12-15"]);
    expect(s[s.length - 1].value).toBe(5);
  });
  it("기록 전 날짜는 null (선을 안 그려요)", () => {
    const s = buildRankSeries(log, "2026-12-17", 10);
    expect(s[0].date).toBe("2026-12-08");
    expect(s.slice(0, 2).map((p) => p.value)).toEqual([null, null]);
    expect(s[2].value).toBe(8);
  });
  it("보는 기간이 시작되기 전에 바뀐 값은 그대로 이어받고 바뀐 날로 안 쳐요", () => {
    const s = buildRankSeries(log, "2026-12-30", 7);
    expect(s[0].date).toBe("2026-12-24");
    expect(s.every((p) => p.value === 5 && !p.changed)).toBe(true);
  });
  it("기록이 없어도 · 짧아도 일주일은 보여줘요", () => {
    expect(buildRankSeries({}, "2026-12-20", null)).toHaveLength(7);
    const one = buildRankSeries({ "2026-12-20": 7 }, "2026-12-20", null);
    expect(one).toHaveLength(7);
    expect(one[6]).toEqual({ date: "2026-12-20", value: 7, changed: true });
    expect(one[5].value).toBeNull();
  });
  it("같이 볼 땐 두 사람 중 먼저 시작한 날부터 같은 날짜로 맞춰요", () => {
    const groom = { "2026-12-05": 8 };
    const wife = { "2026-12-10": 2 };
    const from = rankRangeStart([groom, wife], "2026-12-20", null);
    expect(from).toBe("2026-12-05");
    const g = seriesFrom(groom, from, "2026-12-20"), w = seriesFrom(wife, from, "2026-12-20");
    expect(g).toHaveLength(16);
    expect(w).toHaveLength(16);
    expect(w[0].value).toBeNull();
    expect(w[5]).toEqual({ date: "2026-12-10", value: 2, changed: true });
  });
  it("날짜 더하기 (달 · 해 넘김)", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });
});

describe("저장된 값 걸러내기 · 백업", () => {
  it("이상한 날짜 · 1~9 밖 · 소수 · 글자는 버려요", () => {
    expect(normalizeRankLog({ "2026-12-20": 3, "12/20": 4, "2026-12-21": 0, "2026-12-22": 10, "2026-12-23": 2.5, "2026-12-24": "5" })).toEqual({ "2026-12-20": 3 });
    expect(normalizeRankLog(null)).toEqual({});
    expect(normalizeRankLog([1, 2])).toEqual({});
  });
  it("문서가 비어 있어도 안전해요", () => {
    expect(normalizeRanks(null)).toEqual({ groom: {}, wife: {} });
    expect(hasRanks(normalizeRanks({ groom: { "2026-12-20": 2 } }))).toBe(true);
    expect(hasRanks(normalizeRanks({ updatedAt: 1 }))).toBe(false);
  });
  it("백업 불러오기: 등수 기록이 있으면 읽고, 없으면 null", () => {
    expect(parseBackup({ ranks: { groom: { "2026-12-20": 4 }, wife: { "2026-12-20": 6 }, updatedAt: 9 } }).ranks)
      .toEqual({ groom: { "2026-12-20": 4 }, wife: { "2026-12-20": 6 } });
    expect(parseBackup({ ranks: { groom: {}, wife: {} } }).ranks).toBeNull();
    expect(parseBackup({}).ranks).toBeNull();
  });
});
