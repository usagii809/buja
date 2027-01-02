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
        ctx = await b.new_context(viewport={"width":390,"height":844}, device_scale_factor=2)
        pg = await ctx.new_page(); pg.set_default_timeout(5000)
        errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
        await pg.goto(URL); await pg.wait_for_timeout(2000)
        # 가짜 DB 기본 기록은 11월 날짜라, 이번 달 기록을 하나 넣어둬요 (12월 이후에도 '기록 눌러서 고치기'를 볼 수 있게)
        await pg.evaluate("""()=>{const S=window.__store,B='ledgers/shared_household/',d=new Date(),p=n=>String(n).padStart(2,'0');
          const date=d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate());
          S.set(B+'transactions/offline1',{date,yearMonth:date.slice(0,7),category:'foodCafe',amount:4500,memo:'오프라인카페',spender:'태형',createdBy:'u1',createdAt:Date.now()});window.__fire();}""")
        await pg.wait_for_timeout(500)
        before = await pg.locator(".offline-banner").count()
        await ctx.set_offline(True); await pg.wait_for_timeout(400)
        banner = await pg.locator(".offline-banner").inner_text()
        await pg.get_by_role("button", name="지출 기록").click(force=True); await pg.wait_for_timeout(400)
        sheet_opened = await pg.locator("[role=dialog]").count()
        body = await pg.locator("body").inner_text()
        await pg.screenshot(path=os.path.join(OUT, f"offline.png"))
        # 기록 눌러서 수정 시도 → 저장 막힘 (기록은 내역 탭)
        await pg.locator("[data-tab=list]").click(); await pg.wait_for_timeout(400)
        row = pg.locator(".tx-row").first
        await row.click(); await pg.wait_for_timeout(400)
        await pg.fill("#expenseAmount", "9999"); await pg.locator("button[type=submit][form=expenseForm]").click(); await pg.wait_for_timeout(400)
        still_open = await pg.locator("[role=dialog]").count()
        url_same = URL.split("//")[-1].split("/")[0] in pg.url
        await pg.keyboard.press("Escape"); await pg.wait_for_timeout(400)
        # 다시 연결
        await ctx.set_offline(False); await pg.wait_for_timeout(500)
        after = await pg.locator(".offline-banner").count()
        body2 = await pg.locator("body").inner_text()
        print("banner before:", before, "| offline banner:", banner, "| FAB opened sheet:", sheet_opened, "| toast shown:", "저장할 수 없어요" in body)
        print("edit save blocked (sheet still open):", still_open, "page not reloaded:", url_same)
        print("after reconnect banner:", after, "| reconnect toast:", "다시 연결됐어요" in body2)
        # 약한 신호: 폰은 '연결됨'인데 서버 답이 없음 (fromCache) → 10초 뒤 오프라인
        await pg.evaluate("window.__offline = true; window.__fire()"); await pg.wait_for_timeout(10800)
        weak = await pg.locator(".offline-banner").count()
        await pg.evaluate("window.__offline = false; window.__fire()"); await pg.wait_for_timeout(600)
        print("weak signal → offline after 10s:", weak, "| recovered:", await pg.locator(".offline-banner").count()==0, errs[:2])
        await b.close()
asyncio.run(main())
