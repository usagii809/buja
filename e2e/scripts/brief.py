import asyncio, os, re, sys
from playwright.async_api import async_playwright
# 💳 전체 쓴 돈 도넛 · 🗓️ 남은 날 하루 · 📮 주간 · 월간 보고서 (v3.2.169 · 시계 2026-12-27 일요일)
URL = os.environ.get("BUJA_URL", "http://localhost:4173/")
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
os.makedirs(OUT, exist_ok=True)
LAUNCH = {"args": ["--no-sandbox"], **({"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {})}
results = []
def log(name, ok, info=""):
    results.append(ok); print(("✅" if ok else "❌"), name, info, flush=True)
won = lambda s: int(re.sub(r"[^0-9]", "", s) or 0)
NOW = 1798347600000  # 2026-12-27 14:00 KST
CLOCK = "(()=>{const N=%d,D=Date,t0=D.now();class F extends D{constructor(...a){a.length?super(...a):super(N+D.now()-t0)}static now(){return N+D.now()-t0}}window.Date=F})()" % NOW
SEED = """()=>{const S=window.__store,B='ledgers/shared_household/';
for(const k of [...S.keys()]) if(/\\/(transactions|months|recurring|inflows)\\//.test(k)||k.endsWith('config/defaultBudget')) S.delete(k);
S.set(B+'profiles/u1',{name:'태형'});S.set(B+'profiles/u2',{name:'경은'});
const bud={income:5000000,fixedLoan:1000000,fixedMaintenance:220000,foodIngredients:450000,foodDining:350000,foodCafe:100000,livingTransport:150000,livingOther:200000,essentialConsumables:70000,essentialClothing:80000,v29:true};
S.set(B+'config/defaultBudget',bud);S.set(B+'months/2026-12',bud);
let i=0;const add=(d,c,a,x={})=>{const id='b'+(i++);S.set(B+'transactions/'+id,{date:d,yearMonth:d.slice(0,7),category:c,amount:a,spender:'공동',memo:'가게'+i,createdAt:Date.parse(d+'T12:00:00+09:00'),createdBy:'u1',...x})};
add('2026-11-02','foodDining',300000);add('2026-11-10','foodIngredients',200000);
add('2026-12-03','foodIngredients',294000);add('2026-12-08','foodDining',100000);add('2026-12-15','foodDining',86000);add('2026-12-09','foodCafe',59000);
add('2026-12-10','livingTransport',120000);add('2026-12-11','livingOther',137000);add('2026-12-12','essentialConsumables',80000);add('2026-12-13','essentialClothing',110000);
add('2026-12-22','foodDining',62000);add('2026-12-24','foodDining',50000);add('2026-12-27','foodDining',12000);add('2026-12-23','foodIngredients',86000);add('2026-12-25','livingOther',43000);add('2026-12-26','foodCafe',31000);
add('2026-12-23','livingEvents',100000);add('2026-12-05','livingTelecom',90000,{auto:true,recurringId:'r1'});
S.set(B+'recurring/r1',{memo:'통신비',amount:90000,day:5,category:'livingTelecom',spender:'공동',postedMonths:['2026-12'],createdAt:1});
S.set(B+'recurring/r2',{memo:'구독료',amount:50000,day:30,category:'livingOther',spender:'공동',postedMonths:[],createdAt:1});
window.__fire();}"""

async def run(width, scheme):
    async with async_playwright() as p:
        b = await p.chromium.launch(**LAUNCH)
        ctx = await b.new_context(viewport={"width": width, "height": 844}, device_scale_factor=2, color_scheme=scheme, timezone_id="Asia/Seoul", service_workers="block")
        await ctx.add_init_script(CLOCK)
        pg = await ctx.new_page(); pg.set_default_timeout(6000)
        errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        tag = f"{width}-{scheme}"
        shot = lambda n, **k: pg.screenshot(path=os.path.join(OUT, f"{tag}_{n}.png"), **k)
        wide = lambda: pg.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        dlg = pg.locator("[role=dialog]").last
        async def tab(name, sub=None):
            await pg.locator(f"[data-tab={name}]").click(); await pg.wait_for_timeout(400)
            if sub: await pg.locator(f"[data-sub={sub}]").click(); await pg.wait_for_timeout(400)
        try:
            await pg.goto(URL); await pg.wait_for_timeout(1500)
            await pg.evaluate(SEED)
            await pg.evaluate("s=>{const S=window.__store,B='ledgers/shared_household/';S.set(B+'profiles/u1',{name:'태형',prefs:{theme:s}});window.__fire()}", scheme)
            await pg.wait_for_timeout(700)
            # 🗓️ 남은 날 하루: (1,400,000 − 1,258,000) ÷ 5 = 28,400 / 식비 (900,000 − 768,000) ÷ 5 = 26,400
            t = await pg.locator(".rest-daily").inner_text()
            log(f"[{tag}] 남은 5일 하루 지출 · 식비", "28,400원" in t and "26,400원" in t and "남은 5일" in t, t.replace("\n", " "))
            await pg.locator(".rest-daily").scroll_into_view_if_needed(); await shot("rest_daily")
            # 💳 내역 탭 전체 쓴 돈 = 쓴 돈 + 대출금 · 관리비 + 아직 안 나간 정기 결제
            await tab("list")
            listed = won((await pg.locator(".list-summary").inner_text()).split("·")[1]); total = won((await pg.locator(".list-total").inner_text()).split("쓴 돈")[1])
            log(f"[{tag}] 전체 = 내역 합계 + 122만 + 5만", total == listed + 1220000 + 50000 == 2730000, f"{listed:,} → {total:,}")
            await shot("total_line")
            # 회사 돈 · 상품권 · 자기계발 지원 (12,000 + 30,000 + 70,000): 전체에만 더하고 쓴 돈은 내 부담만
            await pg.evaluate("""()=>{const S=window.__store,B='ledgers/shared_household/transactions/';
const add=(id,a,x)=>S.set(B+id,{date:'2026-12-20',yearMonth:'2026-12',category:'livingOther',amount:a,spender:'태형',memo:id,createdAt:1,createdBy:'u1',...x});
add('xc',12000,{company:true});add('xg',30000,{gift:true});add('xs',30000,{fullPrice:100000});window.__fire()}""")
            await pg.wait_for_timeout(500)
            t2 = won((await pg.locator(".list-total").inner_text()).split("쓴 돈")[1])
            log(f"[{tag}] 전체 += 회사 · 상품권 · 지원 (+ 내 부담 3만)", t2 == total + 142000, f"{total:,} → {t2:,}")
            await pg.locator(".list-total").click(); await pg.wait_for_timeout(500)
            await shot("total_extra", full_page=False)
            log(f"[{tag}] 도넛 '별도' 3개 · 넘침 없음", all([await dlg.locator(".donut-chip", has_text=n).count() == 1 for n in ["회사 돈", "상품권", "자기계발 지원"]]) and await wide() <= 0)
            await dlg.locator(".donut-seg").last.dispatch_event("click"); await pg.wait_for_timeout(500)
            log(f"[{tag}] 지원 조각 → 회사가 낸 7만", "70,000원" in await dlg.locator(".tx-list-summary").inner_text())
            await shot("total_extra_list")
            await pg.go_back(); await pg.wait_for_timeout(400); await pg.go_back(); await pg.wait_for_timeout(400)
            await pg.evaluate("()=>{const S=window.__store,B='ledgers/shared_household/transactions/';['xc','xg','xs'].forEach(k=>S.delete(B+k));window.__fire()}")
            await pg.wait_for_timeout(500)
            await pg.locator("[aria-label=검색]").first.click(); await pg.get_by_placeholder("사용처, 품목으로 찾기").fill("가게3"); await pg.wait_for_timeout(200)
            log(f"[{tag}] 검색 중엔 전체 줄 없음", await pg.locator(".list-total").count() == 0)
            await pg.get_by_placeholder("사용처, 품목으로 찾기").fill(""); await pg.wait_for_timeout(200)
            await pg.locator(".list-total").click(); await pg.wait_for_timeout(500)
            mid = lambda: dlg.locator(".donut-pct").inner_text()
            log(f"[{tag}] 도넛 가운데 = 전체", won(await mid()) == 2730000 and await dlg.locator(".donut-sub").inner_text() == "전체")
            log(f"[{tag}] 예산 줄 없음 · 고정 줄 3칸", await dlg.locator(".donut-budget").count() == 0 and all([await dlg.locator(".donut-chip", has_text=x).count() == 1 for x in ["대출금", "관리비", "정기 결제"]]))
            await shot("total_donut")
            await dlg.locator(".donut-chip", has_text="대출금").click(); await pg.wait_for_timeout(350)
            log(f"[{tag}] 대출금 빼기", won(await mid()) == 1730000 and await dlg.locator(".donut-sub").inner_text() == "고른 항목", await mid())
            await dlg.locator(".donut-group", has_text="고정").click(); await pg.wait_for_timeout(300)
            back = won(await mid()); await dlg.locator(".donut-group", has_text="고정").click(); await pg.wait_for_timeout(300)
            log(f"[{tag}] '고정'을 누르면 줄째로 넣고 빼기", back == 2730000 and won(await mid()) == 1370000, f"{back:,} → {await mid()}")
            await shot("total_donut_off")
            off = await pg.evaluate("()=>window.__store.get('ledgers/shared_household/profiles/u1').prefs?.totalOff")
            log(f"[{tag}] 뺀 항목은 계정에 저장", sorted(off or []) == ["fixedLoan", "fixedMaintenance", "fixedRecurring"], off)
            await dlg.locator(".donut-group", has_text="고정").click(); await pg.wait_for_timeout(200)
            # 조각 → 내역 · 뒤로
            await dlg.locator(".donut-seg").nth(1).dispatch_event("click"); await pg.wait_for_timeout(500)
            log(f"[{tag}] 조각을 누르면 내역", "외식" in await dlg.inner_text() and "310,000" in await dlg.inner_text())
            log(f"[{tag}] 가로 넘침 없음", await wide() <= 1)
            await pg.keyboard.press("Escape"); await pg.wait_for_timeout(400); await pg.keyboard.press("Escape"); await pg.wait_for_timeout(500)
            # 📮 결산 탭에서 열기 → 주간 · 월간
            await tab("analysis", "report")
            await pg.locator("#openBriefBtn").click(); await pg.wait_for_timeout(500)
            log(f"[{tag}] 결산 탭에서 열기", "지난주 보고" in await dlg.inner_text() and "12월 14~20일" in await dlg.inner_text())
            await dlg.get_by_role("button", name="월간", exact=True).click(); await pg.wait_for_timeout(400)
            log(f"[{tag}] 월간으로 바꾸기", "11월 보고" in await dlg.inner_text(), (await dlg.locator(".brief-text").inner_text())[:60])
            await shot("brief_month")
            await dlg.locator(".brief-total").click(); await pg.wait_for_timeout(700)
            log(f"[{tag}] 월간 전체 쓴 돈 → 그 달 도넛", "11월 전체 쓴 돈" in await dlg.inner_text(), await mid())
            await pg.keyboard.press("Escape"); await pg.wait_for_timeout(300); await pg.keyboard.press("Escape"); await pg.wait_for_timeout(400)
            # 미리 올리는 문구 (5초 모아서)
            await pg.wait_for_timeout(5200)
            br = {x["id"]: x for x in await pg.evaluate("window.__briefs||[]")}
            log(f"[{tag}] 알림 문구 4개", list(br) == ["week-2026-12-14", "week-2026-12-21", "month-2026-11", "month-2026-12"], list(br))
            log(f"[{tag}] 이번 주 문구", br["week-2026-12-21"]["title"].endswith("284,000원") and "31,700원 덜" in br["week-2026-12-21"]["body"] and "124,000원" in br["week-2026-12-21"]["body"])
            log(f"[{tag}] 이번 달 문구 = 전체 쓴 돈", "2,730,000원" in br["month-2026-12"]["title"], br["month-2026-12"])
            # 이미 열린 앱에 알림 (서비스 워커 메시지)
            await pg.evaluate("navigator.serviceWorker.dispatchEvent(new MessageEvent('message',{data:{type:'buja-open-report',report:'week-2026-12-21'}}))"); await pg.wait_for_timeout(600)
            t = await dlg.inner_text()
            log(f"[{tag}] 알림을 누르면 그 보고서", "12월 21~27일" in t and "284,000원" in t and "하루 32,500원" in t, (await dlg.locator(".brief-text").inner_text()))
            await shot("brief_week")
            await dlg.locator(".brief-total").click(); await pg.wait_for_timeout(500)
            log(f"[{tag}] 큰 숫자 = 내역 합계", "284,000원" in await dlg.locator(".tx-list-summary").inner_text())
            await pg.keyboard.press("Escape"); await pg.wait_for_timeout(400)
            await dlg.locator(".brief-row").first.click(); await pg.wait_for_timeout(500)
            log(f"[{tag}] 많이 쓴 곳 = 내역 합계", "124,000원" in await dlg.locator(".tx-list-summary").inner_text())
            await pg.keyboard.press("Escape"); await pg.wait_for_timeout(300); await pg.keyboard.press("Escape"); await pg.wait_for_timeout(400)
            # 예산을 넘으면
            await tab("home")
            await pg.evaluate("()=>{const S=window.__store,B='ledgers/shared_household/';S.set(B+'transactions/over',{date:'2026-12-20',yearMonth:'2026-12',category:'foodDining',amount:500000,spender:'공동',createdAt:2,createdBy:'u1'});window.__fire()}"); await pg.wait_for_timeout(500)
            if await pg.locator(".rest-daily").count() == 0:
                await pg.get_by_role("button", name=re.compile("다음 달")).first.click(); await pg.wait_for_timeout(600)
            t = await pg.locator(".rest-daily").inner_text()
            log(f"[{tag}] 넘으면 넘은 돈", "지출 예산" in t and "370,000원 넘었어요" in t and "380,000원 넘었어요" in t, t.replace("\n", " "))
            await pg.locator(".rest-daily").scroll_into_view_if_needed(); await shot("rest_over")
            log(f"[{tag}] 이상한 글자 · 가로 넘침 없음", await wide() <= 1 and not re.search(r"NaN|undefined", await pg.locator("body").inner_text()))
        except Exception as e:
            await shot("brief_fail"); log(f"[{tag}] 끝까지", False, repr(e)[:300])
        log(f"[{tag}] 페이지 오류 없음", not errs, errs[:2])
        await b.close()

async def main():
    for w, s in [(430, "light"), (390, "dark"), (320, "light")]: await run(w, s)
    print("ALL OK" if all(results) else f"실패 {results.count(False)}개"); sys.exit(0 if all(results) else 1)
if __name__ == "__main__": asyncio.run(main())
