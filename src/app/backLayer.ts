// 🔙 창 위에 뜨는 확인 창("지울까요?")도 휴대폰 · 브라우저 '뒤로가기'로 닫아요 (v3.1.120).
// 확인 창이 뜨면 방문 기록을 하나 쌓고, '뒤로'를 누르면 취소로 닫아요 (뒤의 창은 그대로).
// 버튼으로 닫으면 쌓은 기록을 되돌리고, 그 '뒤로'는 창 쪽(sheetNav)에서 무시해요.
// 방문 기록 이벤트는 sheetNav의 popstate 한 곳에서 받아요 (순서가 꼬이지 않게).

import { isIosHomeApp } from "../lib/homeApp";

let open = false;
let onBack: (() => void) | null = null;
let skip = 0;

/** 확인 창이 뜰 때 불러요. 돌려받은 함수는 버튼으로 닫을 때 불러요 (이미 '뒤로'로 닫혔으면 아무것도 안 해요) */
export function openBackLayer(handler: () => void): () => void {
  if (isIosHomeApp()) return () => { /* 아이폰 홈 화면 앱은 방문 기록을 안 써요 */ };
  window.history.pushState({ layer: true }, "");
  open = true;
  onBack = handler;
  let done = false;
  return () => {
    if (done) return;
    done = true;
    if (!open) return;
    open = false;
    onBack = null;
    skip++;
    window.history.back();
  };
}

/** 확인 창이 떠 있거나 되돌리는 중이면 창 쪽 방문 기록은 잠시 기다려요 */
export function backLayerBusy(): boolean {
  return open || skip > 0;
}

/** popstate가 확인 창 몫이면 처리하고 true */
export function consumeBackLayerPop(): boolean {
  if (skip > 0) { skip--; return true; }
  if (open) {
    open = false;
    const f = onBack;
    onBack = null;
    f?.();
    return true;
  }
  return false;
}
