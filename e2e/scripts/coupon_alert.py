import asyncio, os, sys
from playwright.async_api import async_playwright
# 🎫 상대가 쿠폰을 쓰면 알림 창 (v3.2.145): 흰 창 + 반투명 배경 · 쿠폰함과 같은 쿠폰 · [확인]으로만 닫힘 · 한 장씩 · 다른 기기에서 확인하면 닫힘 · 적던 내용 그대로 · 예전 쿠폰은 안 뜸
URL = os.environ.get("BUJA_URL", "http://localhost:4173/")
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
os.makedirs(OUT, exist_ok=True)
LAUNCH = {"args": ["--no-sandbox"], **({"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {})}
results = []
def log(name, ok, info=""):
    results.append((name, ok, info)); print(("✅" if ok else "❌"), name, info, flush=True)

SET = """([id, d]) => { const S = window.__store, P = 'ledgers/shared_household/lottery/' + id; S.set(P, { ...(S.get(P) || {}), ...d }); window.__fire(); }"""
def ticket(uid, tier="prize", symbol="💎", prize="💆 어깨 안마 10분 이용권", **kw):
    return {"uid": uid, "date": "2026-12-20", "symbols": [symbol] * 3, "tier": tier, "rank": 2, "prize": prize, "revealed": True, **kw}

async def run(width, height, scheme):
    async with async_playwright() as p:
        b = await p.chromium.launch(**LAUNCH)
        ctx = await b.new_context(viewport={"width": width, "height": height}, device_scale_factor=2, color_scheme=scheme, has_touch=True, is_mobile=True)
        pg = await ctx.new_page(); pg.set_default_timeout(5000)
        errs = []
        pg.on("pageerror", lambda e: errs.append("PAGEERR " + str(e)))
        pg.on("console", lambda m: errs.append("CONSOLE " + m.text) if m.type == "error" and "Failed to load resource" not in m.text else None)
        cdp = await ctx.new_cdp_session(pg)
        tag = f"{width}-{scheme}"
        box, ok = pg.locator(".coupon-alert"), pg.locator(".coupon-alert-ok")
        wait = pg.wait_for_timeout
        now = lambda: pg.evaluate("Date.now()")
        put = lambda id, d: pg.evaluate(SET, [id, d])
        seen = lambda id: pg.evaluate("(id) => window.__store.get('ledgers/shared_household/lottery/' + id).usedSeenAt || 0", id)
        shot = lambda name: pg.screenshot(path=os.path.join(OUT, f"{tag}_coupon_{name}.png"))
        async def fits():
            return await pg.evaluate("""() => { const a = document.querySelector('.coupon-alert'), r = a.getBoundingClientRect(), c = a.querySelector('.coupon-alert-card').getBoundingClientRect(), n = a.querySelector('.coupon-name');
              const full = r.left === 0 && r.top === 0 && Math.round(r.width) === innerWidth && Math.round(r.height) === innerHeight && a.contains(document.elementFromPoint(innerWidth / 2, 4)) && a.contains(document.elementFromPoint(innerWidth / 2, innerHeight - 4));
              const card = c.left > 0 && c.right < innerWidth && c.top > 0 && c.bottom < innerHeight && c.width <= 320 && Math.abs((c.left + c.right) / 2 - innerWidth / 2) < 2 && Math.abs((c.top + c.bottom) / 2 - innerHeight / 2) < 2;
              return full && card && n.scrollWidth <= n.clientWidth && !!a.querySelector('.coupon.border-dashed'); }""")
        try:
            await pg.goto(URL); await wait(1800)
            await pg.evaluate("()=>{const S=window.__store,B='ledgers/shared_household/';S.set(B+'profiles/u1',{name:'태형',prefs:{pushMute:['coupon']}});S.set(B+'profiles/u2',{name:'경은'});window.__fire();}")
            await put("old", ticket("u2", usedAt=1766000000000))
            await put("mine", ticket("u1", usedAt=await now()))
            await put("c1", ticket("u2")); await put("c2", ticket("u2", "jackpot", "7", "치맥")); await put("c3", ticket("u2", "love", "💖", "뽀뽀"))
            await wait(500)
            log(f"[{tag}] 예전에 쓴 쿠폰 · 내가 쓴 쿠폰 · 안 쓴 쿠폰은 안 떠요", await box.count() == 0)

            # 기록을 적던 중에 상대가 쿠폰을 씀 (알림 종류에서 쿠폰을 꺼뒀어도 떠요)
            await pg.locator("[aria-label='지출 기록']").click(); await wait(500)
            memo = pg.locator("#expenseMemo")
            await memo.fill("적던 내용"); await memo.focus()
            await put("c1", {"usedAt": await now()}); await box.wait_for()
            await ok.click(force=True)  # 뜨자마자 눌린 것
            await wait(150)
            log(f"[{tag}] 뜨자마자 눌린 건 안 받아요", await box.count() == 1 and not await seen("c1"))
            await wait(500)
            txt = await box.inner_text()
            log(f"[{tag}] 문구", all(s in txt for s in ["경은 님이 쿠폰을 썼어요", "💆 어깨 안마 10분 이용권", "내 차례예요 😇"]), txt.replace("\n", " / "))
            log(f"[{tag}] 가운데 창 · 이름 안 잘림", await fits()); await shot("prize")
            await pg.mouse.click(8, 8); await pg.keyboard.press("Escape"); await pg.keyboard.press("Enter"); await pg.keyboard.type("x"); await wait(300)
            log(f"[{tag}] 바깥 · ESC · 엔터 · 글자로 안 닫힘", await box.count() == 1 and await pg.locator("[role=dialog]").count() == 1)
            await ok.click(); await wait(350)
            log(f"[{tag}] 확인 → 닫힘 · 계정에 저장", await box.count() == 0 and await seen("c1") > 0)
            log(f"[{tag}] 적던 내용 그대로", await memo.input_value() == "적던 내용", await memo.input_value())
            await pg.keyboard.press("Escape"); await wait(450)

            # 두 장: 먼저 쓴 것부터 한 장씩
            t = await now()
            await put("c3", {"usedAt": t + 5}); await put("c2", {"usedAt": t}); await wait(900)
            label = pg.locator(".coupon-alert .coupon-name")
            log(f"[{tag}] 두 장이면 먼저 쓴 것부터", "치맥" in await label.inner_text() and "1장 더 있어요" in await box.inner_text(), await label.inner_text())
            log(f"[{tag}] 두 장 창도 넘침 없음", await fits()); await shot("two")
            await ok.dblclick(); await wait(400)
            log(f"[{tag}] 두 번 눌러도 다음 장은 남아요", await box.count() == 1 and "뽀뽀" in await label.inner_text() and not await seen("c3"))
            # 옆으로 밀어도 뒤 탭이 안 넘어가요
            await cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": width - 30, "y": 300}]})
            for i in range(1, 9):
                await cdp.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": width - 30 - i * 30, "y": 300}]}); await wait(16)
            await cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []}); await wait(500)
            log(f"[{tag}] 옆으로 밀어도 그대로", await box.count() == 1 and await pg.locator("[data-tab=home]").get_attribute("aria-current") == "page")
            await put("c3", {"usedSeenAt": await now()}); await wait(300)
            log(f"[{tag}] 다른 기기에서 확인하면 여기서도 닫힘", await box.count() == 0)
            log(f"[{tag}] 아래 작은 알림은 겹쳐 안 떠요", await pg.locator(".live-banner", has_text="쿠폰").count() == 0)

            # 오프라인: 닫히지만 저장은 안 해요 (다음에 다시 알려줘요)
            await put("c4", ticket("u2", usedAt=await now())); await wait(800)
            await ctx.set_offline(True); await wait(200)
            await ok.click(); await wait(300)
            log(f"[{tag}] 오프라인이면 닫기만", await box.count() == 0 and not await seen("c4"))
            await ctx.set_offline(False)
        except Exception as e:
            log(f"[{tag}] 예외", False, str(e).split("\n")[0][:200])
            await pg.screenshot(path=os.path.join(OUT, f"FAIL_{tag}_coupon.png"))

        # 앱을 막 열었을 때: 폰 사본만 있으면 기다렸다가 서버 답이 오면 떠요
        try:
            pg2 = await ctx.new_page()
            await pg2.add_init_script("window.__offline = true")
            await pg2.goto(URL); await pg2.wait_for_timeout(1200)
            await pg2.evaluate(SET, ["c5", ticket("u2", usedAt=await pg2.evaluate("Date.now()"))]); await pg2.wait_for_timeout(500)
            before = await pg2.locator(".coupon-alert").count()
            await pg2.evaluate("window.__offline = false; window.__fire()"); await pg2.wait_for_timeout(500)
            log(f"[{tag}] 서버 답을 받은 뒤에만 떠요", before == 0 and await pg2.locator(".coupon-alert").count() == 1)
        except Exception as e:
            log(f"[{tag}] 예외(처음 열 때)", False, str(e).split("\n")[0][:200])
        log(f"[{tag}] 콘솔/페이지 오류", not errs, " | ".join(errs)[:300])
        await b.close()

async def main():
    for w, h, s in [(430, 932, "light"), (390, 844, "dark"), (320, 568, "light")]:
        await run(w, h, s)
    bad = [r for r in results if not r[1]]
    print("\nFAILED:", [r[0] for r in bad])
    sys.exit(1 if bad else 0)

asyncio.run(main())
