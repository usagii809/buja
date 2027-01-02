export type Spender = "태형" | "경은" | "공동";

export interface Transaction {
  id: string;
  date: string; // YYYY-MM-DD
  yearMonth: string; // YYYY-MM
  category: string;
  spender?: string;
  /** 0보다 작으면 환불·취소 (그날 지출에서 빠져요) */
  amount: number;
  /** 어디서 (사용처: 쿠팡, 이마트 …) */
  memo?: string;
  /** 무엇을 (품목: 휴지, 우유 …) */
  items?: string;
  createdAt?: number;
  updatedAt?: number;
  createdBy?: string;
  /** 매달 자동 기록으로 생긴 내역 */
  auto?: boolean;
  /** 회사 돈(영업활동비)으로 쓴 내역: 기록만 하고 가계부 계산에서는 빠져요 */
  company?: boolean;
  /** 쿠폰·상품권(선물 받은 것)으로 산 내역: 기록만 하고 가계부 계산에서는 빠져요 (내 돈이 안 나가서) */
  gift?: boolean;
  /** 📚 자기계발비(회사 70% 지원)의 원래 가격. amount엔 내가 내는 30%만 있어요 (lib/support.ts) */
  fullPrice?: number;
  /** 🏢 회사가 내주는 금액 (통신비 지원 등). amount엔 내 부담만 있어요: 전체 요금 = amount + companyPaid (lib/support.ts · v3.7.202) */
  companyPaid?: number;
  /** 🎟️ 바우처 · 할인 전 원래 가격. amount엔 실제로 낸 돈만 있어요 (lib/discount.ts) */
  listPrice?: number;
  /** 💳 결제한 카드 (cards 문서 id · 없으면 모름 · v3.2.185) */
  card?: string;
  recurringId?: string;
  /** 환불·부분취소: 원래 결제 기록 id */
  refundOf?: string;
  /** 🧾 한 번 결제를 여러 항목으로 나눠 적은 기록끼리 같은 값 (v3.2.153) */
  splitId?: string;
  /** 아직 서버에 못 올린 기록 (화면 표시용, 저장하지 않아요) */
  pending?: boolean;
  /** 같이 보기 반응: uid → 이모지 */
  reactions?: Record<string, Reaction>;
}

export interface Reaction {
  e: string;
  at: number;
}

/** 가계부 계산에 들어가는 지출인지 (회사 돈 · 쿠폰/상품권은 제외) */
export const isHousehold = (t: Pick<Transaction, "company" | "gift">) => !t.company && !t.gift;
/** 🔁 2026년 12월부터 정기 결제(자동 기록)는 고정지출로 쳐요. 그 전 달은 예전처럼 변동지출 그대로 */
export const RECURRING_FIXED_FROM = "2026-12";
export const recurringIsFixed = (ym: string) => ym >= RECURRING_FIXED_FROM;
/** 고정지출로 치는 정기 결제 기록인지 */
export const isFixedRecurring = (t: Pick<Transaction, "auto" | "date">) => !!t.auto && recurringIsFixed(String(t.date || "").slice(0, 7));
/** 변동지출(가용 예산 · 항목별 예산 · 그래프 · 카테고리 비교)에 들어가는 기록인지 (가계부 기록 중에서) */
export const isVariable = (t: Pick<Transaction, "auto" | "date">) => !isFixedRecurring(t);

/** 🎁 쿠폰·상품권으로 산 기록인지 (회사 돈이 우선) */
export const isGift = (t: Pick<Transaction, "company" | "gift">) => !!t.gift && !t.company;

/** 환불·취소 기록인지 */
export const isRefund = (t: Pick<Transaction, "amount">) => (Number(t.amount) || 0) < 0;

export interface RecurringRule {
  id: string;
  memo: string;
  /** 내 부담 (회사가 내주는 금액은 뺀 값) */
  amount: number;
  /** 🏢 매달 회사가 내주는 금액 (기록할 때 그대로 옮겨 적어요 · v3.7.202) */
  companyPaid?: number;
  /** 1~31 (31 = 말일) */
  day: number;
  category: string;
  spender: string;
  /** 💳 결제 카드 (기록할 때 그대로 옮겨 적어요) */
  card?: string;
  /** 이미 기록한 달 (YYYY-MM) */
  postedMonths?: string[];
  createdAt?: number;
}

export interface GoalHistory {
  at: number;
  amount: number;
  /** 누가 넣었/뺐는지 (uid, 같이 보기용 · 예전 기록엔 없어요) */
  by?: string;
  /** 월말 정산으로 들어온 돈이면 그 달 (YYYY-MM) */
  settle?: string;
}

export interface Goal {
  id: string;
  name: string;
  emoji: string;
  target: number;
  saved: number;
  /** 매달 모을 돈 (선택) */
  monthly?: number;
  history?: GoalHistory[];
  createdAt?: number;
  /** 만든 사람 uid (같이 보기용) */
  createdBy?: string;
}

/** 계정별 프로필 (사진은 작게 줄여서 문서에 바로 저장) */
export interface Profile {
  uid: string;
  name?: "태형" | "경은";
  /** data:image/jpeg;base64,… (192px) */
  photo?: string;
  /** '같이 보기'를 마지막으로 연 시각 (기기가 달라도 같은 계정이면 읽음으로) */
  feedSeenAt?: number;
  /** 내 설정 (화면 모드 · 탭 선택 · 알림 종류 등) → 어느 기기에서 열어도 똑같이 */
  prefs?: import("./prefs").Prefs;
  /** 💪 운동 · 🍺 금주 챌린지 기록 (각자 따로) */
  habits?: import("../features/noSpend/habits").Habits;
}

export type LotteryTier = "jackpot" | "prize" | "love" | "bomb" | "almost" | "lose";

/** 하루 한 장 복권. 여는 순간 결과가 서버에 고정돼서 다시 뽑을 수 없어요 */
export interface LotteryTicket {
  id: string;
  uid: string;
  name?: string;
  date: string;
  /** 세 칸 그림 ("7", "💎", "🐷" …) */
  symbols: string[];
  /** 예전 숫자 복권 호환 */
  digits?: number[];
  tier: LotteryTier;
  /** 2~6등 */
  rank?: number;
  prize: string;
  revealed: boolean;
  createdAt?: number;
  /** 복권을 긁은 시각 */
  revealedAt?: number;
  /** 쿠폰을 쓴 시각 */
  usedAt?: number;
  /** 상대가 전체 화면 알림에서 [확인]을 누른 시각 (있으면 다시 안 떠요 · 폰 · 웹 같이) */
  usedSeenAt?: number;
}

/** 월말 정산 기록 (months/{ym}.settlement) */
export interface Settlement {
  at: number;
  by?: string;
  /** 넘어가기를 눌렀으면 true */
  skipped?: boolean;
  goalId?: string;
  goalName?: string;
  amount?: number;
}

/**
 * 🧾 '쓴 내역' 창을 열 대상: 금액 · 항목이 보이는 곳은 어디서 눌러도 같은 창으로 (12/14 태형)
 * 보고 있는 달 기록에서 골라요. 날짜(date)면 그날 기록 전부, 아니면 가계부 기록 중 조건에 맞는 것
 */
export interface ListTarget {
  /** 창 제목 (날짜가 아니면 뒤에 '내역'이 붙어요) */
  title: string;
  subtitle?: string;
  categories?: string[];
  date?: string;
  /** 이 날짜(일)부터 ~ 까지 · 변동지출만 (가용 예산 칸과 같은 기준) */
  range?: { from: number; to: number };
  spender?: string;
  /** 💳 이 카드로 결제한 것만 (금액은 카드에 결제된 금액으로) · 그 달 실적 / 실적에서 빠진 것 / 1년 실적 */
  card?: string;
  cardPart?: "month" | "skipped" | "year";
  /** 📚 그 달 자기계발비만 (금액은 회사가 내준 돈으로) */
  support?: boolean;
  /** 고른 기록을 그대로 (연간 결산처럼 보고 있는 달 밖의 기록) */
  txs?: Transaction[];
  /** txs를 고른 기준 (기록을 고쳐서 기준에 안 맞게 되면 목록에서도 빼요) */
  pick?: (t: Transaction) => boolean;
}

/**
 * 💳 카드 (cards/{id} · v3.2.185): 실적 목표 · 연회비. 카드 번호는 저장하지 않아요
 */
export interface PayCard {
  id: string;
  name: string;
  owner: "태형" | "경은";
  /** 연회비 (0 = 안 적음) */
  fee: number;
  /** 연회비 나가는 날 (둘 다 있거나 둘 다 0) */
  feeMonth: number;
  feeDay: number;
  /** 연회비를 지출로 기록할 항목 (없으면 기타 생활비) */
  feeCategory?: string;
  /** 이 날짜부터 나가는 연회비만 기록해요 (연회비 · 나가는 날을 정한 날 · 없으면 등록한 날) */
  feeSince?: string;
  /** 이미 기록한 해 (YYYY · 기록을 지워도 다시 안 생기게) */
  feeYears?: string[];
  /** 한 달 실적 목표 (0 = 없음) */
  monthlyGoal: number;
  /** 1년 실적 목표 (0 = 없음) · 채우면 받는 것 · 세기 시작하는 달(1~12) */
  yearlyGoal: number;
  yearlyName?: string;
  yearlyFrom?: number;
  /** 어떤 카드인지 (features/cards/rules.ts의 CARD_RULES · 직접 적은 카드는 없음) */
  kind?: string;
  createdAt?: number;
  /** 발급한 달 (YYYY-MM · 모르면 없음 · v3.3.194). 새 카드는 다음 달까지 실적 없이 혜택을 줘요 */
  issued?: string;
  /** 혜택으로 센 결제를 손으로 고친 것: 혜택 → 결제 id(나눠 적었으면 splitId) → 추가(true · 한도형 할인은 영역 이름) / 제외(false). 날짜를 옮겨도 그대로라 달로 안 나눠요 */
  picks?: Record<string, Record<string, boolean | string>>;
  /** 카드 질문의 답 (rules.ts의 asks · 없으면 아직 모름): 해외겸용인지 · 결합 요금인지 등 */
  answers?: Record<string, boolean>;
  /** 🎁 이벤트로 받을 돈 (이벤트 id → 내용) */
  events?: Record<string, CardEvent>;
  /** 달마다 손으로 적은 것 (YYYY-MM) */
  months?: Record<string, CardMonth>;
  /** 1년 실적을 카드사 앱 금액으로 맞춘 차이 (세기 시작하는 달 YYYY-MM → 차이 · 맞춘 달) */
  yearAdj?: Record<string, { n: number; ym: string }>;
  /** 1년에 한 번 받는 것(호텔 식사권)의 상태 (해 YYYY) */
  gifts?: Record<string, CardGift>;
}
/** 🎁 카드 이벤트 하나 (캐시백 등 · 날짜는 YYYY-MM-DD) */
export interface CardEvent {
  name: string;
  /** 받을 금액 */
  amount: number;
  /** 받는 조건 (글) */
  condition?: string;
  /** 이 카드로 이만큼 쓰는 조건 (원 · 없으면 금액 조건 없음) · from부터 due까지 적은 지출로 세요 */
  spend?: number;
  from?: string;
  /** 조건 마감일 · 지급 예정일 */
  due?: string;
  payAt?: string;
  /** 먼저 채워야 하는 이벤트 (같은 카드의 이벤트 id) */
  needs?: string;
  /** 지킬 것 (예: 마케팅 동의 유지) */
  memo?: string;
  /** 조건을 채웠다고 직접 체크 */
  met?: boolean;
  /** 받은 날 · 실제 금액 */
  got?: { at: string; amount: number };
  createdAt?: number;
}
export type GiftState = "before" | "asked" | "used" | "none";
export interface CardGift {
  state: GiftState;
  /** 신청한 날 · 다녀왔다고 적은 날 (YYYY-MM-DD) */
  at?: string;
  usedAt?: string;
}
export interface CardMonth {
  /** 그 달 실적 구간을 직접 고른 것 (원 · 0 = 못 채움). 적은 지출보다 먼저 봐요 */
  met?: number;
  /** 카드사 앱 금액 − 적은 지출 */
  adj?: number;
  /** 기록에 없는 결제에서 쓴 횟수 = n − auto (auto = 그때 기록에서 저절로 센 횟수 · 그 뒤에 저절로 더 세면 그만큼 줄여서 두 번 안 세요) */
  uses?: Record<string, { n: number; auto: number }>;
  /** 한도 혜택을 손으로 고친 것: n = 받은 금액, at = 고친 시각 (그 뒤에 적은 결제의 할인만 더해요 · v3.6.200 전에 고친 것은 at 없이 auto = 그때 예상, 늘어난 만큼 더함) */
  got?: Record<string, { n: number; auto: number; at?: number }>;
}

/** 💵 들어온 돈 받은 사람 (보너스 · 성과급처럼 각자 받는 돈이라 '공동'은 없어요 · v3.2.123) */
export type InflowPerson = "태형" | "경은";
export const INFLOW_PEOPLE: InflowPerson[] = ["태형", "경은"];

/**
 * 💵 들어온 돈 (inflows/{id}): 보너스 · 성과급처럼 기본 수입 말고 그 달에 더 들어온 돈 (12/20 태형)
 * - 그 달 가용 예산(💸 지출 칸)에 더해요
 * - 예상 저축액 · 성적표 저축률은 '기본 수입 + 들어온 돈' 기준
 */
export interface Inflow {
  id: string;
  date: string; // YYYY-MM-DD
  yearMonth: string; // YYYY-MM
  amount: number;
  who: InflowPerson;
  /** 무슨 돈 (예: 연말 보너스) */
  memo?: string;
  createdAt?: number;
  updatedAt?: number;
  createdBy?: string;
}
