import asyncio
from playwright.async_api import async_playwright
# 가짜 DB 화면 점검 (CLAUDE.md · e2e/scripts/README.md 참고)
import os
URL = os.environ.get("BUJA_URL", "http://localhost:4173/")
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
os.makedirs(OUT, exist_ok=True)
# 크롬 위치 (없으면 Playwright에 딸린 Chromium)
LAUNCH = {"args": ["--no-sandbox"], **({"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {})}
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(**LAUNCH)
        pg = await (await b.new_context(viewport={"width":390,"height":844}, device_scale_factor=2)).new_page(); pg.set_default_timeout(9000)
        errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
        await pg.goto(URL + "?bulk=60&slow=2500"); await pg.wait_for_timeout(3200)
        await pg.locator("[data-tab=analysis]").click(); await pg.locator("[data-sub=trend]").click()  # v3: 지출 흐름은 분석 › 흐름
        t = pg.locator("text=지출 흐름").first
        await t.scroll_into_view_if_needed(); await pg.wait_for_timeout(700)
        sk = await pg.locator(".skeleton").count()
        await pg.screenshot(path=os.path.join(OUT, f"ld_trend.png"))
        print("trend skeleton bars:", sk)
        await pg.wait_for_timeout(5500)
        print("after load skeletons:", await pg.locator(".skeleton").count())
        await pg.evaluate("window.scrollTo(0,0)")
        await pg.locator("[data-tab=home]").click()
        for _ in range(7): await pg.click("[aria-label='이전 달']"); await pg.wait_for_timeout(120)
        await pg.wait_for_timeout(500)
        tp = await pg.locator(".top-progress").count(); rows = await pg.locator("[role=status][aria-label='불러오는 중']").count()
        await pg.screenshot(path=os.path.join(OUT, f"ld_month.png"), full_page=False); print("month skeleton:", await pg.locator(".month-skeleton").count())
        print("old month: top progress", tp, "skeleton rows", rows)
        await pg.wait_for_timeout(3000)
        print("old month loaded: top progress", await pg.locator(".top-progress").count())
        await pg.click("[aria-label='전체 기간 검색']"); await pg.wait_for_timeout(600)
        await pg.screenshot(path=os.path.join(OUT, f"ld_search.png"))
        print("search dots:", await pg.locator(".loading-dots").count())
        await pg.keyboard.press("Escape"); await pg.wait_for_timeout(400)
        print(errs[:2])
        await b.close()
asyncio.run(main())
