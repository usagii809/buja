// 🪟 창(시트) 열고 닫기: 한 단계 뒤로 · 닫힐 때 스르륵 · 휴대폰 '뒤로가기'로 한 단계씩 (App.tsx에서 옮겨옴 · v3.1.105)
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { BriefKind } from "../features/brief/calc";
import type { SearchState } from "../features/search/SearchSheet";
import type { Inflow, ListTarget, Transaction } from "../lib/types";
import { isIosHomeApp } from "../lib/homeApp";
import { SHEET_EXIT_MS } from "../ui/Sheet";
import { backLayerBusy, consumeBackLayerPop } from "./backLayer";

export type SheetKind =
  | { type: "expense"; tx?: Transaction; refundFor?: Transaction; copyFrom?: Transaction }
  | { type: "search"; state: SearchState }
  | { type: "year"; year: number }
  | { type: "categories" }
  | { type: "budget"; mode?: "default" }
  | { type: "recurring" }
  /** 💳 카드 등록 · 연회비 · 실적 목표 (나 탭) */
  | { type: "cards"; edit?: string }
  /** 💳 카드 하나: 이번 달 쓸 금액 · 남은 혜택 (홈 · v3.3.194) */
  | { type: "card"; id: string }
  /** 💳 그 카드의 혜택 하나: 어느 결제에서 받았는지 (v3.5.197) */
  | { type: "perk"; id: string; item: string }
  /** 💳 혜택 조건 전체 */
  | { type: "cardGuide"; id: string }
  /** 🎁 이벤트로 받을 돈: 모든 카드 · 하나(id = 카드, event = 이벤트) · 적기/고치기(event가 없으면 새로) */
  | { type: "events" }
  | { type: "event"; id: string; event: string }
  | { type: "eventForm"; id?: string; event?: string }
  /** ₿ 비트코인 모으기 (홈 · 나 탭) · edit = 고치기 */
  | { type: "coin"; edit?: boolean }
  /** 🏢 회사에서 받을 돈 (홈 · 태형만 · v3.7.202) */
  | { type: "company" }
  | { type: "lottery" }
  | { type: "coupons" }
  | { type: "patchNotes" }
  /** 🏆 우리 등수 (나 탭 › 알림과 화면 모드 사이) */
  | { type: "ranks" }
  | { type: "feed"; lastSeen: number }
  | { type: "goal"; goalId: string | null; mode: "deposit" | "edit"; prefill?: number }
  /** 💵 그 달 들어온 돈 목록 · 하나 고치기(없으면 새로) */
  | { type: "inflows"; ym: string }
  | { type: "inflow"; item?: Inflow }
  /** 📈 분석 › 흐름에서 항목 하나 크게 */
  | { type: "catTrend"; ym: string; key: string }
  /** 💳 보고 있는 달 전체 쓴 돈 (대출금 · 관리비까지 넣고 빼는 도넛) */
  | { type: "total"; ym: string }
  /** 📮 주간 · 월간 보고서 (key: 그 주 월요일 YYYY-MM-DD · 그 달 YYYY-MM) */
  | { type: "brief"; kind: BriefKind; key: string }
  /** 골라 본 내역: 항목(categories) 또는 하루(date) */
  | ({ type: "txlist"; ym: string } & ListTarget);
/** back: 닫으면(‹ 뒤로) 돌아갈 창 (예: 설정 → 카테고리 관리, 검색 → 기록) */
export type OpenSheet = (SheetKind & { back?: OpenSheet }) | null;
export const sheetDepth = (s: OpenSheet): number => (s ? 1 + sheetDepth(s.back ?? null) : 0);

export function useSheetNav() {
  const [sheet, setSheet] = useState<OpenSheet>(null);
  /** 한 단계 뒤로 (이전 창이 없으면 닫기) */
  const closeSheet = useCallback(() => setSheet((s) => s?.back ?? null), []);
  // 시트가 닫히면 0.22초 더 그려두고(아래로 스르륵) 빼요. 그리는 도중에 바로 바꿔서 시트가 깜빡이지 않게
  const [prevSheet, setPrevSheet] = useState<OpenSheet>(sheet);
  const [exitingSheet, setExitingSheet] = useState<OpenSheet>(null);
  if (sheet !== prevSheet) {
    setPrevSheet(sheet);
    setExitingSheet(sheet ? null : prevSheet);
  }
  useEffect(() => {
    if (!exitingSheet) return;
    // 👈 밀어서 닫은 창은 이미 화면 밖이라 바로 빼요 (남겨두면 안 보이는 판이 누른 걸 삼켜서 다시 안 열렸어요 · v3.2.178)
    const swiped = !!document.querySelector("[data-swiped]");
    const t = window.setTimeout(() => setExitingSheet(null), swiped ? 0 : SHEET_EXIT_MS);
    return () => window.clearTimeout(t);
  }, [exitingSheet]);
  /** 화면에 그릴 시트 (닫히는 중이면 방금 닫은 시트) */
  const view = sheet ?? exitingSheet;
  const closeAllSheets = useCallback(() => setSheet(null), []);
  /** 지금 창 위에 새 창 열기 (‹ 뒤로 누르면 지금 창으로 돌아와요) */
  const openOver = useCallback((next: SheetKind) => setSheet((cur) => ({ ...next, ...(cur ? { back: cur } : {}) })), []);

  const sheetNav = useMemo(() => ({ canGoBack: !!sheet?.back, closeAll: closeAllSheets }), [sheet, closeAllSheets]);

  // 📱 휴대폰 · 브라우저 '뒤로가기'로 창을 한 단계씩 닫아요 (앱을 나가지 않게).
  // 창이 열릴 때마다 방문 기록을 하나씩 쌓고, 버튼으로 닫으면 쌓은 만큼 되돌려요.
  const historyDepth = useRef(0);
  const ignorePops = useRef(0);
  const want = useRef(0);
  // 방문 기록을 창 깊이에 맞춰요. 되돌리는 중(history.go는 조금 늦게 끝나요)이면 끝난 뒤에 맞춰요:
  // 창을 닫자마자 새 창을 열면 되돌리기보다 새 기록이 먼저 쌓여서, 다음 '뒤로'에 앱 밖으로 나갔어요 (v3.1.108)
  const sync = useCallback(() => {
    if (isIosHomeApp()) return; // 아이폰 홈 화면 앱에선 기록을 안 쌓아요 (화면 끝에서 밀기를 아이폰이 뺏어가서)
    // 확인 창이 떠 있거나 그 기록을 되돌리는 중이면 끝난 뒤에 맞춰요 (backLayer.ts)
    if (ignorePops.current > 0 || backLayerBusy()) return;
    const depth = want.current;
    if (depth > historyDepth.current) {
      for (let i = historyDepth.current; i < depth; i++) window.history.pushState({ sheet: i + 1 }, "");
    } else if (depth < historyDepth.current) {
      ignorePops.current++;
      window.history.go(depth - historyDepth.current);
    }
    historyDepth.current = depth;
  }, []);
  useEffect(() => {
    want.current = sheetDepth(sheet);
    sync();
  }, [sheet, sync]);
  useEffect(() => {
    const onPop = () => {
      if (ignorePops.current > 0) { ignorePops.current--; sync(); return; }
      if (consumeBackLayerPop()) { sync(); return; }
      if (historyDepth.current === 0) return;
      historyDepth.current--;
      setSheet((s) => s?.back ?? null);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [sync]);

  return { sheet, setSheet, closeSheet, view, openOver, sheetNav };
}
