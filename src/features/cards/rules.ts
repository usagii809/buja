// 💳 카드마다 정해진 혜택 규칙 (한곳에만 · 카드사가 바꾸면 여기만 고쳐요)
// - 확인한 날: 2027-01-01. 삼성 두 장은 공식 페이지 원문, 신한은 공식 페이지 요약 + 2차 출처로 대조
// - 공식에서 못 찾은 것은 unsure(화면에 '확인 필요')나 checks에. 추측한 값을 확정값처럼 넣지 않아요
// - 자세한 규칙 · 출처: docs/decisions.md '카드 실적' 줄

export const RULES_CHECKED = "2027-01-01";

import { estimateShinhan, type Pay } from "./estimate";

/** 횟수로 받는 혜택 */
export interface Perk {
  key: string;
  icon: string;
  label: string;
  /** 조건 한 줄 (예: 1만원 이상 · 2,000원 할인) */
  info: string;
  /** 지난달에 이만큼 썼어야 (0 = 실적과 상관없이) */
  need: number;
  /** 한 번에 받는 금액 (모르면 0) */
  off: number;
  /** 한 달 · 1년 횟수 (1~12월로 셈) */
  month?: number;
  year?: number;
  /** 기록에서 저절로 세기: 사용처 · 품목에 이 말이 있고 min 이상이면 한 번 */
  match?: RegExp;
  /** 이 말이 있으면 안 세요 (충전 · 다른 공항 등) · memoOnly = 사용처만 봐요 */
  unmatch?: RegExp;
  memoOnly?: boolean;
  min?: number;
  /** 홈 카드 칸에도 보일지 */
  home?: boolean;
  /** 공식 페이지에서 확인 못 함 */
  unsure?: boolean;
}

/** 금액 한도로 받는 할인 묶음 (지난달 실적 구간마다 한도가 달라요) */
export interface LimitGroup {
  key: string;
  icon: string;
  label: string;
  /** [지난달 실적, 이번 달 한도] 작은 것부터 */
  by: [need: number, limit: number][];
  where: string[];
}

export interface CardRules {
  kind: string;
  name: string;
  owner: "태형" | "경은";
  /** 등록할 때 미리 채우는 값 */
  monthlyGoal: number;
  yearlyGoal: number;
  yearlyName?: string;
  /** 눌러서 고르는 연회비 */
  fees: [label: string, amount: number][];
  /** 혜택이 달라지는 지난달 실적 구간 (작은 것부터) */
  tiers: number[];
  /** 월 목표로 고를 수 있는 구간 (없으면 정해진 목표 하나) */
  goalChoices?: number[];
  /** 새로 발급하면 다음 달까지 이 구간으로 쳐요 */
  newTier: number;
  perks: Perk[];
  limits: LimitGroup[];
  /** 기록으로 한도 혜택 예상하기 (묶음 이름 → 원) */
  estimate?: (pays: Pay[]) => Record<string, number>;
  /** 연간 실적으로 받는 것 (1년에 한 번 · 전년도 실적으로 정해짐) */
  gift?: { icon: string; label: string; value: number };
  /** 국내 환불을 처음 결제한 달에서 빼는 카드 */
  refundToPaidMonth?: boolean;
  /** 카드사가 실적에서 빼는 결제인지 (사용처나 품목 하나를 보고) */
  skip?: (text: string) => boolean;
  /** 실적과 상관없는 혜택 · 알아둘 것 */
  notes: string[];
  /** 카드사에 확인할 것 */
  checks: string[];
}

const MILE = "1,000원에 1마일. 국내형이나 해외형 중 고른 곳은 1마일 더 (더 주는 건 한 달 1,000마일까지)";

// 신한이 실적에서 빼는 것: 세금 · 4대보험 · 관리비 · 가스 · 전기 · 수도 · TV수신료 · 상품권/선불 충전 · 철도 · 학교 납입금
const SKIP_PARTS = /도시가스|가스요금|가스비|전기요금|전기료|한국전력|수도요금|수도세|tv수신료|상품권|선불카드|티머니충전|교통카드충전|지방세|재산세|주민세|소득세|종합부동산세|종부세|국세청|건강보험|국민연금|고용보험|산재보험|4대보험|학교납입금|대학등록금|철도승차권|기차표/;
// 짧은 말은 다른 말 속에 들어 있을 수 있어서 낱말이 똑같을 때만 (자동'차세'차 · 미'국세'제)
const SKIP_WORDS = new Set(["국세", "한전", "전기세", "자동차세", "등록금", "코레일", "ktx", "srt"]);
export function shinhanSkip(text: string): boolean {
  const low = text.toLowerCase(), words = low.split(/[^0-9a-z가-힣]+/).filter(Boolean);
  if (SKIP_PARTS.test(low.replace(/\s+/g, ""))) return true;
  if (words.some((w) => /^(아파트|빌라|오피스텔|건물|집|\d+월|\d+월분)?관리비$/.test(w))) return !/피부|두피|체형|손톱|네일/.test(low);
  return words.some((w) => SKIP_WORDS.has(w) && !(w === "등록금" && /헬스|학원|운동|요가|필라테스|수영/.test(low)));
}

export const CARD_RULES: CardRules[] = [
  {
    kind: "samsung-the1", name: "삼성 THE 1", owner: "태형", monthlyGoal: 300_000, yearlyGoal: 6_000_000, yearlyName: "호텔 식사권",
    fees: [["스카이패스 · 국내", 245_000], ["스카이패스 · 해외", 250_000], ["포인트 · 국내", 195_000], ["포인트 · 해외", 200_000]],
    tiers: [300_000], newTier: 300_000, limits: [],
    perks: [
      { key: "starbucks", icon: "☕", label: "스타벅스", info: "1만원 이상 · 2,000원 할인", need: 300_000, off: 2000, month: 2, year: 12, match: /스타벅스|스벅|starbucks/i, unmatch: /충전|상품권|기프트|캡슐/, memoOnly: true, min: 10_000, home: true },
      { key: "taxi", icon: "🚕", label: "택시", info: "1만원 이상 · 2,000원 할인", need: 300_000, off: 2000, month: 1, year: 6, match: /택시|taxi/i, min: 10_000, home: true },
      { key: "airportParking", icon: "🅿️", label: "인천공항 주차", info: "3만원 이상 · 1만원 할인", need: 300_000, off: 10_000, month: 1, year: 4, match: /인천.*공항.*주차|주차.*인천.*공항/, min: 30_000, home: true },
      { key: "lounge", icon: "✈️", label: "인천공항 라운지", info: "본인 무료", need: 300_000, off: 0, year: 2, unsure: true }
    ],
    gift: { icon: "🍽️", label: "식사권", value: 150_000 },
    notes: [`스카이패스형: ${MILE}`, "포인트형: 국내 1%, 백화점 · 여행 · 골프 · 해외 1.5%", "무이자할부는 할인이 안 돼요"],
    checks: ["식사권 실적 600만원을 1~12월로 세는지, 발급한 날부터 1년으로 세는지", "실적에서 빠지는 결제와, 환불을 어느 달에서 빼는지", "1년 횟수가 1월에 다시 시작되는지"]
  },
  {
    kind: "shinhan-discount-plan-plus", name: "신한 Discount Plan+", owner: "태형", monthlyGoal: 800_000, yearlyGoal: 0,
    fees: [["국내 · 해외 같음", 50_000]],
    tiers: [300_000, 400_000, 800_000, 1_200_000, 1_500_000, 1_800_000], goalChoices: [400_000, 800_000, 1_200_000, 1_800_000], newTier: 400_000,
    limits: [
      { key: "time", icon: "⏰", label: "시간대 10%", by: [[400_000, 5000], [800_000, 10_000], [1_200_000, 15_000], [1_800_000, 20_000]],
        where: ["오전 7시~오후 3시: 카페(스타벅스 · 투썸 · 폴바셋 · 커피빈 · 메가커피 · 이디야), 음식점", "오후 6~10시: 편의점, 배달앱(배민 · 요기요 · 쿠팡이츠 · 땡겨요)", "종류마다 하루 1번 · 한 번에 1만원까지"] },
      { key: "daily", icon: "🛒", label: "쇼핑 10% · 생활 5%", by: [[400_000, 15_000], [800_000, 25_000], [1_200_000, 35_000], [1_800_000, 50_000]],
        where: ["10%: 이마트 · 트레이더스 · 롯데마트(매장), 쿠팡 · 네이버플러스 스토어 · SSG · 무신사 · 29CM, 프리미엄 아울렛, 올리브영 · 다이소(매장)", "5%: 주유 · 쏘카 · 주차 · 택시 · 해외 · 병원 · 약국 · 미용실 · 교보문고 · YES24", "종류마다 하루 1번 · 한 달 5번 · 한 번에 5만원까지 (올리브영과 다이소는 같은 종류)"] },
      { key: "auto", icon: "🔁", label: "정기 결제 10~20%", by: [[400_000, 5000], [800_000, 10_000], [1_200_000, 15_000], [1_800_000, 20_000]],
        where: ["10%: 관리비 · 도시가스 · 전기 · 통신(한 달 1번 · 인터넷 결합은 안 됨) 자동납부", "20%: 넷플릭스 · 유튜브 · 티빙 · 디즈니플러스 · 밀리의서재, 쿠팡 와우 · 네이버플러스", "5%: 헬스 · 수영 등 (하루 1번)"] },
      { key: "movie", icon: "🎬", label: "영화 5,000원", by: [[400_000, 5000]], where: ["CGV · 롯데시네마 12,000원 이상 · 한 달 1번"] }
    ],
    perks: [
      { key: "groceries", icon: "🧺", label: "장보기 캐시백", info: "이마트 · 트레이더스 · 롯데마트 3만원 이상 · 3만원 (2년 차부터는 1년 1,000만원 이상)", need: 0, off: 30_000, year: 1, match: /이마트(?!\s*(24|에브리데이|몰))|트레이더스|롯데마트/, unmatch: /상품권|충전/, memoOnly: true, min: 30_000 },
      { key: "lounge", icon: "✈️", label: "국내 공항 라운지", info: "본인 무료", need: 300_000, off: 0, year: 2 },
      { key: "engineOil", icon: "🔧", label: "스피드메이트", info: "국산차 엔진오일 3만원 할인", need: 300_000, off: 30_000, month: 1, year: 3, match: /스피드메이트/, memoOnly: true, min: 1 },
      { key: "themePark", icon: "🎡", label: "에버랜드 · 롯데월드", info: "자유이용권 50%", need: 300_000, off: 0, year: 3, unsure: true, match: /에버랜드|롯데월드/, memoOnly: true, min: 1 }
    ],
    refundToPaidMonth: true,
    estimate: estimateShinhan,
    skip: shinhanSkip,
    notes: ["매달 1일은 시간대 · 쇼핑/생활의 첫 할인이 2배", "150만원부터 3,000원, 180만원부터 5,000원을 따로 돌려받아요", "영수증에 네이버페이 · 카카오페이로 찍히면 할인이 안 돼요"],
    checks: ["할인받은 결제도 실적에 들어가는지", "프리미엄 아울렛도 하루 1번 · 한 달 5번인지", "네이버플러스 스토어에서 네이버페이로 내도 할인되는지"]
  },
  {
    kind: "samsung-mileage-platinum", name: "& MILEAGE PLATINUM", owner: "경은", monthlyGoal: 0, yearlyGoal: 0,
    fees: [["국내", 47_000], ["해외", 49_000]],
    tiers: [300_000], newTier: 300_000, limits: [],
    perks: [
      { key: "lounge", icon: "✈️", label: "인천공항 라운지", info: "본인 무료", need: 300_000, off: 0, year: 2, unsure: true },
      { key: "valet", icon: "🚗", label: "인천공항 발레파킹", info: "발레비 무료 (주차비는 따로)", need: 300_000, off: 0, month: 1, unsure: true }
    ],
    notes: [MILE, "국내형: 백화점 · 주유 · 커피 · 편의점 · 택시", "마일리지는 실적과 상관없이 쌓여요"],
    checks: ["공항 혜택이 국내전용 카드에도 되는지", "실적에서 빠지는 결제"]
  }
];

export const rulesOf = (kind?: string): CardRules | undefined => (kind ? CARD_RULES.find((r) => r.kind === kind) : undefined);

/** 그 실적이면 한 달에 받는 할인 한도 (한도형 카드만) */
export const limitOf = (g: LimitGroup, reached: number) => g.by.reduce((v, [need, limit]) => (reached >= need ? limit : v), 0);
export const limitSum = (r: CardRules, reached: number) => r.limits.reduce((s, g) => s + limitOf(g, reached), 0);
