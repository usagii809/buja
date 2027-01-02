// 📷 영수증 사진을 알림 서버(Worker)에 보내 읽어요 (v3.8.207)
// Claude API 키는 Worker에만 있어요. 사진은 앱에도 Worker에도 저장하지 않아요
import { useEffect, useState } from "react";
import { auth } from "../../lib/firebase";
import { toReceiptDataUrl } from "../../lib/image";
import { PUSH_WORKER_URL } from "../../lib/pushConfig";
import { store } from "../../lib/storage";
import type { ReceiptReply } from "./fill";

const E2E = import.meta.env.MODE === "e2e";
const url = (path: string) => `${PUSH_WORKER_URL.replace(/\/$/, "")}${path}`;
/** 화면 점검(가짜 DB 빌드)용: 서버를 부르지 않고 __receiptReply로 답해요 */
type Mock = { __receiptReply?: ReceiptReply | { error: string }; __receiptDelay?: number; __receipts?: { size: number; categories: unknown }[] };

// ── 버튼을 보여줄지: Worker에 키가 들어 있을 때만 (있다고 답한 뒤로는 앱을 다시 켤 때까지 안 물어봐요) ──
const READY = "receiptReady"; // 지난번 답 (다음엔 버튼이 바로 보이게)
let asked: Promise<boolean> | null = null;
const askReady = () => (asked ||= fetch(url("/"), { signal: AbortSignal.timeout(8000) })
  .then((r) => r.json()).then((j: { receipt?: boolean }) => { store.set(READY, j.receipt ? "1" : ""); if (!j.receipt) asked = null; return !!j.receipt; })
  .catch(() => { asked = null; return store.get(READY, "") === "1"; }));

export function useReceiptReady(wanted: boolean): boolean {
  const [ready, setReady] = useState(() => E2E || store.get(READY, "") === "1");
  useEffect(() => {
    if (!wanted || E2E || !PUSH_WORKER_URL) return;
    let alive = true;
    askReady().then((v) => { if (alive) setReady(v); });
    return () => { alive = false; };
  }, [wanted]);
  return wanted && ready;
}

const MESSAGES: Record<string, string> = {
  unreadable: "영수증을 못 읽었어요. 글씨가 잘 보이게 다시 찍어 주세요",
  credit: "이번 달 영수증 읽기 한도를 다 썼어요",
  nokey: "영수증 읽기가 아직 준비되지 않았어요",
  key: "영수증 읽기 설정을 확인해 주세요 (API 키)"
};
const BUSY = "지금은 영수증을 못 읽었어요. 잠시 뒤 다시 해 주세요";
export class ReceiptError extends Error {
  constructor(code: string) { super(MESSAGES[code] ?? BUSY); }
}

/** @throws ReceiptError (보여줄 문구). 창을 닫으면 job이 끊겨요 */
export async function readReceipt(file: File, categories: { key: string; label: string }[], today: string, job: AbortController): Promise<ReceiptReply> {
  let image: string;
  try { image = (await toReceiptDataUrl(file)).split(",")[1] || ""; } catch { throw new ReceiptError("unreadable"); }
  if (!image) throw new ReceiptError("unreadable");
  if (job.signal.aborted) throw new ReceiptError("busy"); // 사진을 줄이는 사이 닫았으면 안 보내요
  if (E2E) {
    const w = window as unknown as Mock;
    (w.__receipts ||= []).push({ size: image.length, categories });
    await new Promise((r) => setTimeout(r, w.__receiptDelay ?? 300));
    const a = w.__receiptReply ?? { error: "busy" };
    if ("error" in a) throw new ReceiptError(a.error);
    return a;
  }
  // (AbortSignal.any는 조금 지난 아이폰에 없어서, 오래 걸리면 요청만 따로 끊어요)
  const call = new AbortController();
  const stop = () => call.abort();
  const timer = setTimeout(stop, 60000);
  job.signal.addEventListener("abort", stop);
  try {
    const token = await auth.currentUser?.getIdToken();
    if (job.signal.aborted) throw new ReceiptError("busy");
    const res = await fetch(url("/receipt"), {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ image, categories, today }),
      signal: call.signal
    });
    const body = await res.json();
    if (!res.ok) throw new ReceiptError(String(body?.error));
    return body as ReceiptReply;
  } catch (err) {
    if (err instanceof ReceiptError) throw err;
    console.warn("영수증 읽기 참고:", err);
    throw new ReceiptError("busy");
  } finally {
    clearTimeout(timer);
    job.signal.removeEventListener("abort", stop);
  }
}
