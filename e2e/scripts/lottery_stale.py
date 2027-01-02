import asyncio, os, sys
from playwright.async_api import async_playwright
# 🎟️ 실시간 연결이 막혀도 긁은 복권이 홈에 바로 (v3.6.201)
URL = os.environ.get("BUJA_URL", "http://localhost:4173/")
LAUNCH = {"args": ["--no-sandbox"], **({"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {})}
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out"); os.makedirs(OUT, exist_ok=True)
results = []
def log(name, ok, info=""):
    results.append((name, ok)); print(("✅" if ok else "❌"), name, info, flush=True)

# 오늘 내 복권을 서버에만 넣기 (구독에는 소식이 안 가요)
PUT = """(revealed) => { const d = new Date(), p = (n) => String(n).padStart(2, '0');
  const date = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  window.__store.set(`ledgers/shared_household/lottery/${date}_u1`, { uid: 'u1', date, symbols: ['💎','💎','💎'], tier: 'prize', rank: 2, prize: '안마', revealed, createdAt: Date.now() }); }"""
MINE = "() => [...window.__store].filter(([k]) => k.includes('/lottery/') && k.endsWith('_u1')).map(([, v]) => v)[0]"

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(**LAUNCH)
        async def open_app():
            ctx = await b.new_context(viewport={"width": 430, "height": 900}, has_touch=True, is_mobile=True)
            pg = await ctx.new_page(); pg.set_default_timeout(5000)
            pg.errs = []; pg.on("pageerror", lambda e: pg.errs.append(str(e)))
            await pg.goto(URL); await pg.wait_for_timeout(1800)
            await pg.evaluate("window.__mute = '/lottery'")
            return pg, pg.get_by_label("오늘의 복권 열기")
        close = lambda pg: pg.get_by_label("닫기", exact=True).tap()

        pg, card = await open_app()
        await pg.evaluate(PUT, False)
        await card.get_by_text("긁기", exact=True).tap(); await pg.wait_for_timeout(500)
        await pg.get_by_text("한 번에 열기").tap(); await pg.wait_for_timeout(300)
        await close(pg); await pg.wait_for_timeout(500)
        txt = await card.inner_text()
        log("긁고 닫으면 홈 카드가 바로 결과로", "도착했어요" not in txt and "2등" in txt, txt.replace("\n", " / "))
        log("쿠폰 수도 바로", "쿠폰 1" in txt)
        log("서버에도 긁음으로 저장", (await pg.evaluate(MINE))["revealed"] is True)
        if "쿠폰 1" in txt:
            await pg.get_by_label("쿠폰함 열기").tap(); await pg.wait_for_timeout(500)
            await pg.get_by_role("button", name="쓰기").first.tap(); await pg.wait_for_timeout(400)
            ask = pg.get_by_role("button", name="쓰기").last
            if not (await pg.evaluate(MINE)).get("usedAt"): await ask.tap(); await pg.wait_for_timeout(500)
            await close(pg); await pg.wait_for_timeout(500)
            log("쿠폰을 쓰면 수가 바로 줄어듦", "쿠폰 0" in await card.inner_text() and bool((await pg.evaluate(MINE)).get("usedAt")))
        log("페이지 오류 없음", not pg.errs, " | ".join(pg.errs)[:200])

        pg, card = await open_app()
        await pg.evaluate(PUT, True)
        before = await card.inner_text()
        await pg.evaluate("document.dispatchEvent(new Event('visibilitychange'))"); await pg.wait_for_timeout(3600)
        log("다른 기기에서 긁은 것은 앱으로 돌아오면 반영", "도착했어요" in before and "2등" in await card.inner_text())

        pg, card = await open_app()
        await pg.evaluate(PUT, False)
        await card.get_by_text("긁기", exact=True).tap(); await pg.wait_for_timeout(500)
        # 저장만 거절
        await pg.evaluate("() => { const set = window.__store.set.bind(window.__store); window.__store.set = (k, v) => { if (k.includes('/lottery/')) throw new Error('denied'); return set(k, v); }; }")
        await pg.get_by_text("한 번에 열기").tap(); await pg.wait_for_timeout(300)
        await close(pg); await pg.wait_for_timeout(500)
        log("저장이 거절되면 긁기 전으로", "긁다 만 복권" in await card.inner_text())

        # ⏳ 답이 안 올 때 [다시 시도] (v3.7.203). HOLD: 서버 답을 붙잡아 두고, __free(i, 실패?)로 나중에 보내기
        for late_fail in (False, True):
            tag = "늦은 실패" if late_fail else "늦은 답"
            pg, card = await open_app()
            await pg.evaluate("""() => { const st = window.setTimeout; window.__held = []; window.__hold = true;
              window.setTimeout = (f, ms, ...a) => window.__hold && ms === 30 ? window.__held.push(f) : st(f, ms, ...a);
              const get = window.__store.get.bind(window.__store);
              window.__store.get = (k) => { if (window.__bad && String(k).includes('/lottery/')) throw new Error('net'); return get(k); };
              window.__free = (i, bad) => { window.__bad = bad; window.__held[i](); st(() => { window.__bad = false; }, 20); }; }""")
            retry = pg.get_by_role("button", name="다시 시도")
            await card.get_by_text("긁기", exact=True).tap(); await pg.wait_for_timeout(8500)
            log(f"[{tag}] 10초 전엔 버튼 없음", await retry.count() == 0 and await pg.get_by_text("꺼내는 중").count() == 1)
            await pg.wait_for_timeout(2200)
            log(f"[{tag}] 10초 넘으면 [다시 시도]", await retry.count() == 1)
            await pg.screenshot(path=f"{OUT}/lottery_retry.png")
            await retry.tap(); await pg.wait_for_timeout(300)
            log(f"[{tag}] 누르면 다시 꺼내는 중", await retry.count() == 0 and await pg.evaluate("window.__held.length") == 2)
            await pg.wait_for_timeout(10300)
            log(f"[{tag}] 또 안 나오면 버튼이 다시", await retry.count() == 1)
            await pg.evaluate("window.__hold = false")
            await retry.tap(); await pg.wait_for_timeout(500)
            log(f"[{tag}] 답이 오면 복권이 나옴", await pg.locator("canvas").count() == 1 and await retry.count() == 0)
            await pg.get_by_text("한 번에 열기").tap(); await pg.wait_for_timeout(500)
            mine = await pg.evaluate(MINE)
            await pg.evaluate("(bad) => { window.__free(0, bad); window.__free(1, bad); }", late_fail); await pg.wait_for_timeout(700)
            after = await pg.evaluate("() => [...window.__store].filter(([k]) => k.includes('/lottery/') && k.endsWith('_u1')).map(([, v]) => v)")
            log(f"[{tag}] 창 · 긁은 결과 그대로", await pg.locator(".lottery-result").count() == 1 and await pg.locator("canvas").count() == 0)
            log(f"[{tag}] 복권은 처음 그 한 장", after == [mine] and mine["revealed"] is True)
            log(f"[{tag}] 페이지 오류 없음", not pg.errs, " | ".join(pg.errs)[:200])
        await b.close()
    bad = [r[0] for r in results if not r[1]]
    print("\nFAILED:", bad)
    sys.exit(1 if bad else 0)

asyncio.run(main())
