// 💳 카드마다 정해진 혜택 규칙 (한곳에만 · 카드사가 바꾸면 여기만 고쳐요)
// - 확인한 날: 2027-01-02. 신한 상품 페이지 · 신한 마스터카드 플래티늄 안내장 · 삼성카드 상품 페이지의 원문을 한 줄씩 대조
// - 한도형 할인의 숫자(할인율 · 시간 · 횟수)는 areas 한 곳: 예상 계산(estimate.ts)과 혜택 창이 같은 표를 써요
// - 공식에서 못 찾은 것은 unsure(화면에 '확인 안 됨')나 checks에. 추측한 값을 확정값처럼 넣지 않아요
// - 자세한 규칙 · 출처: docs/decisions.md '카드 혜택 상세' 줄

export const RULES_CHECKED = "2027-01-02";

import { MART, MART_NOT, shinhanHits, type Estimate, type EstimateOpts, type Pay } from "./estimate";

/** 카드마다 사람이 답해야 정해지는 것 (답은 카드 문서의 answers · 모르면 할인으로 안 세고 '확인 필요') */
export interface Ask { key: string; label: string; yes: string; no: string }

/** 횟수로 받는 혜택 */
export interface Perk {
  key: string;
  icon: string;
  label: string;
  /** 조건 한 줄 (예: 1만원 이상 · 2,000원 할인) */
  info: string;
  /** 지난달에 이만큼 썼어야 (0 = 실적과 상관없이) */
  need: number;
  /** 한 번에 받는 금액 (모르면 0) · 할인이 아니면 그 이름 (캐시백) */
  off: number;
  word?: string;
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
  /** 카드 창에서 '가끔 쓰는 혜택'으로 접어 둘지 */
  rare?: boolean;
  /** 새 카드 면제가 안 되는 혜택 (등록한 달엔 없고, 그다음 달은 진짜 실적으로) */
  realOnly?: boolean;
  /** 이 질문에 yes일 때만 받는 혜택 (Ask의 key) */
  ask?: string;
  /** 첫해에만 그냥 주는 혜택: 2년 차부터의 조건 (앱이 못 세니까 '확인 필요') */
  firstYear?: string;
  /** 자세한 조건 [이름, 내용] */
  spec: [label: string, text: string][];
  /** 공식 문서에서 확인 못 한 것 */
  unsure?: string;
}

/** 한도형 할인의 영역 하나 (횟수는 가맹점이 아니라 영역마다) */
export interface Area {
  key: string;
  label: string;
  /** 할인율 % · 정해진 금액이면 off */
  rate: number;
  off?: number;
  /** 한 번 결제에서 할인받는 금액 (이만큼까지만) · 이 금액 이상이어야 */
  cap?: number;
  min?: number;
  /** 승인 시각 [부터, 까지) */
  hours?: [from: number, to: number];
  /** 하루 1번 · 한 달 횟수 */
  daily?: boolean;
  month?: number;
  where: string;
  not?: string[];
  note?: string;
  unsure?: string;
  /** 매월 1일 2배에서 빠지는 영역 */
  noDouble?: boolean;
  ask?: string;
}

/** 금액 한도로 받는 할인 묶음 (지난달 실적 구간마다 한도가 달라요) */
export interface LimitGroup {
  key: string;
  icon: string;
  label: string;
  /** 표에 쓰는 짧은 이름 */
  short: string;
  /** [지난달 실적, 이번 달 한도] 작은 것부터 */
  by: [need: number, limit: number][];
  /** 매월 1일 첫 할인은 할인율 2배 */
  double?: boolean;
  areas: Area[];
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
  /** 새 카드 면제를 세는 달의 이름 (신한은 사용 등록한 달) */
  issuedLabel: string;
  /** 혜택이 달라지는 지난달 실적 구간 (작은 것부터) */
  tiers: number[];
  /** 월 목표로 고를 수 있는 구간 (없으면 정해진 목표 하나) */
  goalChoices?: number[];
  /** 새로 발급하면 다음 달까지 이 구간으로 쳐요 */
  newTier: number;
  asks: Ask[];
  perks: Perk[];
  limits: LimitGroup[];
  /** 지난달 실적만으로 저절로 주는 캐시백 (다음 달 day일 지급) */
  reward?: { icon: string; label: string; by: [need: number, off: number][]; day: number; spec: [string, string][] };
  /** 기록으로 한도 혜택 예상하기 (결제마다 받을 할인) */
  estimate?: (pays: Pay[], groups: LimitGroup[], opts?: EstimateOpts) => Estimate;
  /** 연간 실적으로 받는 것 (1년에 한 번 · 전년도 실적으로 정해짐) */
  gift?: { icon: string; label: string; value: number; spec: [string, string][] };
  /** 국내 환불을 처음 결제한 달에서 빼는 카드 */
  refundToPaidMonth?: boolean;
  /** 카드사가 실적에서 빼는 결제인지 (사용처나 품목 하나를 보고) */
  skip?: (text: string) => boolean;
  /** 마일리지 · 공통 조건처럼 횟수도 한도도 없는 것 (조건 전체 창) */
  guide: { title: string; rows: [string, string][] }[];
  /** 공식 문서에서 확인 못 한 것 */
  checks: string[];
  /** 공식 페이지 */
  sources: [label: string, url: string][];
  /** 눌러서 한 번에 넣는 이벤트 (등록 마감이 지나면 안 보여요) */
  events?: EventPreset;
}
/** 이벤트 묶음 하나 (events.ts의 CardEvent와 같은 칸 · needs는 같은 묶음의 id) */
export interface EventPreset {
  label: string;
  until: string;
  items: { id: string; name: string; amount: number; condition: string; spend?: number; from?: string; due: string; payAt: string; needs?: string; memo?: string }[];
}

const pct = (s: string): [string, string] => ["할인", s];

// 신한이 실적에서 빼는 것: 세금 · 4대보험 · 관리비 · 가스 · 전기 · 수도 · TV수신료 · 상품권/기프트카드/선불 충전 · 철도 · 학교 납입금
const SKIP_PARTS = /도시가스|가스요금|가스비|전기요금|전기료|한국전력|수도요금|수도세|tv수신료|상품권|기프트카드|선불카드|(티머니|카드|페이|머니|포인트|캐시|예치금)충전|지방세|취득세|등록면허세|자동차세(?!차|척)|재산세|주민세|소득세|부가세|부가가치세|양도세|양도소득세|증여세|상속세|종합부동산세|종부세|과태료|환경개선부담금|국세청|건강보험|국민연금|고용보험|산재보험|4대보험|학교납입금|유치원비|유치원납입금|스쿨뱅킹|대학등록금|대학원등록금|철도승차권|기차표|연회비/;
// 짧은 말은 다른 말 속에 들어 있을 수 있어서 낱말이 똑같을 때만 (미'국세'제) · KTX · SRT는 뒤에 붙여 써도
const SKIP_WORDS = new Set(["국세", "세금", "한전", "전기세", "등록금", "코레일", "코레일톡", "기차", "열차"]);
export function shinhanSkip(text: string): boolean {
  const low = text.toLowerCase(), words = low.split(/[^0-9a-z가-힣]+/).filter(Boolean);
  if (SKIP_PARTS.test(low.replace(/\s+/g, ""))) return true;
  if (words.some((w) => /관리비$/.test(w))) return !/피부|두피|체형|손톱|네일|차량|자동차|모발/.test(low);
  return words.some((w) => (SKIP_WORDS.has(w) || /^(ktx|srt)([가-힣]|$)/.test(w)) && !(w === "등록금" && /헬스|학원|운동|요가|필라테스|수영/.test(low)));
}

/** 삼성 두 카드가 같이 쓰는 조건 (상품 페이지의 적립 제외 대상) */
const MILE_NOT = "무이자할부 · 할인받은 결제 · 세금 · 공과금 · 고용/산재보험 · 대학 등록금 · 대중교통 · 고속버스 · 통행료 · 선불카드 충전";
const MILE_LIMIT = "한 달 2,000마일까지 (기본 + 추가 합계 · 넘으면 기본 1마일만) · 해외형 / 국내형은 매달 변경 가능 (다음 달 1일부터)";
const AMEX: Ask = { key: "global", label: "카드 종류", yes: "해외겸용 (AMEX)", no: "국내전용" };

export const CARD_RULES: CardRules[] = [
  {
    kind: "samsung-the1", name: "삼성 THE 1", owner: "태형", monthlyGoal: 300_000, yearlyGoal: 6_000_000, yearlyName: "호텔 식사권",
    fees: [["스카이패스 · 국내", 245_000], ["스카이패스 · 해외", 250_000], ["포인트 · 국내", 195_000], ["포인트 · 해외", 200_000]],
    issuedLabel: "발급한 달", tiers: [300_000], newTier: 300_000, limits: [], asks: [AMEX],
    perks: [
      { key: "starbucks", icon: "☕", label: "스타벅스", info: "1만원 이상 · 2,000원 할인", need: 300_000, off: 2000, month: 2, year: 12, match: /스타벅스|스벅|starbucks/i, unmatch: /충전|상품권|기프트|기프티콘|캡슐/, memoOnly: true, min: 10_000, home: true,
        spec: [["대상", "스타벅스"], pct("2,000원 (결제일 할인)"), ["1회 조건", "1만원 이상"], ["횟수", "월 2번 · 연 12번"], ["제외", "상품권 · 선불카드 충전 · 무이자할부 · 다른 할인과 중복"], ["참고", "할인받은 결제는 마일리지 미적립"]] },
      { key: "taxi", icon: "🚕", label: "택시", info: "1만원 이상 · 2,000원 할인", need: 300_000, off: 2000, month: 1, year: 6, match: /택시|taxi/i, min: 10_000, home: true,
        spec: [["대상", "일반 택시요금"], pct("2,000원 (결제일 할인)"), ["1회 조건", "1만원 이상"], ["횟수", "월 1번 · 연 6번"], ["제외", "무이자할부 · 다른 할인과 중복"], ["참고", "택시는 마일리지 미적립"]] },
      { key: "airportParking", icon: "🅿️", label: "인천공항 주차", info: "3만원 이상 · 1만원 할인", need: 300_000, off: 10_000, month: 1, year: 4, match: /인천.*공항.*주차|주차.*인천.*공항/, unmatch: /대행|발레/, min: 30_000, home: true,
        spec: [["대상", "인천공항 주차요금"], pct("10,000원 (결제일 할인)"), ["1회 조건", "3만원 이상"], ["횟수", "월 1번 · 연 4번"], ["제외", "무이자할부 · 다른 할인과 중복"]] },
      { key: "lounge", icon: "✈️", label: "인천공항 라운지", info: "본인 무료", need: 300_000, off: 0, year: 2, ask: "global",
        spec: [["대상", "AMEX 플래티늄 엘리트 회원 본인"], ["횟수", "연 2번"]], unsure: "횟수와 실적 조건 (AMEX 안내장을 못 열어 카드 정보 사이트로만 확인)" }
    ],
    gift: {
      icon: "🍽️", label: "식사권", value: 350_000,
      spec: [
        ["조건", "작년 600만원 이상 사용 + 신청 전 3개월 안에 사용 (발급 첫해는 50만원 이상)"],
        ["횟수", "1년에 1번 · 기간 안에 신청하지 않으면 소멸 · 신청 뒤 취소 불가"],
        ["사용 기간", "신청한 날부터 12개월"],
        ["2인 식사권", "포시즌스 더 마켓 키친 · 콘래드 제스트 · 드래곤시티 푸드 익스체인지 · 안토 우디 플레이트 · 그랜드 인터컨티넨탈 파르나스 그랜드 키친 · 롯데호텔 울산 · 그랜드 하얏트 제주 · 롯데시티호텔 제주"],
        ["4인 식사권", "신라스테이 역삼 · 동탄 (평일 저녁 · 주말)"],
        ["20만원 할인", "웨스틴 서울 파르나스 아시안 라이브"],
        ["대신 고르기", "신세계상품권 15만원 / 대한항공 국내선 왕복 (세금 · 유류할증료 별도) / 삼성카드 여행 15만원 할인"],
        ["주의", "12월 · 공휴일은 추가 요금이나 이용 제한 가능 · 방문 전 예약 필수"],
        ["계산 금액", "35만원 (그랜드 키친 평일 점심 2인 정가 약 34.6만원 · 2026년 봄)"]
      ]
    },
    guide: [
      { title: "마일리지 (스카이패스형)", rows: [["기본", "1,000원당 1마일 (실적 · 한도 없음)"], ["해외형", "해외 결제 1마일 추가 (해외겸용 카드만)"], ["국내형", "백화점 · 호텔 · 항공 · 철도 · 렌터카 · 여행사 · 골프장 1마일 추가"], ["추가 한도", MILE_LIMIT], ["적립 제외", `${MILE_NOT} · 택시 · 백화점 식품관`]] },
      { title: "포인트형이면", rows: [["국내", "1%"], ["백화점 · 여행 · 골프 · 해외", "1.5%"]] },
      { title: "새 카드", rows: [["할인", "발급한 달과 그다음 달은 실적 면제"]] }
    ],
    checks: ["식사권 실적 600만원의 기준 기간 (1~12월 / 발급일부터 1년)", "식사권 실적에 관리비 포함 여부", "실적 제외 결제 · 환불이 빠지는 달", "연간 횟수가 다시 시작되는 때"],
    sources: [["삼성카드 THE 1", "https://www.samsungcard.com/home/card/cardinfo/PGHPPCCCardCardinfoDetails001?code=AAP1450"]]
  },
  {
    kind: "shinhan-discount-plan-plus", name: "신한 Discount Plan+", owner: "태형", monthlyGoal: 800_000, yearlyGoal: 0,
    fees: [["국내 · 해외 같음", 50_000]],
    issuedLabel: "사용 등록한 달", tiers: [300_000, 400_000, 800_000, 1_200_000, 1_500_000, 1_800_000], goalChoices: [400_000, 800_000, 1_200_000, 1_800_000], newTier: 400_000,
    asks: [
      { key: "global", label: "카드 종류", yes: "해외겸용 (Mastercard)", no: "국내전용" },
      { key: "phone", label: "휴대폰 요금", yes: "휴대폰 요금만", no: "인터넷 · TV 결합, 유독 합산" },
      { key: "sub", label: "넷플릭스 · 유튜브 결제", yes: "공식 홈페이지", no: "앱 결제, 유독 합산" }
    ],
    limits: [
      { key: "time", icon: "⏰", label: "시간대 10%", short: "시간대", double: true, by: [[400_000, 5000], [800_000, 10_000], [1_200_000, 15_000], [1_800_000, 20_000]],
        areas: [
          { key: "cafe", label: "낮 카페", rate: 10, cap: 10_000, hours: [7, 15], daily: true, where: "스타벅스 · 투썸플레이스 · 폴바셋 · 커피빈 · 메가MGC커피 · 이디야 (매장 · 스마트오더)", not: ["백화점 · 마트 · 면세점 · 공항 · 기차역 안 매장", "배달앱 주문"] },
          { key: "food", label: "낮 음식점", rate: 10, cap: 10_000, hours: [7, 15], daily: true, where: "한식 · 일식 · 양식 · 중식 · 일반대중음식 · 패스트푸드 · 뷔페 업종 (매장)", not: ["백화점 · 마트 · 면세점 · 공항 · 기차역 안 매장", "배달앱 주문"] },
          { key: "store", label: "밤 편의점", rate: 10, cap: 10_000, hours: [18, 22], daily: true, where: "CU · GS25 · 세븐일레븐 · 이마트24 (매장)", not: ["백화점 · 마트 · 면세점 · 공항 · 기차역 안 매장", "배달앱 주문"] },
          { key: "delivery", label: "밤 배달앱", rate: 10, cap: 10_000, hours: [18, 22], daily: true, where: "배달의민족 · 요기요 · 쿠팡이츠 · 땡겨요 (앱 안에서 카드 결제)", not: ["받을 때 현장 결제"] }
        ] },
      { key: "daily", icon: "🛒", label: "쇼핑 10% · 생활 5%", short: "쇼핑 · 생활", double: true, by: [[400_000, 15_000], [800_000, 25_000], [1_200_000, 35_000], [1_800_000, 50_000]],
        areas: [
          { key: "mart", label: "마트", rate: 10, cap: 50_000, daily: true, month: 5, where: "이마트 · 트레이더스 · 롯데마트 (매장)", not: ["이마트 에브리데이 · 롯데슈퍼 같은 기업형 슈퍼", "그 밖의 창고형 매장", "마트 안 임대 매장 · 주차비 · 문화센터"] },
          { key: "online", label: "온라인쇼핑", rate: 10, cap: 50_000, daily: true, month: 5, where: "쿠팡 · 네이버플러스 스토어 · SSG.COM · 무신사 · 29CM (공식 홈페이지 · 앱)", not: ["쿠팡 와우 · 네이버플러스 멤버십 요금", "쿠팡이츠", "항공권 · 티켓처럼 다른 가맹점으로 결제되는 것"], unsure: "네이버플러스 스토어에서 네이버페이로 결제할 때" },
          { key: "goods", label: "잡화", rate: 10, cap: 50_000, daily: true, month: 5, where: "올리브영 (매장 · 공식 홈페이지 · 앱) · 다이소 (매장)", not: ["다이소몰"], note: "올리브영과 다이소는 같은 영역 (하루에 하나만)" },
          { key: "outlet", label: "아울렛", rate: 10, cap: 50_000, where: "신세계사이먼 · 현대 · 롯데 프리미엄 아울렛", unsure: "하루 · 한 달 횟수" },
          { key: "fuel", label: "주유", rate: 5, cap: 50_000, daily: true, month: 5, where: "SK에너지 · GS칼텍스 · HD현대오일뱅크 · S-OIL (휘발유 · 경유 · 등유)", not: ["LPG"] },
          { key: "taxi", label: "택시", rate: 5, cap: 50_000, daily: true, month: 5, where: "택시 · 카카오T 택시 (앱에 이 카드 등록)" },
          { key: "parking", label: "주차", rate: 5, cap: 50_000, daily: true, month: 5, where: "주차장 · 카카오T 주차 (앱에 이 카드 등록)", not: ["키오스크가 결제대행사 이름으로 찍히는 경우"] },
          { key: "share", label: "카쉐어링", rate: 5, cap: 50_000, daily: true, month: 5, where: "쏘카" },
          { key: "abroad", label: "해외", rate: 5, cap: 50_000, daily: true, month: 5, ask: "global", noDouble: true, where: "해외 일시불 (Claude처럼 해외에서 결제되는 구독 포함)", not: ["국내 결제대행사로 결제되는 해외 사이트", "할부로 바꾼 결제", "앱스토어 결제", "현금 인출 · 가상화폐 · 사행성"], note: "원화 청구금액 기준 · 카드사 접수 순서로 적용 · 해외 이용 수수료 별도" },
          { key: "medical", label: "병원 · 약국", rate: 5, cap: 50_000, daily: true, month: 5, where: "종합병원 · 개인병원 · 치과병원 · 응급실 운영 병원 · 약국", unsure: "한의원" },
          { key: "hair", label: "미용실", rate: 5, cap: 50_000, daily: true, month: 5, where: "이용 · 미용 업종" },
          { key: "book", label: "온라인서점", rate: 5, cap: 50_000, daily: true, month: 5, where: "교보문고 · YES24 (공식 홈페이지 · 앱)", not: ["서점 매장"] }
        ] },
      { key: "auto", icon: "🔁", label: "정기 결제 10~20%", short: "정기 결제", by: [[400_000, 5000], [800_000, 10_000], [1_200_000, 15_000], [1_800_000, 20_000]],
        areas: [
          { key: "bill", label: "관리비 · 가스 · 전기", rate: 10, cap: 50_000, where: "아파트 관리비 · 도시가스 · 전기요금 자동납부", not: ["자동납부가 아닌 결제"], note: "할인은 받지만 실적에서는 제외" },
          { key: "phone", label: "휴대폰 요금", rate: 10, cap: 50_000, month: 1, ask: "phone", where: "SKT · KT · LGU+ 휴대폰 요금 자동납부", not: ["인터넷 · TV · 유선전화 결합상품", "알뜰폰 · 선불폰 · 지점 월납", "자동납부가 아닌 결제"] },
          { key: "sub", label: "넷플릭스 · 유튜브", rate: 20, cap: 10_000, ask: "sub", where: "넷플릭스 · 유튜브 프리미엄 · 티빙 · 디즈니플러스 · 밀리의서재 (공식 홈페이지 정기결제)", not: ["앱스토어 · 구글플레이 결제", "통신요금에 합친 결제 (유독 등)", "한 번만 사는 이용권"], note: "유튜브는 PC에서 가입한 정기결제만" },
          { key: "member", label: "쿠팡 와우 · 네이버플러스", rate: 20, cap: 10_000, where: "쿠팡 와우 · 네이버플러스 멤버십 (공식 홈페이지 정기결제)", not: ["앱스토어 · 구글플레이 결제", "통신요금에 합친 결제"] },
          { key: "fit", label: "피트니스", rate: 5, cap: 100_000, daily: true, where: "스포츠센터 · 레포츠클럽 · 수영장 · 테니스장 · 실내외 골프장" }
        ] },
      { key: "movie", icon: "🎬", label: "영화 5,000원", short: "영화", by: [[400_000, 5000]],
        areas: [{ key: "movie", label: "영화 예매", rate: 0, off: 5000, min: 12_000, month: 1, where: "CGV · 롯데시네마 (공식 홈페이지 · 앱 · 매장)", not: ["매점 · 예매권 · 상품권", "통신사 예매"] }] }
    ],
    reward: {
      icon: "💰", label: "월 리워드", by: [[1_500_000, 3000], [1_800_000, 5000]], day: 20,
      spec: [["조건", "지난달 150만원 이상 3,000원 · 180만원 이상 5,000원 (중복 안 됨)"], ["지급", "다음 달 20일 캐시백 (주말 · 공휴일이면 다음 영업일)"]]
    },
    perks: [
      { key: "groceries", icon: "🧺", label: "장보기 캐시백", info: "마트 3만원 이상 · 3만원", need: 0, off: 30_000, word: "캐시백", year: 1, match: MART, unmatch: MART_NOT, memoOnly: true, min: 30_000, firstYear: "2년 차부터 1년 1,000만원 이상",
        spec: [["대상", "이마트 · 트레이더스 · 롯데마트 (매장)"], ["혜택", "3만원 이상 결제하면 3만원 캐시백"], ["횟수", "연 1번 (발급일 ~ 다음 해 연회비 결제 전달 · 앱은 1~12월로 셈)"], ["조건", "첫해는 실적 없이 연회비만 내면 됨 · 2년 차부터 1년 1,000만원 이상"], ["지급", "결제한 달의 다다음 달 20일"], ["중복", "마트 10% 할인과 같이 받음"], ["제외", "기업형 슈퍼 · 마트 안 임대 매장 · 주차비 · 문화센터 · 무이자할부"], ["주의", "지급 전에 해지하면 못 받음"]] },
      { key: "lounge", icon: "✈️", label: "공항 라운지", info: "본인 무료", need: 300_000, off: 0, year: 2, ask: "global", realOnly: true,
        spec: [["대상", "인천 1터미널 스카이허브 · 2터미널 마티나 · 김포(국제선) 스카이허브 · 김해(국제선) 스카이허브"], ["횟수", "연 2번 (모든 라운지 합쳐서)"], ["조건", "지난달 30만원 이상 · 사용 등록한 달은 제외"], ["카드", "해외겸용 (Mastercard 플래티늄)"]] },
      { key: "airportValet", icon: "🚗", label: "인천공항 발레파킹", info: "발레비 무료 (주차비 별도)", need: 300_000, off: 0, month: 3, rare: true, ask: "global", realOnly: true,
        spec: [["대상", "인천공항 1 · 2터미널 공식 발레파킹"], ["횟수", "월 3번"], ["조건", "지난달 30만원 이상 · 사용 등록한 달은 제외"], ["이용", "사전 예약"], ["카드", "해외겸용 (Mastercard 플래티늄)"], ["제외", "주차요금"]] },
      { key: "hotelValet", icon: "🏨", label: "호텔 발레파킹", info: "발레비 무료", need: 300_000, off: 0, month: 3, rare: true, ask: "global", realOnly: true,
        spec: [["대상", "서울 16곳 (신라 · 그랜드 하얏트 · 워커힐 · JW 메리어트 · 드래곤시티 · 앰배서더 풀만 · 메이필드 등) · 부산 그랜드 조선 · 대구 메리어트 · 창원 그랜드 머큐어"], ["횟수", "월 3번 (호텔 합쳐서 · JW 메리어트 서울은 월 1번)"], ["조건", "지난달 30만원 이상 · 사용 등록한 달은 제외 · 객실이나 식음료 매장 이용"], ["카드", "해외겸용 (Mastercard 플래티늄)"], ["주차", "2~3시간 무료 (호텔마다 다름)"]] },
      { key: "engineOil", icon: "🔧", label: "스피드메이트", info: "국산차 엔진오일 3만원 할인", need: 300_000, off: 30_000, month: 1, year: 3, rare: true, match: /스피드메이트.*오일|오일.*스피드메이트/, min: 1,
        spec: [["엔진오일", "국산차 3만원 · 수입차 30% 할인 (ZIC · 캐스트롤 · 쉘)"], ["그 밖의 정비", "국산차 에어컨필터 · 에어컨가스 · 부동액 각 1만원 할인 (필터 · 부동액은 SK 기준품)"], ["횟수", "합쳐서 월 1번 · 연 3번"], ["조건", "지난달 30만원 이상 · 정비 전에 카드 제시"], ["제외", "1.3톤 초과 차량 · 친환경 냉매 차량(에어컨가스) · 다른 쿠폰과 중복"]], unsure: "싼타페가 1.3톤 초과 제외에 걸리는지 (매장이나 1600-1600에 확인)" },
      { key: "everland", icon: "🎡", label: "에버랜드", info: "자유이용권 50%", need: 300_000, off: 0, year: 3, rare: true, match: /에버랜드/, memoOnly: true, min: 1,
        spec: [["혜택", "본인 자유이용권 50% 할인"], ["횟수", "하루 1번 · 연 3번"], ["조건", "지난달 30만원 이상"]] },
      { key: "lotteworld", icon: "🎢", label: "롯데월드", info: "자유이용권 50%", need: 300_000, off: 0, year: 3, rare: true, match: /롯데월드(?!\s*(몰|타워))/, memoOnly: true, min: 1,
        spec: [["혜택", "본인 자유이용권 50% 할인"], ["횟수", "하루 1번 · 연 3번"], ["조건", "지난달 30만원 이상"]] },
      { key: "caribbean", icon: "🏊", label: "캐리비안베이", info: "입장권 30%", need: 300_000, off: 0, year: 3, rare: true, match: /캐리비안\s*베이/, memoOnly: true, min: 1,
        spec: [["혜택", "본인 입장권 30% 할인"], ["횟수", "하루 1번 · 연 3번"], ["조건", "지난달 30만원 이상"]] }
    ],
    refundToPaidMonth: true,
    estimate: shinhanHits,
    skip: shinhanSkip,
    guide: [
      { title: "할인 · 캐시백 공통 제외", rows: [["결제 방식", "무이자할부 (슬림할부처럼 일부만 무이자인 것도)"], ["이름", "네이버페이 · 카카오페이나 결제대행사 이름으로 찍히는 결제"], ["종류", "상품권 · 기프트카드 · 선불 · 포인트 충전 · 포인트로 낸 금액 · 수수료 · 이자"], ["중복", "다른 프로모션 할인을 받은 결제"]] },
      { title: "실적 제외", rows: [["생활", "아파트 관리비 · 도시가스 · 전기 · 수도 · TV 수신료"], ["세금 · 보험", "국세 · 지방세 · 과태료 등 지방세외수입 · 환경개선부담금 · 4대보험"], ["교육", "유치원 · 초중고 납입금 · 대학(원) 등록금"], ["충전", "상품권 · 기프트카드 · 선불카드 · 포인트 · 페이머니"], ["그 밖", "철도 · 연회비 · 수수료 · 이자 · 현금서비스 · 카드론"]] },
      { title: "실적 기준", rows: [["기간", "지난달 1일 ~ 말일 (일시불 + 할부)"], ["취소", "국내는 처음 결제한 달, 해외는 취소가 접수된 달에서 차감"], ["교통카드", "두 달 전 사용분 (모바일 후불교통은 지난달)"], ["가족카드", "실적 · 할인 한도 · 횟수를 본인 카드와 합산 (테마파크는 카드별 · 리워드와 장보기는 본인 카드만)"]] },
      { title: "새 카드", rows: [["할인", "사용 등록한 달과 그다음 달은 실적 없이 40만원 구간"], ["먼저 올리기", "그 기간에 80만원 이상 쓰면 다음 달부터 그 구간"], ["그대로 받는 것", "영화 · 스피드메이트 · 테마파크도 실적 없이"], ["제외", "만기나 해지 뒤 다시 발급받은 카드"]] }
    ],
    checks: ["할인받은 결제의 실적 포함 여부 (제외 목록에는 없음)", "매월 1일 첫 결제가 해외일 때 2배가 다음 결제로 넘어가는지 (앱은 넘어간다고 계산)", "프리미엄 아울렛의 하루 · 한 달 횟수", "네이버플러스 스토어에서 네이버페이로 결제할 때 할인 여부"],
    sources: [["신한카드 Discount Plan+", "https://www.shinhancard.com/pconts/html/card/apply/credit/1232390_2207.html"], ["마스터카드 플래티늄 안내장", "https://www.shinhancard.com/pconts/download/card/PC_26_00786_master_platinum_1_new.pdf"]],
    events: {
      label: "신한 신규 발급 이벤트", until: "2027-02-28",
      items: [
        { id: "sh2701-spend", name: "24만원 이용 캐시백", amount: 200_000, condition: "신한 Discount Plan+로 24만원 이상 이용", spend: 240_000, from: "2027-01-02", due: "2027-02-28", payAt: "2027-03-31", memo: "마케팅 전체 동의를 지급일까지 유지 · 마지막 혜택 뒤 12개월 안에 신한카드를 탈회하면 반환" },
        { id: "sh2701-phone", name: "LGU+ 자동납부 캐시백", amount: 10_000, condition: "LGU+ 요금을 이 카드로 자동납부", due: "2027-02-28", payAt: "2027-03-31", needs: "sh2701-spend", memo: "요금은 2월까지만 신한으로 · 3월 2일에 THE 1로 변경" },
        { id: "sh2701-bill", name: "관리비 자동납부 캐시백", amount: 10_000, condition: "관리비를 이 카드로 자동납부", due: "2027-02-28", payAt: "2027-03-31", needs: "sh2701-spend" }
      ]
    }
  },
  {
    kind: "samsung-mileage-platinum", name: "& MILEAGE PLATINUM", owner: "경은", monthlyGoal: 0, yearlyGoal: 0,
    fees: [["국내", 47_000], ["해외", 49_000]],
    issuedLabel: "발급한 달", tiers: [300_000], newTier: 300_000, limits: [], asks: [AMEX],
    perks: [
      { key: "lounge", icon: "✈️", label: "인천공항 라운지", info: "본인 무료", need: 300_000, off: 0, year: 2, ask: "global", spec: [["대상", "AMEX 플래티늄 회원 본인 (마티나 라운지)"], ["횟수", "연 2번"]], unsure: "횟수와 실적 조건 (2026년 AMEX 안내장을 못 열어 카드 정보 사이트로만 확인)" },
      { key: "valet", icon: "🚗", label: "인천공항 발레파킹", info: "발레비 무료 (주차비 별도)", need: 300_000, off: 0, month: 1, ask: "global", spec: [["대상", "인천공항"], ["횟수", "월 1번"], ["제외", "주차요금"]], unsure: "횟수와 실적 조건 (2023년 안내장으로만 확인)" }
    ],
    guide: [
      { title: "마일리지", rows: [["기본", "1,000원당 1마일 (실적 · 한도 없음 · 택시도 적립)"], ["해외형", "해외 결제 1마일 추가 (해외겸용 카드만)"], ["국내형", "백화점 · 주유(알뜰 · LPG 포함) · 커피(스타벅스 · 커피빈 · 할리스 등) · 편의점 · 택시 1마일 추가"], ["추가 한도", MILE_LIMIT], ["적립 제외", `${MILE_NOT} · 백화점 식품관`]] }
    ],
    checks: ["공항 커피 하루 1번 혜택 (2023년 안내장에는 있었음)", "실적 제외 결제"],
    sources: [["삼성카드 & MILEAGE PLATINUM", "https://www.samsungcard.com/home/card/cardinfo/PGHPPCCCardCardinfoDetails001?code=AAP1452"]]
  }
];

export const rulesOf = (kind?: string): CardRules | undefined => (kind ? CARD_RULES.find((r) => r.kind === kind) : undefined);

const pick = (by: [number, number][], reached: number) => by.reduce((v, [need, n]) => (reached >= need ? n : v), 0);
/** 그 실적이면 한 달에 받는 할인 한도 (한도형 카드만) */
export const limitOf = (g: LimitGroup, reached: number) => pick(g.by, reached);
export const rewardOf = (r: CardRules, reached: number) => (r.reward ? pick(r.reward.by, reached) : 0);
/** 그 실적이면 한 달에 받는 할인 + 리워드 (신한 공식 '월 최대 혜택 한도'와 같은 값) */
export const limitSum = (r: CardRules, reached: number) => r.limits.reduce((s, g) => s + limitOf(g, reached), 0) + rewardOf(r, reached);
/** 질문의 답: 예 / 아니요 / 아직 모름 */
export const answerOf = (c: { answers?: Record<string, boolean> }, key?: string): boolean | null => (key ? c.answers?.[key] ?? null : true);

/** 영역 하나의 자세한 조건 (혜택 창 · 조건 전체 창) */
export function areaSpec(a: Area, double?: boolean): [label: string, text: string][] {
  const won = (n: number) => `${n.toLocaleString("ko-KR")}원`, most = a.off ?? Math.floor(((a.cap ?? 0) * a.rate) / 100);
  const two = double && !a.noDouble;
  return [
    ["대상", a.where],
    ["할인", a.off ? won(a.off) : `${a.rate}%${two ? ` · 매월 1일 첫 결제는 ${a.rate * 2}%` : ""}`],
    ...(a.hours ? [["시간", `${a.hours[0]}시 ~ ${a.hours[1]}시 (승인 시각)`] as [string, string]] : []),
    ["1회 한도", a.off ? `${won(a.min ?? 0)} 이상 결제` : `${won(a.cap ?? 0)}까지 할인 → 최대 ${won(most)}${two ? ` (매월 1일은 ${won(most * 2)})` : ""}`],
    ["횟수", [a.daily && "하루 1번", a.month && `월 ${a.month}번`].filter(Boolean).join(" · ") || (a.unsure?.includes("횟수") ? "확인 안 됨" : "제한 없음")],
    ...(a.not?.length ? [["제외", a.not.join(" · ")] as [string, string]] : []),
    ...(a.note ? [["참고", a.note] as [string, string]] : [])
  ];
}
