import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import pkg from "../../../package.json";
import { PATCH_NOTES } from "./patchNotes";

const num = (v: string) => v.split(".").map(Number).reduce((a, b) => a * 1000 + b, 0);

describe("📋 업데이트 내역", () => {
  it("docs/CHANGELOG.md 맨 윗줄 = package.json 버전", () => {
    const top = /^\| v(\d+\.\d+\.\d+) \|/m.exec(readFileSync(new URL("../../../docs/CHANGELOG.md", import.meta.url), "utf8"));
    expect(top?.[1]).toBe(pkg.version);
  });
  it("셋째 자리(업데이트 번호)는 가운데 숫자가 올라도 1씩 이어져요", () => {
    const text = readFileSync(new URL("../../../docs/CHANGELOG.md", import.meta.url), "utf8");
    // v2.1.5~9처럼 묶은 줄은 5부터 9까지 · v1은 번호가 없어요
    const ns = [...text.matchAll(/^\| v[2-9]\d*\.\d+\.(\d+)(?:~(\d+))? \|/gm)].flatMap(([, a, b]) =>
      Array.from({ length: Number(b ?? a) - Number(a) + 1 }, (_, i) => Number(b ?? a) - i));
    expect(ns).toEqual(Array.from({ length: ns.length }, (_, i) => ns.length - 1 - i));
  });
  it("최신 버전부터 · 번호가 겹치지 않아요", () => {
    const vs = PATCH_NOTES.map((n) => num(n.version));
    expect(vs).toEqual([...vs].sort((a, b) => b - a));
    expect(new Set(vs).size).toBe(vs.length);
  });
  it("맨 위 버전은 package.json 버전보다 새로우면 안 돼요", () => {
    expect(num(PATCH_NOTES[0].version)).toBeLessThanOrEqual(num(pkg.version));
  });
  it("버전마다 한 줄 이상 · 날짜 형식", () => {
    for (const n of PATCH_NOTES) {
      expect(n.items.length).toBeGreaterThan(0);
      expect(n.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });
});
