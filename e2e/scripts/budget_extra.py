import asyncio, sys
from playwright.async_api import async_playwright
from brief import URL, OUT, LAUNCH, CLOCK, SEED, log, results
import os
# 📊 항목별 예산: 회사 돈 · 상품권 · 자기계발 지원을 막대 뒤에 옅게 (v3.2.171 · 시계 2026-12-27 일요일)
EXTRA = """()=>{const S=window.__store,B='ledgers/shared_household/';let i=0;
const add=(d,c,a,x)=>{const id='x'+(i++);S.set(B+'transactions/'+id,{date:d,yearMonth:d.slice(0,7),category:c,amount:a,spender:'태형',memo:'별도'+i,createdAt:Date.parse(d+'T12:00:00+09:00'),createdBy:'u1',...x})};
add('2026-12-10','foodIngredients',45000,{gift:true});add('2026-12-22','foodCafe',5000,{company:true});add('2026-12-22','foodDining',20000,{company:true});add('2026-12-11','foodDining',30000,{gift:true});
add('2026-12-23','livingTransport',3000,{fullPrice:10000});window.__fire();}"""
GET = """()=>[...document.querySelectorAll('[data-pane=cur] .budget-row')].map(r=>{const p=r.parentElement,x=p.querySelector(':scope > .budget-extra'),e=r.querySelector('.progress-extra');return {t:r.innerText.replace(/\\n/g,' '),x:x?x.innerText:null,w:e?e.style.width:null}})"""

async def run(width, scheme):
    async with async_playwright() as p:
        b = await p.chromium.launch(**LAUNCH)
        ctx = await b.new_context(viewport={"width": width, "height": 932}, device_scale_factor=2, color_scheme=scheme, timezone_id="Asia/Seoul")
        await ctx.add_init_script(CLOCK)
        pg = await ctx.new_page(); pg.set_default_timeout(6000)
        errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        t = f"[{width}-{scheme}]"
        try:
            await pg.goto(URL); await pg.wait_for_timeout(1800)
            await pg.evaluate(SEED); await pg.wait_for_timeout(600)
            tab = pg.locator("[data-tab=analysis]")
            await (tab if await tab.count() else pg.get_by_role("button", name="분석", exact=True)).click()
            await pg.wait_for_timeout(700)
            before = await pg.evaluate(GET)
            donut = await pg.locator("[data-pane=cur] svg").first.locator("xpath=..").inner_text()
            log(f"{t} 별도로 쓴 게 없으면 안 보임", len(before) > 5 and not any(r["x"] or r["w"] for r in before))
            await pg.evaluate(EXTRA); await pg.wait_for_timeout(600)
            rows = await pg.evaluate(GET)
            row = lambda n, rs: next((r for r in rs if r["t"].startswith(n)), {"t": "", "x": None, "w": None})
            a = row("식재료비", rows)
            log(f"{t} 상품권: 옅은 막대 · 글씨", a["x"] == "🎁 상품권 45,000원 별도 ›" and a["w"] and abs(float(a["w"][:-1]) - 94) < 1, str(a))
            log(f"{t} 남음 · %는 그대로", a["t"] == row("식재료비", before)["t"] and donut == await pg.locator("[data-pane=cur] svg").first.locator("xpath=..").inner_text(), a["t"])
            d = row("외식", rows)
            log(f"{t} 회사 돈 + 상품권 한 줄", d["x"] == "🏢 회사 돈 20,000원 · 🎁 상품권 30,000원 별도 ›", str(d))
            bk = next((r for r in rows if r["x"] and "자기계발" in r["x"]), None)
            log(f"{t} 자기계발 지원은 회사 몫만", bool(bk) and bk["x"] == "📚 자기계발 지원 7,000원 별도 ›", str(bk))
            over = await pg.evaluate("()=>document.documentElement.scrollWidth-document.documentElement.clientWidth")
            log(f"{t} 옆으로 안 넘침", over <= 0, str(over))
            await pg.locator("[data-pane=cur] .budget-extra").first.scroll_into_view_if_needed(); await pg.wait_for_timeout(400)
            await pg.screenshot(path=os.path.join(OUT, f"{width}-{scheme}_budget_extra.png"))
            await pg.locator("[data-pane=cur] .budget-extra", has_text="20,000원").click(); await pg.wait_for_timeout(500)
            txt = await pg.locator("[role=dialog] .tx-list-summary").inner_text()
            log(f"{t} 누르면 그 기록 (합계 같음)", "2건" in txt and "50,000원" in txt, txt.replace("\n", " "))
            await pg.keyboard.press("Escape"); await pg.wait_for_timeout(500)
            if await pg.locator("[role=dialog]").count(): await pg.go_back(); await pg.wait_for_timeout(500)
            await pg.locator("[data-pane=cur] .budget-extra", has_text="자기계발").click(); await pg.wait_for_timeout(500)
            txt = await pg.locator("[role=dialog] .tx-list-summary").inner_text()
            log(f"{t} 자기계발비 목록도 회사 몫", "7,000원" in txt, txt.replace("\n", " "))
            await pg.go_back(); await pg.wait_for_timeout(500)
            await pg.locator("[data-pane=cur]").get_by_role("button", name="이번 주", exact=True).click(); await pg.wait_for_timeout(500)
            rows = await pg.evaluate(GET)
            log(f"{t} 이번 주는 이번 주 것만", row("외식", rows)["x"] == "🏢 회사 돈 20,000원 별도 ›" and row("식재료비", rows)["x"] is None, str(row("외식", rows)))
        except Exception as e:
            log(f"{t} 진행", False, repr(e)[:300]); await pg.screenshot(path=os.path.join(OUT, f"{width}_extra_err.png"))
        log(f"{t} 오류 없음", not errs, str(errs[:2]))
        await b.close()

async def main():
    for w, s in ((430, "light"), (390, "dark"), (320, "light")): await run(w, s)
    print(f"{sum(results)}/{len(results)}", "ALL OK" if all(results) else "FAIL"); sys.exit(0 if all(results) else 1)
if __name__ == "__main__": asyncio.run(main())
