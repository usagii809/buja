import { useMemo, useRef, useState } from "react";
import { changeText, dayChange, editConfirm } from "../../lib/changes";
import { quietNoSpendRecord } from "../noSpend/quiet";
import { useRefundFamily } from "../../data/hooks";
import { addExpense, addSplitExpense, deleteExpense, deleteExpenses, localFirst, restoreExpenses, updateExpense } from "../../data/db";
import { CATEGORY_MAP, GROUPS, SPENDERS, normalizeCategory, normalizeSpender, visibleCategories, type CategoryKey } from "../../lib/categories";
import { isDiscounted } from "../../lib/discount";
import { SUPPORT_LIMIT, SUPPORT_PERCENT, isHelped, isSupported, myShare, paidPrice, splitBill, supportUsed } from "../../lib/support";
import { defaultDateForMonth, todayStr } from "../../lib/dates";
import { formatKRW, formatShort } from "../../lib/format";
import { getPrefs, setPref } from "../../lib/prefs";
import { isHousehold, isRefund, type PayCard, type Spender, type Transaction } from "../../lib/types";
import { CalcMoneyInput, MoneyInput, QuickAddChips, Segmented, inputClass, primaryButton } from "../../ui/controls";
import { useFeedback } from "../../ui/feedback";
import { nextAfterPick, useReveal } from "../../ui/reveal";
import { Sheet } from "../../ui/Sheet";
import { CardPicker } from "../cards/CardPicker";
import { lastCardFor, sortCards } from "../cards/calc";
import { confetti } from "../fun/confetti";
import { expenseEgg } from "../fun/eggs";
import { buildMemoIndex, findDuplicate, frequentExpenses, suggestItems, suggestMemos } from "./memo";
import { timeAgo } from "../feed/calc";
import type { DiningBan } from "../lottery/ticket";
import { mergeParts } from "./split";
import { refundCandidates, refundableOf, type RefundIndex } from "./refunds";
import { notify } from "../feed/notify";
import { offlineBlocked } from "../../lib/online";
import { useInflowForm } from "../inflow/InflowForm";
import { receiptFill, type ReceiptReply } from "../receipt/fill";
import { useReceiptReady } from "../receipt/read";
import { ReceiptButton } from "../receipt/ReceiptButton";

interface Props {
  /** 있으면 수정, 없으면 새 기록 */
  tx?: Transaction;
  /** 이 결제의 환불·부분취소를 새로 기록 (원래 기록) */
  refundFor?: Transaction;
  /** 수정 화면에서 '환불·부분취소 기록'을 눌렀을 때 */
  onRefund?: (tx: Transaction) => void;
  viewedYm: string;
  uid: string;
  /** 💳 등록한 카드 (없으면 결제 카드 칸이 안 나와요) */
  cards?: PayCard[];
  /** 자동완성용 최근 기록 */
  history: Transaction[];
  /** 저장 직전에 호출 (첫 지출이면 그 달 예산 고정) */
  beforeAdd: (ym: string) => Promise<void>;
  /** 내 이름 (프로필) — 처음 기록할 때 기본 '누가' */
  myName?: string;
  /** 💣 외식 금지 (날짜 → 금지 기간) */
  bans?: Record<string, DiningBan>;
  /** ↩️ 결제 ↔ 환불 연결 (두 번 빠지는 걸 막으려고) */
  refundIndex?: RefundIndex;
  /** 원래 결제를 고치러 가기 */
  onEditOriginal?: (tx: Transaction) => void;
  /** 이 기록 내용으로 새로 적기 (오늘 날짜) */
  copyFrom?: Transaction;
  /** 수정 화면의 '오늘 날짜로 한 번 더' */
  onDuplicate?: (tx: Transaction) => void;
  /** uid → 이름 (같은 지출 경고에 누가 적었는지) */
  nameOf?: (uid?: string) => string | undefined;
  /** 저장 직후 예산 알림 문구 (없으면 null) */
  budgetAlertFor?: (category: CategoryKey, date: string, added: number) => string | null;
  /** 💳 새 지출로 저절로 센 카드 혜택 (없으면 null) */
  benefitFor?: (added: Transaction[]) => string | null;
  /** 다른 달 날짜로 저장했을 때 그 달로 이동 */
  onMovedMonth: (ym: string) => void;
  onClose: () => void;
}

export function ExpenseSheet({ tx, refundFor, onRefund, viewedYm, uid, cards = [], history, beforeAdd, myName, bans = {}, refundIndex: liveIndex, onEditOriginal, copyFrom, onDuplicate, nameOf, budgetAlertFor, benefitFor, onMovedMonth, onClose }: Props) {
  const { toast, confirm, choose } = useFeedback();
  // ↩️ 오래된 결제면 연결된 환불까지 읽어요 (읽는 동안 환불 · 지우기는 잠깐 막아요)
  const { index: refundIndex, ready: refundsReady } = useRefundFamily(tx || refundFor, liveIndex);
  // 환불을 새로 적을 때는 원래 결제 내용을 그대로 가져와요
  const base = tx || refundFor || copyFrom;
  const [amount, setAmount] = useState(tx ? Math.abs(paidPrice(tx)) : copyFrom ? Math.abs(paidPrice(copyFrom)) : 0);
  const [refund, setRefund] = useState(tx ? isRefund(tx) : !!refundFor);
  const [memo, setMemo] = useState(base?.memo || "");
  const [items, setItems] = useState(base?.items || "");
  const [category, setCategory] = useState<CategoryKey>(normalizeCategory(base ? base.category : getPrefs().lastCategory || "foodIngredients"));
  const [spender, setSpender] = useState<Spender>(normalizeSpender(base ? base.spender : getPrefs().lastSpender || myName || "공동"));
  const [date, setDate] = useState(tx?.date || (refundFor || copyFrom ? todayStr() : defaultDateForMonth(viewedYm)));
  const [company, setCompany] = useState(!!base?.company || (!refundFor && !!base && isSupported(base)));
  // 🎁 쿠폰·상품권으로 샀어요 (선물 받은 거라 내 돈은 안 나갔지만 기록은 남겨요 · 공동도 돼요)
  const [gift, setGift] = useState(!!base?.gift && !base?.company);
  // 📚 자기계발비 (회사 70% 지원 · 태형만): 금액 칸엔 원래 가격, 저장은 내가 내는 30%만
  const [support, setSupport] = useState(!refundFor && !!base && isSupported(base));
  // 🎟️ 바우처 · 할인: 금액 칸엔 실제로 낸 돈, 원래 가격은 따로 (예산 · 통계는 낸 돈만)
  const [discount, setDiscount] = useState(!refundFor && !!base && isDiscounted(base));
  const [listPrice, setListPrice] = useState(refundFor ? 0 : Number(base?.listPrice) || 0);
  // 🏢 회사 지원 (통신비 등 · v3.7.202): 금액 칸엔 전체 요금, 저장은 내 부담만. 정기 결제로 남긴 기록에만 칸이 나와요
  const [help, setHelp] = useState(!refundFor && !!base && isHelped(base) ? Number(base.companyPaid) : 0);
  // ↩️ 이 환불이 연결된 원래 결제 (환불 · 부분취소 버튼으로 왔으면 고정, 아니면 아래 목록에서 골라요)
  const [link, setLink] = useState<string | null>(tx?.refundOf || refundFor?.id || null);
  const original = refundFor || (link ? refundIndex?.byId.get(link) ?? null : null);
  const refundOf = refund ? link : null;
  // 이 결제에 더 환불할 수 있는 금액 (이미 연결된 다른 환불은 빼요)
  const refundable = original ? refundableOf(original, refundIndex, tx?.id) : 0;
  const candidates = useMemo(
    () => (refund && !refundFor && refundIndex ? refundCandidates(memo, refundIndex.byId.values(), refundIndex, 5, tx?.id).filter((c) => c.tx.id !== tx?.id) : []),
    [refund, refundFor, refundIndex, memo, tx?.id]
  );
  // 새 기록이면 위에서 '지출 기록 | 환불 기록 | 들어온 돈' 탭을 골라요 (고치는 중엔 바꿀 수 없어요)
  const canSwitch = !tx && !refundFor && !copyFrom;
  // 💵 들어온 돈 (보너스 · 성과급 · v3.2.123): 지출이 아니라 따로 저장해요 (inflows)
  const [inflowMode, setInflowMode] = useState(false);
  const inflowForm = useInflowForm({ viewedYm, uid, myName, onMovedMonth, onClose });
  // 이 결제에 연결된 환불들 (결제를 지우거나 금액을 줄일 때 경고)
  const linkedRefunds = tx && !isRefund(tx) ? refundIndex?.refunds.get(tx.id) || [] : [];
  // 이 결제에서 아직 환불 안 된 금액 (↩️ 환불하기 버튼)
  const txRefundable = tx && !isRefund(tx) ? refundableOf(tx, refundIndex) : 0;
  const linkedTotal = linkedRefunds.reduce((s, r) => s - (Number(r.amount) || 0), 0);
  const supported = support && spender === "태형" && !refund;
  // 🧾 나눠 적기: 한 번 결제를 여러 항목으로 (새 지출만 · 나눈 금액을 뺀 나머지가 위에서 고른 항목)
  const [splits, setSplits] = useState<{ category: CategoryKey | ""; amount: number }[]>([]);
  // 회사 돈 · 상품권 · 환불엔 바우처가 없어요
  const canDiscount = !refund && !gift && !(company && spender !== "공동");
  const discounted = canDiscount && discount;
  const canHelp = spender === "태형" && !refund && !company && !gift && !discounted && !!base && !refundFor && (isHelped(base) || !!tx?.auto);
  const helped = canHelp && help > 0;
  const canSplit = !tx && !refund && !supported && !discounted && !helped;
  const splitting = canSplit && splits.length > 0;
  const splitRest = amount - splits.reduce((s, x) => s + x.amount, 0);
  const setSplit = (i: number, patch: Partial<{ category: CategoryKey | ""; amount: number }>) => setSplits((l) => l.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  // 고치는 중이면 같이 나눠 적은 기록들
  const siblings = tx?.splitId && refundIndex ? [...refundIndex.byId.values()].filter((t) => t.splitId === tx.splitId && t.id !== tx.id) : [];
  // 예산 · 통계에 들어가는 금액
  // 📚 회사 지원은 한 달 10만원까지: 그 달 다른 자기계발비를 빼고 남은 만큼만, 넘으면 내 부담 (v3.2.167)
  const supportLeft = useMemo(() => (supported ? SUPPORT_LIMIT - supportUsed(history, date.slice(0, 7), refundIndex?.totals, tx?.id) : 0),
    [supported, history, date, refundIndex, tx?.id]);
  // 그 달 기록을 안 받은 아주 오래된 기록은 한도를 알 수 없어서, 가격 · 달이 그대로면 저장된 내 부담을 그대로 둬요
  const keepShare = !!tx && isSupported(tx) && Number(tx.fullPrice) === amount && tx.date.slice(0, 7) === date.slice(0, 7) && !history.some((t) => t.id === tx.id);
  const mine = helped ? splitBill(amount, help).amount : !supported ? amount : keepShare ? Number(tx.amount) : myShare(amount, supportLeft);
  const overLimit = supported && !keepShare && mine > myShare(amount);
  // 💳 결제 카드 (v3.2.185): 새 지출은 같은 항목에 지난번 고른 카드를 미리 골라 두고(null), 한 번 누르면 그 뒤로는 고른 대로
  const [cardPick, setCardPick] = useState<string | null>(tx ? tx.card || "" : copyFrom ? cards.find((c) => c.id === copyFrom.card)?.id ?? "" : null);
  const autoCard = useMemo(() => (tx || refund ? "" : lastCardFor(history, cards, { uid, category, spender, company: company && spender !== "공동" })),
    [tx, refund, history, cards, uid, category, spender, company]);
  const pickedCard = cardPick ?? autoCard;
  // 상품권은 카드가 없고, 결제에 연결된 환불은 그 결제의 카드를 따라가요 (칸도 안 보여요)
  const linkedRefund = refund && !!link;
  const giftPaid = gift && !(company && spender !== "공동");
  const cardId = giftPaid ? "" : linkedRefund ? (original ? original.card : tx?.card) || "" : pickedCard;
  // 입력 화면 항목: 숨긴 항목은 빼되, 지금 고르고 있는 항목은 보여요
  const cats = visibleCategories();
  if (!cats.some((c) => c.key === category) && CATEGORY_MAP[category]) cats.push(CATEGORY_MAP[category]);
  const [busy, setBusy] = useState(false);
  // 👇 눌러서 새로 나온 칸이 '기록하기' 버튼 · 키보드 뒤에 가리지 않게 (ui/reveal.ts)
  const [payBox, revealPay] = useReveal(); // 회사 · 상품권 · 바우처 줄 + 그 아래 칸
  const [shareLine, revealShare] = useReveal<HTMLParagraphElement>(); // 내 부담 · 회사
  const [splitBox, revealSplit] = useReveal();
  const [refundAll, revealRefundAll] = useReveal(); // 전액 ○원

  const memoIndex = useMemo(() => buildMemoIndex(history), [history]);
  // ⭐ 자주 쓰는 지출 (새 기록일 때만)
  const frequent = useMemo(() => (!tx && !refundFor && !copyFrom ? frequentExpenses(history) : []), [tx, refundFor, copyFrom, history]);
  const fillFrequent = (f: { memo: string; amount: number; category: CategoryKey; spender: string; fullPrice?: number; listPrice?: number }) => {
    setMemo(f.memo); setAmount(paidPrice(f)); setSupport(isSupported(f));
    setCompany(isSupported(f));
    if (isSupported(f) || isDiscounted(f)) setGift(false);
    setDiscount(isDiscounted(f)); setListPrice(Number(f.listPrice) || 0);
    setCategory(f.category); setSpender(normalizeSpender(f.spender));
  };
  const suggestions = useMemo(() => suggestMemos(memoIndex, memo), [memoIndex, memo]);
  const itemSuggestions = useMemo(() => suggestItems(history, memo, items), [history, memo, items]);

  // 📷 영수증에서 읽은 내용으로 채우기 (새 지출만). 이미 적은 게 있으면 바뀌는 것만 보여주고 물어봐요
  const receiptReady = useReceiptReady(canSwitch);
  const fillReceipt = async (r: ReceiptReply) => {
    if (submitLock.current) return;
    if (r.canceled) { toast("취소된 영수증이에요"); return; }
    // '공동'은 거의 안 써서(둘 다 아는 분 결혼식만) 영수증을 읽으면 나로 바꿔요
    const who = spender === "공동" && myName ? normalizeSpender(myName) : spender;
    const f = receiptFill(r, { today: todayStr(), history, cards, owner: who, categories: cats.map((c) => c.key) });
    if (!f) { toast("금액을 못 읽었어요. 글씨가 잘 보이게 다시 찍어 주세요"); return; }
    // 지난 내용의 회사 · 상품권 · 바우처 · 자기계발비가 남으면 영수증 금액이 다르게 저장돼요 → 바꿀 땐 같이 꺼요 (빈 창에서 먼저 켜둔 건 그대로)
    const typed = amount > 0 || !!memo.trim() || !!items.trim() || splits.length > 0 || listPrice > 0;
    const cardName = (id: string) => cards.find((c) => c.id === id)?.name ?? "";
    if (typed || cardPick !== null) {
      const changes = changeText([
        ["금액", amount ? formatKRW(amount) : "", formatKRW(f.amount)],
        splits.length > 0 && "나눠 적은 항목 지우기",
        typed && ["구분", supported ? "자기계발비" : company && spender !== "공동" ? "회사 돈" : giftPaid ? "상품권" : discounted ? "바우처" : "", ""],
        ["카드", cardName(pickedCard), cardName(f.card ?? pickedCard)],
        ["누가", spender, who],
        dayChange("날짜", date, f.date ?? date),
        ["항목", CATEGORY_MAP[category]?.short, CATEGORY_MAP[f.category ?? category]?.short],
        ["사용처", memo.trim(), f.memo ?? memo.trim()],
        ["품목", items.trim(), f.items ?? items.trim()]
      ]);
      if (changes && !(await confirm({ title: "영수증 내용으로 바꿀까요?", message: changes, okText: "바꾸기", danger: false }))) return;
    }
    if (typed) { pickPay(null); setListPrice(0); }
    else if (who !== spender) { setCompany(false); setSupport(false); } // 공동일 때 안 보이던 회사 스위치가 저절로 켜지지 않게
    setAmount(f.amount); setSplits([]); setSpender(who);
    if (f.date) setDate(f.date);
    if (f.memo !== undefined) setMemo(f.memo);
    if (f.items !== undefined) setItems(f.items);
    if (f.category) setCategory(f.category);
    if (f.card !== undefined) setCardPick(f.card);
    toast(f.date ? "영수증 내용을 채웠어요. 확인해 주세요" : "날짜는 못 읽었어요. 확인해 주세요");
  };

  // 🔒 저장은 한 번만: 폰 키보드의 '이동/완료'(엔터)와 '기록하기'를 같이 누르면 저장이 두 번 시작됐어요.
  //    두 번째 저장이 방금 저장한 기록을 보고 "같은 지출이 이미 있어요"를 띄워서, 취소를 눌러도 이미 저장된 것처럼 보였어요.
  //    busy(state)는 다음 화면 그리기 전까지 안 바뀌어서 ref로 바로 잠가요. 저장에 성공하면 창이 닫힐 때까지 계속 잠가둬요.
  const submitLock = useRef(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLock.current) return;
    submitLock.current = true;
    let saved = false;
    try { saved = await save(); } finally { if (!saved) submitLock.current = false; }
  };

  const save = async (): Promise<boolean> => {
    if (offlineBlocked()) return false;
    if (mine <= 0 && !(helped && amount > 0)) { toast("금액을 입력해 주세요"); return false; }
    if (discounted && listPrice <= mine) { toast(listPrice ? "정가는 낸 돈보다 커야 해요" : "정가를 입력해 주세요"); return false; }
    // 회사 돈은 태형 · 경은 각자 (공동으로 바꾸면 자동으로 꺼져요)
    const isCompany = spender !== "공동" && company && !supported;
    const isGift = gift && !isCompany && !supported;
    const signed = refund ? -amount : mine;
    // 🧾 나눠 적기: 같은 항목은 합치고, 0원인 항목은 빼요
    if (splitting) {
      if (splits.some((x) => x.amount > 0 && !x.category)) { toast("나눌 항목을 골라 주세요"); return false; }
      if (splitRest < 0) { toast("나눈 금액이 전체보다 많아요"); return false; }
    }
    const parts = splitting ? mergeParts([{ category, amount: splitRest }, ...splits]) : [{ category, amount: mine }];
    let linkTo = refundOf;
    // ↩️ 남은 금액보다 많이 환불하면 거의 실수예요 (같은 환불을 두 번 적었거나 다른 결제에 연결)
    if (refund && original && amount > refundable) {
      const already = (Number(original.amount) || 0) - refundable;
      const pick = await choose({
        title: "남은 금액보다 많아요",
        message: `${original.date.slice(5).replace("-", "/")} ${original.memo || "결제"}는 ${formatKRW(Math.max(0, refundable))}만 남았어요.` +
          (already > 0 ? `\n(${formatKRW(original.amount)} 중 ${formatKRW(already)}은 이미 환불됐어요)` : ""),
        choices: [
          ...(onEditOriginal ? [{ key: "fix", label: "원래 결제 금액 고치기" }] : []),
          { key: "unlink", label: "연결 안 하고 기록" }
        ]
      });
      if (pick === "fix") { onClose(); onEditOriginal?.(original); return false; }
      if (pick !== "unlink") return false;
      linkTo = null;
    }
    let asked = false; // 다른 확인 창에서 이미 물어봤으면 수정 확인을 또 띄우지 않아요
    // 환불이 연결된 결제의 금액을 줄이면 → 환불과 함께 두 번 빠질 수 있어요
    if (tx && !refund && linkedTotal > 0 && mine < Math.abs(Number(tx.amount) || 0)) {
      const ok = await confirm({
        title: "환불이 연결된 결제예요",
        message: `이 결제엔 환불 ${formatKRW(linkedTotal)}이 따로 기록돼 있어요.\n금액까지 줄이면 두 번 빠질 수 있어요. 그래도 저장할까요?`,
        okText: "그래도 저장",
        danger: false
      });
      if (!ok) return false;
      asked = true;
    }
    const input = {
      date, category, spender, amount: signed, memo: memo.trim(), items: items.trim(), company: isCompany, gift: isGift,
      // 자기계발비를 끄면 0 (고칠 때 원래 가격 표시를 지워요)
      ...(supported ? { fullPrice: amount } : tx && isSupported(tx) ? { fullPrice: 0 } : {}),
      // 회사 지원을 비우면 0 (고칠 때 지워요)
      ...(helped ? { companyPaid: amount - mine } : tx && isHelped(tx) ? { companyPaid: 0 } : {}),
      // 바우처 · 할인을 끄면 0 (고칠 때 원래 가격 표시를 지워요)
      ...(discounted ? { listPrice } : tx && isDiscounted(tx) ? { listPrice: 0 } : {}),
      // 카드를 빼면 "" (고칠 때 지워요)
      ...(cardId !== (tx?.card || "") ? { card: cardId } : {}),
      // 연결을 끊으면 "" (고칠 때 원래 연결을 지워요)
      ...(refund && linkTo ? { refundOf: linkTo } : tx?.refundOf ? { refundOf: "" } : {})
    };
    const ym = date.slice(0, 7);
    // ✏️ 수정은 바뀐 것만 보여주고 한 번 물어봐요
    if (tx && !asked) {
      const catName = (k: string) => CATEGORY_MAP[normalizeCategory(k)].short;
      const kindOf = (c?: boolean, g?: boolean, s?: boolean, d?: boolean) => (c ? "회사 돈" : g ? "상품권" : s ? "자기계발비" : d ? "바우처" : "");
      const helpOf = (n: number) => (n > 0 ? formatKRW(n) : "");
      const changes = changeText([
        // 🏢 회사 지원이 있으면 금액 칸에 보이는 전체 요금끼리
        helped || isHelped(tx) ? ["금액", formatKRW(paidPrice(tx)), formatKRW(amount)] : ["금액", formatKRW(Math.abs(Number(tx.amount) || 0)), formatKRW(Math.abs(input.amount))],
        ["회사 지원", helpOf(isHelped(tx) ? Number(tx.companyPaid) : 0), helpOf(helped ? amount - mine : 0)],
        dayChange("날짜", tx.date || "", input.date),
        ["항목", catName(tx.category), catName(input.category)],
        ["누가", normalizeSpender(tx.spender), normalizeSpender(input.spender)],
        ["사용처", (tx.memo || "").trim(), input.memo],
        ["품목", (tx.items || "").trim(), input.items],
        ["구분", kindOf(tx.company, tx.gift, isSupported(tx), isDiscounted(tx)), kindOf(input.company, input.gift, supported, discounted)],
        !linkedRefund && ["카드", cards.find((c) => c.id === tx.card)?.name, cards.find((c) => c.id === cardId)?.name],
        ["정가", isDiscounted(tx) && discounted ? formatKRW(Number(tx.listPrice)) : "", isDiscounted(tx) && discounted ? formatKRW(listPrice) : ""],
        (tx.refundOf || "") !== ((refund && linkTo) || "") && `환불 연결 ${!(refund && linkTo) ? "끊기" : tx.refundOf ? "다른 결제로" : "추가"}`
      ]);
      if (changes && !(await confirm(editConfirm(changes)))) return false;
    }
    // 👯 같은 날 · 같은 금액 기록이 이미 있으면 (둘이 같은 지출을 두 번 적는 경우)
    if (!tx && !refund) {
      const dup = findDuplicate(history, date, amount) || (discounted ? findDuplicate(history, date, listPrice) : null);
      if (dup) {
        const who = nameOf?.(dup.createdBy) || dup.spender || "누군가";
        const when = dup.createdAt ? timeAgo(Number(dup.createdAt)) : "";
        const ok = await confirm({
          title: "같은 지출이 이미 있어요",
          message: `${who} 님이 ${when ? `${when} ` : ""}${dup.memo || CATEGORY_MAP[normalizeCategory(dup.category)].label} ${formatKRW(paidPrice(dup))}을 기록했어요.\n그래도 추가할까요?`,
          okText: "그래도 추가",
          danger: false
        });
        if (!ok) return false;
      }
    }
    // 💣 외식 금지 주간에 외식·배달을 새로 적으려 하면 한 번 더 물어봐요 (회사 돈·환불은 괜찮아요)
    const ban = bans[date];
    if (!tx && !isCompany && !refund && ban && parts.some((p) => p.category === "foodDining")) {
      const ok = await confirm({
        title: "💣 이번 주는 외식 금지!",
        message: `${ban.by}의 폭탄 때문에 ${Number(ban.to.slice(5, 7))}월 ${Number(ban.to.slice(8))}일(일)까지 외식·배달은 봉인이에요.\n그래도 기록할까요?`,
        okText: "그래도 기록"
      });
      if (!ok) return false;
    }
    // ⚠️ 저장하면 항목 예산 80% · 100%를 넘는지 (저장 전 숫자로 계산해 둬요)
    const alert = !refund && !isCompany && !isGift && budgetAlertFor
      ? parts.map((p) => budgetAlertFor(p.category, date, p.amount - (tx && !isRefund(tx) && normalizeCategory(tx.category) === p.category && isHousehold(tx) ? Math.abs(Number(tx.amount) || 0) : 0))).find(Boolean) ?? null
      : null;
    // 💳 이 지출로 저절로 센 카드 혜택 (저장 전 숫자로)
    const news = !tx && !refund && cardId && !isGift
      ? benefitFor?.(parts.map((p, i) => ({ ...input, ...p, id: `new${i}`, yearMonth: ym, createdAt: Date.now(), ...(parts.length > 1 ? { splitId: "new" } : {}) }))) : null;
    setBusy(true);
    try {
      let saved: "synced" | "queued";
      if (tx) {
        quietNoSpendRecord();
        saved = await localFirst(updateExpense(tx.id, input, tx));
      } else {
        await localFirst(beforeAdd(ym), 1500).catch((err) => console.warn("월 예산 고정 참고:", err));
        if (parts.length > 1) {
          saved = await localFirst(addSplitExpense(parts.map((p) => ({ ...input, ...p })), uid));
          notify.split(input, parts); // 🔔 한 번만
        } else {
          const one = refund ? input : { ...input, ...parts[0] };
          saved = await localFirst(addExpense(one, uid));
          notify.record(one); // 🔔 상대 폰에 알림
        }
        if (!refund) {
          setPref("lastCategory", category);
          setPref("lastSpender", spender);
        }
      }
      onClose();
      if (ym !== viewedYm) {
        onMovedMonth(ym);
        toast(`${Number(ym.slice(5))}월에 기록하고 그 달로 이동했어요`);
      } else if (saved === "queued") {
        toast("📴 인터넷이 약해서 폰에 먼저 저장했어요. 연결되면 알아서 올라가요");
      } else {
        toast(tx ? "수정했어요" : refund ? `↩️ ${formatShort(amount)} 환불을 기록했어요` : isCompany ? `🏢 회사 돈 ${formatShort(amount)} 기록했어요${news ? ` · ${news}` : " (가계부엔 안 들어가요)"}`
          : parts.length > 1 ? `🧾 ${formatShort(amount)}을 ${parts.length}개로 나눠 기록했어요`
          : helped ? `🏢 내 부담 ${formatShort(mine)} 기록했어요`
          : supported ? `📚 내 부담 ${formatShort(mine)} 기록했어요`
          : isGift ? `🎁 상품권 ${formatShort(amount)} 기록했어요 (예산엔 안 들어가요)` : `${formatShort(amount)} 기록했어요${news ? ` · ${news}` : ""}`);
      }
      if (alert) setTimeout(() => toast(alert), 2600);
      // 🤫 새 기록에 숨은 반응
      const egg = tx || refund ? null : expenseEgg(mine, input.memo, input.items);
      if (egg) setTimeout(() => { toast(egg.text); if (egg.confetti) confetti(); }, alert ? 6000 : 2600);
      return true;
    } catch (err) {
      console.error("지출 저장 오류:", err);
      toast("저장하지 못했어요. 다시 시도해 주세요");
      return false;
    } finally {
      setBusy(false);
    }
  };

  /** 지운 뒤 알림의 '되돌리기': 같은 id · 같은 내용으로 다시 저장 */
  const undoAction = (removed: Transaction[]) => ({
    label: "되돌리기",
    onClick: () => {
      localFirst(restoreExpenses(removed))
        .then(() => toast(removed.length > 1 ? `${removed.length}건을 되살렸어요` : "되살렸어요"))
        .catch(() => toast("되살리지 못했어요. 다시 시도해 주세요"));
    }
  });

  /** ↩️ 이 결제를 환불: 전액이면 바로 연결된 환불 기록을 남기고, 일부면 금액 적는 창으로 */
  const refundLock = useRef(false);
  const quickRefund = async () => {
    if (!tx || refundLock.current || offlineBlocked()) return;
    if (txRefundable <= 0) { toast("이미 전액 환불됐어요"); return; }
    const partly = txRefundable < Math.abs(Number(tx.amount) || 0);
    const pick = await choose({
      title: "이 결제를 환불할까요?",
      message: `${tx.memo || tx.items || CATEGORY_MAP[normalizeCategory(tx.category)].label} ${formatKRW(txRefundable)}${partly ? " (남은 금액)" : ""}`,
      choices: [
        { key: "full", label: partly ? `남은 ${formatKRW(txRefundable)} 환불` : `전액 ${formatKRW(txRefundable)} 환불` },
        ...(onRefund ? [{ key: "part", label: "일부만 환불" }] : [])
      ]
    });
    if (pick === "part") { onRefund?.(tx); return; }
    if (pick !== "full") return;
    refundLock.current = true;
    const day = todayStr();
    const input = {
      date: day, category: normalizeCategory(tx.category), spender: normalizeSpender(tx.spender), amount: -txRefundable,
      memo: tx.memo || "", items: tx.items || "", company: !!tx.company, gift: !!tx.gift && !tx.company, refundOf: tx.id, ...(tx.card ? { card: tx.card } : {})
    };
    // 되돌리기로 바로 지울 수 있게 id를 미리 정해요
    const newId = `rf${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    setBusy(true);
    try {
      await localFirst(beforeAdd(day.slice(0, 7)), 1500).catch((err) => console.warn("월 예산 고정 참고:", err));
      const saved = await localFirst(addExpense(input, uid, newId));
      notify.record(input);
      onClose();
      const ym = day.slice(0, 7);
      toast(saved === "queued" ? "📴 폰에 먼저 저장했어요. 연결되면 알아서 올라가요"
        : `↩️ ${formatShort(txRefundable)} 환불했어요${ym !== viewedYm ? ` (${Number(ym.slice(5))}월 지출에서 빠져요)` : ""}`, {
        label: "되돌리기",
        onClick: () => {
          if (offlineBlocked()) return;
          localFirst(deleteExpense({ id: newId, date: day }))
            .then(() => toast("환불을 취소했어요"))
            .catch(() => toast("되돌리지 못했어요. 다시 시도해 주세요"));
        }
      });
    } catch (err) {
      console.error("환불 저장 오류:", err);
      refundLock.current = false;
      toast("저장하지 못했어요. 다시 시도해 주세요");
    } finally {
      setBusy(false);
    }
  };

  /** ↩️ 이 결제에 연결된 환불 취소 (환불 기록을 지워서 결제를 원래대로) */
  const cancelRefund = async () => {
    if (!tx || !linkedRefunds.length || offlineBlocked()) return;
    const md = (d: string) => d.slice(5).replace("-", "/");
    const label = (r: Transaction) => `${md(r.date)} 환불 ${formatKRW(-(Number(r.amount) || 0))}`;
    let removed: Transaction[];
    if (linkedRefunds.length === 1) {
      const ok = await confirm({ title: "환불을 취소할까요?", message: `${label(linkedRefunds[0])}을 지우고 결제를 원래대로 돌려요.`, okText: "환불 취소" });
      if (!ok) return;
      removed = linkedRefunds;
    } else {
      const pick = await choose({
        title: "어떤 환불을 취소할까요?",
        choices: [...linkedRefunds.map((r) => ({ key: r.id, label: label(r) })), { key: "all", label: `전부 취소 · ${formatKRW(linkedTotal)}`, tone: "danger" as const }]
      });
      if (!pick) return;
      removed = pick === "all" ? linkedRefunds : linkedRefunds.filter((r) => r.id === pick);
      if (!removed.length) return;
    }
    try {
      quietNoSpendRecord();
      const saved = await localFirst(deleteExpenses(removed));
      onClose();
      toast(saved === "queued" ? "환불을 취소했어요 (연결되면 반영돼요)" : "환불을 취소했어요", undoAction(removed));
    } catch {
      toast("취소하지 못했어요. 다시 시도해 주세요");
    }
  };

  const remove = async () => {
    if (offlineBlocked()) return;
    if (!tx) return;
    // 환불이 연결된 결제: 결제만 지우면 환불과 함께 두 번 빠져요 → 같이 지워요
    if (linkedRefunds.length) {
      const list = linkedRefunds.map((r) => `${r.date.slice(5).replace("-", "/")} 환불 ${formatKRW(-(Number(r.amount) || 0))}`).join(", ");
      const pick = await choose({
        title: "환불 기록이 연결돼 있어요",
        message: `이 결제엔 ${list}이 연결돼 있어요.\n결제만 지우면 ${formatKRW(linkedTotal)}이 두 번 빠져요.`,
        choices: [{ key: "both", label: "환불도 같이 지우기", tone: "danger" }]
      });
      if (pick !== "both") return;
      try {
        const removed = [tx, ...linkedRefunds];
        quietNoSpendRecord();
        const saved = await localFirst(deleteExpenses(removed));
        onClose();
        toast(saved === "queued" ? `환불 ${linkedRefunds.length}건과 같이 지웠어요 (연결되면 반영돼요)` : `환불 ${linkedRefunds.length}건과 같이 지웠어요`, undoAction(removed));
      } catch {
        toast("지우지 못했어요. 다시 시도해 주세요");
      }
      return;
    }
    if (siblings.length) {
      // 🧾 나눠 적은 기록: 이것만 / 같이 적은 것 모두 (연결된 환불까지)
      const all = [tx, ...siblings];
      const pick = await choose({
        title: "나눠 적은 기록이에요",
        message: `${tx.memo || "결제"} ${formatKRW(all.reduce((s, t) => s + (Number(t.amount) || 0), 0))}을 ${all.length}개로 나눠 적었어요.`,
        choices: [{ key: "one", label: `이 기록만 지우기 · ${formatKRW(tx.amount)}` }, { key: "all", label: `${all.length}개 모두 지우기`, tone: "danger" }]
      });
      if (!pick) return;
      if (pick === "all") {
        const removed = [...all, ...siblings.flatMap((t) => refundIndex?.refunds.get(t.id) || [])];
        try {
          quietNoSpendRecord();
          const saved = await localFirst(deleteExpenses(removed));
          onClose();
          toast(saved === "queued" ? "지웠어요 (연결되면 반영돼요)" : `${all.length}개를 지웠어요`, undoAction(removed));
        } catch {
          toast("지우지 못했어요. 다시 시도해 주세요");
        }
        return;
      }
    } else if (!(await confirm({ title: "이 기록을 지울까요?", message: "지우면 둘 다 볼 수 없어요.", okText: "지우기" }))) return;
    try {
      quietNoSpendRecord();
      const saved = await localFirst(deleteExpense(tx));
      onClose();
      toast(saved === "queued" ? "지웠어요 (연결되면 반영돼요)" : "지웠어요", undoAction([tx]));
    } catch {
      toast("지우지 못했어요. 다시 시도해 주세요");
    }
  };

  const chip = (on: boolean) => `py-2 rounded-xl text-sm font-semibold transition active:scale-95 ${on ? "bg-toss-blue text-white" : "bg-toss-bg text-toss-sub hover:bg-gray-200"}`;

  // 🏢 회사 · 🎁 상품권 · 🎟️ 바우처는 하나만 (다른 걸 누르면 옮겨 가요)
  const pickPay = (k: "company" | "gift" | "discount" | null) => { setCompany(k === "company"); setSupport(false); setGift(k === "gift"); setDiscount(k === "discount"); };
  const payChip = (on: boolean) => `flex-1 min-w-0 py-2.5 rounded-xl border text-sm font-bold whitespace-nowrap transition active:scale-95 ${on ? "bg-toss-blueLight border-toss-blue text-toss-blue" : "bg-white border-toss-border text-toss-sub"}`;

  const tabs = (
    <span className="expense-tabs inline-flex">
      <Segmented size="md" options={[["spend", "지출 기록"], ["refund", "환불 기록"], ["inflow", "부가 수입"]]} value={inflowMode ? "inflow" : refund ? "refund" : "spend"}
        onChange={(v) => { if (v === "refund" && support) { setSupport(false); setCompany(false); } setInflowMode(v === "inflow"); setRefund(v === "refund"); if (v !== "refund") setLink(null); }} />
    </span>
  );
  // 💵 들어온 돈 탭: 같은 창(Sheet) 그대로 내용 · 아래 버튼만 바꿔요
  if (canSwitch && inflowMode) return <Sheet title={tabs} view="inflow" nextOnDone="empty" onClose={onClose} footer={inflowForm.footer}>{inflowForm.form}</Sheet>;

  return (
    <Sheet title={canSwitch ? tabs : refund ? (tx ? "환불 기록 수정" : "↩️ 환불 · 취소 기록") : tx ? "기록 수정" : "지출 기록"}
      subtitle={original ? `${original.date.slice(5).replace("-", "/")} ${[original.memo, original.items].filter(Boolean).join(" ") || CATEGORY_MAP[normalizeCategory(original.category)].label} · ${formatKRW(Math.abs(Number(original.amount) || 0))} 결제`
        : copyFrom ? `${copyFrom.date.slice(5).replace("-", "/")} 기록을 그대로 가져왔어요 · 날짜만 확인하세요`
        : siblings.length ? `🧾 ${formatKRW([tx!, ...siblings].reduce((s, t) => s + (Number(t.amount) || 0), 0))}을 ${siblings.length + 1}개로 나눠 적었어요` : undefined}
      view={refund ? "refund" : "spend"} nextOnDone={tx ? undefined : "empty"} onClose={onClose}
      footer={<>
        {tx && <button type="button" onClick={remove} disabled={!refundsReady} className="px-4 py-3.5 rounded-2xl bg-red-50 hover:bg-red-100 text-toss-red text-sm font-bold transition">지우기</button>}
        <button type="submit" form="expenseForm" disabled={busy || !refundsReady} className={primaryButton}>{busy ? "저장하는 중..." : tx ? "수정하기" : refund ? "환불 기록하기" : "기록하기"}</button>
      </>}>
      <form id="expenseForm" onSubmit={submit} className="space-y-5">
        {receiptReady && !refund && <ReceiptButton categories={cats.map((c) => ({ key: c.key, label: c.label }))} onRead={fillReceipt} />}
        {frequent.length > 0 && amount === 0 && !memo && (
          <div>
            <span className="block text-sm font-medium text-toss-sub mb-1.5">⭐ 자주 쓰는 지출</span>
            <div className="flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1">
              {frequent.map((f) => (
                <button key={`${f.memo}|${f.amount}|${f.category}|${f.spender}`} type="button" onClick={() => fillFrequent(f)}
                  className="frequent-chip shrink-0 px-3 py-2 rounded-2xl bg-amber-50 text-left active:scale-95 transition">
                  <span className="block text-sm font-bold text-toss-text whitespace-nowrap">{f.memo} <span className="num">{formatShort(f.amount)}</span></span>
                  <span className="block text-xs text-toss-sub whitespace-nowrap">{CATEGORY_MAP[f.category]?.short ?? ""} · {f.spender} · {f.count}번</span>
                </button>
              ))}
            </div>
          </div>
        )}
        {tx && !refund && onDuplicate && (
          <button type="button" onClick={() => onDuplicate(tx)}
            className="copy-btn w-full flex items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-toss-blueLight text-left active:scale-[0.99] transition">
            <span>
              <span className="block text-sm font-bold text-toss-blue">🔁 오늘 날짜로 한 번 더 기록</span>
              <span className="block text-xs text-toss-sub mt-0.5">같은 사용처 · 금액 · 항목으로 새 기록을 만들어요</span>
            </span>
            <span className="text-sm font-bold text-toss-blue">→</span>
          </button>
        )}
        {tx && !refund && Number(tx.amount) !== 0 && (
          <div className="flex gap-2">
            <button type="button" onClick={quickRefund} disabled={busy || !refundsReady || txRefundable <= 0}
              className={`refund-btn flex-1 min-w-0 flex items-center justify-between gap-3 px-4 py-3 rounded-2xl text-left transition ${txRefundable > 0 ? "bg-green-50 active:scale-[0.99]" : "bg-toss-bg"}`}>
              <span className={`text-sm font-bold truncate ${txRefundable > 0 ? "text-toss-green" : "text-toss-sub"}`}>
                {txRefundable <= 0 ? "↩️ 전액 환불됐어요" : txRefundable < Math.abs(Number(tx.amount) || 0) ? `↩️ 환불하기 · ${formatKRW(txRefundable)} 남음` : "↩️ 환불하기"}
              </span>
              {txRefundable > 0 && <span className="text-sm font-bold text-toss-green">→</span>}
            </button>
            {linkedRefunds.length > 0 && (
              <button type="button" onClick={cancelRefund} disabled={busy}
                className="refund-cancel-btn shrink-0 px-4 py-3 rounded-2xl bg-toss-bg text-sm font-bold text-toss-sub active:scale-95 transition">환불 취소</button>
            )}
          </div>
        )}
        <div>
          <label htmlFor="expenseDate" className="block text-sm font-medium text-toss-sub mb-1.5">{refund ? "언제 돌려받았나요?" : "언제 썼나요?"}</label>
          <input id="expenseDate" type="date" required value={date} onChange={(e) => setDate(e.target.value)} className={`${inputClass} num block min-w-0 max-w-full appearance-none`} />
        </div>

        <div>
          <span className="block text-sm font-medium text-toss-sub mb-1.5">어떤 지출인가요?</span>
          <div className="space-y-2">
            {GROUPS.filter((g) => cats.some((c) => c.group === g.key)).map((g) => (
              <div key={g.key} className="flex items-center gap-2">
                <span className={`w-12 shrink-0 text-xs font-bold ${g.text}`}>{g.shortLabel}</span>
                <div className="flex-1 grid grid-cols-3 gap-1.5">
                  {cats.filter((c) => c.group === g.key).map((c) => (
                    <button key={c.key} type="button" data-cat={c.key} onClick={() => setCategory(c.key)} className={chip(c.key === category)}>{c.short}</button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div>
          <label htmlFor="expenseMemo" className="block text-sm font-medium text-toss-sub mb-1.5">어디서 썼나요? <span className="font-normal">(선택)</span></label>
          <input id="expenseMemo" data-optional maxLength={30} placeholder="예: 쿠팡, 이마트, 스타벅스" autoComplete="off" value={memo} onChange={(e) => setMemo(e.target.value)} className={inputClass} />
          {suggestions.length > 0 && (
            <div className="flex gap-1.5 overflow-x-auto mt-2 pb-1 -mx-1 px-1">
              {suggestions.map((sg) => (
                <button key={sg.memo} type="button" onClick={() => { setMemo(sg.memo); setCategory(sg.category); if (!tx) nextAfterPick("expenseMemo"); }}
                  className="memo-chip shrink-0 px-3 py-1.5 rounded-full bg-toss-blueLight text-sm font-semibold text-toss-blue active:scale-95 transition whitespace-nowrap">
                  {sg.memo} <span className="font-normal text-toss-sub">· {CATEGORY_MAP[sg.category].short}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div>
          <label htmlFor="expenseItems" className="block text-sm font-medium text-toss-sub mb-1.5">무엇을 샀나요? <span className="font-normal">(선택)</span></label>
          <input id="expenseItems" data-optional maxLength={60} placeholder="예: 휴지 30롤, 우유, 계란" autoComplete="off" value={items} onChange={(e) => setItems(e.target.value)} className={inputClass} />
          {itemSuggestions.length > 0 && (
            <div className="flex gap-1.5 overflow-x-auto mt-2 pb-1 -mx-1 px-1">
              {itemSuggestions.map((it) => (
                <button key={it} type="button" onClick={() => { setItems(it); if (!tx) nextAfterPick("expenseItems"); }}
                  className="item-chip shrink-0 px-3 py-1.5 rounded-full bg-toss-bg text-sm font-semibold text-toss-sub active:scale-95 transition whitespace-nowrap">
                  {it}
                </button>
              ))}
            </div>
          )}
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label htmlFor="expenseAmount" className="text-sm font-medium text-toss-sub">{refund ? "얼마 돌려받았나요?" : "얼마 썼나요?"}</label>
            <button type="button" onClick={() => setAmount(0)} aria-label="금액 비우기" className="text-xs font-semibold text-toss-sub hover:text-toss-text">금액 비우기</button>
          </div>
          <CalcMoneyInput id="expenseAmount" value={amount} onChange={setAmount} />
          {supported && amount > 0 && (
            <p ref={shareLine} className="support-line mt-2 text-sm text-toss-sub num">내 부담 <b className="text-violet-600">{formatKRW(mine)}</b> · 회사 {formatKRW(amount - mine)}{overLimit && <span className="font-semibold text-amber-700"> ({Number(date.slice(5, 7))}월 한도까지)</span>}</p>
          )}
          {canHelp && (
            <div className="help-box mt-2 px-4 py-3 rounded-2xl border border-toss-border bg-white">
              <div className="flex items-center gap-3">
                <label htmlFor="expenseHelp" className="shrink-0 text-sm font-medium text-toss-sub">🏢 회사 지원</label>
                <MoneyInput id="expenseHelp" value={help} onChange={setHelp} placeholder="0"
                  className="flex-1 min-w-0 bg-toss-bg text-toss-text text-right text-base font-bold num rounded-xl px-3 py-2.5 outline-none focus:ring-2 focus:ring-toss-blue" />
              </div>
              {helped && amount > 0 && <p className="help-line mt-2 text-sm text-toss-sub num">내 부담 <b className="text-toss-text">{formatKRW(mine)}</b> · 회사 {formatKRW(amount - mine)}</p>}
            </div>
          )}
          {refund && original ? <div ref={refundAll}>{
            refundable > 0 ? (
              <button type="button" onClick={() => setAmount(refundable)}
                className="mt-2 px-3 py-1.5 rounded-full bg-green-50 text-sm font-semibold text-toss-green active:scale-95 transition">
                {refundable < (Number(original.amount) || 0) ? `남은 금액 ${formatKRW(refundable)}` : `전액 ${formatKRW(refundable)}`}
              </button>
            ) : <p className="mt-2 text-xs font-semibold text-toss-red">이 결제는 이미 전액 환불됐어요</p>
          }</div> : (
            <QuickAddChips amounts={[[1000, "+1천"], [5000, "+5천"], [10000, "+1만"], [30000, "+3만"], [50000, "+5만"]]} onAdd={(n) => setAmount((a) => a + n)} />
          )}
          {canSplit && !splits.length && amount > 0 && (
            <button type="button" onClick={(e) => { setSplits([{ category: "", amount: 0 }]); revealSplit(e.currentTarget); }}
              className="split-open mt-2 w-full py-2.5 rounded-xl bg-toss-bg text-sm font-bold text-toss-sub active:scale-[0.99] transition">🧾 항목 나눠 적기</button>
          )}
          {splitting && (
            <div ref={splitBox} data-field="box" className="split-box mt-3 p-3.5 rounded-2xl bg-toss-bg space-y-2">
              <div className="flex items-center justify-between gap-2 text-sm font-bold">
                <span className="min-w-0 truncate text-toss-text">{CATEGORY_MAP[category]?.short}</span>
                <span className={`split-rest num shrink-0 ${splitRest < 0 ? "text-toss-red" : "text-toss-text"}`}>{splitRest < 0 ? "-" : ""}{formatKRW(Math.abs(splitRest))}</span>
              </div>
              {splits.map((x, i) => (
                <div key={i} className="split-row flex items-center gap-1.5">
                  <select aria-label={`나눌 항목 ${i + 1}`} value={x.category} onChange={(e) => setSplit(i, { category: e.target.value })}
                    className={`flex-1 min-w-0 bg-white text-base font-semibold rounded-xl px-2 py-2.5 outline-none focus:ring-2 focus:ring-toss-blue ${x.category ? "text-toss-text" : "text-toss-muted"}`}>
                    <option value="" disabled>항목</option>
                    {cats.filter((c) => c.key === x.category || (c.key !== category && !splits.some((o) => o.category === c.key))).map((c) => <option key={c.key} value={c.key}>{c.short}</option>)}
                  </select>
                  <MoneyInput aria-label={`나눌 금액 ${i + 1}`} value={x.amount} onChange={(v) => setSplit(i, { amount: v })}
                    className="w-28 shrink-0 bg-white text-toss-text text-right text-base font-bold num rounded-xl px-3 py-2.5 outline-none focus:ring-2 focus:ring-toss-blue" />
                  <button type="button" aria-label={`나눈 항목 ${i + 1} 빼기`} onClick={() => setSplits((l) => l.filter((_, j) => j !== i))}
                    className="w-8 h-8 shrink-0 rounded-lg text-toss-sub flex items-center justify-center active:scale-95 transition">✕</button>
                </div>
              ))}
              {splits.length < 4 && (
                <button type="button" onClick={(e) => { setSplits((l) => [...l, { category: "", amount: 0 }]); revealSplit(e.currentTarget); }}
                  className="split-add w-full py-2 rounded-xl bg-white text-sm font-bold text-toss-blue active:scale-[0.99] transition">＋ 항목 추가</button>
              )}
            </div>
          )}
          {refund && !refundFor && (
            <RefundPicker memo={memo} candidates={candidates} link={link} onPick={(id, pressed) => {
              setLink(id); revealRefundAll(pressed);
              const o = id ? refundIndex?.byId.get(id) : null;
              if (!o) return;
              setGift(!!o.gift && !o.company);
              // 다른 결제로 바꾸면 항목 · '무엇을 샀나요'도 그 결제를 따라가요 (직접 고쳐 쓴 말은 그대로)
              setCategory(normalizeCategory(o.category));
              if (!items.trim() || items === (original?.items || "")) setItems(o.items || "");
            }} currentOriginal={original} />
          )}
        </div>

        <div>
          <span className="block text-sm font-medium text-toss-sub mb-1.5">{refund ? "누가 돌려받았나요?" : "누가 썼나요?"}</span>
          <div className="grid grid-cols-3 gap-2">
            {SPENDERS.map((sp) => (
              <button key={sp} type="button" onClick={(e) => { setSpender(sp); revealPay(e.currentTarget); }} className={`${chip(sp === spender)} py-2.5 font-bold`}>{sp}</button>
            ))}
          </div>
          {/* 🏢 회사 · 🎁 상품권 · 🎟️ 바우처: 한 줄에서 하나만 켜요 (다시 누르면 꺼짐 · v3.2.168) */}
          <div ref={payBox}>
          <div className="pay-row flex gap-2 mt-2">
            {spender !== "공동" && (
              <button type="button" role="switch" aria-checked={company} onClick={(e) => { pickPay(company ? null : "company"); revealPay(e.currentTarget); }} className={`company-switch ${payChip(company)}`}>🏢 회사</button>
            )}
            <button type="button" role="switch" aria-checked={giftPaid} onClick={(e) => { pickPay(giftPaid ? null : "gift"); revealPay(e.currentTarget); }} className={`gift-switch ${payChip(giftPaid)}`}>🎁 상품권</button>
            {!refund && !splitting && (
              <button type="button" role="switch" aria-checked={discounted} onClick={(e) => { pickPay(discounted ? null : "discount"); revealPay(e.currentTarget); }} className={`discount-switch ${payChip(discounted)}`}>🎟️ 바우처</button>
            )}
          </div>
          {spender === "태형" && !refund && company && (
            <button type="button" role="switch" aria-checked={support} onClick={(e) => { setSupport(!support); revealShare(e.currentTarget); }}
              className={`support-switch mt-2 w-full flex items-center justify-between gap-3 px-4 py-3 rounded-2xl border transition ${support ? "bg-violet-50 border-violet-300" : "bg-white border-toss-border"}`}>
              <span className="text-left text-sm font-bold text-toss-text">📚 자기계발비 ({SUPPORT_PERCENT}% 지원)</span>
              <span className={`relative w-11 h-6 shrink-0 rounded-full transition ${support ? "bg-violet-500" : "bg-gray-300"}`}>
                <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${support ? "left-[22px]" : "left-0.5"}`} />
              </span>
            </button>
          )}
          {discounted && (
            <div className="discount-box mt-2 px-4 py-3 rounded-2xl border border-toss-border bg-white space-y-2">
              <div className="flex items-center gap-3">
                <label htmlFor="expenseListPrice" className="shrink-0 text-sm font-medium text-toss-sub">정가</label>
                <MoneyInput id="expenseListPrice" value={listPrice} onChange={(v) => { setListPrice(v); revealPay(document.activeElement); }} placeholder="0"
                  className="flex-1 min-w-0 bg-toss-bg text-toss-text text-right text-base font-bold num rounded-xl px-3 py-2.5 outline-none focus:ring-2 focus:ring-toss-blue" />
              </div>
              {amount > 0 && listPrice > amount && (
                <p className="discount-line text-right text-sm text-toss-sub num">낸 돈 {formatKRW(amount)} · 혜택 <b className="text-amber-700">{formatKRW(listPrice - amount)}</b></p>
              )}
            </div>
          )}
          {cards.length > 0 && !giftPaid && !linkedRefund && <CardPicker cards={sortCards(cards, myName)} value={pickedCard} onChange={setCardPick} />}
          </div>
        </div>
      </form>
    </Sheet>
  );
}

/** ↩️ 어떤 결제의 환불인지 고르기: 같은 사용처의 최근 결제 + '연결 안 함' */
function RefundPicker({ memo, candidates, link, onPick, currentOriginal }: {
  memo: string;
  candidates: { tx: Transaction; remaining: number }[];
  link: string | null;
  /** pressed = 누른 줄 */
  onPick: (id: string | null, pressed: HTMLElement) => void;
  currentOriginal: Transaction | null;
}) {
  const md = (d: string) => d.slice(5).replace("-", "/");
  // 이미 연결된 결제가 목록(최근 5건) 밖이면 맨 위에 보여줘요
  const list = currentOriginal && !candidates.some((c) => c.tx.id === currentOriginal.id)
    ? [{ tx: currentOriginal, remaining: 0, pinned: true }, ...candidates]
    : candidates;
  const row = (on: boolean, disabled = false) =>
    `w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl border text-left transition ${on ? "border-toss-blue bg-toss-blueLight" : "border-toss-border bg-white"} ${disabled ? "opacity-50" : "active:scale-[0.99]"}`;
  return (
    <div className="refund-picker mt-3">
      <p className="text-sm font-bold text-toss-text">어떤 결제의 환불인가요?</p>
      <p className="text-xs text-toss-sub mt-0.5 mb-2">
        {!memo.trim() ? "사용처를 먼저 적으면 그 사용처의 결제를 찾아드려요" : candidates.length ? "같은 사용처의 최근 결제예요" : "같은 사용처의 결제를 못 찾았어요. 연결 없이 기록돼요"}
      </p>
      <div className="space-y-1.5">
        {list.map((c) => {
          const on = link === c.tx.id;
          const full = c.remaining <= 0 && !("pinned" in c);
          return (
            <button key={c.tx.id} type="button" disabled={full && !on} onClick={(e) => onPick(c.tx.id, e.currentTarget)} className={row(on, full && !on)}>
              <span className={`w-4 h-4 rounded-full border-2 shrink-0 ${on ? "border-toss-blue bg-toss-blue" : "border-gray-300"}`} />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-toss-text truncate">{md(c.tx.date)} {c.tx.memo || c.tx.items || "결제"}{c.tx.memo && c.tx.items ? <span className="font-normal text-toss-sub"> · {c.tx.items}</span> : null}</span>
                <span className="block text-xs text-toss-sub num">
                  {"pinned" in c ? "지금 연결된 결제" : full ? "이미 환불했어요" : c.remaining < (Number(c.tx.amount) || 0) ? `${formatKRW(c.remaining)} 남음 (${formatKRW((Number(c.tx.amount) || 0) - c.remaining)} 환불됨)` : `${formatKRW(c.remaining)} 남음`}
                </span>
              </span>
              <span className="text-sm font-bold num text-toss-text shrink-0">{formatKRW(Number(c.tx.amount) || 0)}</span>
            </button>
          );
        })}
        <button type="button" onClick={(e) => onPick(null, e.currentTarget)} className={row(link === null)}>
          <span className={`w-4 h-4 rounded-full border-2 shrink-0 ${link === null ? "border-toss-blue bg-toss-blue" : "border-gray-300"}`} />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-toss-text">연결 안 함</span>
            <span className="block text-xs text-toss-sub">어느 결제인지 모를 때</span>
          </span>
        </button>
      </div>
    </div>
  );
}
