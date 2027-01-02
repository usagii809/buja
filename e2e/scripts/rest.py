import asyncio, os
from playwright.async_api import async_playwright
# 😴 숨은 화면이 1분 뒤 연결을 쉬고, 다시 보면 잇는지 (v3.8.208)
URL = os.environ.get("BUJA_URL", "http://localhost:4173/")
LAUNCH = {"args": ["--no-sandbox"], **({"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {})}
ok = True
def check(name, got, want):
    global ok
    good = got == want; ok = ok and good
    print(("PASS" if good else "FAIL"), name, got if good else f"{got} (바라던 값 {want})")
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(**LAUNCH)
        pg = await (await b.new_context(viewport={"width": 390, "height": 844})).new_page(); pg.set_default_timeout(8000)
        errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        await pg.clock.install()
        await pg.goto(URL); await pg.clock.run_for(4000)
        net = lambda: pg.evaluate("window.__net || []")
        reads = lambda: pg.evaluate("window.__reads.total")
        see = lambda v: pg.evaluate("v=>{Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>v});document.dispatchEvent(new Event('visibilitychange'))}", v)
        banner = lambda: pg.locator(".offline-banner").count()
        await pg.clock.run_for(120000); check("보고 있으면 그대로", await net(), [])
        await see("hidden"); await pg.clock.run_for(55000); check("55초까지는 그대로", await net(), [])
        await pg.clock.run_for(8000); check("1분 뒤 쉼", await net(), ["off"])
        r = await reads()
        await pg.clock.run_for(600000); check("쉬는 10분 동안 읽기 0", await reads() - r, 0)
        check("쉬는 동안 오프라인 띠 없음", await banner(), 0)
        await see("visible"); await pg.clock.run_for(1500); check("다시 보면 이음", await net(), ["off", "on"])
        check("'다시 연결됐어요' 안 뜸", "다시 연결됐어요" in await pg.locator("body").inner_text(), False)
        check("돌아온 뒤 오프라인 띠 없음", await banner(), 0)
        # 숨은 채 눌러서 적기 (대화 옆 창에서 Claude가 쓸 때)
        await see("hidden"); await pg.clock.run_for(63000)
        await pg.locator("[data-tab=list]").click(); await pg.clock.run_for(500)
        check("숨은 채 눌러도 이음", await net(), ["off", "on", "off", "on"])
        await pg.evaluate("window.__holdWrites = true"); await pg.clock.run_for(120000)
        check("안 올라간 저장이 있으면 안 쉼", (await net())[-1], "on")
        await pg.evaluate("window.__holdWrites = false"); await pg.clock.run_for(1000)
        check("다 올라가면 쉼", (await net())[-1], "off")
        # 쉬는 동안 정기 결제 날이 돼도 낡은 사본으로는 안 남기고, 다시 보면 남겨요
        posted = lambda: pg.evaluate("[...window.__store.keys()].filter(k=>k.includes('transactions/rec_restRule')).length")
        await pg.evaluate("window.__store.set('ledgers/shared_household/recurring/restRule',{day:1,category:'livingOther',spender:'태형',amount:1000,memo:'쉬기 점검',postedMonths:[],createdAt:Date.now()});window.__fire()")
        await pg.clock.run_for(2000); check("쉬는 동안 정기 결제 안 남김", await posted(), 0)
        await see("visible"); await pg.clock.run_for(3000); check("다시 보면 한 번 남김", await posted(), 1)
        # 그새 상대가 정한 그 달 예산을 덮어쓰지 않아요
        await pg.evaluate("""()=>{const k='ledgers/shared_household/months/2030-01',B=window.__buja;window.__store.set(k,{foodDining:777,v29:true});
          window.__pin=B.pinMonthBudget('2030-01',{foodDining:100}).then(async()=>{const a=window.__store.get(k).foodDining;window.__store.delete(k);
          await B.pinMonthBudget('2030-01',{foodDining:100});window.__pinned=[a,window.__store.get(k).foodDining]})}""")
        await pg.clock.run_for(2000); check("있는 달 예산은 그대로 · 없을 때만 고정", await pg.evaluate("window.__pinned"), [777, 100])
        check("오류", errs, [])
        print("ALL OK" if ok else "FAILED")
        await b.close()
asyncio.run(main())
