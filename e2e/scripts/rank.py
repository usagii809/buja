import asyncio, os, re, sys
from playwright.async_api import async_playwright
# 🤵👰 신랑감 등수 · 주부 단수 (v3.2.134): 나 탭 카드 · ▲▼ 올리기 내리기 · 날짜별 꺾은선 그래프 · 7일/30일/전체 · 눌러서 그날 보기
URL = os.environ.get("BUJA_URL", "http://localhost:4173/")
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
os.makedirs(OUT, exist_ok=True)
LAUNCH = {"args": ["--no-sandbox"], **({"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {})}
results = []
def log(name, ok, info=""):
    results.append((name, ok, info)); print(("✅" if ok else "❌"), name, info, flush=True)

JS_DAYS = """(n)=>{const d=new Date();d.setDate(d.getDate()-n);const p=x=>String(x).padStart(2,'0');return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate());}"""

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
        try:
            await tab("me")
            card = pg.locator(".rank-card")
            log(f"[{tag}] 나 탭 맨 위에 등수 카드", await card.count() == 1 and await pg.locator(".settings-page").count() == 1)
            first_y = await card.bounding_box(); sett_y = await pg.locator(".settings-page").bounding_box()
            log(f"[{tag}] 카드가 설정 위에", first_y["y"] < sett_y["y"])
            log(f"[{tag}] 처음엔 맨 아래: 9등 · 1단", await val("groom") == "9등" and await val("wife") == "1단", f"{await val('groom')} / {await val('wife')}")
            tile_txt = await pg.locator("[data-rank=groom]").inner_text()
            log(f"[{tag}] 이름표 태형 · 신랑감 / 경은 · 주부", "태형" in tile_txt and "신랑감" in tile_txt and "경은" in await pg.locator("[data-rank=wife]").inner_text() and "주부" in await pg.locator("[data-rank=wife]").inner_text())
            log(f"[{tag}] 1등 아래 · 9단 위 아님: 맨 아래라 ▼ 못 누름", await pg.locator("[data-rank=groom] [data-step=down]").is_disabled() and await pg.locator("[data-rank=wife] [data-step=down]").is_disabled())

            # 올리기: 태형 9 → 8등, 경은 1 → 2단
            await pg.locator("[data-rank=groom] [data-step=up]").click(); await pg.wait_for_timeout(500)
            await pg.locator("[data-rank=wife] [data-step=up]").click(); await pg.wait_for_timeout(500)
            log(f"[{tag}] 올리기: 8등 · 2단", await val("groom") == "8등" and await val("wife") == "2단", f"{await val('groom')} / {await val('wife')}")
            g = await stored("groom"); w = await stored("wife")
            log(f"[{tag}] 오늘 날짜로 저장", g.get(today) == 8 and w.get(today) == 2, f"{g} {w}")
            chg = await pg.locator("[data-rank=groom] .rank-change").inner_text()
            log(f"[{tag}] 어제보다 ▲1", "▲1" in chg, chg)

            # 빠르게 세 번: 8 → 5등 (한 칸씩 · 하나도 안 빠져요)
            up = pg.locator("[data-rank=groom] [data-step=up]")
            await up.click(); await up.click(); await up.click(); await pg.wait_for_timeout(700)
            log(f"[{tag}] 빠르게 3번 → 5등", await val("groom") == "5등" and (await stored("groom")).get(today) == 5, f"{await val('groom')} / {await stored('groom')}")
            # 내리기: 5 → 6등
            await pg.locator("[data-rank=groom] [data-step=down]").click(); await pg.wait_for_timeout(500)
            log(f"[{tag}] 내리기 → 6등 · ▼ 표시 없음(어제는 9등이라 ▲3)", await val("groom") == "6등" and "▲3" in await pg.locator("[data-rank=groom] .rank-change").inner_text())

            # 맨 위: 1등 · 9단에서 ▲ 막힘
            for _ in range(5): await up.click()
            await pg.wait_for_timeout(700)
            log(f"[{tag}] 1등이면 ▲ 막힘", await val("groom") == "1등" and await up.is_disabled(), await val("groom"))
            wup = pg.locator("[data-rank=wife] [data-step=up]")
            for _ in range(7): await wup.click()
            await pg.wait_for_timeout(700)
            log(f"[{tag}] 9단이면 ▲ 막힘", await val("wife") == "9단" and await wup.is_disabled(), await val("wife"))

            # 그래프: 며칠 치 기록을 넣고 확인 (태형 9→7→4→2, 경은 1→3→6)
            seed = """({g,w})=>{const S=window.__store,B='ledgers/shared_household/config/ranks';S.set(B,{groom:g,wife:w});window.__fire();}"""
            gl = {await day(12): 9, await day(9): 7, await day(5): 4, await day(2): 2, today: 3}
            wl = {await day(10): 1, await day(6): 3, await day(1): 6}
            await pg.evaluate(seed, {"g": gl, "w": wl}); await pg.wait_for_timeout(500)
            await pg.locator(".rank-card").scroll_into_view_if_needed()
            chart = pg.locator("[data-rank-chart=groom]")
            log(f"[{tag}] 처음 보는 그래프는 태형", await chart.count() == 1)
            dots = await chart.locator("circle[data-point]").count()
            log(f"[{tag}] 바뀐 날 점 + 오늘", dots == 5, f"점 {dots}개")
            path_d = await chart.locator("path").first.get_attribute("d")
            ys = [float(m) for m in re.findall(r"[ML][\d.]+ ([\d.]+)", path_d)]
            # 30일 보기: 첫 기록(9등, 맨 아래) → 마지막 3등 (위로)
            log(f"[{tag}] 꺾은선: 처음 9등이 맨 아래 · 올라갈수록 위", ys[0] > ys[-1] and ys[0] == max(ys), f"y {ys[0]:.0f} → {ys[-1]:.0f}")
            ro = await pg.locator("[data-rank-chart=groom] .rank-readout").inner_text()
            log(f"[{tag}] 오늘 안내: 3등 신랑감", "3등 신랑감" in ro, ro.replace("\n", " "))
            await pg.screenshot(path=os.path.join(OUT, f"{tag}_rank_groom.png"))

            # 처음 보는 기간은 전체 (첫 기록부터) · 눌러서 그날 보기: 가장 왼쪽 = 12일 전 (9등)
            first_tick = (await pg.locator("[data-rank-chart=groom] text").all_text_contents())
            md = lambda s: f"{int(s[5:7])}/{int(s[8:])}"
            log(f"[{tag}] 처음엔 전체: 첫 기록(12일 전)부터 오늘까지", md(await day(12)) in first_tick and md(today) in first_tick, " ".join(first_tick))
            hit = pg.locator("[data-rank-chart=groom] .rank-hit"); bb = await hit.bounding_box()
            await pg.mouse.click(bb["x"] + 2, bb["y"] + bb["height"] / 2); await pg.wait_for_timeout(250)
            ro = await pg.locator("[data-rank-chart=groom] .rank-readout").inner_text()
            log(f"[{tag}] 왼쪽 끝을 누르면 12일 전 9등 신랑감", "9등 신랑감" in ro and "바뀌었어요" in ro, ro.replace("\n", " "))
            await pg.screenshot(path=os.path.join(OUT, f"{tag}_rank_groom_picked.png"))

            # 경은 그래프 (9단이 위)
            await pg.get_by_role("button", name="👰 경은").click(); await pg.wait_for_timeout(300)
            wchart = pg.locator("[data-rank-chart=wife]")
            labels = await wchart.locator("text").all_text_contents()
            log(f"[{tag}] 경은 그래프: 단 눈금 (9단이 위 · 1단이 아래)", labels[:1] == ["9단"] and "1단" in labels, " ".join(labels))
            wd = await wchart.locator("path").first.get_attribute("d")
            wys = [float(m) for m in re.findall(r"[ML][\d.]+ ([\d.]+)", wd)]
            log(f"[{tag}] 경은 꺾은선: 올라가면 위로", wys[0] > wys[-1], f"y {wys[0]:.0f} → {wys[-1]:.0f}")
            ro = await pg.locator("[data-rank-chart=wife] .rank-readout").inner_text()
            log(f"[{tag}] 경은 오늘 안내: 주부 6단", "주부 6단" in ro, ro.replace("\n", " "))
            await pg.screenshot(path=os.path.join(OUT, f"{tag}_rank_wife.png"))

            # 태형 눈금 (1등이 위)
            await pg.get_by_role("button", name="🤵 태형").click(); await pg.wait_for_timeout(300)
            labels = await pg.locator("[data-rank-chart=groom] text").all_text_contents()
            log(f"[{tag}] 태형 그래프: 등수 눈금 (1등이 위 · 9등이 아래)", labels[:1] == ["1등"] and "9등" in labels, " ".join(labels))

            # 기간: 7일 · 30일 · 전체
            await pg.get_by_role("button", name="7일", exact=True).click(); await pg.wait_for_timeout(300)
            n7 = await pg.locator("[data-rank-chart=groom] text").all_text_contents()
            log(f"[{tag}] 7일: 첫 눈금이 6일 전 날짜", md(await day(6)) in n7 and md(today) in n7, " ".join(n7))
            await pg.get_by_role("button", name="30일", exact=True).click(); await pg.wait_for_timeout(300)
            n30 = await pg.locator("[data-rank-chart=groom] text").all_text_contents()
            log(f"[{tag}] 30일: 첫 눈금이 29일 전 날짜", md(await day(29)) in n30, " ".join(n30))
            await pg.screenshot(path=os.path.join(OUT, f"{tag}_rank_30.png"))
            await pg.get_by_role("button", name="전체", exact=True).click(); await pg.wait_for_timeout(300)

            # 가로로 안 넘침 · 숫자 깨짐 없음
            w_over = await pg.evaluate("document.documentElement.scrollWidth - window.innerWidth")
            body = await pg.locator(".rank-card").inner_text()
            log(f"[{tag}] 가로 넘침 없음 · NaN/undefined 없음", w_over <= 1 and "NaN" not in body and "undefined" not in body, f"넘침 {w_over}px")
            # 태형|경은 · 7일|30일|전체 칸이 카드 밖으로 안 나가요 (좁은 폰에선 줄이 바뀌어도 돼요)
            out = await pg.evaluate("""()=>{const c=document.querySelector('.rank-card').getBoundingClientRect();
              return [...document.querySelectorAll('.rank-toggles > div')].map(e=>Math.round(e.getBoundingClientRect().right-(c.right-20)))}""")
            log(f"[{tag}] 그래프 위 버튼 줄이 카드 안에", all(x <= 1 for x in out), f"넘친 px {out}")

            # ? 설명
            await pg.locator(".rank-card .help-btn").click(); await pg.wait_for_timeout(250)
            log(f"[{tag}] ? 설명", await pg.locator(".rank-card .help-note").count() == 1 and "맨 아래에서 시작" in await pg.locator(".rank-card .help-note").inner_text())
            await pg.locator(".rank-card").screenshot(path=os.path.join(OUT, f"{tag}_rank_card.png"))

            # 다른 탭에 갔다 와도 그대로
            await tab("home"); await tab("me")
            log(f"[{tag}] 탭을 옮겼다 와도 3등 · 주부 6단", await val("groom") == "3등" and await val("wife") == "6단", f"{await val('groom')} / {await val('wife')}")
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
