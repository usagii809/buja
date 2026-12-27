# ⏳ 로딩 화면의 '업데이트 중이에요' (v3.2.173): 새 버전을 받는 척하면서 로딩 화면 · 새로고침 · 빨간 점 · 열 때 확인 기다리기를 봐요
import asyncio, os
from playwright.async_api import async_playwright
URL = os.environ.get("BUJA_URL", "http://localhost:4173/")
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out"); os.makedirs(OUT, exist_ok=True)
LAUNCH = {"args": ["--no-sandbox"], **({"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {"channel": "chromium"})}
ok_all = True
def log(name, ok, info=""):
    global ok_all; ok_all &= bool(ok); print(("✅" if ok else "❌"), name, info, flush=True)

# 가짜 서비스 워커: window.__sw('activated')처럼 상태를 바꿔요. __swFail이면 받기 실패
FAKE = """
  const t = new EventTarget(); const sw = { state: 'installing', postMessage() {}, addEventListener: (k, f) => t.addEventListener(k, f) };
  window.__sw = (s) => { sw.state = s; t.dispatchEvent(new Event('statechange')); };
  ServiceWorkerContainer.prototype.getRegistration = async () => ({ installing: sw, waiting: null,
    update: async () => { if (window.__swFail) throw new Error('offline'); } });
"""
SEED = """() => { const S = window.__store, B = 'ledgers/shared_household/', n = new Date(), ym = n.getFullYear() + '-' + String(n.getMonth() + 1).padStart(2, '0');
  S.set(B + 'profiles/u1', { name: '태형' }); S.set(B + 'profiles/u2', { name: '경은' });
  S.set(B + 'config/defaultBudget', { income: 4000000, foodIngredients: 400000, foodDining: 300000, foodCafe: 100000, livingOther: 200000 });
  [['마트', 'foodIngredients', 52000], ['카페', 'foodCafe', 6500], ['치킨', 'foodDining', 28000]].forEach(([memo, category, amount], i) =>
    S.set(B + 'transactions/t' + i, { date: ym + '-01', yearMonth: ym, category, amount, memo, spender: '태형', createdBy: 'u1', createdAt: i + 1 }));
  window.__fire(); }"""
LOOK = "window.__mark = 1; document.dispatchEvent(new Event('visibilitychange'))"  # 앱을 다시 볼 때

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(**LAUNCH)
        async def fresh(width=430, dark=False):
            ctx = await b.new_context(viewport={"width": width, "height": 844}, device_scale_factor=2, color_scheme="dark" if dark else "light")
            pg = await ctx.new_page(); pg.set_default_timeout(5000)
            await pg.add_init_script(FAKE)
            await pg.goto(URL); await pg.wait_for_timeout(1500)
            await pg.evaluate(SEED); await pg.wait_for_timeout(500)
            await pg.route("**/version.json*", lambda r: r.fulfill(status=200, content_type="application/json", body='{"version":"v9.9.99","builtAt":9999999999999}'))
            return ctx, pg
        card = lambda pg: pg.get_by_text("업데이트 중이에요", exact=True).count()
        dot = lambda pg: pg.locator(".update-dot").count()
        stay = lambda pg: pg.evaluate("window.__mark === 1")
        async def me(pg): await pg.locator("[data-tab=me]").click(); await pg.wait_for_timeout(500)

        # 1) 로딩 화면 모양 → 다 받으면 새로고침
        for width, dark in ((430, False), (390, True)):
            ctx, pg = await fresh(width, dark)
            await pg.evaluate(LOOK); await pg.wait_for_timeout(700)
            sp = pg.locator(".splash:not(.is-done)")
            box = await sp.bounding_box()
            full = box and box["x"] == 0 and box["y"] == 0 and box["width"] == width and box["height"] == 844
            sub = await sp.locator(".splash-sub").inner_text()
            icon = await sp.locator("img").evaluate("(i) => i.complete && i.naturalWidth > 0")
            log(f"{width}px 로딩 화면 그대로 · 부제목만 '업데이트 중이에요'", full and icon and sub == "업데이트 중이에요" and await sp.locator(".splash-title").inner_text() == "부자 가계부" and await stay(pg), sub)
            await pg.screenshot(path=f"{OUT}/updating_{width}{'_dark' if dark else ''}.png")
            await pg.evaluate("window.__sw('activated')"); await pg.wait_for_timeout(1800)
            log(f"{width}px 다 받으면 새로고침", not await stay(pg))
            await ctx.close()

        # 2) 받기 실패 → 로딩 화면 없이 빨간 점만
        ctx, pg = await fresh(); await me(pg)
        await pg.evaluate("window.__swFail = true;" + LOOK); await pg.wait_for_timeout(900)
        log("실패하면 새로고침 없이 점만", await stay(pg) and await card(pg) == 0 and await dot(pg) == 1)
        log("실패하면 '새 버전' 알림도 없음", await pg.get_by_text("이 나왔어요").count() == 0)
        # 설정 버튼으로 다시 → 로딩 화면이 뜨고, 도중에 망가지면 닫혀요
        await pg.evaluate("window.__swFail = false")
        await pg.locator("[data-tab=home]").click(); await pg.wait_for_timeout(400); await me(pg)
        await pg.get_by_text("지금 업데이트").click(); await pg.wait_for_timeout(400)
        log("'지금 업데이트'를 눌러도 로딩 화면", await card(pg) == 1)
        await pg.evaluate("window.__sw('redundant')"); await pg.wait_for_timeout(400)
        log("받다가 망가지면 로딩 화면만 닫힘", await stay(pg) and await card(pg) == 0 and await dot(pg) == 1)
        await ctx.close()

        # 3) 10초가 넘으면 로딩 화면를 닫고 점만 · 늦게 다 받아도 그대로
        ctx, pg = await fresh(); await me(pg)
        await pg.evaluate(LOOK); await pg.wait_for_timeout(9000)
        log("9초까지는 로딩 화면", await card(pg) == 1)
        await pg.wait_for_timeout(1800)
        log("10초가 넘으면 새로고침 없이 점만", await stay(pg) and await card(pg) == 0 and await dot(pg) == 1)
        await pg.evaluate("window.__sw('activated')"); await pg.wait_for_timeout(800)
        log("늦게 다 받아도 새로고침 안 함", await stay(pg))
        await ctx.close()

        # 4) 창이 열려 있으면(검색 = 입력 칸) 로딩 화면도 새로고침도 없음
        ctx, pg = await fresh(); await me(pg)
        await pg.locator("[data-quick=search]").click(); await pg.wait_for_timeout(600)
        await pg.evaluate(LOOK); await pg.wait_for_timeout(700)
        await pg.evaluate("window.__sw('activated')"); await pg.wait_for_timeout(700)
        log("창이 열려 있으면 로딩 화면도 새로고침도 없음", await stay(pg) and await card(pg) == 0 and await dot(pg) >= 1)
        await ctx.close()

        # 5) 창 없이 글자만 쓰는 중
        ctx, pg = await fresh()
        await pg.locator("[data-tab=list]").click(); await pg.wait_for_timeout(500)
        await pg.locator("main [aria-label='검색']").first.click(); await pg.wait_for_timeout(300)
        inp = pg.get_by_placeholder("사용처, 품목으로 찾기")
        await inp.focus()
        await pg.evaluate(LOOK); await pg.wait_for_timeout(700)
        log("글자를 쓰는 중이면 로딩 화면도 새로고침도 없음", await stay(pg) and await card(pg) == 0)
        # 6) 받는 도중에 쓰기 시작 → 로딩 화면이 닫히고, 다 쓴 뒤에도 새로고침 안 함
        await inp.blur()
        await pg.evaluate(LOOK); await pg.wait_for_timeout(600)
        had = await card(pg)
        await inp.focus(); await pg.keyboard.type("마트"); await pg.wait_for_timeout(300)
        log("받는 도중에 쓰기 시작하면 로딩 화면이 닫힘", had == 1 and await card(pg) == 0, f"전 {had}")
        await inp.blur(); await pg.evaluate("window.__sw('activated')"); await pg.wait_for_timeout(900)
        log("다 받아도 새로고침 안 하고 쓰던 글자 그대로", await stay(pg) and await inp.input_value() == "마트")
        await ctx.close()

        # 7) 앱을 열 때: 확인이 끝날 때까지 로딩 화면 (0.1초마다 화면 상태를 적어둬요)
        WATCH = """window.__log = []; setInterval(() => { if (!document.getElementById('root')?.childElementCount) return; const s = document.querySelector('.splash:not(.is-done)');
          const v = s ? s.querySelector('.splash-sub').textContent : 'open'; const l = window.__log; if (l[l.length - 1]?.v !== v) l.push({ v, t: performance.now() }); }, 100);"""
        SUB = "태형이와 경은이의 부자 되기 프로젝트"
        async def opening(delay, new, offline=False, abort=False):
            ctx = await b.new_context(viewport={"width": 430, "height": 844})
            pg = await ctx.new_page(); await pg.add_init_script(FAKE + WATCH)
            if offline: await pg.add_init_script("Object.defineProperty(navigator, 'onLine', { get: () => false })")
            async def ver(r):
                await asyncio.sleep(delay)
                try:
                    if abort: await r.abort()
                    else: await r.fulfill(status=200, content_type="application/json", body='{"version":"v9.9.99","builtAt":9999999999999}' if new else '{"version":"v0.0.1","builtAt":1}')
                except Exception: pass
            await pg.route("**/version.json*", ver)
            await pg.goto(URL); await pg.wait_for_timeout(5000)
            got = await pg.evaluate("window.__log"); return ctx, pg, [x["v"] for x in got], got
        ctx, pg, seen, got = await opening(2, False)
        log("확인이 2초 걸리면 그때까지 로딩 화면", seen == [SUB, "open"] and got[-1]["t"] > 1900, got); await ctx.close()
        ctx, pg, seen, got = await opening(2, True)
        log("새 버전이면 홈이 안 보이고 바로 '업데이트 중이에요'", seen == [SUB, "업데이트 중이에요"], got)
        await pg.evaluate("window.__sw('redundant')"); await pg.wait_for_timeout(700)
        log("열 때 받다가 망가지면 앱이 열림", await pg.evaluate("window.__log.at(-1).v") == "open" and await pg.locator(".splash").count() == 0); await ctx.close()
        ctx, pg, seen, got = await opening(4, True)
        log("3초가 넘으면 열고, 늦게 안 새 버전은 점만", seen == [SUB, "open"] and 2900 < got[-1]["t"] < 4000 and await dot(pg) == 1, got); await ctx.close()
        for name, kw in (("오프라인", {"offline": True}), ("확인 실패", {"abort": True})):
            ctx, pg, seen, got = await opening(0, False, **kw)
            log(f"{name}: 안 기다리고 열림", seen[-1] == "open" and got[-1]["t"] < 2500, got); await ctx.close()
        await b.close()

asyncio.run(main())
print("ALL OK" if ok_all else "SOME FAILED")
