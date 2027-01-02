// 📚 자기계발비: 회사가 70%를 내주는 지출 (교육비 · 도서 · 헬스 … · 태형만 · v3.2.146)
// - 기록의 amount엔 내가 내는 30%만 저장해요 → 예산 · 저축 · 무지출 · 그래프 · 위젯 계산은 그대로 맞아요
// - 원래 가격은 fullPrice에 따로 (고칠 때 원래 가격이 다시 나오고, 스위치를 끄면 원래 가격으로 돌아가요)
// 🏢 회사 지원 금액(companyPaid · 통신비 등 · v3.7.202): 비율 · 한도 없이 적은 금액 그대로. 자기계발비와 섞이지 않아요
// - 여기도 amount엔 내 부담만 있어서 예산 · 저축 · 위젯은 그대로 · 카드 실적만 전체 요금(paidPrice)으로 세요
import type { Transaction } from "./types";

type Shared = Pick<Transaction, "amount" | "fullPrice" | "companyPaid">;

/** 회사가 내주는 비율 (%) */
export const SUPPORT_PERCENT = 70;

/** 회사가 한 달에 내주는 한도 (원 · 매달 1일에 새로 · 넘은 만큼은 전부 내 부담 · v3.2.167) */
export const SUPPORT_LIMIT = 100_000;

/** 내가 내는 금액 (원 단위 반올림). 소수로 곱하면 끝자리가 틀릴 수 있어서 정수로 곱하고 나눠요. left = 그 달에 남은 회사 한도 */
export const myShare = (full: number, left = Infinity) =>
  full - Math.min(full - Math.round((full * (100 - SUPPORT_PERCENT)) / 100), Math.max(0, left));

/** 자기계발비로 쓴 기록인지 */
export const isSupported = (t: Pick<Transaction, "fullPrice">) => (Number(t.fullPrice) || 0) > 0;

/** 🏢 회사 지원 금액을 적은 기록인지 (통신비 등 · 자기계발비는 아니에요) */
export const isHelped = (t: Pick<Transaction, "fullPrice" | "companyPaid">) => !isSupported(t) && (Number(t.companyPaid) || 0) > 0;
/** 회사가 일부를 내주는 기록인지 (📚 자기계발비 · 🏢 회사 지원) */
export const isShared = (t: Pick<Transaction, "fullPrice" | "companyPaid">) => isSupported(t) || isHelped(t);

/** 전체 요금을 내 부담과 회사 금액으로 (지원이 요금보다 크면 요금만큼만 · 7만원 이하는 낸 만큼) */
export function splitBill(bill: number, help: number): { amount: number; companyPaid: number } {
  const companyPaid = Math.min(Math.max(0, help || 0), Math.max(0, bill || 0));
  return { amount: Math.max(0, bill || 0) - companyPaid, companyPaid };
}

/** 결제한 가격 (자기계발비면 원래 가격, 회사 지원이면 전체 요금, 아니면 금액 그대로) */
export const paidPrice = (t: Shared) => (isSupported(t) ? Number(t.fullPrice) : (Number(t.amount) || 0) + (isHelped(t) ? Number(t.companyPaid) : 0));

/** 회사가 내준 금액 (결제한 가격 − 내 부담 · 둘 다 아니면 0) */
export const companyShare = (t: Shared) => (isShared(t) ? Math.max(0, paidPrice(t) - (Number(t.amount) || 0)) : 0);

/** 환불을 뺀 회사 금액. 환불은 내 부담 금액으로 적으니까, 내 부담을 돌려받은 비율만큼 회사 금액도 줄여요 */
export function netCompanyShare(t: Shared & Pick<Transaction, "id">, refunds?: Map<string, number>): number {
  const mine = Number(t.amount) || 0;
  const back = refunds?.get(t.id) || 0;
  if (mine <= 0 || back <= 0) return companyShare(t);
  return Math.round((companyShare(t) * Math.max(0, mine - back)) / mine);
}

/** 그 달에 회사가 내준 자기계발비 합계 (🏢 회사 지원은 한도와 상관없어서 안 세요 · refunds = 결제 id → 환불 합계 · exceptId = 지금 고치는 기록) */
export function supportUsed(txs: Iterable<Transaction>, ym: string, refunds?: Map<string, number>, exceptId?: string): number {
  let sum = 0;
  for (const t of txs) if (isSupported(t) && t.id !== exceptId && String(t.date).slice(0, 7) === ym) sum += netCompanyShare(t, refunds);
  return sum;
}
