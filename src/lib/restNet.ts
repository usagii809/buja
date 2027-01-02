// 😴 화면이 숨으면 서버 연결을 쉬어요 (v3.8.208)
// 같은 PC에 부자를 여러 개 켜서 뒤에 숨겨두면, 브라우저가 숨은 화면의 시계를 늦춰서
// Firestore의 '대표 화면' 표시(5초마다 갱신)가 자꾸 끊겨요 → 숨은 화면끼리 대표를 뺏고, 뺏을 때마다 구독을 전부 다시 걸어요
// (2027-01-02에 이렇게 하루 무료 한도 5만 번을 넘겼어요). 그래서 숨은 화면은 아예 경쟁에 안 끼게 해요
import { setResting } from "./online";

/** 숨은 지 이만큼 지나면 쉬어요 (잠깐 다른 앱을 보고 올 땐 그대로) */
export const REST_AFTER = 60_000;

export interface RestNet {
  /** 아직 서버에 안 올라간 저장이 끝날 때까지 기다리기 */
  flush: () => Promise<unknown>;
  pause: () => Promise<unknown>;
  resume: () => Promise<unknown>;
}

// click · change · submit은 화면을 안 누르고 코드로 부른 것까지
const INPUTS = ["pointerdown", "keydown", "click", "input", "change", "submit"] as const;

/** 숨으면 1분 뒤 쉬고, 다시 보거나 누르면 바로 이어요. 그만 지켜보는 함수를 돌려줘요 */
export function restWhenHidden(net: RestNet): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let resting = false;
  // 기다리는 사이 다시 봤는지 (번호가 바뀌면 그 '쉬기'는 없던 일로)
  let turn = 0;
  const hidden = () => document.visibilityState === "hidden";
  const note = (err: unknown) => console.warn("연결 쉬기 참고:", err);

  const rest = async () => {
    const mine = turn;
    // 적어둔 기록이 폰 안에만 남지 않게, 다 올라간 뒤에 쉬어요 (인터넷이 없으면 안 끝나서 그대로 둬요)
    try { await net.flush(); } catch (err) {
      note(err);
      if (mine === turn) timer = setTimeout(() => void rest(), REST_AFTER); // 다음에 다시
      return;
    }
    if (mine !== turn || resting || !hidden()) return;
    resting = true;
    setResting(true);
    net.pause().catch(note);
  };
  const wake = () => {
    turn++;
    clearTimeout(timer);
    if (!resting) return;
    resting = false;
    setResting(false);
    net.resume().catch(note);
  };
  // 보고 있으면 잇기만, 숨어 있으면 지금부터 1분 (숨은 채 눌린 것 = 대화 옆 창에서 Claude가 쓰는 중)
  const check = () => {
    wake();
    if (hidden()) timer = setTimeout(() => void rest(), REST_AFTER);
  };

  check();
  document.addEventListener("visibilitychange", check);
  window.addEventListener("pageshow", check);
  INPUTS.forEach((k) => document.addEventListener(k, check, true));
  return () => {
    document.removeEventListener("visibilitychange", check);
    window.removeEventListener("pageshow", check);
    INPUTS.forEach((k) => document.removeEventListener(k, check, true));
    wake();
  };
}
