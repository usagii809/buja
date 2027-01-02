// 부자 되기 프로젝트 💰 — Scriptable 위젯 v12 (₿ 2027년 1월부터 비트코인도 고정지출 · ✉️ 2027년 1월부터 경조사비도 지출에 · 쓴 만큼 예산도 저절로 · 바뀐 기록만 읽기 · 정기 결제는 고정지출)
// 여러 화면을 넘겨 보려면: 위젯을 여러 개 만들고(Parameter만 다르게) 하나를 다른 위젯 위로 끌어다 놓으면 '스택'이 돼요. 위아래로 스와이프.
// 크기 (홈 화면 앱 아이콘 칸 기준): 2×2 · 4×2 · 4×4(전체 대시보드)
// 위젯 편집 → Parameter 칸에 보기 모드를 적어요:
//   4×2: (비워두기) 요약 · "오늘" 오늘 지출 · "무지출" 무지출 챌린지 · "항목" 항목별 예산 · "목표" 저축 목표 · "최근" 최근 기록
//   2×2: (비워두기) 요약 · "오늘" · "무지출"
// 처음 한 번은 Scriptable 앱 안에서 ▶ 실행 → 가계부 로그인 이메일/비밀번호 입력 (아이폰 키체인에만 저장).

const API_KEY = "AIzaSyAL_8BaNFTt41TYh2Y7xJyRTKMBjteP3Vo";
const PROJECT = "keth-buza-gogo";
const BASE = "ledgers/shared_household";
const APP_URL = "https://usagii809.github.io/buja/";
const DOCS = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;
const KC_EMAIL = "buja_widget_email";
const KC_PW = "buja_widget_pw";

// 앱의 categories.ts와 같은 기본 항목 (fixedEvents는 예전 달 예산에만 남아 있어요)
const FIXED_KEYS = ["fixedLoan", "fixedMaintenance", "fixedEvents"];
// 🔁 이 달부터 정기 결제(자동 기록)는 고정지출로 쳐요 (앱의 RECURRING_FIXED_FROM)
const RECURRING_FIXED_FROM = "2026-12";
const isFixedRecurring = (t) => !!t.auto && String(t.date || "").slice(0, 7) >= RECURRING_FIXED_FROM;
// ✉️ 앱의 outsideAllowance: 2026년 12월까지는 경조사비를 남은 돈 · 오늘 · 이번 주 쓴 돈에서 빼고, 2027년 1월부터는 다른 지출과 똑같이 (예상 저축액엔 늘 들어가요)
const EVENTS_IN_ALLOWANCE_FROM = "2027-01";
const isOutside = (key, ym) => key === "livingEvents" && ym < EVENTS_IN_ALLOWANCE_FROM;
// ₿ 앱의 COIN_FIXED_FROM: 이 달부터 비트코인 산 돈도 고정지출 (예상 저축액에서 빼요)
const COIN_FIXED_FROM = "2027-01";
// ✉️ 앱의 MONTH_ONLY: 그 달에만 잡는 예산 (기본 예산에 남아 있어도 다음 달로 안 넘겨요)
const MONTH_ONLY = ["livingEvents"];
const BUILTIN = [
  { key: "foodIngredients", short: "식재료", paced: true, group: "FOOD" },
  { key: "foodDining", short: "외식·배달", paced: true, group: "FOOD" },
  { key: "foodCafe", short: "카페·디저트", paced: true, group: "FOOD" },
  { key: "livingTelecom", short: "통신비", paced: false, group: "LIVING" },
  { key: "livingTransport", short: "교통비", paced: true, group: "LIVING" },
  { key: "livingOther", short: "기타 생활", paced: true, group: "LIVING" },
  { key: "essentialConsumables", short: "정기 소모품", paced: false, group: "ESSENTIALS" },
  { key: "essentialClothing", short: "의류", paced: false, group: "ESSENTIALS" },
  { key: "livingEvents", short: "경조사비", paced: false, group: "LIVING" },
  { key: "livingReserve", short: "예비비", paced: false, group: "LIVING" }
];
// 📦 앱의 묶음 예산 (v3.1): 예산 문서의 grp_LIVING 같은 값 · 세부 예산 없는 항목은 묶음 나머지를 같이 써요
const GROUP_KEYS = ["FOOD", "LIVING", "ESSENTIALS", "EXTRA"];
const GROUP_NAMES = { FOOD: "식비", LIVING: "생활", ESSENTIALS: "생필품 · 의류" };
// 💰 앱의 RESERVE_KEY: 예비비에서 쓰는 항목(config/categories.reserveFrom)의 지출은 예비비 예산과 비교해요
const RESERVE_KEY = "livingReserve";
const STAGES = [["🌱", "새싹"], ["🌿", "풀잎"], ["🌷", "꽃"], ["🌳", "나무"], ["🍎", "열매"], ["🏠", "내 집"], ["🏢", "빌딩"], ["🌉", "한강뷰"]];
const LEGACY = { miscLiving: "livingOther", misc_living: "livingOther", essentialReserve: "essentialClothing" };

const C = {
  text: Color.dynamic(new Color("#191F28"), new Color("#F2F4F6")),
  sub: Color.dynamic(new Color("#8B95A1"), new Color("#8B95A1")),
  track: Color.dynamic(new Color("#E5E8EB"), new Color("#333D4B")),
  line: Color.dynamic(new Color("#F2F4F6"), new Color("#2B2B33")),
  bg: Color.dynamic(new Color("#FFFFFF"), new Color("#17171C")),
  blue: new Color("#3182F6"),
  amber: new Color("#FF9F00"),
  red: new Color("#F04452"),
  green: new Color("#00B37E")
};

// ── 로그인 ──
async function askLogin() {
  const a = new Alert();
  a.title = "가계부 로그인";
  a.message = "웹앱에서 쓰는 이메일과 비밀번호를 넣어주세요. 아이폰 키체인에만 저장돼요.";
  a.addTextField("이메일", Keychain.contains(KC_EMAIL) ? Keychain.get(KC_EMAIL) : "");
  a.addSecureTextField("비밀번호", "");
  a.addAction("저장");
  a.addCancelAction("취소");
  if ((await a.presentAlert()) === -1) return false;
  Keychain.set(KC_EMAIL, a.textFieldValue(0).trim());
  Keychain.set(KC_PW, a.textFieldValue(1));
  return true;
}

async function signIn() {
  const req = new Request(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${API_KEY}`);
  req.method = "POST";
  req.headers = { "Content-Type": "application/json", Referer: APP_URL };
  req.body = JSON.stringify({ email: Keychain.get(KC_EMAIL), password: Keychain.get(KC_PW), returnSecureToken: true });
  const res = await req.loadJSON();
  if (!res.idToken) throw new Error("로그인 실패: " + (res.error?.message || "알 수 없음"));
  return { token: res.idToken, uid: res.localId };
}

// ── Firestore REST ──
function decode(v) {
  if (!v) return undefined;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return Number(v.doubleValue);
  if ("stringValue" in v) return v.stringValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("nullValue" in v) return null;
  if ("mapValue" in v) return decodeFields(v.mapValue.fields || {});
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(decode);
  return undefined;
}
const decodeFields = (f) => Object.fromEntries(Object.entries(f || {}).map(([k, v]) => [k, decode(v)]));

async function get(token, path) {
  const req = new Request(`${DOCS}/${BASE}/${path}`);
  req.headers = { Authorization: `Bearer ${token}`, Referer: APP_URL };
  const res = await req.loadJSON();
  if (res.error) {
    if (res.error.code === 404) return null;
    throw new Error(`${path}: ${res.error.message}`);
  }
  return res;
}
const getDoc = async (token, path) => { const r = await get(token, path); return r ? decodeFields(r.fields) : null; };
const listDocs = async (token, path) => { const r = await get(token, `${path}?pageSize=50`); return (r?.documents || []).map((d) => decodeFields(d.fields)); };

async function runQuery(token, structuredQuery) {
  const req = new Request(`${DOCS}/${BASE}:runQuery`);
  req.method = "POST";
  req.headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Referer: APP_URL };
  req.body = JSON.stringify({ structuredQuery });
  const res = await req.loadJSON();
  if (!Array.isArray(res)) throw new Error("지출 조회 실패: " + (res.error?.message || JSON.stringify(res).slice(0, 80)));
  if (res[0]?.error) throw new Error("지출 조회 실패: " + res[0].error.message);
  return res.filter((r) => r.document).map((r) => ({ id: String(r.document.name || "").split("/").pop(), ...decodeFields(r.document.fields) }));
}
const monthTxs = (token, ym) => runQuery(token, {
  from: [{ collectionId: "transactions" }],
  where: { fieldFilter: { field: { fieldPath: "yearMonth" }, op: "EQUAL", value: { stringValue: ym } } }
});
/** 가계부 첫 기록 날짜 (무지출 챌린지 시작일) */
async function firstRecordDate(token) {
  const r = await runQuery(token, { from: [{ collectionId: "transactions" }], orderBy: [{ field: { fieldPath: "date" }, direction: "ASCENDING" }], limit: 1 });
  return r[0]?.date || null;
}

// ── 계산 (앱의 budget/calc.ts · dates.ts와 같은 규칙) ──
const pad = (n) => String(n).padStart(2, "0");
const num = (v) => Number(v) || 0;
const spenderOf = (s) => (s === "남편" || s === "태형" ? "태형" : s === "아내" || s === "경은" ? "경은" : "공동");

/** config/categories(이름 바꾸기 · 이모지 · 직접 추가한 항목)를 반영한 항목 목록 */
function buildCategories(cfg) {
  const ov = (cfg && cfg.overrides) || {};
  const hasExtra = !!(cfg && Array.isArray(cfg.groups) && cfg.groups.some((g) => g && g.key === "EXTRA" && String(g.label || "").trim()));
  const groupOf = (g, fallback) => (g === "EXTRA" ? (hasExtra ? "EXTRA" : "LIVING") : GROUP_KEYS.includes(g) ? g : fallback);
  const list = BUILTIN.map((c) => {
    const o = ov[c.key] || {};
    const label = String(o.label || "").trim() || c.short;
    return { key: c.key, label: o.emoji ? `${o.emoji} ${label}` : label, paced: typeof o.paced === "boolean" ? o.paced : c.paced, group: groupOf(o.group, c.group) };
  });
  const seen = new Set();
  ((cfg && Array.isArray(cfg.custom) && cfg.custom) || []).forEach((c) => {
    if (!c || !/^c_[a-z0-9]{3,20}$/.test(String(c.key)) || seen.has(c.key)) return;
    const label = String(c.label || "").trim();
    if (!label) return;
    seen.add(c.key);
    list.push({ key: c.key, label: c.emoji ? `${c.emoji} ${label}` : label, paced: c.paced !== false, group: groupOf(c.group, "LIVING") });
  });
  return list;
}

const dateStr = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/**
 * 날짜별 지출 (앱의 noSpend/calc.ts spentByDate와 같은 규칙)
 * 정기 결제는 빼고, 같은 날 취소한 결제는 그만큼 빼요 (전액 취소면 그날 무지출 유지).
 * 다른 날 결제의 환불은 빼지 않아요.
 */
function spentByDate(txs) {
  const paid = txs.filter((t) => !t.auto && num(t.amount) > 0);
  const byId = new Map(paid.map((t) => [t.id, t]));
  const cancelled = new Map();
  const memoOf = (t) => String(t.memo || "").trim();
  const left = (t) => num(t.amount) - (cancelled.get(t.id) || 0);
  for (const r of txs) {
    if (r.auto || num(r.amount) >= 0) continue;
    let orig = r.refundOf ? byId.get(r.refundOf) : undefined;
    if (!r.refundOf && memoOf(r)) orig = paid.find((t) => t.date === r.date && memoOf(t) === memoOf(r) && left(t) > 0);
    if (!orig || orig.date !== r.date) continue;
    cancelled.set(orig.id, (cancelled.get(orig.id) || 0) - num(r.amount));
  }
  const m = {};
  paid.forEach((t) => { const v = Math.max(0, left(t)); if (v > 0) m[t.date] = (m[t.date] || 0) + v; });
  return m;
}

/** 무지출 챌린지 (앱의 noSpend/calc.ts와 같은 규칙) */
function noSpend(txs, prevTxs, firstRecord, best, now) {
  const ym = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
  const today = dateStr(now);
  const all = txs.concat(prevTxs).filter((t) => !t.company && !t.gift);
  const map = spentByDate(all);
  const dates = all.map((t) => t.date).filter(Boolean);
  if (firstRecord) dates.push(firstRecord);
  const start = dates.length ? dates.sort()[0] : null;
  if (!start) return { start: null, count: 0, streak: 0, spentToday: false, best, msg: "첫 지출을 기록한 날부터 무지출을 세기 시작해요 🌱" };

  let count = 0;
  for (let d = 1; d <= now.getDate(); d++) {
    const ds = `${ym}-${pad(d)}`;
    if (ds >= start && !map[ds]) count++;
  }
  const spentToday = map[today] > 0;
  let streak = 0;
  if (!spentToday) {
    const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const loaded = dateStr(prev);
    const limit = start > loaded ? start : loaded;
    const cur = new Date(now);
    for (;;) {
      const ds = dateStr(cur);
      if (ds < limit || map[ds] > 0) break;
      streak++;
      cur.setDate(cur.getDate() - 1);
    }
  }
  const goal = STAGES.length;
  const stage = STAGES[Math.min(Math.max(streak, 1), goal) - 1];
  let msg;
  if (spentToday) msg = "오늘은 지출이 있었어요. 내일 새싹부터 다시 💪";
  else if (streak >= goal) msg = `${streak}일 연속 무지출! 한강뷰 입성 🌉`;
  else if (streak >= 2) msg = `${streak}일 연속 무지출! 지금은 ${stage[0]} ${stage[1]} 단계`;
  else msg = "오늘 하루 무지출 도전 중 🌱";
  const breaking = !!(best && streak > 0 && streak >= num(best.days));
  return { start, count, streak, spentToday, best, breaking, msg };
}

/** 이번 주(월요일~오늘) 쓴 돈. 주가 지난달에 걸치면 지난달 기록도 합쳐요. 회사 돈 · 상품권 · 고정지출인 정기 결제는 빼요 */
function weekSpent(all, now) {
  const mon = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  const from = dateStr(mon), to = dateStr(now);
  return all.filter((t) => !t.company && !t.gift && !isFixedRecurring(t) && !isOutside(t.category, String(t.date || "").slice(0, 7)) && t.date >= from && t.date <= to).reduce((s, t) => s + num(t.amount), 0);
}

/** ₿ 그 달에 비트코인으로 나가는 돈 (앱의 coin/calc.ts coinMonth와 같은 규칙: 쌓은 날 + 살 날 + 등록 전에 산 날) */
function coinMonth(c, ym) {
  const isDate = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
  if (!c || ym < COIN_FIXED_FROM || !(num(c.amount) > 0) || !c.base || !isDate(c.base.date)) return 0;
  const DAY = 86400000, next = (d) => new Date(Date.parse(d) + DAY).toISOString().slice(0, 10);
  const days = Object.fromEntries(Object.entries(c.days || {}).filter(([d, x]) => isDate(d) && x && num(x.p) > 0 && num(x.w) > 0 && num(x.q) > 0));
  const from = isDate(c.from) ? c.from : next(c.base.date), until = isDate(c.until) ? c.until : null;
  const first = Object.keys(days).sort()[0];
  const firstWon = first ? num(days[first].w) : num(c.amount);
  // 맞춘 금액에서 쌓은 날 몫을 빼면 등록하기 전에 산 돈 → 몇 날 치인지
  const early = Math.floor((Math.max(0, num(c.base.won)) - Object.entries(days).reduce((s, [d, x]) => (d <= c.base.date ? s + num(x.w) : s), 0)) / firstWon);
  const upTo = first && first <= c.base.date ? Date.parse(first) / DAY - 1 : Date.parse(c.base.date) / DAY;
  let won = 0;
  for (let d = `${ym}-01`; d.slice(0, 7) === ym; d = next(d)) {
    const before = (!first || d < first) && d <= c.base.date && upTo - Date.parse(d) / DAY < early;
    won += days[d] ? num(days[d].w) : until && d > until ? 0 : d >= from ? num(c.amount) : before ? firstWon : 0;
  }
  return won;
}

/** 무지출 일수에 맞는 성장 단계 이모지 (0일 = 💸) */
const stageEmoji = (n) => (n > 0 ? STAGES[Math.min(n, STAGES.length) - 1][0] : "💸");

function summarize({ defaultBudget, monthBudget, catConfig, txs, prevTxs = [], firstRecord = null, best = null, goals, me = null, uid = null, rules = [], inflows = [], coin = null }, now = new Date()) {
  const ym = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
  const today = `${ym}-${pad(now.getDate())}`;
  const dim = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const day = now.getDate();
  const daysLeft = dim - day + 1;
  const elapsedPct = Math.round((day / dim) * 100);

  const base = { ...(defaultBudget || {}) };
  MONTH_ONLY.forEach((k) => { base[k] = 0; });
  const budget = { ...base, ...(monthBudget || {}) };
  // 📦 그 달 예산을 따로 정한 달은 묶음 예산도 그 달 것만 (없으면 0 · 앱과 같게)
  if (monthBudget) GROUP_KEYS.forEach((g) => { budget[`grp_${g}`] = num(monthBudget[`grp_${g}`]); });
  const cats = buildCategories(catConfig);
  const reserveFrom = new Set(((catConfig && Array.isArray(catConfig.reserveFrom) && catConfig.reserveFrom) || [])
    .filter((k) => k !== RESERVE_KEY && !MONTH_ONLY.includes(k) && cats.some((c) => c.key === k)));
  const catKeys = new Set(cats.map((c) => c.key));
  const norm = (k) => { const x = LEGACY[k] || k || ""; return catKeys.has(x) ? x : "livingOther"; };

  const house = txs.filter((t) => !t.company && !t.gift); // 회사 돈 · 상품권은 계산에서 빼요
  // 🔁 정기 결제는 고정지출: 이미 나간 것 + 이번 달 아직 안 나간 것
  const recurringPosted = house.filter(isFixedRecurring).reduce((s, t) => s + num(t.amount), 0);
  const recurringPending = ym >= RECURRING_FIXED_FROM
    ? (rules || []).filter((r) => !(r.postedMonths || []).includes(ym)).reduce((s, r) => s + num(r.amount), 0) : 0;
  const usage = Object.fromEntries(cats.map((c) => [c.key, 0]));
  // 🔁 예산 없이 정기 결제만 항목 (앱의 config/categories.noBudget · 없으면 통신비만): 묶음 나머지를 안 써요
  const noBudget = new Set((catConfig && Array.isArray(catConfig.noBudget)) ? catConfig.noBudget : ["livingTelecom"]);
  const bud = (k) => num(budget[k]);
  const by = { 태형: 0, 경은: 0, 공동: 0 };
  let spent = 0, todaySpent = 0, myToday = 0, myMonth = 0;
  // "나" = 프로필 이름(태형/경은)이 지출한 사람으로 적힌 기록. 이름을 모르면 내가 입력한 기록
  const isMine = (t) => (me ? spenderOf(t.spender) === me : t.createdBy === uid);
  const todayList = [];
  house.filter((t) => !isFixedRecurring(t)).forEach((t) => {
    const a = num(t.amount);
    usage[norm(t.category)] += a;
    by[spenderOf(t.spender)] += a;
    if (isOutside(norm(t.category), ym)) return; // ✉️ 2026년 12월까지 경조사비는 항목별 · 저축에만
    spent += a;
    if (isMine(t)) myMonth += a;
    if (t.date === today) {
      todaySpent += a;
      todayList.push(t);
      if (isMine(t)) myToday += a;
    }
  });
  todayList.sort((a, b) => num(b.createdAt) - num(a.createdAt));

  // ✉️ 앱의 withEventBudget: 쓴 경조사비만큼 이 달 예산도 늘어요 (예산을 하나도 안 정한 달은 그대로)
  if (ym >= EVENTS_IN_ALLOWANCE_FROM && (cats.some((c) => bud(c.key) > 0) || GROUP_KEYS.some((g) => num(budget[`grp_${g}`]) > 0))) {
    MONTH_ONLY.forEach((k) => { budget[k] = Math.max(num(budget[k]), usage[k] || 0); });
  }

  const statusOf = (s, b, paced) => {
    if (b <= 0) return s > 0 ? "over" : "ok";
    const p = (s / b) * 100;
    if (p > 100) return "over";
    if (paced && p > elapsedPct + 10) return "fast";
    return "ok";
  };
  // 💰 예비비 줄은 예비비에서 쓰는 항목까지 합쳐서, 그 항목들은 따로 줄을 안 만들어요
  const reserveSpent = usage[RESERVE_KEY] + [...reserveFrom].reduce((s, k) => s + usage[k], 0);
  const pooled = (k) => (k === RESERVE_KEY ? reserveSpent : usage[k]);
  // 📦 묶음 예산: 나머지 = 묶음 예산 − 세부 예산 (경조사비는 묶음 밖) · 한 항목이 넘쳐도 묶음 안에서 메워져요
  const groupNames = Object.fromEntries(((catConfig && Array.isArray(catConfig.groups) && catConfig.groups) || [])
    .filter((g) => g && GROUP_KEYS.includes(g.key) && String(g.label || "").trim()).map((g) => [g.key, String(g.label).trim()]));
  const plans = GROUP_KEYS.map((g) => {
    const set = num(budget[`grp_${g}`]);
    if (set <= 0) return null;
    const members = cats.filter((c) => c.group === g && !MONTH_ONLY.includes(c.key));
    const subTotal = members.reduce((s, c) => s + bud(c.key), 0);
    const units = members.filter((c) => !reserveFrom.has(c.key) && !noBudget.has(c.key)).map((c) => c.key);
    return { group: g, name: groupNames[g] || GROUP_NAMES[g] || g, budget: Math.max(set, subTotal), remainder: Math.max(0, set - subTotal), units, remainderKeys: units.filter((k) => bud(k) <= 0) };
  }).filter(Boolean);
  const onRemainder = new Set(plans.flatMap((p) => p.remainderKeys));
  const inPlan = new Set(plans.flatMap((p) => p.units));
  const catRows = cats
    .filter((c) => !reserveFrom.has(c.key) && !onRemainder.has(c.key))
    .map((c) => ({ ...c, spent: pooled(c.key), budget: bud(c.key) }))
    // 📦 나머지는 묶음마다 한 줄 ("생활 나머지")
    .concat(plans.filter((p) => p.remainderKeys.length).map((p) => ({ key: `grp_${p.group}`, label: `${p.name} 나머지`, paced: false, spent: p.remainderKeys.reduce((s, k) => s + pooled(k), 0), budget: p.remainder })))
    .filter((c) => c.spent !== 0 || c.budget > 0)
    .map((c) => ({ ...c, pct: c.budget > 0 ? (c.spent / c.budget) * 100 : c.spent > 0 ? 100 : 0, status: statusOf(c.spent, c.budget, c.paced) }))
    // 초과 → 빠름 → 사용률 높은 순
    .sort((a, b) => ({ over: 0, fast: 1, ok: 2 }[a.status] - { over: 0, fast: 1, ok: 2 }[b.status]) || b.pct - a.pct);

  const remainders = plans.reduce((s, p) => s + p.remainder, 0);
  const varBudgetAll = cats.reduce((s, c) => s + bud(c.key), 0) + remainders;
  // 💵 들어온 돈 (보너스 · 성과급 · 앱 v3.2.123): 가용 예산(남은 돈)에 더하고, 저축은 기본 수입 + 들어온 돈 기준
  const inflow = (inflows || []).reduce((s, x) => s + Math.max(0, num(x.amount)), 0);
  // 남은 돈 · 사용률 (앱의 가용 예산 · 한마디와 같은 기준 · 경조사비는 2026년 12월까지만 빼요)
  const varBudget = cats.filter((c) => !isOutside(c.key, ym)).reduce((s, c) => s + bud(c.key), 0) + remainders + inflow;
  const fixed = FIXED_KEYS.reduce((s, k) => s + num(budget[k]), 0) + recurringPosted + recurringPending + coinMonth(coin, ym);
  const income = num(budget.income);
  const unitBudget = plans.reduce((s, p) => s + p.budget, 0)
    + cats.reduce((s, c) => (reserveFrom.has(c.key) || inPlan.has(c.key) ? s : s + bud(c.key)), 0);
  const unitMax = plans.reduce((s, p) => s + Math.max(p.budget, p.units.reduce((t, k) => t + pooled(k), 0)), 0)
    + cats.reduce((s, c) => (reserveFrom.has(c.key) || inPlan.has(c.key) ? s : s + Math.max(bud(c.key), pooled(c.key))), 0);
  // 예산을 넘은 만큼은 들어온 돈이 먼저 메워요 (앱 computeSummary와 같게)
  const projectedVariable = unitMax + Math.max(0, inflow - (unitMax - unitBudget));
  const plannedSavings = income - fixed - varBudgetAll;
  const projectedSavings = income + inflow - fixed - projectedVariable;

  const paced = cats.filter((c) => c.paced && !onRemainder.has(c.key));
  const pacedSpent = paced.reduce((s, c) => s + usage[c.key], 0);
  const pacedBudget = paced.reduce((s, c) => s + bud(c.key), 0);
  const pct = varBudget > 0 ? (spent / varBudget) * 100 : spent > 0 ? 999 : 0;
  let status = pct > 100 ? "over" : statusOf(pacedSpent, pacedBudget, true) === "fast" ? "fast" : "ok";

  const remaining = varBudget - spent;
  const recent = house.filter((t) => num(t.amount) !== 0).sort((a, b) => num(b.createdAt) - num(a.createdAt)).slice(0, 4);
  const goalRows = (goals || []).filter((g) => num(g.target) > 0).map((g) => ({ ...g, pct: (num(g.saved) / num(g.target)) * 100 })).sort((a, b) => num(a.createdAt) - num(b.createdAt));

  return {
    weekSpent: weekSpent(txs.concat(prevTxs), now),
    me: me || "나", myToday, myMonth, todayList, ns: noSpend(txs, prevTxs, firstRecord, best, now),
    m: now.getMonth() + 1, varBudget, spent, remaining, todaySpent, by, recent, catRows, goalRows,
    daysLeft, elapsedPct, pct, status, income, plannedSavings, projectedSavings,
    perDay: daysLeft > 0 ? Math.max(0, Math.floor(remaining / daysLeft)) : 0,
    catNames: Object.fromEntries(cats.map((c) => [c.key, c.label])), norm
  };
}

// ── 📦 읽기 줄이기 (v8 · 앱 v3.2.154) ──
// 예전엔 새로고침(약 15분)마다 이번 달 · 지난달 기록을 전부 다시 읽었어요. 이제 읽은 걸 이 폰(Scriptable 캐시)에 두고
// 1) 위젯이 여러 개면 5분 안엔 방금 읽은 걸 같이 써요 (서버에 안 물어봐요)
// 2) 그 뒤엔 새로 적거나 고친 기록만 읽고, 달마다 건수를 세서(1번 읽기) 다르면 = 지운 기록이 있으면 그 달만 다시 읽어요
// 3) 예산 · 목표 · 정기 결제 같은 설정은 30분마다, 또는 기록이 바뀌었을 때
// 4) 하루에 한 번 · 달이 바뀌면 · Scriptable 앱에서 ▶ 실행하면 전부 새로 읽어요
const CACHE_VERSION = 2;
const SHARE_MS = 5 * 60 * 1000;
const SETTINGS_MS = 30 * 60 * 1000;
const FULL_MS = 24 * 60 * 60 * 1000;
/** 폰 시계가 조금 다르거나 늦게 올라온 기록도 잡게 겹쳐서 물어보는 시간 */
const OVERLAP_MS = 10 * 60 * 1000;

const cachePath = (fm) => fm.joinPath(fm.cacheDirectory(), "buja-widget-cache.json");
function readCache() {
  try {
    const fm = FileManager.local(), path = cachePath(fm);
    if (!fm.fileExists(path)) return null;
    const c = JSON.parse(fm.readString(path));
    return c && c.v === CACHE_VERSION && Array.isArray(c.txs) && c.settings ? c : null;
  } catch (e) { return null; }
}
function writeCache(c) {
  try { const fm = FileManager.local(); fm.writeString(cachePath(fm), JSON.stringify(c)); } catch (e) { console.log("캐시 저장 참고: " + e); }
}

/** 그 달 기록이 몇 건인지만 세기 (기록을 받지 않아서 1,000건까지 1번 읽기) */
async function countMonth(token, ym) {
  const req = new Request(`${DOCS}/${BASE}:runAggregationQuery`);
  req.method = "POST";
  req.headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Referer: APP_URL };
  req.body = JSON.stringify({ structuredAggregationQuery: {
    structuredQuery: { from: [{ collectionId: "transactions" }], where: { fieldFilter: { field: { fieldPath: "yearMonth" }, op: "EQUAL", value: { stringValue: ym } } } },
    aggregations: [{ alias: "n", count: {} }]
  } });
  const res = await req.loadJSON();
  const n = Array.isArray(res) ? res[0]?.result?.aggregateFields?.n?.integerValue : undefined;
  if (n === undefined) throw new Error("건수 조회 실패");
  return Number(n);
}
const txsSince = (token, field, since) => runQuery(token, {
  from: [{ collectionId: "transactions" }],
  where: { fieldFilter: { field: { fieldPath: field }, op: "GREATER_THAN_OR_EQUAL", value: { integerValue: String(since) } } }
});

/** 저장해둔 기록에 그 뒤로 바뀐 것만 입혀요 */
async function updateTxs(token, old, yms) {
  const since = old.at - OVERLAP_MS;
  const [created, updated, ...counts] = await Promise.all([
    txsSince(token, "createdAt", since), txsSince(token, "updatedAt", since), ...yms.map((m) => countMonth(token, m))
  ]);
  const byId = new Map(old.txs.map((t) => [t.id, t]));
  let changed = false;
  created.concat(updated).forEach((t) => {
    const here = yms.includes(t.yearMonth);
    if (here ? JSON.stringify(byId.get(t.id)) !== JSON.stringify(t) : byId.has(t.id)) changed = true;
    if (here) byId.set(t.id, t); else byId.delete(t.id); // 다른 달로 옮긴 기록은 빼요
  });
  let txs = [...byId.values()];
  // 건수가 다르면 지운 기록이 있다는 뜻 → 그 달만 다시
  const wrong = yms.filter((m, i) => txs.filter((t) => t.yearMonth === m).length !== counts[i]);
  if (wrong.length) {
    changed = true;
    const lists = await Promise.all(wrong.map((m) => monthTxs(token, m)));
    txs = txs.filter((t) => !wrong.includes(t.yearMonth)).concat(...lists);
  }
  return { txs, changed };
}

/** 위젯에 필요한 것 전부. fresh면 저장해둔 걸 안 쓰고 새로 읽어요 */
async function loadData(now = new Date(), fresh = false) {
  const at = now.getTime();
  const email = Keychain.get(KC_EMAIL);
  const ym = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
  const p = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const prevYm = `${p.getFullYear()}-${pad(p.getMonth() + 1)}`;
  const saved = fresh ? null : readCache();
  const old = saved && saved.email === email && saved.ym === ym && saved.at <= at ? saved : null;
  if (old && at - old.at < SHARE_MS) return old;

  const { token, uid } = await signIn();
  // 하나라도 못 읽었으면 그림만 그리고 저장은 안 해요 (빈 값이 하루 동안 남지 않게)
  let complete = true;
  const orElse = (value) => () => { complete = false; return value; };
  let next = old && at - old.fullAt < FULL_MS ? await updateTxs(token, old, [prevYm, ym]).catch(() => null) : null;
  const fullAt = next ? old.fullAt : at;
  if (!next) {
    const [txs, prevTxs] = await Promise.all([monthTxs(token, ym), monthTxs(token, prevYm).catch(orElse([]))]);
    next = { txs: prevTxs.concat(txs), changed: true };
  }
  let settings = old && old.settings, settingsAt = old && old.settingsAt;
  if (!settings || next.changed || at - settingsAt >= SETTINGS_MS) {
    const [defaultBudget, monthBudget, catConfig, goals, best, profile, firstRecord, rules, inflows, coin] = await Promise.all([
      getDoc(token, "config/defaultBudget"),
      getDoc(token, `months/${ym}`),
      getDoc(token, "config/categories").catch(orElse(null)),
      listDocs(token, "goals").catch(orElse([])),
      getDoc(token, "config/noSpendBest").catch(orElse(null)),
      getDoc(token, `profiles/${uid}`).catch(orElse(null)),
      firstRecordDate(token).catch(orElse(null)),
      runQuery(token, { from: [{ collectionId: "recurring" }] }).catch(orElse([])),
      runQuery(token, { from: [{ collectionId: "inflows" }], where: { fieldFilter: { field: { fieldPath: "yearMonth" }, op: "EQUAL", value: { stringValue: ym } } } }).catch(orElse([])),
      getDoc(token, "config/coin").catch(orElse(null))
    ]);
    const me = profile && (profile.name === "태형" || profile.name === "경은") ? profile.name : null;
    settings = { defaultBudget, monthBudget, catConfig, goals, best, me, uid, firstRecord, rules, inflows, coin };
    settingsAt = at;
  }
  const data = { v: CACHE_VERSION, email, ym, at, fullAt, settingsAt, txs: next.txs, settings };
  if (complete) writeCache(data);
  return data;
}
/** 읽은 것 → summarize에 넣을 모양 */
const summaryInput = (d) => ({ ...d.settings, txs: d.txs.filter((t) => t.yearMonth === d.ym), prevTxs: d.txs.filter((t) => t.yearMonth !== d.ym) });

// ── 그리기 ──
const krw = (n) => `${Math.round(n).toLocaleString("ko-KR")}원`;
function compact(n) {
  const sign = n < 0 ? "-" : "";
  const a = Math.abs(Math.round(n));
  if (a < 10000) return sign + a.toLocaleString("ko-KR");
  const v = a / 10000;
  return `${sign}${v >= 10 ? Math.round(v) : Math.round(v * 10) / 10}만`;
}
const colorOf = (s) => (s === "over" ? C.red : s === "fast" ? C.amber : C.blue);

function barImage(width, height, pct, color, markerPct = null) {
  const ctx = new DrawContext();
  const extra = markerPct === null ? 0 : 4;
  ctx.size = new Size(width, height + extra);
  ctx.opaque = false;
  ctx.respectScreenScale = true;
  const r = height / 2, y = extra / 2;
  const track = new Path();
  track.addRoundedRect(new Rect(0, y, width, height), r, r);
  ctx.addPath(track); ctx.setFillColor(C.track); ctx.fillPath();
  if (pct > 0) {
    const fill = new Path();
    fill.addRoundedRect(new Rect(0, y, Math.max(height, Math.min(1, pct / 100) * width), height), r, r);
    ctx.addPath(fill); ctx.setFillColor(color); ctx.fillPath();
  }
  if (markerPct !== null) {
    ctx.setFillColor(C.text);
    ctx.fillRect(new Rect(Math.min(width - 2, (markerPct / 100) * width) - 1, 0, 2, height + extra));
  }
  return ctx.getImage();
}

function label(stack, text, size, color, bold = false) {
  const t = stack.addText(String(text));
  t.font = bold ? Font.boldSystemFont(size) : Font.systemFont(size);
  t.textColor = color;
  t.lineLimit = 1;
  t.minimumScaleFactor = 0.6;
  return t;
}
function stat(row, name, value, color = C.text, width = 0) {
  const col = row.addStack();
  col.layoutVertically();
  if (!width) {
    label(col, name, 10, C.sub);
    col.addSpacer(1);
    label(col, value, 13, color, true);
    return;
  }
  // 너비를 고정하고 글자를 왼쪽에 붙여서, 위아래 칸의 시작선이 맞아요
  col.size = new Size(width, 0);
  const top = col.addStack();
  label(top, name, 10, C.sub);
  top.addSpacer();
  col.addSpacer(1);
  const bottom = col.addStack();
  label(bottom, value, 13, color, true);
  bottom.addSpacer();
}
function addBar(stack, width, height, pct, color, marker = null) {
  const img = stack.addImage(barImage(width, height, pct, color, marker));
  img.imageSize = new Size(width, height + (marker === null ? 0 : 4));
}
function sectionTitle(w, text, right = "") {
  const s = w.addStack();
  s.centerAlignContent();
  label(s, text, 11, C.sub, true);
  if (right) { s.addSpacer(); label(s, right, 10, C.sub); }
  w.addSpacer(4);
}

function header(w, s, title) {
  const head = w.addStack();
  head.centerAlignContent();
  label(head, title || `💰 ${s.m}월 생활비`, 12, C.sub, true);
  head.addSpacer();
  label(head, `${s.daysLeft}일 남음`, 11, C.sub);
}

function hero(w, s, width, big = 24) {
  const over = s.remaining < 0;
  label(w, over ? `${krw(-s.remaining)} 초과` : `${krw(s.remaining)} 남음`, big, over ? C.red : C.text, true);
  w.addSpacer(2);
  label(w, `생활비 ${compact(s.spent)} / 예산 ${compact(s.varBudget)} · ${Math.min(999, Math.round(s.pct))}% 사용`, 11, C.sub);
  w.addSpacer(6);
  addBar(w, width, 7, s.pct, colorOf(s.status), s.elapsedPct);
}

/** 저금 가능 = 앱의 '예상 저축액' (수입 − 고정비 − 항목마다 예산과 실제 중 큰 값) */
const savingsText = (s) => (s.income > 0 ? compact(s.projectedSavings) : "수입 미입력");
const savingsColor = (s) => (s.income <= 0 ? C.sub : s.projectedSavings < s.plannedSavings ? C.red : C.green);

function statsRow(w, s) {
  const row = w.addStack();
  stat(row, "이번 달 지출", compact(s.spent)); row.addSpacer();
  stat(row, "저금 가능", savingsText(s), savingsColor(s)); row.addSpacer();
  stat(row, "오늘 지출", compact(s.todaySpent), s.todaySpent > 0 ? C.text : C.green); row.addSpacer();
  stat(row, "하루 가능", compact(s.perDay), s.perDay > 0 ? C.green : C.red); row.addSpacer();
  stat(row, "🌱 연속", `${s.ns.streak}일`, s.ns.streak > 0 ? C.green : C.sub);
}

/** 큰 사이즈용: 이번 달 사람별 */
function peopleRow(w, s) {
  const row = w.addStack();
  [["태형", s.by.태형], ["경은", s.by.경은], ["공동", s.by.공동]].forEach(([n, v], i) => {
    if (i) row.addSpacer();
    label(row, `${n} ${compact(v)}`, 11, n === s.me ? C.text : C.sub, n === s.me);
  });
}

/** 성장 단계 이모지 줄 (도달 못 한 단계는 흐리게) */
function stagesRow(w, streak, size = 16) {
  const r = w.addStack();
  r.centerAlignContent();
  STAGES.forEach(([e], i) => {
    if (i) r.addSpacer();
    const t = r.addText(e);
    t.font = Font.systemFont(i === Math.min(streak, STAGES.length) - 1 ? size + 4 : size);
    t.textOpacity = i < streak ? 1 : 0.22;
  });
}

function bestLine(w, ns) {
  if (!ns.best || !num(ns.best.days)) return;
  const md = (d) => `${Number(String(d).slice(5, 7))}/${Number(String(d).slice(8))}`;
  label(w, ns.breaking ? `🔥 최장 기록 경신 중! (${ns.best.days}일)` : `🏆 최장 ${ns.best.days}일 · ${md(ns.best.from)}~${md(ns.best.to)}`, 10, ns.breaking ? C.amber : C.sub, ns.breaking);
}

function todayRow(w, t, s) {
  const r = w.addStack();
  r.centerAlignContent();
  const who = spenderOf(t.spender);
  label(r, `${t.memo || t.items || s.catNames[s.norm(t.category)]}`, 11, C.text);
  r.addSpacer(4);
  label(r, who, 10, who === s.me ? C.blue : C.sub, who === s.me);
  r.addSpacer();
  label(r, num(t.amount) < 0 ? `환불 ${compact(-num(t.amount))}` : krw(num(t.amount)), 11, num(t.amount) < 0 ? C.green : C.text, true);
  w.addSpacer(4);
}

function catRow(w, c, width) {
  const r = w.addStack();
  r.centerAlignContent();
  const name = r.addStack();
  name.size = new Size(78, 14);
  label(name, c.label, 11, C.text);
  name.addSpacer();
  r.addSpacer(6);
  addBar(r, width - 78 - 6 - 6 - 74, 6, c.pct, colorOf(c.status));
  r.addSpacer(6);
  const val = r.addStack();
  val.size = new Size(74, 14);
  val.addSpacer();
  label(val, c.budget > 0 ? `${compact(c.spent)}/${compact(c.budget)}` : compact(c.spent), 10, c.status === "ok" ? C.sub : colorOf(c.status), c.status !== "ok");
  w.addSpacer(5);
}

function goalRow(w, g, width) {
  const r = w.addStack();
  r.centerAlignContent();
  const name = r.addStack();
  name.size = new Size(78, 14);
  label(name, `${g.emoji || "🎯"} ${g.name || "목표"}`, 11, C.text);
  name.addSpacer();
  r.addSpacer(6);
  addBar(r, width - 78 - 6 - 6 - 74, 6, g.pct, C.green);
  r.addSpacer(6);
  const val = r.addStack();
  val.size = new Size(74, 14);
  val.addSpacer();
  label(val, `${Math.floor(g.pct)}% · ${compact(num(g.saved))}`, 10, C.sub);
  w.addSpacer(5);
}

function recentRow(w, t, s) {
  const r = w.addStack();
  r.centerAlignContent();
  const d = String(t.date || "").slice(5).replace("-", "/");
  label(r, d, 10, C.sub);
  r.addSpacer(6);
  const who = spenderOf(t.spender);
  label(r, `${t.memo || t.items || s.catNames[s.norm(t.category)]}`, 11, C.text);
  r.addSpacer(4);
  label(r, who, 10, C.sub);
  r.addSpacer();
  label(r, num(t.amount) < 0 ? `환불 ${compact(-num(t.amount))}` : compact(num(t.amount)), 11, num(t.amount) < 0 ? C.green : C.text, true);
  w.addSpacer(4);
}

function footer(w, s) {
  const foot = w.addStack();
  foot.addSpacer();
  const df = new DateFormatter();
  df.dateFormat = "HH:mm";
  label(foot, `${df.string(new Date(s.at))} 업데이트`, 9, C.sub);
}

function newWidget() {
  const w = new ListWidget();
  w.backgroundColor = C.bg;
  w.url = APP_URL;
  w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000);
  return w;
}

/**
 * 이 아이폰에서 위젯의 실제 가로 크기(pt). 아이폰마다 달라서 화면 크기로 찾아요
 * (막대·칸 너비를 고정값으로 두면 큰 아이폰에서 오른쪽이 비어 왼쪽으로 치우쳐 보여요)
 */
function widgetWidth(family) {
  const sz = Device.screenSize();
  const w = Math.round(Math.min(sz.width, sz.height));
  const h = Math.round(Math.max(sz.width, sz.height));
  const table = { // 화면 가로: [2×2, 4×2·4×4]
    440: [170, 364], 430: [170, 364], 428: [170, 364], 402: [162, 344],
    393: [158, 338], 390: [158, 338], 360: [155, 329], 320: [141, 292],
    414: h >= 896 ? [169, 360] : [159, 348],
    375: h >= 812 ? [155, 329] : [148, 321]
  };
  const [small, wide] = table[w] || [Math.round(w * 0.405), Math.round(w * 0.865)];
  return family === "small" ? small : wide;
}

// 2×2 (작은 사이즈)
function small(s, mode) {
  const w = newWidget();
  w.setPadding(14, 14, 12, 14);
  if (mode === "무지출") {
    label(w, `🌱 무지출 · ${s.m}월 ${s.ns.count}일`, 11, C.sub, true);
    w.addSpacer(6);
    const st = STAGES[Math.min(Math.max(s.ns.streak, 1), STAGES.length) - 1];
    label(w, s.ns.spentToday ? "💸" : st[0], 34, C.text);
    w.addSpacer(2);
    label(w, s.ns.spentToday ? "오늘은 지출 있음" : `${s.ns.streak}일 연속`, 17, s.ns.spentToday ? C.sub : C.green, true);
    w.addSpacer();
    bestLine(w, s.ns);
    return w;
  }
  if (mode === "오늘") {
    label(w, `☀️ 오늘 ${s.me}`, 11, C.sub, true);
    w.addSpacer(4);
    label(w, krw(s.myToday), 22, s.myToday > 0 ? C.text : C.green, true);
    w.addSpacer(2);
    label(w, s.myToday > 0 ? `${s.todayList.filter((t) => spenderOf(t.spender) === s.me).length}건` : "아직 무지출 🌱", 11, C.sub);
    w.addSpacer();
    const row = w.addStack();
    stat(row, "우리 오늘", compact(s.todaySpent));
    row.addSpacer();
    stat(row, "하루 가능", compact(s.perDay), s.perDay > 0 ? C.green : C.red);
    return w;
  }
  label(w, `💰 ${s.m}월 예산 · ${s.daysLeft}일 남음`, 11, C.sub, true);
  w.addSpacer(3);
  const over = s.remaining < 0;
  label(w, over ? `${krw(-s.remaining)} 초과` : `${krw(s.remaining)} 남음`, 18, over ? C.red : C.text, true);
  w.addSpacer(4);
  const inner = widgetWidth("small") - 28; // 좌우 여백 14씩
  addBar(w, inner, 6, s.pct, colorOf(s.status), s.elapsedPct);
  w.addSpacer(6);
  // 2×2 숫자: 이번 주 쓴 돈 · 이번 달 사용량 / 오늘 쓴 돈 · 연속 무지출
  const r1 = w.addStack();
  // 오른쪽 칸은 오른쪽 끝에 붙이고(너비 60) 글자는 왼쪽 정렬 → 두 줄 시작선이 맞고 좌우 균형도 맞아요
  const Rw = 68, L = inner - Rw - 4; // "이번 달 사용량"이 한 줄에 들어가게 68
  stat(r1, "이번 주 지출", compact(s.weekSpent), C.text, L);
  r1.addSpacer();
  stat(r1, "이번 달 사용량", compact(s.spent), s.remaining < 0 ? C.red : C.text, Rw);
  w.addSpacer(4);
  const r2 = w.addStack();
  stat(r2, "오늘 지출", compact(s.todaySpent), C.text, L);
  r2.addSpacer();
  stat(r2, "무지출", `${s.ns.streak}일 ${stageEmoji(s.ns.streak)}`, s.ns.streak > 0 ? C.green : C.sub, Rw);
  return w;
}

// 4×2 (중간 사이즈, Parameter로 모드 선택)
function medium(s, mode) {
  const w = newWidget();
  w.setPadding(14, 16, 12, 16);
  const W = widgetWidth("medium") - 32;
  if (mode === "오늘") {
    header(w, s, `☀️ 오늘 지출`);
    w.addSpacer(4);
    const top = w.addStack();
    top.bottomAlignContent();
    label(top, `${s.me} ${krw(s.myToday)}`, 20, s.myToday > 0 ? C.text : C.green, true);
    top.addSpacer();
    label(top, `우리 ${krw(s.todaySpent)}`, 12, C.sub, true);
    w.addSpacer(8);
    s.todayList.slice(0, 3).forEach((t) => todayRow(w, t, s));
    if (!s.todayList.length) label(w, "오늘은 아직 기록이 없어요. 이대로 무지출 🌱", 11, C.sub);
  } else if (mode === "무지출") {
    header(w, s, `🌱 무지출 챌린지 · ${s.m}월 ${s.ns.count}일`);
    w.addSpacer(6);
    label(w, s.ns.msg, 13, C.text, true);
    w.addSpacer(8);
    stagesRow(w, s.ns.streak, 18);
    w.addSpacer(8);
    const b = w.addStack();
    b.centerAlignContent();
    label(b, `오늘 ${s.me} ${compact(s.myToday)} · 우리 ${compact(s.todaySpent)}`, 10, C.sub);
    b.addSpacer();
    const bw = b.addStack();
    bestLine(bw, s.ns);
  } else if (mode === "항목") {
    header(w, s, `📊 ${s.m}월 항목별 예산`);
    w.addSpacer(8);
    s.catRows.slice(0, 4).forEach((c) => catRow(w, c, W));
    if (!s.catRows.length) label(w, "이번 달 예산·기록이 없어요", 11, C.sub);
  } else if (mode === "목표") {
    header(w, s, "🎯 저축 목표");
    w.addSpacer(8);
    s.goalRows.slice(0, 4).forEach((g) => goalRow(w, g, W));
    if (!s.goalRows.length) label(w, "아직 저축 목표가 없어요", 11, C.sub);
  } else if (mode === "최근") {
    header(w, s, `🧾 최근 기록 · 오늘 ${compact(s.todaySpent)}`);
    w.addSpacer(8);
    s.recent.forEach((t) => recentRow(w, t, s));
    if (!s.recent.length) label(w, "이번 달 기록이 없어요", 11, C.sub);
  } else {
    header(w, s);
    w.addSpacer(4);
    hero(w, s, W);
    w.addSpacer(8);
    statsRow(w, s);
  }
  w.addSpacer();
  footer(w, s);
  return w;
}

// 4×4 (큰 사이즈) = 전체 대시보드
function large(s) {
  // 높이가 꽉 차서 업데이트 시각은 생략해요
  const w = newWidget();
  w.setPadding(16, 16, 12, 16);
  const W = widgetWidth("large") - 32;
  header(w, s);
  w.addSpacer(4);
  hero(w, s, W);
  w.addSpacer(8);
  statsRow(w, s);
  w.addSpacer(6);
  peopleRow(w, s);

  w.addSpacer(8);
  const nsHead = w.addStack();
  nsHead.centerAlignContent();
  label(nsHead, `무지출 챌린지 · ${s.m}월 ${s.ns.count}일`, 11, C.sub, true);
  nsHead.addSpacer();
  bestLine(nsHead, s.ns);
  w.addSpacer(4);
  stagesRow(w, s.ns.streak, 14);

  w.addSpacer(8);
  sectionTitle(w, "항목별 예산", "초과·빠름 먼저");
  s.catRows.slice(0, s.goalRows.length ? 3 : 4).forEach((c) => catRow(w, c, W));

  if (s.goalRows.length) {
    w.addSpacer(4);
    sectionTitle(w, "저축 목표");
    s.goalRows.slice(0, 2).forEach((g) => goalRow(w, g, W));
  }

  // 높이가 모자라서 저축 목표가 없을 때만 최근 기록을 보여줘요
  if (s.recent.length && !s.goalRows.length) {
    w.addSpacer(4);
    sectionTitle(w, "최근 기록");
    s.recent.slice(0, 2).forEach((t) => recentRow(w, t, s));
  }
  w.addSpacer();
  return w;
}

function errorWidget(msg) {
  const w = newWidget();
  w.refreshAfterDate = new Date(Date.now() + 30 * 60 * 1000);
  label(w, "💰 가계부 위젯", 12, C.sub, true);
  w.addSpacer(6);
  const t = w.addText(msg);
  t.font = Font.systemFont(11);
  t.textColor = C.red;
  return w;
}

// ── 실행 ──
async function main() {
  let family = config.widgetFamily || "medium";
  let mode = String(args.widgetParameter || "").trim();

  if (config.runsInApp) {
    const hasLogin = Keychain.contains(KC_EMAIL) && Keychain.contains(KC_PW);
    if (!hasLogin && !(await askLogin())) return;
    const a = new Alert();
    a.title = "가계부 위젯 미리보기";
    // 이름 = 크기(앱 아이콘 칸) · 보기 모드 · [Parameter에 적을 말]
    const opts = [
      ["2×2 · 요약  [비워두기]", "small", ""], ["2×2 · 오늘  [오늘]", "small", "오늘"], ["2×2 · 무지출  [무지출]", "small", "무지출"],
      ["4×2 · 요약  [비워두기]", "medium", ""], ["4×2 · 오늘  [오늘]", "medium", "오늘"], ["4×2 · 무지출  [무지출]", "medium", "무지출"],
      ["4×2 · 항목별 예산  [항목]", "medium", "항목"], ["4×2 · 저축 목표  [목표]", "medium", "목표"], ["4×2 · 최근 기록  [최근]", "medium", "최근"],
      ["4×4 · 전체 대시보드", "large", ""]
    ];
    opts.forEach((o) => a.addAction(o[0]));
    a.addAction("로그인 다시 하기");
    a.addCancelAction("닫기");
    const pick = await a.presentSheet();
    if (pick === -1) return;
    if (pick === opts.length) { await askLogin(); return; }
    [, family, mode] = opts[pick];
  }

  let widget;
  try {
    if (!Keychain.contains(KC_EMAIL)) throw new Error("Scriptable 앱에서 이 스크립트를 한 번 실행해서 로그인해 주세요.");
    const now = new Date();
    const data = await loadData(now, config.runsInApp);
    const s = { ...summarize(summaryInput(data), now), at: data.at };
    widget = family === "large" || family === "extraLarge" ? large(s) : family === "small" ? small(s, mode) : medium(s, mode);
  } catch (e) {
    widget = errorWidget(String(e.message || e));
  }

  if (config.runsInWidget) Script.setWidget(widget);
  else if (family === "large") await widget.presentLarge();
  else if (family === "small") await widget.presentSmall();
  else await widget.presentMedium();
}

await main();
Script.complete();
