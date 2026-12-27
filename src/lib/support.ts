// 📚 자기계발비: 회사가 70%를 내주는 지출 (교육비 · 도서 · 헬스 … · 태형만 · v3.2.146)
// - 기록의 amount엔 내가 내는 30%만 저장해요 → 예산 · 저축 · 무지출 · 그래프 · 위젯 계산은 그대로 맞아요
// - 원래 가격은 fullPrice에 따로 (고칠 때 원래 가격이 다시 나오고, 스위치를 끄면 원래 가격으로 돌아가요)
import type { Transaction } from "./types";

/** 회사가 내주는 비율 (%) */
export const SUPPORT_PERCENT = 70;

/** 회사가 한 달에 내주는 한도 (원 · 매달 1일에 새로 · 넘은 만큼은 전부 내 부담 · v3.2.167) */
export const SUPPORT_LIMIT = 100_000;

/** 내가 내는 금액 (원 단위 반올림). 소수로 곱하면 끝자리가 틀릴 수 있어서 정수로 곱하고 나눠요. left = 그 달에 남은 회사 한도 */
export const myShare = (full: number, left = Infinity) =>
  full - Math.min(full - Math.round((full * (100 - SUPPORT_PERCENT)) / 100), Math.max(0, left));

/** 자기계발비로 쓴 기록인지 */
export const isSupported = (t: Pick<Transaction, "fullPrice">) => (Number(t.fullPrice) || 0) > 0;

/** 결제한 가격 (자기계발비면 원래 가격, 아니면 금액 그대로) */
export const paidPrice = (t: Pick<Transaction, "amount" | "fullPrice">) => (isSupported(t) ? Number(t.fullPrice) : Number(t.amount) || 0);

/** 회사가 내준 금액 (원래 가격 − 내 부담 · 자기계발비가 아니면 0) */
export const companyShare = (t: Pick<Transaction, "amount" | "fullPrice">) => (isSupported(t) ? Math.max(0, Number(t.fullPrice) - (Number(t.amount) || 0)) : 0);

/** 환불을 뺀 회사 금액. 환불은 내 부담 금액으로 적으니까, 내 부담을 돌려받은 비율만큼 회사 금액도 줄여요 */
export function netCompanyShare(t: Pick<Transaction, "id" | "amount" | "fullPrice">, refunds?: Map<string, number>): number {
  const mine = Number(t.amount) || 0;
  const back = refunds?.get(t.id) || 0;
  if (mine <= 0 || back <= 0) return companyShare(t);
  return Math.round((companyShare(t) * Math.max(0, mine - back)) / mine);
}

/** 그 달에 회사가 내준 자기계발비 합계 (refunds = 결제 id → 환불 합계 · exceptId = 지금 고치는 기록) */
export function supportUsed(txs: Iterable<Transaction>, ym: string, refunds?: Map<string, number>, exceptId?: string): number {
  let sum = 0;
  for (const t of txs) if (t.id !== exceptId && String(t.date).slice(0, 7) === ym) sum += netCompanyShare(t, refunds);
  return sum;
}
