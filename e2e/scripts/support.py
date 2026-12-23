import asyncio, os, sys
from playwright.async_api import async_playwright
# 📚 자기계발비 70% 지원 (v3.2.146 · v3.2.147 회사 돈을 켜야 나옴): 원래 가격 입력 → 내 부담 30%만 저장 · 고치기 · 끄기 · 태형만 · 회사 돈/상품권과 하나만 · 환불
URL = os.environ.get("BUJA_URL", "http://localhost:4173/")
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
os.makedirs(OUT, exist_ok=True)
LAUNCH = {"args": ["--no-sandbox"], **({"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {})}
results = []
def log(name, ok, info=""):
    results.append(ok); print(("✅" if ok else "❌"), name, info, flush=True)
FIND = "(q)=>{const S=window.__store;const e=[...(S.entries?S.entries():Object.entries(S))].filter(([k,v])=>k.includes('/transactions/')&&v.items===q);return e.map(([k,v])=>v)}"

async def run(width, scheme):
    async with async_playwright() as p:
        b = await p.chromium.launch(**LAUNCH)
        ctx = await b.new_context(viewport={"width": width, "height": 932}, device_scale_factor=2, color_scheme=scheme)
        pg = await ctx.new_page(); pg.set_default_timeout(5000)
        errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        t = f"[{width}-{scheme}]"
        await pg.goto(URL); await pg.wait_for_timeout(1800)
        await pg.evaluate("()=>{const S=window.__store,B='ledgers/shared_household/';S.set(B+'profiles/u1',{name:'태형'});S.set(B+'profiles/u2',{name:'경은'});window.__fire();}")
        await pg.wait_for_timeout(400)
        dlg = pg.locator("[role=dialog]")
        sw = pg.locator(".support-switch"); line = pg.locator(".support-line")
        company = pg.get_by_role("switch", name="회사 돈으로 썼어요"); gift = pg.locator(".gift-switch")
        async def shot(n): await pg.screenshot(path=os.path.join(OUT, f"{width}-{scheme}_support_{n}.png"))
        async def save(): await pg.locator("button[type=submit][form=expenseForm]").click(); await pg.wait_for_timeout(900)
        async def open_row():
            await pg.locator(".tx-row", has_text="군주론").first.click(); await pg.wait_for_timeout(500)
        async def one(q="군주론"): return await pg.evaluate(FIND, q)
        try:
            await pg.get_by_role("button", name="지출 기록").click(); await pg.wait_for_timeout(450)
            await pg.fill("#expenseMemo", "교보문고"); await pg.fill("#expenseItems", "군주론"); await pg.fill("#expenseAmount", "6930")
            await dlg.get_by_role("button", name="경은", exact=True).click()
            log(f"{t} 경은 · 공동엔 스위치 없음", await sw.count() == 0)
            await dlg.get_by_role("button", name="태형", exact=True).click()
            log(f"{t} 회사 돈을 끄면 자기계발비 없음", await sw.count() == 0)
            await company.click()
            log(f"{t} 회사 돈을 켜면 자기계발비 나옴", await sw.count() == 1 and await sw.get_attribute("aria-checked") == "false")
            await sw.click(); await company.click()
            log(f"{t} 회사 돈을 끄면 같이 꺼짐", await sw.count() == 0 and await line.count() == 0)
            await company.click(); await sw.click()
            txt = await line.inner_text()
            log(f"{t} 내 부담 · 회사 금액", "2,079원" in txt and "4,851원" in txt and await gift.count() == 0 and await company.get_attribute("aria-checked") == "true", txt)
            await line.scroll_into_view_if_needed(); await shot("form")
            await save()
            r = await one()
            log(f"{t} 저장: 내 부담 2,079 · 원래 6,930", len(r) == 1 and r[0]["amount"] == 2079 and r[0].get("fullPrice") == 6930 and not r[0].get("company") and not r[0].get("gift"), str(r))
            await pg.locator("[data-tab=list]").click() if await pg.locator("[data-tab=list]").count() else await pg.get_by_role("button", name="내역", exact=True).click()
            await pg.wait_for_timeout(500)
            row = await pg.locator(".tx-row", has_text="군주론").first.inner_text()
            log(f"{t} 내역 줄", "-2,079원" in row and "원래 6,930원" in row and "70% 지원" in row, row.replace("\n", " / "))
            await pg.locator(".tx-row", has_text="군주론").first.scroll_into_view_if_needed(); await shot("row")
            await open_row()
            log(f"{t} 고칠 때 원래 가격", await pg.input_value("#expenseAmount") == "6,930" and await sw.get_attribute("aria-checked") == "true" and await company.get_attribute("aria-checked") == "true")
            await save(); r = await one()
            log(f"{t} 그대로 다시 저장해도 30%를 또 안 곱함", r[0]["amount"] == 2079 and r[0]["fullPrice"] == 6930)
            await open_row(); await pg.locator(".copy-btn").click(); await pg.wait_for_timeout(500)
            log(f"{t} 한 번 더 기록에도 이어짐", await pg.input_value("#expenseAmount") == "6,930" and "2,079원" in await line.inner_text())
            await pg.keyboard.press("Escape"); await pg.wait_for_timeout(400)
            if await dlg.count(): await pg.keyboard.press("Escape"); await pg.wait_for_timeout(400)
            await open_row(); await company.click(); await save(); r = await one()
            log(f"{t} 끄면 원래 가격으로", r[0]["amount"] == 6930 and not r[0].get("fullPrice"), str(r))
            await open_row(); await company.click(); await sw.click(); await save()
            await open_row(); await pg.locator(".refund-btn").click(); await pg.wait_for_timeout(400)
            await pg.get_by_role("button", name="전액 2,079원 환불").click(); await pg.wait_for_timeout(900)
            r = await one()
            log(f"{t} 환불은 내 부담만큼", sorted(x["amount"] for x in r) == [-2079, 2079], str([x["amount"] for x in r]))
            w = await pg.evaluate("document.documentElement.scrollWidth - window.innerWidth")
            log(f"{t} 가로 넘침 없음 · 오류 없음", w <= 0 and not errs, " | ".join(errs))
        except Exception as e:
            await shot("fail"); log(f"{t} 멈춤", False, str(e)[:400])
        await b.close()

async def main():
    await run(430, "light"); await run(390, "dark")
    print(f"\n{sum(results)}/{len(results)}"); sys.exit(0 if all(results) else 1)
asyncio.run(main())
