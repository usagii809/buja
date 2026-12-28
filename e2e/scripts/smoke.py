import asyncio, json, sys
from playwright.async_api import async_playwright
# 가짜 DB 화면 점검 (CLAUDE.md · e2e/scripts/README.md 참고)
import os
URL = os.environ.get("BUJA_URL", "http://localhost:4173/")
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
os.makedirs(OUT, exist_ok=True)
# 크롬 위치 (없으면 Playwright에 딸린 Chromium)
LAUNCH = {"args": ["--no-sandbox"], **({"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {})}
results=[]
def log(name, ok, info=""):
    results.append((name, ok, info)); print(("✅" if ok else "❌"), name, info, flush=True)

CUR={}
async def step(name, coro):
    try:
        r = await coro
        if r is True or r is None: log(name, True)
        elif isinstance(r, int) and not isinstance(r, bool): log(name, True, str(r))
        else: log(name, False, str(r))
    except Exception as e:
        log(name, False, str(e).split("\n")[0][:160])
        pg0 = CUR.get("pg")
        if pg0: await pg0.screenshot(path=os.path.join(OUT, f"FAIL_")+name.replace(" ","_").replace("/","_")[:40]+".png")
    # 실패해도 다음 단계가 깨끗한 화면에서 시작하게
    pg = CUR.get("pg")
    if pg:
        if await pg.locator("[role=alertdialog]").count(): await pg.locator("[role=alertdialog] button", has_text="취소").click(); await pg.wait_for_timeout(300)
        for _ in range(4):
            if await pg.locator("[role=dialog]").count()==0: break
            await pg.keyboard.press("Escape"); await pg.wait_for_timeout(350)
        await pg.evaluate("window.scrollTo(0,0)")

async def run(width, scheme):
    async with async_playwright() as p:
        b = await p.chromium.launch(**LAUNCH)
        ctx = await b.new_context(viewport={"width":width,"height":844}, device_scale_factor=2, color_scheme=scheme)
        pg = await ctx.new_page(); pg.set_default_timeout(5000)
        errs=[]
        pg.on("pageerror", lambda e: errs.append("PAGEERR "+str(e)))
        pg.on("console", lambda m: errs.append("CONSOLE "+m.text) if m.type=="error" and "Failed to load resource" not in m.text else None)
        pg.on("response", lambda r: errs.append(f"HTTP{r.status} {r.url}") if r.status>=400 and "localhost" in r.url else None)
        CUR["pg"]=pg
        tag=f"{width}-{scheme}"
        await pg.goto(URL); await pg.wait_for_timeout(1800)
        await pg.evaluate("()=>{const S=window.__store,B='ledgers/shared_household/';S.set(B+'profiles/u1',{name:'태형'});S.set(B+'profiles/u2',{name:'경은'});window.__fire();}")
        await pg.wait_for_timeout(500)
        dlg = pg.locator("[role=dialog]")
        async def close_all():
            for _ in range(4):
                if await dlg.count()==0: return
                await pg.keyboard.press("Escape"); await pg.wait_for_timeout(350)
        # 🧭 v3 아래 탭: home · list · analysis · me
        async def tab(name, sub=None):
            await pg.locator(f"[data-tab={name}]").click(); await pg.wait_for_timeout(350)
            if sub: await pg.locator(f"[data-sub={sub}]").click(); await pg.wait_for_timeout(350)
        async def no_hscroll():
            w = await pg.evaluate("document.documentElement.scrollWidth - window.innerWidth")
            return True if w <= 1 else f"가로 넘침 {w}px"
        await step(f"[{tag}] 첫 화면 · 로딩 걷힘", pg.evaluate("document.querySelectorAll('.splash').length===0"))
        await step(f"[{tag}] 가로 넘침 없음(홈)", no_hscroll())
        await pg.screenshot(path=os.path.join(OUT, f"{tag}_home.png"), full_page=True)
        # 탭마다 가로 넘침 · 화면 남김
        async def tabs_ok():
            bad = []
            for name, sub in [("list", None), ("analysis", "budget"), ("analysis", "compare"), ("analysis", "trend"), ("analysis", "report"), ("me", None)]:
                await tab(name, sub)
                h = await no_hscroll()
                if h is not True: bad.append(f"{name}/{sub}: {h}")
                await pg.screenshot(path=os.path.join(OUT, f"{tag}_tab_{name}{'_'+sub if sub else ''}.png"), full_page=True)
            cur = await pg.locator("[data-tab=me]").get_attribute("aria-current")
            await tab("home")
            return (not bad and cur == "page") or " | ".join(bad) or f"aria-current={cur}"
        await step(f"[{tag}] 아래 탭 5칸 · 가로 넘침 없음", tabs_ok())

        # 지출 기록 (계산식)
        async def add_expense():
            await tab("list")  # 기록은 내역 탭에서 확인 (＋는 어느 탭에서나)
            await pg.get_by_role("button", name="지출 기록").click(); await pg.wait_for_timeout(400)
            await pg.fill("#expenseAmount", "12000+3000")
            await pg.fill("#expenseMemo", "스모크카페")
            await pg.locator("button[type=submit][form=expenseForm]").click(); await pg.wait_for_timeout(900)
            # 확인창(예산 경고/중복 등) 뜨면 확인
            n = await pg.locator(".tx-row", has_text="스모크카페").count()
            amt = await pg.locator(".tx-row", has_text="스모크카페").first.inner_text() if n else ""
            return (n==1 and "15,000" in amt) or f"rows={n} text={amt[:60]}"
        await step(f"[{tag}] 지출 기록(12000+3000)", add_expense())
        async def closed(): return (await dlg.count()==0) or "시트가 남아 있음"
        await step(f"[{tag}] 시트 닫힘", closed())
        # 중복 경고
        async def dup():
            await pg.get_by_role("button", name="지출 기록").click(); await pg.wait_for_timeout(400)
            await pg.fill("#expenseAmount", "15000"); await pg.fill("#expenseMemo", "스모크카페")
            await pg.locator("button[type=submit][form=expenseForm]").click(); await pg.wait_for_timeout(600)
            txt = await pg.locator("body").inner_text()
            warned = "같은" in txt and ("두 번" in txt or "이미" in txt)
            # 취소
            btns = pg.get_by_role("button", name="취소")
            if await btns.count(): await btns.first.click(); await pg.wait_for_timeout(300)
            await close_all()
            n = await pg.locator(".tx-row", has_text="스모크카페").count()
            return (warned and n==1) or f"warned={warned} rows={n}"
        await step(f"[{tag}] 같은 지출 두 번 경고", dup())
        # 수정
        async def edit():
            await pg.locator(".tx-row", has_text="스모크카페").first.click(); await pg.wait_for_timeout(400)
            # 금액 칸은 누르면 커서가 맨 뒤로 가요(+3000 이어 쓰기용) → fill은 '15,000' 뒤에 붙여서 15억이 돼요.
            # 그래서 누르고 → 전체 선택 → 새로 써요 (예전 검사는 "16,000"이 들어 있기만 보면 통과라 못 잡았어요)
            await pg.wait_for_function("()=>{const e=document.querySelector('#expenseAmount'); return e && e.value.replace(/[^0-9]/g,'')==='15000'}")
            await pg.locator("#expenseAmount").click(); await pg.wait_for_timeout(120)
            await pg.keyboard.press("Control+A"); await pg.keyboard.type("16000")
            await pg.locator("button[type=submit][form=expenseForm]").click(); await pg.wait_for_timeout(500)
            ask = await pg.locator("[role=alertdialog]").inner_text()
            if "15,000원 → 16,000원" not in ask: return "수정 확인 창: " + ask[:80]
            await pg.locator("[role=alertdialog] button", has_text="수정하기").click(); await pg.wait_for_timeout(700)
            t = await pg.locator(".tx-row", has_text="스모크카페").first.inner_text()
            return ("16,000" in t and "016,000" not in t) or t[:80]
        await step(f"[{tag}] 기록 수정", edit())
        # 확인 창도 휴대폰 뒤로가기로 (v3.1.120): 확인 창만 닫히고 → 한 번 더 누르면 창 → 앱 밖으론 안 나가요
        async def confirm_back():
            await pg.locator(".tx-row", has_text="스모크카페").first.click(); await pg.wait_for_timeout(400)
            await pg.locator("[role=dialog] button", has_text="지우기").last.click(); await pg.wait_for_timeout(400)
            a0 = await pg.locator("[role=alertdialog]").count()
            await pg.go_back(); await pg.wait_for_timeout(500)
            a1 = await pg.locator("[role=alertdialog]").count(); d1 = await dlg.count()
            await pg.go_back(); await pg.wait_for_timeout(500)
            d2 = await dlg.count(); kept = await pg.locator(".tx-row", has_text="스모크카페").count()==1
            inapp = "localhost" in pg.url or URL in pg.url
            return (a0==1 and a1==0 and d1>=1 and d2==0 and kept and inapp) or f"a0={a0} a1={a1} d1={d1} d2={d2} kept={kept} url={pg.url}"
        await step(f"[{tag}] 확인 창 → 뒤로가기 → 창 → 뒤로가기", confirm_back())
        # 지우기 + 되돌리기
        async def delete_undo():
            await pg.locator(".tx-row", has_text="스모크카페").first.click(); await pg.wait_for_timeout(400)
            await pg.locator("[role=dialog] button", has_text="지우기").last.click(); await pg.wait_for_timeout(400)
            await pg.locator("[role=alertdialog] button", has_text="지우기").click(); await pg.wait_for_timeout(700)
            gone = await pg.locator(".tx-row", has_text="스모크카페").count()==0
            undo = pg.locator(".toast-action", has_text="되돌리기")
            if await undo.count(): await undo.click(); await pg.wait_for_timeout(700)
            back = await pg.locator(".tx-row", has_text="스모크카페").count()==1
            # 버튼으로 닫은 확인 창 기록은 되돌려져서: 다음 창도 뒤로가기 한 번에 닫히고 앱 안에 남아요
            await pg.click("[aria-label='전체 기간 검색']"); await pg.wait_for_timeout(400)
            await pg.go_back(); await pg.wait_for_timeout(500)
            inapp = (await dlg.count()==0) and ("localhost" in pg.url or URL in pg.url)
            return (gone and back and inapp) or f"gone={gone} back={back} inapp={inapp} url={pg.url}"
        await step(f"[{tag}] 지우기 → 되돌리기", delete_undo())

        # 각종 시트 열고 닫기
        async def open_close(label, opener, check=None, shot=None):
            await opener(); await pg.wait_for_timeout(500)
            c = await dlg.count()
            if shot: await pg.screenshot(path=os.path.join(OUT, f"{tag}_{shot}.png"))
            h = await no_hscroll()
            extra = await check() if check else True
            await close_all()
            left = await dlg.count()
            return (c>=1 and h is True and extra is True and left==0) or f"opened={c} hscroll={h} check={extra} left={left}"
        async def has_notify(): return await pg.locator("#notifyRow").count()==1
        async def settings_tab():
            await tab("me")
            ok = await has_notify() and await pg.locator(".settings-page").count()==1 and await dlg.count()==0
            h = await no_hscroll()
            await pg.screenshot(path=os.path.join(OUT, f"{tag}_settings.png"), full_page=True)
            return (ok and h is True) or f"page={ok} hscroll={h}"
        await step(f"[{tag}] 나 탭 = 설정 화면", settings_tab())
        async def cat_open():
            await tab("me")
            await pg.click("#openCategoriesBtn"); await pg.wait_for_timeout(400)
            t1 = await pg.locator("[role=dialog] h3").first.inner_text()
            await close_all()
            still = await pg.locator(".settings-page").count()==1
            return ("카테고리" in t1 and still) or f"{t1} still={still}"
        await step(f"[{tag}] 나 → 카테고리 관리 열고 닫기", cat_open())
        async def patch_notes():
            await tab("me")
            await pg.click("#openPatchNotesBtn"); await pg.wait_for_timeout(400)
            t1 = await pg.locator("[role=dialog] h3").first.inner_text()
            n = await pg.locator("[role=dialog] .patch-notes section").count()
            await pg.screenshot(path=os.path.join(OUT, f"{tag}_patchnotes.png"))
            await close_all()
            still = await pg.locator(".settings-page").count()==1
            return ("업데이트 내역" in t1 and n > 0 and still) or f"{t1} n={n} still={still}"
        await step(f"[{tag}] 나 → 업데이트 내역 열고 닫기", patch_notes())
        async def rec_back():
            await tab("me")
            await pg.locator("[data-quick=budget]").click(); await pg.wait_for_timeout(400)
            await pg.locator("[role=dialog] .recurring-fixed button").first.click(); await pg.wait_for_timeout(400)
            t1 = await pg.locator("[role=dialog] h3").first.inner_text()
            await pg.click("[role=dialog] [aria-label='뒤로']"); await pg.wait_for_timeout(400)
            t2 = await pg.locator("[role=dialog] h3").first.inner_text()
            await close_all()
            return ("정기 결제" in t1 and "예산" in t2) or f"{t1} -> {t2}"
        await step(f"[{tag}] 예산 설정 → 정기 결제 → ‹ 뒤로", rec_back())
        async def hist_back():
            await tab("home")
            await pg.click("[aria-label='전체 기간 검색']"); await pg.wait_for_timeout(400)
            await pg.go_back(); await pg.wait_for_timeout(500)
            return (await dlg.count()==0 and ("localhost" in pg.url or URL in pg.url)) or f"dialogs={await dlg.count()} url={pg.url}"
        await step(f"[{tag}] 휴대폰 뒤로가기로 시트 닫기", hist_back())
        await step(f"[{tag}] 검색", open_close("search", lambda: pg.click("[aria-label='전체 기간 검색']"), None, "search"))
        async def search_q():
            await pg.click("[aria-label='전체 기간 검색']"); await pg.wait_for_timeout(400)
            await pg.fill("#searchAllInput", "스모크"); await pg.wait_for_timeout(500)
            t = await pg.locator("#searchSummary").inner_text() if await pg.locator("#searchSummary").count() else await pg.locator("[role=dialog]").inner_text()
            await close_all()
            return ("1" in t) or t[:80]
        await step(f"[{tag}] 검색어 결과", search_q())
        await tab("home")
        await step(f"[{tag}] 같이 보기", open_close("feed", lambda: pg.click("[aria-label='같이 보기']"), None, "feed"))
        await step(f"[{tag}] 복권", open_close("lottery", lambda: pg.click("[aria-label='오늘의 복권 열기']"), None, "lottery"))
        await step(f"[{tag}] 쿠폰함", open_close("coupons", lambda: pg.click("[aria-label='쿠폰함 열기']"), None, "coupons"))
        async def budget():
            await tab("analysis", "budget")
            await pg.get_by_role("button", name="예산 설정").first.click()
        await step(f"[{tag}] 예산 설정", open_close("budget", budget, None, "budget"))
        async def year():
            await tab("analysis", "report")
            el = pg.locator("#openYearBtn"); await el.scroll_into_view_if_needed(); await el.click()
        await step(f"[{tag}] 연간 결산", open_close("year", year, None, "year"))
        async def goal():
            await tab("home")
            el = pg.locator("button", has_text="목표까지").first; await el.scroll_into_view_if_needed(); await el.click()
        await step(f"[{tag}] 저축 목표", open_close("goal", goal, None, "goal"))
        async def recurring():
            await tab("me"); await pg.click("#openRecurringBtn")
        await step(f"[{tag}] 정기 결제", open_close("recurring", recurring, None, "recurring"))
        await tab("home")
        # 복권 긁기
        async def scratch():
            await pg.click("[aria-label='오늘의 복권 열기']"); await pg.wait_for_timeout(500)
            btn = pg.locator("[role=dialog] button", has_text="긁")
            if await btn.count(): await btn.first.click(); await pg.wait_for_timeout(800)
            t = await pg.locator("[role=dialog]").inner_text()
            await close_all()
            return True
        await step(f"[{tag}] 복권 긁기", scratch())
        # 달 이동
        async def months():
            await pg.click("[aria-label='이전 달']"); await pg.wait_for_timeout(700)
            h1 = await pg.locator("h1").inner_text()
            await pg.screenshot(path=os.path.join(OUT, f"{tag}_prev.png"), full_page=True)
            hs = await no_hscroll()
            await pg.click("[aria-label='다음 달']"); await pg.wait_for_timeout(400)
            await pg.click("[aria-label='다음 달']"); await pg.wait_for_timeout(700)
            h2 = await pg.locator("h1").inner_text()
            await pg.screenshot(path=os.path.join(OUT, f"{tag}_next.png"), full_page=True)
            await pg.click("[aria-label='이전 달']"); await pg.wait_for_timeout(500)
            return (hs is True) or f"{h1} {h2} {hs}"
        await step(f"[{tag}] 지난달 · 다음 달", months())
        # 빠르게 열고 닫기 반복
        async def rapid():
            for _ in range(5):
                await pg.click("[aria-label='같이 보기']", force=True); await pg.wait_for_timeout(60)
                await pg.keyboard.press("Escape"); await pg.wait_for_timeout(60)
            await pg.wait_for_timeout(600)
            locked = await pg.evaluate("document.body.style.position")
            return (await dlg.count()==0 and locked=="") or f"dialogs={await dlg.count()} bodyPos={locked}"
        await step(f"[{tag}] 빠르게 열고 닫기 5번 (화면 잠김 안 남기)", rapid())
        log(f"[{tag}] 콘솔/페이지 오류", len(errs)==0, " | ".join(errs[:5]))
        await b.close()

async def main():
    for w, s in [(390,"light"), (320,"dark")]:
        await run(w, s)
    print("\nFAILED:", [r[0]+" "+r[2] for r in results if not r[1]])
asyncio.run(main())
