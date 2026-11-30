import asyncio, os
from playwright.async_api import async_playwright
# v2.8.61 화면 점검: 항목별 내역 · 무지출 날짜 내역 · 도넛 · 한 줄 문구 · 지난 달 목표
URL = os.environ.get("BUJA_URL", "http://localhost:4173/")
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out"); os.makedirs(OUT, exist_ok=True)
LAUNCH = {"args": ["--no-sandbox"], **({"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {})}
ok_all = True
def log(name, ok, info=""):
    global ok_all; ok_all &= bool(ok); print(("✅" if ok else "❌"), name, info, flush=True)

SEED = """() => { const S=window.__store, B='ledgers/shared_household/';
  S.set(B+'profiles/u1',{name:'태형'}); S.set(B+'profiles/u2',{name:'경은'});
  S.set(B+'config/defaultBudget',{income:4000000, foodIngredients:400000, foodDining:300000, foodCafe:100000, livingTransport:150000, livingOther:200000});
  const now=new Date(), ym=now.toISOString().slice(0,7), d=(n)=>ym+'-'+String(n).padStart(2,'0');
  const add=(id,day,cat,amt,extra={})=>S.set(B+'transactions/'+id,{date:d(day),yearMonth:ym,category:cat,amount:amt,memo:id,spender:'태형',createdBy:'u1',createdAt:day*1000,...extra});
  add('마트',2,'foodIngredients',52000); add('카페',2,'foodCafe',6500); add('치킨',3,'foodDining',28000);
  add('지하철',3,'livingTransport',1450); add('회사점심',3,'foodDining',12000,{company:true}); add('다이소',5,'livingOther',8000);
  S.set(B+'goals/btc',{name:'비트코인', emoji:'📈', target:10000000, saved:500000, history:[{at:new Date(ym+'-03').getTime(),amount:500000}], createdAt:new Date(ym+'-01').getTime()});
  window.__fire(); }"""

async def main(width=390):
    async with async_playwright() as p:
        b = await p.chromium.launch(**LAUNCH)
        ctx = await b.new_context(viewport={"width":width,"height":844}, device_scale_factor=2)
        pg = await ctx.new_page(); pg.set_default_timeout(5000)
        errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
        await pg.goto(URL); await pg.wait_for_timeout(1500)
        await pg.evaluate(SEED); await pg.wait_for_timeout(800)
        tag=str(width)

        # 1. 덜 썼어요 👍 한 줄
        card = pg.locator(".category-donut").first
        await card.scroll_into_view_if_needed(); await pg.wait_for_timeout(300)
        await pg.locator(".category-donut").first.locator("xpath=ancestor::*[contains(@class,'pt-4')][1]").screenshot(path=f"{OUT}/{tag}_donut.png")
        log("도넛 보임", await pg.locator(".category-donut .donut-seg").count() >= 4, str(await pg.locator(".category-donut .donut-seg").count()))
        pct = await pg.locator(".category-donut span.text-xl").inner_text()
        exp = await pg.evaluate("""() => { const t=document.querySelector('.category-donut .donut-sub').textContent; return t; }""")
        log("도넛 가운데 퍼센트 · 쓴 돈/예산", pct.strip().endswith("%") and "/" in exp, pct+" "+exp)

        # 4. 항목 누르면 그 항목 기록
        await pg.locator(".budget-row", has_text="외식").first.click(); await pg.wait_for_timeout(500)
        dlg = pg.locator("[role=dialog]")
        t = await dlg.inner_text()
        log("외식 내역: 치킨만 (회사 점심은 빼요)", "치킨" in t and "회사점심" not in t and "마트" not in t, t[:80].replace("\n"," "))
        await pg.screenshot(path=f"{OUT}/{tag}_cat_sheet.png")
        await dlg.locator(".tx-row", has_text="치킨").first.click(); await pg.wait_for_timeout(500)
        log("기록 누르면 고치기 창", await pg.locator("[role=dialog] input[value='치킨'], [role=dialog] input[value='28,000']").count() > 0)
        await pg.keyboard.press("Escape"); await pg.wait_for_timeout(800)
        d = pg.locator("[role=dialog]")
        log("닫으면 내역으로 돌아가요", await d.count()==1 and "외식 · 배달 내역" in await d.inner_text(), str(await d.count()))
        for _ in range(3):
            if await pg.locator("[role=dialog]").count()==0: break
            await pg.keyboard.press("Escape"); await pg.wait_for_timeout(350)

        # 묶음 배지
        await pg.locator(".budget-group").first.click(); await pg.wait_for_timeout(400)
        t = await pg.locator("[role=dialog]").inner_text()
        log("식비 묶음 내역: 마트·카페·치킨", all(x in t for x in ["마트","카페","치킨"]) and "지하철" not in t)
        await pg.keyboard.press("Escape"); await pg.wait_for_timeout(400)

        # 도넛 조각/범례 누르기
        await pg.locator(".category-donut button").first.click(); await pg.wait_for_timeout(400)
        log("도넛 범례 누르면 내역", await pg.locator("[role=dialog]").count()==1)
        await pg.keyboard.press("Escape"); await pg.wait_for_timeout(400)

        # 5. 무지출 달력 날짜 누르기
        day3 = pg.locator(".nospend-day").nth(2)
        await day3.scroll_into_view_if_needed(); await day3.click(); await pg.wait_for_timeout(400)
        t = await pg.locator("[role=dialog]").inner_text()
        log("3일 내역: 치킨·지하철 + 회사 별도", "치킨" in t and "지하철" in t and "회사" in t and "마트" not in t, t[:120].replace("\n"," "))
        await pg.screenshot(path=f"{OUT}/{tag}_day_sheet.png")
        await pg.keyboard.press("Escape"); await pg.wait_for_timeout(400)
        await pg.locator(".nospend-day").nth(3).click(); await pg.wait_for_timeout(400)
        t = await pg.locator("[role=dialog]").inner_text()
        log("4일 빈 날: 쓴 돈 없음", "쓴 돈이 없어요" in t)
        await pg.keyboard.press("Escape"); await pg.wait_for_timeout(400)

        # 1. 덜 썼어요 줄바꿈
        lines = await pg.evaluate("""() => { const el=document.querySelector('.allowance-diff .flex'); if(!el) return 'none'; const r=el.getBoundingClientRect(), box=el.closest('.allowance-diff').parentElement.getBoundingClientRect(); return {h:r.height, text:el.textContent, spill: Math.round(r.right-box.right)}; }""")
        log("덜/더 썼어요 한 줄 · 칸 밖으로 안 넘침", lines!='none' and (lines['h'] < 24 or width < 360) and lines['spill'] <= 0, str(lines))
        await pg.evaluate("window.scrollTo(0,0)"); await pg.wait_for_timeout(200)
        await pg.screenshot(path=f"{OUT}/{tag}_top.png")
        w = await pg.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        log("가로 넘침 없음", w <= 1, str(w))

        # 저장 두 번 시작 막기 (키보드 엔터 + 기록하기를 같이 누름 → 방금 저장한 기록 때문에 "같은 지출" 창이 떴어요)
        await pg.get_by_role("button", name="지출 기록").click(); await pg.wait_for_timeout(400)
        await pg.fill("#expenseAmount","7777"); await pg.fill("#expenseMemo","두번누름")
        await pg.locator("button[type=submit][form=expenseForm]").click(); await pg.press("#expenseMemo","Enter")
        await pg.wait_for_timeout(900)
        warned = await pg.locator("[role=alertdialog]").count()
        if warned: await pg.locator("[role=alertdialog] button", has_text="취소").click(); await pg.wait_for_timeout(400)
        n = await pg.evaluate("()=>[...window.__store.values()].filter(v=>v&&v.memo==='두번누름').length")
        log("기록하기 + 엔터: 한 건만 · 같은 지출 창 안 뜸", n==1 and not warned, f"saved={n} warned={warned}")
        for _ in range(3):
            if await pg.locator("[role=dialog]").count()==0: break
            await pg.keyboard.press("Escape"); await pg.wait_for_timeout(350)
        # 진짜 같은 지출: 취소하면 안 저장 · 다시 눌러 '그래도 추가'하면 저장 (잠금이 풀리는지)
        await pg.get_by_role("button", name="지출 기록").click(); await pg.wait_for_timeout(400)
        await pg.fill("#expenseAmount","7777"); await pg.fill("#expenseMemo","두번누름")
        sub = pg.locator("button[type=submit][form=expenseForm]")
        await sub.click(); await pg.wait_for_timeout(400)
        await pg.locator("[role=alertdialog] button", has_text="취소").click(); await pg.wait_for_timeout(300)
        n1 = await pg.evaluate("()=>[...window.__store.values()].filter(v=>v&&v.memo==='두번누름').length")
        await sub.click(); await pg.wait_for_timeout(400)
        await pg.locator("[role=alertdialog] button", has_text="그래도 추가").click(); await pg.wait_for_timeout(700)
        n2 = await pg.evaluate("()=>[...window.__store.values()].filter(v=>v&&v.memo==='두번누름').length")
        log("같은 지출: 취소 → 안 저장, 다시 '그래도 추가' → 저장", n1==1 and n2==2, f"{n1}→{n2}")
        for _ in range(3):
            if await pg.locator("[role=dialog]").count()==0: break
            await pg.keyboard.press("Escape"); await pg.wait_for_timeout(350)

        # 정기 결제 추가: 버튼 + 엔터 → 규칙 1개
        await pg.click("[aria-label='내 프로필과 설정']"); await pg.wait_for_timeout(300); await pg.click("#openRecurringBtn"); await pg.wait_for_timeout(400)
        await pg.fill("#recMemo","두번구독"); await pg.fill("#recAmount","13900")
        await pg.click("#recSubmitBtn"); await pg.press("#recAmount","Enter"); await pg.wait_for_timeout(800)
        n = await pg.evaluate("()=>[...window.__store.entries()].filter(([k,v])=>k.includes('/recurring/')&&v.memo==='두번구독').length")
        log("정기 결제 버튼 + 엔터: 규칙 1개", n==1, str(n))
        for _ in range(4):
            if await pg.locator("[role=dialog]").count()==0: break
            await pg.keyboard.press("Escape"); await pg.wait_for_timeout(350)
        # 목표 모으기 두 번 누름 → 한 번만
        before = await pg.evaluate("()=>window.__store.get('ledgers/shared_household/goals/g1').saved")
        g = pg.locator("button", has_text="신혼여행").filter(has_text="목표까지").first
        await g.scroll_into_view_if_needed(); await g.click(); await pg.wait_for_timeout(400)
        await pg.fill("#goalAmount","10000")
        await pg.locator("#goalDepositBtn").dblclick(); await pg.wait_for_timeout(800)
        after = await pg.evaluate("()=>window.__store.get('ledgers/shared_household/goals/g1').saved")
        log("목표 모으기 두 번 눌러도 한 번만", after-before==10000, f"+{after-before}")
        for _ in range(4):
            if await pg.locator("[role=dialog]").count()==0: break
            await pg.keyboard.press("Escape"); await pg.wait_for_timeout(350)
        await pg.evaluate("window.scrollTo(0,0)")

        # 6. 지난 달: 비트코인은 이번 달부터
        await pg.get_by_role("button", name="이전 달").first.click(); await pg.wait_for_timeout(1200)
        body = await pg.locator("body").inner_text()
        log("지난 달 목표 안내", "부터 모으고 있어요" in body or "저축 목표가 없었어요" in body)
        g = pg.get_by_text("부터 모으고 있어요").first
        if await g.count(): await g.scroll_into_view_if_needed(); await pg.screenshot(path=f"{OUT}/{tag}_prev_goals.png")
        log("페이지 에러 없음", not errs, "; ".join(errs)[:200])
        await b.close()

if __name__ == "__main__":
    for w in (390, 360, 320): asyncio.run(main(w))
    print("ALL OK" if ok_all else "SOME FAILED")
