// 🎟️ 바우처 · 할인: 카드 바우처나 할인으로 원래 가격보다 적게 낸 지출 (v3.2.161)
// - amount엔 실제로 낸 돈만 → 예산 · 저축 · 그래프 · 위젯 계산은 그대로 맞아요
// - 원래 가격은 listPrice에 따로 (내역 표시 · 검색 · 같은 지출 경고에만 써요)
import type { Transaction } from "./types";

/** 바우처 · 할인을 받은 기록인지 */
export const isDiscounted = (t: Pick<Transaction, "listPrice">) => (Number(t.listPrice) || 0) > 0;
