import { afterEach, describe, expect, it } from "vitest";
import { applyCategoryConfig, CATEGORIES, CATEGORY_MAP, GROUPS, groupedOrder, moveAcrossGroups, sortGroups, withCategoryGroup } from "./categories";
import { movedIds, slotOf } from "../ui/dragSort";

// ↕️ v3.1.107 카테고리 관리: 항목을 다른 묶음으로 끌기 · 묶음 순서 바꾸기
const extra = [{ key: "EXTRA" as const, label: "예비비" }];

describe("묶음 순서", () => {
  afterEach(() => applyCategoryConfig({}));

  it("순서가 없으면 원래 순서 (식비 · 생활 · 생필품 · 추가한 묶음)", () => {
    applyCategoryConfig({ groups: extra });
    expect(GROUPS.map((g) => g.key)).toEqual(["FOOD", "LIVING", "ESSENTIALS", "EXTRA"]);
  });

  it("정해둔 순서대로 · 순서에 없는 묶음은 뒤로 · 없는 묶음 키는 무시", () => {
    applyCategoryConfig({ groups: extra, groupOrder: ["EXTRA", "LIVING", "NOPE" as never] });
    expect(GROUPS.map((g) => g.key)).toEqual(["EXTRA", "LIVING", "FOOD", "ESSENTIALS"]);
    // 이름은 그대로
    expect(GROUPS[0].label).toBe("예비비");
  });

  it("추가한 묶음을 지우면 순서에 남아 있어도 안 보여요", () => {
    applyCategoryConfig({ groupOrder: ["EXTRA", "ESSENTIALS"] });
    expect(GROUPS.map((g) => g.key)).toEqual(["ESSENTIALS", "FOOD", "LIVING"]);
  });

  it("sortGroups는 잘못된 값이면 그대로", () => {
    const list = [{ key: "A" }, { key: "B" }];
    expect(sortGroups(list, undefined)).toEqual(list);
    expect(sortGroups(list, "B")).toEqual(list);
  });
});

describe("항목을 다른 묶음으로", () => {
  afterEach(() => applyCategoryConfig({}));
  const G: Record<string, string> = { a: "G1", b: "G1", c: "G2", d: "G2", e: "G3" };
  const of = (k: string) => G[k];

  it("묶음 순서대로 다시 줄 세우기 (묶음 안 순서는 그대로)", () => {
    expect(groupedOrder(["c", "a", "e", "d", "b"], of, ["G1", "G2", "G3"])).toEqual(["a", "b", "c", "d", "e"]);
    expect(groupedOrder(["c", "a", "e", "d", "b"], of, ["G3", "G2", "G1"])).toEqual(["e", "c", "d", "a", "b"]);
    // 모르는 묶음 항목은 맨 뒤
    expect(groupedOrder(["x", "a"], (k) => (k === "x" ? "??" : "G1"), ["G1"])).toEqual(["a", "x"]);
  });

  it("다른 묶음의 index번째 · 맨 뒤 · 빈 묶음으로", () => {
    const order = ["a", "b", "c", "d", "e"];
    const keys = ["G1", "G2", "G3", "G4"];
    expect(moveAcrossGroups(order, of, keys, "b", "G2", 0)).toEqual(["a", "b", "c", "d", "e"]);
    expect(moveAcrossGroups(order, of, keys, "b", "G2", 1)).toEqual(["a", "c", "b", "d", "e"]);
    expect(moveAcrossGroups(order, of, keys, "b", "G2", 9)).toEqual(["a", "c", "d", "b", "e"]);
    expect(moveAcrossGroups(order, of, keys, "a", "G4", 0)).toEqual(["b", "c", "d", "e", "a"]);
    // 빈 묶음이 가운데 있으면 앞 묶음들 바로 뒤
    expect(moveAcrossGroups(order, of, ["G1", "G4", "G2", "G3"], "e", "G4", 0)).toEqual(["a", "b", "e", "c", "d"]);
  });

  it("기본 항목: overrides.group (원래 묶음으로 돌아오면 지워요 · 다른 고친 내용은 그대로)", () => {
    const cfg = { custom: [], overrides: { livingReserve: { label: "비상금" } } };
    const moved = withCategoryGroup(cfg, "livingReserve", "EXTRA");
    expect(moved.overrides.livingReserve).toEqual({ label: "비상금", group: "EXTRA" });
    const back = withCategoryGroup(moved, "livingReserve", "LIVING");
    expect(back.overrides.livingReserve).toEqual({ label: "비상금" });
    const only = withCategoryGroup({ custom: [], overrides: {} }, "livingTransport", "FOOD");
    expect(withCategoryGroup(only, "livingTransport", "LIVING").overrides).toEqual({});
  });

  it("직접 추가한 항목: custom[].group", () => {
    const cfg = { custom: [{ key: "c_book1", label: "도서", group: "LIVING" as const }], overrides: {} };
    expect(withCategoryGroup(cfg, "c_book1", "ESSENTIALS").custom).toEqual([{ key: "c_book1", label: "도서", group: "ESSENTIALS" }]);
  });

  it("예비비를 '예비비' 묶음으로 옮기면 목록 · 묶음이 같이 바뀌어요", () => {
    const order = CATEGORIES.map((c) => c.key);
    const keys = ["FOOD", "LIVING", "ESSENTIALS", "EXTRA"];
    const next = moveAcrossGroups(order, (k) => CATEGORY_MAP[k]?.group, keys, "livingReserve", "EXTRA", 0);
    applyCategoryConfig({ groups: extra, ...withCategoryGroup({ custom: [], overrides: {} }, "livingReserve", "EXTRA"), order: next });
    expect(CATEGORY_MAP.livingReserve.group).toBe("EXTRA");
    expect(CATEGORIES.at(-1)!.key).toBe("livingReserve");
    // 예비비가 빠진 생활 묶음은 그대로 (경조사비가 맨 아래)
    expect(CATEGORIES.filter((c) => c.group === "LIVING").map((c) => c.key)).toEqual(["livingTelecom", "livingTransport", "livingOther", "livingEvents"]);
  });
});

describe("끌어놓은 자리 (머리 · 줄을 한 줄로)", () => {
  const ids = ["head:FOOD", "row:a", "row:b", "head:LIVING", "row:c", "row:r", "head:EXTRA", "fixed:EXTRA"];
  it("원래 자리", () => {
    expect(slotOf(ids, 5)).toEqual({ group: "LIVING", index: 1 });
    expect(slotOf(ids, 1)).toEqual({ group: "FOOD", index: 0 });
  });
  it("빈 묶음 머리 아래로 (안내 앞 · 뒤 둘 다)", () => {
    expect(slotOf(movedIds(ids, 5, 6), 6)).toEqual({ group: "EXTRA", index: 0 });
    expect(slotOf(movedIds(ids, 5, 7), 7)).toEqual({ group: "EXTRA", index: 0 });
  });
  it("다른 묶음 머리 바로 위 = 앞 묶음 맨 뒤 · 바로 아래 = 그 묶음 맨 앞", () => {
    expect(slotOf(movedIds(ids, 4, 3), 3)).toEqual({ group: "FOOD", index: 2 });
    expect(slotOf(movedIds(ids, 1, 3), 3)).toEqual({ group: "LIVING", index: 0 });
    expect(slotOf(movedIds(ids, 1, 2), 2)).toEqual({ group: "FOOD", index: 1 });
  });
});
