import asyncio, json
from playwright.async_api import async_playwright
# 가짜 DB 화면 점검 (CLAUDE.md · e2e/scripts/README.md 참고)
import os
URL = os.environ.get("BUJA_URL", "http://localhost:4173/")
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
os.makedirs(OUT, exist_ok=True)
# 크롬 위치 (없으면 Playwright에 딸린 Chromium)
LAUNCH = {"args": ["--no-sandbox"], **({"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {})}
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(**LAUNCH)
        pg = await (await b.new_context(viewport={"width":390,"height":844})).new_page(); pg.set_default_timeout(8000)
        errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
        await pg.goto(URL + "?bulk=150"); await pg.wait_for_timeout(3000)
        r1 = await pg.evaluate("JSON.parse(JSON.stringify(window.__reads))")
        # 옛 방식이었다면 읽었을 양 (같은 데이터로 계산)
        old = await pg.evaluate("""()=>{const S=window.__store,B='ledgers/shared_household/transactions/';const tx=[...S.entries()].filter(([k])=>k.startsWith(B)).map(([,v])=>v);
          const now=new Date(),p=n=>String(n).padStart(2,'0');const ds=d=>d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate());
          const ym=ds(now).slice(0,7);const sh=(k)=>{const d=new Date(now.getFullYear(),now.getMonth()+k,1);return ds(d).slice(0,7)};
          const inM=(t,m)=>t.date.startsWith(m);const c=f=>tx.filter(f).length;
          const month=c(t=>inM(t,ym)),prev=c(t=>inM(t,sh(-1))),range=c(t=>t.date>=sh(-11)+'-01'&&t.date<=sh(-1)+'-31'),
            h120=c(t=>t.date>=ds(new Date(Date.now()-120*864e5))),feed=c(t=>t.createdAt>=Date.now()-30*864e5);
          return {month,prev,range11:range,history120:h120,feed30:feed,total:month+prev+range+h120+feed};}""")
        print("OLD (estimated):", old)
        print("NEW at open (before scrolling):", r1["total"], json.dumps({k:v for k,v in r1["by"].items() if v>2}, ensure_ascii=False))
        # 그래프까지 스크롤 → 오래된 달 요약 처음 만들기 (한 번만 드는 비용)
        await pg.locator("[data-tab=analysis]").click(); await pg.locator("[data-sub=trend]").click()  # v3: 지출 흐름은 분석 › 흐름
        await pg.locator("text=지출 흐름").first.scroll_into_view_if_needed(); await pg.wait_for_timeout(2500)
        r2 = await pg.evaluate("JSON.parse(JSON.stringify(window.__reads))")
        print("NEW after trend visible (first time builds summaries):", r2["total"])
        sums = await pg.evaluate("[...window.__store.keys()].filter(k=>k.includes('monthSummaries')).length")
        print("summaries built:", sums)
        # 다시 열기 (요약이 이미 있음) - 같은 페이지에서 store 유지하려면 새로 로드하면 mock이 초기화되므로, 요약을 보존해 다시 계산
        saved = await pg.evaluate("JSON.stringify([...window.__store.entries()].filter(([k])=>k.includes('monthSummaries')))")
        pg2 = await (await b.new_context(viewport={"width":390,"height":844})).new_page()
        await pg2.add_init_script("window.__preload = %s;" % saved)
        await pg2.goto(URL + "?bulk=150"); await pg2.wait_for_timeout(500)
        await pg2.evaluate("()=>{ (window.__preload||[]).forEach(([k,v])=>window.__store.set(k,v)); }")
        await pg2.wait_for_timeout(2500)
        await pg2.locator("[data-tab=analysis]").click(); await pg2.locator("[data-sub=trend]").click()
        await pg2.locator("text=지출 흐름").first.scroll_into_view_if_needed(); await pg2.wait_for_timeout(2500)
        r3 = await pg2.evaluate("JSON.parse(JSON.stringify(window.__reads))")
        print("NEW reopen with summaries, scrolled to trend:", r3["total"], json.dumps({k:v for k,v in r3["by"].items() if v>2}, ensure_ascii=False))
        print("errors:", errs[:3])
        await b.close()
asyncio.run(main())
