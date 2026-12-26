import asyncio, json, os, sys
from playwright.async_api import async_playwright
# 📈 항목별 흐름 (v3.2.158 · 산 모양 v3.2.164): 분석 › 흐름의 큰 산 · 산 카드 → 창(쌓이는 돈 vs 지난달 · 달별) · 숫자 = 기록 합계 = 눌러서 나오는 내역
URL = os.environ.get("BUJA_URL", "http://localhost:4173/")
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
os.makedirs(OUT, exist_ok=True)
LAUNCH = {"args": ["--no-sandbox"], **({"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {})}
results = []
def log(name, ok, info=""):
    results.append((name, ok)); print(("✅" if ok else "❌"), name, info, flush=True)

won = lambda n: f"{n:,}원"

def rows(first, months):
    """달마다 식재료 · 카페(매일 쓰는 항목) · 의류(가끔) · 정기 결제 통신비 · 회사 돈"""
    out = []
    for i, ym in enumerate(months):
        for d in (3, 9, 14, 20, 25, 28):
            date = f"{ym}-{d:02d}"
            if date < first or date > "2027-05-20": continue
            out += [[date, "foodIngredients", 70000 + 3000 * i + 100 * d], [date, "foodCafe", 9000 + 1500 * i]]
        if (i % 2 == 0 or (i == 1 and first[8:] > "10")) and f"{ym}-14" <= "2027-05-20" and f"{ym}-14" >= first: out.append([f"{ym}-14", "essentialClothing", 60000 + 40000 * i])
        if f"{ym}-15" >= first and f"{ym}-15" <= "2027-05-20":
            out += [[f"{ym}-15", "livingTelecom", 55000, {"auto": True}], [f"{ym}-15", "foodCafe", 777000, {"company": True}]]
    out.append(["2027-05-19", "foodCafe", -4000])
    return out

async def run(p, width, scheme, now, first, months, tag):
    data = [r for r in rows(first, months) if r[0] <= now]
    if len(months) == 2: data = [r for r in data if r[2] > 0]
    ym, day = now[:7], int(now[8:])
    b = await p.chromium.launch(**LAUNCH)
    ctx = await b.new_context(viewport={"width": width, "height": 900}, device_scale_factor=2, color_scheme=scheme, timezone_id="Asia/Seoul")
    pg = await ctx.new_page(); pg.set_default_timeout(6000)
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" and "Failed to load resource" not in m.text else None)
    await pg.clock.install(time=f"{now}T12:00:00+09:00"); await pg.clock.resume()
    # 첫 기록 날짜는 앱을 켤 때 한 번 읽어요 → 앱이 뜨기 전에 기록을 넣어요
    await pg.add_init_script(f"""(()=>{{const rows={json.dumps(data)};let v;Object.defineProperty(window,'__store',{{configurable:true,get:()=>v,set:(S)=>{{v=S;const B='ledgers/shared_household/';
      const set=S.set.bind(S);S.set=(k,d)=>k.startsWith(B+'transactions/')&&!k.includes('/ct')&&!window.__seeded?S:set(k,d);
      for(const k of [...S.keys()]) if(k.startsWith(B+'transactions/')) S.delete(k);
      rows.forEach(([date,category,amount,o],i)=>set(B+'transactions/ct'+i,{{date,yearMonth:date.slice(0,7),category,amount,memo:'시험'+i,spender:'공동',createdAt:Date.parse(date)+i,...(o||{{}})}}));}}}});}})()""")
    cat = lambda key, m, to=31, frm=1: sum(r[2] for r in data if r[1] == key and r[0][:7] == m and frm <= int(r[0][8:]) <= to and len(r) < 4)
    t = f"[{tag}]"
    try:
        await pg.goto(URL); await pg.wait_for_timeout(1800)
        await pg.evaluate("window.__seeded=true")
        if scheme == "dark":
            await pg.evaluate("()=>{const S=window.__store,k='ledgers/shared_household/profiles/u1';S.set(k,{...(S.get(k)||{}),name:'태형',prefs:{theme:'dark'}});window.__fire();}")
        await pg.locator("[data-tab=analysis]").click(); await pg.wait_for_timeout(350)
        await pg.locator("[data-sub=trend]").click(); await pg.wait_for_timeout(900)
        keys = await pg.eval_on_selector_all("[data-pane=cur] [data-cat-trend]", "els=>els.map(e=>e.dataset.catTrend)")
        want = sorted(["foodIngredients", "foodCafe", "essentialClothing"], key=lambda k: -cat(k, ym))
        log(f"{t} 기록 있는 항목만 · 많이 쓴 순서 (정기 결제만인 통신비는 없음)", keys == want, str(keys))
        for k in keys:
            got = await pg.locator(f"[data-cat-trend={k}] .cat-trend-amount").inner_text()
            log(f"{t} {k} 금액 = 기록 합계", got == won(cat(k, ym)), f"{got} / {won(cat(k, ym))}")
        over = await pg.evaluate("[...document.querySelectorAll('[data-cat-trend]')].filter(e=>e.scrollWidth>e.clientWidth+1).length")
        log(f"{t} 칸 안 넘침", over == 0)
        # 큰 산: 합계 = 항목 합 · 층 = 쓴 항목 · 날짜를 누르면 그날까지 · 눌러서 내역
        card = pg.locator("[data-pane=cur] .cat-trend")
        everything = lambda to=31: sum(cat(k, ym, to) for k in want)
        tot = await card.locator(".big-mtn-total").inner_text()
        log(f"{t} 큰 산 합계 = 항목 합", won(everything()) in tot and f"{int(ym[5:])}월 1~{day}일" in tot, tot.replace("\n", " "))
        layers = await card.locator("[data-layer]").count(); used = sum(1 for k in want if cat(k, ym) > 0)
        log(f"{t} 큰 산 층 = 이 달에 쓴 항목", layers == used, f"{layers} / {used}")
        full_prev = not (months[-2] == first[:7] and int(first[8:]) > 10)
        n_prev = await card.locator("[data-line=prev]").count()
        log(f"{t} 지난달 선은 한 달을 다 기록한 달만", n_prev == (len(want) if full_prev else 0), str(n_prev))
        bad = await card.evaluate("e=>[...e.querySelectorAll('path')].filter(p=>/NaN|undefined|Infinity/.test(p.getAttribute('d')||'')).length")
        log(f"{t} 선 안 깨짐", bad == 0)
        await card.screenshot(path=os.path.join(OUT, f"{tag}_cat_mountain.png"))
        hit = card.locator("[data-plot=stack]"); await hit.scroll_into_view_if_needed(); bb = await hit.bounding_box()
        await pg.mouse.click(bb["x"] + bb["width"] * 14 / day, bb["y"] + bb["height"] / 2); await pg.wait_for_timeout(200)
        tot = await card.locator(".big-mtn-total").inner_text()
        log(f"{t} 큰 산에서 14일을 누르면 그날까지", "1~14일" in tot and won(everything(14)) in tot, tot.replace("\n", " "))
        await card.locator(".big-mtn-total").click(); await pg.wait_for_timeout(600)
        lst = await pg.locator(".tx-list-summary").last.inner_text()
        log(f"{t} 큰 산 합계를 누르면 같은 금액의 내역", won(everything(14)) in lst, lst.replace("\n", " "))
        await pg.keyboard.press("Escape"); await pg.wait_for_timeout(600)
        await pg.locator(".cat-trend").screenshot(path=os.path.join(OUT, f"{tag}_cat_tiles.png"))

        await pg.locator("[data-cat-trend=foodCafe]").click(); await pg.wait_for_timeout(600)
        sh = pg.locator(".cat-trend-sheet")
        total = await sh.locator(".cat-total").inner_text()
        log(f"{t} 창: 이 달 합계", won(cat("foodCafe", ym)) in total, total.replace("\n", " "))
        prev = months[-2]; pm = int(prev[5:])
        if prev == first[:7] and int(first[8:]) > 10:
            log(f"{t} 중간부터 기록한 지난달: 안내만 · 비교 문구 없음", await sh.locator(".cat-partial").count() == 1 and await sh.locator(".cat-diff").count() == 0)
        else:
            d = cat("foodCafe", ym) - cat("foodCafe", prev, day)
            txt = await sh.locator(".cat-diff").inner_text()
            n = abs(d); s = (f"{n//10000}만" + (f" {n%10000:,}" if n % 10000 else "") if n >= 10000 else f"{n:,}") + "원"
            log(f"{t} 비교 문구: 같은 날짜까지", txt == f"{pm}월 1~{day}일보다 {s} {'더' if d > 0 else '덜'} 썼어요", txt)
        log(f"{t} 선 두 개 (이 달 · 지난달)", await sh.locator("[data-line=cur]").count() == 1 and await sh.locator("[data-line=prev]").count() == 1)
        await pg.screenshot(path=os.path.join(OUT, f"{tag}_cat_sheet.png"))
        hit = sh.locator("[data-plot=pace] .plot-hit"); bb = await hit.bounding_box()
        frac = 13 / 30
        await pg.mouse.click(bb["x"] + bb["width"] * frac, bb["y"] + bb["height"] / 2); await pg.wait_for_timeout(200)
        ro = await sh.locator(".pace-readout").inner_text()
        log(f"{t} 14일을 누르면 그날까지", "14일까지" in ro and won(cat("foodCafe", ym, 14)) in ro, ro)
        dots = await sh.locator("[data-dot]").count()
        log(f"{t} 달별 꺾은선 점 = 달 수", dots == len(months), str(dots))
        log(f"{t} 평균선은 다 기록한 달이 두 달부터", await sh.locator("[data-avg]").count() == (1 if len(months) > 3 else 0))

        # 합계 → 내역 → 뒤로
        await sh.locator(".cat-total").click(); await pg.wait_for_timeout(600)
        lst = await pg.locator(".tx-list-summary").last.inner_text()
        log(f"{t} 합계를 누르면 같은 금액의 내역", won(cat("foodCafe", ym)) in lst, lst.replace("\n", " "))
        await pg.keyboard.press("Escape"); await pg.wait_for_timeout(600)
        log(f"{t} 뒤로 가면 다시 그래프 창", await pg.locator(".cat-trend-sheet").count() == 1)
        # 지난달 점 → 내역
        hit = pg.locator("[data-plot=monthly] .plot-hit"); await hit.scroll_into_view_if_needed(); bb = await hit.bounding_box()
        await pg.mouse.click(bb["x"] + bb["width"] * (len(months) - 1.5) / len(months), bb["y"] + bb["height"] / 2); await pg.wait_for_timeout(200)
        ro = await pg.locator(".monthly-readout").inner_text()
        log(f"{t} 달별: 지난달을 누르면 그 달 금액", f"{pm}월" in ro and won(cat("foodCafe", prev)) in ro, ro)
        await pg.screenshot(path=os.path.join(OUT, f"{tag}_cat_monthly.png"))
        await pg.locator(".monthly-open").click(); await pg.wait_for_timeout(600)
        lst = await pg.locator(".tx-list-summary").last.inner_text()
        log(f"{t} 내역 보기 = 그 달 금액", won(cat("foodCafe", prev)) in lst, lst.replace("\n", " "))
        await pg.keyboard.press("Escape"); await pg.wait_for_timeout(500)
        await pg.keyboard.press("Escape"); await pg.wait_for_timeout(500)
        # 가끔 쓰는 항목은 막대
        await pg.locator("[data-cat-trend=essentialClothing]").click(); await pg.wait_for_timeout(600)
        log(f"{t} 의류는 막대", await pg.locator("[data-bar]").count() == len(months) and await pg.locator("[data-dot]").count() == 0)
        await pg.screenshot(path=os.path.join(OUT, f"{tag}_cat_bars.png"))
        if len(months) > 5:
            # 최근 120일보다 오래된 달은 그 달 내역 탭으로
            hit = pg.locator("[data-plot=monthly] .plot-hit"); await hit.scroll_into_view_if_needed(); bb = await hit.bounding_box()
            old_i = 1 if first[8:] > "10" else 0
            await pg.mouse.click(bb["x"] + bb["width"] * (old_i + 0.5) / len(months), bb["y"] + bb["height"] / 2); await pg.wait_for_timeout(200)
            old = await pg.locator(".monthly-open").inner_text()
            await pg.locator(".monthly-open").click(); await pg.wait_for_timeout(900)
            log(f"{t} 오래된 달은 그 달 내역 탭으로", old.endswith("내역 →") and await pg.locator(".cat-trend-sheet").count() == 0 and f"{int(months[old_i][5:])}월" in await pg.locator("[data-pane=cur]").inner_text())
        body = await pg.locator("body").inner_text()
        w = await pg.evaluate("document.documentElement.scrollWidth - innerWidth")
        log(f"{t} 가로 넘침 · NaN 없음", w <= 1 and "NaN" not in body and "undefined" not in body)
    except Exception as e:
        log(f"{t} 예외", False, str(e).split("\n")[0][:200])
        await pg.screenshot(path=os.path.join(OUT, f"FAIL_{tag}_cat.png"))
    log(f"{t} 콘솔 오류 없음", not errs, " | ".join(errs)[:300])
    await b.close()

async def main():
    async with async_playwright() as p:
        # 지금(12/26): 11월은 22일부터 기록한 달
        await run(p, 430, "light", "2026-12-26", "2026-11-22", ["2026-11", "2026-12"], "430-now")
        await run(p, 320, "dark", "2026-12-26", "2026-11-22", ["2026-11", "2026-12"], "320-now-dark")
        # 몇 달 쌓인 뒤 (오래된 달은 달 요약에서)
        later = ["2026-11", "2026-12", "2027-01", "2027-02", "2027-03", "2027-04", "2027-05"]
        await run(p, 390, "light", "2027-05-20", "2026-11-03", later, "390-later")
        await run(p, 430, "dark", "2027-05-20", "2026-11-22", later, "430-later-dark")
    bad = [r[0] for r in results if not r[1]]
    print("\nFAILED:", bad); print("ALL OK" if not bad else "")
    sys.exit(1 if bad else 0)

asyncio.run(main())
