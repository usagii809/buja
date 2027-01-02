import asyncio, os, sys
from playwright.async_api import async_playwright
# 🏢 회사 지원(통신비) · 회사에서 받을 돈 (v3.7.202 · 시계 2027-01-08 → 2027-02-11): 정기 결제에 전체 요금 + 회사 지원 → 내 부담만 지출 · 카드 실적은 전체 요금 · 고치기 · 비우기 · 받음
URL = os.environ.get("BUJA_URL", "http://localhost:4173/")
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
os.makedirs(OUT, exist_ok=True)
LAUNCH = {"args": ["--no-sandbox"], **({"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {})}
results = []
def log(name, ok, info=""):
    results.append(ok); print(("✅" if ok else "❌"), name, "" if ok else info, flush=True)
SEED = """(extra)=>{const S=window.__store,B='ledgers/shared_household/';
for(const k of [...S.keys()]) if(/\\/(transactions|months|recurring|inflows|cards)\\//.test(k)) S.delete(k);
S.set(B+'profiles/u1',{name:'태형'});S.set(B+'profiles/u2',{name:'경은'});
S.set(B+'config/defaultBudget',{income:3000000,fixedLoan:1500000,fixedMaintenance:300000,foodDining:300000,foodIngredients:500000,v29:true});
S.set(B+'cards/c1',{name:'점검 카드',owner:'태형',fee:0,feeMonth:0,feeDay:0,monthlyGoal:300000,yearlyGoal:0,createdAt:1});
for(const [k,v] of Object.entries(extra)) S.set(B+k,v); window.__fire();}"""
def T(date, cat, amount, memo, **m):
    return {"date": date, "yearMonth": date[:7], "category": cat, "amount": amount, "memo": memo, "spender": "태형", "createdBy": "u1", "createdAt": 1, **m}

async def run(width, scheme):
    async with async_playwright() as p:
        b = await p.chromium.launch(**LAUNCH)
        t = f"[{width}-{scheme}]"; errs = []
        async def start(now, docs):
            ctx = await b.new_context(viewport={"width": width, "height": 932}, device_scale_factor=2, color_scheme=scheme, timezone_id="Asia/Seoul", locale="ko-KR")
            pg = await ctx.new_page(); pg.set_default_timeout(6000); pg.on("pageerror", lambda e: errs.append(str(e)))
            await pg.clock.install(time=now); await pg.goto(URL); await pg.wait_for_timeout(1500)
            await pg.evaluate(SEED, docs); await pg.wait_for_timeout(600)
            return pg
        get = lambda pg, k: pg.evaluate("(k)=>window.__store.get('ledgers/shared_household/'+k)", k)
        async def shot(pg, n): await pg.screenshot(path=os.path.join(OUT, f"{width}-{scheme}_company_{n}.png"))
        async def ok(pg, text, label="수정하기"):
            a = pg.locator("[role=alertdialog]"); await a.wait_for(); s = await a.inner_text()
            log(f"{t} 확인 창 '{text}'", text in s.replace("\n", " "), s); await a.locator("button", has_text=label).click(); await pg.wait_for_timeout(800)
        try:
            pg = await start("2027-01-07T10:00:00+09:00", {
                "recurring/r1": {"memo": "점검 통신", "amount": 27500, "day": 8, "category": "livingTelecom", "spender": "태형", "card": "c1", "postedMonths": [], "createdAt": 1},
                "transactions/m1": T("2027-01-05", "foodDining", 15000, "점검 야식", company=True),
                "transactions/b1": T("2027-01-06", "livingOther", 30000, "점검 서점", fullPrice=100000)})
            dlg = pg.locator("[role=dialog]"); home = pg.locator("[data-pane=cur] .company-due")
            log(f"{t} 홈 줄: 회사 돈 + 자기계발비", "1월분 85,000원" in await home.inner_text(), await home.inner_text())
            log(f"{t} 자기계발비 한도 그대로", "70,000원 / 10만원" in (await pg.locator("[data-pane=cur] .support-limit").inner_text()).replace("\n", " "))
            await pg.locator("[data-tab=me]").click(); await pg.wait_for_timeout(500)
            await pg.get_by_role("button", name="정기 결제").first.click(); await pg.wait_for_timeout(600)
            await dlg.locator(".rec-rule button").first.click(); await pg.wait_for_timeout(600)
            await pg.fill("#recAmount", "97480"); await pg.fill("#recHelp", "70000"); await pg.wait_for_timeout(300)
            s = await dlg.locator(".rec-share").inner_text()
            log(f"{t} 내 부담 27,480 · 회사 70,000", "27,480원" in s and "70,000원" in s, s)
            await pg.locator("#recHelp").scroll_into_view_if_needed(); await shot(pg, "form")
            await pg.locator("#recSubmitBtn").click(); await ok(pg, "회사 지원 없음 → 70,000원")
            r = await get(pg, "recurring/r1")
            log(f"{t} 저장: 내 부담 · 회사 몫 따로", r["amount"] == 27480 and r["companyPaid"] == 70000 and r["card"] == "c1" and r["day"] == 8, str(r))
            s = await dlg.locator(".rec-rule").first.inner_text()
            log(f"{t} 목록 줄", "27,480원" in s and "요금 97,480원" in s, s); await shot(pg, "list")
            # 다시 열면 전체 요금이 나오고, 그대로 저장하면 아무것도 안 물어봐요
            await dlg.locator(".rec-rule button").first.click(); await pg.wait_for_timeout(500)
            log(f"{t} 고칠 때 전체 요금", await pg.input_value("#recAmount") == "97,480" and await pg.input_value("#recHelp") == "70,000")
            await pg.locator("#recSubmitBtn").click(); await pg.wait_for_timeout(700)
            r2 = await get(pg, "recurring/r1")
            log(f"{t} 그대로 저장해도 또 안 빼요", r2["amount"] == 27480 and r2["companyPaid"] == 70000 and await pg.locator("[role=alertdialog]").count() == 0, str(r2))

            await pg.keyboard.press("Escape"); await pg.wait_for_timeout(500); await pg.locator("[data-tab=list]").click(); await pg.wait_for_timeout(600)
            s = await pg.locator("[data-pane=cur] .list-total").inner_text()
            log(f"{t} 아직 안 나간 정기 결제의 회사 몫도 전체 지출에", "2,012,480원" in s, s)  # 180만 + 27,480 + 3만 + 회사 1.5만 + 7만 + 7만

            # 1/8: 저절로 기록 → 지출 · 카드 · 받을 돈
            rule = {**r2, "postedMonths": []}
            pg = await start("2027-01-08T10:00:00+09:00", {"transactions/m1": T("2027-01-05", "foodDining", 15000, "점검 야식", company=True), "recurring/r1": rule})
            dlg = pg.locator("[role=dialog]"); home = pg.locator("[data-pane=cur] .company-due")
            await pg.wait_for_timeout(2500); k = "transactions/rec_r1_2027-01"; x = await get(pg, k)
            log(f"{t} 자동 기록", bool(x) and x["amount"] == 27480 and x["companyPaid"] == 70000 and x["card"] == "c1", str(x))
            s = (await pg.locator("[data-pane=cur]").inner_text()).replace("\n", " ")
            log(f"{t} 카드 실적은 전체 요금", "97,480원" in s and "202,520원 남음" in s, s[:900])
            log(f"{t} 홈 줄에 통신비까지", "1월분 85,000원" in await home.inner_text(), await home.inner_text())
            log(f"{t} 홈 줄이 칸을 안 넘어요", await home.evaluate("e=>[...e.children].every(c=>c.getBoundingClientRect().right<=e.getBoundingClientRect().right-8)"))
            await home.scroll_into_view_if_needed(); await shot(pg, "home")
            await home.click(); await pg.wait_for_timeout(600); s = (await dlg.inner_text()).replace("\n", " ")
            log(f"{t} 창: 항목별 · 이번 달은 받음 버튼 없음", "회사 돈 15,000원" in s and "회사 지원 70,000원" in s and "2월 10일쯤" in s and await dlg.locator(".company-got").count() == 0, s)
            await dlg.locator("[data-part=help]").click(); await pg.wait_for_timeout(500); s = (await dlg.last.inner_text()).replace("\n", " ")
            log(f"{t} 회사 지원 내역", "70,000원" in s and "내 부담 27,480원" in s, s); await shot(pg, "help")
            await pg.keyboard.press("Escape"); await pg.wait_for_timeout(400); await pg.keyboard.press("Escape"); await pg.wait_for_timeout(500)
            # 내역: 내 부담 · 요금 / 회사 돈 필터
            await pg.locator("[data-tab=list]").click(); await pg.wait_for_timeout(600)
            row = pg.locator("[data-pane=cur] .tx-row", has_text="점검 통신"); s = (await row.inner_text()).replace("\n", " ")
            log(f"{t} 내역 줄", "-27,480원" in s and "요금 97,480원" in s, s); await shot(pg, "row")
            s = await pg.locator("[data-pane=cur] .list-total").inner_text()
            log(f"{t} 전체 지출 = 고정 180만 + 내 부담 + 회사 돈 + 회사 지원", "1,912,480원" in s, s)
            await pg.locator("[data-pane=cur] .filter-chip", has_text="회사 돈").click(); await pg.wait_for_timeout(300)
            log(f"{t} 회사 돈 필터 머리", await pg.locator(".list-help").inner_text() == "1건 · 회사 지원 70,000원", await pg.locator("[data-pane=cur]").inner_text())
            await pg.locator("[data-pane=cur] .filter-chip", has_text="회사 돈").click()
            await pg.locator("[data-pane=cur] .list-total").click(); await pg.wait_for_timeout(600)
            s = (await dlg.inner_text()).replace("\n", " "); log(f"{t} 전체 지출 도넛에 회사 지원", "회사 지원" in s and "1,912,480원" in s, s); await shot(pg, "total")
            await pg.keyboard.press("Escape"); await pg.wait_for_timeout(500)
            # 그 달 기록 고치기: 요금이 달라졌을 때 · 회사가 덜 줬을 때 · 비우기
            await row.click(); await pg.wait_for_timeout(600)
            log(f"{t} 고칠 때 전체 요금 · 회사 지원", await pg.input_value("#expenseAmount") == "97,480" and await pg.input_value("#expenseHelp") == "70,000")
            await pg.fill("#expenseHelp", "49990"); await pg.wait_for_timeout(200); await pg.locator("#expenseHelp").scroll_into_view_if_needed(); await shot(pg, "edit")
            await pg.locator("button[form=expenseForm]").click(); await ok(pg, "회사 지원 70,000원 → 49,990원"); x = await get(pg, k)
            log(f"{t} 회사가 덜 주면 내 부담이 늘어요", x["amount"] == 47490 and x["companyPaid"] == 49990 and x["auto"] and x["recurringId"] == "r1" and x["card"] == "c1", str(x))
            await row.click(); await pg.wait_for_timeout(500); await pg.fill("#expenseAmount", "40000"); await pg.locator("button[form=expenseForm]").click(); await ok(pg, "금액 97,480원 → 40,000원"); x = await get(pg, k)
            log(f"{t} 요금이 지원보다 작으면 0원", x["amount"] == 0 and x["companyPaid"] == 40000, str(x))
            s = (await row.inner_text()).replace("\n", " "); log(f"{t} 0원 줄", "요금 40,000원" in s and "-0원" not in s, s); await shot(pg, "zero")
            await row.click(); await pg.wait_for_timeout(500)
            log(f"{t} 0원이면 환불 버튼 없음", await dlg.locator(".refund-btn").count() == 0)
            await pg.fill("#expenseHelp", "0"); await pg.locator("button[form=expenseForm]").click(); await ok(pg, "회사 지원 40,000원 → 없음"); x = await get(pg, k)
            log(f"{t} 비우면 전부 내 부담", x["amount"] == 40000 and "companyPaid" not in x, str(x))

            # 누가를 공동으로 바꾸면 규칙도 이번 달 기록도 전부 내 부담
            pg = await start("2027-01-09T10:00:00+09:00", {"recurring/r1": {**rule, "postedMonths": ["2027-01"]}, k: T("2027-01-08", "livingTelecom", 27480, "점검 통신", companyPaid=70000, auto=True, recurringId="r1", card="c1")})
            dlg = pg.locator("[role=dialog]"); await pg.locator("[data-tab=me]").click(); await pg.wait_for_timeout(500)
            await pg.get_by_role("button", name="정기 결제").first.click(); await pg.wait_for_timeout(600); await dlg.locator(".rec-rule button").first.click(); await pg.wait_for_timeout(500)
            await dlg.locator("form select").nth(2).select_option("공동"); await pg.wait_for_timeout(200)
            log(f"{t} 공동이면 회사 지원 칸 없음", await pg.locator("#recHelp").count() == 0)
            await pg.locator("#recSubmitBtn").click(); await ok(pg, "회사 지원 70,000원 → 없음"); r, x = await get(pg, "recurring/r1"), await get(pg, k)
            log(f"{t} 규칙 · 이번 달 기록이 같아요", all(d["amount"] == 97480 and "companyPaid" not in d and d["spender"] == "공동" for d in (r, x)), f"{r} {x}")

            # 2월: 1월분 받음 · 취소
            jan = {"transactions/p1": T("2027-01-08", "livingTelecom", 27480, "점검 통신", companyPaid=70000, auto=True, recurringId="r1", card="c1"), "transactions/m1": T("2027-01-05", "foodDining", 15000, "점검 야식", company=True),
                   "transactions/p2": T("2027-02-08", "livingTelecom", 27480, "점검 통신", companyPaid=70000, auto=True, recurringId="r1", card="c1")}
            pg = await start("2027-02-11T10:00:00+09:00", jan); dlg = pg.locator("[role=dialog]"); home = pg.locator("[data-pane=cur] .company-due")
            log(f"{t} 2월: 안 받은 1월분이 먼저", "1월분 85,000원" in await home.inner_text(), await home.inner_text())
            income = lambda: pg.evaluate("()=>document.querySelector('[data-pane=cur]').innerText.match(/예상 저축액\\s*([\\d,-]+원)/)?.[1]")
            was = await income(); await home.click(); await pg.wait_for_timeout(500); await shot(pg, "feb")
            await dlg.locator("[data-company='2027-01'] .company-got").click(); await pg.wait_for_timeout(500)
            s = await dlg.locator("[data-company='2027-01']").inner_text(); pf = await get(pg, "profiles/u1")
            log(f"{t} 받음 표시 · 계정에 저장", "2월 11일 받음 ✓" in s and pf["prefs"]["companyGot"]["2027-01"] == "2027-02-11", s); await shot(pg, "got")
            await pg.keyboard.press("Escape"); await pg.wait_for_timeout(500)
            log(f"{t} 받으면 홈은 2월분 · 저축액은 그대로", "2월분 70,000원" in await home.inner_text() and was and await income() == was, f"{await home.inner_text()} {was}")
            await home.click(); await pg.wait_for_timeout(500); await dlg.locator("[data-company='2027-01'] .company-got").click(); await ok(pg, "받은 기록을 지울까요?", "지우기")
            await pg.keyboard.press("Escape"); await pg.wait_for_timeout(500)
            log(f"{t} 받음 취소", "1월분 85,000원" in await home.inner_text(), await home.inner_text())
            w = await pg.evaluate("document.documentElement.scrollWidth - window.innerWidth")
            await pg.evaluate("()=>{window.__store.set('ledgers/shared_household/profiles/u1',{name:'경은'});window.__fire();}"); await pg.wait_for_timeout(500)
            log(f"{t} 경은 폰 홈엔 없음", await home.count() == 0)
            log(f"{t} 가로 넘침 없음 · 오류 없음", w <= 0 and not errs, " | ".join(errs))
        except Exception as e:
            await shot(pg, "fail"); log(f"{t} 멈춤", False, str(e)[:600])
        await b.close()

async def main():
    await run(430, "light"); await run(390, "dark"); await run(320, "light")
    print(f"\n{sum(results)}/{len(results)}"); sys.exit(0 if all(results) else 1)
asyncio.run(main())
