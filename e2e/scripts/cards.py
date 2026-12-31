import asyncio, os, re, sys
from playwright.async_api import async_playwright
# 💳 카드 실적 (v3.2.185): 나 탭 등록 · 연회비 나가는 날 · 고치기/지우기 확인 → 지출에 결제 카드 → 홈 이번 달 · 올해 실적 = 누르면 나오는 내역 합계
URL = os.environ.get("BUJA_URL", "http://localhost:4173/")
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out"); os.makedirs(OUT, exist_ok=True)
LAUNCH = {"args": ["--no-sandbox"], **({"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {})}
B = "ledgers/shared_household/"
bad = []
def log(name, ok, info=""):
    print("✅" if ok else "❌", name, info, flush=True)
    if not ok: bad.append(name)
won = lambda s: int(re.sub(r"[^0-9]", "", s) or 0)
flat = lambda s: " ".join(s.split())
FIND = "(m)=>[...window.__store.entries()].filter(([k,v])=>k.includes('/transactions/')&&v.memo===m).map(([k,v])=>({id:k.split('/').pop(),...v}))"
CARDS = "()=>[...window.__store.entries()].filter(([k])=>k.includes('/cards/')).map(([k,v])=>({id:k.split('/').pop(),...v}))"

async def fresh(b, when, width, scheme, q="", me="태형"):
    ctx = await b.new_context(viewport={"width": width, "height": 932 if width == 430 else 844}, device_scale_factor=2, color_scheme=scheme, timezone_id="Asia/Seoul", locale="ko-KR")
    pg = await ctx.new_page(); pg.set_default_timeout(5000)
    pg.on("pageerror", lambda e: log("페이지 오류", False, str(e)[:160]))
    await pg.clock.install(time=f"{when}T12:00:00+09:00"); await pg.clock.resume()
    await pg.goto(URL + q); await pg.wait_for_timeout(1800)
    await pg.evaluate("([m,t])=>{const S=window.__store,B='ledgers/shared_household/';S.set(B+'profiles/u1',{name:m,prefs:{theme:t}});S.set(B+'profiles/u2',{name:m==='태형'?'경은':'태형'});window.__fire();}", [me, scheme])
    await pg.wait_for_timeout(500)
    return ctx, pg
async def put(pg, docs):
    await pg.evaluate("(l)=>{l.forEach(([p,d])=>window.__store.set('ledgers/shared_household/'+p,d));window.__fire();}", docs); await pg.wait_for_timeout(400)
tx = lambda id, date, amount, card=None, **o: [f"transactions/{id}", {"date": date, "yearMonth": date[:7], "category": "foodDining", "amount": amount, "memo": id, "spender": "태형", "createdAt": 1, "createdBy": "u1", **({"card": card} if card else {}), **o}]

async def flow(b, width, scheme):
    t = f"[{width}-{scheme}]"
    ctx, pg = await fresh(b, "2027-01-15", width, scheme)
    dlg = pg.locator("[role=dialog]"); alert = pg.locator("[role=alertdialog]")
    shot = lambda n: pg.screenshot(path=os.path.join(OUT, f"{width}-{scheme}_cards_{n}.png"))
    async def tab(k): await pg.locator(f"[data-tab={k}]").click(); await pg.wait_for_timeout(450)
    async def overflow(name):
        o = await pg.evaluate("()=>{const d=document.querySelector('[role=dialog] [data-scroller]');return [document.documentElement.scrollWidth-innerWidth, d?d.scrollWidth-d.clientWidth:0]}")
        log(f"{t} {name} 옆으로 안 넘침", max(o) <= 0, str(o))
    tile = lambda name: pg.locator("[data-pane=cur] .card-tile", has_text=name)
    async def num(name): return flat(await tile(name).locator(".card-month").inner_text())
    async def list_sum(loc):
        await loc.click(); await pg.wait_for_timeout(500)
        s = won(await dlg.locator(".tx-list-summary > span:last-child").inner_text()); await pg.keyboard.press("Escape"); await pg.wait_for_timeout(400); return s
    async def new(memo, amount, cat="foodDining", who="태형"):
        await pg.get_by_role("button", name="지출 기록").click(); await pg.wait_for_timeout(450)
        await dlg.locator(f"[data-cat={cat}]").click()
        await pg.fill("#expenseMemo", memo); await pg.fill("#expenseAmount", str(amount))
        await dlg.get_by_role("button", name=who, exact=True).click()
    async def save(yes=True):
        await pg.locator("button[type=submit][form=expenseForm]").click(); await pg.wait_for_timeout(400)
        if await alert.count(): await alert.locator("button", has_text=re.compile("수정하기|그래도 추가")).click()
        await pg.wait_for_timeout(700)
    pick = lambda name: dlg.locator(".card-picker button", has_text=name)
    on = lambda name: pick(name).get_attribute("aria-checked")

    # 카드가 없으면 아무 데도 안 나와요
    log(f"{t} 등록 전엔 홈에 카드 칸 없음", await pg.locator(".cards-card").count() == 0)
    await pg.get_by_role("button", name="지출 기록").click(); await pg.wait_for_timeout(450)
    log(f"{t} 등록 전엔 지출 창에 카드 칸 없음", await pg.locator(".card-picker").count() == 0); await pg.keyboard.press("Escape"); await pg.wait_for_timeout(350)

    # 등록
    await tab("me"); await pg.locator("#openCardsBtn").click(); await pg.wait_for_timeout(450); await shot("empty"); await overflow("등록 창")
    submit = pg.locator("#cardSubmitBtn")
    await submit.click(); await pg.wait_for_timeout(200); log(f"{t} 이름 없으면 저장 안 됨", len(await pg.evaluate(CARDS)) == 0)
    await dlg.locator("[data-preset=samsung-the1]").click()
    await pg.fill("#cardFee", "245000"); await pg.select_option("#cardFeeMonth", "2")
    days = await pg.locator("#cardFeeDay option").count(); log(f"{t} 2월은 29일까지", days == 30, str(days))
    await submit.click(); await pg.wait_for_timeout(300); log(f"{t} 월만 고르면 저장 안 됨", len(await pg.evaluate(CARDS)) == 0)
    await pg.select_option("#cardFeeDay", "20"); await shot("form"); await overflow("등록 창 (다 채움)")
    await submit.click(); await pg.wait_for_timeout(500)
    c = await pg.evaluate(CARDS)
    log(f"{t} THE 1 저장", len(c) == 1 and (c[0]["name"], c[0]["owner"], c[0]["fee"], c[0]["feeMonth"], c[0]["feeDay"], c[0]["monthlyGoal"], c[0]["yearlyGoal"], c[0]["yearlyName"], c[0]["yearlyFrom"]) == ("삼성 THE 1", "태형", 245000, 2, 20, 300000, 6000000, "호텔 식사권", 1), str(c))
    log(f"{t} 등록한 카드는 추천에서 빠짐", await dlg.locator("[data-preset]").count() == 2 and await pg.input_value("#cardName") == "")
    await dlg.locator("[data-preset=shinhan-discount-plan-plus]").click(); await submit.click(); await pg.wait_for_timeout(500)
    await dlg.locator("[data-preset=samsung-mileage-platinum]").click(); await submit.click(); await pg.wait_for_timeout(500)
    await dlg.locator("[data-scroller]").evaluate("e=>e.scrollTop=0"); await shot("list")
    row = dlg.locator(".card-row", has_text="THE 1"); log(f"{t} 목록에 연회비 · 나가는 날", "연회비 245,000원 · 매년 2월 20일" in await row.inner_text(), flat(await row.inner_text()))
    ids = {x["name"]: x["id"] for x in await pg.evaluate(CARDS)}; THE1, SH, MI = ids["삼성 THE 1"], ids["신한 Discount Plan+"], ids["& MILEAGE PLATINUM"]

    # 고치기: 물어보고 · 취소하면 그대로 · 안 바꾸면 안 물어봄
    await row.locator("button").first.click(); await pg.wait_for_timeout(500)
    await submit.click(); await pg.wait_for_timeout(300); log(f"{t} 안 바꾸면 안 물어봄", await alert.count() == 0)
    await pg.wait_for_timeout(300); await row.locator("button").first.click(); await pg.wait_for_timeout(500)
    await pg.select_option("#cardFeeMonth", "3"); await pg.select_option("#cardFeeDay", "5"); await submit.click(); await pg.wait_for_timeout(300)
    m = flat(await alert.inner_text()); log(f"{t} 연회비 나가는 날 전 → 후", "나가는 날 2월 20일 → 3월 5일" in m, m); await shot("confirm")
    await alert.locator("button", has_text="취소").click(); await pg.wait_for_timeout(300)
    log(f"{t} 취소하면 그대로", [x for x in await pg.evaluate(CARDS) if x["id"] == THE1][0]["feeMonth"] == 2)
    await submit.click(); await pg.wait_for_timeout(300); await alert.locator("button", has_text="수정하기").click(); await pg.wait_for_timeout(500)
    x = [x for x in await pg.evaluate(CARDS) if x["id"] == THE1][0]; log(f"{t} 나가는 날 고침", (x["feeMonth"], x["feeDay"], x["kind"]) == (3, 5, "samsung-the1"), str(x))
    # 지우기 · 되돌리기
    await dlg.get_by_label("& MILEAGE PLATINUM 지우기").click(); await pg.wait_for_timeout(300)
    await alert.locator("button", has_text="지우기").click(); await pg.wait_for_timeout(400); n = len(await pg.evaluate(CARDS))
    await pg.get_by_role("button", name="되돌리기").click(); await pg.wait_for_timeout(400)
    log(f"{t} 지우기 → 되돌리기", n == 2 and MI in [x["id"] for x in await pg.evaluate(CARDS)])
    await pg.keyboard.press("Escape"); await pg.wait_for_timeout(400)

    # 지출에 카드
    await tab("home"); order = [flat(s) for s in await pg.locator("[data-pane=cur] .card-tile .truncate.text-sm").all_inner_texts()]
    log(f"{t} 홈 순서 태형 → 경은", order == ["신한 Discount Plan+", "삼성 THE 1", "& MILEAGE PLATINUM"], str(order))
    await new("점심", 20000); log(f"{t} 처음엔 안 골라져 있음", "true" not in [await on(n) for n in ids])
    await pick("신한").click(); await pick("신한").scroll_into_view_if_needed(); await shot("picker"); await overflow("지출 창")
    await dlg.locator(".gift-switch").click(); await pg.wait_for_timeout(200); log(f"{t} 상품권이면 카드 칸 없음", await pg.locator(".card-picker").count() == 0)
    await dlg.locator(".gift-switch").click(); await pg.wait_for_timeout(300); await save()
    log(f"{t} 저장: 신한", (await pg.evaluate(FIND, "점심"))[0].get("card") == SH)
    await new("저녁", 30000); a = await on("신한"); await dlg.locator("[data-cat=foodCafe]").click(); c1 = await on("신한")
    await dlg.locator("[data-cat=foodDining]").click(); await dlg.get_by_role("button", name="경은", exact=True).click(); k = await on("신한"); await dlg.get_by_role("button", name="태형", exact=True).click()
    log(f"{t} 같은 항목 · 같은 사람이면 지난번 카드", (a, c1, k) == ("true", "false", "false"), str((a, c1, k)))
    await pick("THE 1").click(); await dlg.locator("[data-cat=foodCafe]").click(); log(f"{t} 직접 고르면 항목을 바꿔도 그대로", await on("THE 1") == "true" and await on("신한") == "false"); await dlg.locator("[data-cat=foodDining]").click(); await save()
    await new("현금", 7000); await pick("THE 1").click(); await save(); log(f"{t} 다시 누르면 카드 없음으로", "card" not in (await pg.evaluate(FIND, "현금"))[0])
    # 자기계발비는 정가 · 회사 돈도 · 나눠 적기
    await new("교보", 100000, "livingOther"); await dlg.locator(".company-switch").click(); await dlg.locator(".support-switch").click(); await pick("신한").click(); await save()
    await new("야근", 15000); await dlg.locator(".company-switch").click(); log(f"{t} 회사 돈은 회사 돈끼리만 기억", await on("THE 1") == "false" and await on("신한") == "false"); await pick("신한").click(); await save()
    await new("마트", 50000, "foodIngredients"); await dlg.locator(".split-open").click(); await dlg.get_by_label("나눌 항목 1").select_option("livingOther"); await dlg.get_by_label("나눌 금액 1").fill("20000"); await pick("신한").click(); await save()
    r = await pg.evaluate(FIND, "마트"); log(f"{t} 나눠 적은 기록 모두 같은 카드", len(r) == 2 and all(x.get("card") == SH for x in r))
    n = await num("신한"); log(f"{t} 신한 실적 = 20,000 + 정가 100,000 + 회사 15,000 + 50,000", "185,000원 / 80만" in n and "615,000원 남음" in n, n)
    s = await list_sum(tile("신한").locator(".card-month")); log(f"{t} 누르면 같은 합계", s == 185000, str(s))
    await tile("신한").locator(".card-month").click(); await pg.wait_for_timeout(500); await shot("txlist"); await dlg.locator(".tx-row", has_text="점심").click(); await pg.wait_for_timeout(500)
    log(f"{t} 고칠 때 골라져 있음", await on("신한") == "true"); await pick("THE 1").click()
    await pg.locator("button[type=submit][form=expenseForm]").click(); await pg.wait_for_timeout(300); m = flat(await alert.inner_text()); log(f"{t} 카드 전 → 후", "카드 신한 Discount Pl" in m and "삼성 THE 1" in m, m)
    await alert.locator("button", has_text="수정하기").click(); await pg.wait_for_timeout(700)
    s = won(await dlg.locator(".tx-list-summary > span:last-child").inner_text()); log(f"{t} 고치면 그 카드 내역에서 빠짐", s == 165000, str(s)); await pg.keyboard.press("Escape"); await pg.wait_for_timeout(400)
    # 자기계발비 환불 → 정가만큼
    await tile("신한").locator(".card-month").click(); await pg.wait_for_timeout(450); await dlg.locator(".tx-row", has_text="교보").click(); await pg.wait_for_timeout(500)
    await dlg.locator(".refund-btn").click(); await pg.wait_for_timeout(300); await alert.locator("button", has_text="전액").click(); await pg.wait_for_timeout(900)
    while await dlg.count(): await pg.keyboard.press("Escape"); await pg.wait_for_timeout(400)
    n = await num("신한"); log(f"{t} 자기계발비를 환불하면 정가만큼 빠짐", "65,000원 / 80만" in n, n)
    s = await list_sum(tile("신한").locator(".card-month")); log(f"{t} 환불 뒤에도 내역 합계가 같음", s == 65000, str(s))
    # 다 채우면 · 연간
    await put(pg, [tx("가전", "2027-01-10", 1330000, THE1)]); n = await num("THE 1"); y = flat(await tile("THE 1").locator(".card-year").inner_text())
    log(f"{t} 채우면 '채움 ✓'", "1,380,000원 / 30만" in n and "채움 ✓" in n, n); log(f"{t} 올해 138만 / 600만", "호텔 식사권 · 올해" in y and "138만 / 600만" in y, y)
    s = await list_sum(tile("THE 1").locator(".card-year")); log(f"{t} 올해를 누르면 같은 합계", s == 1380000, str(s))
    await put(pg, [tx("신한채우기", "2027-01-11", 458000, SH), tx("경은것", "2027-01-11", 686000, MI, spender="경은")])
    n = await num("& MILEAGE"); log(f"{t} 목표가 없으면 쓴 금액만", n.endswith("686,000원") and await tile("& MILEAGE").locator(".progress-fill").count() == 0, n)
    await pg.locator("[data-pane=cur] .cards-card").evaluate("e=>scrollTo(0, e.getBoundingClientRect().top+scrollY-90)"); await pg.wait_for_timeout(700); await shot("home"); await overflow("홈")
    # 정기 결제에도 카드 (이번 달에 이미 남긴 것까지)
    await tab("me"); await pg.locator("#openRecurringBtn").click(); await pg.wait_for_timeout(450); await dlg.locator(".rec-rule button").first.click(); await pg.wait_for_timeout(400)
    await pg.select_option("#recCard", SH); await shot("recurring"); await pg.locator("#recSubmitBtn").click(); await pg.wait_for_timeout(300); await alert.locator("button", has_text="수정하기").click(); await pg.wait_for_timeout(600)
    r = await pg.evaluate("()=>[...window.__store.entries()].filter(([k])=>k.includes('/transactions/rec_r1_2027-01')).map(([,v])=>v.card)"); log(f"{t} 정기 결제 이번 달 기록에도 카드", r == [SH], str(r))
    await pg.keyboard.press("Escape"); await pg.wait_for_timeout(400); await tab("home"); n = await num("신한"); log(f"{t} 정기 결제 55,000원 더해짐", "578,000원" in n, n)
    # 지난 달엔 카드 기록이 없으면 안 나옴
    await pg.get_by_label("이전 달").first.click(); await pg.wait_for_timeout(700); log(f"{t} 카드 기록이 없는 지난 달엔 없음", await pg.locator("[data-pane=cur] .cards-card").count() == 0)
    # 지운 카드의 기록은 그대로
    await pg.evaluate("(id)=>{window.__store.delete('ledgers/shared_household/cards/'+id);window.__fire();}", SH); await pg.get_by_label("다음 달").first.click(); await pg.wait_for_timeout(700)
    log(f"{t} 지운 카드는 홈에서 빠지고 기록은 남음", await tile("신한").count() == 0 and (await pg.evaluate(FIND, "야근"))[0].get("card") == SH)
    await ctx.close()

async def old_year(b):
    # 8월: 1~3월은 실시간 기록(120일) 밖 → 달 묶음에서
    ctx, pg = await fresh(b, "2027-08-20", 390, "light", "?bulk=150")
    r0 = await pg.evaluate("window.__reads.total")
    await put(pg, [["cards/c1", {"name": "삼성 THE 1", "owner": "태형", "fee": 0, "feeMonth": 0, "feeDay": 0, "monthlyGoal": 300000, "yearlyGoal": 6000000, "yearlyName": "호텔 식사권", "yearlyFrom": 1, "createdAt": 1}],
        tx("작년", "2026-12-31", 9000000, "c1"), tx("일월", "2027-01-02", 1000000, "c1"), tx("삼월", "2027-03-02", 1500000, "c1"), tx("칠월", "2027-07-02", 400000, "c1"), tx("팔월", "2027-08-02", 350000, "c1"),
        tx("삼월환불", "2027-08-03", -500000, "c1", refundOf="삼월")])
    await pg.wait_for_timeout(1500); yl = pg.locator("[data-pane=cur] .card-year")
    y = flat(await yl.inner_text()); log("오래된 달까지 올해 합계 (325 − 환불 50 = 275만)", "275만 / 600만" in y, y)
    log("오래된 결제를 이번 달에 환불하면 이번 달 실적에서도 빠짐", "-150,000원 / 30만" in (m := flat(await pg.locator("[data-pane=cur] .card-month").inner_text())), m)
    await yl.click(); await pg.wait_for_timeout(500); s = flat(await pg.locator("[role=dialog] .tx-list-summary").inner_text()); log("올해 내역 합계도 같음", "2,750,000원" in s, s)
    await pg.keyboard.press("Escape"); await pg.wait_for_timeout(400)
    await pg.locator("[data-tab=list]").click(); await pg.wait_for_timeout(500); await pg.locator("[data-tab=home]").click(); await pg.wait_for_timeout(700)
    r1 = await pg.evaluate("window.__reads.total"); await pg.locator("[data-tab=list]").click(); await pg.wait_for_timeout(400); await pg.locator("[data-tab=home]").click(); await pg.wait_for_timeout(700)
    log("탭을 오가도 다시 안 읽음", await pg.evaluate("window.__reads.total") == r1, f"처음 +{r1 - r0} (묶음 만들기 포함)")
    saved = await pg.evaluate("()=>JSON.stringify([...window.__store.entries()])"); await ctx.close()
    ctx, pg = await fresh(b, "2027-08-20", 390, "light"); r0 = await pg.evaluate("window.__reads.total")
    await pg.evaluate("(s)=>{JSON.parse(s).forEach(([k,v])=>window.__store.set(k,v));window.__fire();}", saved); await pg.wait_for_timeout(1500)
    r = await pg.evaluate("JSON.stringify(Object.entries(window.__reads.by).filter(([k])=>k.includes('Archives')||k.includes('cards')||k==='get:transactions'))")
    n = await pg.evaluate("window.__reads.by['get:monthArchives?__name__,__name__'] || 0"); log("묶음이 있으면 한 달에 1개씩만 읽음", 0 < n <= 4, r)
    await ctx.close()

FEES = "()=>[...window.__store.entries()].filter(([k])=>k.includes('/transactions/fee_')).map(([k,v])=>({id:k.split('/').pop(),...v}))"
async def fee(b, width, scheme):
    # 🔁 연회비: 등록하면 그날 지출로 한 번 · 지운 기록은 안 되살아남 · 지난 날짜는 안 남김 · 두 기기 동시
    t = f"[{width}-{scheme}] 연회비"
    ctx, pg = await fresh(b, "2027-01-15", width, scheme); dlg = pg.locator("[role=dialog]"); alert = pg.locator("[role=alertdialog]"); submit = pg.locator("#cardSubmitBtn")
    async def back(day):
        await pg.clock.set_system_time(f"{day}T09:00:00+09:00"); await pg.evaluate("()=>document.dispatchEvent(new Event('visibilitychange'))"); await pg.wait_for_timeout(900)
    async def reg(kind, amount, m, d):
        await dlg.locator(f"[data-preset={kind}]").click(); await pg.fill("#cardFee", amount); await pg.select_option("#cardFeeMonth", m); await pg.select_option("#cardFeeDay", d); await submit.click(); await pg.wait_for_timeout(700)
    async def home_card(): return flat(await pg.locator("[data-pane=cur] .card-tile", has_text="THE 1").inner_text())
    await pg.locator("[data-tab=me]").click(); await pg.wait_for_timeout(400); await pg.locator("#openCardsBtn").click(); await pg.wait_for_timeout(400)
    await reg("samsung-the1", "", "1", "20"); log(f"{t} 금액이 없으면 저장 안 됨", len(await pg.evaluate(CARDS)) == 0)
    await pg.fill("#cardFee", "245000"); await submit.click(); await pg.wait_for_timeout(700)
    await reg("shinhan-discount-plan-plus", "50000", "1", "10"); await reg("samsung-mileage-platinum", "47000", "1", "15")
    f = await pg.evaluate(FEES); log(f"{t} 오늘 것은 바로 · 지난 날짜(1/10) · 앞날(1/20)은 안 남김", len(f) == 1 and (f[0]["memo"], f[0]["amount"], f[0]["date"], f[0]["spender"], f[0]["category"], f[0].get("auto")) == ("& MILEAGE PLATINUM 연회비", 47000, "2027-01-15", "경은", "livingOther", True), str(f))
    # 항목 바꾸기는 확인 창
    await dlg.locator(".card-row", has_text="THE 1").locator("button").first.click(); await pg.wait_for_timeout(400); await pg.select_option("#cardFeeCategory", "essentialClothing"); await pg.locator("#cardFeeCategory").scroll_into_view_if_needed(); await pg.screenshot(path=os.path.join(OUT, f"{width}-{scheme}_cards_fee.png")); await submit.click(); await pg.wait_for_timeout(300)
    m = flat(await alert.inner_text()); log(f"{t} 항목 전 → 후", "연회비 항목 기타 생활 → 의류" in m, m); await alert.locator("button", has_text="수정하기").click(); await pg.wait_for_timeout(500)
    await pg.keyboard.press("Escape"); await pg.wait_for_timeout(400); await pg.locator("[data-tab=home]").click(); await pg.wait_for_timeout(500); spent = pg.locator("[data-pane=cur] .allowance").first
    before = flat(await spent.inner_text()); await back("2027-01-19"); log(f"{t} 전날엔 없음", len(await pg.evaluate(FEES)) == 1)
    await back("2027-01-20"); f = [x for x in await pg.evaluate(FEES) if x["amount"] == 245000]
    log(f"{t} 나가는 날 기록 · 고른 항목", len(f) == 1 and f[0]["date"] == "2027-01-20" and f[0]["category"] == "essentialClothing" and "card" not in f[0], str(f))
    toast = await pg.locator("body").inner_text(); log(f"{t} 알림", "삼성 THE 1 연회비를 기록했어요" in toast)
    log(f"{t} 하루 지출 · 카드 실적엔 안 들어감", "오늘 0원" in flat(await spent.inner_text()) and "0원 / 30만" in await home_card(), flat(await spent.inner_text())[:60] + " | " + await home_card())
    await pg.locator("[data-tab=list]").click(); await pg.wait_for_timeout(500); row = pg.locator("[data-pane=cur] .tx-row", has_text="THE 1 연회비"); await pg.wait_for_timeout(200); await pg.screenshot(path=os.path.join(OUT, f"{width}-{scheme}_cards_fee_list.png"))
    await row.click(); await pg.wait_for_timeout(400); await dlg.get_by_role("button", name="지우기", exact=True).click(); await pg.wait_for_timeout(300); await alert.locator("button", has_text="지우기").click(); await pg.wait_for_timeout(700)
    await back("2027-01-21"); log(f"{t} 지운 기록은 안 되살아남", not [x for x in await pg.evaluate(FEES) if x["amount"] == 245000])
    await back("2028-01-25"); f = sorted(x["id"].split("_")[-1] + ":" + x["date"] for x in await pg.evaluate(FEES)); log(f"{t} 다음 해엔 세 장 모두", f == ["2027:2027-01-15", "2028:2028-01-10", "2028:2028-01-15", "2028:2028-01-20"], str(f))
    await ctx.close()

async def her(b):
    ctx, pg = await fresh(b, "2027-01-15", 390, "light", me="경은")
    C = lambda i, n, o: [f"cards/{i}", {"name": n, "owner": o, "fee": 0, "feeMonth": 0, "feeDay": 0, "monthlyGoal": 0, "yearlyGoal": 0, "createdAt": i}]
    await put(pg, [C(1, "삼성 THE 1", "태형"), C(2, "& MILEAGE PLATINUM", "경은")])
    await pg.get_by_role("button", name="지출 기록").click(); await pg.wait_for_timeout(450)
    l = [flat(s) for s in await pg.locator(".card-picker button").all_inner_texts()]; log("경은 폰은 지출 창에서 자기 카드 먼저", l and "MILEAGE" in l[0], str(l))
    await ctx.close()

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(**LAUNCH)
        for w, s in [(430, "light"), (390, "dark"), (320, "light")]:
            try: await flow(b, w, s)
            except Exception as e: log(f"[{w}] 도중에 멈춤", False, str(e)[:400])
        for w, s in [(430, "light"), (390, "dark")]:
            try: await fee(b, w, s)
            except Exception as e: log(f"[{w}] 연회비 도중에 멈춤", False, str(e)[:400])
        for f in (old_year, her):
            try: await f(b)
            except Exception as e: log(f"{f.__name__} 도중에 멈춤", False, str(e)[:400])
        await b.close()
    print("ALL OK" if not bad else f"FAILED: {bad}"); sys.exit(1 if bad else 0)
asyncio.run(main())
