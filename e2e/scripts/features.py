import asyncio, os, re
from playwright.async_api import async_playwright
# v2.8.61 화면 점검: 항목별 내역 · 무지출 날짜 내역 · 도넛 · 한 줄 문구 · 지난 달 목표
URL = os.environ.get("BUJA_URL", "http://localhost:4173/")
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out"); os.makedirs(OUT, exist_ok=True)
# 🔔 알림 점검: 가벼운 headless 셸은 알림을 늘 '거부'로 열어서, 전체 Chromium(channel)으로 열고 알림을 허용해요 (v3.0.101)
LAUNCH = {"args": ["--no-sandbox"], **({"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {"channel": "chromium"})}
ok_all = True
def log(name, ok, info=""):
    global ok_all; ok_all &= bool(ok); print(("✅" if ok else "❌"), name, info, flush=True)

SEED = """() => { const S=window.__store, B='ledgers/shared_household/';
  S.set(B+'profiles/u1',{name:'태형', prefs:{periodMode:'month'}}); S.set(B+'profiles/u2',{name:'경은'});
  S.set(B+'config/defaultBudget',{income:4000000, foodIngredients:400000, foodDining:300000, foodCafe:100000, livingTransport:150000, livingOther:200000});
  const now=new Date(), ym=now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0'), d=(n)=>ym+'-'+String(n).padStart(2,'0');
  // 15일엔 기본 휴대폰 요금(15일)이 앱을 열자마자 기록되면서 처음 예산으로 이 달 예산을 박아둬요 → 지우고 위 기본 예산을 쓰게
  S.delete(B+'months/'+ym);
  const add=(id,day,cat,amt,extra={})=>S.set(B+'transactions/'+id,{date:d(day),yearMonth:ym,category:cat,amount:amt,memo:id,spender:'태형',createdBy:'u1',createdAt:day*1000,...extra});
  add('마트',2,'foodIngredients',52000); add('카페',2,'foodCafe',6500); add('치킨',3,'foodDining',28000);
  add('지하철',3,'livingTransport',1450); add('회사점심',3,'foodDining',12000,{company:true}); add('다이소',5,'livingOther',8000);
  S.set(B+'goals/btc',{name:'비트코인', emoji:'📈', target:10000000, saved:500000, history:[{at:new Date(ym+'-03').getTime(),amount:500000}], createdAt:new Date(ym+'-01').getTime()});
  const w=new Date(now.getTime()-7*86400000), d7=w.getFullYear()+'-'+String(w.getMonth()+1).padStart(2,'0')+'-'+String(w.getDate()).padStart(2,'0');
  S.set(B+'lottery/bomb_'+d7, {date:d7, uid:'u2', name:'경은', tier:'bomb', revealed:true, createdAt:w.getTime()});
  window.__fire(); }"""

async def ok_edit(pg):
    """✏️ v3.2.179: 수정 확인 창이 뜨면 '수정하기'"""
    await pg.wait_for_timeout(250)
    b = pg.locator("[role=alertdialog] button", has_text="수정하기")
    if await b.count(): await b.click(); await pg.wait_for_timeout(800)

async def main(width=390):
    async with async_playwright() as p:
        b = await p.chromium.launch(**LAUNCH)
        ctx = await b.new_context(viewport={"width":width,"height":844}, device_scale_factor=2, permissions=["notifications"])
        pg = await ctx.new_page(); pg.set_default_timeout(5000)
        errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
        # 달 초(1~6일)엔 시험용 날짜(2·3·5일)가 아직 안 와서, 날짜를 이번 달 20일 낮으로 맞춰요
        import datetime as _dt
        _n = _dt.datetime.now()
        if _n.day < 7: await pg.clock.set_system_time(_dt.datetime(_n.year, _n.month, 20, 12, 0))
        await pg.goto(URL); await pg.wait_for_timeout(1500)
        await pg.evaluate(SEED); await pg.wait_for_timeout(800)
        tag=str(width)
        # 🧭 v3 아래 탭: 항목별 예산 · 도넛은 분석 › 예산, 가용 예산 · 무지출 · 목표는 홈, 설정은 나
        async def tab(name, sub=None):
            await pg.locator(f"[data-tab={name}]").click(); await pg.wait_for_timeout(350)
            if sub: await pg.locator(f"[data-sub={sub}]").click(); await pg.wait_for_timeout(350)
        await tab("analysis", "budget")

        # 1. 덜 썼어요 👍 한 줄
        card = pg.locator(".category-donut").first
        await card.scroll_into_view_if_needed(); await pg.wait_for_timeout(300)
        await pg.locator(".category-donut").first.locator("xpath=ancestor::section[1]").screenshot(path=f"{OUT}/{tag}_donut.png")
        log("도넛 보임", await pg.locator(".category-donut .donut-seg").count() >= 4, str(await pg.locator(".category-donut .donut-seg").count()))
        pct = await pg.locator(".category-donut span.text-xl").inner_text()
        exp = await pg.evaluate("""() => { const t=document.querySelector('.category-donut .donut-sub').textContent; return t; }""")
        log("도넛 가운데 퍼센트 · 지출/예산", pct.strip().endswith("%") and "/" in exp, pct+" "+exp)

        # 🍩 넣고 빼기: 이름을 누르면 빠지고(회색) 다시 누르면 들어가요 · 계정에 저장
        sub0 = await pg.locator(".category-donut .donut-sub").inner_text()
        bchip = pg.locator(".category-donut .donut-budget")
        btxt = await bchip.inner_text()
        # v3.0.91: 줄 이름이 '남은 예산', 칸엔 "○원 남음" (넘으면 "없음 · ○원 넘었어요")
        blabel = await pg.locator(".category-donut .donut-budget-label").inner_text()
        log("남은 예산 줄: ○원 남음 / 넘었어요", "남은" in blabel and any(x in btxt for x in ["남음", "넘었어요"]), f"{blabel.replace(chr(10),' ')} | {btxt}")
        pct_with = await pg.locator(".donut-chip", has_text="식재료").inner_text()
        await bchip.click(); await pg.wait_for_timeout(300)
        pct_without = await pg.locator(".donut-chip", has_text="식재료").inner_text()
        center = await pg.locator(".category-donut .donut-sub").inner_text()
        flag = await pg.evaluate("()=>window.__store.get('ledgers/shared_household/profiles/u1').prefs?.donutBudget")
        num = lambda t: int(''.join(ch for ch in t.split()[-1] if ch.isdigit()) or 0)
        log("예산 빼면 식재료 비율이 커지고(지출 대비) 가운데는 지출", num(pct_without) > num(pct_with) and "지출" in center and flag is False, f"{pct_with} → {pct_without} / {center!r}")
        await pg.locator(".category-donut .donut-budget-label").click(); await pg.wait_for_timeout(300)
        log("예산 이름 눌러 다시 넣기", await bchip.get_attribute("aria-pressed")=="true")
        sub0 = await pg.locator(".category-donut .donut-sub").inner_text()
        chip = pg.locator(".donut-chip", has_text="식재료")
        await chip.click(); await pg.wait_for_timeout(300)
        off = await chip.get_attribute("aria-pressed")
        sub1 = await pg.locator(".category-donut .donut-sub").inner_text()
        saved = await pg.evaluate("()=>window.__store.get('ledgers/shared_household/profiles/u1').prefs?.donutPick||null")
        log("식재료 빼기 → 회색 · 합계 바뀜 · 계정 저장", off=="false" and sub0!=sub1 and saved is not None and "foodIngredients" not in saved, f"{sub0!r}→{sub1!r}")
        # 📱 통신비는 예산 없이 정기 결제(휴대폰 요금)로만 나가요: 도넛엔 없고, 항목별 예산 줄엔 정기 결제 금액 (v3.0.93)
        tel_row = pg.locator(".budget-row", has_text="통신비")
        tel_txt = (await tel_row.first.inner_text()) if await tel_row.count() else ""
        log("통신비: 도넛엔 없고 줄엔 🔁 정기 결제 55,000원", await pg.locator(".donut-chip", has_text="통신비").count() == 0 and "정기 결제" in tel_txt and "55,000" in tel_txt, tel_txt.replace("\n"," / "))
        tel = pg.locator(".donut-chip", has_text="의류")
        was = await tel.get_attribute("aria-pressed")
        await tel.click(); await pg.wait_for_timeout(300)
        now_ = await tel.get_attribute("aria-pressed"); log("예산 없는 의류 넣고 빼기 (누를 때마다 바뀜)", was != now_, f"{was}→{now_}")
        await pg.locator(".donut-group", has_text="식비").click(); await pg.wait_for_timeout(300)
        food = await pg.evaluate("()=>[...document.querySelectorAll('.donut-chip')].filter(b=>/식재료|외식|카페/.test(b.textContent)).map(b=>b.getAttribute('aria-pressed'))")
        log("식비 묶음 누르면 묶음째", all(x=="true" for x in food) or all(x=="false" for x in food), str(food))
        await pg.evaluate("()=>{const S=window.__store,k='ledgers/shared_household/profiles/u1',v=S.get(k);const p={...(v.prefs||{})};delete p.donutPick;delete p.donutBudget;S.set(k,{...v,prefs:p});window.__fire();}")
        await pg.wait_for_timeout(400)
        await pg.locator(".category-donut").first.screenshot(path=f"{OUT}/{tag}_donut2.png")

        # 📊 분석 탭 항목별 예산: 이번 주 / 이번 달 (홈의 하루 · 이번 주 · 이번 달과 따로 · 처음엔 이번 달)
        row = lambda: pg.locator(".budget-row", has_text="식재료").first.inner_text()
        mode0 = await pg.evaluate("()=>window.__store.get('ledgers/shared_household/profiles/u1').prefs?.periodMode||null")
        m_txt = await row(); m_lab = await pg.locator(".budget-scope").inner_text()
        await pg.get_by_role("button", name="이번 주", exact=True).first.click(); await pg.wait_for_timeout(400)
        w_txt = await row(); w_lab = await pg.locator(".budget-scope").inner_text()
        mode1 = await pg.evaluate("()=>window.__store.get('ledgers/shared_household/profiles/u1').prefs?.periodMode||null")
        log("항목별: 처음엔 이번 달 · 이번 주로 바꿔도 홈 가용 예산은 그대로", "월" in m_lab and "이번 주" in w_lab and m_txt != w_txt and mode0 == mode1, f"{m_lab}/{w_lab} mode {mode0}→{mode1} | {m_txt.splitlines()[-2:]} → {w_txt.splitlines()[-2:]}")
        await pg.locator(".category-donut").first.screenshot(path=f"{OUT}/{tag}_donut_day.png")
        await pg.locator(".budget-scope").locator("xpath=ancestor::section[1]").locator("button[data-seg]").last.click(); await pg.wait_for_timeout(400)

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
        await pg.locator(".category-donut .donut-seg").first.dispatch_event("click"); await pg.wait_for_timeout(400)
        log("도넛 조각 누르면 내역", await pg.locator("[role=dialog]").count()==1)
        await pg.keyboard.press("Escape"); await pg.wait_for_timeout(400)

        # 5. 무지출 달력 날짜 누르기 (홈)
        await tab("home")
        day3 = pg.locator(".nospend-day").nth(2)
        await day3.scroll_into_view_if_needed(); await day3.click(); await pg.wait_for_timeout(400)
        t = await pg.locator("[role=dialog]").inner_text()
        log("3일 내역: 치킨·지하철 + 회사 별도", "치킨" in t and "지하철" in t and "회사" in t and "마트" not in t, t[:120].replace("\n"," "))
        await pg.screenshot(path=f"{OUT}/{tag}_day_sheet.png")
        await pg.keyboard.press("Escape"); await pg.wait_for_timeout(400)
        await pg.locator(".nospend-day").nth(3).click(); await pg.wait_for_timeout(400)
        t = await pg.locator("[role=dialog]").inner_text()
        log("4일 빈 날: 지출 없음", "지출이 없어요" in t)
        await pg.keyboard.press("Escape"); await pg.wait_for_timeout(400)

        # 💣 금지 띠: 복권 창 대신 폭탄 · 눈물
        await pg.evaluate("window.scrollTo(0,0)")
        strip = pg.locator(".ban-strip")
        if await strip.count():
            await strip.first.click(); await pg.wait_for_timeout(250)
            rain = await pg.locator(".emoji-rain").count(); dlg = await pg.locator("[role=dialog]").count()
            log("금지 띠 → 폭탄 비 · 창 안 열림", rain > 0 and dlg == 0, f"rain={rain} dialog={dlg}")
        else:
            print("  (금지 띠 없음 · 건너뜀)")
        # 3. 문구
        # ✂️ v3.1.106 설명 줄이기: '이번 달 지출 예산보다' 줄 없이 '○원 덜/더 썼어요' 한 줄
        diffs = await pg.evaluate("()=>[...document.querySelectorAll('.allowance-diff')].map(e=>e.textContent)")
        log("가용 예산 칸: 한 줄 (예산보다 줄 없음)", len(diffs) == 1 and all("썼어요" in d or "맞게" in d for d in diffs) and not any("예산보다" in d for d in diffs), str(diffs))
        # 🏠 지출 칸을 누르면 그 기간에 쓴 내역 (회사 돈은 빼고) · ? 는 계산 방법 그대로
        # 🐷 식비 칸 대신 예상 저축액 한 줄 → 누르면 분석 › 예산의 저축액 카드가 화면 안에 · 금액이 같아요 (v3.2.175)
        won = lambda t: t.split("저축액")[-1].split("원")[0].replace("예산 설정", "").strip()
        line = await pg.locator(".savings-line").inner_text()
        await pg.locator(".savings-line").click(); await pg.wait_for_timeout(600)
        card = await pg.locator("#savingsCard").inner_text(); bb = await pg.locator("#savingsCard").bounding_box()
        log("예상 저축액 줄 = 분석 저축액 카드 · 그 카드까지 내려감 · 식비 칸 없음", won(line) == won(card) != "" and bb["y"] >= 0 and bb["y"] + bb["height"] <= 844 - 64 and await pg.get_by_role("button", name="식비 쓴 내역 보기").count() == 0, f"{won(line)} · {won(card)} · {bb}")
        await pg.screenshot(path=f"{OUT}/{tag}_savings.png")
        await tab("home")
        await pg.get_by_role("button", name="지출 쓴 내역 보기", exact=True).click(); await pg.wait_for_timeout(500)
        t = await pg.locator("[role=dialog]").inner_text()
        log("지출 칸 → 지하철 · 다이소까지", all(x in t for x in ["지출 내역","지하철","다이소","치킨"]) and "회사점심" not in t, t[:90].replace("\n"," "))
        await pg.keyboard.press("Escape"); await pg.wait_for_timeout(400)
        # ✉️ 경조사비도 다른 지출처럼 지출 칸에 · 따로 나오던 줄은 없음 (2027년 1월부터 · 12월까지는 verify의 '경조사비' 단계가 봐요)
        spent0 = await pg.get_by_role("button", name="지출 쓴 내역 보기", exact=True).inner_text()
        await pg.evaluate("""()=>{const S=window.__store,B='ledgers/shared_household/',n=new Date(),p=x=>String(x).padStart(2,'0'),ym=n.getFullYear()+'-'+p(n.getMonth()+1);
          S.set(B+'transactions/events1',{date:ym+'-03',yearMonth:ym,category:'livingEvents',amount:600000,memo:'결혼식',spender:'공동',createdBy:'u1',createdAt:3000});window.__fire();}""")
        await pg.wait_for_timeout(500)
        spent1 = await pg.get_by_role("button", name="지출 쓴 내역 보기", exact=True).inner_text()
        n0, n1 = [int(re.search(r"([\d,]+)원 썼어요", x).group(1).replace(",", "")) for x in (spent0, spent1)]
        log("✉️ 경조사비 60만: 지출 칸에 그대로 더해짐 · 따로 나오는 줄 없음", n1 - n0 == 600000 and await pg.locator(".outside-allowance").count() == 0, f"{n0:,} → {n1:,}")
        await pg.locator(".allowance").first.locator("xpath=ancestor::section[1]").screenshot(path=f"{OUT}/{tag}_outside.png")
        await pg.get_by_role("button", name="지출 쓴 내역 보기", exact=True).click(); await pg.wait_for_timeout(500)
        t = await pg.locator("[role=dialog]").inner_text()
        log("지출 칸 → 내역에 경조사비도", "결혼식" in t, t[:60].replace("\n"," "))
        await pg.keyboard.press("Escape"); await pg.wait_for_timeout(400)
        await pg.evaluate("()=>{window.__store.delete('ledgers/shared_household/transactions/events1');window.__fire();}")
        await pg.wait_for_timeout(400)
        await pg.get_by_role("button", name="계산 방법").first.click(); await pg.wait_for_timeout(300)
        log("? 는 계산 방법 (창 안 열림)", await pg.locator("[role=dialog]").count()==0 and await pg.get_by_text("이렇게 계산해요").count()==1)
        await pg.get_by_role("button", name="계산 방법").first.click(); await pg.wait_for_timeout(300)

        # 🔔 알림 켜짐은 계정 하나로: 다른 기기에서 켜면 이 기기도 켜짐 (버튼 없음 · 허락 창은 push_ask.py)
        await pg.evaluate("()=>{const S=window.__store,k='ledgers/shared_household/profiles/u1',v=S.get(k);S.set(k,{...v,prefs:{...(v.prefs||{}),pushOn:true}});window.__fire();}")
        await pg.wait_for_timeout(400)
        await tab("me"); await pg.wait_for_timeout(300)
        sw = pg.locator("#notifyRow [role=switch]")
        if await sw.count():
            log("다른 기기에서 켠 알림 → 여기도 켜짐 · 버튼 없음", await sw.get_attribute("aria-checked")=="true" and await pg.locator("#pushHereBtn").count()==0)
            await sw.click(); await pg.wait_for_timeout(600)
            v = await pg.evaluate("()=>window.__store.get('ledgers/shared_household/profiles/u1').prefs.pushOn")
            log("여기서 끄면 계정도 꺼짐", v is False and await sw.get_attribute("aria-checked")=="false", str(v))
        else:
            print("  (알림 스위치 없음 · 건너뜀)")
        for _ in range(3):
            if await pg.locator("[role=dialog]").count()==0: break
            await pg.keyboard.press("Escape"); await pg.wait_for_timeout(350)

        # 1. 덜 썼어요 줄바꿈 (홈)
        await tab("home")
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
        await ok_edit(pg)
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

        # 🏢 경은 지출에도 회사 돈 (공동이면 안 보여요)
        await pg.get_by_role("button", name="지출 기록").click(); await pg.wait_for_timeout(400)
        await pg.fill("#expenseAmount","9000"); await pg.fill("#expenseMemo","경은회사점심")
        dlg = pg.locator("[role=dialog]")
        await dlg.get_by_role("button", name="공동", exact=True).click(); await pg.wait_for_timeout(150)
        hidden_shared = await dlg.get_by_role("switch", name="회사").count() == 0
        await dlg.get_by_role("button", name="경은", exact=True).click(); await pg.wait_for_timeout(150)
        await dlg.get_by_role("switch", name="회사").click()
        await pg.locator("button[type=submit][form=expenseForm]").click(); await pg.wait_for_timeout(900)
        await ok_edit(pg)
        v = await pg.evaluate("()=>[...window.__store.values()].find(v=>v&&v.memo==='경은회사점심')")
        log("경은 회사 돈 저장 · 공동엔 스위치 없음", v and v.get("company") is True and v.get("spender")=="경은" and hidden_shared, str(v and {k: v[k] for k in ("spender","company")}))
        for _ in range(3):
            if await pg.locator("[role=dialog]").count()==0: break
            await pg.keyboard.press("Escape"); await pg.wait_for_timeout(350)

        # 🧾 금액 · 항목이 보이는 곳은 눌러서 내역 (분석 › 비교 · 흐름 · 예산 · 결산 › 연간 결산)
        async def closeall():
            for _ in range(4):
                if await pg.locator("[role=dialog]").count()==0: break
                await pg.keyboard.press("Escape"); await pg.wait_for_timeout(350)
        await tab("analysis", "compare")
        r = pg.locator("button.insight-row", has_text="외식").first
        if await r.count():
            await r.click(); await pg.wait_for_timeout(500)
            t = await pg.locator("[role=dialog]").inner_text()
            log("비교 › 외식 줄 → 외식 내역 (치킨)", "외식" in t and "내역" in t and "치킨" in t and "회사점심" not in t, t[:70].replace("\n"," "))
            await closeall()
        else:
            log("비교 › 항목 줄이 버튼", False, "button.insight-row 없음")
        ln = pg.locator("button.insight-line").first
        if await ln.count():
            await ln.click(); await pg.wait_for_timeout(500)
            log("비교 › 문구 → 그 항목 내역", await pg.locator("[role=dialog]").count()==1)
            await closeall()
        await tab("analysis", "trend")
        await pg.locator(".trend-open").first.click(); await pg.wait_for_timeout(500)
        log("흐름 › 고른 막대 '내역 보기'", await pg.locator("[role=dialog]").count()==1)
        await closeall()
        cr = pg.locator("button.compare-row").first
        if await cr.count():
            await cr.click(); await pg.wait_for_timeout(500)
            t = await pg.locator("[role=dialog]").inner_text()
            log("흐름 › '오늘까지' 줄 → 변동지출 내역", "변동지출 내역" in t, t[:50].replace("\n"," "))
            await closeall()
        await tab("analysis", "budget")
        await pg.locator("button.legend-row", has_text="변동지출").click(); await pg.wait_for_timeout(500)
        t = await pg.locator("[role=dialog]").inner_text()
        log("예상 저축액 › 변동지출 → 내역 (회사 점심 빼고)", "변동지출 내역" in t and "치킨" in t and "회사점심" not in t, t[:50].replace("\n"," "))
        await closeall()
        # ✉️ 경조사비는 그 달에만 예산: 예산도 없고 안 쓴 달엔 항목별 예산에 줄 없음 · 예산 설정엔 칸 + 안내
        log("경조사비: 예산 · 지출 없는 달엔 항목별 예산 · 도넛에 없음", await pg.locator(".budget-row", has_text="경조사비").count()==0 and await pg.locator(".donut-chip", has_text="경조사비").count()==0)
        await pg.get_by_role("button", name="예산 설정").first.click(); await pg.wait_for_timeout(500)
        hint = await pg.locator("[role=dialog]").inner_text()
        # ✂️ v3.1.106: 줄마다 설명 대신 지출 예산 옆 ? 에 모아요
        helps0 = await pg.locator("[role=dialog] .help-note").count()
        await pg.locator("[role=dialog] [aria-label='지출 예산 설명']").click(); await pg.wait_for_timeout(250)
        helptxt = await pg.locator("[role=dialog] .help-note").inner_text()
        log("예산 설정: 경조사비 칸 · 설명은 ? 안에 (경조사비 · 묶음 · 예비비 · 정기 결제)", await pg.locator("#edit_livingEvents").count()==1 and "다음 달로 안 넘어가요" not in hint and helps0 == 0
            and all(w in helptxt for w in ["경조사비", "묶음 예산", "예비비", "정기 결제"]))
        await pg.locator("[role=dialog] [aria-label='지출 예산 설명']").click(); await pg.wait_for_timeout(200)
        # 경조사비 60만 + '다음 달에도' 켠 채 저장 → 이 달엔 60만, 기본 예산엔 0
        await pg.fill("#edit_livingEvents", "600000"); await pg.locator("[role=dialog] button[type=submit]").last.click(); await pg.wait_for_timeout(800)
        await ok_edit(pg)
        v = await pg.evaluate("()=>{const S=window.__store,B='ledgers/shared_household/',n=new Date(),ym=n.getFullYear()+'-'+String(n.getMonth()+1).padStart(2,'0');return [S.get(B+'months/'+ym)?.livingEvents, S.get(B+'config/defaultBudget')?.livingEvents]}")
        log("경조사비 예산은 이 달에만 (기본 예산엔 0)", v[0]==600000 and (v[1] or 0)==0, str(v))
        await closeall()
        # 다시 열면 '다음 달에도'는 이 달 예산이 기본과 같으면 켜진 채 (경조사비는 비교에서 빼요)
        await pg.get_by_role("button", name="예산 설정").first.click(); await pg.wait_for_timeout(500)
        log("다시 열면: 기본 예산과 같으면 '다음 달에도' 켜짐", await pg.locator("[role=dialog] input[type=checkbox]").is_checked())
        await pg.fill("#edit_livingEvents", "0"); await pg.locator("[role=dialog] button[type=submit]").last.click(); await pg.wait_for_timeout(800)
        await ok_edit(pg)
        await closeall()
        # '다음 달에도'를 끄고 카페 예산만 바꿔 저장 → 다시 열면 꺼진 채 + '이 달은 따로 정해둔 예산'
        await pg.get_by_role("button", name="예산 설정").first.click(); await pg.wait_for_timeout(500)
        await pg.fill("#edit_foodCafe", "123000"); await pg.locator("[role=dialog] input[type=checkbox]").uncheck()
        await pg.locator("[role=dialog] button[type=submit]").last.click(); await pg.wait_for_timeout(800)
        await ok_edit(pg)
        await closeall()
        await pg.get_by_role("button", name="예산 설정").first.click(); await pg.wait_for_timeout(500)
        unchecked = not await pg.locator("[role=dialog] input[type=checkbox]").is_checked()
        note = await pg.locator(".month-only-note").count()
        dflt = await pg.evaluate("()=>window.__store.get('ledgers/shared_household/config/defaultBudget').foodCafe")
        log("이 달만 저장 → 다시 열면 '다음 달에도' 꺼짐 · 안내 · 기본 예산 그대로", unchecked and note==1 and dflt==100000, f"unchecked={unchecked} note={note} default={dflt}")
        await pg.fill("#edit_foodCafe", "100000"); await pg.locator("[role=dialog] button[type=submit]").last.click(); await pg.wait_for_timeout(800)
        await ok_edit(pg)
        await closeall()
        # 🏠 홈 '예산 설정' = 기본 예산 설정 (경조사비 칸 없음 · '12월 예산에도 적용')
        await tab("home")
        await pg.locator(".budget-default").click(); await pg.wait_for_timeout(500)
        title = await pg.locator("[role=dialog] h3").first.inner_text()
        log("홈 예산 설정 → 기본 예산 설정 (경조사비 칸 대신 안내)", "기본 예산" in title and await pg.locator("#edit_livingEvents").count()==0 and await pg.locator(".month-only-hint").count()==0, title)
        await pg.fill("#edit_foodCafe", "111000")
        cb = pg.locator("[role=dialog] input[type=checkbox]")
        if await cb.is_checked(): await cb.uncheck()
        await pg.locator("[role=dialog] button[type=submit]").last.click(); await pg.wait_for_timeout(800)
        await ok_edit(pg)
        v = await pg.evaluate("()=>{const S=window.__store,B='ledgers/shared_household/',n=new Date(),ym=n.getFullYear()+'-'+String(n.getMonth()+1).padStart(2,'0');return [S.get(B+'config/defaultBudget')?.foodCafe, S.get(B+'months/'+ym)?.foodCafe]}")
        log("기본 예산만 저장 (이 달 예산은 그대로)", v[0]==111000 and v[1]==100000, str(v))
        await pg.locator(".budget-default").click(); await pg.wait_for_timeout(500)
        await pg.fill("#edit_foodCafe", "100000")
        if not await cb.is_checked(): await cb.check()
        await pg.locator("[role=dialog] button[type=submit]").last.click(); await pg.wait_for_timeout(800)
        await ok_edit(pg)
        v = await pg.evaluate("()=>{const S=window.__store,B='ledgers/shared_household/',n=new Date(),ym=n.getFullYear()+'-'+String(n.getMonth()+1).padStart(2,'0');return [S.get(B+'config/defaultBudget')?.foodCafe, S.get(B+'months/'+ym)?.foodCafe]}")
        log("'이 달 예산에도 적용' 켜면 둘 다", v[0]==100000 and v[1]==100000, str(v))
        await closeall()
        # 📦 v3.1 묶음 예산: 생활 묶음 예산 → 나머지 · 세부 예산 없는 항목은 '나머지에서' · 분석에 묶음 막대 + 나머지 막대
        await tab("home"); await pg.locator(".budget-default").click(); await pg.wait_for_timeout(500)
        cb = pg.locator("[role=dialog] input[type=checkbox]")
        if not await cb.is_checked(): await cb.check()
        sub_living = await pg.evaluate("()=>['livingTransport','livingOther','livingReserve'].reduce((t,k)=>t+(Number((document.getElementById('edit_'+k)||{}).value?.replace(/,/g,''))||0),0)")
        await pg.fill("#edit_grp_LIVING", str(sub_living + 120000)); await pg.wait_for_timeout(200)
        rem = await pg.locator("[role=dialog] .group-remainder").first.inner_text()
        ph = await pg.locator("#edit_livingReserve").get_attribute("placeholder")
        # 🔁 v3.1.104 통신비는 정기 결제만: 입력 칸 대신 잠금 · 섹션 이름은 '지출 예산'
        tel = pg.locator("#edit_livingTelecom")
        log("통신비 칸 잠김 (🔁 정기 결제) · '지출 예산'", await tel.evaluate("e=>e.tagName") == "SPAN" and "🔁" in await tel.inner_text()
            and await pg.locator("[role=dialog]", has_text="🛒 지출 예산").count() >= 1 and await pg.locator("[role=dialog]", has_text="변동지출 예산").count() == 0)
        log("묶음 예산: 나머지 = 묶음 예산 − 세부 예산 · 빈 칸은 '나머지에서'", "120,000원" in rem and ph == "나머지에서", rem.replace(chr(10)," | ")[:80] + f" / {ph}")
        await pg.locator("[role=dialog] button[type=submit]").last.click(); await pg.wait_for_timeout(800)
        await ok_edit(pg)
        v = await pg.evaluate("()=>{const S=window.__store,B='ledgers/shared_household/',n=new Date(),ym=n.getFullYear()+'-'+String(n.getMonth()+1).padStart(2,'0');return [S.get(B+'config/defaultBudget')?.grp_LIVING, S.get(B+'months/'+ym)?.grp_LIVING]}")
        log("묶음 예산 저장 (기본 · 이 달)", v[0] == sub_living + 120000 and v[1] == v[0], str(v))
        await tab("analysis", "budget"); await pg.wait_for_timeout(400)
        gp = await pg.locator(".budget-group-plan").count(); rb = await pg.locator(".budget-remainder").count()
        gtxt = await pg.locator(".budget-group-plan").first.inner_text() if gp else ""
        log("분석: 생활 묶음 막대 + 나머지 막대", gp >= 1 and rb >= 1 and "묶음 예산" in gtxt, gtxt.replace(chr(10)," | ")[:90])
        # 지우면 예전처럼 (묶음 예산 0)
        await tab("home"); await pg.locator(".budget-default").click(); await pg.wait_for_timeout(500)
        await pg.fill("#edit_grp_LIVING", ""); await pg.locator("[role=dialog] button[type=submit]").last.click(); await pg.wait_for_timeout(800)
        await ok_edit(pg)
        v = await pg.evaluate("()=>window.__store.get('ledgers/shared_household/config/defaultBudget')?.grp_LIVING")
        await tab("analysis", "budget"); await pg.wait_for_timeout(400)
        log("묶음 예산 비우면 예전처럼", (v or 0) == 0 and await pg.locator(".budget-group-plan").count() == 0, str(v))

        # ↕️ v3.0.102 카테고리 관리에서도 ⠿로 순서 바꾸기 (손을 떼면 바로 저장)
        await tab("me"); await pg.locator("#openCategoriesBtn").click(); await pg.wait_for_timeout(500)
        # (v3.1.107부터 항목 줄은 data-cross="row:키" · 묶음 칸은 data-sort-row=묶음)
        rows = lambda: pg.evaluate("()=>[...document.querySelectorAll('[role=dialog] [data-sort-row=FOOD] [data-cross^=\"row:\"]')].map(r=>r.dataset.cross.slice(4))")
        before = await rows()
        h = pg.locator(f"[role=dialog] [data-cross='row:{before[2]}'] .sort-handle"); await h.scroll_into_view_if_needed()
        hb = await h.bounding_box(); tb = await pg.locator(f"[role=dialog] [data-cross='row:{before[0]}']").bounding_box()
        await pg.mouse.move(hb["x"]+hb["width"]/2, hb["y"]+hb["height"]/2); await pg.mouse.down()
        for k in range(1, 9): await pg.mouse.move(hb["x"]+hb["width"]/2, hb["y"]+hb["height"]/2 - (hb["y"]-tb["y"]+10)*k/8); await pg.wait_for_timeout(30)
        await pg.mouse.up(); await pg.wait_for_timeout(600)
        after = await rows()
        saved = await pg.evaluate("()=>window.__store.get('ledgers/shared_household/config/categories')?.order||[]")
        log("카테고리 관리: 끌어서 맨 위로 · 바로 저장", after[0]==before[2] and saved.index(before[2]) < saved.index(before[0]), f"{before} → {after}")
        await closeall()

        # 🔁 v3.1.104 카테고리 관리 '예산 없이 정기 결제만' → 예산 설정 칸 잠김 · 끄면 다시 칸 · 홈 '💸 지출'
        await tab("me"); await pg.locator("#openCategoriesBtn").click(); await pg.wait_for_timeout(500)
        await pg.locator("#addCategoryBtn").click(); await pg.wait_for_timeout(300)
        await pg.fill("#catLabel", "구독료"); await pg.locator("#catNoBudget").check()
        await pg.locator("[role=dialog] button[type=submit]").last.click(); await pg.wait_for_timeout(700)
        await ok_edit(pg)
        cfgc = await pg.evaluate("()=>window.__store.get('ledgers/shared_household/config/categories')||{}")
        subk = next((c["key"] for c in cfgc.get("custom", []) if c.get("label") == "구독료"), None)
        log("정기 결제만 켜서 저장 (통신비 + 구독료)", subk and set(cfgc.get("noBudget", [])) >= {"livingTelecom", subk}, str(cfgc.get("noBudget")))
        await closeall(); await tab("home")
        await pg.locator(".budget-default").click(); await pg.wait_for_timeout(500)
        log("예산 설정: 구독료 칸 잠김", await pg.locator(f"#edit_{subk}").evaluate("e=>e.tagName") == "SPAN")
        await closeall()
        log("홈 지출 칸 '💸 지출'", await pg.get_by_text("💸 지출").count() >= 1)
        await tab("me"); await pg.locator("#openCategoriesBtn").click(); await pg.wait_for_timeout(500)
        await pg.evaluate("()=>{const b=[...document.querySelectorAll('.cat-edit')].find(x=>x.closest('.category-row').textContent.includes('구독료'));b.click()}"); await pg.wait_for_timeout(300)
        await pg.locator("#catNoBudget").uncheck(); await pg.locator("[role=dialog] button[type=submit]").last.click(); await pg.wait_for_timeout(700)
        await ok_edit(pg)
        await closeall(); await tab("home"); await pg.locator(".budget-default").click(); await pg.wait_for_timeout(500)
        log("정기 결제만 끄면 다시 입력 칸", await pg.locator(f"#edit_{subk}").evaluate("e=>e.tagName") == "INPUT")
        await closeall()

        # ✂️ v3.1.106 설명 줄이기: 항목별 예산 '기록만' 꼬리표 없음 · ? 설명 · 무지출 ? · 카테고리 고치기 색은 접혀 있음
        await tab("analysis", "budget")
        tags = await pg.evaluate("()=>[...document.querySelectorAll('.budget-row span.rounded')].map(e=>e.textContent)")
        await pg.locator("[aria-label='항목별 예산 설명']").click(); await pg.wait_for_timeout(250)
        log("항목별 예산: '기록만' 꼬리표 없음 · ? 누르면 설명", "기록만" not in tags and await pg.locator(".help-note").count() == 1, str(tags))
        await pg.locator("[aria-label='항목별 예산 설명']").click(); await pg.wait_for_timeout(200)
        await tab("home")
        log("무지출: 설명은 처음엔 숨김", await pg.get_by_text("기록이 없는 날은 무지출로 쳐요").count() == 0)
        await pg.locator("[aria-label='무지출 세는 방법']").click(); await pg.wait_for_timeout(250)
        log("무지출: ? 누르면 세는 방법", await pg.get_by_text("기록이 없는 날은 무지출로 쳐요").count() == 1)
        await tab("me"); await pg.locator("#openCategoriesBtn").click(); await pg.wait_for_timeout(500)
        await pg.locator("#addCategoryBtn").click(); await pg.wait_for_timeout(300)
        closed = await pg.locator("#colorHex").count()
        await pg.locator(".color-toggle").click(); await pg.wait_for_timeout(200)
        log("카테고리 고치기: 색은 접혀 있다가 '바꾸기'로 펼침", closed == 0 and await pg.locator("#colorHex").count() == 1)
        await closeall()

        # 🔗 v3.0.101 방금 만든 항목(목록에 아직 없는 키)으로 정기 결제를 가져와도 이번 달 기록이 같이 옮겨져요
        await pg.evaluate("""()=>{const S=window.__store,B='ledgers/shared_household/',n=new Date(),ym=n.getFullYear()+'-'+String(n.getMonth()+1).padStart(2,'0');
          S.set(B+'recurring/mv1',{memo:'넷플릭스',amount:13500,day:1,category:'livingOther',spender:'공동',postedMonths:[ym],createdAt:9});
          S.set(B+'transactions/rec_mv1_'+ym,{date:ym+'-01',yearMonth:ym,category:'livingOther',amount:13500,memo:'넷플릭스',spender:'공동',auto:true,createdBy:'u1',createdAt:9});}""")
        mv = await pg.evaluate("""async()=>{const S=window.__store,B='ledgers/shared_household/',n=new Date(),ym=n.getFullYear()+'-'+String(n.getMonth()+1).padStart(2,'0');
          await window.__buja.moveRecurringToCategory(['mv1'],'c_brandnew1'); return [S.get(B+'recurring/mv1').category, S.get(B+'transactions/rec_mv1_'+ym).category]}""")
        log("새 항목으로 정기 결제 가져오기 → 이번 달 기록도", mv==["c_brandnew1","c_brandnew1"], str(mv))
        await pg.evaluate("""()=>{const S=window.__store,B='ledgers/shared_household/',n=new Date(),ym=n.getFullYear()+'-'+String(n.getMonth()+1).padStart(2,'0');
          S.delete(B+'recurring/mv1'); S.delete(B+'transactions/rec_mv1_'+ym); window.__fire();}""")
        await pg.wait_for_timeout(300)

        # 🍩 v3.0.101 도넛: 예비비 + '예비비에서 쓰기' 항목은 한 묶음 (남은 예산이 항목별 예산과 같게)
        await pg.evaluate("""()=>{const S=window.__store,B='ledgers/shared_household/',n=new Date(),ym=n.getFullYear()+'-'+String(n.getMonth()+1).padStart(2,'0');
          const c=S.get(B+'config/categories')||{}; S.set(B+'config/categories',{...c,custom:[...(c.custom||[]),{key:'c_hosp1',label:'병원비',group:'LIVING',paced:false}],reserveFrom:['c_hosp1']});
          const m=S.get(B+'months/'+ym); if(m) S.set(B+'months/'+ym,{...m,livingReserve:100000}); const d=S.get(B+'config/defaultBudget'); S.set(B+'config/defaultBudget',{...d,livingReserve:100000});
          S.set(B+'transactions/hosp1',{date:ym+'-05',yearMonth:ym,category:'c_hosp1',amount:80000,memo:'치과',spender:'태형',createdBy:'u1',createdAt:50});
          const p=S.get(B+'profiles/u1'); const pr={...(p.prefs||{})}; delete pr.donutPick; S.set(B+'profiles/u1',{...p,prefs:pr}); window.__fire();}""")
        await pg.wait_for_timeout(600)
        await tab("analysis", "budget")
        chip = pg.locator(".donut-chip", has_text="병원비").first
        rchip = pg.locator(".donut-chip", has_text="예비비").first
        isOn = lambda c: c.evaluate("e=>!e.className.includes('text-toss-muted')")
        r0, h0 = await isOn(rchip), await isOn(chip)
        log("도넛: 예비비 · 병원비는 같이 들어가 있거나 같이 빠져 있어요", r0 == h0, f"예비비={r0} 병원비={h0}")
        await rchip.click(); await pg.wait_for_timeout(400)
        r1, h1 = await isOn(rchip), await isOn(chip)
        log("도넛: 예비비를 누르면 병원비도 같이", r1 != r0 and h1 == r1, f"예비비={r1} 병원비={h1}")
        await chip.click(); await pg.wait_for_timeout(400)
        r2, h2 = await isOn(rchip), await isOn(chip)
        log("도넛: 병원비를 누르면 예비비도 같이", r2 != r1 and h2 == r2, f"예비비={r2} 병원비={h2}")
        # 남은 예산: 같이 넣으면 예비비 예산 10만 - 병원비 8만 = 2만 더 남아야 맞아요
        import re as _re
        won = lambda t: (lambda m: int(m.group(1) or 0)*10000 + int((m.group(2) or "0").replace(",","")))(_re.search(r"(?:(\d+)만\s*)?([\d,]*)원", t))
        if r2: await rchip.click(); await pg.wait_for_timeout(400)
        off_rest = await pg.locator(".category-donut .donut-budget").inner_text()
        await rchip.click(); await pg.wait_for_timeout(400)
        on_rest = await pg.locator(".category-donut .donut-budget").inner_text()
        log("도넛: 같이 넣으면 남은 예산 +2만 (예비비 10만 - 병원비 8만)", won(on_rest) - won(off_rest) == 20000, f"{off_rest} → {on_rest}")
        await pg.evaluate("""()=>{const S=window.__store,B='ledgers/shared_household/';S.delete(B+'transactions/hosp1');
          const c=S.get(B+'config/categories'); S.set(B+'config/categories',{...c,custom:(c.custom||[]).filter(x=>x.key!=='c_hosp1'),reserveFrom:[]});
          const p=S.get(B+'profiles/u1'); const pr={...(p.prefs||{})}; delete pr.donutPick; S.set(B+'profiles/u1',{...p,prefs:pr}); window.__fire();}""")
        await pg.wait_for_timeout(400)

        # 🍺 v3.0.98 운동 · 술은 챌린지가 아니라 기록: 시작 버튼 없이 바로 달력 · v3.0.99 술은 날짜를 눌러 '안 마셨어요 / 마셨어요 / 지우기' 고르기
        await tab("home")
        await pg.get_by_role("button", name="금주", exact=True).first.click(); await pg.wait_for_timeout(400)
        hab = "()=>{const h=window.__store.get('ledgers/shared_household/profiles/u1')?.habits||{};return [h.sober||[],h.drink||[]]}"
        ym = await pg.evaluate("()=>{const n=new Date();return n.getFullYear()+'-'+String(n.getMonth()+1).padStart(2,'0')}")
        log("술: 시작 버튼 없이 바로 달력", await pg.locator(".habit-start").count()==0 and await pg.locator(".habit-day").count()>=28)
        dlg = pg.locator("[role=alertdialog]")
        async def pick(i, label):
            await pg.locator(".habit-day").nth(i).click(); await pg.wait_for_timeout(250)
            import re as _re
            await dlg.get_by_role("button", name=_re.compile("^" + _re.escape(label))).click(); await pg.wait_for_timeout(400)
        day3 = pg.locator(".habit-day").nth(2)
        await day3.click(); await pg.wait_for_timeout(250)
        log("술: 날짜 누르면 고르는 창 (바로 안 바뀜)", await dlg.count()==1 and await pg.evaluate(hab)==[[],[]])
        await dlg.get_by_role("button", name="취소").click(); await pg.wait_for_timeout(300)
        log("술: 취소하면 그대로", await pg.evaluate(hab)==[[],[]] and await day3.get_attribute("data-mark")=="")
        await pick(2, "🍵 안 마셨어요")
        v = await pg.evaluate(hab); log("술: 🍵 안 마셨어요", v==[[ym+"-03"],[]] and await day3.get_attribute("data-mark")=="sober", str(v))
        await pick(2, "🍺 마셨어요")
        v = await pg.evaluate(hab); log("술: 🍺 마셨어요로 바꾸기", v==[[],[ym+"-03"]] and await day3.get_attribute("data-mark")=="drink", str(v))
        await pick(2, "기록 지우기")
        v = await pg.evaluate(hab); log("술: 기록 지우기", v==[[],[]] and await day3.get_attribute("data-mark")=="", str(v))
        await pick(0, "🍵 안 마셨어요"); await pick(1, "🍺 마셨어요")
        cnt = await pg.locator(".habit-count").inner_text()
        log("술: 이 달 🍵 1일 · 🍺 1일", "🍵 1일" in cnt and "🍺 1일" in cnt, cnt)
        await pg.get_by_role("button", name="운동", exact=True).first.click(); await pg.wait_for_timeout(400)
        # 💪 v3.0.100 운동도 날짜를 눌러 고르기 (바로 안 바뀜 · 취소 · 기록 · 지우기)
        exq = "()=>window.__store.get('ledgers/shared_household/profiles/u1')?.habits?.exercise||[]"
        await pg.locator(".habit-day").nth(4).click(); await pg.wait_for_timeout(250)
        log("운동: 날짜 누르면 고르는 창 (바로 안 바뀜)", await dlg.count()==1 and await pg.evaluate(exq)==[])
        await dlg.get_by_role("button", name="취소").click(); await pg.wait_for_timeout(300)
        log("운동: 취소하면 그대로", await pg.evaluate(exq)==[])
        await pick(4, "💪 운동했어요")
        ex = await pg.evaluate(exq); log("운동: 지난 날 기록", ex==[ym+"-05"] and await pg.locator(".habit-day").nth(4).get_attribute("data-mark")=="on", str(ex))
        await pick(4, "기록 지우기")
        ex = await pg.evaluate(exq); log("운동: 기록 지우기", ex==[], str(ex))
        await pg.get_by_role("button", name="무지출", exact=True).first.click(); await pg.wait_for_timeout(300)
        # ↕️ v3.0.97 기본 예산 설정에서 ⠿를 끌어 순서 바꾸기 (교통비를 통신비 위로) → 저장하면 config/categories.order
        await pg.locator(".budget-default").click(); await pg.wait_for_timeout(500)
        saved0 = await pg.evaluate("()=>window.__store.get('ledgers/shared_household/config/categories')?.order")
        h = pg.locator("[role=dialog] .sort-handle[aria-label^='교통비']"); await h.scroll_into_view_if_needed()
        hb = await h.bounding_box(); tb = await pg.locator("[role=dialog] [data-sort-row=livingTelecom]").bounding_box()
        await pg.mouse.move(hb["x"]+hb["width"]/2, hb["y"]+hb["height"]/2); await pg.mouse.down()
        for k in range(1, 9): await pg.mouse.move(hb["x"]+hb["width"]/2, hb["y"]+hb["height"]/2 - (hb["y"]-tb["y"]+20)*k/8); await pg.wait_for_timeout(30)
        await pg.mouse.up(); await pg.wait_for_timeout(300)
        rows = await pg.evaluate("()=>[...document.querySelectorAll('[role=dialog] [data-sort-group=LIVING] > [data-sort-row]')].map(r=>r.dataset.sortRow)")
        log("끌어서 교통비 ↑ 통신비 (화면)", rows[:2]==["livingTransport","livingTelecom"], str(rows))
        saved = await pg.evaluate("()=>window.__store.get('ledgers/shared_household/config/categories')?.order")
        log("저장 전엔 그대로", saved == saved0, str(saved))
        await pg.locator("[role=dialog] button[type=submit]").last.click(); await pg.wait_for_timeout(800)
        await ok_edit(pg)
        saved = await pg.evaluate("()=>window.__store.get('ledgers/shared_household/config/categories')?.order||[]")
        log("저장하면 순서 저장", saved.index("livingTransport") < saved.index("livingTelecom"), str(saved[:6]))
        await pg.locator(".budget-default").click(); await pg.wait_for_timeout(500)
        rows = await pg.evaluate("()=>[...document.querySelectorAll('[role=dialog] [data-sort-group=LIVING] > [data-sort-row]')].map(r=>r.dataset.sortRow)")
        log("다시 열어도 바뀐 순서", rows[:2]==["livingTransport","livingTelecom"], str(rows))
        await closeall()
        await tab("analysis", "budget")
        await tab("analysis", "report")
        await pg.locator("#openYearBtn").click(); await pg.wait_for_timeout(1500)
        yc = pg.locator("button.year-cat").first
        if await yc.count():
            name = (await yc.inner_text()).split("\n")[0]
            await yc.click(); await pg.wait_for_timeout(500)
            t1 = await pg.locator("[role=dialog] h3").first.inner_text()
            await pg.click("[role=dialog] [aria-label='뒤로']"); await pg.wait_for_timeout(700)
            t2 = await pg.locator("[role=dialog] h3").first.inner_text()
            log("연간 결산 › 항목 → 올해 그 항목 내역 → ‹ 뒤로 결산", "내역" in t1 and "결산" in t2, f"{name}: {t1} -> {t2}")
        else:
            log("연간 결산 › 항목 줄", False, "year-cat 없음")
        await closeall()
        await tab("home")

        # 정기 결제 추가: 버튼 + 엔터 → 규칙 1개
        await tab("me"); await pg.click("#openRecurringBtn"); await pg.wait_for_timeout(400)
        await pg.fill("#recMemo","두번구독"); await pg.fill("#recAmount","13900")
        await pg.click("#recSubmitBtn"); await pg.press("#recAmount","Enter"); await pg.wait_for_timeout(800)
        n = await pg.evaluate("()=>[...window.__store.entries()].filter(([k,v])=>k.includes('/recurring/')&&v.memo==='두번구독').length")
        log("정기 결제 버튼 + 엔터: 규칙 1개", n==1, str(n))
        # 🔁 날짜가 지난 새 정기 결제: '이번 달 것도 지금 기록하기' (v3.0.93)
        rec_tx = lambda memo: pg.evaluate("(m)=>{const ids=[...window.__store.entries()].filter(([k,v])=>k.includes('/recurring/')&&v.memo===m).map(([k])=>k.split('/').pop()); return [...window.__store.entries()].filter(([k,v])=>k.includes('/transactions/')&&ids.includes(v.recurringId)).length}", memo)
        await pg.fill("#recMemo","바로구독"); await pg.fill("#recAmount","7000"); await pg.select_option("#recDay","1")
        pn = pg.locator("#recPostNow")
        log("날짜 지난 정기 결제: 체크칸 켜진 채", await pn.count()==1 and await pn.is_checked())
        await pg.click("#recSubmitBtn"); await pg.wait_for_timeout(1200)
        log("켜고 추가 → 이번 달 것 바로 기록", await rec_tx("바로구독")==1, str(await rec_tx("바로구독")))
        await pg.fill("#recMemo","건너뛴구독"); await pg.fill("#recAmount","8000"); await pg.select_option("#recDay","2")
        await pg.locator("#recPostNow").uncheck()
        await pg.click("#recSubmitBtn"); await pg.wait_for_timeout(1000)
        card = pg.locator(".rec-rule", has_text="건너뛴구독")
        log("끄고 추가 → 기록 없음 · '아직 기록 안 됐어요' 안내", await rec_tx("건너뛴구독")==0 and await card.locator(".rec-skipped").count()==1, await card.inner_text() if await card.count() else "")
        await card.locator(".rec-catchup").click(); await pg.wait_for_timeout(1200)
        log("지금 기록 → 기록 1건 · 안내 사라짐", await rec_tx("건너뛴구독")==1 and await card.locator(".rec-skipped").count()==0, str(await rec_tx("건너뛴구독")))
        for _ in range(4):
            if await pg.locator("[role=dialog]").count()==0: break
            await pg.keyboard.press("Escape"); await pg.wait_for_timeout(350)
        # 목표 모으기 두 번 누름 → 한 번만 (홈)
        await tab("home")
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

        # ↕️ v3.1.107 카테고리 관리: 예비비를 다른 묶음('예비비') 아래로 끌어 옮기기 · 묶음째 위아래로 (창 끝에서 저절로 스크롤)
        await tab("me"); await pg.locator("#openCategoriesBtn").click(); await pg.wait_for_timeout(500)
        if await pg.locator("#addGroupBtn").count():
            await pg.locator("#addGroupBtn").click(); await pg.wait_for_timeout(300)
            await pg.fill("#groupLabel", "예비비"); await pg.locator("[role=dialog] button[type=submit]").last.click(); await pg.wait_for_timeout(800)
            await ok_edit(pg)
        cfgq = "()=>window.__store.get('ledgers/shared_household/config/categories')||{}"
        scroller = pg.locator("[role=dialog] .overflow-y-auto")
        # 비켜준 만큼(transform)을 빼고 원래 자리 가운데 · 위
        home_y = lambda sel, part: pg.evaluate("([s,p])=>{const e=document.querySelector(s),r=e.getBoundingClientRect(),t=new DOMMatrix(getComputedStyle(e).transform).m42;return r.top-t+(p==='mid'?r.height/2:0)}", [sel, part])
        async def hold_drag(handle, edge, target_sel, part, dy):
            await scroller.evaluate("e=>e.scrollTop = 0") if edge=="bottom" else await scroller.evaluate("e=>e.scrollTop = e.scrollHeight")
            await pg.wait_for_timeout(200)
            await handle.scroll_into_view_if_needed(); hb = await handle.bounding_box(); sc = await scroller.bounding_box()
            x, y = hb["x"]+hb["width"]/2, hb["y"]+hb["height"]/2
            ey = sc["y"]+sc["height"]-6 if edge=="bottom" else sc["y"]+6
            await pg.mouse.move(x, y); await pg.mouse.down()
            for k in range(1, 11): await pg.mouse.move(x, y+(ey-y)*k/10); await pg.wait_for_timeout(30)
            await pg.wait_for_timeout(1500)  # 창 끝에서 기다리면 저절로 스크롤
            ty = await home_y(target_sel, part) + dy
            await pg.mouse.move(x, ty, steps=8); await pg.wait_for_timeout(300)
            return x
        st0 = await scroller.evaluate("e=>e.scrollTop")
        await hold_drag(pg.locator("[role=dialog] [data-cross='row:livingReserve'] .sort-handle"), "bottom", "[role=dialog] [data-cross='fixed:EXTRA']", "mid", 2)
        scrolled = await scroller.evaluate("e=>e.scrollTop")
        lit = await pg.locator("[role=dialog] [data-cross='head:EXTRA'] .ring-2").count()
        await pg.locator("[role=dialog]").screenshot(path=f"{OUT}/{tag}_cat_cross_drag.png")
        await pg.mouse.up(); await pg.wait_for_timeout(800)
        c = await pg.evaluate(cfgq)
        extra = await pg.evaluate("()=>[...document.querySelectorAll('[role=dialog] [data-sort-row=EXTRA] [data-cross^=\"row:\"]')].map(r=>r.dataset.cross.slice(4))")
        log("카테고리 관리: 예비비 → '예비비' 묶음 아래로 끌기 (끄는 동안 묶음 이름 표시)", extra==["livingReserve"] and (c.get("overrides",{}).get("livingReserve",{}).get("group")=="EXTRA") and lit==1, f"{extra} {c.get('overrides')} lit={lit}")
        log("끌다가 창 아래 끝에서 저절로 스크롤", scrolled > 0 or await scroller.evaluate("e=>e.scrollHeight<=e.clientHeight"), f"{st0}→{scrolled}")
        log("묶음을 옮기면 항목 순서도 묶음대로", c.get("order",[])[-1]=="livingReserve", str(c.get("order")))
        await hold_drag(pg.locator("[role=dialog] [data-sort-row=EXTRA] .group-handle"), "top", "[role=dialog] [data-sort-row=FOOD]", "top", -6)
        await pg.mouse.up(); await pg.wait_for_timeout(800)
        c = await pg.evaluate(cfgq)
        heads = await pg.evaluate("()=>[...document.querySelectorAll('[role=dialog] [data-cross^=\"head:\"]')].map(r=>r.dataset.cross.slice(5))")
        log("카테고리 관리: 묶음째 맨 위로 · 바로 저장", heads[0]=="EXTRA" and (c.get("groupOrder") or [None])[0]=="EXTRA" and c.get("order",[])[0]=="livingReserve", f"{heads} {c.get('groupOrder')}")
        await scroller.evaluate("e=>e.scrollTop=0"); await pg.wait_for_timeout(200)
        await pg.locator("[role=dialog]").screenshot(path=f"{OUT}/{tag}_cat_group_moved.png")
        await closeall(); await tab("home"); await pg.locator(".budget-default").click(); await pg.wait_for_timeout(500)
        bg = await pg.evaluate("()=>[...document.querySelectorAll('[role=dialog] [data-sort-group]')].map(r=>r.dataset.sortGroup)")
        log("예산 설정도 같은 묶음 순서", bg[:1]==["EXTRA"], str(bg))
        await closeall()
        # 고치기 창의 '어느 묶음'에서 원래 묶음으로 돌려놓으면 overrides에서 빠져요
        await tab("me"); await pg.locator("#openCategoriesBtn").click(); await pg.wait_for_timeout(500)
        await pg.locator("[role=dialog] [data-cross='row:livingReserve'] .cat-edit").click(); await pg.wait_for_timeout(300)
        await pg.locator("[role=dialog] form button", has_text="생활").first.click(); await pg.locator("[role=dialog] button[type=submit]").last.click(); await pg.wait_for_timeout(800)
        await ok_edit(pg)
        c = await pg.evaluate(cfgq)
        log("고치기로 생활 묶음에 돌려놓기 (묶음 순서는 그대로)", "livingReserve" not in c.get("overrides",{}) and (c.get("groupOrder") or [None])[0]=="EXTRA", f"{c.get('overrides')} {c.get('groupOrder')}")
        await closeall()
        await tab("home")

        # 6. 지난 달: 비트코인은 이번 달부터
        await pg.get_by_role("button", name="이전 달").first.click(); await pg.wait_for_timeout(1200)
        body = await pg.locator("body").inner_text()
        log("지난 달 목표 안내", "부터 모으고 있어요" in body or "저축 목표가 없었어요" in body)
        g = pg.get_by_text("부터 모으고 있어요").first
        if await g.count(): await g.scroll_into_view_if_needed(); await pg.screenshot(path=f"{OUT}/{tag}_prev_goals.png")
        log("페이지 에러 없음", not errs, "; ".join(errs)[:200])
        await b.close()

async def update_dot():
    """새 버전: 창이 열려 있으면 빨간 점만 → 닫고 다시 보면 자동 업데이트(새로고침) → 같은 버전으로 또 새로고침하지 않음"""
    async with async_playwright() as p:
        b = await p.chromium.launch(**LAUNCH)
        pg = await (await b.new_context(viewport={"width":390,"height":844}, device_scale_factor=2)).new_page()
        await pg.goto(URL); await pg.wait_for_timeout(1500)
        log("평소엔 빨간 점 없음", await pg.locator(".update-dot").count()==0)
        await pg.route("**/version.json*", lambda r: r.fulfill(status=200, content_type="application/json", body='{"version":"v9.9.99","builtAt":9999999999999}'))
        # 나 탭(설정 화면)을 열고, 창(검색)을 하나 띄워둬요 → 창이 열려 있으면 새로고침 안 해요
        await pg.locator("[data-tab=me]").click(); await pg.wait_for_timeout(400)
        await pg.locator("[data-quick=search]").click(); await pg.wait_for_timeout(600)
        await pg.evaluate("window.__mark = 1; document.dispatchEvent(new Event('visibilitychange'))"); await pg.wait_for_timeout(1200)
        log("창이 열려 있으면 새로고침 안 하고 빨간 점만", await pg.evaluate("window.__mark")==1 and await pg.locator(".update-dot").count()==1)
        log("'새 버전이 나왔어요' 알림", await pg.get_by_text("새 버전(v9.9.99)이 나왔어요").count() > 0)
        btn = pg.get_by_text("지금 업데이트")
        log("설정에 업데이트 버튼", await btn.count()==1)
        for _ in range(3):
            if await pg.locator("[role=dialog]").count()==0: break
            await pg.keyboard.press("Escape"); await pg.wait_for_timeout(400)
        await pg.locator(".update-dot").locator("..").screenshot(path=f"{OUT}/update_dot.png")
        # 새로고침 전에 '업데이트 중이에요'가 떴는지 새로고침 뒤에도 알 수 있게 적어둬요
        await pg.evaluate("""new MutationObserver(() => { if (document.body.innerText.includes('업데이트 중이에요')) sessionStorage.setItem('sawUpdating', '1'); })
          .observe(document.body, { childList: true, subtree: true })""")
        await pg.evaluate("document.dispatchEvent(new Event('visibilitychange'))"); await pg.wait_for_timeout(3500)
        log("새 버전을 받는 동안 '업데이트 중이에요'", await pg.evaluate("sessionStorage.getItem('sawUpdating')")=="1")
        reloaded = await pg.evaluate("window.__mark") is None
        log("창을 닫고 다시 보면 자동 업데이트(새로고침)", reloaded)
        await pg.evaluate("window.__mark2 = 1"); await pg.wait_for_timeout(2500)
        log("같은 버전으로 또 새로고침하지 않음 (빨간 점만)", await pg.evaluate("window.__mark2")==1 and await pg.locator(".update-dot").count()==1)
        # 진짜로 새 버전이 열렸다고 치고: '자동 업데이트됐어요'
        await pg.unroute("**/version.json*")
        ver = await pg.evaluate("fetch('./version.json',{cache:'no-store'}).then(r=>r.json()).then(v=>v.version)")
        await pg.evaluate(f"sessionStorage.setItem('buja_justUpdated', JSON.stringify({{to:'{ver}', auto:true}}))")
        await pg.reload(); await pg.wait_for_timeout(2000)
        log("업데이트 뒤 '자동 업데이트됐어요' 알림", await pg.get_by_text("자동 업데이트됐어요").count() > 0, ver)
        await b.close()

if __name__ == "__main__":
    asyncio.run(update_dot())
    for w in (390, 360, 320): asyncio.run(main(w))
    print("ALL OK" if ok_all else "SOME FAILED")
