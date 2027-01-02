import { signOut } from "firebase/auth";
import { useEffect, useRef, useState } from "react";
import { exportBackup, importBackup, parseBackup, removeProfilePhoto, saveProfile } from "../../data/db";
import { CATEGORY_MAP, normalizeCategory, normalizeSpender, type Budget } from "../../lib/categories";
import { isDiscounted } from "../../lib/discount";
import { isHelped, isSupported, paidPrice } from "../../lib/support";
import { downloadCsv } from "../../lib/csv";
import { todayStr } from "../../lib/dates";
import { auth } from "../../lib/firebase";
import { formatShort } from "../../lib/format";
import { toAvatarDataUrl } from "../../lib/image";
import type { PayCard, Profile, RecurringRule, Transaction } from "../../lib/types";
import { Avatar } from "../../ui/Avatar";
import { useFeedback } from "../../ui/feedback";
import type { Coin } from "../coin/calc";
import { currentRank, RANK_WHO, RANK_WHOS, type Ranks } from "../rank/calc";
import { getThemePref, setThemePref, type ThemePref } from "../../lib/theme";
import { APP_BUILT_AT, APP_SHA, APP_VERSION, builtAtLabel, fetchServerVersion, isNewer, updateToLatest, type ServerVersion } from "../../lib/version";
import { useReveal } from "../../ui/reveal";
import { Sheet } from "../../ui/Sheet";
import { Segmented } from "../../ui/controls";
import { setPref, usePref } from "../../lib/prefs";
import { PUSH_DEVICE_EVENT, disableAllPush, disablePush, enablePush, isPushOn, myPushDevices, PUSH_KINDS, pushReady, pushSupport, setPushMute, type PushKind } from "../../lib/push";
import { offlineBlocked } from "../../lib/online";

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

interface Props {
  /** v3: '나' 탭 화면으로 (창 말고 페이지) */
  page?: boolean;
  /** 새 버전 알림(빨간 점)을 보고 열었는지 */
  toVersion?: boolean;
  uid: string;
  me: Profile | null;
  /** 로그인 계정으로 이름이 정해졌으면 고르는 버튼을 숨겨요 */
  nameLocked: boolean;
  email: string | null;
  ym: string;
  txs: Transaction[];
  defaultBudget: Budget;
  rules: RecurringRule[];
  onOpenRecurring: () => void;
  /** 💳 카드 등록 · 연회비 */
  cards?: PayCard[];
  onOpenCards?: () => void;
  /** ₿ 비트코인 모으기 */
  coin?: Coin | null;
  onOpenCoin?: () => void;
  onOpenCategories: () => void;
  /** 📋 업데이트 내역 */
  onOpenPatchNotes?: () => void;
  /** 🏆 우리 등수 (알림과 화면 모드 사이 한 줄) */
  ranks?: Ranks;
  ranksLoaded?: boolean;
  today?: string;
  onOpenRanks?: () => void;
  onClose: () => void;
  /** 🚀 바로 가기: 홈에서 스크롤해야 하던 일을 여기서 바로 */
  quick?: QuickAction[];
}

export interface QuickAction {
  key: string;
  emoji: string;
  label: string;
  run: () => void;
}

export function SettingsSheet({ uid, me, nameLocked, email, ym, txs, defaultBudget, rules, onOpenRecurring, cards = [], onOpenCards, coin, onOpenCoin, onOpenCategories, onOpenPatchNotes, ranks, ranksLoaded, today, onOpenRanks, onClose, toVersion, quick = [], page }: Props) {
  // 🔴 빨간 점을 보고 들어왔으면 맨 아래 '지금 업데이트'로 바로 내려가요
  useEffect(() => {
    if (!toVersion) return;
    const t = window.setTimeout(() => document.getElementById("appVersion")?.scrollIntoView({ behavior: "smooth", block: "center" }), 450);
    return () => window.clearTimeout(t);
  }, [toVersion]);
  const { toast, confirm } = useFeedback();
  const fileRef = useRef<HTMLInputElement>(null);
  const photoRef = useRef<HTMLInputElement>(null);
  const [photoBusy, setPhotoBusy] = useState(false);

  const changePhoto = async (file: File) => {
    if (offlineBlocked()) return;
    if (me?.photo && !(await confirm({ title: "프로필 사진을 바꿀까요?", message: "지금 사진은 사라져요.", okText: "바꾸기", danger: false }))) return;
    setPhotoBusy(true);
    try {
      await saveProfile(uid, { photo: await toAvatarDataUrl(file) });
      toast("프로필 사진을 바꿨어요 📸");
    } catch (err) {
      console.error("프로필 사진 오류:", err);
      toast("사진을 저장하지 못했어요. 다른 사진으로 해볼까요?");
    } finally {
      setPhotoBusy(false);
    }
  };
  const removePhoto = async () => {
    if (offlineBlocked()) return;
    if (!(await confirm({ title: "프로필 사진을 지울까요?", message: "지운 사진은 되돌릴 수 없어요.", okText: "지우기" }))) return;
    try { await removeProfilePhoto(uid); toast("사진을 지웠어요"); } catch { toast("지우지 못했어요"); }
  };
  const setName = async (name: "태형" | "경은") => {
    if (offlineBlocked()) return;
    try { await saveProfile(uid, { name }); toast(`반가워요, ${name}! 👋`); } catch { toast("저장하지 못했어요"); }
  };

  const exportCsv = () => {
    const rows = txs.map((tx) => [
      tx.date || "",
      normalizeSpender(tx.spender),
      CATEGORY_MAP[normalizeCategory(tx.category)].label,
      Number(tx.amount) || 0,
      tx.memo || "",
      tx.items || "",
      [tx.company ? "회사 돈" : tx.gift ? "상품권" : isSupported(tx) ? `자기계발비 (정가 ${tx.fullPrice}원)` : isHelped(tx) ? `회사 지원 ${tx.companyPaid}원 (요금 ${paidPrice(tx)}원)` : isDiscounted(tx) ? `바우처·할인 (정가 ${tx.listPrice}원)` : "", (Number(tx.amount) || 0) < 0 ? "환불" : ""].filter(Boolean).join(" · ")
    ]);
    downloadCsv(`태형경은가계부_${ym}.csv`, ["날짜", "지출주체", "카테고리", "금액", "사용처", "품목", "구분"], rows);
    toast("파일을 저장했어요");
  };

  const exportJson = async () => {
    try {
      const backup = await exportBackup(defaultBudget);
      download(new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" }), `태형경은가계부_전체백업_${todayStr()}.json`);
      toast("백업을 저장했어요");
    } catch (err) {
      console.error("백업 오류:", err);
      toast("백업하지 못했어요. 다시 시도해 주세요");
    }
  };

  const importJson = async (file: File) => {
    if (offlineBlocked()) return;
    let parsed;
    try { parsed = parseBackup(JSON.parse(await file.text())); }
    catch { toast("이 앱에서 만든 백업 파일인지 확인해 주세요"); return; }
    const ok = await confirm({
      title: "백업을 불러올까요?",
      message: [
        `기록 ${parsed.transactions.length}건, 월별 예산 ${parsed.months.length}개, 정기 결제 ${parsed.recurring.length}개, 저축 목표 ${parsed.goals.length}개${parsed.defaultBudget ? ", 기본 예산" : ""}`,
        [parsed.settlements.length && `정산 ${parsed.settlements.length}개`, parsed.lottery.length && `복권 ${parsed.lottery.length}장`,
          parsed.profiles.length && `프로필 ${parsed.profiles.length}개`, parsed.cards.length && `카드 ${parsed.cards.length}장`, parsed.categories && "카테고리 설정", parsed.noSpendBest && "무지출 최장 기록", parsed.ranks && "신랑감 · 주부 등수", parsed.coin && "비트코인 모으기"].filter(Boolean).join(", "),
      ].filter(Boolean).join("\n") + "을 불러와요.\n이미 있는 기록은 덮어써서 중복되지 않아요.",
      okText: "불러오기",
      danger: false
    });
    if (!ok) return;
    try {
      await importBackup(parsed);
      onClose();
      toast("백업을 불러왔어요");
    } catch (err) {
      console.error("복원 오류:", err);
      toast("불러오지 못했어요. 다시 시도해 주세요");
    }
  };

  const logout = async () => {
    // 🔔 이 기기 알림은 로그아웃하면 꺼요 (다른 계정으로 들어와도 예전 사람 알림이 오지 않게)
    try { if (await isPushOn()) await disablePush(); } catch { /* 무시 */ }
    try { await signOut(auth); toast("로그아웃했어요. 또 만나요 👋"); } catch { toast("로그아웃하지 못했어요"); }
  };

  // 숫자만 (설명은 빼요 · 12/20 태형)
  const recurringSub = rules.length
    ? `${rules.length}개 · 매달 ${formatShort(rules.reduce((s, r) => s + (Number(r.amount) || 0), 0))}`
    : "";

  const feeSum = cards.reduce((s, c) => s + (Number(c.fee) || 0), 0);

  const item = "w-full py-3 px-4 rounded-2xl bg-toss-bg hover:bg-gray-200/70 text-left flex items-center justify-between transition";
  const logoutBtn = <button type="button" onClick={logout} className="w-full py-3 rounded-2xl bg-red-50 hover:bg-red-100 text-toss-red text-sm font-bold transition">로그아웃</button>;
  // 🏆 내 등수는 프로필 이름 옆에 (태형 · 3등 신랑감 / 경은 · 주부 7단)
  const myRankWho = RANK_WHOS.find((w) => RANK_WHO[w].person === me?.name);
  const myRank = myRankWho && ranks && ranksLoaded && today
    ? RANK_WHO[myRankWho].full(currentRank(myRankWho, ranks[myRankWho], today))
    : "";

  const body = (
      <div className="space-y-2.5">
        {/* 내 프로필 */}
        <div className="p-4 rounded-2xl bg-toss-bg flex items-center gap-4">
          <button type="button" onClick={() => photoRef.current?.click()} disabled={photoBusy} aria-label="프로필 사진 바꾸기" className="relative shrink-0">
            <Avatar profile={me} size={64} className={photoBusy ? "opacity-50" : ""} />
            <span className="absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full bg-white shadow flex items-center justify-center text-xs">📷</span>
          </button>
          <div className="min-w-0 flex-1">
            {nameLocked && me?.name ? (
              <>
                <p className="profile-name text-lg font-bold text-toss-text">
                  {me.name}
                  {myRank && <span className="profile-rank text-sm text-toss-sub num"> · {myRank}</span>}
                </p>
              </>
            ) : (
              <>
                {myRank
                  ? <p className="profile-name text-sm font-bold text-toss-text num">{me?.name} · {myRank}</p>
                  : <p className="text-xs text-toss-sub">나는 누구?</p>}
                <div className="flex gap-1.5 mt-1">
                  {(["태형", "경은"] as const).map((n) => (
                    <button key={n} type="button" onClick={() => setName(n)}
                      className={`px-3 py-1.5 rounded-full text-sm font-bold transition ${me?.name === n ? "bg-toss-blue text-white" : "bg-white text-toss-sub"}`}>{n}</button>
                  ))}
                </div>
              </>
            )}
            {me?.photo && <button type="button" onClick={removePhoto} className="mt-1.5 text-xs text-toss-sub underline">사진 지우기</button>}
          </div>
          <input ref={photoRef} type="file" accept="image/*" className="hidden"
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) changePhoto(f); }} />
        </div>

        {/* 🚀 바로 가기: 창을 여는 건 바로 열고, 카드는 홈에서 그 카드까지 내려가요 */}
        {quick.length > 0 && (
          <div className="quick-actions grid grid-cols-4 gap-2">
            {quick.map((q) => (
              <button key={q.key} type="button" data-quick={q.key} onClick={q.run}
                className="flex flex-col items-center justify-center gap-1 py-3 rounded-2xl bg-toss-bg hover:bg-gray-200/70 active:scale-95 transition">
                <span className="text-xl leading-none">{q.emoji}</span>
                <span className="text-[11px] max-[359px]:text-[10px] font-bold text-toss-text whitespace-nowrap tracking-tight">{q.label}</span>
              </button>
            ))}
          </div>
        )}

        <button type="button" id="openRecurringBtn" onClick={onOpenRecurring} className={`${item} !bg-toss-blueLight`}>
          <div>
            <p className="text-sm font-bold text-toss-text">🔁 정기 결제</p>
            {recurringSub && <p className="text-xs text-toss-sub">{recurringSub}</p>}
          </div>
          <span className="text-sm font-bold text-toss-blue">→</span>
        </button>
        {onOpenCards && (
          <button type="button" id="openCardsBtn" onClick={onOpenCards} className={item}>
            <div>
              <p className="text-sm font-bold text-toss-text">💳 카드</p>
              {cards.length > 0 && <p className="text-xs text-toss-sub num">{[`${cards.length}장`, feeSum > 0 && `연회비 ${formatShort(feeSum)}`].filter(Boolean).join(" · ")}</p>}
            </div>
            <span className="text-sm font-bold text-toss-blue">→</span>
          </button>
        )}
        {onOpenCoin && (
          <button type="button" id="openCoinBtn" onClick={onOpenCoin} className={item}>
            <div>
              <p className="text-sm font-bold text-toss-text">₿ 비트코인 모으기</p>
              {coin && <p className="text-xs text-toss-sub num">{coin.until ? "멈춤" : `매일 ${formatShort(coin.amount)}`}</p>}
            </div>
            <span className="text-sm font-bold text-toss-blue">→</span>
          </button>
        )}
        <NotifyRow uid={uid} />
        {onOpenRanks && ranks && today && (
          <button type="button" id="openRanksBtn" onClick={onOpenRanks} className={item}>
            <p className="text-sm font-bold text-toss-text">🏆 우리 등수</p>
            <span className="text-sm font-bold text-toss-blue">→</span>
          </button>
        )}
        <ThemeRow />
        <button type="button" id="openCategoriesBtn" onClick={onOpenCategories} className={item}>
          <div>
            <p className="text-sm font-bold text-toss-text">🏷️ 카테고리 관리</p>
          </div>
          <span className="text-sm font-bold text-toss-blue">→</span>
        </button>
        <button type="button" onClick={exportCsv} className={item}>
          <div>
            <p className="text-sm font-bold text-toss-text">이번 달 내역 엑셀로 받기</p>
          </div>
          <span className="text-sm font-bold text-toss-blue">CSV</span>
        </button>
        <button type="button" onClick={exportJson} className={item}>
          <div>
            <p className="text-sm font-bold text-toss-text">전체 백업하기</p>
          </div>
          <span className="text-sm font-bold text-toss-blue">백업</span>
        </button>
        <button type="button" onClick={() => fileRef.current?.click()} className={item}>
          <div>
            <p className="text-sm font-bold text-toss-text">백업 불러오기</p>
          </div>
          <span className="text-sm font-bold text-toss-green">복원</span>
        </button>
        <input ref={fileRef} type="file" accept=".json,application/json" className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) importJson(f); }} />
        {onOpenPatchNotes && (
          <button type="button" id="openPatchNotesBtn" onClick={onOpenPatchNotes} className={item}>
            <div>
              <p className="text-sm font-bold text-toss-text">📋 업데이트 내역</p>
            </div>
            <span className="text-sm font-bold text-toss-blue">→</span>
          </button>
        )}
        <VersionRow />
      </div>
  );
  // 🧭 v3 '나' 탭: 창 대신 화면에 바로 (하얀 카드 한 장 · 맨 아래 로그아웃)
  if (page) return (
    <section className="settings-page bg-white rounded-3xl p-5 shadow-sm mb-4">
      <div className="mb-4">
        <h2 className="text-lg font-bold text-toss-text">설정</h2>
        <p className="text-xs text-toss-sub mt-0.5">{email || "로그인됨"}</p>
      </div>
      {body}
      <div className="mt-4">{logoutBtn}</div>
    </section>
  );
  return (
    <Sheet title="설정" subtitle={email || "로그인됨"} onClose={onClose} footer={logoutBtn}>
      {body}
    </Sheet>
  );
}

/** 지금 보고 있는 버전 + 새 버전이 있으면 업데이트 버튼 */
function VersionRow() {
  const [server, setServer] = useState<ServerVersion | null | "checking">("checking");
  useEffect(() => { fetchServerVersion().then(setServer); }, []);
  const newer = server !== "checking" && isNewer(server);
  return (
    <div id="appVersion" className="pt-3 mt-1 border-t border-toss-border text-center">
      <p className="text-sm font-bold text-toss-sub num">{APP_VERSION}</p>
      <p className="text-[11px] text-toss-muted num">{[APP_BUILT_AT ? `${builtAtLabel(APP_BUILT_AT)} 배포` : "", APP_SHA].filter(Boolean).join(" · ")}</p>
      {server === "checking" ? (
        <p className="text-xs text-toss-muted mt-0.5">최신 버전 확인 중…</p>
      ) : newer && server ? (
        <button type="button" onClick={() => updateToLatest(server.version)}
          className="mt-2 w-full py-2.5 rounded-xl bg-toss-blueLight text-sm font-bold text-toss-blue active:scale-[0.99] transition">
          새 버전({server.version})이 있어요 · 지금 업데이트
        </button>
      ) : (
        <p className="text-xs text-toss-green mt-0.5">{server ? "최신 버전이에요 ✓" : "최신 버전을 확인하지 못했어요 (오프라인?)"}</p>
      )}
    </div>
  );
}

/**
 * 🔔 알림: 상대 소식(기록 · 반응 · 복권 · 쿠폰 · 저축) 알림 받기
 * 켜짐/꺼짐과 종류는 계정 하나로 → 폰 · 웹이 같아요.
 * 다만 알림 허락은 기기마다 한 번씩 받아야 해서, 켜져 있는데 이 기기가 아직이면 화면을 처음 누를 때 허락 창이 떠요 (App의 askPushOnTap).
 */
function NotifyRow({ uid }: { uid: string }) {
  const { toast } = useFeedback();
  const support = pushSupport();
  const want = usePref("pushOn");
  const [here, setHere] = useState<boolean | null>(null);
  const [devices, setDevices] = useState<{ id: string; device: string; here: boolean }[]>([]);
  const [busy, setBusy] = useState(false);
  const [row, revealRow] = useReveal(); // 켜면 아래에 알림 종류가 나와요
  // 안 받을 알림 종류는 계정에 저장 → 내 폰 · 웹 모든 기기에 똑같이
  const mute = (usePref("pushMute") || []) as PushKind[];
  const refresh = () => {
    isPushOn().then(setHere).catch(() => setHere(false));
    myPushDevices(uid).then(setDevices).catch(() => setDevices([]));
  };
  // 다른 기기에서 켜고 끄면(want가 바뀌면) 다시 확인
  useEffect(refresh, [uid, want]); // eslint-disable-line react-hooks/exhaustive-deps
  // 이 기기가 방금 등록됐으면 "○○(이 기기)에서 받아요"로
  useEffect(() => {
    window.addEventListener(PUSH_DEVICE_EVENT, refresh);
    return () => window.removeEventListener(PUSH_DEVICE_EVENT, refresh);
  }, [uid]); // eslint-disable-line react-hooks/exhaustive-deps
  const denied = support === "ok" && Notification.permission === "denied";
  const on = want === true || (want === undefined && !!here);

  const turnOnHere = async () => {
    const r = await enablePush(uid, mute);
    if (r === "on") { setPref("pushOn", true); revealRow(); toast("🔔 알림을 켰어요. 상대 소식이 오면 알려줄게요"); }
    else if (r === "denied") toast("알림을 허락하지 않았어요. 기기 설정에서 켤 수 있어요");
    else toast("알림을 켜지 못했어요. 잠시 후 다시 해주세요");
  };
  const run = async (fn: () => Promise<void>) => {
    if (offlineBlocked() || busy) return;
    setBusy(true);
    try { await fn(); } finally { setBusy(false); refresh(); }
  };
  const toggle = () => run(async () => {
    if (on) {
      setPref("pushOn", false);
      await disableAllPush(uid).catch((err) => console.warn("알림 끄기 참고:", err));
      toast("🔕 알림을 껐어요 (폰 · 웹 모두)");
    } else if (support === "ok" && !denied) {
      await turnOnHere();
    } else {
      // 이 기기는 알림을 못 받아도 계정은 켜둘 수 있어요 (다른 기기에서 받게)
      setPref("pushOn", true); revealRow();
      toast("🔔 알림을 켰어요. 다른 기기는 앱을 열고 화면을 누르면 허락 창이 떠요");
    }
  });
  const flip = (k: PushKind) => {
    const next = mute.includes(k) ? mute.filter((m) => m !== k) : [...mute, k];
    setPref("pushMute", next);
    setPushMute(uid, next).catch((err) => console.warn("알림 종류 저장 참고:", err));
  };

  const where = devices.length ? `${devices.map((d) => d.device + (d.here ? "(이 기기)" : "")).join(" · ")}에서 받아요` : "";
  const sub = !pushReady() ? "알림 서버를 연결하면 켤 수 있어요"
    : !on ? ""
    : support === "install" ? `켜져 있어요 · 이 아이폰은 Safari 공유 → '홈 화면에 추가'한 앱에서 받을 수 있어요${where ? ` · ${where}` : ""}`
    : support === "unsupported" ? `켜져 있어요 · 이 브라우저는 알림을 못 받아요${where ? ` · ${where}` : ""}`
    : denied ? "켜져 있어요 · 이 기기는 알림이 막혀 있어요 (기기 설정 → 알림에서 '부자 가계부' 켜기)"
    : where;

  return (
    <div ref={row} id="notifyRow" className="px-4 py-2 rounded-2xl bg-toss-bg">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-bold text-toss-text">🔔 알림</p>
          {sub && <p className="notify-sub text-xs text-toss-sub">{sub}</p>}
        </div>
        {pushReady() && here !== null && (
          <button type="button" role="switch" aria-checked={on} aria-label="알림 받기" onClick={toggle} disabled={busy}
            className={`shrink-0 w-12 h-7 rounded-full p-0.5 transition ${on ? "bg-toss-blue" : "bg-gray-300 dark:bg-white/20"} ${busy ? "opacity-60" : ""}`}>
            <span className={`block w-6 h-6 rounded-full bg-white shadow transition-transform ${on ? "translate-x-5" : ""}`} />
          </button>
        )}
      </div>
      {on && (
        <div className="flex flex-wrap gap-1.5 mt-2.5 pb-1.5">
          {PUSH_KINDS.map(([k, label]) => {
            const active = !mute.includes(k);
            return (
              <button key={k} type="button" aria-pressed={active} onClick={() => flip(k)}
                className={`px-2.5 py-1 rounded-full text-xs font-bold transition ${active ? "bg-toss-blueLight text-toss-blue" : "bg-white dark:bg-white/10 text-toss-muted line-through"}`}>
                {label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** 🌙 화면 모드: 밝게 · 어둡게 (계정에 저장 · 폰 · 웹 같아요) */
function ThemeRow() {
  // 계정에 저장된 값을 따라가요 (다른 기기에서 바꿔도 여기 표시가 바뀌어요)
  usePref("theme");
  const pref: ThemePref = getThemePref();
  return (
    <div id="themeRow" className="flex items-center justify-between gap-3 px-4 py-1.5 rounded-2xl bg-toss-bg">
      <div className="min-w-0">
        <p className="text-sm font-bold text-toss-text">🌙 화면 모드</p>
      </div>
      <Segmented options={[["light", "밝게"], ["dark", "어둡게"]]} value={pref}
        onChange={(v) => setThemePref(v)} />
    </div>
  );
}
