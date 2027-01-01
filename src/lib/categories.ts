import type { Spender } from "./types";

export const ZERO_BUDGET = {
  income: 0,
  fixedLoan: 0,
  fixedMaintenance: 0,
  fixedEvents: 0,
  foodIngredients: 0,
  foodDining: 0,
  foodCafe: 0,
  livingTelecom: 0,
  livingTransport: 0,
  livingOther: 0,
  livingEvents: 0,
  livingReserve: 0,
  essentialConsumables: 0,
  essentialClothing: 0,
  // 📦 묶음 예산 (v3.1): 0이면 묶음 예산 없이 항목 합계 그대로
  grp_FOOD: 0,
  grp_LIVING: 0,
  grp_ESSENTIALS: 0,
  grp_EXTRA: 0
};
/** 기본 항목 + 직접 추가한 항목(c_로 시작하는 키)의 예산 */
export type Budget = typeof ZERO_BUDGET & { [key: string]: number };
export type BudgetKey = keyof typeof ZERO_BUDGET;
export const BUDGET_KEYS = Object.keys(ZERO_BUDGET) as BudgetKey[];

/** 묶음: 기본 3개 + 직접 추가하는 1개(EXTRA) · 합쳐서 4개까지 */
export type GroupKey = "FOOD" | "LIVING" | "ESSENTIALS" | "EXTRA";
/**
 * ✉️ 이 달부터 경조사비도 다른 지출과 똑같이 💸 지출(가용 예산 · 주간 보고서 · 오늘의 한마디 · 위젯)에 들어가요 (v3.2.191 · 2027-01-01 태형).
 * 2026년 12월까지는 따로 봤어요 (12/14). 지난 달 숫자가 안 바뀌게 달마다 그때 기준으로 계산해요
 */
export const EVENTS_IN_ALLOWANCE_FROM = "2027-01";
/** 그 달(YYYY-MM) 가용 예산과 따로 보는 항목 */
export const outsideAllowance = (ym: string): readonly string[] => (ym >= EVENTS_IN_ALLOWANCE_FROM ? [] : ["livingEvents"]);
export const inAllowance = (key: string, ym: string) => !outsideAllowance(ym).includes(key);
/**
 * ✉️ 그 달에만 예산을 잡는 항목: 경조사가 있는 달만 미리 적어요. 기본 예산(다음 달)으로는 안 넘어가요.
 * 매달 같은 예산을 잡으면 안 쓴 달엔 '아낀 돈', 쓴 달엔 '초과'로 틀려 보여서 (12/14 태형)
 */
export const MONTH_ONLY: readonly string[] = ["livingEvents"];
/** ✉️ 적은 경조사비만큼 그 달 예산이 저절로 늘어나는 달인지 (v3.5.199 · 2027-01-02 태형 · 지출 칸에 같이 들어가는 달부터) */
export const eventsAutoBudget = (ym: string) => ym >= EVENTS_IN_ALLOWANCE_FROM;
/** 기본 예산으로 쓸 때: 그 달에만 잡는 항목은 비워요 */
export const asDefaultBudget = (b: Budget): Budget => {
  const out = { ...b };
  MONTH_ONLY.forEach((k) => { out[k] = 0; });
  return out;
};

/** 기본 항목 9개 */
export type BuiltinCategoryKey =
  | "foodIngredients" | "foodDining" | "foodCafe"
  | "livingTelecom" | "livingTransport" | "livingOther"
  | "essentialConsumables" | "essentialClothing" | "livingEvents" | "livingReserve";
/** 기본 항목 키 또는 직접 추가한 항목 키 (c_xxxx) */
export type CategoryKey = string;

export interface Category {
  key: CategoryKey;
  label: string;
  short: string;
  group: GroupKey;
  /** true: 매일 조금씩 쓰는 항목(오늘 위치와 비교) / false: 한 번에 나가는 항목 */
  paced: boolean;
  /** 직접 추가한 항목 */
  custom?: boolean;
  emoji?: string;
  /** 직접 고른 색 (#RRGGBB · 없으면 기본 색) */
  color?: string;
}

export const BUILTIN_CATEGORIES: readonly Category[] = [
  { key: "foodIngredients", label: "식재료비", short: "식재료", group: "FOOD", paced: true },
  { key: "foodDining", label: "외식 · 배달", short: "외식·배달", group: "FOOD", paced: true },
  { key: "foodCafe", label: "카페 · 디저트", short: "카페·디저트", group: "FOOD", paced: true },
  { key: "livingTelecom", label: "통신비", short: "통신비", group: "LIVING", paced: false },
  { key: "livingTransport", label: "교통비", short: "교통비", group: "LIVING", paced: true },
  { key: "livingOther", label: "기타 생활비", short: "기타 생활", group: "LIVING", paced: true },
  { key: "essentialConsumables", label: "정기 소모품", short: "정기 소모품", group: "ESSENTIALS", paced: false },
  { key: "essentialClothing", label: "의류비", short: "의류", group: "ESSENTIALS", paced: false },
  // 💐 v2.9: 고정지출이던 경조사비를 그때그때 기록하는 항목으로 (색이 안 바뀌게 맨 뒤에 붙여요 · 화면에선 생활 묶음 맨 아래)
  { key: "livingEvents", label: "경조사비", short: "경조사비", group: "LIVING", paced: false },
  // 💰 v3.0.96: 예상 못 한 돈(병원비 · 도서처럼 예산 없이 기록만 하던 항목)을 받아주는 예산 (맨 뒤에 붙여요 · 12/15 태형)
  { key: "livingReserve", label: "예비비", short: "예비비", group: "LIVING", paced: false }
];

/** 💰 예비비 항목 키 */
export const RESERVE_KEY = "livingReserve";
/** 예비비에서 쓰는 항목이 될 수 없는 것: 예비비 자신 · 그 달에만 예산을 잡는 경조사비 */
export const canUseReserve = (key: string) => key !== RESERVE_KEY && !MONTH_ONLY.includes(key);
const reserveMembers = new Set<string>();
/** 💰 이 항목 지출을 예비비 예산에서 쓰는지 (카테고리 관리에서 켜요) */
export const isReserveMember = (key: string) => reserveMembers.has(key);
export const reserveMemberKeys = () => [...reserveMembers];
/**
 * 🔁 예산 없이 정기 결제만 나가는 항목 (통신비 · 구독료처럼 매달 그냥 나가는 돈 · 12/15 태형).
 * 예산 설정에서 칸이 잠기고 0으로 저장돼요 (정기 결제가 고정지출인 2026년 12월부터 · 그 전 달은 예전처럼 칸이 있어요).
 * 계산은 저장된 값 그대로라 지난 달 결과가 안 바뀌어요. 묶음 나머지는 안 써요. 기록은 내역에서 그대로 봐요.
 */
export const DEFAULT_NO_BUDGET: readonly string[] = ["livingTelecom"];
const noBudgetKeys = new Set<string>(DEFAULT_NO_BUDGET);
export const isNoBudget = (key: string) => noBudgetKeys.has(key);
/** 정기 결제만으로 둘 수 있는 항목 (예비비 · 경조사비는 안 돼요) */
export const canBeNoBudget = (key: string) => key !== RESERVE_KEY && !MONTH_ONLY.includes(key);
/**
 * 🍩 도넛에서 예비비와 '예비비에서 쓰기' 항목은 한 묶음으로 넣고 빼요.
 * 예비비 예산이 그 항목들 지출을 받아주니까, 하나만 들어가면 남은 예산이 틀려 보여요 (v3.0.101)
 */
export const reserveUnit = (k: string): string[] => (k === RESERVE_KEY || reserveMembers.has(k) ? [RESERVE_KEY, ...reserveMembers] : [k]);
/** 고른 항목에 예비비 묶음을 맞춰요: 예비비가 있으면 그 항목들도, 없으면 그 항목들도 빼요 */
export function tieReserve(selected: Iterable<string>): Set<string> {
  const out = new Set(selected);
  const on = out.has(RESERVE_KEY);
  reserveMembers.forEach((k) => (on ? out.add(k) : out.delete(k)));
  return out;
}

// 🎨 항목 색: 직접 고른 색이 없으면 아래 순서대로 (항목을 넣고 빼도 색이 안 바뀌게 자리를 고정)
export const CATEGORY_PALETTE = ["#3182F6", "#F04452", "#FFB331", "#00B386", "#8B5CF6", "#EC4899", "#14B8A6", "#F97316", "#64748B", "#A3E635"];
const RESERVE_COLOR = "#0EA5E9";
export const isHexColor = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);
/** 이 항목의 기본 색 (직접 고른 색 무시) */
export function defaultCategoryColor(key: string): string {
  if (key === RESERVE_KEY) return RESERVE_COLOR;
  const b = BUILTIN_CATEGORIES.findIndex((c) => c.key === key);
  // 기본 항목 9개는 원래 자리, 직접 추가한 항목은 그 뒤로 이어서 (예비비가 생기기 전과 같은 색)
  // (순서를 바꿔도 색이 안 바뀌게 화면 순서가 아니라 만든 순서로 세요)
  const i = b >= 0 ? b : 9 + Math.max(0, customKeys.indexOf(key));
  return CATEGORY_PALETTE[i % CATEGORY_PALETTE.length];
}
/** 화면에 쓰는 항목 색 */
export const categoryColor = (key: string) => CATEGORY_MAP[key]?.color || defaultCategoryColor(key);

/**
 * 지금 쓰는 전체 항목 (기본 + 직접 추가, 숨긴 항목 포함).
 * 서버의 config/categories를 받으면 applyCategoryConfig가 이 배열을 그 자리에서 바꿔요.
 * 계산은 숨긴 항목도 포함해서 해요 (예전 기록이 사라지지 않게).
 */
export const CATEGORIES: Category[] = [...BUILTIN_CATEGORIES];
/** 직접 추가한 항목 키 (만든 순서 · 기본 색 자리용) */
const customKeys: string[] = [];

export interface GroupInfo {
  key: GroupKey;
  label: string;
  shortLabel: string;
  badge: string;
  text: string;
  /** 내역 탭 필터 이름 */
  filterLabel: string;
  /** 이름을 바꾼 기본 묶음 */
  renamed?: boolean;
  /** 직접 추가한 묶음 */
  custom?: boolean;
}

/** 묶음은 합쳐서 4개까지 (12/15 태형) */
export const MAX_GROUPS = 4;
export const GROUP_NAME_MAX = 8;

const BUILTIN_GROUPS: readonly GroupInfo[] = [
  { key: "FOOD", label: "식비", shortLabel: "식비", badge: "bg-blue-50 text-toss-blue", text: "text-toss-blue", filterLabel: "🍽️ 식비" },
  { key: "LIVING", label: "생활", shortLabel: "생활", badge: "bg-gray-100 text-toss-sub", text: "text-toss-sub", filterLabel: "🚌 생활" },
  { key: "ESSENTIALS", label: "생필품 · 의류", shortLabel: "생필품", badge: "bg-amber-50 text-amber-700", text: "text-amber-700", filterLabel: "🧻 생필품·의류" }
];
/** 직접 추가한 4번째 묶음의 색 */
const EXTRA_STYLE = { badge: "bg-violet-50 text-violet-600", text: "text-violet-600" };
export const builtinGroup = (key: string) => BUILTIN_GROUPS.find((g) => g.key === key);

/** 지금 쓰는 묶음 (이름을 바꾸거나 4번째를 추가하면 applyCategoryConfig가 그 자리에서 바꿔요) */
export const GROUPS: GroupInfo[] = [...BUILTIN_GROUPS];
const hasGroup = (k: unknown): k is GroupKey => GROUPS.some((g) => g.key === k);

export const CATEGORY_MAP: Record<CategoryKey, Category> = Object.fromEntries(CATEGORIES.map((c) => [c.key, c]));

// ── 직접 추가한 항목 ──
/** 서버 config/categories 문서 모양 */
export interface CategoryConfig {
  custom?: { key: string; label: string; group: GroupKey; paced?: boolean; emoji?: string; color?: string; createdAt?: number }[];
  /** 입력 화면에서 숨긴 항목 키 (기본 항목도 숨길 수 있어요) */
  hidden?: string[];
  /** 기본 항목을 고친 내용 (이름 · 이모지 · 묶음 · 쓰는 방식). 기록은 키로 이어져서 그대로예요 */
  overrides?: Record<string, CategoryOverride>;
  /** 묶음 이름 바꾸기 (기본 3개) + 직접 추가한 묶음(EXTRA). 묶음은 합쳐서 4개까지 */
  groups?: { key: GroupKey; label: string }[];
  /** 💰 예비비 예산에서 쓰는 항목 키 (병원비 · 도서처럼 예산 없이 가끔 나가는 돈) */
  reserveFrom?: string[];
  /** ↕️ 항목 순서 (예산 설정에서 끌어서 바꿔요 · 없는 항목은 원래 자리 뒤로) */
  order?: string[];
  /** 🔁 예산 없이 정기 결제만 나가는 항목 (예산 칸이 잠겨요 · 값이 없으면 통신비만) */
  noBudget?: string[];
  /** ↕️ 묶음 순서 (카테고리 관리에서 묶음 ⠿를 끌어서 · 없는 묶음은 원래 자리 뒤로 · v3.1.107) */
  groupOrder?: GroupKey[];
}

export interface CategoryOverride {
  label?: string;
  emoji?: string;
  group?: GroupKey;
  paced?: boolean;
  /** 🎨 직접 고른 색 (#RRGGBB) */
  color?: string;
}

const BUILTIN_MAP: Record<string, Category> = Object.fromEntries(BUILTIN_CATEGORIES.map((c) => [c.key, c]));
/** 기본 항목의 원래 모습 (되돌리기 · '원래 이름' 표시용) */
export const builtinOriginal = (key: string): Category | undefined => BUILTIN_MAP[key];
export const isBuiltinKey = (key: string) => key in BUILTIN_MAP;

/** 기본 항목에 고친 내용을 입혀요 */
function withOverride(c: Category, o: CategoryOverride | undefined): Category {
  if (!o || typeof o !== "object") return c;
  const label = String(o.label || "").trim().slice(0, 20);
  const emoji = o.emoji ? String(o.emoji).slice(0, 4) : "";
  const short = label || c.short;
  return {
    ...c,
    // 이름만 바꾸면 이름 그대로, 이름을 안 바꾸고 이모지만 붙이면 원래 긴 이름 앞에
    label: emoji ? `${emoji} ${label || c.label}` : label || c.label,
    short,
    group: hasGroup(o.group) ? o.group : c.group,
    paced: typeof o.paced === "boolean" ? o.paced : c.paced,
    ...(emoji ? { emoji } : {}),
    ...(isHexColor(o.color) ? { color: o.color.toUpperCase() } : {})
  };
}

const hiddenKeys = new Set<string>();
let categoryVersion = 0;
/** 항목 구성이 바뀔 때마다 1씩 올라가요 (화면 계산을 다시 하는 신호) */
export const getCategoryVersion = () => categoryVersion;

export const isCustomKey = (k: string) => /^c_[a-z0-9]{3,20}$/.test(k);

/** 서버에서 받은 항목 구성을 적용해요. 잘못된 값은 조용히 건너뛰어요 */
export function applyCategoryConfig(raw: unknown) {
  const cfg = (raw && typeof raw === "object" ? raw : {}) as CategoryConfig;
  // 묶음 먼저 (항목이 어느 묶음에 들어갈지 확인하려고)
  const names = new Map<GroupKey, string>();
  (Array.isArray(cfg.groups) ? cfg.groups : []).forEach((g) => {
    const label = String(g?.label || "").trim().slice(0, GROUP_NAME_MAX);
    if (label && (g.key === "EXTRA" || builtinGroup(g.key))) names.set(g.key, label);
  });
  GROUPS.splice(0, GROUPS.length,
    ...BUILTIN_GROUPS.map((g) => {
      const label = names.get(g.key);
      return label && label !== g.label ? { ...g, label, shortLabel: label, filterLabel: label, renamed: true } : g;
    }),
    ...(names.has("EXTRA") ? [{ key: "EXTRA" as const, label: names.get("EXTRA")!, shortLabel: names.get("EXTRA")!, filterLabel: names.get("EXTRA")!, custom: true, ...EXTRA_STYLE }] : []));
  // ↕️ 묶음 순서 (모든 화면이 GROUPS 순서를 따라가요)
  GROUPS.splice(0, GROUPS.length, ...sortGroups(GROUPS, cfg.groupOrder));
  const customs: Category[] = [];
  const seen = new Set<string>();
  (Array.isArray(cfg.custom) ? cfg.custom : []).forEach((c) => {
    if (!c || !isCustomKey(String(c.key)) || seen.has(c.key)) return;
    const label = String(c.label || "").trim().slice(0, 20);
    if (!label) return;
    seen.add(c.key);
    const emoji = c.emoji ? String(c.emoji).slice(0, 4) : undefined;
    customs.push({
      key: c.key,
      label: emoji ? `${emoji} ${label}` : label,
      short: label,
      group: hasGroup(c.group) ? c.group : "LIVING",
      paced: c.paced !== false,
      custom: true,
      ...(emoji ? { emoji } : {}),
      ...(isHexColor(c.color) ? { color: c.color.toUpperCase() } : {})
    });
  });
  const overrides = cfg.overrides && typeof cfg.overrides === "object" ? cfg.overrides : {};
  customKeys.splice(0, customKeys.length, ...customs.map((c) => c.key));
  CATEGORIES.splice(0, CATEGORIES.length, ...sortByOrder([...BUILTIN_CATEGORIES.map((c) => withOverride(c, overrides[c.key])), ...customs], cfg.order));
  Object.keys(CATEGORY_MAP).forEach((k) => delete CATEGORY_MAP[k]);
  CATEGORIES.forEach((c) => { CATEGORY_MAP[c.key] = c; });
  reserveMembers.clear();
  (Array.isArray(cfg.reserveFrom) ? cfg.reserveFrom : []).forEach((k) => { if (typeof k === "string" && k in CATEGORY_MAP && canUseReserve(k)) reserveMembers.add(k); });
  noBudgetKeys.clear();
  (Array.isArray(cfg.noBudget) ? cfg.noBudget : DEFAULT_NO_BUDGET).forEach((k) => { if (typeof k === "string" && k in CATEGORY_MAP && canBeNoBudget(k)) noBudgetKeys.add(k); });
  hiddenKeys.clear();
  (Array.isArray(cfg.hidden) ? cfg.hidden : []).forEach((k) => { if (k in CATEGORY_MAP && k !== FALLBACK_CATEGORY) hiddenKeys.add(k); });
  categoryVersion++;
}

/** ↕️ 정해둔 순서대로 (순서에 없는 항목 · 새로 만든 항목은 원래 자리대로 뒤에) */
function sortByOrder(list: Category[], order: unknown): Category[] {
  const keys = Array.isArray(order) ? order.filter((k): k is string => typeof k === "string") : [];
  if (!keys.length) return list;
  const rank = new Map(keys.map((k, i) => [k, i]));
  return list.map((c, i) => ({ c, i, r: rank.get(c.key) ?? Infinity }))
    .sort((a, b) => (a.r - b.r) || (a.i - b.i)).map((x) => x.c);
}

/** ↕️ 정해둔 묶음 순서대로 (순서에 없는 묶음은 원래 자리대로 뒤에) */
export function sortGroups<T extends { key: string }>(list: readonly T[], groupOrder: unknown): T[] {
  const keys = Array.isArray(groupOrder) ? groupOrder.filter((k): k is string => typeof k === "string") : [];
  const rank = new Map(keys.map((k, i) => [k, i]));
  return list.map((g, i) => ({ g, i, r: rank.get(g.key) ?? Infinity }))
    .sort((a, b) => (a.r - b.r) || (a.i - b.i)).map((x) => x.g);
}

/**
 * ↕️ 묶음 순서대로 다시 줄 세운 전체 항목 순서 (묶음 안 순서는 그대로).
 * 묶음을 넘어 옮기거나 묶음 순서를 바꾸면 이걸로 저장해서, 묶음 없이 늘어놓는 화면(도넛 · 정기 결제 항목 고르기)도 같은 순서가 돼요
 */
export function groupedOrder(order: string[], groupOf: (key: string) => string | undefined, groupKeys: string[]): string[] {
  const known = new Set(groupKeys);
  return [...groupKeys.flatMap((g) => order.filter((k) => groupOf(k) === g)), ...order.filter((k) => !known.has(groupOf(k) ?? ""))];
}

/** ↕️ 항목(key)을 다른 묶음(group)의 index번째로 옮긴 전체 순서 (묶음 순서대로 다시 줄 세워요) */
export function moveAcrossGroups(order: string[], groupOf: (key: string) => string | undefined, groupKeys: string[], key: string, group: string, index: number): string[] {
  const rest = groupedOrder(order.filter((k) => k !== key), groupOf, groupKeys);
  const inGroup = rest.filter((k) => groupOf(k) === group);
  const i = Math.max(0, Math.min(index, inGroup.length));
  // 묶음 안 index번째 항목 앞에, 끝이면 그 묶음 마지막 항목 뒤에 (빈 묶음이면 앞 묶음들 뒤에)
  const at = i < inGroup.length ? rest.indexOf(inGroup[i])
    : inGroup.length ? rest.indexOf(inGroup[inGroup.length - 1]) + 1
    : groupKeys.slice(0, groupKeys.indexOf(group)).reduce((n, g) => n + rest.filter((k) => groupOf(k) === g).length, 0);
  return [...rest.slice(0, at), key, ...rest.slice(at)];
}

/** ↕️ 항목의 묶음 바꾸기: 기본 항목은 overrides.group (원래 묶음이면 지워요), 직접 추가한 항목은 custom[].group */
export function withCategoryGroup(cfg: { custom: NonNullable<CategoryConfig["custom"]>; overrides: Record<string, CategoryOverride> }, key: string, group: GroupKey) {
  const orig = BUILTIN_MAP[key];
  if (!orig) return { overrides: cfg.overrides, custom: cfg.custom.map((c) => (c.key === key ? { ...c, group } : c)) };
  const { group: _old, ...rest } = cfg.overrides[key] || {};
  const o: CategoryOverride = group === orig.group ? rest : { ...rest, group };
  const overrides = { ...cfg.overrides };
  if (Object.keys(o).length) overrides[key] = o; else delete overrides[key];
  return { overrides, custom: cfg.custom };
}

/**
 * ↕️ 한 묶음 안에서 순서 바꾸기: 화면에 보이는 항목(shown)의 from번째를 to번째로.
 * 숨긴 항목 · 칸이 없는 항목(기본 예산의 경조사비)은 제자리에 두고, 보이는 항목끼리만 자리를 바꿔요
 */
export function moveInOrder(order: string[], shown: string[], from: number, to: number): string[] {
  if (from === to || from < 0 || to < 0 || from >= shown.length || to >= shown.length) return order;
  const next = [...shown];
  const [k] = next.splice(from, 1);
  next.splice(to, 0, k);
  const slots = shown.map((key) => order.indexOf(key)).filter((i) => i >= 0).sort((a, b) => a - b);
  if (slots.length !== shown.length) return order;
  const out = [...order];
  slots.forEach((slot, i) => { out[slot] = next[i]; });
  return out;
}

/** 모르는 항목은 여기로 모여요 (숨길 수 없어요) */
export const FALLBACK_CATEGORY = "livingOther";
export const isHiddenCategory = (k: string) => hiddenKeys.has(k);
/** 입력 화면에 보여줄 항목 (숨긴 항목 제외) */
export const visibleCategories = () => CATEGORIES.filter((c) => !hiddenKeys.has(c.key));
/** 예산 값 읽기 (직접 추가한 항목은 값이 없을 수 있어요) */
export const budgetOf = (b: Budget, key: string) => Number(b[key]) || 0;
/** 새 항목 키 */
export const newCategoryKey = () => `c_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

export const FIXED_FIELDS: [BudgetKey, string][] = [
  ["fixedLoan", "대출금"],
  ["fixedMaintenance", "관리비"]
];
/**
 * 예전 고정지출 경조사비 (2026년 11월까지). 12월부터는 변동지출 '경조사비'(livingEvents)로 기록해요.
 * 지난 달 예산엔 남아 있어서 계산에는 그대로 넣고, 예산 설정에선 값이 있을 때만 보여요
 */
export const LEGACY_FIXED_FIELDS: [BudgetKey, string][] = [["fixedEvents", "경조사비 (예전 고정지출)"]];

// 예전 키 하위 호환
const LEGACY_CATEGORY: Record<string, BuiltinCategoryKey> = {
  miscLiving: "livingOther",
  misc_living: "livingOther",
  essentialReserve: "essentialClothing"
};

export function normalizeCategory(key: string | undefined): CategoryKey {
  const k = (key && LEGACY_CATEGORY[key]) || key || "";
  return k in CATEGORY_MAP ? k : FALLBACK_CATEGORY;
}

export function normalizeSpender(s: string | undefined): Spender {
  if (s === "남편" || s === "태형") return "태형";
  if (s === "아내" || s === "경은") return "경은";
  return "공동";
}

export const SPENDERS: Spender[] = ["태형", "경은", "공동"];

export function normalizeBudget(raw: unknown): Budget {
  const normalized: Budget = { ...ZERO_BUDGET };
  if (!raw || typeof raw !== "object") return normalized;
  const r = raw as Record<string, unknown>;
  BUDGET_KEYS.forEach((k) => {
    if (r[k] !== undefined) normalized[k] = Number(r[k]) || 0;
  });
  // 직접 추가한 항목 예산 (항목 목록을 받기 전이어도 값은 지켜요)
  Object.keys(r).forEach((k) => { if (isCustomKey(k)) normalized[k] = Number(r[k]) || 0; });
  const legacyMisc = Number(r.miscLiving ?? r.misc_living) || 0;
  if (r.livingOther === undefined && legacyMisc > 0) normalized.livingOther = legacyMisc;
  if (r.essentialClothing === undefined && r.essentialReserve !== undefined) {
    normalized.essentialClothing = Number(r.essentialReserve) || 0;
  }
  return normalized;
}

export const fixedTotalOf = (b: Budget) => b.fixedLoan + b.fixedMaintenance + b.fixedEvents;

// ── 📦 묶음 예산 (v3.1 · 12/15 태형: A안) ──
// 묶음(생활 · 예비비 …)에 예산을 잡고, 그 밑 항목엔 세부 예산을 적을 수 있어요.
// 세부 예산을 안 적은 항목은 묶음의 '나머지'를 같이 써요 (💰 예비비와 같은 방식).
// 한 항목이 넘쳐도 묶음 안에서 메워져요: 예상 저축액은 묶음 단위로 max(묶음 예산, 묶음에서 쓴 돈).
// ✉️ 경조사비는 예산을 그 달에만 잡아서 묶음 예산에 안 들어가요.
/** 묶음 예산 키 (예산 문서에 grp_LIVING처럼) */
export const groupBudgetKey = (g: string) => `grp_${g}`;
export const groupBudgetOf = (b: Budget, g: string) => Number(b[groupBudgetKey(g)]) || 0;
/** 묶음 예산에 들어가는 항목 (경조사비처럼 그 달에만 예산을 잡는 항목은 빼요) */
export const groupMembers = (g: string) => CATEGORIES.filter((c) => c.group === g && !MONTH_ONLY.includes(c.key));

export interface GroupPlan {
  group: GroupKey;
  /** 적어둔 묶음 예산 */
  set: number;
  /** 세부 예산 합계 */
  subTotal: number;
  /** 실제로 쓰는 묶음 예산 = max(묶음 예산, 세부 예산 합계) */
  budget: number;
  /** 나머지 = 묶음 예산 − 세부 예산 (세부 예산이 없는 항목이 같이 써요) */
  remainder: number;
  /** 세부 예산이 넘치는 만큼 (예산 설정 경고용) */
  overSet: number;
  /** 나머지를 쓰는 항목 (세부 예산 없음 · 예비비에서 쓰는 항목은 예비비 쪽으로) */
  remainderKeys: string[];
  /** 이 묶음의 지출을 세는 항목 (예비비에서 쓰는 항목은 예비비 쪽으로) */
  units: string[];
}
/** 묶음 예산이 있으면 그 계획, 없으면 null (= 예전처럼 항목 합계) */
export function groupPlanOf(b: Budget, g: string): GroupPlan | null {
  const set = groupBudgetOf(b, g);
  if (set <= 0) return null;
  const members = groupMembers(g);
  const subTotal = members.reduce((t, c) => t + budgetOf(b, c.key), 0);
  // 🔁 정기 결제만 항목은 나머지를 안 써요 (예산과 상관없이 매달 나가는 돈)
  const units = members.filter((c) => !reserveMembers.has(c.key) && !noBudgetKeys.has(c.key)).map((c) => c.key);
  return {
    group: g as GroupKey, set, subTotal,
    budget: Math.max(set, subTotal),
    remainder: Math.max(0, set - subTotal),
    overSet: Math.max(0, subTotal - set),
    remainderKeys: units.filter((k) => budgetOf(b, k) <= 0),
    units
  };
}
/** 묶음 예산 계획 전부 (묶음 예산이 있는 묶음만) */
export const groupPlansOf = (b: Budget): GroupPlan[] => GROUPS.map((g) => groupPlanOf(b, g.key)).filter((p): p is GroupPlan => !!p);
/** 이 항목이 쓰는 나머지 (세부 예산 없이 묶음 나머지를 쓰면 그 계획) */
export function remainderPlanFor(b: Budget, key: string): GroupPlan | null {
  const c = CATEGORY_MAP[key];
  const plan = c ? groupPlanOf(b, c.group) : null;
  return plan && plan.remainderKeys.includes(key) ? plan : null;
}
/** 묶음의 예산: 묶음 예산이 있으면 그것, 없으면 항목 합계 (경조사비 포함 여부는 includeOutside) */
export function groupBudgetTotal(b: Budget, g: string, includeOutside = false): number {
  const plan = groupPlanOf(b, g);
  const outside = includeOutside ? CATEGORIES.filter((c) => c.group === g && MONTH_ONLY.includes(c.key)).reduce((t, c) => t + budgetOf(b, c.key), 0) : 0;
  return (plan ? plan.budget : groupMembers(g).reduce((t, c) => t + budgetOf(b, c.key), 0)) + outside;
}
/** 변동지출 예산 = 항목 예산 합계 + 묶음마다 나머지 */
export const variableBudgetOf = (b: Budget) =>
  CATEGORIES.reduce((s, c) => s + budgetOf(b, c.key), 0) + groupPlansOf(b).reduce((s, p) => s + p.remainder, 0);
export const plannedSavingsOf = (b: Budget) => b.income - fixedTotalOf(b) - variableBudgetOf(b);
