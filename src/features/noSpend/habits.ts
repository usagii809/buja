// 💪 운동 · 🍺 술 기록 (홈 무지출 카드 옆 탭 · 12/15 태형)
// 챌린지가 아니라 기록이에요: 시작일 · 연속 며칠 없이, 그날 있었던 일만 눌러서 남겨요
// - 운동: 운동한 날을 눌러요 (다시 누르면 지워요)
// - 술: 날짜를 누르면 '🍵 안 마셨어요 / 🍺 마셨어요 / 기록 지우기' 중에서 골라요 (눌러서 바로 바뀌면 잘못 눌러도 모르고 지나가서 · 12/15 태형). 고르지 않은 날은 기록 없음
// 기록은 각자 프로필(profiles/{uid}.habits)에: 사람마다 따로라서
import type { PeriodInfo } from "../../lib/dates";

export type HabitKind = "exercise" | "drink";

export interface Habits {
  /** 운동한 날 (YYYY-MM-DD) */
  exercise?: string[];
  /** 🍺 마신 날 */
  drink?: string[];
  /** 🍵 안 마신 날 */
  sober?: string[];
}

/** 서버 값 정리 (모르는 값은 버려요 · 예전 drinkStart도 무시) */
export function readHabits(raw: unknown): Required<Habits> {
  const h = (raw && typeof raw === "object" ? raw : {}) as Habits;
  const dates = (v: unknown) => (Array.isArray(v) ? v.filter((d): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d)) : []);
  return { exercise: dates(h.exercise), drink: dates(h.drink), sober: dates(h.sober) };
}

/** 날짜 하나를 넣거나 빼요 (정렬해서) */
export function toggleDate(list: string[], date: string): string[] {
  return list.includes(date) ? list.filter((d) => d !== date) : [...list, date].sort();
}

/** 🍺 그날 기록 */
export type DrinkMark = "sober" | "drink" | null;
export const drinkMarkOf = (h: Pick<Required<Habits>, "drink" | "sober">, date: string): DrinkMark =>
  h.drink.includes(date) ? "drink" : h.sober.includes(date) ? "sober" : null;

/** 🍺 그날 기록을 정해요 (null = 지우기 · 둘 중 한쪽에만 들어가요) */
export function setDrinkMark(h: Pick<Required<Habits>, "drink" | "sober">, date: string, mark: DrinkMark): { drink: string[]; sober: string[] } {
  const drink = h.drink.filter((d) => d !== date);
  const sober = h.sober.filter((d) => d !== date);
  if (mark === "sober") sober.push(date);
  else if (mark === "drink") drink.push(date);
  return { drink: drink.sort(), sober: sober.sort() };
}

/** 이 달에 표시한 날 수 (오늘까지) */
export function countInMonth(days: string[], period: Pick<PeriodInfo, "key">, today: string): number {
  return days.filter((d) => d.startsWith(`${period.key}-`) && d <= today).length;
}
