import asyncio, os, re, sys
from playwright.async_api import async_playwright
# 🏆 우리 등수 (v3.2.135): 나 탭 프로필 "태형 · 9등 신랑감" · "우리 등수" 줄 → 창 · ▲▼ · 두 사람 같이 보는 꺾은선 · 겹칠 때 구분(실선/점선 · 동그라미/네모)
URL = os.environ.get("BUJA_URL", "http://localhost:4173/")
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
os.makedirs(OUT, exist_ok=True)
LAUNCH = {"args": ["--no-sandbox"], **({"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {})}
results = []
def log(name, ok, info=""):
    results.append((name, ok, info)); print(("✅" if ok else "❌"), name, info, flush=True)

JS_DAYS = """(n)=>{const d=new Date();d.setDate(d.getDate()-n);const p=x=>String(x).padStart(2,'0');return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate());}"""
md = lambda s: f"{int(s[5:7])}/{int(s[8:])}"

async def run(width, scheme):
    async with async_playwright() as p:
        b = await p.chromium.launch(**LAUNCH)
        ctx = await b.new_context(viewport={"width": width, "height": 844}, device_scale_factor=2, color_scheme=scheme)
        pg = await ctx.new_page(); pg.set_default_timeout(5000)
        errs = []
        pg.on("pageerror", lambda e: errs.append("PAGEERR " + str(e)))
        # 글꼴(CDN) 못 받는 시험 환경 소리는 빼고, 앱이 낸 오류만
        pg.on("console", lambda m: errs.append("CONSOLE " + m.text) if m.type == "error" and "Failed to load resource" not in m.text else None)
        tag = f"{width}-{scheme}"
        await pg.goto(URL); await pg.wait_for_timeout(1800)
        await pg.evaluate("()=>{const S=window.__store,B='ledgers/shared_household/';S.set(B+'profiles/u1',{name:'태형'});S.set(B+'profiles/u2',{name:'경은'});window.__fire();}")
        await pg.wait_for_timeout(400)
        today = await pg.evaluate(f"({JS_DAYS})(0)")
        day = lambda n: pg.evaluate(f"({JS_DAYS})({n})")
        stored = lambda who: pg.evaluate("(w)=>{const d=window.__store.get('ledgers/shared_household/config/ranks');return d&&d[w]?d[w]:{}}", who)
        val = lambda who: pg.locator(f"[data-rank={who}] .rank-value").inner_text()
        async def tab(name):
            await pg.locator(f"[data-tab={name}]").click(); await pg.wait_for_timeout(350)
        async def open_sheet():
            await pg.locator("#openRanksBtn").click(); await pg.wait_for_timeout(450)
        async def close_sheet():
            await pg.keyboard.press("Escape"); await pg.wait_for_timeout(450)
        try:
            await tab("me")
            log(f"[{tag}] 나 탭 위에 카드 없음 (한 줄만)", await pg.locator(".rank-card").count() == 0)
            order = await pg.evaluate("""()=>{const ids=['notifyRow','openRanksBtn','themeRow'];return ids.map(i=>{const e=document.getElementById(i);return e?e.getBoundingClientRect().top:null})}""")
            log(f"[{tag}] 알림 · 우리 등수 · 화면 모드 순서", None not in order and order[0] < order[1] < order[2], str(order))
            line = await pg.locator("#openRanksBtn").inner_text()
            log(f"[{tag}] 줄에는 '우리 등수'만", "우리 등수" in line and "신랑감" not in line and "주부" not in line, line)
            prof = await pg.locator(".profile-name").inner_text()
            log(f"[{tag}] 프로필: 태형 · 9등 신랑감", prof == "태형 · 9등 신랑감", prof)
            await pg.locator("#openRanksBtn").screenshot(path=os.path.join(OUT, f"{tag}_rank_row.png"))

            await open_sheet()
            log(f"[{tag}] 누르면 창이 열려요", await pg.locator(".rank-card").count() == 1)
            log(f"[{tag}] 설명(?) 없음", await pg.locator(".rank-card .help-btn").count() == 0)
            log(f"[{tag}] 칸: 9등 신랑감 · 주부 1단", await val("groom") == "9등 신랑감" and await val("wife") == "주부 1단", f"{await val('groom')} / {await val('wife')}")
            log(f"[{tag}] 맨 아래라 ▼ 못 누름", await pg.locator("[data-rank=groom] [data-step=down]").is_disabled() and await pg.locator("[data-rank=wife] [data-step=down]").is_disabled())

            up = pg.locator("[data-rank=groom] [data-step=up]")
            wup = pg.locator("[data-rank=wife] [data-step=up]")
            await up.click(); await pg.wait_for_timeout(400); await wup.click(); await pg.wait_for_timeout(500)
            g = await stored("groom"); w = await stored("wife")
            log(f"[{tag}] 올리기: 8등 신랑감 · 주부 2단 · 오늘로 저장", await val("groom") == "8등 신랑감" and await val("wife") == "주부 2단" and g.get(today) == 8 and w.get(today) == 2, f"{g} {w}")
            await up.click(); await up.click(); await up.click(); await pg.wait_for_timeout(700)
            log(f"[{tag}] 빠르게 3번 → 5등", await val("groom") == "5등 신랑감" and (await stored("groom")).get(today) == 5, await val("groom"))
            await pg.locator("[data-rank=groom] [data-step=down]").click(); await pg.wait_for_timeout(500)
            log(f"[{tag}] 내리기 → 6등 · 어제보다 ▲3", await val("groom") == "6등 신랑감" and "▲3" in await pg.locator("[data-rank=groom] .rank-change").inner_text())
            for _ in range(5): await up.click()
            for _ in range(7): await wup.click()
            await pg.wait_for_timeout(800)
            log(f"[{tag}] 1등 · 9단이면 ▲ 막힘", await val("groom") == "1등 신랑감" and await up.is_disabled() and await val("wife") == "주부 9단" and await wup.is_disabled())

            # 며칠 치: 태형 9→7→4→2→3 · 경은 1→3→6, 그리고 둘이 같은 칸인 날 (3일 전: 태형 5등 = 경은 5단)
            seed = """({g,w})=>{const S=window.__store,B='ledgers/shared_household/config/ranks';S.set(B,{groom:g,wife:w});window.__fire();}"""
            gl = {await day(12): 9, await day(9): 7, await day(5): 5, await day(2): 2, today: 3}
            wl = {await day(10): 1, await day(6): 3, await day(5): 5, await day(1): 6}
            await pg.evaluate(seed, {"g": gl, "w": wl}); await pg.wait_for_timeout(500)
            chart = pg.locator("[data-rank-chart=both]")
            log(f"[{tag}] 그래프 하나에 두 줄", await chart.locator("path[data-line=groom]").count() == 1 and await chart.locator("path[data-line=wife]").count() == 1)
            dash_g = await chart.locator("path[data-line=groom]").get_attribute("stroke-dasharray")
            dash_w = await chart.locator("path[data-line=wife]").get_attribute("stroke-dasharray")
            log(f"[{tag}] 태형 실선 · 경은 점선", dash_g is None and dash_w, f"{dash_g} / {dash_w}")
            log(f"[{tag}] 태형 동그라미 · 경은 네모", await chart.locator("circle[data-point]").count() >= 5 and await chart.locator("rect[data-point]").count() >= 4)
            labels = await chart.locator("svg > g text").all_text_contents()
            log(f"[{tag}] 눈금 두 줄로 같이: 맨 위 1등·9단 · 맨 아래 9등·1단", labels[:1] == ["1등·9단"] and labels[-1] == "9등·1단", " ".join(labels))
            ticks = await chart.locator("svg > text").all_text_contents()
            log(f"[{tag}] 전체: 먼저 시작한 태형 첫 기록(12일 전)부터", md(await day(12)) in ticks and md(today) in ticks, " ".join(ticks))
            def ys(d): return [float(m) for m in re.findall(r"[ML][\d.]+ ([\d.]+)", d)]
            gy = ys(await chart.locator("path[data-line=groom]").get_attribute("d"))
            wy = ys(await chart.locator("path[data-line=wife]").get_attribute("d"))
            log(f"[{tag}] 둘 다 올라가면 위로", gy[0] > gy[-1] and wy[0] > wy[-1], f"태형 {gy[0]:.0f}→{gy[-1]:.0f} · 경은 {wy[0]:.0f}→{wy[-1]:.0f}")
            # 5일 전: 태형 5등 · 경은 5단 = 같은 높이
            same = await pg.evaluate("""(d)=>{const c=[...document.querySelectorAll('[data-rank-chart=both] [data-point="'+d+'"]')];return c.map(e=>e.tagName==='circle'?+e.getAttribute('cy'):(+e.getAttribute('y'))+(+e.getAttribute('height'))/2)}""", await day(5))
            log(f"[{tag}] 같은 칸이면 같은 높이(겹침) · 두 점 다 그려짐", len(same) == 2 and abs(same[0] - same[1]) < 0.6, str(same))
            ro = await chart.locator(".rank-readout").inner_text()
            log(f"[{tag}] 오늘 안내: 태형 3등 신랑감 · 경은 주부 6단", "태형 3등 신랑감" in ro and "경은 주부 6단" in ro, ro.replace("\n", " "))
            await pg.screenshot(path=os.path.join(OUT, f"{tag}_rank_sheet.png"))

            hit = chart.locator(".rank-hit"); bb = await hit.bounding_box()
            await pg.mouse.click(bb["x"] + 2, bb["y"] + bb["height"] / 2); await pg.wait_for_timeout(250)
            ro = await chart.locator(".rank-readout").inner_text()
            log(f"[{tag}] 왼쪽 끝: 태형 9등 신랑감 · 경은 기록 전", "태형 9등 신랑감" in ro and "기록 전" in ro, ro.replace("\n", " "))

            await pg.get_by_role("button", name="7일", exact=True).click(); await pg.wait_for_timeout(300)
            t7 = await chart.locator("svg > text").all_text_contents()
            log(f"[{tag}] 7일", md(await day(6)) in t7, " ".join(t7))
            await pg.get_by_role("button", name="30일", exact=True).click(); await pg.wait_for_timeout(300)
            t30 = await chart.locator("svg > text").all_text_contents()
            log(f"[{tag}] 30일", md(await day(29)) in t30, " ".join(t30))
            await pg.get_by_role("button", name="전체", exact=True).click(); await pg.wait_for_timeout(300)

            w_over = await pg.evaluate("document.documentElement.scrollWidth - window.innerWidth")
            body = await pg.locator(".rank-card").inner_text()
            out = await pg.evaluate("""()=>{const c=document.querySelector('.rank-card').getBoundingClientRect();
              return [...document.querySelectorAll('.rank-toggles > div, .rank-value')].map(e=>Math.round(e.getBoundingClientRect().right-c.right))}""")
            log(f"[{tag}] 넘침 없음 · NaN 없음", w_over <= 1 and all(x <= 1 for x in out) and "NaN" not in body and "undefined" not in body, f"{w_over} {out}")
            await pg.locator(".rank-card").screenshot(path=os.path.join(OUT, f"{tag}_rank_card.png"))

            # 🔔 v3.2.179: 창을 닫으면 상대에게 알림 · 올렸다 내려 제자리면 안 보내요
            await close_sheet()
            pushes = lambda: pg.evaluate("(window.__pushes||[]).filter(p=>p.tag==='rank')")
            before = len(await pushes())
            await open_sheet(); await up.click(); await pg.wait_for_timeout(300); await pg.locator("[data-rank=groom] [data-step=down]").click(); await pg.wait_for_timeout(300); await close_sheet()
            log(f"[{tag}] 제자리면 알림 없음", len(await pushes()) == before)
            await open_sheet(); await wup.click(); await pg.wait_for_timeout(300); await close_sheet()
            got = await pushes()
            log(f"[{tag}] 등수 알림 한 번", len(got) == before + 1 and got[-1]["title"] == "🏆 태형 님이 내 등수를 올렸어요" and got[-1]["body"] == "주부 6단 → 주부 7단", str(got[-1:]))
            prof = await pg.locator(".profile-name").inner_text()
            log(f"[{tag}] 닫으면 프로필도 바뀐 값", prof == "태형 · 3등 신랑감", prof)
            await pg.locator(".profile-name").locator("xpath=../..").screenshot(path=os.path.join(OUT, f"{tag}_rank_profile.png"))
        except Exception as e:
            log(f"[{tag}] 예외", False, str(e).split("\n")[0][:200])
            await pg.screenshot(path=os.path.join(OUT, f"FAIL_{tag}_rank.png"), full_page=True)
        log(f"[{tag}] 콘솔/페이지 오류", not errs, " | ".join(errs)[:300])
        await b.close()

async def main():
    for w, s in [(430, "light"), (390, "dark"), (360, "light"), (320, "dark")]:
        await run(w, s)
    bad = [r for r in results if not r[1]]
    print("\nFAILED:", [r[0] for r in bad])
    sys.exit(1 if bad else 0)

asyncio.run(main())
