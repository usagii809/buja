// 📚 자기계발비: 회사가 70%를 내주는 지출 (교육비 · 도서 · 헬스 … · 태형만 · v3.2.146)
// - 기록의 amount엔 내가 내는 30%만 저장해요 → 예산 · 저축 · 무지출 · 그래프 · 위젯 계산은 그대로 맞아요
// - 원래 가격은 fullPrice에 따로 (고칠 때 원래 가격이 다시 나오고, 스위치를 끄면 원래 가격으로 돌아가요)
import type { Transaction } from "./types";

/** 회사가 내주는 비율 (%) */
export const SUPPORT_PERCENT = 70;

/** 내가 내는 금액 (원 단위 반올림). 소수로 곱하면 끝자리가 틀릴 수 있어서 정수로 곱하고 나눠요 */
export const myShare = (full: number) => Math.round((full * (100 - SUPPORT_PERCENT)) / 100);

/** 자기계발비로 쓴 기록인지 */
export const isSupported = (t: Pick<Transaction, "fullPrice">) => (Number(t.fullPrice) || 0) > 0;

/** 결제한 가격 (자기계발비면 원래 가격, 아니면 금액 그대로) */
export const paidPrice = (t: Pick<Transaction, "amount" | "fullPrice">) => (isSupported(t) ? Number(t.fullPrice) : Number(t.amount) || 0);
