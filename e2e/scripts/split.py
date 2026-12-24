import asyncio, os
from playwright.async_api import async_playwright
# 🧾 항목 나눠 적기 (v3.2.153)
URL = os.environ.get("BUJA_URL", "http://localhost:4173/")
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out"); os.makedirs(OUT, exist_ok=True)
LAUNCH = {"args": ["--no-sandbox"], **({"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {})}
bad = []
def log(name, ok, info=""):
    print("✅" if ok else "❌", name, info, flush=True)
    if not ok: bad.append(name)
ROWS = "()=>[...window.__store.entries()].filter(([k,v])=>k.includes('/transactions/')&&v.splitId).map(([k,v])=>[v.category,v.amount,v.memo,v.splitId]).sort((a,b)=>b[1]-a[1])"
async def run(p, w, scheme):
    tag = f"{w}-{scheme}"; b = await p.chromium.launch(**LAUNCH)
    ctx = await b.new_context(viewport={"width": w, "height": 844}, device_scale_factor=2, color_scheme=scheme, timezone_id="Asia/Seoul", locale="ko-KR")
    pg = await ctx.new_page(); pg.set_default_timeout(6000); pg.on("pageerror", lambda e: log(f"[{tag}] 페이지 오류", False, str(e)[:120]))
    await pg.goto(URL); await pg.wait_for_timeout(1800)
    await pg.evaluate("()=>{const S=window.__store,B='ledgers/shared_household/';S.set(B+'profiles/u1',{name:'태형'});S.set(B+'profiles/u2',{name:'경은'});window.__fire();}"); await pg.wait_for_timeout(400)
    dlg = pg.locator("[role=dialog]")
    async def add(): await pg.locator(".tab-add").click(); await pg.wait_for_timeout(450)
    async def save(): await pg.locator("button[type=submit][form=expenseForm]").click(); await pg.wait_for_timeout(700)
    await pg.locator("[data-tab=list]").click(); await add()
    log(f"[{tag}] 금액을 적기 전엔 버튼 없음", await pg.locator(".split-open").count() == 0)
    await pg.locator("[data-cat=foodIngredients]").click(); await pg.fill("#expenseMemo", "나눔마트"); await pg.fill("#expenseAmount", "82000")
    await pg.locator(".split-open").click(); await pg.wait_for_timeout(200)
    await pg.get_by_label("나눌 금액 1").fill("32000"); await save()
    log(f"[{tag}] 항목을 안 고르면 저장 안 됨", await dlg.count() == 1 and not await pg.evaluate(ROWS), await pg.locator(".toast-msg").inner_text())
    await pg.get_by_label("나눌 항목 1").select_option("essentialConsumables")
    await pg.locator(".split-add").click(); await pg.get_by_label("나눌 항목 2").select_option("livingOther"); await pg.get_by_label("나눌 금액 2").fill("90000"); await save()
    log(f"[{tag}] 전체보다 많으면 저장 안 됨", await dlg.count() == 1 and not await pg.evaluate(ROWS), await pg.locator(".split-rest").inner_text())
    await pg.get_by_label("나눌 금액 2").fill("10000"); await pg.wait_for_timeout(150)
    rest = await pg.locator(".split-rest").inner_text(); log(f"[{tag}] 나머지는 고른 항목으로", rest == "40,000원", rest)
    await pg.locator(".split-box").scroll_into_view_if_needed(); await pg.wait_for_timeout(200)
    await pg.screenshot(path=os.path.join(OUT, f"{tag}_split.png"))
    over = await pg.evaluate("()=>{const d=document.querySelector('.split-box');return d.scrollWidth-d.clientWidth}"); log(f"[{tag}] 가로 넘침 없음", over <= 0, str(over))
    await save()
    r = await pg.evaluate(ROWS); log(f"[{tag}] 항목마다 따로 저장 · 같은 묶음", [x[:3] for x in r] == [["foodIngredients", 40000, "나눔마트"], ["essentialConsumables", 32000, "나눔마트"], ["livingOther", 10000, "나눔마트"]] and len({x[3] for x in r}) == 1, str(r))
    ps = await pg.evaluate("()=>(window.__pushes||[]).map(p=>[p.title,p.body])"); log(f"[{tag}] 알림은 한 번", len(ps) == 1 and "40,000원" in ps[0][1], str(ps))
    # 같은 결제를 한 건으로 또 적으면 경고
    await add(); await pg.fill("#expenseAmount", "82000"); await save()
    al = pg.locator("[role=alertdialog]"); log(f"[{tag}] 합친 금액으로 같은 지출 경고", await al.count() == 1 and "82,000원" in await al.inner_text())
    await al.get_by_role("button", name="취소").click(); await pg.wait_for_timeout(250); await pg.keyboard.press("Escape"); await pg.wait_for_timeout(450)
    # 이 기록만 지우기
    row = pg.locator(".tx-row", has_text="나눔마트")
    await row.filter(has_text="10,000원").first.click(); await pg.wait_for_timeout(450)
    sub = await dlg.inner_text(); log(f"[{tag}] 고치기 창에 나눈 기록 표시", "82,000원을 3개로 나눠 적었어요" in sub)
    await dlg.get_by_role("button", name="지우기", exact=True).click(); await pg.wait_for_timeout(300); await al.get_by_role("button", name="이 기록만").click(); await pg.wait_for_timeout(700)
    log(f"[{tag}] 이 기록만 지우기", len(await pg.evaluate(ROWS)) == 2)
    await row.first.click(); await pg.wait_for_timeout(450); await dlg.get_by_role("button", name="지우기", exact=True).click(); await pg.wait_for_timeout(300)
    await al.get_by_role("button", name="2개 모두 지우기").click(); await pg.wait_for_timeout(700); log(f"[{tag}] 모두 지우기", len(await pg.evaluate(ROWS)) == 0)
    await pg.get_by_role("button", name="되돌리기").click(); await pg.wait_for_timeout(600); log(f"[{tag}] 되돌리기", len(await pg.evaluate(ROWS)) == 2)
    # 환불 탭 · 자기계발비에선 안 나와요
    await add(); await pg.fill("#expenseAmount", "5000"); await dlg.get_by_role("button", name="환불 기록", exact=True).click(); await pg.wait_for_timeout(200)
    log(f"[{tag}] 환불엔 없음", await pg.locator(".split-open").count() == 0)
    # 상대가 나눠 적으면 앱 안 알림도 한 번
    await pg.keyboard.press("Escape"); await pg.wait_for_timeout(450)
    await pg.evaluate("()=>{const d=new Date(),p=n=>String(n).padStart(2,'0'),ds=d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate());[['foodIngredients',50000],['essentialConsumables',32000]].forEach(([c,a],i)=>window.__store.set('ledgers/shared_household/transactions/ps'+i,{date:ds,yearMonth:ds.slice(0,7),category:c,amount:a,memo:'상대마트',spender:'경은',splitId:'spx',createdBy:'u2',createdAt:Date.now()-i}));window.__fire();}")
    await pg.wait_for_timeout(700); t = await pg.locator(".live-banner").inner_text(); await pg.wait_for_timeout(4200)
    log(f"[{tag}] 앱 안 알림도 한 번 · 전체 금액", "82,000원" in t and await pg.locator(".live-banner").count() == 0, t.replace("\n", " / "))
    await b.close()
async def main():
    async with async_playwright() as p:
        for w, s in ((390, "light"), (320, "dark")): await run(p, w, s)
    print("ALL OK" if not bad else f"❌ {len(bad)}개"); raise SystemExit(1 if bad else 0)
asyncio.run(main())
