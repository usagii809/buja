import asyncio, datetime, os
from playwright.async_api import async_playwright
# 🗓️ 달 · 해가 바뀔 때 + 오래된 기록 (v3.2.150): 시계를 돌려서 봐요
URL = os.environ.get("BUJA_URL", "http://localhost:4173/")
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out"); os.makedirs(OUT, exist_ok=True)
LAUNCH = {"args": ["--no-sandbox"], **({"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {})}
KST = datetime.timezone(datetime.timedelta(hours=9))
t = lambda *a: datetime.datetime(*a, tzinfo=KST)
bad = []
def log(name, ok, info=""):
    print("✅" if ok else "❌", name, info, flush=True)
    if not ok: bad.append(name)
B = "ledgers/shared_household/"
PROF = "()=>{const S=window.__store,B='ledgers/shared_household/';S.set(B+'profiles/u1',{name:'태형'});S.set(B+'profiles/u2',{name:'경은'});window.__fire();}"
BACK = "()=>document.dispatchEvent(new Event('visibilitychange'))"

async def go(pg, ms=1500):
    await pg.clock.run_for(ms); await pg.wait_for_timeout(200)
async def fresh(b, when, q="", width=390):
    ctx = await b.new_context(viewport={"width": width, "height": 844}, timezone_id="Asia/Seoul", locale="ko-KR")
    pg = await ctx.new_page(); pg.set_default_timeout(6000)
    pg.on("pageerror", lambda e: log("페이지 오류", False, str(e)[:120]))
    await pg.clock.install(time=when); await pg.goto(URL + q); await go(pg, 2500)
    await pg.evaluate(PROF); await go(pg, 800)
    return ctx, pg
async def put(pg, path, d):
    await pg.evaluate("([p,d])=>{window.__store.set(p,d);window.__fire();}", [B + path, d]); await go(pg, 500)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(**LAUNCH)
        # 켜둔 채 해가 바뀌면
        ctx, pg = await fresh(b, t(2026, 12, 31, 22))
        await pg.clock.set_system_time(t(2027, 1, 1, 9)); await pg.evaluate(BACK); await go(pg)
        h = await pg.locator("h1").first.inner_text(); log("1월 1일에 돌아오면 1월 화면", h == "2027년 1월", h)
        await pg.locator(".tab-add").click(); await go(pg)
        d = await pg.locator("#expenseDate").input_value(); log("＋ 기본 날짜는 오늘", d == "2027-01-01", d)
        await ctx.close()
        # 지난 달을 보고 있었으면 그대로
        ctx, pg = await fresh(b, t(2026, 12, 31, 22))
        await pg.get_by_label("이전 달").first.click(); await go(pg)
        await pg.clock.set_system_time(t(2027, 1, 1, 9)); await pg.evaluate(BACK); await go(pg)
        h = await pg.locator("h1").first.inner_text(); log("지난 달을 보던 중이면 그대로", h == "2026년 11월", h)
        await ctx.close()
        # 기록 창이 열려 있으면 적던 내용은 그대로, 닫으면 새 달로
        ctx, pg = await fresh(b, t(2026, 12, 31, 22))
        await pg.locator(".tab-add").click(); await go(pg); await pg.locator("#expenseMemo").fill("적던 것")
        await pg.clock.set_system_time(t(2027, 1, 1, 9)); await pg.evaluate(BACK); await go(pg)
        m = await pg.locator("#expenseMemo").input_value(); h1 = await pg.locator("h1").first.inner_text()
        await pg.keyboard.press("Escape"); await go(pg)
        h2 = await pg.locator("h1").first.inner_text(); log("창이 열려 있으면 닫은 뒤에", (m, h1, h2) == ("적던 것", "2026년 12월", "2027년 1월"), f"{m} · {h1} → {h2}")
        await ctx.close()
        # 말일 정기 결제를 아무도 안 열어서 못 남겼으면
        ctx, pg = await fresh(b, t(2027, 1, 1, 9))
        await put(pg, "recurring/last", {"memo": "말일결제", "amount": 77000, "day": 31, "category": "livingOther", "spender": "공동", "postedMonths": [], "createdAt": int(t(2026, 12, 5).timestamp() * 1000)}); await go(pg, 2500)
        r = await pg.evaluate("()=>[...window.__store.entries()].filter(([k])=>k.includes('/transactions/rec_last')).map(([k,v])=>v.date)")
        log("못 남긴 말일 정기 결제는 12월 31일로", r == ["2026-12-31"], str(r))
        await ctx.close()
        # 오래된 결제 + 환불
        ctx, pg = await fresh(b, t(2026, 12, 24, 10))
        await put(pg, "transactions/old1", {"date": "2026-03-10", "yearMonth": "2026-03", "category": "livingOther", "amount": 90000, "memo": "옛날가게", "spender": "공동", "createdBy": "u1", "createdAt": 1773100000000})
        await put(pg, "transactions/old1r", {"date": "2026-03-12", "yearMonth": "2026-03", "category": "livingOther", "amount": -90000, "memo": "옛날가게", "spender": "공동", "refundOf": "old1", "createdBy": "u1", "createdAt": 1773200000000})
        await pg.locator("#openSearchBtn").first.click(); await go(pg)
        await pg.locator("#searchAllInput").fill("옛날가게"); await go(pg); await pg.locator(".search-row").nth(1).click(); await go(pg)
        x = await pg.locator(".refund-btn").inner_text(); n = await pg.locator(".refund-cancel-btn").count()
        log("오래된 결제도 환불된 걸 알아요", "전액 환불됐어요" in x and n == 1, x)
        await pg.get_by_role("button", name="지우기", exact=True).click(); await go(pg, 400)
        x = await pg.locator("[role=alertdialog]").inner_text(); log("지우면 환불도 같이", "환불도 같이 지우기" in x)
        await ctx.close()
        # 연간 결산 내역에서 지우기 (최근 · 오래된 기록) → 되돌리기
        ctx, pg = await fresh(b, t(2026, 12, 24, 10))
        await put(pg, "transactions/old2", {"date": "2026-02-10", "yearMonth": "2026-02", "category": "foodDining", "amount": 40000, "memo": "옛날식당", "spender": "공동", "createdBy": "u1", "createdAt": 1770700000000})
        await pg.locator("[data-tab=me]").click(); await go(pg); await pg.locator("[data-quick=year]").click(); await go(pg, 2500)
        await pg.locator(".year-cat", has_text="외식").click(); await go(pg)
        head = lambda: pg.locator(".tx-list-summary").inner_text()
        got = [(await head()).split("\n")[0]]
        for memo in ("옛날식당", "회식"):
            await pg.locator("[role=dialog] .tx-row", has_text=memo).first.click(); await go(pg)
            await pg.get_by_role("button", name="지우기", exact=True).click(); await go(pg, 400)
            await pg.locator("[role=alertdialog] button", has_text="지우기").click(); await go(pg); got.append((await head()).split("\n")[0])
        log("연간 결산 내역에서 지우면 바로 빠져요", got == ["4건", "3건", "2건"], " → ".join(got))
        await ctx.close()
        # 오래된 달을 고치면 월별 그래프도
        ctx, pg = await fresh(b, t(2026, 12, 24, 10), "?bulk=30")
        await pg.locator("[data-tab=analysis]").click(); await go(pg); await pg.locator("[data-sub=trend]").click(); await go(pg, 2500)
        await pg.get_by_role("button", name="1년").click(); await go(pg)
        bar = "()=>document.querySelector('button[aria-label^=\"2026년 3월\"]')?.getAttribute('aria-label').replace(/\\D/g,'').slice(5)"
        a = int(await pg.evaluate(bar))
        await pg.evaluate("()=>window.__buja.addExpense({date:'2026-03-10',category:'livingOther',spender:'공동',amount:5000000,memo:'시험',items:'',company:false,gift:false},'u1')"); await go(pg, 2000)
        z = int(await pg.evaluate(bar)); log("오래된 달을 고치면 그래프도 바뀌어요", z - a == 5000000, f"{a:,} → {z:,}")
        await ctx.close()
        # 긴 알림
        for w in (320, 390, 430):
            ctx, pg = await fresh(b, t(2026, 12, 24, 10), "", w)
            r = await pg.evaluate("()=>{const m=document.querySelector('.toast-msg');m.textContent=\"🔔 알림을 켰어요. 알림을 받을 수 있는 기기에서 '이 기기에서도 받기'를 눌러주세요\";const r=m.parentElement.getBoundingClientRect();return [Math.round(r.left),Math.round(r.right)]}")
            log(f"긴 알림이 화면 안에 ({w}px)", r[0] >= 0 and r[1] <= w, str(r))
            await pg.evaluate("()=>document.querySelector('.toast-msg').closest('[aria-live]').classList.replace('opacity-0','opacity-100')"); await pg.wait_for_timeout(200)
            await pg.screenshot(path=os.path.join(OUT, f"toast_{w}.png"))
            await ctx.close()
        await b.close()
    print("ALL OK" if not bad else f"❌ {len(bad)}개")
    raise SystemExit(1 if bad else 0)
asyncio.run(main())
