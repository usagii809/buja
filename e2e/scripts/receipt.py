import asyncio, base64, json, os
from playwright.async_api import async_playwright
# 📷 영수증으로 채우기 (v3.8.207) · 서버는 안 부르고 window.__receiptReply로 답해요
URL = os.environ.get("BUJA_URL", "http://localhost:4173/")
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out"); os.makedirs(OUT, exist_ok=True)
LAUNCH = {"args": ["--no-sandbox"], **({"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {})}
bad = []
def log(name, ok, info=""):
    print("✅" if ok else "❌", name, info, flush=True)
    if not ok: bad.append(name)
SEED = """()=>{const S=window.__store,B='ledgers/shared_household/';S.set(B+'profiles/u1',{name:'태형'});S.set(B+'profiles/u2',{name:'경은'});
const c=(name,owner,kind)=>({name,owner,kind,fee:0,feeMonth:0,feeDay:0,monthlyGoal:0,yearlyGoal:0,createdAt:1});
S.set(B+'cards/k1',c('신한 Discount Plan+','태형','shinhan-discount-plan-plus'));S.set(B+'cards/k2',c('삼성 THE 1','태형','samsung-the1'));S.set(B+'cards/k3',c('& MILEAGE PLATINUM','경은','samsung-mileage-platinum'));window.__fire();}"""
SAVED = "()=>[...window.__store.entries()].filter(([k,v])=>k.includes('/transactions/')&&v.memo==='점검횟집').map(([k,v])=>v)"
async def run(p, w, scheme):
    tag = f"{w}-{scheme}"; b = await p.chromium.launch(**LAUNCH)
    ctx = await b.new_context(viewport={"width": w, "height": 844}, device_scale_factor=2, color_scheme=scheme, timezone_id="Asia/Seoul", locale="ko-KR")
    pg = await ctx.new_page(); pg.set_default_timeout(6000); pg.on("pageerror", lambda e: log(f"[{tag}] 페이지 오류", False, str(e)[:120]))
    out = []; pg.on("request", lambda r: out.append(r.url) if "workers.dev" in r.url or "anthropic" in r.url else None)
    await pg.goto(URL); await pg.wait_for_timeout(1800); await pg.evaluate(SEED); await pg.wait_for_timeout(400)
    dlg, al, toast = pg.locator("[role=dialog]"), pg.locator("[role=alertdialog]"), pg.locator(".toast-msg")
    today = await pg.evaluate("()=>{const d=new Date(),p=n=>String(n).padStart(2,'0');return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())}")
    # 큰 사진 (3000×4000) 만들기: 줄여서 보내는지 봐요
    photo = base64.b64decode((await pg.evaluate("()=>{const c=document.createElement('canvas');c.width=3000;c.height=4000;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,3000,4000);x.fillStyle='#000';x.font='200px sans-serif';x.fillText('점검횟집 28,000',200,900);return c.toDataURL('image/jpeg',.9)}")).split(",")[1])
    def reply(**o): return {"readable": True, "canceled": False, "date": today, "place": "점검횟집", "items": "활어모듬회(중) 포장", "total": 28000, "category": "foodDining", "issuer": "삼성", **o}
    async def shoot(r, wait=900):
        await pg.evaluate("r=>{window.__receiptReply=r}", r)
        await pg.locator(".receipt-input").set_input_files({"name": "r.jpg", "mimeType": "image/jpeg", "buffer": photo}); await pg.wait_for_timeout(wait)
    async def add(): await pg.locator(".tab-add").click(); await pg.wait_for_timeout(450)
    async def vals(): return [await pg.input_value(i) for i in ("#expenseMemo", "#expenseItems", "#expenseAmount", "#expenseDate")]
    async def card(): return await pg.evaluate("()=>document.querySelector('.card-picker [aria-checked=true]')?.dataset.card||''")
    blue = lambda sel: pg.evaluate("s=>[...document.querySelectorAll(s)].filter(e=>e.className.includes('bg-toss-blue ')).map(e=>e.textContent)", sel)

    await pg.locator("[data-tab=list]").click(); await add()
    await dlg.get_by_role("button", name="공동", exact=True).click()
    await pg.screenshot(path=os.path.join(OUT, f"{tag}_receipt_button.png"))
    await pg.evaluate("()=>{window.__receiptDelay=1500}"); await shoot(reply(), 700)
    log(f"[{tag}] 읽는 중 표시 · 다시 못 누름", await pg.locator(".receipt-btn").is_disabled() and "읽는 중" in await pg.locator(".receipt-btn").inner_text())
    await pg.wait_for_timeout(1500); await pg.evaluate("()=>{window.__receiptDelay=100}")
    v = await vals(); log(f"[{tag}] 칸을 채움", v == ["점검횟집", "활어모듬회(중) 포장", "28,000", today], str(v))
    log(f"[{tag}] 항목 · 카드 · 공동은 나로", await blue("[data-cat]") == ["외식·배달"] and await card() == "k2" and "태형" in await blue("form button"), f"{await blue('form button')} {await card()}")
    log(f"[{tag}] 저절로 저장하지 않음", not await pg.evaluate(SAVED))
    size = await pg.evaluate("()=>window.__receipts[0].size"); log(f"[{tag}] 사진을 줄여서 보냄", 0 < size < 1_500_000, str(size))
    await pg.screenshot(path=os.path.join(OUT, f"{tag}_receipt_filled.png"))
    # 이미 적은 내용이 있으면 물어보기
    await shoot(reply(total=35000)); t = await al.inner_text() if await al.count() else ""
    log(f"[{tag}] 바뀌는 것만 물어봄", "28,000원 → 35,000원" in t and "사용처" not in t, t.replace("\n", " / "))
    await pg.screenshot(path=os.path.join(OUT, f"{tag}_receipt_ask.png"))
    await al.get_by_role("button", name="취소").click(); await pg.wait_for_timeout(300); log(f"[{tag}] 취소하면 그대로", (await vals())[2] == "28,000")
    await shoot(reply(total=35000)); await al.get_by_role("button", name="바꾸기").click(); await pg.wait_for_timeout(300); log(f"[{tag}] 바꾸기", (await vals())[2] == "35,000")
    await shoot(reply(total=35000)); log(f"[{tag}] 똑같으면 안 물어봄", await al.count() == 0)
    # 못 읽음 · 취소 영수증 · 서버 오류
    for name, r, want in (("금액을 못 읽음", reply(total=0), "금액을 못 읽었어요"), ("취소된 영수증", reply(canceled=True), "취소된 영수증"), ("한도", {"error": "credit"}, "한도를 다 썼어요"), ("모르는 오류", {"error": "??"}, "잠시 뒤")):
        await shoot(r); m = await toast.last.inner_text(); log(f"[{tag}] {name}: 알려주고 그대로", want in m and (await vals())[2] == "35,000", m)
    await pg.locator("button[type=submit][form=expenseForm]").click(); await pg.wait_for_timeout(700)
    s = await pg.evaluate(SAVED); log(f"[{tag}] 눌러야 저장 · 한 건", len(s) == 1 and [s[0].get(k) for k in ("amount", "date", "category", "spender", "card", "items")] == [35000, today, "foodDining", "태형", "k2", "활어모듬회(중) 포장"], json.dumps(s, ensure_ascii=False))
    log(f"[{tag}] 사진은 저장 안 함", "data:image" not in json.dumps(s))
    # 읽는 중에 창을 닫으면 끝 (다시 연 창에 안 채워져요)
    await add(); await pg.evaluate("()=>{window.__receiptDelay=1500}"); await shoot(reply(), 300); await pg.keyboard.press("Escape"); await pg.wait_for_timeout(450); await add(); await pg.wait_for_timeout(1700)
    log(f"[{tag}] 읽다가 닫으면 새 창엔 안 채움", (await vals())[0] == "")
    # 켜둔 스위치 · 고른 카드가 영수증 금액을 바꾸지 않게
    await pg.evaluate("()=>{window.__receiptDelay=100}"); await pg.fill("#expenseAmount", "50000"); await dlg.get_by_role("button", name="태형", exact=True).click(); await pg.locator(".company-switch").click(); await pg.locator(".support-switch").click()
    await pg.locator("[data-card=k1]").click(); await shoot(reply(place="점검횟집2")); t = await al.inner_text() if await al.count() else ""
    log(f"[{tag}] 자기계발비 · 카드가 바뀌는 것도 물어봄", "구분 자기계발비 → 없음" in t and "신한 Discount" in t, t.replace("\n", " / "))
    await al.get_by_role("button", name="바꾸기").click(); await pg.wait_for_timeout(300); await pg.locator("button[type=submit][form=expenseForm]").click(); await pg.wait_for_timeout(700)
    s = await pg.evaluate(SAVED.replace("점검횟집", "점검횟집2")); log(f"[{tag}] 영수증 금액 그대로 저장", len(s) == 1 and s[0]["amount"] == 28000 and not s[0].get("fullPrice") and not s[0]["company"], json.dumps(s, ensure_ascii=False))
    # 빈 창에서 회사를 켜고 찍으면 회사 돈 그대로 · 켰다가 공동으로 바꾼 건 안 살아나요
    for name, extra, want in (("회사를 켜고 찍으면 회사 돈", False, True), ("공동으로 바꿨으면 회사가 안 살아남", True, False)):
        await add(); await dlg.get_by_role("button", name="태형", exact=True).click(); await pg.locator(".company-switch").click()
        if extra: await dlg.get_by_role("button", name="공동", exact=True).click()
        await shoot(reply()); on = await pg.locator(".company-switch").get_attribute("aria-checked"); log(f"[{tag}] {name}", on == str(want).lower() and await al.count() == 0, on)
        await pg.keyboard.press("Escape"); await pg.wait_for_timeout(450)
    await add()
    # 환불 탭 · 고치는 창엔 없음
    await dlg.get_by_role("button", name="환불 기록", exact=True).click(); await pg.wait_for_timeout(200); log(f"[{tag}] 환불 탭엔 없음", await pg.locator(".receipt-btn").count() == 0)
    await pg.keyboard.press("Escape"); await pg.wait_for_timeout(450); await pg.locator(".tx-row", has_text="점검횟집").first.click(); await pg.wait_for_timeout(450); log(f"[{tag}] 고치는 창엔 없음", await pg.locator(".receipt-btn").count() == 0)
    log(f"[{tag}] 진짜 서버를 안 부름", not out, str(out)); await b.close()
async def main():
    async with async_playwright() as p:
        for w, s in ((390, "light"), (320, "dark")): await run(p, w, s)
    print("ALL OK" if not bad else f"❌ {len(bad)}개"); raise SystemExit(1 if bad else 0)
asyncio.run(main())
