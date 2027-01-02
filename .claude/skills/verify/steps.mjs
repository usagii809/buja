// verify.mjs가 눌러보는 순서 · 넣어두는 가짜 내역
// - 단계마다 새 브라우저 + 새 가짜 장부로 시작해요 (앞 단계가 깨져도 뒤 단계는 제대로 확인되게)
// - 화면 이름 · 버튼 이름이 바뀌면 여기도 같이 고쳐요. 새 화면을 만들면 단계를 하나 더해요
// - 실제 내역 · 금액 · 이메일은 여기에 적지 않아요 (레포가 공개예요). 가짜 내역은 이름이 다 "점검 …"이에요

/** 가짜 장부의 문서 경로 앞부분 (src/data/db.ts의 BASE와 같게) */
export const BASE = "ledgers/shared_household/";
/** 확인할 때의 시계: 늘 2027년 1월 15일 금요일 15:01 (한국). 그래야 전 · 후 화면이 같은 시각이에요 */
export const NOW = new Date("2027-01-15T15:01:00+09:00");

const at = (day, hm = "12:00") => new Date(`${day}T${hm}:00+09:00`).getTime();
const tx = (id, date, category, amount, memo, spender, more = {}) =>
  [`transactions/${id}`, { date, yearMonth: date.slice(0, 7), category, amount, memo, spender, createdBy: spender === "경은" ? "u2" : "u1", createdAt: at(date), ...more }];
// 지출 예산 합계 125만 · 고정 120만
const BUDGET = { income: 5_000_000, fixedLoan: 1_000_000, fixedMaintenance: 200_000, foodIngredients: 500_000, foodDining: 300_000, foodCafe: 100_000, livingTransport: 100_000, livingOther: 200_000, essentialConsumables: 50_000, v29: true };

/** 가짜 장부. u1 = 태형(이 폰) · u2 = 경은 */
const DATA = Object.fromEntries([
  ["profiles/u1", { name: "태형", prefs: { theme: "light" } }],
  ["profiles/u2", { name: "경은", prefs: { theme: "light", trendMonths: 6 } }],
  ["config/defaultBudget", BUDGET],
  ["months/2026-12", BUDGET],
  ["months/2027-01", BUDGET],
  // 1월 변동지출 113,500원 = 12,000 + 18,000 + 23,000 + 54,000 + 6,500 (회사 돈 · 상품권 · 정기 결제 빼고)
  tx("a1", "2027-01-15", "livingTransport", 12_000, "점검 택시", "태형"),
  tx("w1", "2027-01-15", "essentialConsumables", 18_000, "점검 약국", "경은"),
  tx("a2", "2027-01-14", "foodDining", 23_000, "점검 식당", "태형", { card: "c1" }),
  tx("a3", "2027-01-14", "foodIngredients", 54_000, "점검 마트", "공동", { items: "우유 · 계란" }),
  tx("w2", "2027-01-13", "foodCafe", 6_500, "점검 카페", "경은", { card: "c2" }),
  tx("a4", "2027-01-12", "foodDining", 40_000, "점검 회식", "태형", { company: true }),
  tx("w3", "2027-01-11", "livingOther", 10_000, "점검 선물", "경은", { gift: true }),
  tx("rec_r1_2027-01", "2027-01-05", "livingTelecom", 55_000, "점검 휴대폰", "공동", { auto: true, recurringId: "r1" }),
  // 12월 변동지출 400,000원 → 아낀 돈 850,000원
  tx("d1", "2026-12-03", "foodIngredients", 210_000, "점검 마트", "공동"),
  tx("d2", "2026-12-10", "foodDining", 90_000, "점검 식당", "태형"),
  tx("d3", "2026-12-18", "foodCafe", 32_000, "점검 카페", "경은"),
  tx("d4", "2026-12-24", "livingOther", 68_000, "점검 서점", "경은"),
  tx("rec_r1_2026-12", "2026-12-05", "livingTelecom", 55_000, "점검 휴대폰", "공동", { auto: true, recurringId: "r1" }),
  tx("n1", "2026-11-08", "foodIngredients", 180_000, "점검 마트", "공동"),
  tx("n2", "2026-11-20", "foodDining", 120_000, "점검 식당", "경은"),
  tx("o1", "2026-05-09", "essentialClothing", 77_000, "점검 옛날 옷", "경은"), // 실시간으로 안 받는 오래된 달
  ["recurring/r1", { memo: "점검 휴대폰", amount: 55_000, day: 5, category: "livingTelecom", spender: "공동", postedMonths: ["2026-11", "2026-12", "2027-01"], createdAt: at("2026-11-01") }],
  ["recurring/r2", { memo: "점검 구독", amount: 10_000, day: 20, category: "livingOther", spender: "경은", postedMonths: ["2026-12"], createdAt: at("2026-12-01") }],
  ["goals/g1", { name: "점검 여행", emoji: "🏝️", target: 1_000_000, saved: 400_000, history: [{ at: at("2026-12-01"), amount: 400_000, by: "u2" }], createdAt: at("2026-11-01"), createdBy: "u1" }],
  ["cards/c1", { name: "점검 카드", owner: "태형", fee: 0, feeMonth: 0, feeDay: 0, monthlyGoal: 300_000, yearlyGoal: 0, createdAt: 1 }],
  ["cards/c2", { name: "점검 경은 카드", owner: "경은", fee: 0, feeMonth: 0, feeDay: 0, monthlyGoal: 0, yearlyGoal: 0, createdAt: 2 }],
  ["inflows/i1", { date: "2027-01-10", yearMonth: "2027-01", amount: 300_000, who: "경은", memo: "점검 보너스", createdBy: "u2", createdAt: at("2027-01-10") }],
  ["lottery/2027-01-10_u1", { uid: "u1", name: "태형", date: "2027-01-10", symbols: ["🐷", "🐷", "🐷"], tier: "prize", rank: 3, prize: "🧽 설거지 면제권", revealed: true, createdAt: at("2027-01-10"), revealedAt: at("2027-01-10") }],
  ["lottery/2027-01-09_u2", { uid: "u2", name: "경은", date: "2027-01-09", symbols: ["💎", "💎", "💎"], tier: "prize", rank: 2, prize: "💆 어깨 안마 10분 이용권", revealed: true, createdAt: at("2027-01-09"), revealedAt: at("2027-01-09") }]
]);

/**
 * 앱을 열기 전에 넣어둘 장부 [[경로, 문서], …]
 * me: "경은"이면 경은 폰인 척 (가짜 로그인은 늘 u1이라 두 사람 번호를 바꿔요) · state: 장부를 단계에 맞게 고치는 함수
 */
export function seed({ me = "태형", state } = {}) {
  const base = structuredClone(DATA);
  const docs = JSON.stringify(Object.entries(state ? state(base) ?? base : base).map(([k, v]) => [BASE + k, v]));
  return JSON.parse(me === "경은" ? docs.replace(/\bu([12])\b|_u([12])(?=")/g, (m, a, b) => m.replace(/[12]/, (a ?? b) === "1" ? "2" : "1")) : docs);
}

const row = (t, name) => t.cur.locator(".tx-row", { hasText: name });
/** 내역 한 줄 열기: 앞 창이 다 닫힌 뒤 그 줄을 가운데로 (닫히는 중에 누르면 뒤 화면 자리가 그때그때 달라요) */
const openRow = async (t, name) => { await t.closed(); await t.bring(row(t, name)); await t.tap(row(t, name)); };
/** 금액 칸을 비우고 새로 쓰기 (누르면 커서가 맨 뒤로 가서, 지우지 않으면 이어 써져요) · 창은 그 칸이 가운데 오게 (사진이 늘 같은 자리) */
const money = async (t, box, text) => {
  await box.tap();
  await t.page.waitForTimeout(80);
  await t.page.keyboard.press("ControlOrMeta+A");
  await t.page.keyboard.type(String(text));
  await t.bring(box);
};
/** ＋ 지출 기록 창을 열고 적기 (저장은 안 눌러요) */
const write = async (t, { cat, memo, amount, who }) => {
  await t.tap("지출 기록");
  await t.sheet.waitFor();
  await t.sheet.locator(`[data-cat="${cat}"]`).tap();
  await t.sheet.getByLabel("어디서 썼나요?").fill(memo);
  await money(t, t.sheet.getByLabel("얼마 썼나요?"), amount);
  if (who) await t.sheet.getByRole("button", { name: who, exact: true }).tap();
};
/** 새로 생긴 지출 기록 (가짜 DB가 붙이는 이름은 auto1, auto2 …) */
const NEW = /^transactions\/auto\d+$/;
const added = (d) => Object.entries(d.transactions).filter(([id]) => /^auto\d+$/.test(id)).map(([, x]) => x);
/** 적은 칸이 모두 그 값인지 */
const same = (x, want) => (x && Object.entries(want).every(([k, v]) => JSON.stringify(x[k]) === JSON.stringify(v)) ? true : x ?? "기록이 없어요");
/** 원래 가짜 내역에서 patch만 바뀌고 나머지 칸은 전부 그대로인지 (빈 값은 없는 것과 같게 · updatedAt은 빼고) */
const only = (x, path, patch = {}) => {
  const tidy = (d) => JSON.stringify(Object.entries(d).filter(([k, v]) => k !== "updatedAt" && v !== "" && v !== false && v !== undefined).sort(([a], [b]) => a.localeCompare(b)));
  return x && tidy(x) === tidy({ ...DATA[path], ...patch }) ? true : x ?? "기록이 없어요";
};
const HOME = { spent: ".allowance", savings: ".savings-line" };
const summary = (t, want) => t.text("내역 합계", t.cur.locator(".list-summary"), want);

/** 🏢 점검 휴대폰: 요금 97,480원 중 회사 70,000원 */
const companyHelp = (d) => { Object.assign(d["recurring/r1"], { amount: 27480, companyPaid: 70000, spender: "태형", card: "c1" }); Object.assign(d["transactions/rec_r1_2027-01"], { amount: 27480, companyPaid: 70000, spender: "태형", card: "c1" }); };

/**
 * 단계 하나 = { name, run(t) }. t에 있는 것은 verify.mjs runStep
 * changes: 이 단계에서 바뀌어도 되는 문서 (경로 그대로 또는 정규식). 적지 않은 문서가 하나라도 바뀌면 실패예요 → 경은 기록을 잘못 건드리는 걸 잡아요
 * me: "경은" = 경은 폰 · state = 가짜 장부 바꾸기 (seed 위 설명) · now = 다른 날짜의 시계 · search = 여는 주소 뒤
 * closed: true = 앱을 직접 열기 · real: true = 진짜 빌드 (로그인 화면까지만. 여기선 아무것도 적거나 누르지 않아요)
 */
export const STEPS = [
  {
    name: "진짜 빌드 열기",
    real: true,
    run: async (t) => {
      await t.page.getByLabel("비밀번호").waitFor();
      await t.shot("로그인 화면");
    }
  },
  {
    name: "로그인",
    search: "?login=1",
    run: async (t) => {
      await t.page.getByLabel("이메일 아이디").fill("verify@example.com");
      await t.page.getByLabel("비밀번호").fill("fake");
      await t.tap("로그인");
      await t.see("이메일이나 비밀번호가 맞지 않아요.");
      await t.shot("틀렸을 때");
    }
  },
  {
    name: "홈",
    run: async (t) => {
      // (125만 + 부가 수입 30만) ÷ 31일 = 하루 50,000원 · 오늘 12,000 + 18,000
      await t.text("하루 예산", t.cur.locator(HOME.spent), "50,000원 오늘 30,000원 썼어요› 20,000원 덜 썼어요");
      // 530만 − 155만 − 고정 126만 5천
      await t.text("예상 저축액", t.cur.locator(HOME.savings), "2,485,000원");
      await t.text("태형 카드 실적", t.cur.locator(".card-tile", { hasText: "점검 카드" }), "23,000원 › 1월 목표 · 30만 277,000원 남음");
      await t.shot("첫 화면");
      await t.shot("이번 달", { full: true });
      await t.tap(t.cur.getByRole("button", { name: "이번 달", exact: true }));
      await t.text("이번 달 예산", t.cur.locator(HOME.spent), /1,550,000원.*113,500원 썼어요/);
      await t.tap(t.cur.locator(HOME.spent).getByRole("button", { name: /쓴 내역 보기/ }).or(t.cur.getByRole("button", { name: /지출 쓴 내역 보기/ })).first());
      await t.text("누르면 나오는 내역 합계", t.sheet.locator(".tx-list-summary"), "113,500원");
      await t.shot("쓴 내역 창");
      await t.tap("닫기");
      await t.closed();
      await t.tap("이전 달");
      await t.text("지난달", t.cur.locator("h1"), "2026년 12월");
      await t.see("3,345,000원", t.cur);
      await t.page.waitForTimeout(400);
      await t.shot("지난달", { full: true });
      await t.tap("다음 달");
      await t.page.waitForTimeout(400);
      await t.tap("다음 달");
      await t.text("다음 달", t.cur.locator("h1"), "2027년 2월");
      await t.page.waitForTimeout(400);
      await t.shot("다음 달");
    }
  },
  {
    name: "지출 기록",
    changes: [NEW],
    run: async (t) => {
      await t.tab("내역");
      await t.tap("지출 기록");
      await t.sheet.waitFor();
      await t.shot("빈 창");
      await t.sheet.locator('[data-cat="foodCafe"]').tap();
      await t.sheet.getByLabel("어디서 썼나요?").fill("점검 빵집");
      await t.sheet.getByLabel("무엇을 샀나요?").fill("식빵");
      await money(t, t.sheet.getByLabel("얼마 썼나요?"), "12000+3000");
      await t.sheet.getByRole("button", { name: "태형", exact: true }).tap();
      await t.sheet.locator(".card-picker button", { hasText: "점검 카드" }).tap();
      await t.bring(t.sheet.getByLabel("얼마 썼나요?"));
      await t.shot("다 적은 모습");
      await t.tap("기록하기");
      await t.closed();
      await t.saved("15,000원 카페 · 태형 · 점검 카드로 한 건", (d) => {
        const l = added(d);
        return l.length === 1 ? same(l[0], { amount: 15_000, category: "foodCafe", spender: "태형", memo: "점검 빵집", items: "식빵", date: "2027-01-15", yearMonth: "2027-01", card: "c1", createdBy: "u1", company: false, gift: false }) : l;
      });
      const pushes = await t.pushes();
      t.ok(pushes.length === 1 && pushes[0].title === "💳 태형 님이 점검 빵집에서 15,000원 썼어요", `상대 알림이 한 번 · 맞는 문구여야 해요: ${JSON.stringify(pushes)}`);
      await summary(t, "지출 9건 · 183,500원");
      await t.text("전체 지출", t.cur.locator(".list-total"), "1,443,500원");
      await t.shot("저장한 뒤 내역");
      await t.tab("홈");
      await t.text("카드 실적", t.cur.locator(".card-tile", { hasText: "점검 카드" }), "38,000원 › 1월 목표 · 30만");
      // 껐다 켜도 그대로여야 해요
      await t.reopen();
      await t.text("오늘 쓴 돈", t.cur.locator(HOME.spent), "오늘 45,000원 썼어요");
    }
  },
  {
    // 서버는 안 부르고 __receiptReply로 답해요 (features/receipt/read.ts). 채우기만 하고 저장은 눌러야 해요
    name: "영수증으로 채우기",
    changes: [NEW],
    run: async (t) => {
      await t.tab("내역");
      await t.tap("지출 기록");
      await t.sheet.waitFor();
      await t.page.evaluate(() => { window.__receiptReply = { readable: true, canceled: false, date: "2027-01-14", place: "점검횟집", items: "모둠회 포장", total: 28000, category: "foodDining", issuer: "모름" }; });
      await t.sheet.locator(".receipt-input").setInputFiles({ name: "r.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC", "base64") });
      await t.see("영수증 내용을 채웠어요", t.page);
      await t.shot("채운 모습");
      await t.saved("아직 저장 전", (d) => added(d).length === 0);
      await t.tap("기록하기");
      await t.closed();
      await t.saved("28,000원 외식 · 1월 14일로 한 건", (d) => {
        const l = added(d);
        return l.length === 1 ? same(l[0], { amount: 28_000, category: "foodDining", memo: "점검횟집", items: "모둠회 포장", date: "2027-01-14", yearMonth: "2027-01" }) : l;
      });
    }
  },
  {
    name: "같은 지출 두 번",
    changes: [NEW],
    run: async (t) => {
      // 경은이 오늘 이미 적은 18,000원을 태형이 또 적으면 물어봐요
      await write(t, { cat: "essentialConsumables", memo: "점검 약국", amount: 18_000, who: "공동" });
      await t.tap("기록하기");
      await t.ask(["같은 지출이 이미 있어요", "경은 님이", "점검 약국 18,000원"]);
      await t.bring(t.sheet.getByLabel("얼마 썼나요?"));
      await t.shot("물어보는 창");
      await t.ask([], "취소");
      await t.saved("취소하면 안 적혀요", (d) => added(d).length === 0);
      await t.tap("기록하기");
      await t.ask("같은 지출이 이미 있어요", "그래도 추가");
      await t.closed();
      await t.saved("그래도 추가하면 한 건만", (d) => (added(d).length === 1 ? same(added(d)[0], { amount: 18_000, spender: "공동" }) : added(d)));
    }
  },
  {
    name: "기록 수정 · 삭제",
    changes: ["transactions/a2"],
    run: async (t) => {
      await t.tab("내역");
      const open = async () => { await openRow(t, "점검 식당"); await t.see("기록 수정", t.sheet); };
      await open();
      await money(t, t.sheet.getByLabel("얼마 썼나요?"), 25_000);
      await t.tap("수정하기");
      await t.ask(["이렇게 수정할까요?", "금액 23,000원 → 25,000원"]);
      await t.shot("수정 확인 창");
      await t.ask([], "취소");
      await t.saved("취소하면 그대로", (d) => d.transactions.a2.amount === 23_000 && !d.transactions.a2.updatedAt);
      await t.tap("수정하기");
      await t.ask("23,000원 → 25,000원", "수정하기");
      await t.closed();
      await t.saved("금액만 바뀌고 나머지는 그대로", (d) => only(d.transactions.a2, "transactions/a2", { amount: 25_000 }));
      await t.saved("위젯이 알아보는 고친 시각", (d) => d.transactions.a2.updatedAt > 0);
      await summary(t, "지출 8건 · 170,500원");
      await open();
      await t.tap("지우기");
      await t.ask("이 기록을 지울까요?", "취소");
      await t.saved("지우기도 취소하면 그대로", (d) => !!d.transactions.a2);
      await t.bring(t.sheet.getByLabel("어디서 썼나요?"));
      await t.tap("지우기");
      await t.ask("이 기록을 지울까요?");
      await t.shot("삭제 확인 창");
      await t.ask([], "지우기");
      await t.closed();
      await t.saved("그 기록만 없어짐", (d) => !("a2" in d.transactions));
      await summary(t, "지출 7건 · 145,500원");
      await t.tap("되돌리기");
      await t.saved("되돌리면 똑같이", (d) => only(d.transactions.a2, "transactions/a2", { amount: 25_000 }));
      await summary(t, "지출 8건 · 170,500원");
    }
  },
  {
    name: "상대 기록 고치기",
    changes: ["transactions/w2"],
    run: async (t) => {
      // 경은이 적은 걸 태형이 고쳐도 경은 것으로 남아야 해요
      await t.tab("내역");
      await openRow(t, "점검 카페");
      await t.see("기록 수정", t.sheet);
      await t.sheet.getByLabel("무엇을 샀나요?").fill("케이크");
      await t.bring(t.sheet.getByLabel("무엇을 샀나요?"));
      await t.shot("경은 기록을 연 모습");
      await t.tap("수정하기");
      await t.ask(["품목 없음 → 케이크"], "수정하기");
      await t.closed();
      await t.saved("품목만 바뀌고 경은 기록 그대로", (d) => only(d.transactions.w2, "transactions/w2", { items: "케이크" }));
    }
  },
  {
    name: "나눠 적기",
    changes: [NEW],
    run: async (t) => {
      await write(t, { cat: "foodIngredients", memo: "점검 큰 마트", amount: 50_000, who: "공동" });
      await t.sheet.locator(".split-open").tap();
      await t.sheet.getByLabel("나눌 항목 1").selectOption("livingOther");
      await money(t, t.sheet.getByLabel("나눌 금액 1"), 20_000);
      await t.text("나머지", t.sheet.locator(".split-rest"), "30,000원");
      await t.bring(t.sheet.locator(".split-box"));
      await t.shot("나눈 모습");
      await t.tap("기록하기");
      await t.closed();
      await t.saved("30,000 + 20,000 두 건 · 같은 묶음", (d) => {
        const l = added(d).map((x) => [x.category, x.amount]).sort();
        const ids = new Set(added(d).map((x) => x.splitId));
        return JSON.stringify(l) === '[["foodIngredients",30000],["livingOther",20000]]' && ids.size === 1 && !ids.has(undefined) ? true : l;
      });
      t.ok((await t.pushes()).length === 1, "상대 알림은 한 번만 가야 해요");
      await t.tab("내역");
      await summary(t, "지출 10건 · 218,500원");
    }
  },
  {
    name: "환불",
    changes: [/^transactions\/rf\w+$/, NEW],
    run: async (t) => {
      const refund = (d) => Object.entries(d.transactions).filter(([id]) => id.startsWith("rf")).map(([, x]) => x);
      await t.tab("내역");
      await openRow(t, "점검 마트");
      await t.bring(t.sheet.locator(".refund-btn"));
      await t.tap(t.sheet.locator(".refund-btn"));
      await t.ask("이 결제를 환불할까요?");
      await t.shot("환불 확인 창");
      await t.ask([], "전액 54,000원 환불");
      await t.closed();
      await t.saved("원래 결제에 연결된 −54,000원 한 건", (d) => (refund(d).length === 1 ? same(refund(d)[0], { amount: -54_000, refundOf: "a3", category: "foodIngredients", spender: "공동", date: "2027-01-15" }) : refund(d)));
      await summary(t, "지출 9건 · 114,500원");
      await t.see("전액 환불됨", t.cur);
      await t.shot("환불한 뒤 내역");
      await openRow(t, "전액 환불됨");
      await t.tap("환불 취소");
      await t.ask(["환불을 취소할까요?", "01/15 환불 54,000원"], "환불 취소");
      await t.saved("환불 기록만 없어짐", (d) => refund(d).length === 0 && only(d.transactions.a3, "transactions/a3"));
      await summary(t, "지출 8건 · 168,500원");
      // 카드로 낸 결제를 일부만 환불하면 카드 실적에서도 그만큼 빠져요
      await openRow(t, "점검 식당");
      await t.tap(t.sheet.locator(".refund-btn"));
      await t.ask("이 결제를 환불할까요?", "일부만 환불");
      await money(t, t.sheet.getByLabel("얼마 돌려받았나요?"), 3_000);
      await t.shot("일부만 환불하는 창");
      await t.tap("환불 기록하기");
      await t.closed();
      await t.saved("−3,000원이 그 결제에 연결", (d) => (added(d).length === 1 ? same(added(d)[0], { amount: -3_000, refundOf: "a2", card: "c1", category: "foodDining" }) : added(d)));
      await t.tab("홈");
      await t.text("카드 실적", t.cur.locator(".card-tile", { hasText: "점검 카드" }), "20,000원 › 1월 목표 · 30만 280,000원 남음");
    }
  },
  {
    name: "회사 돈 · 자기계발비",
    changes: [NEW],
    run: async (t) => {
      await t.tab("내역");
      await write(t, { cat: "foodDining", memo: "점검 야근 밥", amount: 30_000, who: "태형" });
      await t.sheet.locator(".company-switch").tap();
      await t.tap("기록하기");
      await t.closed();
      await t.saved("회사 돈으로", (d) => same(added(d).find((x) => x.memo === "점검 야근 밥"), { amount: 30_000, company: true, gift: false }));
      await summary(t, "지출 9건 · 168,500원"); // 내 돈 합계는 그대로
      await write(t, { cat: "livingOther", memo: "점검 책", amount: 100_000, who: "태형" });
      await t.sheet.locator(".company-switch").tap();
      await t.sheet.locator(".support-switch").tap();
      await t.text("내 부담", t.sheet.locator(".support-line"), "내 부담 30,000원 · 회사 70,000원");
      await t.bring(t.sheet.locator(".support-switch"));
      await t.shot("자기계발비를 켠 모습");
      await t.tap("기록하기");
      await t.closed();
      await t.saved("내 부담 30%만 지출로 · 정가는 따로", (d) => same(added(d).find((x) => x.memo === "점검 책"), { amount: 30_000, fullPrice: 100_000, company: false }));
      await summary(t, "지출 10건 · 198,500원");
      await t.tap(t.cur.locator(".filter-chip", { hasText: "회사 돈" }));
      await summary(t, "2건 · 영업활동비 70,000원");
      await t.shot("회사 돈 필터");
      await t.tab("홈");
      await t.text("자기계발비 한도", t.cur.locator(".support-limit"), "70,000원 / 10만원");
      // 회사 지원은 한 달 10만원까지: 남은 3만만 회사가 내고 나머지 7만은 내 부담
      await write(t, { cat: "livingOther", memo: "점검 강의", amount: 100_000, who: "태형" });
      await t.sheet.locator(".company-switch").tap();
      await t.sheet.locator(".support-switch").tap();
      await t.text("한도를 넘으면 내 부담", t.sheet.locator(".support-line"), "내 부담 70,000원 · 회사 30,000원");
      await t.tap("기록하기");
      await t.ask("같은 지출이 이미 있어요", "그래도 추가"); // 같은 날 같은 10만원이라
      await t.closed();
      await t.saved("내 부담 70,000원으로", (d) => same(added(d).find((x) => x.memo === "점검 강의"), { amount: 70_000, fullPrice: 100_000 }));
      await t.text("한도를 다 씀", t.cur.locator(".support-limit"), "100,000원 / 10만원");
    }
  },
  {
    name: "부가 수입",
    changes: [/^inflows\/auto\d+$/],
    run: async (t) => {
      const mine = (d) => Object.entries(d.inflows).filter(([id]) => id !== "i1").map(([, x]) => x);
      await t.tap("지출 기록");
      await t.tap("부가 수입");
      await t.sheet.getByLabel("무슨 돈인가요?").fill("점검 성과급");
      await money(t, t.sheet.getByLabel("얼마 들어왔나요?"), 310_000);
      await t.sheet.getByRole("button", { name: "태형", exact: true }).tap();
      await t.shot("다 적은 모습");
      await t.tap("기록하기");
      await t.closed();
      await t.saved("태형 310,000원", (d) => (mine(d).length === 1 ? same(mine(d)[0], { amount: 310_000, who: "태형", memo: "점검 성과급", yearMonth: "2027-01" }) : mine(d)));
      // (125만 + 61만) ÷ 31 = 60,000원
      await t.text("하루 예산이 늘어요", t.cur.locator(HOME.spent), "60,000원");
      await t.text("예상 저축액은 그대로", t.cur.locator(HOME.savings), "2,485,000원");
      await t.tab("내역");
      await t.tap(t.cur.locator(".inflow-day-row", { hasText: "점검 성과급" }));
      await money(t, t.sheet.getByLabel("얼마 들어왔나요?"), 155_000);
      await t.tap("수정하기");
      await t.ask("310,000원 → 155,000원", "수정하기");
      await t.closed();
      await t.saved("고친 금액", (d) => same(mine(d)[0], { amount: 155_000, who: "태형" }));
      await t.tap(t.cur.locator(".inflow-day-row", { hasText: "점검 성과급" }));
      await t.tap("지우기");
      await t.ask("이 기록을 지울까요?", "지우기");
      await t.saved("그 기록만 없어짐", (d) => mine(d).length === 0 && !!d.inflows.i1);
    }
  },
  {
    name: "미리 적은 지출",
    // 앞날로 적은 기록은 '이번 달' 금액에 들어가니까 누르면 나오는 내역에도 있어야 해요 (v3.2.192)
    state: (d) => Object.assign(d, Object.fromEntries([tx("f1", "2027-01-22", "foodDining", 80_000, "점검 예약 식당", "공동")])),
    run: async (t) => {
      const open = () => t.tap(t.cur.getByRole("button", { name: /지출 쓴 내역 보기/ }));
      // 무지출 달력: 미리 적은 22일에도 금액 · 무지출 일수는 오늘까지만
      const day = (d) => t.cur.locator(".nospend-day").nth(d - 1);
      await t.text("22일 금액", day(22), "8만");
      t.ok((await day(23).innerText()).trim() === "23" && await day(23).isDisabled(), "기록 없는 앞날은 그대로 비어 있어야 해요");
      await t.see("1월 무지출 12일", t.cur); // 1~15일 중 쓴 날은 13 · 14 · 15일
      await t.bring(day(22));
      await t.shot("무지출 달력");
      await t.tap(day(22));
      await t.text("누르면 그날 내역", t.sheet.locator(".tx-list-summary"), "80,000원");
      await t.tap("닫기");
      await t.closed();
      await open();
      await t.text("하루는 오늘 것만", t.sheet.locator(".tx-list-summary"), "30,000원");
      await t.tap("닫기");
      await t.closed();
      await t.tap(t.cur.getByRole("button", { name: "이번 달", exact: true }));
      await t.text("이번 달 금액", t.cur.locator(HOME.spent), /193,500원 썼어요/); // 113,500 + 80,000
      await open();
      await t.text("내역 합계도 같아요", t.sheet.locator(".tx-list-summary"), "193,500원");
      await t.see("1월 1~22일", t.sheet);
      await t.see("점검 예약 식당", t.sheet);
      await t.shot("쓴 내역 창");
      await t.tap("닫기");
      await t.closed();
      await t.tab("분석", "흐름");
      await t.tap(t.cur.getByRole("button", { name: /1월 오늘까지/ }));
      // 지난달 비교는 오늘까지만 (v3.2.193): 113,500 − 12월 1~15일 300,000
      await t.text("흐름은 오늘까지", t.sheet.locator(".tx-list-summary"), "113,500원");
      await t.tap("닫기");
      await t.closed();
      await t.see("지난달 오늘보다 18만 6,500원 적게 썼어요", t.cur);
      await t.shot("흐름");
      await t.tab("분석", "예산");
      // 외식 23,000 ÷ 12월 1~15일 90,000 (금액엔 미리 적은 80,000도 그대로)
      const dining = t.cur.locator(".budget-row", { hasText: "외식" });
      await t.text("항목 비교도 오늘까지", dining.locator(".budget-mom"), "지난달 1~15일보다 74% 덜 썼어요");
      await t.text("항목 남은 돈은 그대로", dining, "197,000원 남음");
      await t.shot("항목별 예산");
    }
  },
  {
    name: "경조사비",
    // 2026년 12월까지는 따로 · 2027년 1월부터는 지출에 넣고 (v3.2.191) 쓴 만큼 그 달 예산도 늘어요 (v3.5.199)
    state: (d) => Object.assign(d, Object.fromEntries([
      tx("e1", "2027-01-15", "livingEvents", 200_000, "점검 결혼식", "공동"),
      tx("e2", "2027-01-06", "livingEvents", 70_000, "점검 돌잔치", "경은"),
      tx("e3", "2026-12-12", "livingEvents", 300_000, "점검 지난 결혼식", "공동")
    ])),
    run: async (t) => {
      // 오늘 12,000 + 18,000 + 경조사비 200,000 · 기준 50,000 + 200,000
      await t.text("오늘 지출 · 기준에 들어가요", t.cur.locator(HOME.spent), "경조사비 200,000원 포함 250,000원 오늘 230,000원 썼어요› 20,000원 덜 썼어요");
      await t.tap(t.cur.getByRole("button", { name: "이번 달", exact: true }));
      await t.text("이번 달 예산 · 지출에도", t.cur.locator(HOME.spent), /경조사비 270,000원 포함 ?1,820,000원.*383,500원 썼어요/); // 1,550,000 + 270,000 · 113,500 + 270,000
      t.ok(!(await t.cur.locator(".outside-allowance").count()), "1월엔 경조사비 줄이 따로 없어야 해요");
      await t.shot("1월 홈", { full: true });
      await t.tap(t.cur.getByRole("button", { name: /지출 쓴 내역 보기/ }));
      await t.text("누르면 나오는 내역 합계", t.sheet.locator(".tx-list-summary"), "383,500원");
      await t.see("점검 결혼식", t.sheet);
      await t.tap("닫기");
      await t.closed();
      await t.tap("계산 방법");
      await t.shot("1월 계산 방법");
      // 12월은 예전 그대로: 지출 400,000원 · 경조사비는 따로 한 줄
      await t.tap("이전 달");
      await t.text("12월 지출은 그대로", t.cur.locator(HOME.spent), /400,000원 썼어요/);
      await t.text("12월 경조사비는 따로", t.cur.locator(".outside-allowance"), "12월 경조사비 300,000원");
      await t.shot("12월 홈", { full: true });
      await t.tab("분석", "결산");
      await t.tap(t.cur.locator("#openBriefBtn"));
      await t.text("지난주 보고에도 들어가요", t.sheet.locator(".brief-total"), "70,000원");
      await t.see("경조사비", t.sheet);
      await t.shot("주간 보고서");
      await t.tap("닫기");
      await t.closed();
      await t.tap("다음 달");
      await t.tab("분석", "예산");
      const events = t.cur.locator(".budget-row", { hasText: "경조사비" });
      await t.text("항목별 예산도 쓴 만큼", events, "270,000원 / 270,000원");
      await t.bring(events);
      await t.shot("항목별 예산");
      await t.tap(t.cur.locator(".budget-edit"));
      await t.text("예산 설정 합계도 같은 숫자", t.sheet.locator("#variableTotal"), "1,520,000원"); // 1,250,000 + 270,000
      t.ok((await t.sheet.locator("#edit_livingEvents").getAttribute("placeholder")) === "지출 270,000", "빈 경조사비 칸에 쓴 돈이 회색으로 보여야 해요");
      t.ok((await t.sheet.locator("#edit_livingEvents").inputValue()) === "", "경조사비 칸에 저절로 늘어난 값이 들어가면 안 돼요 (저장돼 버려요)");
      await t.bring(t.sheet.locator("#edit_livingEvents"));
      await t.shot("예산 설정");
    }
  },
  {
    name: "경조사비 · 두 달에 걸친 주",
    now: "2027-01-04T09:00:00+09:00",
    state: (d) => Object.assign(d, Object.fromEntries([
      tx("e1", "2026-12-30", "livingEvents", 100_000, "점검 12월 결혼식", "공동"),
      tx("e2", "2027-01-02", "livingEvents", 50_000, "점검 1월 돌잔치", "경은")
    ])),
    run: async (t) => {
      await t.tab("분석", "결산");
      await t.tap(t.cur.locator("#openBriefBtn"));
      await t.text("1월 것만 지출에", t.sheet.locator(".brief-total"), "50,000원");
      await t.tap(t.sheet.locator(".brief-total"));
      await t.see("정기 결제 · 12월 경조사비 빼고", t.sheet);
      await t.see("점검 1월 돌잔치", t.sheet);
      await t.page.goBack();
      await t.sheet.locator(".brief-total").waitFor();
      const rows = t.sheet.locator(".brief-row");
      await t.text("12월 것은 따로", rows.last(), "100,000원");
      await t.shot("지난주 보고서");
      await t.tap(rows.last());
      await t.see("점검 12월 결혼식", t.sheet);
      t.ok(!(await t.sheet.getByText("점검 1월 돌잔치").count()), "따로 뺀 줄의 내역에 1월 기록이 나와요");
      await t.shot("따로 뺀 내역");
    }
  },
  {
    name: "내역",
    run: async (t) => {
      await t.tab("내역");
      await summary(t, "지출 8건 · 168,500원");
      await t.text("회사 돈 · 상품권은 따로", t.cur.locator(".list-extras"), "🏢 회사 돈 4만원 · 🎁 상품권 1만원 별도");
      // 113,500 + 고정 126만 5천 + 회사 돈 · 상품권 5만
      await t.text("전체 지출", t.cur.locator(".list-total"), "1,428,500원");
      await t.shot("전체", { full: true });
      await t.tap(t.cur.locator(".filter-chip", { hasText: "경은" }));
      await summary(t, "지출 3건 · 24,500원");
      t.ok(!(await row(t, "점검 택시").count()), "경은 필터에 태형 기록이 나와요");
      await t.shot("경은 필터");
      await t.tap(t.cur.locator(".filter-chip", { hasText: "경은" }));
      await t.tap("검색");
      await t.cur.getByPlaceholder("사용처, 품목으로 찾기").fill("우유");
      await summary(t, "지출 1건 · 54,000원");
      await t.shot("찾은 결과");
      await t.page.locator('[data-tab="home"]').tap();
      await t.tab("내역");
      await t.tap(t.cur.locator(".list-total"));
      await t.sheet.waitFor();
      await t.shot("전체 지출 창");
    }
  },
  {
    name: "분석",
    run: async (t) => {
      await t.tab("분석", "예산");
      await t.see("277,000원 남음", t.cur); // 외식 30만 − 23,000 (회사 돈은 빼고)
      await t.see("446,000원 남음", t.cur);
      await t.shot("예산", { full: true });
      await t.tab("분석", "비교");
      await t.see("카테고리 비교", t.cur);
      await t.shot("비교", { full: true });
      await t.tab("분석", "흐름");
      await t.see("지난달 오늘보다 18만 6,500원 적게 썼어요", t.cur);
      await t.shot("흐름", { full: true });
      await t.tab("분석", "결산");
      await t.shot("결산");
      await t.tap(t.cur.locator("#openBriefBtn"));
      await t.sheet.waitFor();
      await t.shot("주간 보고서");
      await t.tap("닫기");
      await t.closed();
      await t.tap(t.cur.locator(".last-report"));
      await t.see("2026년 12월", t.cur);
      await t.page.waitForTimeout(400);
      await t.shot("12월 성적표", { full: true });
    }
  },
  {
    name: "예산 설정",
    changes: ["months/2027-01", "config/defaultBudget"],
    run: async (t) => {
      const dining = (d) => [d.months["2027-01"].foodDining, d.config.defaultBudget.foodDining];
      await t.tab("분석", "예산");
      await t.tap(t.cur.getByRole("button", { name: "예산 설정" }).first());
      await t.sheet.waitFor();
      await t.shot("창");
      await money(t, t.sheet.locator("#edit_foodDining"), 350_000);
      await t.tap("저장하기");
      await t.ask("외식·배달 300,000원 → 350,000원");
      await t.shot("수정 확인 창");
      await t.ask([], "취소");
      await t.saved("취소하면 그대로", (d) => dining(d).join() === "300000,300000");
      await t.tap("저장하기");
      await t.ask("300,000원 → 350,000원", "수정하기");
      await t.closed();
      await t.saved("1월 · 기본 예산 둘 다 외식만 35만", (d) => (dining(d).join() === "350000,350000" && ["income", "fixedLoan", "foodIngredients", "livingOther"].every((k) => d.months["2027-01"][k] === BUDGET[k] && d.config.defaultBudget[k] === BUDGET[k]) ? true : dining(d)));
      await t.see("327,000원 남음", t.cur);
      // 홈의 '예산 설정'은 기본 예산 창 (이 달에도 같이 적용)
      await t.tab("홈");
      await t.tap(t.cur.getByRole("button", { name: "예산 설정" }).first());
      await t.see("기본 예산 설정", t.sheet);
      await money(t, t.sheet.locator("#edit_foodCafe"), 120_000);
      await t.tap("저장하기");
      await t.ask("100,000원 → 120,000원", "수정하기");
      await t.closed();
      await t.saved("기본 예산 · 1월 둘 다 카페만 12만", (d) => [d.months["2027-01"], d.config.defaultBudget].every((b) => b.foodCafe === 120_000 && b.foodDining === 350_000 && b.income === BUDGET.income && b.foodIngredients === BUDGET.foodIngredients));
    }
  },
  {
    name: "두 번 누르기",
    changes: [NEW, "goals/g1"],
    run: async (t) => {
      // 저장 버튼을 연달아 눌러도 돈은 한 번만
      const twice = (locator) => locator.evaluate((b) => { b.click(); b.click(); });
      await write(t, { cat: "foodCafe", memo: "점검 두 번", amount: 7_000, who: "태형" });
      await twice(t.sheet.getByRole("button", { name: "기록하기", exact: true }));
      await t.closed();
      await t.page.waitForTimeout(400);
      await t.saved("지출은 한 건", (d) => (added(d).length === 1 ? true : added(d)));
      await t.tap(t.cur.getByRole("button", { name: /점검 여행.*목표까지/ }));
      await money(t, t.sheet.getByLabel("얼마를 넣을까요?"), 100_000);
      await twice(t.sheet.getByRole("button", { name: "모으기", exact: true }));
      await t.closed();
      await t.page.waitForTimeout(400);
      await t.saved("모으기도 한 번", (d) => (d.goals.g1.saved === 500_000 && d.goals.g1.history.length === 2 && added(d).length === 1 ? true : d.goals.g1));
      t.ok((await t.pushes()).length === 2, "상대 알림도 한 번씩이어야 해요");
    }
  },
  {
    name: "정기 결제 자동 기록",
    now: "2027-01-20T09:00:00+09:00",
    // 이번 달 5일 · 20일 것이 아직 안 남겨진 채로 20일 아침에 열기
    state: (d) => { delete d["transactions/rec_r1_2027-01"]; d["recurring/r1"].postedMonths = ["2026-11", "2026-12"]; },
    changes: [/^transactions\/rec_r[12]_2027-01$/, "recurring/r1", "recurring/r2"],
    run: async (t) => {
      const auto = (d) => Object.entries(d.transactions).filter(([id]) => id.endsWith("_2027-01"));
      await t.see("정기 결제 2건을 기록했어요");
      const check = (d) => (auto(d).length === 2
        && same(d.transactions["rec_r1_2027-01"], { amount: 55_000, date: "2027-01-05", spender: "공동", auto: true }) === true
        && same(d.transactions["rec_r2_2027-01"], { amount: 10_000, date: "2027-01-20", spender: "경은", auto: true }) === true ? true : auto(d));
      await t.saved("날짜 · 사람에 맞게 한 건씩", check);
      await t.reopen();
      await t.page.waitForTimeout(500);
      await t.saved("다시 열어도 또 안 남겨요", (d) => check(d) === true && d.recurring.r1.postedMonths.filter((m) => m === "2027-01").length === 1);
      await t.tab("내역");
      await t.shot("내역");
    }
  },
  {
    name: "정기 결제 고치기",
    changes: ["recurring/r1", "recurring/r2"],
    run: async (t) => {
      await t.tab("나");
      await t.tap(t.cur.locator("#openRecurringBtn"));
      await t.sheet.locator(".rec-rule", { hasText: "점검 휴대폰" }).getByRole("button").first().tap();
      await t.page.waitForTimeout(500);
      await money(t, t.sheet.locator("#recAmount"), 60_000);
      await t.bring(t.sheet.locator("#recAmount"));
      await t.shot("고치는 칸");
      await t.tap("수정하기");
      await t.ask("55,000원 → 60,000원", "수정하기");
      await t.saved("다음 달부터 60,000원 · 이미 나간 이번 달 것은 그대로", (d) => only({ ...d.recurring.r1, card: undefined }, "recurring/r1", { amount: 60_000 }) === true && d.transactions["rec_r1_2027-01"].amount === 55_000);
      await t.sheet.locator(".rec-rule", { hasText: "점검 구독" }).getByLabel("삭제").tap();
      await t.ask("이 정기 결제를 그만 기록할까요?", "그만하기");
      await t.saved("그 정기 결제만 없어짐", (d) => !("r2" in d.recurring) && "r1" in d.recurring);
    }
  },
  {
    name: "저축 목표",
    changes: ["goals/g1"],
    run: async (t) => {
      const open = async () => { await t.tap(t.cur.getByRole("button", { name: /점검 여행.*목표까지/ })); await t.sheet.waitFor(); };
      await open();
      await money(t, t.sheet.getByLabel("얼마를 넣을까요?"), 100_000);
      await t.shot("모으기");
      await t.tap("모으기");
      await t.closed();
      const last = (d) => d.goals.g1.history.at(-1);
      await t.saved("40만 + 10만 · 태형이 넣음", (d) => (d.goals.g1.saved === 500_000 && d.goals.g1.history.length === 2 && last(d).amount === 100_000 && last(d).by === "u1" ? true : d.goals.g1));
      await open();
      await money(t, t.sheet.getByLabel("얼마를 넣을까요?"), 600_000);
      await t.tap("꺼내기");
      await t.see("모은 돈보다 많이 꺼낼 수 없어요");
      await t.saved("모은 돈보다 많이는 못 꺼내요", (d) => d.goals.g1.saved === 500_000);
      await money(t, t.sheet.getByLabel("얼마를 넣을까요?"), 50_000);
      await t.tap("꺼내기");
      await t.closed();
      await t.saved("5만 꺼냄", (d) => (d.goals.g1.saved === 450_000 && last(d).amount === -50_000 ? true : d.goals.g1));
      await t.see("45만원 / 100만원", t.cur);
    }
  },
  {
    name: "월말 정산",
    changes: ["goals/g1", "settlements/2026-12"],
    run: async (t) => {
      const go = t.cur.locator(".settle-go");
      await t.text("아낀 돈", t.cur.locator(".settle"), /아낀 돈 850,000원.*남은 돈 전부 3,345,000원/);
      await t.tap(go);
      await t.ask("점검 여행으로 85만원 옮길까요?");
      await t.shot("확인 창");
      await t.ask([], "취소");
      await t.saved("취소하면 그대로", (d) => d.goals.g1.saved === 400_000 && !("2026-12" in d.settlements));
      await t.tap(go);
      await t.page.getByRole("alertdialog").getByRole("button").last().tap();
      await t.saved("40만 + 85만 · 정산 끝 표시", (d) => (d.goals.g1.saved === 1_250_000 && d.settlements["2026-12"]?.amount === 850_000 ? true : [d.goals.g1.saved, d.settlements["2026-12"]]));
      await go.waitFor({ state: "detached" });
      await t.reopen();
      t.ok(!(await go.count()), "정산한 달을 또 정산하라고 해요");
    }
  },
  {
    // 💳 혜택 상세 · 🎁 이벤트로 받을 돈 (v3.6.200)
    name: "신한 혜택 상세 · 이벤트",
    changes: ["cards/c1"],
    state: (d) => {
      Object.assign(d["cards/c1"], { name: "신한 Discount Plan+", kind: "shinhan-discount-plan-plus", fee: 50_000, monthlyGoal: 800_000, issued: "2027-01", createdAt: Date.parse("2027-01-02T03:00:00+09:00") });
      Object.assign(d["transactions/a2"], { amount: 30_000, memo: "쿠팡", category: "livingOther" });
    },
    run: async (t) => {
      await t.tab("홈");
      const tile = t.cur.locator(".card-tile", { hasText: "신한" });
      await t.bring(tile);
      await t.tap(tile);
      await t.sheet.waitFor();
      await t.shot("카드 창");
      await t.tap(t.sheet.locator("[data-limit=daily]"));
      // 쿠팡 30,000 × 10% · 새 카드는 40만 구간 15,000원
      await t.text("예상 할인", t.sheet.locator(".perk-stats"), "예상 할인 3,000원 남은 한도 12,000원");
      await t.tap(t.sheet.locator("[data-area=online] button").first());
      await t.text("자세한 조건", t.sheet.locator("[data-area=online] .area-detail"), "하루 1번 · 월 5번");
      await t.shot("쇼핑 창");
      await t.tap(t.sheet.getByLabel(/^쿠팡 .* 제외$/));
      await t.saved("결제 하나 제외", (d) => JSON.stringify(d.cards.c1.picks) === '{"daily":{"a2":false}}');
      await t.text("빼면 0원", t.sheet.locator(".perk-stats"), "예상 할인 0원 남은 한도 15,000원");
      await t.tap("뒤로");
      await t.tap(t.sheet.locator("[data-event-preset]"));
      await t.ask(["이벤트 3건을 추가할까요?", "24만원 이용 캐시백 200,000원"], "추가하기");
      await t.saved("이벤트 3건", (d) => Object.values(d.cards.c1.events ?? {}).map((e) => e.amount).sort((a, b) => a - b).join() === "10000,10000,200000");
      await t.tap(t.sheet.locator("[data-event=sh2701-spend]"));
      await t.text("쓴 금액", t.sheet.locator(".event-cond"), "30,000원 / 24만원 210,000원 남음");
      await t.shot("이벤트 창");
      await t.tap("모두 닫기");
      await t.closed();
      await t.text("홈 한 줄", t.cur.locator(".events-line"), "24만원 이용 캐시백 · 210,000원 더 사용 · 2월 28일까지 220,000원");
      await t.shot("홈");
    }
  },
  {
    // 💳 v3.2.185에서 등록한 카드(새 칸 없음)도 새 화면에 맞게 (v3.3.194)
    name: "카드 혜택",
    changes: ["cards/c1"],
    state: (d) => {
      Object.assign(d["cards/c1"], { name: "삼성 THE 1", kind: "samsung-the1", fee: 245_000, yearlyGoal: 6_000_000, yearlyName: "호텔 식사권", yearlyFrom: 1, createdAt: Date.parse("2027-01-01T03:00:00+09:00") });
      d["transactions/a2"].amount = 120_000;
    },
    run: async (t) => {
      await t.tab("홈");
      const tile = t.cur.locator(".card-tile", { hasText: "THE 1" });
      await t.bring(tile);
      await t.shot("홈");
      // 30만 − 120,000 / (600만 ÷ 12달 = 50만) − 120,000
      await t.text("홈 카드", tile, "120,000원 › 1월 필수 실적 · 30만 180,000원 남음 내년 식사권 · 이번 달 50만 380,000원 남음 1월 할인 12월 실적 확인 필요 올해 식사권 신청 전");
      await t.tap(tile);
      await t.sheet.waitFor();
      await t.shot("카드 창");
      await t.tap(t.sheet.locator("[data-met='300000']"));
      await t.saved("지난달 실적", (d) => d.cards.c1.months?.["2026-12"]?.met === 300_000);
      await t.see("12월 실적 달성", t.sheet);
      await t.tap(t.sheet.locator("[data-perk=taxi]"));
      await t.shot("혜택 창");
      await t.tap(t.sheet.locator("[data-extra=add]"));
      await t.saved("택시 한 번 · 나머지 칸은 그대로", (d) => only({ ...d.cards.c1, months: undefined }, "cards/c1", { name: "삼성 THE 1", kind: "samsung-the1", fee: 245_000, yearlyGoal: 6_000_000, yearlyName: "호텔 식사권", yearlyFrom: 1, createdAt: Date.parse("2027-01-01T03:00:00+09:00"), months: undefined }) === true
        && JSON.stringify(d.cards.c1.months) === '{"2026-12":{"met":300000},"2027-01":{"uses":{"taxi":{"n":1,"auto":0}}}}');
      await t.tap("모두 닫기");
      await t.closed();
      await t.text("남은 혜택", tile, "1월 할인 스타벅스 2번 · 공항 주차 1번");
    }
  },
  {
    name: "카드",
    changes: ["cards/c1", /^cards\/auto\d+$/, /^transactions\/fee_auto\d+_2027$/],
    run: async (t) => {
      const mine = (d) => Object.entries(d.cards).find(([id]) => id.startsWith("auto"));
      await t.tab("나");
      await t.tap(t.cur.locator("#openCardsBtn"));
      await t.sheet.waitFor();
      await t.shot("카드 목록");
      await t.sheet.getByRole("button", { name: "다른 카드 직접 적기" }).tap();
      await t.sheet.getByLabel("카드 이름").fill("점검 새 카드");
      await t.sheet.getByRole("button", { name: "태형", exact: true }).tap();
      await money(t, t.sheet.locator("#cardFee"), 20_000);
      await t.sheet.getByLabel("연회비 나가는 월").selectOption("1");
      await t.sheet.getByLabel("연회비 나가는 일").selectOption("15");
      await money(t, t.sheet.locator("#cardMonthly"), 400_000);
      await t.sheet.locator("#cardSubmitBtn").tap();
      await t.saved("새 카드", (d) => same(mine(d)?.[1], { name: "점검 새 카드", owner: "태형", fee: 20_000, feeMonth: 1, feeDay: 15, monthlyGoal: 400_000 }));
      await t.saved("오늘 나가는 연회비가 지출로 한 건", (d) => {
        const l = Object.entries(d.transactions).filter(([id]) => id.startsWith("fee_"));
        return l.length === 1 ? same(l[0][1], { amount: 20_000, spender: "태형", date: "2027-01-15", auto: true, memo: "점검 새 카드 연회비" }) : l;
      });
      await t.saved("올해 것은 남겼다는 표시", (d) => JSON.stringify(mine(d)[1].feeYears) === '["2027"]');
      // 연회비 기록을 지우면 다시 열어도 되살아나지 않아요
      await t.tap("닫기");
      await t.closed();
      await t.tab("내역");
      await openRow(t, "점검 새 카드 연회비");
      await t.tap("지우기");
      await t.ask("이 기록을 지울까요?", "지우기");
      await t.closed();
      await t.reopen();
      await t.page.waitForTimeout(600);
      const fees = (d) => Object.keys(d.transactions).filter((id) => id.startsWith("fee_"));
      await t.saved("지운 연회비가 안 되살아나요", (d) => (fees(d).length === 0 ? true : fees(d)));
      await t.tab("나");
      await t.tap(t.cur.locator("#openCardsBtn"));
      await t.sheet.locator(".card-row", { hasText: "점검 카드" }).getByRole("button").first().tap();
      await t.page.waitForTimeout(500);
      await money(t, t.sheet.locator("#cardMonthly"), 500_000);
      await t.sheet.locator("#cardSubmitBtn").tap();
      await t.ask("월 실적 300,000원 → 500,000원", "수정하기");
      await t.saved("실적 목표만 바뀜", (d) => only({ ...d.cards.c1, feeCategory: undefined }, "cards/c1", { monthlyGoal: 500_000 }));
      await t.sheet.getByLabel("점검 새 카드 지우기").tap();
      await t.ask(["이 카드를 지울까요?", "점검 새 카드"], "지우기");
      await t.saved("그 카드만 없어짐", (d) => !mine(d) && "c1" in d.cards && "c2" in d.cards);
    }
  },
  {
    // 매일 1만원 · 1/1까지 맞춤 · 1/15까지 쌓음 → 1월 31일치 310,000원 (1/1 포함)
    name: "비트코인은 고정지출",
    state: (d) => { d["config/coin"] = { amount: 10_000, time: "14:30", base: { date: "2027-01-01", won: 1_000_000, qty: 0.02 }, from: "2027-01-02",
      days: Object.fromEntries(Array.from({ length: 14 }, (_, i) => [`2027-01-${String(i + 2).padStart(2, "0")}`, { p: 50_000_000, w: 10_000, q: 0.0002 }])) }; },
    run: async (t) => {
      // 2,485,000 − 310,000 · 지출 예산은 그대로
      await t.text("예상 저축액", t.cur.locator(HOME.savings), "2,175,000원");
      await t.text("하루 예산은 그대로", t.cur.locator(HOME.spent), /50,000원/);
      await t.tap(t.cur.locator(HOME.savings));
      const card = t.cur.locator("#savingsCard");
      await t.text("저축액 카드 고정지출", card.locator(".legend-row", { hasText: "고정지출" }), /🔁 · ₿ 포함.*1,575,000원/);
      await t.bring(card);
      await t.shot("저축액 카드");
      await t.tap(card.locator(".legend-row", { hasText: "고정지출" }));
      await t.sheet.waitFor();
      await t.text("예산 창의 비트코인 줄", t.sheet.locator(".coin-fixed"), /₿ 비트코인 31일.*310,000원/);
      await t.bring(t.sheet.locator(".coin-fixed"));
      await t.shot("예산 창");
      await t.tap(t.sheet.locator(".coin-fixed"));
      await t.see("모으기 고치기", t.sheet);
      await t.tap("모두 닫기");
    }
  },
  {
    name: "복권 · 쿠폰",
    changes: ["lottery/2027-01-15_u1", "lottery/2027-01-10_u1"],
    run: async (t) => {
      const today = (d) => d.lottery["2027-01-15_u1"];
      await t.tap(t.cur.getByLabel("오늘의 복권 열기"));
      await t.tap("한 번에 열기");
      await t.saved("오늘 복권 한 장", (d) => today(d)?.revealed === true && today(d).symbols.length === 3);
      const first = JSON.stringify(today(await t.data()).symbols);
      await t.shot("긁은 복권");
      await t.reopen();
      await t.tap(t.cur.getByLabel("오늘의 복권 열기"));
      await t.sheet.waitFor();
      await t.saved("다시 열어도 같은 복권", (d) => JSON.stringify(today(d).symbols) === first);
      await t.tap("닫기");
      await t.closed();
      await t.tap(t.cur.getByLabel("쿠폰함 열기"));
      await t.sheet.waitFor();
      await t.shot("쿠폰함");
      await t.sheet.locator(".coupon", { hasText: "설거지 면제권" }).locator(".coupon-use").tap();
      const ask = t.page.getByRole("alertdialog");
      await ask.waitFor();
      await ask.getByRole("button").last().tap();
      await t.saved("내 쿠폰만 쓴 걸로", (d) => d.lottery["2027-01-10_u1"].usedAt > 0 && !d.lottery["2027-01-09_u2"].usedAt);
    }
  },
  {
    name: "상대가 쓴 쿠폰 알림",
    state: (d) => { d["lottery/2027-01-09_u2"].usedAt = at("2027-01-15", "14:00"); },
    changes: ["lottery/2027-01-09_u2"],
    run: async (t) => {
      await t.ask(["경은 님이 쿠폰을 썼어요", "어깨 안마"]);
      await t.shot("알림 창");
      await t.ask([], "확인");
      await t.saved("확인한 시각", (d) => d.lottery["2027-01-09_u2"].usedSeenAt > 0 && d.lottery["2027-01-09_u2"].usedAt === at("2027-01-15", "14:00"));
      await t.reopen();
      await t.page.waitForTimeout(500);
      t.ok(!(await t.page.getByRole("alertdialog").count()), "확인한 쿠폰이 또 떠요");
    }
  },
  {
    name: "같이 보기",
    changes: ["transactions/w1"],
    run: async (t) => {
      await t.tap(t.cur.getByLabel("같이 보기"));
      await t.see("경은 님이 점검 약국에서 18,000원 썼어요", t.sheet);
      await t.shot("소식");
      await t.sheet.getByLabel("이모지로 반응").first().tap();
      const face = t.sheet.getByRole("option").first();
      const name = (await face.getAttribute("aria-label")).replace(" 반응", "");
      await face.tap();
      await t.saved("경은 기록에 반응만 붙고 내용은 그대로", (d) => {
        const { reactions, ...rest } = d.transactions.w1;
        return reactions?.u1?.e === name && Object.keys(reactions).length === 1 && JSON.stringify(rest) === JSON.stringify(DATA["transactions/w1"]) ? true : d.transactions.w1;
      });
      await t.shot("반응한 뒤");
    }
  },
  {
    name: "나",
    changes: ["config/ranks"],
    run: async (t) => {
      await t.tab("나");
      await t.see("2개 · 매달 6만 5,000원", t.cur);
      await t.shot("전체", { full: true });
      await t.tap(t.cur.locator("#openRanksBtn"));
      await t.sheet.getByLabel(/^경은 .*올리기$/).tap();
      await t.saved("오늘 날짜로 경은만 한 칸", (d) => (d.config.ranks?.wife?.["2027-01-15"] > 0 && !d.config.ranks.groom ? true : d.config.ranks));
      await t.shot("우리 등수");
      await t.tap("닫기");
      await t.closed();
      await t.tap(t.cur.locator("#openCategoriesBtn"));
      await t.sheet.waitFor();
      await t.shot("카테고리 관리");
    }
  },
  {
    name: "어둡게",
    run: async (t) => {
      await t.tab("나");
      await t.tap(t.cur.locator("#themeRow").getByRole("button", { name: "어둡게" }));
      await t.saved("내 계정에만", (d) => d.profiles.u1.prefs.theme === "dark" && d.profiles.u2.prefs.theme === "light");
      await t.reopen();
      t.ok(await t.page.evaluate(() => document.documentElement.classList.contains("dark")), "다시 열면 밝게로 돌아가요");
      await t.tab("홈");
      await t.shot("홈", { full: true });
      await t.tab("내역");
      await t.shot("내역");
      await t.tab("분석", "예산");
      await t.shot("분석", { full: true });
    }
  },
  {
    name: "전체 검색 · 오래된 기록",
    changes: ["transactions/o1"],
    run: async (t) => {
      await t.tap(t.cur.getByLabel("전체 기간 검색"));
      await t.sheet.locator("#searchAllInput").fill("옛날");
      await t.text("오래된 달의 기록도 나와요", t.sheet.locator("#searchSummary"), "1건 -77,000원");
      await t.shot("오래된 기록");
      await t.sheet.locator("#searchAllInput").fill("점검 마트");
      await t.text("세 달 합계", t.sheet.locator("#searchSummary"), "3건 -444,000원");
      // 오래된 달은 묶음 문서에서 읽어요 → 고치면 묶음도 새로 만들어야 껐다 켜도 고친 금액이 보여요
      await t.sheet.locator("#searchAllInput").fill("옛날");
      await t.tap(t.sheet.locator(".search-row"));
      await t.see("기록 수정", t.sheet);
      await money(t, t.sheet.getByLabel("얼마 썼나요?"), 70_000);
      await t.tap("수정하기");
      await t.ask("77,000원 → 70,000원", "수정하기");
      await t.saved("금액만", (d) => only(d.transactions.o1, "transactions/o1", { amount: 70_000 }));
      await t.reopen();
      await t.tap(t.cur.getByLabel("전체 기간 검색"));
      await t.sheet.locator("#searchAllInput").fill("옛날");
      await t.text("다시 열어도 고친 금액", t.sheet.locator("#searchSummary"), "1건 -70,000원");
    }
  },
  {
    name: "연간 결산",
    run: async (t) => {
      await t.tab("분석", "결산");
      await t.tap(t.cur.locator("#openYearBtn"));
      await t.sheet.locator("#yearReport").waitFor();
      await t.text("올해 변동지출", t.sheet.locator("#yearReport"), "113,500원");
      await t.shot("2027년");
      // 12월 400,000 + 11월 300,000 + 오래된 5월 77,000
      await t.sheet.getByRole("button", { name: /이전|지난/ }).first().tap();
      await t.text("지난해 변동지출", t.sheet.locator("#yearReport"), "변동지출 77만 7,000원");
      // 끝난 석 달: 수입 1,500만 − 고정 360만 − 정기 결제 55,000 − 777,000
      await t.text("지난해 모은 돈", t.sheet.locator("#yearReport"), "10,568,000원");
      await t.shot("2026년");
    }
  },
  {
    name: "경은 폰",
    me: "경은",
    changes: [NEW, "transactions/a1"],
    run: async (t) => {
      // 같은 장부라 숫자는 태형 폰과 같아야 해요 (자기계발비 한도는 태형 폰에만)
      await t.text("하루 예산", t.cur.locator(HOME.spent), "50,000원 오늘 30,000원 썼어요› 20,000원 덜 썼어요");
      await t.text("예상 저축액", t.cur.locator(HOME.savings), "2,485,000원");
      t.ok(!(await t.cur.locator(".support-limit").count()), "경은 폰에 자기계발비 한도가 보여요");
      await t.shot("홈", { full: true });
      await write(t, { cat: "foodCafe", memo: "점검 찻집", amount: 9_000, who: "경은" });
      await t.sheet.locator(".company-switch").tap();
      t.ok(!(await t.sheet.locator(".support-switch").count()), "경은에게 자기계발비 칸이 보여요");
      await t.sheet.locator(".company-switch").tap();
      await t.bring(t.sheet.locator(".company-switch"));
      await t.shot("지출 창");
      await t.tap("기록하기");
      await t.closed();
      await t.saved("경은 이름 · 경은 계정으로", (d) => (added(d).length === 1 ? same(added(d)[0], { amount: 9_000, spender: "경은", createdBy: "u1", company: false }) : added(d)));
      const [push] = await t.pushes();
      t.ok(push?.title === "💳 경은 님이 점검 찻집에서 9,000원 썼어요", `태형에게 가는 알림 문구가 달라요: ${JSON.stringify(push)}`);
      // 태형이 적은 걸 경은이 고쳐도 태형 것으로 (경은 폰에서는 태형이 u2)
      await t.tab("내역");
      await t.shot("내역");
      await openRow(t, "점검 택시");
      await t.sheet.getByLabel("무엇을 샀나요?").fill("막차");
      await t.tap("수정하기");
      await t.ask("품목 없음 → 막차", "수정하기");
      await t.closed();
      await t.saved("품목만 바뀌고 태형 기록 그대로", (d) => only(d.transactions.a1, "transactions/a1", { items: "막차", createdBy: "u2" }));
      for (const s of ["예산", "비교", "흐름", "결산"]) { await t.tab("분석", s); await t.shot(s); }
      await t.tab("나");
      await t.shot("나");
    }
  },
  { name: "회사 지원 · 정기 결제", changes: ["recurring/r1", "transactions/rec_r1_2027-01"],
    run: async (t) => {
      await t.tab("나"); await t.tap(t.cur.getByText("🔁 정기 결제").first());
      await t.tap(t.sheet.locator(".rec-rule button").first());
      await t.sheet.locator("#recAmount").fill("97480");
      await t.sheet.locator("select").nth(2).selectOption("태형");
      await t.sheet.locator("#recHelp").fill("70000");
      await t.shot("회사 지원 적은 모습", { full: true });
      await t.tap("수정하기"); await t.ask("회사 지원 없음 → 70,000원", "수정하기");
      await t.saved("내 부담과 회사 몫", (d) => d.recurring.r1.amount === 27480 && d.recurring.r1.companyPaid === 70000 && d.recurring.r1.day === 5 && d.recurring.r1.memo === "점검 휴대폰");
      await t.saved("이번 달 기록 금액은 그대로", (d) => d.transactions["rec_r1_2027-01"].amount === 55000 && !d.transactions["rec_r1_2027-01"].companyPaid);
    } },
  { name: "회사에서 받을 돈", state: companyHelp, changes: [],
    run: async (t) => { await t.see("회사에서 받을 돈", t.cur); await t.text("받을 돈", t.cur.locator(".company-due"), "110,000원"); await t.bring(t.cur.locator(".company-due")); await t.shot("홈 받을 돈"); await t.tap(t.cur.locator(".company-due")); await t.shot("받을 돈 창"); } }
];
