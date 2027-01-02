// 💳 신한 Discount Plan+ 할인 예상 (v3.3.195 · 2027-01-01 태형: "지출 등록만 해도 자동으로 혜택이 등록되면 좋겠어")
// - 사용처 이름 · 항목 · 금액으로 계산한 '예상'이에요. 카드사 금액과 다르면 카드 창에서 고쳐요
// - 할인율 · 시간 · 한도 · 횟수는 rules.ts의 areas 그대로 (여기엔 '이 사용처가 어느 영역인지'만)
// - 시간대 할인은 결제 시각을 몰라서, 쓴 날 바로 적은 기록만 적은 시각으로 봐요 → 나머지는 '빠진 결제'에서 눌러 추가
// - 방법에 따라 갈리는 것(결합 요금 · 유독 · 해외겸용)은 카드의 답(answers)이 '예'일 때만 세요
import { toDateStr } from "../../lib/dates";
import type { Area, LimitGroup } from "./rules";

/** 결제 한 번 (나눠 적은 기록은 합쳐서 · 환불은 뺀 금액) */
export interface Pay { id: string; items: string; date: string; createdAt: number; memo: string; category: string; paid: number; auto: boolean }
/** 결제 하나에서 받을 할인 (hand = 사람이 직접 넣은 것 · auto = 직접 넣지 않아도 세는 결제 · twice = 1일 2배) */
export interface Hit { pay: Pay; group: string; area: string; off: number; hand?: boolean; auto?: boolean; twice?: boolean }
/** 대상 같은데 안 센 결제: 시각이 안 맞거나 모름(time) · 조건을 모름(ask) · 하루/한 달 횟수를 넘김(count) */
export interface Miss { pay: Pay; group: string; area: string; why: "time" | "ask" | "count"; hand?: boolean }
export interface Estimate { hits: Hit[]; misses: Miss[] }
export interface EstimateOpts {
  answers?: Record<string, boolean>;
  /** 묶음 → 결제 id → 영역 이름(직접 추가) · false(제외) */
  picks?: Record<string, Record<string, boolean | string>>;
}

/** 무이자할부는 할인에서 빠져요 (할부인지는 이름 · 품목에 적었을 때만 알 수 있어요 · 아니면 사람이 '제외') */
export const INSTALLMENT = /할부/;
const NEVER = /상품권|기프트\s*카드|기프티콘|예매권|충전(?!\s*기)|과태료|벌금/;
/** 앱스토어 결제 · 통신요금 합산은 구독 할인에서 빠져요 */
const IN_APP = /유독|인앱|앱\s*스토어|구글\s*플레이|google\s*play|app\s*store/;
/** 백화점 · 마트 · 면세점 · 공항 안 매장 (시간대 할인 제외 · 기차역은 '강남역점'처럼 역 근처 매장과 구별이 안 돼서 사람이 '제외') */
const INSIDE = /백화점|면세점|공항|이마트(?!\s*24)|트레이더스|롯데마트|홈플러스|스타필드/;
/** 마트 매장: 이름이 마트로 시작할 때만 ('버거킹 이마트점' · 푸드코트 · 약국은 임대 매장) */
export const MART = /^\s*(이마트(?!\s*(24|에브리데이|몰))|트레이더스|롯데마트(?!\s*(몰|온)))/;
export const MART_NOT = /푸드\s*코트|약국|안경|세탁|미용|카페|식당|주차|문화센터|상품권|충전/;

const SHOPS: [group: string, area: string, match: RegExp, not?: RegExp][] = [
  ["auto", "sub", /넷플릭스|netflix|유튜브(?!\s*뮤직)|youtube(?!\s*music)|티빙|디즈니\s*(플러스|\+|$)|밀리의\s*서재/, IN_APP],
  ["auto", "member", /(쿠팡|네이버).*멤버[십쉽]|(쿠팡|로켓)\s*와우|와우\s*(멤버|회비|요금)|네이버\s*플러스(?!\s*스토어)/, IN_APP],
  ["auto", "fit", /헬스장|헬스클럽|피트니스|스포츠\s*센터|수영장|테니스장|골프장|골프\s*연습장|스크린\s*골프/],
  ["movie", "movie", /cgv|롯데시네마/, /매점|팝콘|콤보|스토어/],
  ["time", "delivery", /배달의\s*민족|배민|요기요|쿠팡\s*이츠|땡겨요/],
  ["time", "store", /(^|\s)cu(?![a-z])|씨유|gs\s*25|세븐\s*일레븐|이마트\s*24/, INSIDE],
  ["time", "cafe", /스타벅스|스벅|투썸|폴\s*바셋|커피빈|메가\s*(mgc|커피)|이디야/, INSIDE],
  ["daily", "mart", MART, MART_NOT],
  ["daily", "online", /쿠팡(?!\s*플레이)|네이버\s*(플러스\s*스토어|스토어|쇼핑)|스마트스토어|ssg(?!\s*랜더스)|쓱닷컴|무신사|29cm/],
  ["daily", "outlet", /프리미엄\s*아[울웃]렛|신세계\s*사이먼/],
  ["daily", "goods", /올리브영|다이소(?!\s*몰)/],
  ["daily", "fuel", /주유|sk\s*에너지|gs\s*칼텍스|오일뱅크|s-?\s*oil|s\s*오일|에쓰오일|에스오일/, /lpg|알뜰|세차/],
  ["daily", "share", /쏘카/],
  ["daily", "parking", /주차/, /이마트|트레이더스|롯데마트|홈플러스|백화점|대행|발레/],
  ["daily", "taxi", /택시|카카오\s*t(?![a-z])/],
  ["daily", "abroad", /claude|클로드|anthropic|openai|chatgpt|챗gpt|해외\s*(직구|결제)/, IN_APP],
  ["daily", "medical", /병원|의원|[치내외안]과(?![가-힣])|피부과|소아과|소아청소년과|산부인과|이비인후과|비뇨|신경과|의학과|세브란스|의료원|약국/, /동물|한의원|편의점|식당|카페|매점/],
  ["daily", "hair", /미용실|헤어샵|헤어살롱|헤어컷|[가-힣]헤어(\s|$)|이발소|바버샵/],
  ["daily", "book", /교보문고|yes24|예스24/, /(?<!서)점(\s|$)|매장|중고/]
];
/** 이름만으로는 조건을 알 수 없는 것 → '조건 확인'으로 보여주고 사람이 추가 (서점은 온라인만 · 카카오T는 대리 · 바이크일 수도) */
const CHECK = /^(?=.*교보문고)(?!.*(온라인|인터넷|앱|ebook|e북))|카카오\s*t(?!.*택시)/;
/** 음식점 할인이 아닌 외식 (배달 · 간편결제 이름 · 대상 업종이 아닌 곳) */
const NOT_FOOD = /배달|페이(\s|$)|제과|베이커리|빵집|술집|호프|포차/;

/** 이 결제가 어느 묶음 · 영역인지 (이름만 보고 · 없으면 null · check = 조건은 사람이 확인) */
export function areaOfPay(p: Pay): { group: string; area: string; check?: boolean } | null {
  const s = p.memo.toLowerCase().trim();
  if (!s || NEVER.test(s) || INSTALLMENT.test(`${s} ${p.items}`)) return null;
  // 공과금은 자동납부만
  if (/관리비|도시가스|가스요금|가스비|전기\s*요금|전기료|전기세(?!척|탁)|한전(\s|$|\()|한국전력/.test(s)) return p.auto && !/피부|두피|체형|차량|자동차/.test(s) ? { group: "auto", area: "bill" } : null;
  if (p.auto && /통신비|휴대폰|핸드폰|skt|sk\s*텔레콤|lg\s*u\+|유플러스|(^|[^a-z])kt([^a-z&]|$)/.test(s)) return /인터넷|결합|알뜰|유독/.test(s) ? null : { group: "auto", area: "phone" };
  const shop = SHOPS.find(([, , match]) => match.test(s));
  if (shop) return shop[3]?.test(s) ? null : { group: shop[0], area: shop[1], ...(CHECK.test(s) ? { check: true } : {}) };
  return p.category === "foodDining" && !INSIDE.test(s) && !NOT_FOOD.test(s) ? { group: "time", area: "food" } : null;
}

const inHours = (p: Pay, [from, to]: [number, number]) => {
  const at = new Date(p.createdAt);
  return p.createdAt > 0 && toDateStr(at) === p.date && at.getHours() >= from && at.getHours() < to;
};
const byTime = (a: Pay, b: Pay) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt;

/** 한 달 결제마다 받을 할인 (묶음 한도를 넘기 전 금액 · 날짜 순서) */
export function shinhanHits(pays: Pay[], groups: LimitGroup[], { answers, picks }: EstimateOpts = {}): Estimate {
  const specs = new Map<string, Area>(groups.flatMap((g) => g.areas.map((a): [string, Area] => [`${g.key}|${a.key}`, a])));
  const found: { pay: Pay; group: string; spec: Area; hand: boolean; auto: boolean }[] = [], misses: Miss[] = [];
  /** 이름으로 찾은 영역 · 셀 수 없으면 그 까닭 */
  const byName = (pay: Pay): { group: string; spec: Area; why?: Miss["why"] | "no" } | null => {
    const kind = areaOfPay(pay), spec = kind && specs.get(`${kind.group}|${kind.area}`);
    if (!kind || !spec) return null;
    const answer = spec.ask ? answers?.[spec.ask] : true;
    const why = spec.min && pay.paid < spec.min || answer === false ? "no" : answer === undefined || kind.check ? "ask" : spec.hours && !inHours(pay, spec.hours) ? "time" : undefined;
    return { group: kind.group, spec, why };
  };
  for (const pay of [...pays].sort(byTime)) {
    if (!(pay.paid > 0)) continue;
    const name = byName(pay);
    // 사람이 직접 넣은 것이 먼저 (금액이 모자라면 못 받는 할인이라 이름으로)
    const group = groups.find((g) => typeof picks?.[g.key]?.[pay.id] === "string"), spec = group && specs.get(`${group.key}|${String(picks![group.key][pay.id])}`);
    if (group && spec && !(spec.min && pay.paid < spec.min)) { found.push({ pay, group: group.key, spec, hand: true, auto: !!name && !name.why && name.group === group.key }); continue; }
    if (!name || name.why === "no" || picks?.[name.group]?.[pay.id] === false) continue;
    if (name.why) misses.push({ pay, group: name.group, area: name.spec.key, why: name.why });
    else found.push({ pay, group: name.group, spec: name.spec, hand: false, auto: true });
  }
  // 횟수: 영역마다 하루 1번 · 한 달 n번. 직접 넣은 결제가 먼저 자리를 잡고 그다음 날짜 순서
  const count = new Map<string, number>(), ok = new Set<(typeof found)[number]>();
  const bump = (k: string) => count.set(k, (count.get(k) ?? 0) + 1);
  for (const f of [...found.filter((x) => x.hand), ...found.filter((x) => !x.hand)]) {
    const all = `${f.group}|${f.spec.key}`, day = `${all}|${f.pay.date}`;
    if ((f.spec.daily && count.get(day)) || (f.spec.month && (count.get(all) ?? 0) >= f.spec.month)) { misses.push({ pay: f.pay, group: f.group, area: f.spec.key, why: "count", ...(f.hand ? { hand: true } : {}) }); continue; }
    bump(day); bump(all); ok.add(f);
  }
  const doubled = new Set<string>();
  const hits = found.filter((f) => ok.has(f)).map(({ pay, group, spec, hand, auto }): Hit => {
    // 매월 1일은 묶음마다 첫 할인만 할인율 2배
    const twice = !!groups.find((g) => g.key === group)?.double && !spec.noDouble && pay.date.endsWith("-01") && !doubled.has(`${group}|${pay.date}`);
    if (twice) doubled.add(`${group}|${pay.date}`);
    return { pay, group, area: spec.key, off: spec.off ?? Math.floor((Math.min(pay.paid, spec.cap ?? pay.paid) * spec.rate * (twice ? 2 : 1)) / 100), ...(hand ? { hand, auto } : {}), ...(twice ? { twice } : {}) };
  });
  return { hits, misses };
}
