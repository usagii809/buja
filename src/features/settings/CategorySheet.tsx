import { useEffect, useState } from "react";
import { changeText, editConfirm, type ChangeRow } from "../../lib/changes";
import { useCrossDragSort, useDragSort, type CrossDrop } from "../../ui/dragSort";
import { categoryInUse, moveRecurringToCategory, removeCategory, saveCategoryConfig, saveCategoryOrder, saveGroupOrder } from "../../data/db";
import {
  moveInOrder, groupedOrder, moveAcrossGroups, sortGroups, withCategoryGroup, DEFAULT_NO_BUDGET, isNoBudget, canBeNoBudget,
  builtinGroup, builtinOriginal, canUseReserve, CATEGORY_PALETTE, categoryColor, defaultCategoryColor, isReserveMember, CATEGORIES, CATEGORY_MAP, FALLBACK_CATEGORY, GROUP_NAME_MAX, GROUPS, isBuiltinKey, isHiddenCategory,
  MAX_GROUPS, newCategoryKey, normalizeCategory, type Category, type CategoryConfig, type GroupKey
} from "../../lib/categories";
import { formatKRW } from "../../lib/format";
import { josa } from "../../lib/josa";
import { ColorPicker } from "../../ui/ColorPicker";
import type { RecurringRule } from "../../lib/types";
import { inputClass, primaryButton } from "../../ui/controls";
import { useFeedback } from "../../ui/feedback";
import { useReveal } from "../../ui/reveal";
import { Sheet, useSubmitOnce } from "../../ui/Sheet";
import { SheetLayers } from "../../ui/SheetLayers";
import { offlineBlocked } from "../../lib/online";

interface Props {
  /** 서버에 저장된 그대로의 설정 (없으면 null) */
  config: unknown;
  /** 🔁 정기 결제 규칙 (항목을 만들거나 고칠 때 이 항목으로 가져올 수 있어요) */
  rules?: RecurringRule[];
  onClose: () => void;
}

type Draft = {
  key: string | null; label: string; emoji: string; group: GroupKey; paced: boolean;
  /** 이 항목으로 가져올 정기 결제 id */ pull: string[];
  /** 🎨 직접 고른 색 ("" = 기본 색) */ color: string;
  /** 💰 예비비에서 쓰기 */ reserve: boolean;
  /** 🔁 예산 없이 정기 결제만 */ noBudget: boolean;
};
const EMPTY: Draft = { key: null, label: "", emoji: "", group: "LIVING", paced: true, pull: [], color: "", reserve: false, noBudget: false };
/** 목록의 항목 → 고치기 창 */
const draftOf = (c: Category): Draft => ({ key: c.key, label: c.short, emoji: c.emoji || "", group: c.group, paced: c.paced, pull: [], color: c.color || "", reserve: isReserveMember(c.key), noBudget: isNoBudget(c.key) });
/** 저장하는 동안 보여줄 순서 · 묶음 (서버 값이 오면 비워요) */
type Pending = { order: string[]; groupOf?: Record<string, GroupKey>; groupOrder?: GroupKey[] };
/** 묶음 이름 고치기 · 새 묶음 (key가 null이면 새 묶음) */
type GroupDraft = { key: GroupKey | null; label: string };
const EMOJI_IDEAS = ["🐶", "🏥", "💊", "🎁", "✈️", "📚", "🎮", "💇", "🚗", "👶", "🏋️", "🍼"];

function current(config: unknown): Required<CategoryConfig> {
  const c = (config && typeof config === "object" ? config : {}) as CategoryConfig;
  return {
    custom: Array.isArray(c.custom) ? c.custom : [],
    hidden: Array.isArray(c.hidden) ? c.hidden : [],
    overrides: c.overrides && typeof c.overrides === "object" ? c.overrides : {},
    groups: Array.isArray(c.groups) ? c.groups : [],
    reserveFrom: Array.isArray(c.reserveFrom) ? c.reserveFrom : [],
    order: Array.isArray(c.order) ? c.order : [],
    noBudget: Array.isArray(c.noBudget) ? c.noBudget : [...DEFAULT_NO_BUDGET],
    groupOrder: Array.isArray(c.groupOrder) ? c.groupOrder : []
  };
}

export function CategorySheet({ config, rules = [], onClose }: Props) {
  const { toast, confirm } = useFeedback();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [colorOpen, setColorOpen] = useState(false);
  const [colorBox, revealColor] = useReveal();
  useEffect(() => setColorOpen(false), [draft?.key, !!draft]);
  const [groupDraft, setGroupDraft] = useState<GroupDraft | null>(null);
  const [removing, setRemoving] = useState<{ cat: Category; txs: number; rules: number } | null>(null);
  const [moveTo, setMoveTo] = useState(FALLBACK_CATEGORY);
  const [busy, setBusy] = useState(false);
  const cfg = current(config);
  // ↕️ 끌어서 순서 바꾸기: 손을 떼면 바로 저장 (다른 설정처럼) · 서버 값이 오기 전까지는 바꾼 순서 · 묶음으로 보여줘요
  const [pending, setPending] = useState<Pending | null>(null);
  useEffect(() => setPending(null), [config]);
  const order = pending?.order ?? CATEGORIES.map((c) => c.key);
  const groupOfKey = (k: string) => pending?.groupOf?.[k] ?? CATEGORY_MAP[k]?.group;
  const groups = pending?.groupOrder ? sortGroups(GROUPS, pending.groupOrder) : GROUPS;
  const groupKeys = groups.map((g) => g.key);
  const itemsOf = (g: GroupKey) => CATEGORIES.filter((c) => groupOfKey(c.key) === g).sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
  const failed = (err: unknown) => { console.error("순서 저장 오류:", err); setPending(null); toast("저장하지 못했어요. 다시 시도해 주세요"); };
  // 항목 ⠿: 같은 묶음 안에서도, 다른 묶음 머리 아래로도 (v3.1.107)
  const drag = useCrossDragSort(async ({ key, group, index, fromGroup, fromIndex }: CrossDrop) => {
    if (offlineBlocked()) return;
    const to = group as GroupKey;
    if (to === fromGroup) {
      const next = moveInOrder(order, itemsOf(to).map((c) => c.key), fromIndex, index);
      setPending({ ...pending, order: next });
      try { await saveCategoryOrder(next); toast("순서를 바꿨어요 · 예산 설정 · 기록 창도 이 순서예요"); } catch (err) { failed(err); }
      return;
    }
    const next = moveAcrossGroups(order, groupOfKey, groupKeys, key, to, index);
    setPending({ ...pending, order: next, groupOf: { ...pending?.groupOf, [key]: to } });
    const name = CATEGORY_MAP[key]?.short || "항목";
    const gName = GROUPS.find((g) => g.key === to)?.label || "";
    try { await saveCategoryConfig({ ...cfg, ...withCategoryGroup(cfg, key, to), order: next }); toast(`${josa(name, "을", "를")} ${gName} 묶음으로 옮겼어요`); }
    catch (err) { failed(err); }
  });
  // 묶음 ⠿: 묶음째 위아래로 (항목 순서도 묶음 순서대로 다시 줄 세워요 · 다른 화면도 이 순서)
  const groupDrag = useDragSort(async (shown, from, to) => {
    if (offlineBlocked()) return;
    const next = [...shown] as GroupKey[];
    const [k] = next.splice(from, 1);
    next.splice(to, 0, k);
    const nextOrder = groupedOrder(order, groupOfKey, next);
    setPending({ ...pending, order: nextOrder, groupOrder: next });
    try { await saveGroupOrder(next, nextOrder); toast("묶음 순서를 바꿨어요 · 예산 설정 · 기록 창도 이 순서예요"); } catch (err) { failed(err); }
  });

  const save = async (next: Required<CategoryConfig>, msg: string) => {
    if (offlineBlocked()) return;
    setBusy(true);
    try { await saveCategoryConfig(next); toast(msg); return true; }
    catch (err) { console.error("카테고리 저장 오류:", err); toast("저장하지 못했어요. 다시 시도해 주세요"); return false; }
    finally { setBusy(false); }
  };

  const toggleHidden = (c: Category) => {
    if (c.key === FALLBACK_CATEGORY) { toast("기타 생활비는 다른 항목이 모이는 곳이라 숨길 수 없어요"); return; }
    const hidden = isHiddenCategory(c.key) ? cfg.hidden.filter((k) => k !== c.key) : [...cfg.hidden, c.key];
    save({ ...cfg, hidden }, isHiddenCategory(c.key) ? `${c.short} 다시 보여요` : `${c.short} 숨겼어요 (지난 기록은 그대로예요)`);
  };

  const submitDraft = useSubmitOnce(async (e: React.FormEvent) => {
    e.preventDefault();
    if (offlineBlocked()) return;
    if (!draft) return;
    const label = draft.label.trim();
    if (!label) { toast("이름을 적어주세요"); return; }
    if (CATEGORIES.some((c) => c.key !== draft.key && c.short.toLowerCase() === label.toLowerCase())) { toast("같은 이름이 이미 있어요"); return; }
    // 기본 항목: 원래와 다른 부분만 overrides에 저장 (전부 원래대로면 지워요)
    if (draft.key && isBuiltinKey(draft.key)) {
      const orig = builtinOriginal(draft.key)!;
      const o = stripUndefined({
        label: label !== orig.short ? label : undefined,
        emoji: draft.emoji.trim() || undefined,
        group: draft.group !== orig.group ? draft.group : undefined,
        paced: draft.paced !== orig.paced ? draft.paced : undefined,
        color: draft.color || undefined
      });
      const reserveFrom = reserveListWith(draft.key, draft.reserve);
      const noBudget = noBudgetListWith(draft.key, draft.noBudget);
      const reserveChanged = reserveFrom.length !== cfg.reserveFrom.length || noBudget.length !== cfg.noBudget.length;
      if (!(await askCategoryEdit(label))) return;
      // 정기 결제만 가져오고 이름 · 묶음 · 색 · 예비비는 그대로면 설정은 안 건드려요
      if (!Object.keys(o).length && !cfg.overrides[draft.key] && !reserveChanged && draft.pull.length) { await pullRules(draft.key, draft.pull); setDraft(null); return; }
      const overrides = { ...cfg.overrides };
      if (Object.keys(o).length) overrides[draft.key] = o;
      else delete overrides[draft.key];
      if (await save({ ...cfg, overrides, reserveFrom, noBudget }, Object.keys(o).length || reserveChanged ? "바꿨어요. 지난 기록에도 그대로 보여요" : "원래대로 돌렸어요")) { await pullRules(draft.key, draft.pull); setDraft(null); }
      return;
    }
    const item = { key: draft.key || newCategoryKey(), label, group: draft.group, paced: draft.paced, ...(draft.emoji.trim() ? { emoji: draft.emoji.trim() } : {}), ...(draft.color ? { color: draft.color } : {}) };
    const exists = cfg.custom.some((c) => c.key === item.key);
    if (!(await askCategoryEdit(label))) return;
    const custom = exists
      ? cfg.custom.map((c) => (c.key === item.key ? { ...c, ...item, ...(draft.emoji.trim() ? {} : { emoji: undefined }), ...(draft.color ? {} : { color: undefined }) } : c)).map(stripUndefined)
      : [...cfg.custom, { ...item, createdAt: Date.now() }];
    if (await save({ ...cfg, custom, reserveFrom: reserveListWith(item.key, draft.reserve), noBudget: noBudgetListWith(item.key, draft.noBudget) }, exists ? "바꿨어요" : `'${label}' 항목을 만들었어요 🎉 예산 설정에서 예산도 정할 수 있어요`)) { await pullRules(item.key, draft.pull); setDraft(null); }
  });

  /**
   * ✏️ 항목을 고칠 때: 바뀐 것만 보여주고 물어봐요 (안 바뀌었으면 그냥 지나가요)
   * 새 항목이어도 정기 결제를 끌어오면 물어봐요 (그 정기 결제와 이번 달 기록의 항목이 바뀌어서)
   */
  const askCategoryEdit = async (label: string) => {
    if (!draft) return true;
    const before = draft.key ? CATEGORY_MAP[draft.key] : undefined;
    const rows: ChangeRow[] = [];
    if (before) {
      const was = draftOf(before); // 고치기 창을 열 때와 같은 기준 → 이모지 · 색을 비운 것도 바뀐 거예요
      const groupName = (g: string) => GROUPS.find((x) => x.key === g)?.label;
      const pace = (v: boolean) => (v ? "조금씩 자주" : "가끔 한 번에"); // 화면의 버튼 이름 그대로
      const onOff = (v: boolean) => (v ? "켬" : "끔");
      rows.push(
        ["이름", was.label, label],
        ["이모지", was.emoji, draft.emoji.trim()],
        ["묶음", groupName(was.group), groupName(draft.group)],
        ["쓰는 방식", pace(was.paced), pace(draft.paced)],
        was.color.toLowerCase() !== draft.color.toLowerCase() && (draft.color ? "색 바뀜" : "색 기본으로"),
        ["예비비에서 쓰기", onOff(was.reserve), onOff(draft.reserve)],
        ["예산 없이 정기 결제만", onOff(was.noBudget), onOff(draft.noBudget)]
      );
    }
    rules.filter((r) => draft.pull.includes(r.id)).forEach((r) => {
      const from = CATEGORY_MAP[normalizeCategory(r.category)]?.short;
      rows.push([`🔁 ${r.memo || "정기 결제"}`, from, label]);
    });
    const changes = changeText(rows);
    return !changes || confirm(editConfirm(changes));
  };

  /** 💰 예비비에서 쓰는 항목 목록에 넣고 빼기 */
  const noBudgetListWith = (key: string, on: boolean) => {
    const rest = cfg.noBudget.filter((k) => k !== key);
    return on && canBeNoBudget(key) ? [...rest, key] : rest;
  };
  const reserveListWith = (key: string, on: boolean) => {
    const rest = cfg.reserveFrom.filter((k) => k !== key);
    return on && canUseReserve(key) ? [...rest, key] : rest;
  };

  /** 🔗 고른 정기 결제를 이 항목으로 (이번 달에 이미 남긴 기록도 같이 옮겨요) */
  const pullRules = async (key: string, ids: string[]) => {
    if (!ids.length) return;
    try {
      await moveRecurringToCategory(ids, key);
      toast(`정기 결제 ${ids.length}개를 ${CATEGORY_MAP[key]?.short || "이 항목"}(으)로 옮겼어요 🔁`);
    } catch (err) {
      console.error("정기 결제 옮기기 오류:", err);
      toast("정기 결제를 옮기지 못했어요. 정기 결제 창에서 항목을 바꿔주세요");
    }
  };

  // ── 묶음 이름 바꾸기 · 추가 · 지우기 ──
  const submitGroup = useSubmitOnce(async (e: React.FormEvent) => {
    e.preventDefault();
    if (offlineBlocked() || !groupDraft) return;
    const label = groupDraft.label.trim().slice(0, GROUP_NAME_MAX);
    if (!label) { toast("이름을 적어주세요"); return; }
    if (GROUPS.some((g) => g.key !== groupDraft.key && g.label.toLowerCase() === label.toLowerCase())) { toast("같은 이름의 묶음이 이미 있어요"); return; }
    const key: GroupKey = groupDraft.key ?? "EXTRA";
    if (!groupDraft.key && GROUPS.length >= MAX_GROUPS) { toast(`묶음은 ${MAX_GROUPS}개까지 만들 수 있어요`); return; }
    const orig = builtinGroup(key);
    const rest = cfg.groups.filter((g) => g.key !== key);
    // 기본 묶음을 원래 이름으로 돌리면 기록에서 빼요
    const groups = orig && orig.label === label ? rest : [...rest, { key, label }];
    const prevName = groupDraft.key ? GROUPS.find((g) => g.key === groupDraft.key)?.label || "" : "";
    if (groupDraft.key && prevName !== label && !(await confirm(editConfirm(changeText([["묶음 이름", prevName, label]]))))) return;
    if (await save({ ...cfg, groups }, groupDraft.key ? "묶음 이름을 바꿨어요" : `'${label}' 묶음을 만들었어요 · 항목을 만들거나 고칠 때 고를 수 있어요`)) setGroupDraft(null);
  });
  const removeGroup = async () => {
    if (!groupDraft || groupDraft.key !== "EXTRA") return;
    if (CATEGORIES.some((c) => c.group === "EXTRA")) { toast("이 묶음에 항목이 있어요. 항목을 다른 묶음으로 옮긴 뒤 지워주세요"); return; }
    if (!(await confirm({ title: "이 묶음을 지울까요?", message: "들어 있는 항목이 없어요.", okText: "지우기" }))) return;
    if (await save({ ...cfg, groups: cfg.groups.filter((g) => g.key !== "EXTRA") }, "묶음을 지웠어요")) setGroupDraft(null);
  };

  const startRemove = async (c: Category) => {
    if (offlineBlocked()) return;
    setBusy(true);
    try {
      const use = await categoryInUse(c.key);
      if (!use.txs && !use.rules) {
        setBusy(false);
        if (!(await confirm({ title: `'${c.short}' 항목을 지울까요?`, message: "아직 이 항목으로 남긴 기록이 없어요.", okText: "지우기" }))) return;
        await removeCategory(c.key, FALLBACK_CATEGORY, { ...cfg, custom: cfg.custom.filter((x) => x.key !== c.key), hidden: cfg.hidden.filter((k) => k !== c.key), reserveFrom: cfg.reserveFrom.filter((k) => k !== c.key), noBudget: cfg.noBudget.filter((k) => k !== c.key) });
        toast("지웠어요");
        return;
      }
      setMoveTo(FALLBACK_CATEGORY);
      setRemoving({ cat: c, ...use });
    } catch (err) {
      console.error("카테고리 확인 오류:", err);
      toast("확인하지 못했어요. 다시 시도해 주세요");
    } finally {
      setBusy(false);
    }
  };

  const confirmRemove = async () => {
    if (!removing) return;
    setBusy(true);
    try {
      const key = removing.cat.key;
      const r = await removeCategory(key, moveTo, { ...cfg, custom: cfg.custom.filter((x) => x.key !== key), hidden: cfg.hidden.filter((k) => k !== key), reserveFrom: cfg.reserveFrom.filter((k) => k !== key), noBudget: cfg.noBudget.filter((k) => k !== key) });
      toast(`기록 ${r.txs}건을 ${CATEGORY_MAP[moveTo]?.short || "다른 항목"}(으)로 옮기고 지웠어요`);
      setRemoving(null);
    } catch (err) {
      console.error("카테고리 삭제 오류:", err);
      toast("지우지 못했어요. 다시 시도해 주세요");
    } finally {
      setBusy(false);
    }
  };

  // ── 지우기: 옮길 곳 고르기 ──
  const removeView = (removing: { cat: Category; txs: number; rules: number }) => {
    const { cat, txs, rules } = removing;
    return (
      <Sheet title={`'${cat.short}' 지우기`} onClose={() => setRemoving(null)}
        footer={<>
          <button type="button" onClick={() => setRemoving(null)} className="px-4 py-3 rounded-xl bg-toss-bg text-sm font-bold text-toss-sub">취소</button>
          <button type="button" onClick={confirmRemove} disabled={busy} className="flex-1 py-3.5 rounded-2xl bg-toss-red text-white text-base font-bold disabled:opacity-60">{busy ? "옮기는 중..." : "옮기고 지우기"}</button>
        </>}>
        <p className="text-sm text-toss-text leading-relaxed">
          이 항목으로 남긴 기록 <b className="num">{txs}건</b>{rules ? <>, 정기 결제 <b className="num">{rules}개</b></> : null}이 있어요.
          <br />어느 항목으로 옮길까요? 예산도 같이 옮겨져요.
        </p>
        <p className="text-xs text-toss-sub mt-1.5">지우기 싫으면 목록에서 <b>숨기기</b>만 해도 돼요. 숨기면 지난 기록은 그대로 남아요.</p>
        <div className="grid grid-cols-2 gap-1.5 mt-4">
          {CATEGORIES.filter((c) => c.key !== cat.key).map((c) => (
            <button key={c.key} type="button" onClick={() => setMoveTo(c.key)}
              className={`py-2.5 px-3 rounded-xl text-sm font-semibold text-left truncate transition ${moveTo === c.key ? "bg-toss-blue text-white" : "bg-toss-bg text-toss-sub"}`}>{c.short}</button>
          ))}
        </div>
      </Sheet>
    );
  }

  // ── 묶음 이름 ──
  const groupView = (groupDraft: GroupDraft) => {
    const orig = groupDraft.key ? builtinGroup(groupDraft.key) : undefined;
    const isExtra = groupDraft.key === "EXTRA";
    return (
      <Sheet title={groupDraft.key ? "묶음 이름 바꾸기" : "새 묶음 만들기"} onClose={() => setGroupDraft(null)}
        footer={<>
          {isExtra ? (
            <button type="button" onClick={removeGroup} disabled={busy} className="px-4 py-3 rounded-xl bg-red-50 text-sm font-bold text-toss-red">지우기</button>
          ) : orig && groupDraft.label.trim() !== orig.label ? (
            <button type="button" onClick={() => setGroupDraft({ key: orig.key, label: orig.label })} className="px-4 py-3 rounded-xl bg-toss-bg text-sm font-bold text-toss-sub">원래대로</button>
          ) : (
            <button type="button" onClick={() => setGroupDraft(null)} className="px-4 py-3 rounded-xl bg-toss-bg text-sm font-bold text-toss-sub">취소</button>
          )}
          <button type="submit" form="groupForm" disabled={busy} className={primaryButton}>{busy ? "저장하는 중..." : groupDraft.key ? "저장하기" : "만들기"}</button>
        </>}>
        <form id="groupForm" onSubmit={submitGroup} className="space-y-3">
          <label htmlFor="groupLabel" className="block text-sm font-medium text-toss-sub">묶음 이름</label>
          <input id="groupLabel" autoFocus maxLength={GROUP_NAME_MAX} value={groupDraft.label} onChange={(e) => setGroupDraft((g) => (g ? { ...g, label: e.target.value } : g))}
            placeholder="예: 건강, 취미" className={inputClass} />
          <p className="text-xs text-toss-sub leading-relaxed">
            {orig ? <>기본 묶음이에요 (원래 이름: <b>{orig.label}</b>). 이름만 바뀌고 들어 있는 항목 · 기록 · 예산은 그대로예요.</>
              : `묶음은 ${MAX_GROUPS}개까지 만들 수 있어요. 항목을 만들거나 고칠 때 이 묶음을 고르면 들어가요.`}
          </p>
        </form>
      </Sheet>
    );
  }

  // ── 추가 · 고치기 ──
  const draftView = (draft: Draft) => {
    const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => (d ? { ...d, [k]: v } : d));
    // 기본 항목을 고칠 때: 원래 모습과 다른지
    const orig = draft.key ? builtinOriginal(draft.key) : undefined;
    const changed = !!orig && (draft.label.trim() !== orig.short || !!draft.emoji.trim() || draft.group !== orig.group || draft.paced !== orig.paced || !!draft.color);
    // 색: 새 항목은 다음 자리 색, 있던 항목은 그 항목 기본 색
    const baseColor = draft.key ? defaultCategoryColor(draft.key) : CATEGORY_PALETTE[(9 + CATEGORIES.filter((c) => c.custom).length) % CATEGORY_PALETTE.length];
    const inHere = (r: RecurringRule) => !!draft.key && normalizeCategory(r.category) === draft.key;
    const togglePull = (r: RecurringRule) => {
      if (inHere(r)) { toast("이미 이 항목이에요. 다른 항목에서 가져오면 그쪽으로 옮겨져요"); return; }
      set("pull", draft.pull.includes(r.id) ? draft.pull.filter((x) => x !== r.id) : [...draft.pull, r.id]);
    };
    return (
      <Sheet title={draft.key ? "항목 고치기" : "새 항목 만들기"} onClose={() => setDraft(null)}
        footer={<>
          {orig && changed ? (
            <button type="button" onClick={() => setDraft({ ...draft, key: orig.key, label: orig.short, emoji: "", group: orig.group, paced: orig.paced, color: "" })}
              className="px-4 py-3 rounded-xl bg-toss-bg text-sm font-bold text-toss-sub">원래대로</button>
          ) : (
            <button type="button" onClick={() => setDraft(null)} className="px-4 py-3 rounded-xl bg-toss-bg text-sm font-bold text-toss-sub">취소</button>
          )}
          <button type="submit" form="categoryForm" disabled={busy} className={primaryButton}>{busy ? "저장하는 중..." : draft.key ? "저장하기" : "만들기"}</button>
        </>}>
        <form id="categoryForm" onSubmit={submitDraft} className="space-y-5">
          {orig && (
            <p className="text-xs text-toss-sub leading-relaxed -mb-2">
              기본 항목이에요 (원래 이름: <b>{orig.label}</b>). 이름을 바꿔도 지난 기록 · 예산은 그대로 이어지고, 새 이름으로 보여요.
            </p>
          )}
          <div>
            <label htmlFor="catLabel" className="block text-sm font-medium text-toss-sub mb-1.5">이름</label>
            <div className="flex gap-2">
              <input id="catEmoji" aria-label="이모지" value={draft.emoji} onChange={(e) => set("emoji", [...e.target.value].slice(-2).join(""))} placeholder="🙂"
                className={`${inputClass} !w-14 text-center`} />
              <input id="catLabel" autoFocus maxLength={12} value={draft.label} onChange={(e) => set("label", e.target.value)} placeholder="예: 반려동물, 병원비" className={inputClass} />
            </div>
            <div className="flex gap-1 mt-2 overflow-x-auto pb-1">
              {EMOJI_IDEAS.map((e) => (
                <button key={e} type="button" onClick={() => set("emoji", e)} className={`w-9 h-9 shrink-0 rounded-xl text-lg ${draft.emoji === e ? "bg-toss-blueLight ring-2 ring-toss-blue" : "bg-toss-bg"}`}>{e}</button>
              ))}
            </div>
          </div>
          <div>
            <span className="block text-sm font-medium text-toss-sub mb-1.5">어느 묶음에 넣을까요?</span>
            {/* 묶음이 4개면 두 줄로 둘씩 (한 줄에 넷이면 이름이 잘려서) */}
            <div className={`grid gap-1.5 ${GROUPS.length > 3 ? "grid-cols-2" : "grid-cols-3"}`}>
              {GROUPS.map((g) => (
                <button key={g.key} type="button" onClick={() => set("group", g.key)}
                  className={`py-2.5 rounded-xl text-sm font-bold transition ${draft.group === g.key ? "bg-toss-blue text-white" : "bg-toss-bg text-toss-sub"}`}>{g.shortLabel}</button>
              ))}
            </div>
          </div>
          <div>
            <span className="block text-sm font-medium text-toss-sub mb-1.5">어떻게 쓰는 돈인가요?</span>
            <div className="grid grid-cols-2 gap-1.5">
              <button type="button" onClick={() => set("paced", true)} className={`py-2.5 px-3 rounded-xl text-left transition ${draft.paced ? "bg-toss-blue text-white" : "bg-toss-bg text-toss-sub"}`}>
                <span className="block text-sm font-bold">조금씩 자주</span><span className="block text-[11px] opacity-80">오늘 위치와 비교해요</span>
              </button>
              <button type="button" onClick={() => set("paced", false)} className={`py-2.5 px-3 rounded-xl text-left transition ${!draft.paced ? "bg-toss-blue text-white" : "bg-toss-bg text-toss-sub"}`}>
                <span className="block text-sm font-bold">가끔 한 번에</span><span className="block text-[11px] opacity-80">병원비 · 선물처럼</span>
              </button>
            </div>
          </div>
          {/* 🎨 색은 접어두고 '바꾸기'를 눌렀을 때만 (색 고르기가 창의 절반이라 · v3.1.106) */}
          <div>
            <button type="button" onClick={(e) => { setColorOpen((v) => !v); revealColor(e.currentTarget); }} aria-expanded={colorOpen}
              className="color-toggle w-full flex items-center justify-between px-1 py-1 text-sm font-medium text-toss-sub">
              <span className="flex items-center gap-2">🎨 색 <span className="inline-block w-5 h-5 rounded-full border border-black/10" style={{ background: draft.color || baseColor }} /></span>
              <span className="text-xs font-bold text-toss-blue">{colorOpen ? "접기" : "바꾸기 ›"}</span>
            </button>
            {colorOpen && <div ref={colorBox} className="mt-2"><ColorPicker value={draft.color || baseColor} isDefault={!draft.color} onChange={(c) => set("color", c)} onReset={() => set("color", "")} /></div>}
          </div>
          {/* 🔁 예산 없이 정기 결제만: 통신비 · 구독료처럼 매달 그냥 나가는 돈 (예산 설정에서 칸이 잠겨요) */}
          {(!draft.key || canBeNoBudget(draft.key)) && (
            <label className="flex items-start gap-2.5 cursor-pointer px-1">
              <input type="checkbox" id="catNoBudget" checked={draft.noBudget}
                onChange={(e) => setDraft((d) => (d ? { ...d, noBudget: e.target.checked, ...(e.target.checked ? { reserve: false } : {}) } : d))}
                className="w-4 h-4 mt-0.5 rounded text-toss-blue focus:ring-toss-blue shrink-0" />
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-toss-text">🔁 예산 없이 정기 결제만</span>
                <span className="block text-xs text-toss-sub mt-0.5">통신비 · 구독료처럼 · 예산 칸이 잠겨요</span>
              </span>
            </label>
          )}
          {/* 💰 예비비에서 쓰기: 예산 없이 가끔 큰돈이 나가는 항목 */}
          {(!draft.key || canUseReserve(draft.key)) && (
            <label className="flex items-start gap-2.5 cursor-pointer px-1">
              <input type="checkbox" id="catReserve" checked={draft.reserve} onChange={(e) => setDraft((d) => (d ? { ...d, reserve: e.target.checked, ...(e.target.checked ? { noBudget: false } : {}) } : d))}
                className="w-4 h-4 mt-0.5 rounded text-toss-blue focus:ring-toss-blue shrink-0" />
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-toss-text">💰 예비비에서 쓰기</span>
                <span className="block text-xs text-toss-sub mt-0.5">병원비 · 도서처럼 · 예비비 예산에서 같이 써요</span>
              </span>
            </label>
          )}
          {/* 🔗 정기 결제 연결: 항목과 정기 결제가 어긋나지 않게 여기서 바로 가져와요 */}
          {rules.length > 0 && (
            <div>
              <span className="block text-sm font-medium text-toss-sub mb-1.5">🔁 이 항목으로 나가는 정기 결제</span>
              <div className="space-y-1.5">
                {rules.map((r) => {
                  const here = inHere(r);
                  const on = here || draft.pull.includes(r.id);
                  const from = CATEGORY_MAP[normalizeCategory(r.category)];
                  return (
                    <button key={r.id} type="button" onClick={() => togglePull(r)} aria-pressed={on}
                      className={`cat-rule w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-left transition ${on ? "bg-toss-blueLight ring-1 ring-toss-blue/40" : "bg-toss-bg"}`}>
                      <span className="min-w-0">
                        <span className={`block text-sm font-semibold truncate ${on ? "text-toss-blue" : "text-toss-text"}`}>{on ? "✓ " : ""}{r.memo || from?.short}</span>
                        <span className="block text-[11px] text-toss-sub">{here ? "이 항목이에요" : on ? `${from?.short} → 여기로 옮겨요` : `지금: ${from?.short}`}</span>
                      </span>
                      <span className="text-sm font-bold num text-toss-text shrink-0">{formatKRW(Number(r.amount) || 0)}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </form>
      </Sheet>
    );
  }

  // ── 목록 ──
  const listView = () => (
    <Sheet title="카테고리 관리" subtitle="항목을 추가하거나, 안 쓰는 항목을 숨겨요" onClose={onClose}
      footer={<button type="button" id="addCategoryBtn" onClick={() => setDraft({ ...EMPTY })} className={primaryButton}>+ 새 항목 만들기</button>}>
      <div className="space-y-5">
        {/* ↕️ 묶음 머리의 ⠿ = 묶음째 위아래로 · 항목의 ⠿ = 같은 묶음 안에서도, 다른 묶음으로도 */}
        <div data-sort-group="__groups" data-cross-root className="space-y-5">
        {groups.map((g, gi) => {
          const items = itemsOf(g.key);
          // 끄는 항목이 다른 묶음으로 들어가려 하면 그 묶음 이름을 짚어줘요
          const target = drag.overGroup === g.key && drag.fromGroup !== g.key;
          return (
          <div key={g.key} data-sort-row={g.key} style={groupDrag.styleOf("__groups", gi)} className="category-group">
            <div data-cross={`head:${g.key}`} style={drag.styleOf(`head:${g.key}`)} className="group-head flex items-center gap-1.5">
              {groups.length > 1 && (
                <button type="button" aria-label={`${g.label} 묶음 순서 바꾸기`} disabled={busy} onPointerDown={(e) => groupDrag.start(e, "__groups", gi, groupKeys)} style={{ touchAction: "none" }}
                  className="group-handle -ml-1 w-6 h-6 shrink-0 flex items-center justify-center text-toss-muted text-base cursor-grab active:cursor-grabbing select-none">⠿</button>
              )}
              <span className={`px-2 py-0.5 rounded-md text-xs font-bold transition ${g.badge} ${target ? "ring-2 ring-toss-blue" : ""}`}>{g.label}</span>
              {g.renamed && <span className="text-[11px] text-toss-sub">원래: {builtinGroup(g.key)?.label}</span>}
              <button type="button" disabled={busy} onClick={() => setGroupDraft({ key: g.key, label: g.label })}
                className="group-rename ml-auto px-2 py-1 rounded-lg text-[11px] font-bold text-toss-sub bg-toss-bg">이름 바꾸기</button>
            </div>
            <div className="mt-2 divide-y divide-toss-border/70">
              {!items.length && (
                <p data-cross={`fixed:${g.key}`} style={drag.styleOf(`fixed:${g.key}`)}
                  className="group-empty py-2.5 text-xs text-toss-sub">아직 항목이 없어요 · 항목의 ⠿를 끌어 넣어요</p>
              )}
              {items.map((c) => {
                const hidden = isHiddenCategory(c.key);
                return (
                  <div key={c.key} data-cross={`row:${c.key}`} style={drag.styleOf(`row:${c.key}`)} className={`category-row flex items-center justify-between gap-2 py-2.5 ${hidden ? "opacity-50" : ""}`}>
                    {CATEGORIES.length > 1 && (
                      <button type="button" aria-label={`${c.short} 순서 바꾸기`} disabled={busy} onPointerDown={(e) => drag.start(e, c.key)} style={{ touchAction: "none" }}
                        className="sort-handle -ml-1 w-6 self-stretch shrink-0 flex items-center justify-center text-toss-muted text-base cursor-grab active:cursor-grabbing select-none">⠿</button>
                    )}
                    <div className="min-w-0 flex-1">
                      <span className="inline-block w-2.5 h-2.5 rounded-full mr-1.5 align-middle" style={{ background: categoryColor(c.key) }} />
                      <span className="text-sm font-semibold text-toss-text">{c.label}</span>
                      {isReserveMember(c.key) && <span className="ml-1.5 px-1.5 py-0.5 rounded text-[10px] font-bold bg-sky-50 text-sky-600 align-middle whitespace-nowrap">💰 예비비</span>}
                      {isNoBudget(c.key) && <span className="ml-1.5 px-1.5 py-0.5 rounded text-[10px] font-bold bg-gray-100 text-toss-sub align-middle whitespace-nowrap">🔁 정기 결제</span>}
                      {/* 원래 이름은 이름이 바뀌었을 때만 (묶음만 옮기면 "원래: 예비비"처럼 같은 이름이 나와서) */}
                      {!c.custom && cfg.overrides[c.key] && builtinOriginal(c.key) && c.label !== builtinOriginal(c.key)!.label && <span className="block text-[11px] text-toss-sub">원래: {builtinOriginal(c.key)?.label}</span>}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button type="button" disabled={busy} onClick={() => setDraft(draftOf(c))}
                        className="cat-edit px-2.5 py-1.5 rounded-lg bg-toss-bg text-xs font-bold text-toss-sub">고치기</button>
                      {c.custom && (
                        <button type="button" disabled={busy} onClick={() => startRemove(c)} className="px-2.5 py-1.5 rounded-lg bg-red-50 text-xs font-bold text-toss-red">지우기</button>
                      )}
                      {c.key !== FALLBACK_CATEGORY && (
                        <button type="button" disabled={busy} onClick={() => toggleHidden(c)}
                          className="px-2.5 py-1.5 rounded-lg bg-toss-bg text-xs font-bold text-toss-sub">{hidden ? "보이기" : "숨기기"}</button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          );
        })}
        </div>
        {GROUPS.length < MAX_GROUPS ? (
          <button type="button" id="addGroupBtn" disabled={busy} onClick={() => setGroupDraft({ key: null, label: "" })}
            className="w-full py-2.5 rounded-xl border border-dashed border-toss-border text-sm font-bold text-toss-sub active:opacity-70">+ 새 묶음 ({GROUPS.length}/{MAX_GROUPS})</button>
        ) : (
          <p className="text-xs text-toss-sub text-center">묶음은 {MAX_GROUPS}개까지예요</p>
        )}
        <p className="text-xs text-toss-sub leading-relaxed">
          기본 항목은 지울 수 없고 숨기기만 돼요 · 숨겨도 지난 기록은 그대로예요
        </p>
      </div>
    </Sheet>
  );

  // 한 단계 들어간 화면(고치기 · 묶음 이름 · 지우기)은 목록 위에: 밀어서 뒤로 갈 때 뒤에 목록이 보여요
  const inner = removing ? removeView(removing) : groupDraft ? groupView(groupDraft) : draft ? draftView(draft) : null;
  return <SheetLayers depth={inner ? 2 : 1} open top={inner ?? listView()} under={inner ? listView : undefined} />;
}

const stripUndefined = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
