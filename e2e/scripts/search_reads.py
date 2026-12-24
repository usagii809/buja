import asyncio, json, os, sys
from playwright.async_api import async_playwright
# 🔎 전체 기간 검색이 읽는 양 · 오래된 기록을 고치거나 지워도 검색이 맞는지 (v3.2.154)
URL = os.environ.get("BUJA_URL", "http://localhost:4173/")
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
os.makedirs(OUT, exist_ok=True)
LAUNCH = {"args": ["--no-sandbox"], **({"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {})}
fails = []
def check(name, ok, info=""):
    print(("✅ " if ok else "❌ ") + name, info)
    if not ok: fails.append(name)
TX = "ledgers/shared_household/transactions/"

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(**LAUNCH)
        errs = []
        async def page(archives=None):
            pg = await (await b.new_context(viewport={"width": 390, "height": 844})).new_page(); pg.set_default_timeout(8000)
            pg.on("pageerror", lambda e: errs.append(str(e)))
            await pg.goto(URL + "?bulk=150"); await pg.wait_for_timeout(1500)
            if archives: await pg.evaluate("(a)=>a.forEach(([k,v])=>window.__store.set(k,v))", archives)
            return pg
        reads = lambda pg: pg.evaluate("window.__reads.total")
        total = lambda pg: pg.evaluate("(P)=>[...window.__store.keys()].filter(k=>k.startsWith(P)).length", TX)
        async def search(pg, q):
            """창을 열고 검색 → (읽은 수, 전체 건수, 결과 건수)"""
            r0 = await reads(pg)
            await pg.click("[aria-label='전체 기간 검색']"); await pg.wait_for_selector("text=/전체 기록 [\\d,]+건/")
            await pg.fill("#searchAllInput", q); await pg.wait_for_timeout(700)
            sub = await pg.locator("text=/전체 기록 [\\d,]+건/").inner_text()
            n = await pg.locator("#searchSummary").inner_text() if await pg.locator("#searchSummary").count() else "0건"
            num = lambda s: int("".join(c for c in s.split("건")[0] if c.isdigit()))
            return await reads(pg) - r0, num(sub), num(n)
        async def close(pg): await pg.keyboard.press("Escape"); await pg.wait_for_timeout(500)
        real = lambda pg, memo: pg.evaluate("([P,m])=>[...window.__store.entries()].filter(([k,v])=>k.startsWith(P)&&v.memo===m).length", [TX, memo])

        pg = await page()
        n = await total(pg)
        r, all_, hits = await search(pg, "가게11")
        check("처음 검색: 모든 기록에서 찾음", all_ == n and hits == await real(pg, "가게11"), f"{all_}/{n}건 · 결과 {hits} · 읽기 {r} (묶음 만들기 · 한 번만)")
        await pg.screenshot(path=os.path.join(OUT, "search_reads.png"))
        await close(pg)
        r, all_, _ = await search(pg, "가게11")
        check("곧 다시 열면 0번", r == 0 and all_ == n, f"읽기 {r}")
        arch = await pg.evaluate("[...window.__store.entries()].filter(([k])=>k.includes('monthArchives/'))")
        size = max(len(json.dumps(v, ensure_ascii=False).encode()) for _, v in arch)
        check("달 묶음이 문서 한도(1MB) 안", size < 200_000, f"{len(arch)}달 · 가장 큰 것 {size/1024:.0f}KB")

        # 다른 폰(새로 연 앱): 묶음만 읽어요
        pg = await page(arch)
        r, all_, hits = await search(pg, "가게11")
        check("다음부터는 묶음만 읽음", r <= len(arch) + 2 and all_ == n and hits == await real(pg, "가게11"), f"읽기 {r} (예전 {n})")

        # 오래된 기록을 고치고 지우면 그 달만 다시
        pg = await page(arch)
        old = await pg.evaluate("(P)=>[...window.__store.entries()].filter(([k,v])=>k.startsWith(P+'bulk_10_')).slice(0,2).map(([k,v])=>({id:k.slice(P.length),...v}))", TX)
        await pg.evaluate("""async ([a,b])=>{ const {date,category,spender,amount}=a; await window.__buja.updateExpense(a.id,{date,category,spender,amount,memo:'고친가게'},a); await window.__buja.deleteExpense(b); }""", old)
        r, all_, hits = await search(pg, "고친가게")
        check("오래된 기록 고치기 · 지우기가 바로 보임", hits == 1 and all_ == n - 1, f"결과 {hits} · {all_}/{n-1}건 · 읽기 {r}")
        check("고친 달만 다시 읽음", r <= 150 + len(arch) + 3, f"읽기 {r}")
        st = await pg.evaluate("(ym)=>{const d=window.__store.get('ledgers/shared_household/monthArchives/'+ym);return [d.stale===undefined,d.rev,JSON.parse(d.json).length]}", old[0]["yearMonth"])
        check("묶음을 새로 만들어 둠", st == [True, 2, 149], st)

        # 다른 달로 옮기기(오래된 달 → 이번 달)도 두 번 나오지 않게
        cur = await pg.evaluate("()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-01'}")
        pg = await page(arch)
        await pg.evaluate("async ([a,d])=>{ await window.__buja.updateExpense(a.id,{date:d,category:a.category,spender:a.spender,amount:a.amount,memo:'옮긴가게'},a); }", [old[0], cur])
        r, all_, hits = await search(pg, "옮긴가게")
        check("오래된 달에서 이번 달로 옮겨도 한 번만", hits == 1 and all_ == n, f"결과 {hits} · {all_}/{n}건")

        # 묶음을 만드는 사이 다른 폰이 고치면 저장하지 않음
        race = await pg.evaluate("""async (ym)=>{ const k='ledgers/shared_household/monthArchives/'+ym, S=window.__store; const rev=S.get(k).rev||0;
          S.set(k,{...S.get(k),stale:true,rev:rev+1}); const saved=await window.__buja.saveMonthArchive(ym,[],rev); return [saved,S.get(k).stale]; }""", old[0]["yearMonth"])
        check("만드는 사이 고쳐지면 낡은 묶음을 안 남김", race == [False, True], race)
        check("콘솔 오류 없음", not errs, errs[:2])
        await b.close()
    print("ALL OK" if not fails else f"FAILED: {fails}")
    sys.exit(1 if fails else 0)
asyncio.run(main())
