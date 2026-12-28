import asyncio, os
from playwright.async_api import async_playwright
# 👆 옆으로 밀기 (v3.2.138): 아래 탭 · 분석 작은 탭 · 창 왼쪽 끝에서 뒤로 · 회색 바탕 · 그래프 위에서도 · 입력 칸 · 가로 스크롤 · 끄는 것과 안 부딪히기
URL = os.environ.get("BUJA_URL", "http://localhost:4173/")
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
os.makedirs(OUT, exist_ok=True)
LAUNCH = {"args": ["--no-sandbox"], **({"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {})}
results = []
def log(name, ok, info=""):
    results.append((name, ok, info)); print(("✅" if ok else "❌"), name, "" if ok else info, flush=True)

SEED = """()=>{const S=window.__store,B='ledgers/shared_household/';
  S.set(B+'profiles/u1',{name:'태형',prefs:{trendMode:'month'}});S.set(B+'profiles/u2',{name:'경은'});
  S.set(B+'config/defaultBudget',{income:4000000,foodIngredients:400000,foodDining:300000,foodCafe:100000,livingOther:200000});
  const now=new Date(),p=n=>String(n).padStart(2,'0');
  const at=(back,day)=>{const d=new Date(now.getFullYear(),now.getMonth()-back,Math.min(day,back?28:now.getDate()));return [d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate()),d.getFullYear()+'-'+p(d.getMonth()+1)];};
  for(let b=0;b<3;b++)for(let i=0;i<30;i++){const [date,yearMonth]=at(b,1+i%28);
    S.set(B+'transactions/t'+b+'_'+i,{date,yearMonth,category:['foodIngredients','foodDining','foodCafe','livingOther'][i%4],amount:3000+i*700,memo:'가게'+b+'_'+i,spender:'태형',createdBy:'u1',createdAt:i*1000});}
  S.set(B+'goals/g1',{name:'신혼여행',emoji:'✈️',target:3000000,saved:500000,history:[],createdAt:1});
  window.__fire();}"""

async def ok_edit(pg):
    """✏️ v3.2.179: 수정 확인 창이 뜨면 '수정하기'"""
    await pg.wait_for_timeout(250)
    b = pg.locator("[role=alertdialog] button", has_text="수정하기")
    if await b.count(): await b.click(); await pg.wait_for_timeout(800)

async def run(width, scheme, home_app=False):
    async with async_playwright() as p:
        b = await p.chromium.launch(**LAUNCH)
        ctx = await b.new_context(viewport={"width": width, "height": 844}, device_scale_factor=2, color_scheme=scheme, has_touch=True, is_mobile=True)
        if home_app: await ctx.add_init_script("Object.defineProperty(navigator,'standalone',{get:()=>true})")  # 아이폰 홈 화면 앱인 척
        pg = await ctx.new_page(); pg.set_default_timeout(5000)
        errs = []
        pg.on("pageerror", lambda e: errs.append("PAGEERR " + str(e)))
        pg.on("console", lambda m: errs.append("CONSOLE " + m.text) if m.type == "error" and "Failed to load resource" not in m.text else None)
        tag = f"{width}-{scheme}" + ("-홈앱" if home_app else "")
        await pg.goto(URL); await pg.wait_for_timeout(1800)
        await pg.evaluate(SEED); await pg.wait_for_timeout(600)
        cdp = await ctx.new_cdp_session(pg)
        W = width
        async def touch(kind, x=None, y=None):
            await cdp.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": [] if x is None else [{"x": x, "y": y}]})
        async def drag(x0, x1, y=500, y1=None, steps=10, gap=16):
            """누른 채 옆으로 (놓지 않아요)"""
            y1 = y if y1 is None else y1
            await touch("touchStart", x0, y)
            for i in range(1, steps + 1):
                await touch("touchMove", x0 + (x1 - x0) * i / steps, y + (y1 - y) * i / steps); await pg.wait_for_timeout(gap)
        async def drop(hold=150):
            if hold: await pg.wait_for_timeout(hold)  # 멈췄다 놓기 (튕기기가 아니게)
            await touch("touchEnd"); await pg.wait_for_timeout(500)
        async def swipe(x0, x1, y=500, hold=150, **k): await drag(x0, x1, y, **k); await drop(hold)
        async def tab(name, sub=None):
            await pg.locator(f"[data-tab={name}]").click(); await pg.wait_for_timeout(300)
            if sub: await pg.locator(f"[data-pane=cur] [data-sub={sub}]").click(); await pg.wait_for_timeout(450)
        async def here():
            t = await pg.locator("[data-tab][aria-current=page]").get_attribute("data-tab")
            return t + ("/" + await pg.locator("[data-pane=cur] [data-sub][aria-selected=true]").get_attribute("data-sub") if t == "analysis" else "")
        left = lambda sel: pg.evaluate("(s)=>{const e=document.querySelector(s);return e?Math.round(e.getBoundingClientRect().left):null}", sel)
        clean = lambda: pg.evaluate("()=>document.querySelectorAll('[data-pane]').length===1&&document.querySelectorAll('[data-view=next]').length===0&&[...document.querySelectorAll('[data-pane],[data-view]')].every(e=>!e.style.transform&&!e.parentElement.style.paddingTop)")
        shot = lambda name: pg.screenshot(path=os.path.join(OUT, f"{tag}_swipe_{name}.png"))
        title = lambda: pg.locator("[role=dialog]:not([aria-hidden]) h3").last.inner_text()
        dialogs = lambda: pg.locator("[role=dialog]").count()
        async def close_all():
            for _ in range(5):
                if await dialogs() == 0: return
                await pg.keyboard.press("Escape"); await pg.wait_for_timeout(350)
        async def check(name, fn):
            try:
                r = await fn(); log(f"[{tag}] {name}", r is True, str(r))
            except Exception as e:
                log(f"[{tag}] {name}", False, str(e).split("\n")[0][:200]); await shot("FAIL")
                try: await touch("touchEnd"); await pg.wait_for_timeout(400)
                except Exception: pass  # 누른 손가락이 없었으면 그냥 넘어가요
            await close_all()

        # ── 1. 아래 탭 ──
        async def half():
            await tab("home"); await drag(W - 40, W - 50 - W / 2)
            n, c = await left("[data-pane=next]"), await left("[data-pane=cur]")
            await shot("half_tab")
            await touch("touchMove", W - 50 - W * 0.2, 500); await drop()
            return (abs(n - W / 2) < 6 and abs(c + W / 2) < 6 and await here() == "home" and await clean()) or f"next={n} cur={c} {await here()}"
        await check("절반만 밀면 옆 탭이 절반 · 되돌리면 제자리", half)
        async def order():
            await tab("home"); got = [await here()]
            for _ in range(7): await swipe(W - 40, W - 50 - W * 0.45, y=130); got.append(await here())
            back = []
            for _ in range(7): await swipe(40, 50 + W * 0.45, y=130); back.append(await here())
            want = ["home", "list", "analysis/budget", "analysis/compare", "analysis/trend", "analysis/report", "me", "me"]
            return (got == want and back == want[:6][::-1] + ["home"] and await clean()) or f"{got} {back}"
        await check("순서: 홈 → 내역 → 분석 네 칸 → 나 → 거꾸로 (양 끝에서 멈춤)", order)
        async def short():
            await tab("home"); await swipe(W - 40, W - 50 - W * 0.36); a = await here()
            await swipe(W - 60, W - 170, hold=0, steps=3, gap=0); f = await here()
            return (a == "home" and f == "list") or f"36%={a} 튕김={f}"
        await check("40% 안 되면 제자리 · 짧아도 튕기면 넘어감", short)
        async def undo_flick():
            await tab("home"); await drag(W - 40, 60)
            for i in range(3): await touch("touchMove", 60 + 40 * (i + 1), 500)
            await drop(0); h = await here(); return h == "home" or h
        await check("많이 밀었다가 되돌리듯 튕기면 제자리", undo_flick)
        async def vertical():
            await tab("list"); y0 = await pg.evaluate("scrollY")
            await swipe(W - 100, W - 130, y=600, y1=300)
            y1 = await pg.evaluate("scrollY"); return (await here() == "list" and y1 > y0 + 100) or f"{await here()} {y0}->{y1}"
        await check("위아래 스크롤은 그대로", vertical)
        async def scrolled():
            await tab("list"); await pg.evaluate("scrollTo(0,500)"); await pg.wait_for_timeout(100)
            await drag(W - 40, 60)
            head = await pg.evaluate("()=>document.querySelector('[data-pane=next] header').getBoundingClientRect().top"); await shot("scrolled_tab"); await drop()
            y = await pg.evaluate("scrollY"); h2 = await pg.evaluate("()=>document.querySelector('[data-pane=cur] header').getBoundingClientRect().top")
            return (await here() == "analysis/budget" and y == 0 and abs(head - h2) < 1) or f"{await here()} y={y} {head} {h2}"
        await check("아래로 내려 보다 밀어도 옆 탭은 맨 위부터 · 놓을 때 안 튐", scrolled)
        async def no_click():
            await tab("list"); r = await pg.locator(".tx-row").nth(2).bounding_box()
            await swipe(W - 60, W - 130, y=r["y"] + r["height"] / 2)
            return (await dialogs() == 0 and await here() == "list") or f"dlg={await dialogs()}"
        await check("기록 줄 위에서 밀어도 기록이 안 열림", no_click)

        # ── 2. 분석 작은 탭은 아래 내용만 ──
        async def view_only():
            await tab("analysis", "compare"); h0 = await left("[data-pane=cur] header"); s0 = await left(".sub-tabs")
            await drag(W - 40, W - 50 - W / 2, y=130)
            h1, s1, c, n = await left("[data-pane=cur] header"), await left(".sub-tabs"), await left("[data-view=cur]"), await left("[data-view=next]")
            await shot("half_view"); await drop()
            return (h0 == h1 and s0 == s1 and c < 0 and 0 < n < W and await here() == "analysis/trend" and await clean()) or f"{h0},{h1} {s0},{s1} c={c} n={n} {await here()}"
        await check("분석 안에서는 머리 · 작은 탭은 가만히, 내용만 움직임", view_only)
        async def view_scrolled():
            await tab("analysis", "budget"); await pg.evaluate("scrollTo(0,600)"); await pg.wait_for_timeout(100)
            box = await pg.evaluate("()=>{const e=[...document.querySelectorAll('[data-view=cur] section')].pop().getBoundingClientRect();return e.top+30}")
            await drag(W - 40, 60, y=max(60, min(700, box)))
            t = await pg.evaluate("()=>document.querySelector('[data-view=next]').getBoundingClientRect().top"); await shot("scrolled_view"); await drop()
            y = await pg.evaluate("scrollY"); return (0 <= t < 60 and y == 0 and await here() == "analysis/compare") or f"top={t} y={y} {await here()}"
        await check("분석을 내려 보다 밀면 옆 내용은 맨 위부터 보임", view_scrolled)

        # ── 4. 안 부딪히기 ──
        async def center(sel):
            e = pg.locator(sel).first; await e.scroll_into_view_if_needed(); await pg.wait_for_timeout(100)
            r = await e.bounding_box(); return r["x"] + r["width"] / 2, r["y"] + r["height"] / 2
        async def empty_area():
            # 📱 12/22 태형 화면: 결산처럼 내용이 짧으면 카드 아래 빈 곳에서도 넘어가야 해요 · 스크롤할 게 없으면 스크롤도 없게
            await tab("analysis", "report")
            low = await pg.evaluate("()=>Math.max(...[...document.querySelectorAll('[data-view=cur] section, [data-view=cur] button')].map(e=>e.getBoundingClientRect().bottom))")
            over = await pg.evaluate("document.documentElement.scrollHeight - window.innerHeight")
            await swipe(40, 50 + W * 0.45, y=700); a = await here()
            await tab("analysis", "report"); await swipe(W - 40, W - 50 - W * 0.45, y=700); c = await here()
            return (low < 690 and over <= 0 and a == "analysis/trend" and c == "me") or f"내용 끝={low} 넘침={over} ←{a} →{c}"
        await check("내용이 짧은 화면: 빈 곳에서 밀어도 넘어감 · 스크롤 없음", empty_area)
        async def chart():
            # 막대는 누르기만 해서 밀기와 안 부딪혀요: 밀면 넘어가고, 누르면 그 막대를 골라요
            await tab("analysis", "trend"); bar = pg.locator("[data-pane=cur] .h-36 button").nth(4); await bar.scroll_into_view_if_needed(); await pg.wait_for_timeout(100)
            r = await bar.bounding_box(); y = r["y"] + r["height"] / 2; t0 = await pg.inner_text("[data-view=cur]")
            await pg.touchscreen.tap(r["x"] + r["width"] / 2, y); await pg.wait_for_timeout(200); t1 = await pg.inner_text("[data-view=cur]"); a = await here()
            await swipe(W - 60, 60, y=y); return (t0 != t1 and a == "analysis/trend" and await here() == "analysis/report") or f"고름={t0 != t1} {a} → {await here()}"
        await check("막대그래프: 누르면 고르고, 밀면 넘어감", chart)
        async def donut():
            await tab("analysis", "budget"); x, y = await center(".category-donut svg"); n0 = await dialogs()
            await swipe(x + 50, 20, y=y); return (await here() == "analysis/compare" and n0 == await dialogs()) or await here()
        await check("도넛 위에서 밀어도 넘어감 (내역 창은 안 열림)", donut)
        async def anywhere():
            # 12/23 태형: "흰 카드를 밀어야만 가서 안되는 줄 알았네" → 맨 위부터 아래 탭 바로 위까지 어디서 시작해도, 비스듬해도
            bad = []
            # 흐름은 '항목별 흐름'이 생겨서 위아래로 스크롤돼요 (v3.2.158) → 스크롤되는 화면 기준(약 35도)까지만 비스듬히
            for sub, lean in [("trend", 0.3), ("report", 0.4)]:
                for y in range(6, 760, 58):
                    await tab("analysis", sub); up = 1 if y < 400 else -1
                    await swipe(W - 40, W - 50 - W * 0.45, y=y, y1=y + up * W * lean, steps=6, hold=120)
                    if await here() != {"trend": "analysis/report", "report": "me"}[sub]: bad.append((sub, y, await here()))
            return not bad or str(bad)
        if width == 430: await check("흐름 · 결산: 회색 · 빈 곳 · 카드 어디서나, 비스듬히 밀어도 넘어감", anywhere)
        async def tabbar():
            await tab("analysis", "report"); await swipe(W - 40, 40, y=815); return await here() == "analysis/report" or await here()
        await check("아래 탭 위에서 민 건 안 받음", tabbar)
        async def chips():
            await tab("list"); x, y = await center(".filter-chip"); sel = ".filter-chip"
            await swipe(W - 60, 60, y=y)
            sx = await pg.evaluate("()=>document.querySelector('.filter-chip').parentElement.scrollLeft")
            return (await here() == "list" and sx > 0) or f"{await here()} scrollLeft={sx}"
        await check("필터 줄은 옆으로 스크롤만", chips)
        async def field():
            await tab("list"); await pg.click("[data-pane=cur] [aria-label=검색]"); await pg.wait_for_timeout(200)
            x, y = await center("[data-pane=cur] input"); await swipe(W - 60, 40, y=y); return await here() == "list" or await here()
        await check("입력 칸 위에서는 안 넘어감", field)

        # ── 3. 창 ──
        async def root_back():
            await tab("list"); await pg.locator(".tx-row").first.click(); await pg.wait_for_timeout(400)
            await drag(5, 15 + W / 2, y=780)
            l = await left("[role=dialog]"); bg = await pg.evaluate("()=>getComputedStyle(document.querySelector('[role=dialog]').parentElement).backgroundColor"); await shot("half_sheet")
            await drop(); n = await dialogs(); lock = await pg.evaluate("document.body.style.position"); inapp = pg.url.startswith(URL)
            return (abs(l - W / 2) < 6 and "0.2" in bg and n == 0 and lock == "" and inapp) or f"left={l} bg={bg} dlg={n} lock={lock}"
        await check("창: 왼쪽 끝에서 밀면 닫힘 · 뒤에 앱 화면", root_back)
        async def cancel():
            await tab("list"); await pg.locator(".tx-row").first.click(); await pg.wait_for_timeout(400)
            await swipe(20, 30 + W * 0.3, y=780); n1 = await dialogs(); l = await left("[role=dialog]")
            await swipe(120, W - 20, y=780); n2 = await dialogs()
            return (n1 == 1 and l == 0 and n2 == 1) or f"덜 밀기={n1} left={l} 가운데서={n2}"
        await check("창: 덜 밀면 제자리 · 가운데서 밀면 그대로", cancel)
        async def nested():
            await tab("analysis", "trend"); await pg.locator(".trend-open").click(); await pg.wait_for_timeout(450)
            t0 = await title(); body = "()=>{const b=document.querySelectorAll('[role=dialog] .overflow-y-auto');return b.length?Math.round(b[0].scrollTop):-1}"
            await pg.evaluate("()=>{document.querySelector('[role=dialog] .overflow-y-auto').scrollTop=300}"); s0 = await pg.evaluate(body)
            await pg.locator("[role=dialog] .tx-row").nth(6).click(); await pg.wait_for_timeout(450); t1 = await title()
            await drag(5, 15 + W / 2, y=60 + 700)
            under = await pg.locator("[role=dialog] h3").first.inner_text(); n = await dialogs(); s1 = await pg.evaluate(body); await shot("half_nested")
            await drop(); t2 = await title(); n2 = await dialogs(); s2 = await pg.evaluate(body)
            if home_app: await swipe(5, W - 20, y=760)
            else: await pg.go_back(); await pg.wait_for_timeout(500)
            n3 = await dialogs()
            return (t1 == "기록 수정" and under == t0 and n == 2 and t2 == t0 and n2 == 1 and s0 == s1 == s2 and s0 > 0 and n3 == 0 and pg.url.startswith(URL)) or f"{t0}|{t1}|{under}|{t2} n={n},{n2},{n3} s={s0},{s1},{s2}"
        await check("창 안의 창: 뒤에 앞 창(보던 자리 그대로) → 앞 창으로 → 뒤로가기 한 번에 닫힘", nested)
        async def nested_cancel():
            await tab("analysis", "trend"); await pg.locator(".trend-open").click(); await pg.wait_for_timeout(450)
            await pg.locator("[role=dialog] .tx-row").first.click(); await pg.wait_for_timeout(450)
            await swipe(5, 15 + W * 0.3, y=760); n = await dialogs(); t = await title()
            await pg.click("[role=dialog] [aria-label='뒤로']"); await pg.wait_for_timeout(450); t2 = await title()
            return (n == 1 and t == "기록 수정" and "내역" in t2) or f"{n} {t} {t2}"
        await check("창 안의 창: 덜 밀면 그대로 · ‹ 뒤로도 그대로", nested_cancel)
        async def search():
            await tab("home"); await pg.click("[aria-label='전체 기간 검색']"); await pg.wait_for_timeout(500)
            await pg.fill("#searchAllInput", "가게1"); await pg.wait_for_timeout(300)
            await pg.locator(".search-row").first.click(); await pg.wait_for_timeout(450)
            r0 = await pg.evaluate("window.__reads.total"); await drag(5, 15 + W / 2, y=760)
            rows = await pg.locator(".search-row").count(); r1 = await pg.evaluate("window.__reads.total"); await shot("half_search"); await drop()
            q = await pg.input_value("#searchAllInput"); return (rows > 0 and r0 == r1 and q == "가게1") or f"rows={rows} reads={r0}->{r1} q={q}"
        await check("검색 → 기록: 뒤에 검색 결과가 바로 보이고, 미는 동안 새로 안 읽음", search)
        async def category():
            await tab("me"); await pg.click("#openCategoriesBtn"); await pg.wait_for_timeout(400)
            await pg.click("#addCategoryBtn"); await pg.wait_for_timeout(400); t1 = await title()
            await drag(5, 15 + W / 2, y=760); under = await pg.locator("[role=dialog] h3").first.inner_text(); await shot("half_category"); await drop()
            t2 = await title(); await swipe(5, W - 20, y=760); n = await dialogs()
            return (t1 == "새 항목 만들기" and under == t2 == "카테고리 관리" and n == 0) or f"{t1}|{under}|{t2} n={n}"
        await check("카테고리 관리 → 새 항목: 밀면 목록으로 → 한 번 더 밀면 닫힘", category)
        async def goal():
            await tab("home"); g = pg.locator("[data-pane=cur] button", has_text="목표까지").first; await g.scroll_into_view_if_needed(); await g.click(); await pg.wait_for_timeout(450)
            t0 = await title(); await pg.locator("[role=dialog] button", has_text="수정").first.click(); await pg.wait_for_timeout(450); t1 = await title()
            await swipe(5, W - 20, y=760); t2 = await title()
            await pg.locator("[role=dialog] button", has_text="수정").first.click(); await pg.wait_for_timeout(450)
            await pg.fill("#goalName", "여름여행"); await pg.locator("button[form=goalForm]").click(); await pg.wait_for_timeout(700)
            await ok_edit(pg)
            n = await dialogs(); name = await pg.evaluate("window.__store.get('ledgers/shared_household/goals/g1').name")
            return (t1 == "목표 수정" and t0 == t2 and n == 0 and name == "여름여행") or f"{t0}|{t1}|{t2} n={n} {name}"
        await check("저축 목표 → 수정: 밀면 앞 창으로 · 저장하면 다 닫힘", goal)
        async def sheet_guard():
            await tab("list"); await pg.locator(".tx-row").first.click(); await pg.wait_for_timeout(400)
            x, y = await center("#expenseMemo"); r = await pg.locator("#expenseMemo").bounding_box()
            await swipe(r["x"] + 4, W - 20, y=y); n = await dialogs(); return n == 1 or f"dlg={n}"
        await check("창 안 입력 칸에서 시작하면 안 닫힘", sheet_guard)
        async def header():
            await tab("list"); await pg.locator(".tx-row").first.click(); await pg.wait_for_timeout(500)
            r = await pg.locator("[role=dialog] h3").bounding_box(); await drag(8, 20 + W * 0.3, y=r["y"], y1=r["y"] + 12)
            tf = await pg.evaluate("document.querySelector('[role=dialog]').style.transform"); await drop(); n1 = await dialogs()
            await drag(W / 2, W / 2, y=r["y"], y1=r["y"] + 200); await drop(); n2 = await dialogs()
            return ("translateX" in tf and n1 == 1 and n2 == 0) or f"{tf} {n1} {n2}"
        await check("창 머리: 옆으로 밀기와 아래로 끌어 닫기가 안 섞임", header)
        async def reopen():
            await tab("list")
            for _ in range(3):
                await pg.locator(".tx-row").first.click(); await pg.wait_for_timeout(350)
                await drag(5, W - 20, y=760); await touch("touchEnd"); await pg.wait_for_timeout(230)
                await pg.get_by_role("button", name="지출 기록").click(force=True); await pg.wait_for_timeout(700)
                if await dialogs():
                    v = await pg.evaluate("()=>{const e=document.querySelector('[role=dialog]');return getComputedStyle(e).visibility+Math.round(e.getBoundingClientRect().left)}")
                    if v != "visible0": return v
                await close_all()
            return await pg.evaluate("document.body.style.position") == "" and pg.url.startswith(URL)
        await check("밀어서 닫자마자 새 창을 열어도 멀쩡함", reopen)
        async def report_seen():
            await tab("home"); await pg.click("[data-pane=cur] [aria-label='이전 달']"); await pg.wait_for_timeout(600); await tab("me")
            seen = "()=>JSON.stringify((window.__store.get('ledgers/shared_household/profiles/u1').prefs||{}).reportSeen||[])"
            await pg.wait_for_timeout(600); a = await pg.evaluate(seen); await swipe(40, 50 + W * 0.3, y=130); await pg.wait_for_timeout(600); c = await pg.evaluate(seen)
            await swipe(40, 50 + W * 0.5, y=130); await pg.wait_for_timeout(900); d = await pg.evaluate(seen); at = await here()
            await tab("home"); await pg.click("[data-pane=cur] [aria-label='다음 달']"); await pg.wait_for_timeout(500)
            return (a == c and d != c and at == "analysis/report") or f"{a} {c} {d} {at}"
        await check("성적표가 살짝 보이기만 하면 '열어봤어요' 저장 안 함 · 넘어가면 저장", report_seen)
        if home_app:
            async def no_history():
                # 📱 12/22 태형 화면: 방문 기록이 남으면 화면 끝에서 밀 때 아이폰이 '앞으로 가기'를 해요 → 창 · 확인 창을 열고 닫아도 0개
                n0 = await pg.evaluate("history.length"); await tab("list")
                await pg.locator(".tx-row").first.click(); await pg.wait_for_timeout(450); a = await pg.evaluate("history.length")
                await pg.locator("[role=dialog] button", has_text="지우기").first.click(); await pg.wait_for_timeout(400)
                al = await pg.locator("[role=alertdialog]").count(); c = await pg.evaluate("history.length")
                await pg.locator("[role=alertdialog] button", has_text="취소").click(); await pg.wait_for_timeout(400); n1 = await dialogs()
                await swipe(5, W - 20, y=760); n2 = await dialogs()
                await tab("analysis", "report"); await swipe(W - 3, W - 13 - W * 0.45, y=700); h = await here()
                return (n0 == a == c and al == 1 and n1 == 1 and n2 == 0 and h == "me") or f"기록 {n0},{a},{c} 확인창={al} 창={n1},{n2} {h}"
            await check("홈 화면 앱: 방문 기록 안 쌓임 · 확인 창 취소 · 결산 맨 끝에서 밀면 나 탭", no_history)
        w = await pg.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        log(f"[{tag}] 가로 넘침 없음", w <= 1, f"{w}px")
        log(f"[{tag}] 콘솔 · 페이지 오류", not errs, " | ".join(errs[:4]))
        await b.close()

async def main():
    for w, s, h in [(430, "light", False), (390, "dark", False), (430, "light", True)]: await run(w, s, h)
    print("\nFAILED:", [r[0] + " " + r[2] for r in results if not r[1]])
asyncio.run(main())
