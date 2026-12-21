// 🤵👰 태형 신랑감 등수 · 경은 주부 단수 (v3.2.134 · 12/20 태형)
// 점수 계산은 없어요. 서로 잘한 일이 있으면 상대의 등수를 직접 올려주고, 아쉬우면 내려요.
// 저장: `config/ranks` 문서 하나 { groom: { "YYYY-MM-DD": 1~9 }, wife: { "YYYY-MM-DD": 1~9 } }
//   - groom = 태형의 신랑감 등수 (1등이 최고 · 9등이 맨 아래)
//   - wife = 경은의 주부 단수 (9단이 최고 · 1단이 맨 아래)
//   - 날짜마다 그날 마지막으로 정한 값만 남아요. 기록이 없는 날은 그 전 값 그대로예요
import { toDateStr } from "../../lib/dates";

export type RankWho = "groom" | "wife";
export type RankLog = Record<string, number>;
export interface Ranks { groom: RankLog; wife: RankLog }

export const RANK_MIN = 1;
export const RANK_MAX = 9;
export const EMPTY_RANKS: Ranks = { groom: {}, wife: {} };

interface WhoInfo {
  person: "태형" | "경은";
  emoji: string;
  /** 등수 · 단수 앞뒤에 붙는 말 (신랑감 · 주부) */
  title: string;
  /** 가장 좋은 값 · 가장 나쁜 값 (신랑감은 1등이 최고, 주부는 9단이 최고) */
  best: number;
  worst: number;
  /** 아직 기록이 없을 때의 값: 맨 아래에서 시작해서 올려가요 */
  start: number;
  /** 칸 이름: 3등 · 7단 */
  unit: (n: number) => string;
  /** 한 줄 이름: 3등 신랑감 · 주부 7단 */
  full: (n: number) => string;
}

export const RANK_WHO: Record<RankWho, WhoInfo> = {
  groom: { person: "태형", emoji: "🤵", title: "신랑감", best: 1, worst: 9, start: 9, unit: (n) => `${n}등`, full: (n) => `${n}등 신랑감` },
  wife: { person: "경은", emoji: "👰", title: "주부", best: 9, worst: 1, start: 1, unit: (n) => `${n}단`, full: (n) => `주부 ${n}단` }
};
export const RANK_WHOS: RankWho[] = ["groom", "wife"];

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const isRank = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= RANK_MIN && v <= RANK_MAX;

/** Firestore에서 받은 값을 안전하게 (이상한 날짜 · 1~9 밖의 값은 버려요) */
export function normalizeRankLog(raw: unknown): RankLog {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: RankLog = {};
  for (const [date, v] of Object.entries(raw as Record<string, unknown>)) {
    if (DATE_RE.test(date) && isRank(v)) out[date] = v;
  }
  return out;
}

export function normalizeRanks(raw: unknown): Ranks {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return { groom: normalizeRankLog(o.groom), wife: normalizeRankLog(o.wife) };
}

export const hasRanks = (r: Ranks) => Object.keys(r.groom).length > 0 || Object.keys(r.wife).length > 0;

/** 좋을수록 큰 값 (1 맨 아래 ~ 9 최고): 신랑감은 등수를 뒤집어요. 화면 위아래 · 올랐나 내려갔나를 같은 기준으로 */
export const levelOf = (who: RankWho, value: number) => (who === "groom" ? RANK_MAX + RANK_MIN - value : value);

/** 이 날짜까지 가장 마지막으로 정한 값 (없으면 null) */
export function valueOn(log: RankLog, date: string): number | null {
  let best: string | null = null;
  for (const d of Object.keys(log)) if (d <= date && (best === null || d > best)) best = d;
  return best === null ? null : log[best];
}

/** 지금 값: 기록이 없으면 맨 아래에서 시작 (신랑감 9등 · 주부 1단) */
export const currentRank = (who: RankWho, log: RankLog, date: string): number => valueOn(log, date) ?? RANK_WHO[who].start;

/** 한 칸 올리기(더 좋게) · 내리기. 맨 위 · 맨 아래에선 그대로 */
export function stepRank(who: RankWho, value: number, dir: "up" | "down"): number {
  const better = who === "groom" ? -1 : 1; // 신랑감은 숫자가 작아질수록 좋아요
  const next = value + (dir === "up" ? better : -better);
  return Math.min(RANK_MAX, Math.max(RANK_MIN, next));
}

export function addDays(date: string, delta: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return toDateStr(new Date(y, m - 1, d + delta));
}

/** 어제보다 몇 칸 올랐나 (+ 올랐어요 · − 내려갔어요 · 0 그대로) */
export function levelChange(who: RankWho, log: RankLog, today: string): number {
  const now = currentRank(who, log, today);
  const before = currentRank(who, log, addDays(today, -1));
  return levelOf(who, now) - levelOf(who, before);
}

export interface RankPoint {
  date: string;
  /** 기록이 시작되기 전엔 null */
  value: number | null;
  /** 이 날 값이 바뀌었어요 */
  changed: boolean;
}

/**
 * 그래프 첫날: span = 최근 며칠 (null이면 두 사람 중 더 먼저 시작한 기록부터)
 * 너무 짧으면 일주일로 늘려요
 */
export function rankRangeStart(logs: RankLog[], today: string, span: number | null): string {
  const firsts = logs.flatMap((l) => Object.keys(l)).sort();
  let from = span ? addDays(today, -(span - 1)) : firsts[0] ?? addDays(today, -6);
  if (from > today) from = today;
  if (from > addDays(today, -6)) from = addDays(today, -6);
  return from;
}

/** from ~ today 날짜별 점. 기록이 없는 날은 그 전 값을 이어가요 */
export function seriesFrom(log: RankLog, from: string, today: string): RankPoint[] {
  const out: RankPoint[] = [];
  let prev = valueOn(log, addDays(from, -1));
  for (let d = from; d <= today; d = addDays(d, 1)) {
    const value = valueOn(log, d);
    out.push({ date: d, value, changed: value !== null && value !== prev });
    prev = value;
  }
  return out;
}

/** 한 사람만 볼 때 (첫날도 그 사람 기록 기준) */
export const buildRankSeries = (log: RankLog, today: string, span: number | null): RankPoint[] =>
  seriesFrom(log, rankRangeStart([log], today, span), today);
