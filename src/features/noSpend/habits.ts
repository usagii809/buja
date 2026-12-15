// 💪 운동 · 🍺 금주 챌린지 (홈 무지출 챌린지 옆 탭 · 12/15 태형)
// - 운동: 운동한 날을 눌러서 표시해요
// - 금주: 시작한 날부터, 마신 날만 눌러요. 안 누른 날은 금주로 쳐요 (무지출처럼)
// 기록은 각자 프로필(profiles/{uid}.habits)에: 운동 · 금주는 사람마다 따로라서
import { toDateStr, type PeriodInfo } from "../../lib/dates";

export type HabitKind = "exercise" | "drink";

export interface Habits {
  /** 운동한 날 (YYYY-MM-DD) */
  exercise?: string[];
  /** 마신 날 */
  drink?: string[];
  /** 금주를 시작한 날 */
  drinkStart?: string;
}

/** 서버 값 정리 (모르는 값은 버려요) */
export function readHabits(raw: unknown): Required<Pick<Habits, "exercise" | "drink">> & Pick<Habits, "drinkStart"> {
  const h = (raw && typeof raw === "object" ? raw : {}) as Habits;
  const dates = (v: unknown) => (Array.isArray(v) ? v.filter((d): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d)) : []);
  return {
    exercise: dates(h.exercise),
    drink: dates(h.drink),
    ...(typeof h.drinkStart === "string" && /^\d{4}-\d{2}-\d{2}$/.test(h.drinkStart) ? { drinkStart: h.drinkStart } : {})
  };
}

/** 날짜 하나를 넣거나 빼요 (정렬해서) */
export function toggleDate(list: string[], date: string): string[] {
  return list.includes(date) ? list.filter((d) => d !== date) : [...list, date].sort();
}

const back = (date: string, n: number) => { const d = new Date(`${date}T00:00:00`); d.setDate(d.getDate() - n); return toDateStr(d); };

/** 운동: 오늘(또는 아직 안 했으면 어제)까지 연속 며칠 */
export function exerciseStreak(days: string[], today: string): { days: number; untilToday: boolean } {
  const set = new Set(days);
  const untilToday = set.has(today);
  let n = 0;
  let cur = untilToday ? today : back(today, 1);
  while (set.has(cur)) { n++; cur = back(cur, 1); }
  return { days: n, untilToday };
}

/** 금주: 오늘까지 연속 며칠째 (시작일부터 · 오늘 마셨으면 0) */
export function soberStreak(drinks: string[], start: string | undefined, today: string): number {
  if (!start || start > today) return 0;
  const set = new Set(drinks);
  let n = 0;
  let cur = today;
  while (cur >= start && !set.has(cur)) { n++; cur = back(cur, 1); }
  return n;
}

/** 이 달에 표시한 날 수 (운동한 날 · 마신 날) */
export function countInMonth(days: string[], period: Pick<PeriodInfo, "key">, today: string): number {
  return days.filter((d) => d.startsWith(`${period.key}-`) && d <= today).length;
}

/** 이 달 금주한 날 수 (시작일 ~ 오늘 중 안 마신 날) */
export function soberDaysInMonth(drinks: string[], start: string | undefined, period: Pick<PeriodInfo, "key" | "dim">, today: string): number {
  if (!start) return 0;
  const set = new Set(drinks);
  let n = 0;
  for (let d = 1; d <= period.dim; d++) {
    const ds = `${period.key}-${String(d).padStart(2, "0")}`;
    if (ds > today) break;
    if (ds >= start && !set.has(ds)) n++;
  }
  return n;
}
