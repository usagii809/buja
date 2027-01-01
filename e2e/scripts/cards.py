import asyncio, os, re, sys
from playwright.async_api import async_playwright
# 💳 카드 (v3.3.194): 나 탭 등록(카드를 고르면 조건은 앱이) · 연회비 · 고치기/지우기 확인 → 지출에 결제 카드 → 홈 목표 · 혜택 → 카드 창(횟수 · 식사권 · 맞추기 · 내역 합계)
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
    async def num(name): return flat(await tile(name).inner_text())
    async def info(name): await tile(name).click(); await pg.wait_for_timeout(500)
    async def esc():
        while await dlg.count(): await pg.keyboard.press("Escape"); await pg.wait_for_timeout(400)
    async def open_list(name, which="month"): await info(name); await dlg.locator(f".open-{which}").click(); await pg.wait_for_timeout(500)
    async def list_sum(name, which="month"):
        await open_list(name, which); s = won(await dlg.locator(".tx-list-summary > span:last-child").inner_text()); await esc(); return s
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
    log(f"{t} 고르기 전엔 입력 칸 없음", await submit.count() == 0 and await dlg.locator("[data-preset]").count() == 4)
    await dlg.locator("[data-preset=custom]").click(); await pg.wait_for_timeout(300); log(f"{t} 직접 적는 카드는 이름 · 목표 칸", await pg.locator("#cardName").count() == 1 and await pg.locator("#cardMonthly").count() == 1 and await pg.locator("#cardIssuedYear").count() == 0)
    await submit.click(); await pg.wait_for_timeout(200); log(f"{t} 이름 없으면 저장 안 됨", len(await pg.evaluate(CARDS)) == 0)
    await dlg.get_by_role("button", name="취소", exact=True).click(); await pg.wait_for_timeout(300)
    await dlg.locator("[data-preset=samsung-the1]").click(); await pg.wait_for_timeout(400)
    x = flat(await dlg.locator(".card-summary").inner_text()); log(f"{t} 조건은 앱이 채움", "한 달 30만원 → 다음 달 스타벅스 · 택시 · 인천공항 주차 할인" in x and "1년 600만원 → 다음 해 호텔 식사권" in x and await pg.locator("#cardMonthly").count() == 0, x)
    await pg.select_option("#cardIssuedYear", "2027"); log(f"{t} 이번 달 발급이면 지난달을 안 물어봄", await dlg.locator("[data-ask-met]").count() == 0)
    await pg.select_option("#cardIssuedYear", "2024"); await pg.select_option("#cardIssuedMonth", "05"); await dlg.locator("[data-ask-met=네]").click(); await dlg.locator("[data-ask-gift=before]").click()
    await dlg.locator("[data-fee='245000']").click(); await pg.select_option("#cardFeeMonth", "2")
    days = await pg.locator("#cardFeeDay option").count(); log(f"{t} 2월은 29일까지", days == 30, str(days))
    await submit.click(); await pg.wait_for_timeout(300); log(f"{t} 월만 고르면 저장 안 됨", len(await pg.evaluate(CARDS)) == 0)
    await pg.select_option("#cardFeeDay", "20"); await shot("form"); await overflow("등록 창 (다 채움)")
    await submit.click(); await pg.wait_for_timeout(500)
    c = await pg.evaluate(CARDS)
    log(f"{t} THE 1 저장", len(c) == 1 and (c[0]["name"], c[0]["owner"], c[0]["fee"], c[0]["feeMonth"], c[0]["feeDay"], c[0]["monthlyGoal"], c[0]["yearlyGoal"], c[0]["yearlyName"], c[0]["yearlyFrom"]) == ("삼성 THE 1", "태형", 245000, 2, 20, 300000, 6000000, "호텔 식사권", 1) and c[0]["issued"] == "2024-05" and c[0]["months"] == {"2026-12": {"met": 300000}} and "gifts" not in c[0], str(c))
    log(f"{t} 등록한 카드는 추천에서 빠짐", await dlg.locator("[data-preset]").count() == 3 and await submit.count() == 0)
    await dlg.locator("[data-preset=shinhan-discount-plan-plus]").click(); await pg.wait_for_timeout(400); await shot("form_sh"); await overflow("신한 등록 창")
    log(f"{t} 신한은 한 달 금액을 고르고 기본은 80만", await dlg.locator("[data-goal='800000']").get_attribute("aria-pressed") == "true" and await pg.input_value("#cardFee") == "50,000"); await submit.click(); await pg.wait_for_timeout(500)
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
    n = await num("신한"); log(f"{t} 신한 실적 = 20,000 + 정가 100,000 + 회사 15,000 + 50,000", " 185,000원 " in n and "2월 할인 최대 3만원 · 40만 215,000원 남음" in n and "2월 할인 최대 5만원 · 80만 615,000원 남음" in n, n)
    s = await list_sum("신한"); log(f"{t} 누르면 같은 합계", s == 185000, str(s))
    await open_list("신한"); await shot("txlist"); await dlg.locator(".tx-row", has_text="점심").click(); await pg.wait_for_timeout(500)
    log(f"{t} 고칠 때 골라져 있음", await on("신한") == "true"); await pick("THE 1").click()
    await pg.locator("button[type=submit][form=expenseForm]").click(); await pg.wait_for_timeout(300); m = flat(await alert.inner_text()); log(f"{t} 카드 전 → 후", "카드 신한 Discount Pl" in m and "삼성 THE 1" in m, m)
    await alert.locator("button", has_text="수정하기").click(); await pg.wait_for_timeout(700)
    s = won(await dlg.locator(".tx-list-summary > span:last-child").inner_text()); log(f"{t} 고치면 그 카드 내역에서 빠짐", s == 165000, str(s)); await esc()
    # 자기계발비 환불 → 정가만큼
    await open_list("신한"); await dlg.locator(".tx-row", has_text="교보").click(); await pg.wait_for_timeout(500)
    await dlg.locator(".refund-btn").click(); await pg.wait_for_timeout(300); await alert.locator("button", has_text="전액").click(); await pg.wait_for_timeout(900)
    s = won(await dlg.locator(".tx-list-summary > span:last-child").inner_text()) if await dlg.locator(".tx-list-summary").count() else -1; log(f"{t} 돌아온 목록 합계에도 환불이 바로", s == 65000, str(s))
    await esc()
    n = await num("신한"); log(f"{t} 자기계발비를 환불하면 정가만큼 빠짐", " 65,000원 " in n and "735,000원 남음" in n, n)
    s = await list_sum("신한"); log(f"{t} 환불 뒤에도 내역 합계가 같음", s == 65000, str(s))
    # THE 1: 2월 할인(30만) · 내년 식사권(이번 달 50만) 두 줄, 혜택 · 식사권 줄
    n = await num("THE 1"); log(f"{t} THE 1 두 목표", "1월 필수 실적 · 30만 250,000원 남음" in n and "내년 식사권 · 이번 달 50만 450,000원 남음" in n, n)
    log(f"{t} 남은 혜택 · 식사권", "1월 할인 스타벅스 2번 · 택시 1번 · 공항 주차 1번" in n and "올해 식사권 신청 전" in n, n)
    h = flat(await pg.locator("[data-pane=cur] .cards-left").inner_text()); log(f"{t} 모두 채우려면 = 450,000 + 735,000", "1,185,000원" in h, h)
    await put(pg, [tx("스타벅스 강남", "2027-01-09", 12000, THE1), tx("스타벅스", "2027-01-09", 6000, THE1)]); n = await num("THE 1"); log(f"{t} 1만원 이상 스타벅스만 저절로 셈", "스타벅스 1번 · 택시 1번" in n, n)
    await info("THE 1"); await shot("info"); await overflow("카드 창")
    x = flat(await dlg.locator(".card-flow").inner_text()); log(f"{t} 흐름: 12월 달성 → 1월 할인 → 1월 필수 실적 → 내년 식사권", all(k in x for k in ["12월 실적 달성 30만원", "1월 할인 14,000원 남음", "1월 필수 실적 232,000원 남음", "68,000원 / 30만원 달성 시 2월 할인", "내년 식사권 실적 이번 달 432,000원 남음"]) and x.index("12월 실적") < x.index("1월 할인") < x.index("필수 실적") < x.index("내년 식사권"), x)
    import re
    x = flat(await dlg.locator(".card-flow").inner_text()); log(f"{t} 카드 창 문구는 명사형 (해요체 없음)", not re.search(r"(?<!필)요(?![가-힣])", x), x)
    sb = dlg.locator("[data-perk=starbucks]"); x = flat(await sb.inner_text()); log(f"{t} 혜택 줄에 어느 결제인지", "1/9 결제 2,000원 할인" in x and "1번 남음" in x, x)
    async def back(): await pg.keyboard.press("Escape"); await pg.wait_for_timeout(450)
    # 혜택을 누르면 결제와 연동: 제외 → 추가 → 다른 결제 추가 → 그 지출 열기
    await put(pg, [tx("커피", "2027-01-06", 11500, THE1)]); await sb.click(); await pg.wait_for_timeout(500); await shot("perk"); await overflow("혜택 창")
    pays = dlg.locator(".perk-pays"); others = dlg.locator(".perk-others"); stats = dlg.locator(".perk-stats")
    log(f"{t} 할인받은 결제 · 빠진 결제", "스타벅스 강남" in await pays.inner_text() and "커피" in await others.inner_text() and "1번 남음" in flat(await stats.inner_text()), flat(await others.inner_text()))
    await others.get_by_label("커피 1/6 추가").click(); await pg.wait_for_timeout(300); x = flat(await stats.inner_text()); log(f"{t} 커피를 넣으면 모두 사용", "1월 0번 남음" in x and "올해 10번 남음" in x and "커피" in await pays.inner_text() and await dlg.locator("[data-extra=add]").is_disabled(), x)
    await pays.get_by_label("커피 1/6 제외").click(); await pg.wait_for_timeout(300); await pays.get_by_label("스타벅스 강남 1/9 제외").click(); await pg.wait_for_timeout(300); log(f"{t} 모두 빼면 2번 남음", "1월 2번 남음" in flat(await stats.inner_text()))
    await dlg.locator("[data-extra=add]").click(); await pg.wait_for_timeout(300); log(f"{t} 기록에 없는 결제에서 사용", "기록에 없는 결제 1번" in flat(await pays.inner_text()) and "1월 1번 남음" in flat(await stats.inner_text()))
    await dlg.get_by_label("1월 기록에 없는 사용 제외").click(); await pg.wait_for_timeout(300); await others.get_by_label("스타벅스 강남 1/9 추가").click(); await pg.wait_for_timeout(300)
    x = [x for x in await pg.evaluate(CARDS) if x["id"] == THE1][0]; log(f"{t} 처음으로 돌아오면 저장된 것도 비움", x.get("picks", {}).get("starbucks", {}) == {} and not x["months"].get("2027-01", {}).get("uses", {}).get("starbucks"), str(x))
    # 기록에 없는 사용이 있어도 제외하면 횟수가 줄어요
    await dlg.locator("[data-extra=add]").click(); await pg.wait_for_timeout(300); await pays.get_by_label("스타벅스 강남 1/9 제외").click(); await pg.wait_for_timeout(300); x = flat(await pays.inner_text()); log(f"{t} 기록에 없는 사용 + 제외", "1월 1번 남음" in flat(await stats.inner_text()) and "기록에 없는 결제 1번" in x, x)
    await dlg.get_by_label("1월 기록에 없는 사용 제외").click(); await pg.wait_for_timeout(300); await others.get_by_label("스타벅스 강남 1/9 추가").click(); await pg.wait_for_timeout(300)
    await pays.locator(".pay-row button").first.click(); await pg.wait_for_timeout(500); log(f"{t} 결제를 누르면 그 지출", "스타벅스 강남" in str(v := await pg.evaluate("()=>[...document.querySelectorAll('input,textarea')].map(x=>x.value)")), str(v)); await back(); await back()
    await pg.evaluate("()=>{const S=window.__store;[...S.entries()].filter(([k,v])=>k.includes('/transactions/')&&v.memo==='커피').forEach(([k])=>S.delete(k));window.__fire();}"); await pg.wait_for_timeout(400)
    log(f"{t} 지난달을 알면 질문은 접힘", await dlg.locator("[data-met]").count() == 0)
    await dlg.locator(".ask-again").click(); await pg.wait_for_timeout(250); await dlg.locator("[data-met='0']").click(); await pg.wait_for_timeout(300); x = flat(await dlg.locator(".card-flow").inner_text()); log(f"{t} 지난달 미달이면 할인 없음 · 질문은 다시 접힘", "12월 실적 미달" in x and "스타벅스 1만원 이상 · 2,000원 할인 없음" in x and await dlg.locator("[data-met]").count() == 0, x)
    await dlg.locator(".ask-again").click(); await pg.wait_for_timeout(250); await dlg.locator("[data-met='300000']").click(); await pg.wait_for_timeout(300)
    await dlg.locator("[data-gift-row='2027']").click(); await pg.wait_for_timeout(450); await dlg.locator("[data-gift=asked]").click(); await pg.wait_for_timeout(300); x = flat(await dlg.locator(".info-gift").inner_text()); log(f"{t} 식사권 신청 완료 → 1년", "2028년 1월 15일까지" in x, x); await shot("info_gift"); await overflow("식사권")
    await dlg.locator("[data-gift=last]").click(); await pg.wait_for_timeout(700); x = flat(await dlg.locator(".year-benefits").inner_text()); log(f"{t} 작년 신청분 추가", "작년에 신청한 식사권 2027년 12월 31일까지" in x and "올해 식사권 2028년 1월 15일까지" in x, x)
    await dlg.locator("[data-gift-row='2026']").click(); await pg.wait_for_timeout(450); await dlg.locator("[data-gift=used]").click(); await pg.wait_for_timeout(300); await back(); log(f"{t} 사용 완료로 바꿔도 줄이 남고 받은 혜택에", await dlg.locator("[data-gift-row='2026']").count() == 1 and "152,000원" in flat(await dlg.locator(".info-received").inner_text()), flat(await dlg.locator(".info-received").inner_text()))
    await dlg.locator("[data-gift-row='2026']").click(); await pg.wait_for_timeout(450); await dlg.locator("[data-gift=delete]").click(); await pg.wait_for_timeout(300); await alert.locator("button", has_text="지우기").click(); await pg.wait_for_timeout(700); log(f"{t} 작년 식사권 삭제", await dlg.locator("[data-gift-row='2026']").count() == 0 and await dlg.locator(".card-flow").count() == 1)
    # 카드사 앱 금액으로 맞추기: 물어보고 · 다음에 적은 지출은 그대로 더해짐
    await dlg.locator("[data-fit=month]").click(); await pg.wait_for_timeout(300); await pg.fill("#cardFitMonth", "70000"); await dlg.locator(".money-edit button").click(); await pg.wait_for_timeout(300)
    m = flat(await alert.inner_text()); log(f"{t} 맞추기 전 → 후", "1월 이용금액 68,000원 → 70,000원" in m, m); await alert.locator("button", has_text="수정하기").click(); await pg.wait_for_timeout(500)
    # 1년을 먼저 맞추고 같은 달을 맞춰도 1년 금액은 맞춘 그대로
    await dlg.locator("[data-fit=year]").click(); await pg.wait_for_timeout(300); await pg.fill("#cardFitYear", "90000"); await dlg.locator(".money-edit button").click(); await pg.wait_for_timeout(300); await alert.locator("button", has_text="수정하기").click(); await pg.wait_for_timeout(500)
    await dlg.locator("[data-fit=month]").click(); await pg.wait_for_timeout(300); await pg.fill("#cardFitMonth", "75000"); await dlg.locator(".money-edit button").click(); await pg.wait_for_timeout(300); await alert.locator("button", has_text="수정하기").click(); await pg.wait_for_timeout(500)
    y = flat(await dlg.locator(".flow-year").inner_text()); log(f"{t} 1년 → 이번 달 순서로 맞춰도 두 번 안 더함", "90,000원 / 600만원" in y, y)
    for k, v in [("month", "70000"), ("year", "70000")]:
        await dlg.locator(f"[data-fit={k}]").click(); await pg.wait_for_timeout(300); await pg.fill("#cardFitMonth" if k == "month" else "#cardFitYear", v); await dlg.locator(".money-edit button").click(); await pg.wait_for_timeout(300)
        if await alert.count(): await alert.locator("button", has_text="수정하기").click()
        await pg.wait_for_timeout(500)
    x = flat(await dlg.locator(".flow-month").inner_text()); log(f"{t} 맞춘 차이", "기록 68,000원 · 반영한 차이 +2,000원" in x, x); y = flat(await dlg.locator(".flow-year").inner_text()); log(f"{t} 1년 실적에도", "70,000원 / 600만원" in y, y)
    await esc(); await put(pg, [tx("가전", "2027-01-10", 1310000, THE1)]); n = await num("THE 1"); log(f"{t} 채우면 '달성 ✓' 둘", " 1,380,000원 " in n and n.count("달성 ✓") == 2 and "올해 식사권 2028년 1월 15일까지" in n, n)
    s = await list_sum("THE 1", "year"); log(f"{t} 1년 내역 합계 (맞춘 2,000원 빼고)", s == 1378000, str(s))
    # 카드 창 → 고치기 → 지우기 취소 · 뒤로
    await info("THE 1"); await dlg.get_by_role("button", name="카드 정보 수정").click(); await pg.wait_for_timeout(500); log(f"{t} 고치기는 그 카드부터 · 목표 칸은 접힘", await pg.input_value("#cardFee") == "245,000" and await pg.locator("#cardMonthly").count() == 0)
    await pg.locator("#cardMoreBtn").click(); await pg.wait_for_timeout(400); log(f"{t} 펼치면 목표 칸", await pg.input_value("#cardMonthly") == "300,000"); await pg.select_option("#cardIssuedMonth", "06"); await submit.click(); await pg.wait_for_timeout(300)
    m = flat(await alert.inner_text()); log(f"{t} 발급한 달 전 → 후", "발급한 달 2024년 5월 → 2024년 6월" in m, m); await alert.locator("button", has_text="수정하기").click(); await pg.wait_for_timeout(600)
    x = [x for x in await pg.evaluate(CARDS) if x["id"] == THE1][0]; log(f"{t} 고쳐도 손으로 적은 혜택은 그대로 · 카드 창으로 돌아옴", x["issued"] == "2024-06" and x["gifts"]["2027"]["state"] == "asked" and x["months"]["2027-01"]["adj"] == 2000 and await dlg.locator(".flow-month").count() == 1, str(x)); await esc()
    # 신한: 실적에서 빠지는 결제 · 받은 할인 적기
    await put(pg, [tx("신한채우기", "2027-01-11", 458000, SH), tx("아파트 관리비", "2027-01-12", 210000, SH), tx("경은것", "2027-01-11", 686000, MI, spender="경은")])
    n = await num("신한"); log(f"{t} 관리비는 실적에서 빠짐 · 지난달을 물어봄", " 523,000원 " in n and "12월 실적 확인 필요" in n, n); s = await list_sum("신한", "skipped"); log(f"{t} 빠진 결제 내역", s == 210000, str(s))
    await info("신한"); await dlg.locator("[data-met='800000']").click(); await pg.wait_for_timeout(300); await shot("info_sh"); await overflow("신한 창"); await dlg.locator("[data-limit=daily]").click(); await pg.wait_for_timeout(450); await dlg.locator("[data-fit=got]").click(); await pg.wait_for_timeout(300); await pg.fill("#got_daily", "4500"); await shot("perk_sh"); await overflow("신한 혜택 창"); await dlg.locator(".money-edit button").click(); await pg.wait_for_timeout(300)
    await alert.locator("button", has_text="수정하기").click(); await pg.wait_for_timeout(500); await back(); x = flat(await dlg.locator("[data-limit=daily]").inner_text()); log(f"{t} 받은 할인 4,500 · 20,500 남음", "4,500원 할인 20,500원 남음" in x, x); await esc()
    # 지출만 적어도 할인이 저절로 (다이소 20,000 × 10% = 2,000)
    await new("다이소", 20000, "livingOther")
    if await on("신한") != "true": await pick("신한").click()
    await save(); b = await pg.locator("body").inner_text(); log(f"{t} 적으면 할인 예상 알림", "예상 할인 2,000원" in b)
    await info("신한"); x = flat(await dlg.locator("[data-limit=daily]").inner_text()); log(f"{t} 고친 금액에 새 할인이 더해짐", "6,500원 할인 18,500원 남음" in x, x); await dlg.locator("[data-limit=daily]").click(); await pg.wait_for_timeout(450); x = flat(await dlg.locator(".perk-pays").inner_text()); log(f"{t} 어느 결제에서 할인받았는지", "다이소" in x and "2,000원" in x, x); await esc()
    await pg.evaluate("()=>{const S=window.__store;[...S.entries()].filter(([k,v])=>k.includes('/transactions/')&&v.memo==='다이소').forEach(([k])=>S.delete(k));window.__fire();}"); await pg.wait_for_timeout(400)
    n = await num("신한"); log(f"{t} 홈에 남은 할인 (받은 4,500 + 12시에 적은 야근 식사 예상 1,000)", "1월 할인 44,500원 남음" in n, n)
    n = await num("& MILEAGE"); log(f"{t} 목표가 없으면 쓴 금액만", "686,000원" in n and await tile("& MILEAGE").locator(".progress-fill").count() == 0 and await tile("& MILEAGE").locator(".card-perks").count() == 0, n)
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
    await put(pg, [["cards/c1", {"name": "삼성 THE 1", "owner": "태형", "fee": 0, "feeMonth": 0, "feeDay": 0, "monthlyGoal": 300000, "yearlyGoal": 6000000, "yearlyName": "호텔 식사권", "yearlyFrom": 1, "createdAt": 1, "kind": "samsung-the1"}],
        tx("작년", "2026-12-31", 9000000, "c1"), tx("일월", "2027-01-02", 1000000, "c1"), tx("삼월", "2027-03-02", 1500000, "c1"), tx("칠월", "2027-07-02", 400000, "c1"), tx("팔월", "2027-08-02", 350000, "c1"),
        tx("삼월환불", "2027-08-03", -500000, "c1", refundOf="삼월")])
    await pg.wait_for_timeout(1500); tl = pg.locator("[data-pane=cur] .card-tile"); m = flat(await tl.inner_text())
    log("오래된 결제를 이번 달에 환불하면 이번 달 실적에서도 빠짐", "-150,000원" in m and "8월 필수 실적 · 30만 450,000원 남음" in m, m)
    log("지난달(7월) 40만원이라 물어보지 않고 혜택", "8월 할인 스타벅스 2번" in m, m)
    await tl.click(); await pg.wait_for_timeout(500); y = flat(await pg.locator("[role=dialog] .flow-year").inner_text()); log("오래된 달까지 올해 합계 (325 − 환불 50 = 275만)", "2,750,000원 / 600만원" in y, y)
    await pg.locator("[role=dialog] .open-year").click(); await pg.wait_for_timeout(500); s = flat(await pg.locator("[role=dialog] .tx-list-summary").inner_text()); log("올해 내역 합계도 같음", "2,750,000원" in s, s)
    while await pg.locator("[role=dialog]").count(): await pg.keyboard.press("Escape"); await pg.wait_for_timeout(400)
    await pg.locator("[data-tab=list]").click(); await pg.wait_for_timeout(500); await pg.locator("[data-tab=home]").click(); await pg.wait_for_timeout(700)
    r1 = await pg.evaluate("window.__reads.total"); await pg.locator("[data-tab=list]").click(); await pg.wait_for_timeout(400); await pg.locator("[data-tab=home]").click(); await pg.wait_for_timeout(700)
    log("탭을 오가도 다시 안 읽음", await pg.evaluate("window.__reads.total") == r1, f"처음 +{r1 - r0} (묶음 만들기 포함)")
    saved = await pg.evaluate("()=>JSON.stringify([...window.__store.entries()])"); await ctx.close()
    ctx, pg = await fresh(b, "2027-08-20", 390, "light"); r0 = await pg.evaluate("window.__reads.total")
    await pg.evaluate("(s)=>{JSON.parse(s).forEach(([k,v])=>window.__store.set(k,v));window.__fire();}", saved); await pg.wait_for_timeout(1500)
    r = await pg.evaluate("JSON.stringify(Object.entries(window.__reads.by).filter(([k])=>k.includes('Archives')||k.includes('cards')||k==='get:transactions'))")
    n = await pg.evaluate("window.__reads.by['get:monthArchives?__name__,__name__'] || 0"); log("묶음이 있으면 한 달에 1개씩만 읽음", 0 < n <= 5, r)
    await ctx.close()

FEES = "()=>[...window.__store.entries()].filter(([k])=>k.includes('/transactions/fee_')).map(([k,v])=>({id:k.split('/').pop(),...v}))"
async def fee(b, width, scheme):
    # 🔁 연회비: 등록하면 그날 지출로 한 번 · 지운 기록은 안 되살아남 · 지난 날짜는 안 남김 · 두 기기 동시
    t = f"[{width}-{scheme}] 연회비"
    ctx, pg = await fresh(b, "2027-01-15", width, scheme); dlg = pg.locator("[role=dialog]"); alert = pg.locator("[role=alertdialog]"); submit = pg.locator("#cardSubmitBtn")
    async def back(day):
        await pg.clock.set_system_time(f"{day}T09:00:00+09:00"); await pg.evaluate("()=>document.dispatchEvent(new Event('visibilitychange'))"); await pg.wait_for_timeout(900)
    async def reg(kind, amount, m, d):
        await dlg.locator(f"[data-preset={kind}]").click(); await pg.wait_for_timeout(300); await pg.fill("#cardFee", amount); await pg.select_option("#cardFeeMonth", m); await pg.select_option("#cardFeeDay", d); await submit.click(); await pg.wait_for_timeout(700)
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
    log(f"{t} 하루 지출 · 카드 실적엔 안 들어감", "오늘 0원" in flat(await spent.inner_text()) and "THE 1 0원" in await home_card(), flat(await spent.inner_text())[:60] + " | " + await home_card())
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
