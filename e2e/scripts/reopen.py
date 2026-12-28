import asyncio, os, sys
from playwright.async_api import async_playwright
# 🔁 닫고 다시 열기 (v3.2.178): 왼쪽 끝에서 밀어 닫은 직후에도 열림 · 닫은 복권 창의 늦은 실패가 새 창을 안 닫음
URL = os.environ.get("BUJA_URL", "http://localhost:4173/")
LAUNCH = {"args": ["--no-sandbox"], **({"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {})}
results = []
def log(name, ok, info=""):
    results.append((name, ok)); print(("✅" if ok else "❌"), name, info, flush=True)

# 처음 연 복권만 3초 뒤에 실패하게
SLOW = """() => { const st = window.setTimeout; window.__slow = true;
  window.setTimeout = (f, ms, ...a) => window.__slow && ms === 30
    ? st(() => { window.__bad = true; try { f(...a); } finally { st(() => { window.__bad = false; }, 5); } }, 3000) : st(f, ms, ...a);
  const get = window.__store.get.bind(window.__store);
  window.__store.get = (k) => { if (window.__bad && String(k).includes('/lottery/')) throw new Error('net'); return get(k); }; }"""

async def run(width):
    async with async_playwright() as p:
        b = await p.chromium.launch(**LAUNCH)
        ctx = await b.new_context(viewport={"width": width, "height": 800}, has_touch=True, is_mobile=True)
        pg = await ctx.new_page(); pg.set_default_timeout(5000)
        errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        await pg.goto(URL); await pg.wait_for_timeout(1800)
        cdp = await ctx.new_cdp_session(pg)
        wait = pg.wait_for_timeout
        btn = pg.get_by_label("오늘의 복권 열기").locator("button").last
        dialog = pg.locator("[role=dialog]:not([aria-hidden])")
        async def swipe():
            await cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": 20, "y": 500}]})
            for i in range(1, 12):
                await cdp.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": 20 + i * 30, "y": 500}]}); await wait(12)
            await cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})

        await btn.tap(); await wait(700)
        box = await btn.bounding_box()
        await swipe(); await wait(260)
        await pg.touchscreen.tap(box["x"] + box["width"] - 30, box["y"] + box["height"] / 2); await wait(700)
        log(f"[{width}] 밀어 닫고 바로 눌러도 열림", await dialog.count() == 1 and await pg.locator("canvas").count() == 1)
        await pg.get_by_label("닫기", exact=True).tap(); await wait(500)

        await pg.reload(); await wait(1800)
        await pg.evaluate(SLOW)
        await btn.tap(); await wait(600)
        await pg.get_by_label("닫기", exact=True).tap(); await wait(500)
        await pg.evaluate("window.__slow = false")
        await btn.tap(); await wait(3200)
        log(f"[{width}] 닫은 창의 늦은 실패가 새 창을 안 닫음", await dialog.count() == 1 and await pg.get_by_text("불러오지 못했어요").count() == 0)
        log(f"[{width}] 페이지 오류 없음", not errs, " | ".join(errs)[:200])
        await b.close()

async def main():
    for w in (430, 390):
        await run(w)
    bad = [r[0] for r in results if not r[1]]
    print("\nFAILED:", bad)
    sys.exit(1 if bad else 0)

asyncio.run(main())
