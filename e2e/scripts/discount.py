import asyncio, os, sys
from playwright.async_api import async_playwright
# 🎟️ 바우처 · 할인 (v3.2.161): 금액 칸 = 낸 돈 · 원래 가격은 따로 저장 · 내역 줄 · 고치기 · 끄기 · 예전 기록에 켜기 · 한 번 더 · 환불
URL = os.environ.get("BUJA_URL", "http://localhost:4173/")
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
os.makedirs(OUT, exist_ok=True)
LAUNCH = {"args": ["--no-sandbox"], **({"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {})}
results = []
def log(name, ok, info=""):
    results.append(ok); print(("✅" if ok else "❌"), name, info, flush=True)
FIND = "(q)=>{const S=window.__store;const e=[...(S.entries?S.entries():Object.entries(S))].filter(([k,v])=>k.includes('/transactions/')&&v.items===q);return e.map(([k,v])=>v)}"
ITEM = "디너 뷔페"

async def ok_edit(pg):
    """✏️ v3.2.179: 수정 확인 창이 뜨면 '수정하기'"""
    await pg.wait_for_timeout(250)
    b = pg.locator("[role=alertdialog] button", has_text="수정하기")
    if await b.count(): await b.click(); await pg.wait_for_timeout(800)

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
        sw = pg.locator(".discount-switch"); line = pg.locator(".discount-line"); full = pg.locator("#expenseListPrice")
        company = pg.locator(".company-switch"); gift = pg.locator(".gift-switch")
        async def shot(n): await pg.screenshot(path=os.path.join(OUT, f"{width}-{scheme}_discount_{n}.png"))
        async def save(): await pg.locator("button[type=submit][form=expenseForm]").click(); await pg.wait_for_timeout(900); await ok_edit(pg)
        async def open_row(): await pg.locator(".tx-row", has_text=ITEM).first.click(); await pg.wait_for_timeout(500)
        async def one(): return await pg.evaluate(FIND, ITEM)
        try:
            await pg.get_by_role("button", name="지출 기록").click(); await pg.wait_for_timeout(450)
            await pg.fill("#expenseMemo", "호텔 더마켓키친"); await pg.fill("#expenseItems", ITEM); await pg.fill("#expenseAmount", "48000")
            for who in ("경은", "공동", "태형"):
                await dlg.get_by_role("button", name=who, exact=True).click()
                log(f"{t} {who}도 쓸 수 있음", await sw.count() == 1)
            async def on(): return [await x.get_attribute("aria-checked") == "true" for x in (company, gift, sw)]
            seen = []
            for x in (company, gift, sw, company, sw, gift): await x.click(); seen.append(await on())
            T, F = True, False
            log(f"{t} 회사 · 상품권 · 바우처는 하나만 켜짐", seen == [[T,F,F],[F,T,F],[F,F,T],[T,F,F],[F,F,T],[F,T,F]], str(seen))
            await gift.click()
            log(f"{t} 다시 누르면 꺼짐 · 정가 칸 없음", await on() == [F,F,F] and await full.count() == 0)
            tops = {round((await x.bounding_box())["y"]) for x in (company, gift, sw)}
            log(f"{t} 세 버튼이 한 줄", len(tops) == 1, str(tops))
            await company.click(); await dlg.get_by_role("button", name="공동", exact=True).click(); await sw.click()
            await dlg.get_by_role("button", name="태형", exact=True).click()
            log(f"{t} 공동에서 바우처로 바꾸면 회사는 꺼짐", await on() == [F,F,T]); await sw.click()
            await pg.locator(".split-open").click(); a = await sw.count()
            await pg.get_by_role("button", name="나눈 항목 1 빼기").click()
            log(f"{t} 나눠 적는 중엔 안 나옴", a == 0 and await sw.count() == 1)
            await sw.click()
            log(f"{t} 켜면 원래 가격 칸 · 나눠 적기 없음", await full.count() == 1 and await pg.locator(".split-open").count() == 0)
            await save(); a = len(await one())
            await full.fill("40000"); await save()
            log(f"{t} 빈칸 · 낸 돈보다 작으면 저장 안 됨", a == 0 and len(await one()) == 0 and await dlg.count() > 0)
            await full.fill("448000")
            txt = await line.inner_text()
            log(f"{t} 낸 돈 · 혜택", "48,000원" in txt and "400,000원" in txt, txt)
            await sw.scroll_into_view_if_needed(); await pg.wait_for_timeout(3500); await shot("form")
            await save(); r = await one()
            log(f"{t} 저장: 낸 돈 48,000 · 원래 448,000", len(r) == 1 and r[0]["amount"] == 48000 and r[0].get("listPrice") == 448000 and not r[0].get("fullPrice") and not r[0].get("gift"), str(r))
            await pg.locator("[data-tab=list]").click() if await pg.locator("[data-tab=list]").count() else await pg.get_by_role("button", name="내역", exact=True).click()
            await pg.wait_for_timeout(500)
            loc = pg.locator(".tx-row", has_text=ITEM).first; row = await loc.inner_text()
            log(f"{t} 내역 줄", "-48,000원" in row and "정가 448,000원" in row, row.replace("\n", " / "))
            await loc.scroll_into_view_if_needed(); await pg.wait_for_timeout(3500); await shot("row")
            await open_row()
            log(f"{t} 고칠 때 그대로 나옴", await pg.input_value("#expenseAmount") == "48,000" and await full.input_value() == "448,000" and await sw.get_attribute("aria-checked") == "true")
            await save(); r = await one()
            log(f"{t} 다시 저장해도 그대로", r[0]["amount"] == 48000 and r[0]["listPrice"] == 448000)
            await open_row(); await pg.locator(".copy-btn").click(); await pg.wait_for_timeout(500)
            log(f"{t} 한 번 더 기록에도 이어짐", await full.input_value() == "448,000")
            await pg.keyboard.press("Escape"); await pg.wait_for_timeout(400)
            if await dlg.count(): await pg.keyboard.press("Escape"); await pg.wait_for_timeout(400)
            await open_row(); await sw.click(); await save(); r = await one()
            row = await pg.locator(".tx-row", has_text=ITEM).first.inner_text()
            log(f"{t} 끄면 원래 가격만 지워짐", r[0]["amount"] == 48000 and not r[0].get("listPrice") and "정가" not in row, str(r))
            await open_row(); await sw.click(); await full.fill("448000"); await save(); r = await one()
            log(f"{t} 예전 기록에 켜기", len(r) == 1 and r[0]["amount"] == 48000 and r[0].get("listPrice") == 448000)
            await open_row(); await pg.locator(".refund-btn").click(); await pg.wait_for_timeout(400)
            await pg.get_by_role("button", name="전액 48,000원 환불").click(); await pg.wait_for_timeout(900)
            r = await one()
            log(f"{t} 환불은 낸 돈만큼 · 원래 가격은 안 따라감", sorted((x["amount"], x.get("listPrice") or 0) for x in r) == [(-48000, 0), (48000, 448000)], str([x["amount"] for x in r]))
            w = await pg.evaluate("document.documentElement.scrollWidth - window.innerWidth")
            log(f"{t} 가로 넘침 없음 · 오류 없음", w <= 0 and not errs, " | ".join(errs))
        except Exception as e:
            await shot("fail"); log(f"{t} 멈춤", False, str(e)[:400])
        await b.close()

async def main():
    await run(430, "light"); await run(390, "dark")
    print(f"\n{sum(results)}/{len(results)}"); sys.exit(0 if all(results) else 1)
asyncio.run(main())
