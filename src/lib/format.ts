/** 1,330,000원 */
export function formatKRW(amount: number): string {
  const num = Math.round(Number(amount) || 0);
  return `${num.toLocaleString("ko-KR")}원`;
}

/** 목록과 같은 부호: 쓴 돈(양수) "-12,300원" · 돌려받은 돈(음수) "+12,300원" · 0은 "0원". short면 formatShort 모양 */
export function formatFlow(amount: number, short = false): string {
  const n = Math.round(Number(amount) || 0);
  if (!n) return "0원";
  const body = short ? formatShort(Math.abs(n)) : formatKRW(Math.abs(n));
  return `${n > 0 ? "-" : "+"}${body}`;
}

/** 문장 속 금액은 짧게: 12,300 → "1만 2,300원", 500,000 → "50만원" */
export function formatShort(amount: number): string {
  const n = Math.round(Math.abs(Number(amount) || 0));
  const sign = Number(amount) < 0 ? "-" : "";
  if (n < 10000) return `${sign}${n.toLocaleString("ko-KR")}원`;
  const man = Math.floor(n / 10000);
  const rest = n % 10000;
  return `${sign}${man.toLocaleString("ko-KR")}만${rest ? " " + rest.toLocaleString("ko-KR") : ""}원`;
}

/** 달력 칸처럼 좁은 곳: 4,500 → "4,500", 32,000 → "3.2만", 200,000 → "20만" */
export function compactKRW(n: number): string {
  if (n < 10000) return n.toLocaleString("ko-KR");
  const v = n / 10000;
  return `${v >= 10 ? Math.round(v) : Math.round(v * 10) / 10}만`;
}

/** "1,234원" 같은 입력에서 숫자만 */
export function parseAmount(val: string | number | null | undefined): number {
  if (val === null || val === undefined) return 0;
  const digits = String(val).replace(/[^\d]/g, "");
  return digits ? parseInt(digits, 10) : 0;
}

/** 입력칸 표시용: 0이면 빈칸 */
export function formatAmountInput(num: number): string {
  const n = Number(num) || 0;
  return n > 0 ? n.toLocaleString("ko-KR") : "";
}

export const floor100 = (n: number) => Math.floor(Math.max(0, n) / 100) * 100;

/**
 * 💰 금액 자릿수 색 (메이플 상점처럼 큰 돈일수록 눈에 띄게)
 * 천 단위: 남색 · 만: 하늘색 · 십만: 초록 · 백만: 주황 · 천만 이상: 빨강
 * 환불은 금액 색 대신 회색 글씨 + ↩️ 배지로 구분해요
 */
export function moneyTone(amount: number): string {
  const n = Math.abs(Number(amount) || 0);
  if (n >= 10_000_000) return "text-rose-600 dark:text-rose-400";
  if (n >= 1_000_000) return "text-orange-500 dark:text-orange-400";
  if (n >= 100_000) return "text-green-600 dark:text-green-400";
  if (n >= 10_000) return "text-sky-600 dark:text-sky-400";
  return "text-blue-900 dark:text-blue-300";
}
