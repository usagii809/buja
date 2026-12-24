import asyncio, os, sys
from playwright.async_api import async_playwright
# 📦 연간 결산이 읽는 양 · 오래된 기록을 고치거나 지워도 결산이 맞는지 (v3.2.155)
URL = os.environ.get("BUJA_URL", "http://localhost:4173/")
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
os.makedirs(OUT, exist_ok=True)
LAUNCH = {"args": ["--no-sandbox"], **({"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {})}
fails = []
def check(name, ok, info=""):
    print(("✅ " if ok else "❌ ") + name, info)
    if not ok: fails.append(name)
TX, AR = "ledgers/shared_household/transactions/", "ledgers/shared_household/monthArchives/"

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(**LAUNCH)
        errs = []
        async def page(archives=None):
            # 날짜에 따라 '오래된 달' 수가 달라지지 않게 시계를 12월 24일로
            pg = await (await b.new_context(viewport={"width": 390, "height": 844}, timezone_id="Asia/Seoul")).new_page(); pg.set_default_timeout(8000)
            pg.on("pageerror", lambda e: errs.append(str(e)))
            await pg.clock.install(time="2026-12-24T10:00:00+09:00")
            await pg.goto(URL + "?bulk=150"); await pg.wait_for_timeout(1500)
            if archives: await pg.evaluate("(a)=>a.forEach(([k,v])=>window.__store.set(k,v))", archives)
            return pg
        async def reads(pg):
            """(전부, 지출 기록만, 묶음만)"""
            by = await pg.evaluate("window.__reads.by")
            some = lambda name: sum(v for k, v in by.items() if k.startswith("get:" + name))
            return sum(by.values()), some("transactions?date"), some("monthArchives?")
        async def count(pg):
            t = await pg.locator("#yearReport").inner_text()
            return int(t.split("기록 ")[1].split("건")[0].replace(",", ""))
        async def open_year(pg):
            """결산 열기 → (읽은 수, 기록 수)"""
            r0 = await reads(pg)
            await pg.click("[data-tab=me]"); await pg.click("[data-quick=year]"); await pg.wait_for_selector("#yearReport"); await pg.wait_for_timeout(700)
            r1 = await reads(pg)
            return [y - x for x, y in zip(r0, r1)], await count(pg)
        async def close(pg): await pg.keyboard.press("Escape"); await pg.wait_for_timeout(600)
        real = lambda pg, y: pg.evaluate("([P,y])=>[...window.__store.entries()].filter(([k,v])=>k.startsWith(P)&&v.date.startsWith(y)).length", [TX, y])
        archives = lambda pg: pg.evaluate("(A)=>[...window.__store.entries()].filter(([k])=>k.startsWith(A))", AR)

        # 묶음이 없는 폰: 오래된 달(1~7월)만 읽어서 묶음을 만들어 둬요 · 최근 기록은 안 읽어요
        pg = await page()
        n26, n25 = await real(pg, "2026-"), await real(pg, "2025-")
        r, n = await open_year(pg)
        check("처음: 오래된 달만 읽고 기록 수가 맞음", n == n26 and r[1] <= 7 * 150 + 1, f"{n}/{n26}건 · 읽기 {r[0]} (한 번만)")
        text = await pg.locator("#yearReport").inner_text()
        await pg.screenshot(path=os.path.join(OUT, "year_reads.png"))
        a26 = await archives(pg)
        check("그 해 오래된 달만 묶음으로", sorted(k[-7:] for k, _ in a26) == [f"2026-{m:02d}" for m in range(1, 8)], len(a26))
        await close(pg); r, n = await open_year(pg)
        check("곧 다시 열면 기록은 0번", r[1] == 0 and r[2] == 0 and n == n26, f"읽기 {r[0]}")
        await pg.click("[aria-label='이전 해']"); await pg.wait_for_function("document.querySelector('#yearReport')?.innerText.includes('2025년')"); await pg.wait_for_timeout(500)
        check("지난해로 넘겨도 맞음", await count(pg) == n25, f"{await count(pg)}/{n25}건")

        # 다른 폰(새로 연 앱): 묶음만 읽어요
        pg = await page(a26); r, n = await open_year(pg)
        check("다음부터는 묶음만 읽음", r[1] <= 1 and r[2] == 7 and n == n26, f"읽기 {r[0]} (예전 {n26}+)")
        check("묶음으로 읽어도 결산이 똑같음", await pg.locator("#yearReport").inner_text() == text)

        # 전체 검색을 먼저 열었으면 그걸 나눠 써요
        pg = await page(a26)
        await pg.click("[aria-label='전체 기간 검색']"); await pg.wait_for_selector("text=/전체 기록 [\\d,]+건/"); await close(pg)
        r, n = await open_year(pg)
        check("검색에서 읽은 걸 나눠 씀", r[1] == 0 and r[2] == 0 and n == n26, f"읽기 {r[0]}")

        # 오래된 기록을 고치고 지우면 그 달만 다시
        old = await pg.evaluate("(P)=>[...window.__store.entries()].filter(([k,v])=>k.startsWith(P)&&v.date.startsWith('2026-03')).slice(0,2).map(([k,v])=>({id:k.slice(P.length),...v}))", TX)
        edit = """async ([a,b])=>{ const {date,category,spender,memo}=a; await window.__buja.updateExpense(a.id,{date,category,spender,amount:7654321,memo},a); await window.__buja.deleteExpense(b); }"""
        pg = await page(a26); await pg.evaluate(edit, old); r, n = await open_year(pg)
        check("오래된 기록 고치기 · 지우기가 바로 보임", n == n26 - 1 and "7,654,321" in await pg.locator("#yearReport").inner_text(), f"{n}/{n26 - 1}건")
        check("고친 달만 다시 읽음", r[1] <= 150, f"기록 {r[1]} · 묶음 {r[2]}")
        # 묶음이 한 번도 없던 달을 먼저 고쳐도(낡음 표시만 있는 문서) 묶음을 만들 수 있어요
        pg = await page(); await pg.evaluate(edit, old); await open_year(pg)
        st = await pg.evaluate("(k)=>{const d=window.__store.get(k);return [d.stale===undefined,d.rev,d.json?JSON.parse(d.json).length:0]}", AR + "2026-03")
        check("낡음 표시만 있던 달도 묶음을 만들어 둠", st == [True, 2, 149], st)

        # 오래된 달 → 이번 달로 옮겨도 한 번만 · 다른 해로 옮기면 빠져요
        move = "async ([a,date])=>{ const {category,spender,amount,memo}=a; await window.__buja.updateExpense(a.id,{date,category,spender,amount,memo},a); }"
        pg = await page(a26); await pg.evaluate(move, [old[0], "2026-12-01"]); _, n = await open_year(pg)
        check("오래된 달에서 이번 달로 옮겨도 한 번만", n == n26, f"{n}/{n26}건")
        pg = await page(a26); await pg.evaluate(move, [old[0], "2025-11-01"]); _, n = await open_year(pg)
        check("다른 해로 옮기면 빠짐", n == n26 - 1, f"{n}/{n26 - 1}건")
        check("콘솔 오류 없음", not errs, errs[:2])
        await b.close()
    print("ALL OK" if not fails else f"FAILED: {fails}")
    sys.exit(1 if fails else 0)
asyncio.run(main())
