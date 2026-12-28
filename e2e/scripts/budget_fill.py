import asyncio, datetime, os
from playwright.async_api import async_playwright
# 📊 예산 설정 '○~○월 평균으로 채우기' (v3.2.152)
URL = os.environ.get("BUJA_URL", "http://localhost:4173/")
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out"); os.makedirs(OUT, exist_ok=True)
LAUNCH = {"args": ["--no-sandbox"], **({"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {})}
KST = datetime.timezone(datetime.timedelta(hours=9))
bad = []
def log(name, ok, info=""):
    print("✅" if ok else "❌", name, info, flush=True)
    if not ok: bad.append(name)
async def ok_edit(pg):
    """✏️ v3.2.179: 수정 확인 창이 뜨면 '수정하기'"""
    await pg.wait_for_timeout(250)
    b = pg.locator("[role=alertdialog] button", has_text="수정하기")
    if await b.count(): await b.click(); await pg.wait_for_timeout(800)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(**LAUNCH)
        for w in (390, 320):
            ctx = await b.new_context(viewport={"width": w, "height": 844}, timezone_id="Asia/Seoul", locale="ko-KR", device_scale_factor=2)
            pg = await ctx.new_page(); pg.set_default_timeout(6000); pg.on("pageerror", lambda e: log("페이지 오류", False, str(e)[:120]))
            await pg.clock.install(time=datetime.datetime(2026, 12, 24, 10, tzinfo=KST)); await pg.goto(URL)
            async def go(ms=800): await pg.clock.run_for(ms); await pg.wait_for_timeout(200)
            await go(2500)
            await pg.evaluate("()=>{const S=window.__store,B='ledgers/shared_household/';S.set(B+'profiles/u1',{name:'태형'});S.set(B+'profiles/u2',{name:'경은'});window.__fire();}"); await go()
            await pg.locator(".budget-default").click(); await go()
            btn = pg.locator(".budget-fill"); txt = await btn.inner_text() if await btn.count() else ""
            log(f"[{w}] 채우기 버튼", "9~11월 평균으로 채우기" in txt, txt)
            val = lambda k: pg.locator(f"#edit_{k}").input_value()
            before = await val("foodDining"); inc = await val("income")
            await btn.click(); await go(300)
            # 가짜 DB: 외식 (30만 + 10만 + 20만) ÷ 3 = 20만 · 교통비 6만 ÷ 3 = 2만
            got = (await val("foodDining"), await val("livingTransport"), await val("income"))
            log(f"[{w}] 쓴 항목만 채워요 · 수입은 그대로", got == ("200,000", "20,000", inc), str(got))
            await pg.screenshot(path=os.path.join(OUT, f"budget_fill_{w}.png"))
            log(f"[{w}] 저장 전엔 그대로", await pg.evaluate("()=>window.__store.get('ledgers/shared_household/config/defaultBudget').foodDining") == 150000)
            await pg.get_by_role("button", name="되돌리기").click(); await go(300)
            log(f"[{w}] 되돌리기", await val("foodDining") == before, await val("foodDining"))
            await btn.click(); await go(300); await pg.locator("button[form=budgetForm]").click(); await go(1500)
            await ok_edit(pg)
            s = await pg.evaluate("()=>window.__store.get('ledgers/shared_household/config/defaultBudget').foodDining"); log(f"[{w}] 저장하면 반영", s == 200000, str(s))
            await ctx.close()
        await b.close()
    print("ALL OK" if not bad else f"❌ {len(bad)}개"); raise SystemExit(1 if bad else 0)
asyncio.run(main())
