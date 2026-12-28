// 🔔 알림(웹 푸시): 이 기기를 알림 받을 기기로 등록하고, 상대에게 알림을 보내요
import { deleteDoc, getDocs, query, setDoc, updateDoc, where } from "firebase/firestore";
import { refs } from "../data/db";
import { auth } from "./firebase";
import { PUSH_WORKER_URL, VAPID_PUBLIC_KEY } from "./pushConfig";
import { getPrefs } from "./prefs";

/** 알림 종류 (설정에서 종류별로 끌 수 있어요) */
export const PUSH_KINDS = [
  ["record", "기록"],
  ["reaction", "반응"],
  ["lottery", "복권"],
  ["coupon", "쿠폰"],
  ["goal", "저축"],
  ["report", "보고서"]
] as const;
export type PushKind = (typeof PUSH_KINDS)[number][0];

export interface PushMessage {
  kind: PushKind;
  title: string;
  body?: string;
  /** 같은 tag 알림은 하나로 합쳐져요 */
  tag?: string;
}

const SUB_ID_KEY = "pushSubId";
/** 이 기기가 새로 등록됐을 때 (설정의 "○○에서 받아요"를 다시 읽어요) */
export const PUSH_DEVICE_EVENT = "buja-push-device";
const store = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* 저장 못 해도 괜찮아요 */ } },
  del: (k: string) => { try { localStorage.removeItem(k); } catch { /* 무시 */ } }
};

/**
 * 이 기기에서 알림을 받을 수 있는지
 * - ok: 가능
 * - install: 아이폰 Safari → 홈 화면에 추가한 앱에서만 돼요
 * - unsupported: 이 브라우저는 안 돼요
 */
export type PushSupport = "ok" | "install" | "unsupported";
export function pushSupport(): PushSupport {
  if (typeof window === "undefined") return "unsupported";
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (ios && !standalone) return "install";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "unsupported";
  return "ok";
}

export const pushReady = () => !!PUSH_WORKER_URL;

/** 이 기기가 지금 알림을 받고 있는지 */
export async function isPushOn(): Promise<boolean> {
  if (pushSupport() !== "ok" || Notification.permission !== "granted" || !store.get(SUB_ID_KEY)) return false;
  const reg = await navigator.serviceWorker.getRegistration();
  return !!(await reg?.pushManager.getSubscription());
}

function keyBytes(b64u: string) {
  const s = atob(b64u.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (b64u.length % 4)) % 4));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

async function subId(endpoint: string) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(endpoint));
  return Array.from(new Uint8Array(hash).slice(0, 12), (b) => b.toString(16).padStart(2, "0")).join("");
}

function deviceName() {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return "iPhone";
  if (/iPad|Macintosh/.test(ua) && navigator.maxTouchPoints > 1) return "iPad";
  if (/Android/.test(ua)) return "Android";
  if (/Windows/.test(ua)) return "Windows";
  if (/Mac/.test(ua)) return "Mac";
  return "기기";
}

/**
 * 알림 켜기 (버튼을 누른 순간에 불러야 해요 · 아이폰은 그래야 허락 창이 떠요)
 * 반환: on = 켜짐 / denied = 허락 안 함 / error = 실패
 */
export async function enablePush(uid: string, mute: PushKind[] = (getPrefs().pushMute || []) as PushKind[]): Promise<"on" | "denied" | "error"> {
  const perm = await Notification.requestPermission();
  if (perm !== "granted") return "denied";
  try {
    // 서비스 워커가 아직 안 깔렸으면 기다리되, 10초 넘으면 포기 (버튼이 계속 '처리 중'에 머물지 않게)
    const reg = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<never>((_, rej) => setTimeout(() => rej(new Error("서비스 워커 준비 시간 초과")), 10000))
    ]);
    const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC_KEY) }));
    const j = sub.toJSON();
    const id = await subId(sub.endpoint);
    await setDoc(refs.pushSub(id), { uid, endpoint: sub.endpoint, p256dh: j.keys?.p256dh || "", auth: j.keys?.auth || "", device: deviceName(), mute, createdAt: Date.now() });
    store.set(SUB_ID_KEY, id);
    window.dispatchEvent(new Event(PUSH_DEVICE_EVENT));
    resendBriefs();
    return "on";
  } catch (err) {
    console.error("알림 켜기 오류:", err);
    return "error";
  }
}

/** 알림 끄기 (이 기기만) */
export async function disablePush() {
  const id = store.get(SUB_ID_KEY);
  store.del(SUB_ID_KEY);
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    await (await reg?.pushManager.getSubscription())?.unsubscribe();
  } catch (err) { console.warn("알림 끄기 참고:", err); }
  if (id) await deleteDoc(refs.pushSub(id)).catch((err) => console.warn("알림 기기 지우기 참고:", err));
}

/**
 * 🔔 알림 켜짐/꺼짐은 계정 하나로 (prefs.pushOn) → 폰 · 웹이 같아요
 * 이 기기를 계정 설정에 맞춰요. 앱을 열 때와 다른 기기에서 바꿨을 때 불러요.
 * - 켜짐인데 이 기기가 아직 안 받고 있으면: 이미 허락한 기기면 조용히 등록 (아직 안 물어본 기기는 askPushOnTap이 화면을 처음 누를 때 물어봐요)
 * - 꺼짐이면: 이 기기 등록을 지워요
 * - 아직 정한 적 없으면(예전 버전): 이 기기가 받고 있으면 켜짐으로 저장
 */
export async function syncPushDevice(uid: string, want: boolean | undefined, save: (on: boolean) => void) {
  if (!pushReady() || pushSupport() !== "ok") return;
  const here = await isPushOn().catch(() => false);
  if (want === undefined) { if (here) save(true); return; }
  if (want && !here && Notification.permission === "granted") await enablePush(uid);
  if (!want && here) await disablePush();
}

/**
 * 계정은 켜짐인데 이 기기에 아직 안 물어봤으면, 화면을 처음 누를 때 허락 창을 띄워요 (v3.2.181)
 * 아이폰 · 브라우저는 손으로 누른 순간에만 허락 창을 띄워줘서 '여는 즉시'는 안 돼요.
 * 앱을 연 동안 한 번만 물어보고, 허락/거절을 정한 기기엔 다시 안 물어봐요. 반환: 그만 기다리기
 */
export function askPushOnTap(uid: string, done: (r: "on" | "denied" | "error") => void): () => void {
  if (!pushReady() || pushSupport() !== "ok" || Notification.permission !== "default") return () => {};
  const stop = () => document.removeEventListener("click", onTap, true);
  const onTap = (e: MouseEvent) => {
    // 알림 칸(켜기/끄기 · 종류)을 누를 땐 그 일만 해요 · 오프라인이면 등록을 못 하니 다음에
    if (!e.isTrusted || !navigator.onLine || (e.target as Element | null)?.closest?.("#notifyRow")) return;
    stop();
    if (Notification.permission !== "default") return;
    void enablePush(uid).then(done);
  };
  document.addEventListener("click", onTap, true);
  return stop;
}

/** 내 모든 기기 알림 끄기 (계정에서 끄면 다른 기기 등록도 같이 지워요) */
export async function disableAllPush(uid: string) {
  await disablePush();
  const snap = await getDocs(query(refs.pushSubs(), where("uid", "==", uid)));
  await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
  resendBriefs();
}

/** 알림 받는 내 기기 이름들 (설정에 보여줘요) */
export async function myPushDevices(uid: string): Promise<{ id: string; device: string; here: boolean }[]> {
  const snap = await getDocs(query(refs.pushSubs(), where("uid", "==", uid)));
  const mine = store.get(SUB_ID_KEY);
  return snap.docs.map((d) => ({ id: d.id, device: String(d.data().device || "기기"), here: d.id === mine }));
}

/** 안 받을 알림 종류를 내 모든 기기(폰 · 웹)에 똑같이 적용 */
export async function setPushMute(uid: string, mute: PushKind[]) {
  const snap = await getDocs(query(refs.pushSubs(), where("uid", "==", uid)));
  await Promise.all(snap.docs.map((d) => updateDoc(d.ref, { mute })));
  resendBriefs();
}

// ── 보내기 ──
let senderName = "";
/** 알림 문구에 들어갈 내 이름 (App에서 프로필을 받으면 넣어요) */
export const setPushSender = (name?: string) => { senderName = name || ""; };
export const pushSender = () => senderName || "상대";

/**
 * 상대 기기들에 알림 보내기 (실패해도 앱 사용엔 영향 없게 조용히)
 * 내 다른 기기에는 안 가요 · 상대가 그 종류를 꺼뒀으면 안 가요
 */
export async function notifyPartner(msg: PushMessage) {
  // 화면 점검(가짜 DB 빌드)에선 진짜 알림 서버를 부르지 않고 보낼 뻔한 알림만 모아둬요 (window.__pushes)
  if (import.meta.env.MODE === "e2e") {
    const w = window as unknown as { __pushes?: PushMessage[] };
    (w.__pushes ||= []).push(msg);
    return;
  }
  if (!PUSH_WORKER_URL || !navigator.onLine) return;
  try {
    const token = await auth.currentUser?.getIdToken();
    if (!token) return;
    await fetch(`${PUSH_WORKER_URL.replace(/\/$/, "")}/notify`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(msg),
      // 앱을 내리는 순간 보내는 알림(🏆 등수)은 화면이 멈춰도 마저 보내요
      keepalive: document.visibilityState === "hidden"
    });
  } catch (err) {
    console.warn("알림 보내기 참고:", err);
  }
}

// ── 📮 주간 · 월간 보고서 (v3.2.169) ──
// 월요일 · 1일 아침엔 앱이 꺼져 있으니, 보낼 문구를 미리 Worker에 올려둬요 (Worker가 정해진 시간에 보내요)
export interface BriefPush { id: string; title: string; body: string }
let lastBriefs: BriefPush[] | null = null;
let lastSent = "";

/** 문구가 바뀌었을 때만 올려요 (앱을 열면 한 번 · 기록을 고칠 때마다 조금 모아서). 실패해도 앱 사용엔 영향 없게 조용히 */
export async function uploadBriefs(briefs: BriefPush[], force = false) {
  lastBriefs = briefs;
  const body = JSON.stringify({ briefs });
  if (!force && body === lastSent) return;
  if (import.meta.env.MODE === "e2e") {
    (window as unknown as { __briefs?: BriefPush[] }).__briefs = briefs;
    lastSent = body;
    return;
  }
  if (!PUSH_WORKER_URL || !navigator.onLine) return;
  try {
    const token = await auth.currentUser?.getIdToken();
    if (!token) return;
    const res = await fetch(`${PUSH_WORKER_URL.replace(/\/$/, "")}/report`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body
    });
    if (res.ok) lastSent = body;
    else console.warn("보고서 올리기 참고:", res.status);
  } catch (err) {
    console.warn("보고서 올리기 참고:", err);
  }
}
/** 알림 받을 기기 · 종류가 바뀌면 Worker가 가진 기기 목록도 새로 */
function resendBriefs() { if (lastBriefs) void uploadBriefs(lastBriefs, true); }
