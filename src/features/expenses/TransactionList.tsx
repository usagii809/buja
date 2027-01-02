import { useEffect, useRef, useState } from "react";
import { CATEGORY_MAP, normalizeCategory } from "../../lib/categories";
import { downloadCsv } from "../../lib/csv";
import { formatKRW, formatShort } from "../../lib/format";
import { isHelped, isSupported, netCompanyShare } from "../../lib/support";
import { isGift, isHousehold, type Inflow, type Transaction } from "../../lib/types";
import { Card } from "../../ui/controls";
import { useFeedback } from "../../ui/feedback";
import { SearchInput } from "../../ui/SearchInput";
import { inflowTotal } from "../inflow/calc";
import { filterOptions, matchInflow, matchTx, type FilterKey } from "./filters";
import { mergedRefundIds, type RefundIndex } from "./refunds";
import { SkeletonRows } from "../../ui/Loading";
import { groupByDate, TxDayGroups, withInflows, type TxDayGroup } from "./TxRows";

const PAGE = 15;
const sum = (list: Transaction[]) => list.reduce((s, tx) => s + (Number(tx.amount) || 0), 0);

export function TransactionList({ txs, inflows, ym, now, refundIndex, onEdit, onEditInflow, onSearchAll, total, onOpenTotal, loading = false }: { txs: Transaction[]; inflows: Inflow[]; ym: string; now: Date; refundIndex?: RefundIndex; onEdit: (tx: Transaction) => void; onEditInflow: (item: Inflow) => void; onSearchAll?: (query: string) => void; loading?: boolean;
  /** 💳 이 달 전체 쓴 돈 (대출금 · 관리비 · 정기 결제까지) · 누르면 넣고 빼는 도넛 */
  total?: number; onOpenTotal?: () => void }) {
  const { toast } = useFeedback();
  const [filter, setFilter] = useState<FilterKey>("ALL");
  const chipsRef = useRef<HTMLDivElement>(null);
  // 켜진 필터를 다시 누르면 '전체'로 · 필터 줄도 맨 앞으로 (옆으로 밀려 있으면 '전체'가 켜진 게 안 보여서)
  const pickFilter = (key: FilterKey) => {
    if (key === "ALL" || key === filter) {
      setFilter("ALL");
      chipsRef.current?.scrollTo({ left: 0, behavior: "smooth" });
    } else setFilter(key);
  };
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  // 처음엔 최근 15건 정도만, '더 보기'로 20건씩 더
  const [limit, setLimit] = useState(PAGE);
  useEffect(() => setLimit(PAGE), [ym, filter, query]);
  // ✨ 이 달을 연 뒤에 새로 생긴 기록(내가 · 상대가 방금 적은 것)은 위에서 살짝 내려오며 반짝여요
  const [openedAt, setOpenedAt] = useState(() => Date.now());
  useEffect(() => setOpenedAt(Date.now()), [ym]);
  const isFresh = (tx: { createdAt?: number }) => {
    const c = Number(tx.createdAt) || 0;
    return c > openedAt && Date.now() - c < 5000;
  };

  const filtered = txs.filter((tx) => matchTx(tx, filter, query));
  const income = inflows.filter((x) => matchInflow(x, filter, query));
  const household = filtered.filter(isHousehold);
  const company = filtered.filter((tx) => tx.company);
  const gifts = filtered.filter(isGift);
  // 📚 자기계발비는 영업활동비가 아니라서 합계 · 엑셀에 안 섞고 따로 한 줄 (회사 돈 필터에서만)
  const supported = filter === "COMPANY" ? filtered.filter(isSupported) : [];
  // 🏢 회사 지원(통신비 등)도 따로 한 줄
  const helped = filter === "COMPANY" ? filtered.filter(isHelped) : [];
  const shareSum = (list: typeof filtered) => formatKRW(list.reduce((s, tx) => s + netCompanyShare(tx, refundIndex?.totals), 0));

  // 날짜별 묶음 (이미 최신순 정렬) · 💵 들어온 돈도 같은 날짜에
  const groups = withInflows(groupByDate(filtered), income);

  // 날짜 묶음이 중간에 잘리지 않게, 묶음 단위로 limit까지
  const visible: TxDayGroup[] = [];
  let shown = 0;
  for (const g of groups) {
    if (visible.length && shown >= limit) break;
    visible.push(g);
    shown += g.items.length + (g.inflows?.length ?? 0);
  }
  const hidden = filtered.length + income.length - shown;

  const exportCompany = () => {
    const rows = [...company].sort((a, b) => a.date.localeCompare(b.date)).map((tx) => [
      tx.date, tx.memo || "", tx.items || "", CATEGORY_MAP[normalizeCategory(tx.category)].label, Number(tx.amount) || 0
    ]);
    rows.push(["합계", "", "", "", sum(company)]);
    downloadCsv(`영업활동비_${ym}.csv`, ["날짜", "사용처", "내용", "카테고리", "금액"], rows);
    toast("영업활동비 파일을 저장했어요");
  };

  // 첫 줄: 쓴 돈 건수 · 합계 / 들어온 돈은 따로 한 줄 / 마지막 줄: 회사 돈 · 상품권 별도 (한 줄에 다 넣으면 뒤가 잘려서)
  let summary: string;
  const extras: string[] = [];
  if (filter === "COMPANY") summary = `${company.length}건 · 영업활동비 ${formatKRW(sum(company))}`;
  else if (filter === "INFLOW") summary = `${income.length}건 · +${formatKRW(inflowTotal(income))}`;
  else if (filter === "GIFT") summary = `${gifts.length}건 · 상품권으로 ${formatKRW(sum(gifts))}`;
  else {
    // 같은 날 결제에 합친 환불은 건수에서 빼요 (목록에 따로 안 보여서)
    summary = `지출 ${filtered.length - mergedRefundIds(filtered).size}건 · ${formatKRW(sum(household))}`;
    if (company.length) extras.push(`🏢 회사 돈 ${formatShort(sum(company))}`);
    if (gifts.length) extras.push(`🎁 상품권 ${formatShort(sum(gifts))}`);
  }
  const busy = loading && txs.length === 0;
  if (busy) { summary = "불러오는 중…"; extras.length = 0; }

  return (
    <Card>
      <div className="flex items-center justify-between mb-3">
        <div className="min-w-0">
          <h2 className="text-base font-bold text-toss-text">내역</h2>
          <p className="list-summary text-xs text-toss-sub mt-0.5 num">{summary}</p>
          {!busy && supported.length > 0 && <p className="list-support text-xs text-toss-sub num">{supported.length}건 · 자기계발비 {shareSum(supported)}</p>}
          {!busy && helped.length > 0 && <p className="list-help text-xs text-toss-sub num">{helped.length}건 · 회사 지원 {shareSum(helped)}</p>}
          {!busy && filter !== "INFLOW" && income.length > 0 && <p className="list-inflow text-xs text-toss-sub num">부가 수입 {income.length}건 · <span className="font-semibold text-toss-green">+{formatKRW(inflowTotal(income))}</span></p>}
          {extras.length > 0 && <p className="list-extras text-xs text-toss-sub num">{extras.join(" · ")} 별도</p>}
        </div>
        <button type="button" onClick={() => { setSearchOpen((o) => !o); if (searchOpen) setQuery(""); }} aria-label="검색"
          className={`w-9 h-9 shrink-0 rounded-xl flex items-center justify-center transition ${searchOpen ? "bg-toss-blueLight text-toss-blue" : "bg-toss-bg text-toss-sub"}`}>
          <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.4" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7" /><path strokeLinecap="round" d="M20 20l-3.5-3.5" /></svg>
        </button>
      </div>

      {!busy && !!total && filter === "ALL" && !query && (
        <button type="button" onClick={onOpenTotal}
          className="list-total w-full mb-3 flex items-center justify-between gap-2 px-3 py-3 rounded-xl bg-toss-bg text-left active:opacity-70">
          <span className="text-sm font-semibold text-toss-text whitespace-nowrap">{Number(ym.slice(5))}월 전체 지출</span>
          <span className="text-base font-bold num text-toss-text whitespace-nowrap">{formatKRW(total)}<b className="ml-1.5 text-toss-blue">›</b></span>
        </button>
      )}

      {searchOpen && (
        <div className="mb-2">
          <SearchInput autoFocus value={query} onChange={setQuery} placeholder="사용처, 품목으로 찾기" className="py-2.5" />
        </div>
      )}
      {searchOpen && onSearchAll && (
        <button type="button" onClick={() => onSearchAll(query)}
          className="search-all w-full mb-2 py-2 rounded-xl bg-toss-blueLight text-toss-blue text-sm font-bold active:scale-[0.99] transition">
          🔎 {query.trim() ? `'${query.trim()}' 전체 기간에서 찾기` : "전체 기간에서 찾기"}
        </button>
      )}

      <div ref={chipsRef} className="flex gap-1.5 overflow-x-auto pb-2 -mx-1 px-1 mb-1">
        {filterOptions().map(([key, label]) => (
          <button key={key} type="button" onClick={() => pickFilter(key)}
            className={`filter-chip shrink-0 px-3 py-1.5 rounded-full text-sm font-semibold whitespace-nowrap transition ${filter === key ? (key === "COMPANY" ? "bg-indigo-500 text-white" : key === "GIFT" ? "bg-pink-500 text-white" : key === "INFLOW" ? "bg-toss-green text-white" : "bg-toss-blue text-white") : "bg-toss-bg text-toss-sub"}`}>
            {label}
          </button>
        ))}
      </div>

      {filter === "COMPANY" && company.length > 0 && (
        <button type="button" onClick={exportCompany}
          className="w-full mb-2 py-2.5 rounded-xl bg-indigo-50 text-indigo-700 text-sm font-bold active:scale-[0.99] transition">
          📄 이번 달 영업활동비 엑셀로 받기
        </button>
      )}

      {busy ? (
        <SkeletonRows n={4} />
      ) : groups.length === 0 ? (
        <div className="py-10 text-center">
          <p className="text-base font-bold text-toss-text">{txs.length || inflows.length ? "조건에 맞는 기록이 없어요" : "아직 기록이 없어요"}</p>
          <p className="text-sm text-toss-sub mt-1">{txs.length || inflows.length ? "다른 필터나 검색어로 찾아보세요" : "아래 버튼으로 첫 지출을 남겨보세요"}</p>
        </div>
      ) : <TxDayGroups groups={visible} now={now} refundIndex={refundIndex} onEdit={onEdit} onEditInflow={onEditInflow} isFresh={isFresh} companyView={filter === "COMPANY"} />}

      {hidden > 0 && (
        <button type="button" onClick={() => setLimit((l) => l + 20)}
          className="tx-more w-full mt-3 py-3 rounded-xl bg-toss-bg text-sm font-bold text-toss-sub active:scale-[0.99] transition">
          {/* 누르면 보여줄 만큼만 숫자로 */}이전 기록 <span className="num">{Math.min(hidden, 20)}건</span> 더 보기
        </button>
      )}
      {hidden <= 0 && limit > PAGE && (
        <button type="button" onClick={() => setLimit(PAGE)} className="w-full mt-3 py-2 text-xs font-bold text-toss-sub">접기 ▲</button>
      )}
    </Card>
  );
}
