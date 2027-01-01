// 💳 신한 Discount Plan+ 할인 예상 (v3.3.195 · 2027-01-01 태형: "지출 등록만 해도 자동으로 혜택이 등록되면 좋겠어")
// - 사용처 이름 · 항목 · 금액으로 계산한 '예상'이에요. 카드사 금액과 다르면 카드 창에서 고쳐요
// - 시간대 할인은 결제 시각을 몰라서, 쓴 날 바로 적은 기록만 적은 시각으로 봐요
// - 규칙: rules.ts의 where와 같아요 (영역마다 하루 1번 · 생활/쇼핑은 한 달 5번 · 1일은 첫 할인 2배)
import { toDateStr } from "../../lib/dates";

/** 결제 한 번 (나눠 적은 기록은 합쳐서 · 환불은 뺀 금액) */
export interface Pay { id: string; items: string; date: string; createdAt: number; memo: string; category: string; paid: number; auto: boolean }
type Group = "time" | "daily" | "auto" | "movie";
interface Kind { group: Group; area: string; rate: number; cap: number; perMonth?: number; perDay?: boolean }

const DAILY: [area: string, rate: number, match: RegExp][] = [
  ["mart", 10, /이마트(?!\s*(24|에브리데이|몰))|트레이더스|롯데마트/],
  ["online", 10, /쿠팡(?!\s*(이츠|플레이|와우))|네이버\s*(플러스|스토어|쇼핑)|스마트스토어|ssg|쓱닷컴|무신사|29cm/],
  ["outlet", 10, /프리미엄\s*아울렛/],
  ["goods", 10, /올리브영|다이소/],
  ["fuel", 5, /주유|sk에너지|gs칼텍스|오일뱅크|s-?oil|에쓰오일/],
  ["share", 5, /쏘카/],
  ["parking", 5, /주차/],
  ["taxi", 5, /택시/],
  ["medical", 5, /병원|의원|치과|약국/],
  ["hair", 5, /미용실|헤어샵|헤어살롱/],
  ["book", 5, /교보문고|yes24|예스24/]
];

function classify(p: Pay): Kind | null {
  const s = p.memo.toLowerCase();
  if (!s || /상품권|기프트카드|충전/.test(s)) return null;
  // 정기 결제
  if (/넷플릭스|netflix|유튜브|youtube|티빙|디즈니|밀리의\s*서재/.test(s)) return { group: "auto", area: "sub", rate: 20, cap: 10_000 };
  if (/쿠팡\s*와우|와우\s*멤버십|네이버\s*플러스\s*멤버십/.test(s)) return { group: "auto", area: "member", rate: 20, cap: 10_000 };
  if (p.auto && /관리비|도시가스|가스요금|전기\s*요금|전기세/.test(s)) return { group: "auto", area: "bill", rate: 10, cap: 50_000 };
  if (p.auto && /통신비|휴대폰|핸드폰|skt|lg\s*u\+|유플러스|(^|\s)kt(\s|$)/.test(s) && !/인터넷|결합|알뜰/.test(s)) return { group: "auto", area: "phone", rate: 10, cap: 50_000, perMonth: 1 };
  if (/헬스장|헬스클럽|피트니스|수영장|테니스장|골프장/.test(s)) return { group: "auto", area: "fit", rate: 5, cap: 100_000, perDay: true };
  if (/cgv|롯데시네마/.test(s)) return p.paid >= 12_000 ? { group: "movie", area: "movie", rate: 0, cap: 0, perMonth: 1 } : null;
  // 시간대
  const at = new Date(p.createdAt), hour = p.createdAt > 0 && toDateStr(at) === p.date ? at.getHours() : -1;
  const time = (area: string, from: number, to: number): Kind | null => (hour >= from && hour < to ? { group: "time", area, rate: 10, cap: 10_000, perDay: true } : null);
  if (/배달의\s*민족|배민|요기요|쿠팡\s*이츠|땡겨요/.test(s)) return time("delivery", 18, 22);
  if (/(^|\s)cu(\s|$)|씨유|gs25|세븐일레븐|이마트\s*24/.test(s)) return time("store", 18, 22);
  if (/스타벅스|투썸|폴\s*바셋|커피빈|메가\s*(mgc|커피)|이디야/.test(s)) return time("cafe", 7, 15);
  for (const [area, rate, match] of DAILY) {
    if (match.test(s) && !(area === "medical" && /동물/.test(s))) return { group: "daily", area, rate, cap: 50_000, perDay: true, perMonth: 5 };
  }
  return p.category === "foodDining" ? time("food", 7, 15) : null;
}

/** 결제 하나에서 받을 할인 */
export interface Hit { pay: Pay; group: string; off: number }

/** 한 달 결제마다 받을 할인 (묶음 한도를 넘기 전 금액 · 날짜 순서) */
export function shinhanHits(pays: Pay[]): Hit[] {
  const out: Hit[] = [], count = new Map<string, number>();
  const bump = (k: string) => count.set(k, (count.get(k) ?? 0) + 1);
  for (const p of [...pays].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt)) {
    const h = p.paid > 0 ? classify(p) : null;
    if (!h) continue;
    const day = `${h.area}|${p.date}`, first = `first|${h.group}|${p.date}`;
    if ((h.perDay && count.get(day)) || (h.perMonth && (count.get(h.area) ?? 0) >= h.perMonth)) continue;
    const twice = (h.group === "time" || h.group === "daily") && p.date.endsWith("-01") && !count.get(first) ? 2 : 1;
    out.push({ pay: p, group: h.group, off: h.group === "movie" ? 5000 : Math.floor((Math.min(p.paid, h.cap) * h.rate * twice) / 100) });
    bump(day); bump(h.area); bump(first);
  }
  return out;
}
