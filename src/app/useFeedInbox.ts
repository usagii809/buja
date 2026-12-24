// 💌 같이 보기: 소식 목록 · 안 읽은 수 · 알림으로 들어오면 바로 열기 · 앱 안 알림 (App.tsx에서 옮겨옴 · v3.1.105)
import { useEffect, useMemo, useRef, useState } from "react";
import { saveProfile } from "../data/db";
import { useFeedReactions, useFeedTxs, useRecentInflows, type HistoryFeed, type useCoupons, type useLottery, type useSharedData } from "../data/hooks";
import { buildFeed, countUnseen, type FeedItem } from "../features/feed/calc";
import type { LiveNote } from "../features/feed/LiveBanner";
import { feedItemMsg, splitMsg } from "../features/feed/notifyText";
import { getPrefs } from "../lib/prefs";
import type { Profile, Transaction } from "../lib/types";
import type { OpenSheet } from "./sheetNav";

const splitOf = (f: FeedItem) => (f.kind === "record" ? f.tx.splitId : undefined);

export function useFeedInbox({ uid, me, shared, hist, tickets, coupons, sheet, setSheet, toast }: {
  uid: string; me: Profile | null; shared: ReturnType<typeof useSharedData>;
  hist: HistoryFeed;
  tickets: ReturnType<typeof useLottery>; coupons: ReturnType<typeof useCoupons>["list"];
  sheet: OpenSheet; setSheet: (s: OpenSheet) => void; toast: (msg: string) => void;
}) {
  const user = { uid };
  // 💌 같이 보기: 상대 기록 + 내 기록에 달린 반응
  const { txs: feedTxs, loaded: feedLoaded } = useFeedTxs(hist);
  const feedReactions = useFeedReactions();
  const inflows = useRecentInflows();
  const feed = useMemo(() => buildFeed(feedTxs, user.uid, shared.profiles, 60, { tickets, coupons, goals: shared.goals, inflows, reactions: feedReactions }),
    [feedTxs, user.uid, shared.profiles, tickets, coupons, shared.goals, inflows, feedReactions]);
  // 읽은 시각은 계정(내 프로필 feedSeenAt) 하나만 기준 → 폰 · 웹 어디서 봐도 NEW · 새 소식 수가 같아요
  // (방금 연 시각은 계정에 저장되기 전까지 잠깐 이 화면에서만 들고 있어요)
  const [openedFeedAt, setOpenedFeedAt] = useState(0);
  // 처음 쓰는 계정이면 지난 소식이 한꺼번에 NEW로 뜨지 않게 하루 전부터 세요
  const [firstUseSeen] = useState(() => Date.now() - 86400000);
  const feedSeen = Math.max(openedFeedAt, Number(me?.feedSeenAt) || 0) || firstUseSeen;
  // 계정에 읽은 시각이 아직 없으면 지금 기준을 저장해서 다른 기기도 같은 기준으로 세게 해요
  useEffect(() => {
    if (me && !me.feedSeenAt) saveProfile(user.uid, { feedSeenAt: firstUseSeen }).catch((err) => console.warn("읽은 시각 저장 참고:", err));
  }, [me, user.uid, firstUseSeen]);
  const unseen = countUnseen(feed, feedSeen);
  // 💌 앱 안 알림이 이미 알고 있는 소식 id (처음 불러온 소식은 안 띄우려고)
  const liveKnown = useRef<Set<string> | null>(null);
  const feedToasted = useRef(false);
  useEffect(() => {
    // 내 프로필(계정에 저장된 읽은 시각)을 받은 뒤에만 알려줘요
    // 앱을 연 뒤에 온 소식은 아래 💌 앱 안 알림이 보여줘요
    // (기록 소식을 처음 받기 전엔 판단하지 않아요 · 안 그러면 0건으로 보고 넘어가요)
    if (!feedLoaded || feedToasted.current) return;
    if (liveKnown.current) { feedToasted.current = true; return; }
    if (!me || unseen === 0) return;
    feedToasted.current = true;
    const partnerName = shared.profiles.find((p) => p.uid !== user.uid)?.name || "상대";
    toast(`💌 ${partnerName} 님 새 소식 ${unseen}건이 있어요`);
  }, [unseen, me, feedLoaded, shared.profiles, user.uid, toast]);
  const markFeedSeen = () => {
    const t = Date.now();
    setOpenedFeedAt(t);
    saveProfile(user.uid, { feedSeenAt: t }).catch((err) => console.warn("읽은 시각 저장 참고:", err));
  };
  const openFeed = () => {
    setSheet({ type: "feed", lastSeen: feedSeen });
    markFeedSeen();
  };

  // 🔔 알림을 눌러서 들어오면 같이 보기를 바로 열어요 (?feed=1 · 이미 열린 앱이면 서비스 워커가 메시지로 알려줘요)
  const [wantFeed, setWantFeed] = useState(() => new URLSearchParams(window.location.search).get("feed") === "1");
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("feed")) {
      const url = new URL(window.location.href);
      url.searchParams.delete("feed");
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    }
    const onMsg = (e: MessageEvent) => { if (e.data?.type === "buja-open-feed") setWantFeed(true); };
    navigator.serviceWorker?.addEventListener("message", onMsg);
    return () => navigator.serviceWorker?.removeEventListener("message", onMsg);
  }, []);
  useEffect(() => {
    // 읽은 시각이 정확하도록 내 프로필을 받은 뒤에 열어요
    if (!wantFeed || !me) return;
    setWantFeed(false);
    feedToasted.current = true;
    if (sheet?.type !== "feed") openFeed();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantFeed, me]);
  // 💌 앱을 보고 있을 때 상대 소식이 새로 오면 아래에 살짝 띄워요
  // (처음 불러온 소식은 빼고 · 같이 보기를 보고 있으면 안 띄워요 · 설정에서 끈 알림 종류도 빼요)
  const [liveQueue, setLiveQueue] = useState<LiveNote[]>([]);
  useEffect(() => {
    if (!me || !feedLoaded) return;
    if (!liveKnown.current) { liveKnown.current = new Set(feed.map((f) => f.id)); return; }
    const known = liveKnown.current;
    const fresh = feed.filter((f) => !known.has(f.id));
    fresh.forEach((f) => known.add(f.id));
    if (sheet?.type === "feed" || document.visibilityState !== "visible") return;
    let mute: string[] = [];
    mute = getPrefs().pushMute || [];
    const notes = fresh
      // 상대가 쓴 쿠폰은 전체 화면(CouponAlert)이 알려줘요
      .filter((f) => !f.mine && f.kind !== "coupon" && f.at > Date.now() - 5 * 60000)
      // 🧾 나눠 적은 기록은 한 번만 (전체 금액 + 항목마다 얼마인지)
      .filter((f, i, all) => !splitOf(f) || all.findIndex((x) => splitOf(x) === splitOf(f)) === i)
      .map((f) => {
        const parts = splitOf(f) ? fresh.filter((x) => splitOf(x) === splitOf(f)).map((x) => (x as { tx: Transaction }).tx) : [];
        return { f, msg: f.kind === "record" && parts.length > 1 ? splitMsg(f.who, { ...f.tx, amount: parts.reduce((s, t) => s + t.amount, 0) }, parts) : feedItemMsg(f) };
      })
      .filter(({ msg }) => !mute.includes(msg.kind))
      .sort((a, b) => a.f.at - b.f.at);
    if (!notes.length) return;
    const partnerProfile = shared.profiles.find((p) => p.uid !== user.uid) || null;
    // 한꺼번에 많이 오면(오프라인 뒤 등) 한 줄로 묶어요
    const add: LiveNote[] = notes.length > 3
      ? [{ id: `many_${Date.now()}`, title: `💌 ${notes[0].f.who} 님 새 소식 ${notes.length}건`, body: "눌러서 같이 보기", profile: partnerProfile }]
      : notes.map(({ f, msg }) => ({ id: f.id, title: msg.title, body: msg.body, profile: partnerProfile }));
    setLiveQueue((q) => [...q, ...add].slice(-5));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feed, me, feedLoaded]);

  // 같이 보기를 열면 쌓여 있던 앱 안 알림은 버려요
  useEffect(() => { if (sheet?.type === "feed") setLiveQueue([]); }, [sheet?.type]);

  return { feed, feedTxs, feedLoaded, unseen, openFeed, markFeedSeen, liveQueue, setLiveQueue };
}
