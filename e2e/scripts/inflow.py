import asyncio, os, re, sys
from playwright.async_api import async_playwright
# 💵 들어온 돈 (v3.2.123): 기록 → 가용 예산 카드 한 줄 · 💸 지출 예산 +금액 → 예상 저축액 줄 → 목록 · 고치기 · 지우기 · 되돌리기
URL = os.environ.get("BUJA_URL", "http://localhost:4173/")
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
os.makedirs(OUT, exist_ok=True)
LAUNCH = {"args": ["--no-sandbox"], **({"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {})}
results = []
def log(name, ok, info=""):
    results.append((name, ok, info)); print(("✅" if ok else "❌"), name, info, flush=True)
won = lambda s: int(re.sub(r"[^0-9]", "", s) or 0)

async def ok_edit(pg):
    """✏️ v3.2.179: 수정 확인 창이 뜨면 '수정하기'"""
    await pg.wait_for_timeout(250)
    b = pg.locator("[role=alertdialog] button", has_text="수정하기")
    if await b.count(): await b.click(); await pg.wait_for_timeout(800)

async def run(width, scheme):
    async with async_playwright() as p:
        b = await p.chromium.launch(**LAUNCH)
        ctx = await b.new_context(viewport={"width": width, "height": 844}, device_scale_factor=2, color_scheme=scheme)
        pg = await ctx.new_page(); pg.set_default_timeout(5000)
        errs = []
        pg.on("pageerror", lambda e: errs.append("PAGEERR " + str(e)))
        tag = f"{width}-{scheme}"
        await pg.goto(URL); await pg.wait_for_timeout(1800)
        await pg.evaluate("()=>{const S=window.__store,B='ledgers/shared_household/';S.set(B+'profiles/u1',{name:'태형'});S.set(B+'profiles/u2',{name:'경은'});window.__fire();}")
        await pg.wait_for_timeout(400)
        dlg = pg.locator("[role=dialog]")
        async def tab(name, sub=None):
            await pg.locator(f"[data-tab={name}]").click(); await pg.wait_for_timeout(350)
            if sub: await pg.locator(f"[data-sub={sub}]").click(); await pg.wait_for_timeout(350)
        async def month_budget():
            # 가용 예산 '이번 달'로 바꿔서 💸 지출 칸 큰 숫자 (= 이번 달 예산)
            await pg.locator(".allowance").first.scroll_into_view_if_needed()
            await pg.get_by_role("button", name="이번 달", exact=True).first.click(); await pg.wait_for_timeout(250)
            return won(await pg.locator(".allowance").first.locator("span.text-lg").inner_text())

        try:
            before = await month_budget()
            log(f"[{tag}] 처음엔 부가 수입 줄 없음", await pg.locator(".inflow-line").count() == 0)
            # ＋ → 들어온 돈 탭
            await pg.get_by_role("button", name="지출 기록").click(); await pg.wait_for_timeout(450)
            await dlg.get_by_role("button", name="부가 수입", exact=True).click(); await pg.wait_for_timeout(300)
            ok = await pg.locator("#inflowAmount").count() == 1 and await pg.locator("#expenseAmount").count() == 0
            w = await pg.evaluate("document.documentElement.scrollWidth - window.innerWidth")
            tabs_w = await pg.evaluate("(()=>{const t=document.querySelector('.expense-tabs');const d=document.querySelector('[role=dialog]');return t&&d? t.getBoundingClientRect().right - d.getBoundingClientRect().right : -1})()")
            log(f"[{tag}] 탭 3칸 · 부가 수입 칸으로 바뀜", ok and w <= 1 and tabs_w <= 0, f"넘침 {w}px · 탭 {tabs_w:.0f}px")
            await pg.fill("#inflowAmount", "300000+200000"); await pg.fill("#inflowMemo", "연말 보너스")
            await pg.locator("[data-who=경은]").click()
            await pg.screenshot(path=os.path.join(OUT, f"{tag}_inflow_form.png"))
            await pg.locator("button[type=submit][form=inflowForm]").click(); await pg.wait_for_timeout(900)
            await ok_edit(pg)
            log(f"[{tag}] 기록하고 창 닫힘", await dlg.count() == 0)
            line = pg.locator(".inflow-line")
            txt = await line.inner_text() if await line.count() else ""
            log(f"[{tag}] 가용 예산 카드 한 줄", "500,000" in txt and "경은 50만" in txt, txt.replace("\n", " / "))
            after = await month_budget()
            log(f"[{tag}] 💸 지출 이번 달 예산 +50만", after - before == 500000, f"{before:,} → {after:,}")
            await line.scroll_into_view_if_needed()
            await pg.screenshot(path=os.path.join(OUT, f"{tag}_inflow_home.png"), full_page=True)
            # ? 계산 방법에 들어온 돈 줄
            await pg.locator(".allowance").first.locator("xpath=..").get_by_role("button", name="계산 방법").click(); await pg.wait_for_timeout(250)
            log(f"[{tag}] 계산 방법에 + 부가 수입", "부가 수입" in await pg.locator("body").inner_text())
            await pg.locator(".allowance").first.locator("xpath=..").get_by_role("button", name="계산 방법").click(); await pg.wait_for_timeout(200)
            # 분석 › 예산: 예상 저축액에 들어온 돈 줄
            await tab("analysis", "budget")
            sv = pg.locator(".savings-inflow")
            log(f"[{tag}] 예상 저축액에 부가 수입 줄", await sv.count() == 1 and "500,000" in await sv.inner_text())
            await sv.scroll_into_view_if_needed(); await pg.screenshot(path=os.path.join(OUT, f"{tag}_inflow_savings.png"))
            await sv.click(); await pg.wait_for_timeout(450)
            log(f"[{tag}] 예상 저축액 줄 → 목록", await pg.locator(".inflow-row").count() == 1)
            await pg.keyboard.press("Escape"); await pg.wait_for_timeout(400)
            await tab("home"); await month_budget()
            # 목록 → 고치기 (30만으로 · 태형)
            await pg.locator(".inflow-line").click(); await pg.wait_for_timeout(450)
            await pg.screenshot(path=os.path.join(OUT, f"{tag}_inflow_list.png"))
            await pg.locator(".inflow-row").first.click(); await pg.wait_for_timeout(450)
            await dlg.get_by_role("button", name="금액 비우기").click(); await pg.wait_for_timeout(150)
            await pg.fill("#inflowAmount", "300000"); await pg.locator("[data-who=태형]").click()
            await pg.locator("button[type=submit][form=inflowForm]").click(); await pg.wait_for_timeout(900)
            await ok_edit(pg)
            # 고치고 나면 목록으로 돌아와요 (‹ 뒤로)
            back_list = await pg.locator(".inflow-row").count() == 1
            row = await pg.locator(".inflow-row").first.inner_text() if back_list else ""
            log(f"[{tag}] 고치기 → 목록으로 · 30만 태형", back_list and "300,000" in row and "태형" in row, row.replace("\n", " / "))
            await pg.keyboard.press("Escape"); await pg.wait_for_timeout(400)
            log(f"[{tag}] 예산도 +30만으로", await month_budget() - before == 300000)
            # 지우기 → 되돌리기
            await pg.locator(".inflow-line").click(); await pg.wait_for_timeout(450)
            await pg.locator(".inflow-row").first.click(); await pg.wait_for_timeout(450)
            await dlg.get_by_role("button", name="지우기").click(); await pg.wait_for_timeout(300)
            await pg.locator("[role=alertdialog] button", has_text="지우기").click(); await pg.wait_for_timeout(700)
            gone = await pg.locator(".inflow-row").count() == 0 and await pg.locator(".inflow-empty").count() == 1
            log(f"[{tag}] 지우기 → 목록 비어요", gone)
            await pg.keyboard.press("Escape"); await pg.wait_for_timeout(400)
            log(f"[{tag}] 지우면 줄 · 예산 원래대로", await pg.locator(".inflow-line").count() == 0 and await month_budget() == before)
            undo = pg.get_by_role("button", name="되돌리기")
            if await undo.count(): await undo.first.click(); await pg.wait_for_timeout(700)
            log(f"[{tag}] 되돌리기", await pg.locator(".inflow-line").count() == 1)
            # 📋 내역 탭 (v3.2.156): 지출과 같이 · 초록 + · 합계 따로 · 필터 · 눌러서 고치기
            await tab("list")
            day = pg.locator(".inflow-day-row"); chip = lambda n: pg.locator(".filter-chip", has_text=n).first
            t = await day.first.inner_text() if await day.count() else ""
            s = await pg.locator(".list-summary").inner_text(); li = pg.locator(".list-inflow")
            log(f"[{tag}] 내역에 부가 수입 줄 · 합계 따로", await day.count() == 1 and "+300,000원" in t and s.startswith("지출") and "1건 · +300,000원" in await li.inner_text(), t.replace("\n", " / ") + " | " + s)
            await pg.screenshot(path=os.path.join(OUT, f"{tag}_inflow_tab.png"))
            seen = []
            for n in ["태형", "경은", "공동", "부가 수입", "회사 돈"]:
                await chip(n).click(); await pg.wait_for_timeout(200)
                seen.append((await day.count(), await pg.locator(".tx-row").count()))
            log(f"[{tag}] 필터: 받은 사람 · 부가 수입에만", [x[0] for x in seen] == [1, 0, 0, 1, 0] and seen[3][1] == 0, str(seen))
            await chip("부가 수입").click(); await pg.wait_for_timeout(200)
            await pg.screenshot(path=os.path.join(OUT, f"{tag}_inflow_tab_only.png"))
            await day.first.click(); await pg.wait_for_timeout(450)
            log(f"[{tag}] 내역 줄 → 고치는 창", await pg.input_value("#inflowMemo") == "연말 보너스")
            await pg.keyboard.press("Escape"); await pg.wait_for_timeout(400)
            log(f"[{tag}] 닫으면 내역 그대로", await dlg.count() == 0 and await day.count() == 1)
            await tab("home")
            # 다른 달 날짜로 적으면 그 달로 이동
            await pg.get_by_role("button", name="지출 기록").click(); await pg.wait_for_timeout(450)
            await dlg.get_by_role("button", name="부가 수입", exact=True).click(); await pg.wait_for_timeout(300)
            cur = await pg.input_value("#inflowDate")
            y, m = int(cur[:4]), int(cur[5:7]); pm = (y if m > 1 else y - 1, m - 1 if m > 1 else 12)
            await pg.fill("#inflowDate", f"{pm[0]}-{pm[1]:02d}-25"); await pg.fill("#inflowAmount", "100000")
            await pg.locator("button[type=submit][form=inflowForm]").click(); await pg.wait_for_timeout(1000)
            await ok_edit(pg)
            title = await pg.locator("body").inner_text()
            log(f"[{tag}] 지난달 날짜 → 그 달로 이동", f"{pm[1]}월 부가 수입" in title)
            # 💵 상대에게 알림 · 같이 보기 (v3.2.151)
            pushes = await pg.evaluate("()=>(window.__pushes||[]).filter(p=>p.title.includes('부가 수입')).map(p=>[p.kind,p.title,p.body])")
            log(f"[{tag}] 새로 적으면 알림 · 고치기엔 없음", len(pushes) == 2 and pushes[0][0] == "record", str(pushes))
            await pg.evaluate("()=>{const d=new Date(),p=n=>String(n).padStart(2,'0'),ym=d.getFullYear()+'-'+p(d.getMonth()+1);window.__store.set('ledgers/shared_household/inflows/partner',{date:ym+'-01',yearMonth:ym,amount:3000000,who:'경은',memo:'연말 보너스',createdBy:'u2',createdAt:Date.now()});window.__fire();}")
            await pg.wait_for_timeout(700)
            await pg.locator("button[aria-label='같이 보기']").first.click(); await pg.wait_for_timeout(500)
            item = pg.locator(".feed-item", has_text="연말 보너스")
            txt = (await item.first.inner_text()).replace("\n", " / ") if await item.count() else ""
            log(f"[{tag}] 상대가 적은 부가 수입이 같이 보기에", "부가 수입을 기록했어요 · +3,000,000원" in txt, txt)
            await pg.screenshot(path=os.path.join(OUT, f"{tag}_inflow_feed.png"))
            await item.first.locator(".feed-open").click(); await pg.wait_for_timeout(500)
            log(f"[{tag}] 소식을 누르면 그 기록", await pg.locator("#inflowMemo").input_value() == "연말 보너스")
            await pg.keyboard.press("Escape"); await pg.wait_for_timeout(300); await pg.keyboard.press("Escape"); await pg.wait_for_timeout(300)
        except Exception as e:
            log(f"[{tag}] 예외", False, str(e).split("\n")[0][:200])
            await pg.screenshot(path=os.path.join(OUT, f"FAIL_{tag}_inflow.png"), full_page=True)
        log(f"[{tag}] 콘솔/페이지 오류", not errs, " | ".join(errs)[:300])
        await b.close()

async def main():
    for w, s in [(430, "light"), (320, "dark")]:
        await run(w, s)
    bad = [r for r in results if not r[1]]
    print("\nFAILED:", [r[0] for r in bad])
    sys.exit(1 if bad else 0)

asyncio.run(main())
