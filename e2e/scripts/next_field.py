import asyncio, os, sys
from playwright.async_api import async_playwright
# ⌨️ 창 안의 칸을 적고 키보드의 ✓를 누르면 다음 칸으로 내려가는지 (v3.2.183 · src/ui/reveal.ts nextOnKeyboardDone)
# ✓ = 화면을 안 건드리고 칸을 벗어남. 맨 위로 올려 둔 채 벗어나서, 다음 칸이 다 보이고 화면 위쪽에 왔는지 봐요 (예산은 필요한 만큼만)
# 추천 버튼(쿠팡이츠 · 곽티슈)을 눌렀을 때 · 빈 '(선택)' 칸도 (v3.2.184)
URL = os.environ.get("BUJA_URL", "http://localhost:4173/")
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
os.makedirs(OUT, exist_ok=True)
LAUNCH = {"args": ["--no-sandbox"], **({"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {})}
failed = []; total = 0
def log(name, ok, info=""):
    global total; total += 1
    if not ok: failed.append(name)
    print(("✅" if ok else "❌"), name, "" if ok and not os.environ.get("VERBOSE") else info, flush=True)

INIT = """(()=>{const vv=new EventTarget();vv.scale=1;vv.offsetTop=0;vv.offsetLeft=0;vv.kb=0;
Object.defineProperty(vv,'height',{get:()=>innerHeight-vv.kb});Object.defineProperty(vv,'width',{get:()=>innerWidth});
Object.defineProperty(window,'visualViewport',{value:vv,configurable:true});
window.__kb=(h)=>{vv.kb=h;vv.dispatchEvent(new Event('resize'));};
window.__s=()=>[...document.querySelectorAll('[data-scroller]')].at(-1);
window.__st=()=>{const s=__s();return{at:Math.round(s.scrollTop),end:s.scrollHeight-s.clientHeight,room:s.style.getPropertyValue('--room')}};
window.__in=(q)=>{const e=document.querySelector(q);const x=e.closest('[data-field]')||e;const r=x.getBoundingClientRect(),b=__s().getBoundingClientRect();const o=x.closest('[data-field=box]')||e.labels?.[0]||x;return{above:Math.round(b.top-r.top),over:Math.round(r.bottom-b.bottom),head:Math.round(o.getBoundingClientRect().top-b.top)}};
})();"""

async def run(w, h, scheme="light"):
    async with async_playwright() as p:
        b = await p.chromium.launch(**LAUNCH)
        ctx = await b.new_context(viewport={"width": w, "height": h}, device_scale_factor=2, color_scheme=scheme, has_touch=True, is_mobile=True)
        pg = await ctx.new_page(); pg.set_default_timeout(5000)
        await pg.add_init_script(INIT)
        errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        T = f"[{w}x{h}]"; KB = 291 if h > 700 else 253
        await pg.goto(URL); await pg.wait_for_timeout(1800)
        dlg = pg.locator("[role=dialog]"); wait = pg.wait_for_timeout
        async def close():
            await pg.evaluate("__kb(0)")
            for _ in range(6):
                if await dlg.count() == 0: return
                await pg.keyboard.press("Escape"); await wait(330)
        async def new(tab=None):
            await close(); await pg.get_by_role("button", name="지출 기록").click(); await wait(450)
            if tab: await dlg.locator("[data-seg]", has_text=tab).click(); await wait(350)
        async def tab(n): await close(); await pg.locator(f"[data-tab={n}]").click(); await wait(350)
        async def done(q, top=True, touch=False):
            """칸을 잡고(키보드 올라옴) → 맨 위로 올려 두고 → ✓"""
            await pg.locator(q).focus(); await pg.evaluate("(h)=>__kb(h)", KB); await wait(350)
            if top: await pg.evaluate("__s().scrollTop=0"); await wait(100)
            if touch: await pg.touchscreen.tap(*await pg.evaluate("()=>{const r=__s().getBoundingClientRect();return[r.left+4,r.top+4]}"))
            a = await pg.evaluate("__st()")
            await pg.evaluate("document.activeElement.blur()"); await wait(60); await pg.evaluate("__kb(0)"); await wait(900)
            return a, await pg.evaluate("__st()")
        async def to(name, q, target, head=None, pick=None):
            """target = 다음 칸 · 'end' = 맨 아래 · None = 그대로 · head = 맨 위에 올 칸 (다르면) · pick = ✓ 대신 누를 추천 버튼"""
            if pick:
                await pg.locator(q).focus(); await pg.evaluate("(h)=>__kb(h)", KB); await wait(350)
                await pg.locator(pick).first.evaluate("e=>e.scrollIntoView({block:'center'})"); await wait(100); a = await pg.evaluate("__st()")
                r = await pg.locator(pick).first.bounding_box(); await pg.touchscreen.tap(r["x"] + 15, r["y"] + r["height"] / 2)
                await wait(60); down = await pg.evaluate("document.activeElement.tagName") == "BODY"; await pg.evaluate("__kb(0)"); await wait(900); c = await pg.evaluate("__st()")
                log(f"{T} {name} · 키보드 내려감", down)
            else: a, c = await done(q)
            v = None
            if target is None: ok = abs(c["at"] - a["at"]) <= 1
            elif target == "end": ok = c["end"] - c["at"] <= 2
            else:
                v = await pg.evaluate("(q)=>__in(q)", target)
                moved = c["at"] - a["at"]
                seen = v["above"] <= 0 and v["over"] <= 0
                if name.startswith("예산") or target == "[data-done]": ok = seen and (moved <= 1 or v["over"] >= -14)  # 필요한 만큼만
                else:  # 화면 위쪽(여백 12px) · 더 내려갈 곳이 없으면 맨 아래. 작은 화면은 '선택' 칸을 못 넣고 다음 칸부터
                    tops = [v["head"]] + ([(await pg.evaluate("(q)=>__in(q)", head))["head"]] if head else [])
                    if head and h >= 667: tops = tops[1:]
                    ok = seen and (any(10 <= t <= 14 for t in tops) or c["end"] - c["at"] <= 2)
                    v = {**v, "tops": tops}
            log(f"{T} {name}", ok and not c["room"], f"{a} → {c} · {v}")
        async def shot(n): await pg.screenshot(path=os.path.join(OUT, f"{w}_next_{n}.png"))
        try:
            # ── 지출 ──
            await pg.evaluate("""()=>{const S=window.__store,B='ledgers/shared_household/',d=new Date(),p=n=>String(n).padStart(2,'0'),ym=d.getFullYear()+'-'+p(d.getMonth()+1);
              [['쿠팡','곽티슈','essentialConsumables'],['쿠팡','물 18개','essentialConsumables'],['쿠팡이츠','치킨','foodDining']].forEach(([memo,items,category],i)=>S.set(B+'transactions/nf'+i,{date:ym+'-'+p(d.getDate()),yearMonth:ym,category,amount:9000+i,memo,items,spender:'태형',createdBy:'u1',createdAt:Date.now()-i*1000}));window.__fire();}""")
            await wait(400)
            await new(); await to("지출: '선택' 빈칸에서 ✓ → 다음 칸", "#expenseMemo", "#expenseAmount", head="#expenseItems")
            await to("지출: 무엇을 빈칸에서 ✓ → 금액", "#expenseItems", "#expenseAmount")
            await pg.fill("#expenseMemo", "쿠팡"); await wait(300)
            await to("추천 버튼 쿠팡이츠 → 다음 칸", "#expenseMemo", "#expenseAmount", head="#expenseItems", pick=".memo-chip:has-text('쿠팡이츠')")
            await pg.fill("#expenseMemo", "쿠팡"); await pg.locator("#expenseItems").focus(); await wait(300)
            await to("추천 버튼 곽티슈 → 금액", "#expenseItems", "#expenseAmount", pick=".item-chip:has-text('곽티슈')"); await shot("pick")
            log(f"{T} 곽티슈가 적힘", await pg.input_value("#expenseItems") == "곽티슈")
            await pg.fill("#expenseItems", ""); await pg.fill("#expenseAmount", "5000"); await wait(300)
            await to("금액을 이미 적었으면 곽티슈 → 맨 아래", "#expenseItems", "end", pick=".item-chip:has-text('곽티슈')")
            await new()
            await pg.fill("#expenseMemo", "동해식당"); await to("지출: 어디서 → 금액 ('선택'인 무엇을은 건너뜀)", "#expenseMemo", "#expenseAmount", head="#expenseItems"); await shot("memo")
            await pg.fill("#expenseItems", "제육백반"); await to("지출: 무엇을 → 금액", "#expenseItems", "#expenseAmount")
            await to("지출: 금액이 비었으면 그대로", "#expenseAmount", None)
            await pg.fill("#expenseAmount", "12000"); await to("지출: 금액 → 맨 아래", "#expenseAmount", "end"); await shot("amount")
            await to("지출: 다 적고 어디서 → 맨 아래", "#expenseMemo", "end")
            a, c = await done("#expenseMemo", touch=True); log(f"{T} 화면을 눌러 벗어나면 그대로", a["at"] == c["at"], f"{a} → {c}")
            # 다른 칸으로 바로 옮겨 가면 (키보드 ∨ · 다른 칸 누르기) 앱이 안 움직여요
            await pg.locator("#expenseMemo").focus(); await pg.evaluate("__s().scrollTop=0;document.querySelector('#expenseItems').focus({preventScroll:true})"); await wait(700)
            log(f"{T} 다른 칸으로 옮겨 가면 그대로", (await pg.evaluate("__st()"))["at"] == 0)
            await pg.evaluate("document.activeElement.blur()"); await wait(700)
            await pg.locator("#expenseDate").focus(); await pg.evaluate("__s().scrollTop=0;document.activeElement.blur()"); await wait(700)
            log(f"{T} 날짜는 그대로", (await pg.evaluate("__st()"))["at"] == 0)
            # 바우처 정가 · 나눠 적기
            await pg.locator(".discount-switch").click(); await wait(500); await to("지출: 금액 → 바우처 정가", "#expenseAmount", "#expenseListPrice")
            await pg.fill("#expenseListPrice", "20000"); await to("지출: 정가 → 맨 아래", "#expenseListPrice", "end")
            await new(); await pg.locator("[data-cat]").first.click(); await pg.fill("#expenseAmount", "12000"); await pg.locator(".split-open").click(); await wait(500)
            await to("나눠 적기: 금액 → 나눌 항목", "#expenseAmount", ".split-row select")
            await pg.locator(".split-row select").select_option(index=1); await pg.fill(".split-row input", "3000"); await to("나눠 적기: 나눌 금액 → 맨 아래", ".split-row input", "end")
            # ── 환불 · 부가 수입 ──
            await new("환불"); await pg.fill("#expenseMemo", "없는가게"); await to("환불: 어디서 → 금액", "#expenseMemo", "#expenseAmount", head="#expenseItems")
            await pg.fill("#expenseAmount", "5000"); await to("환불: 금액 → 맨 아래", "#expenseAmount", "end")
            await new("부가 수입"); await pg.fill("#inflowMemo", "보너스"); await to("부가 수입: 무슨 돈 → 금액", "#inflowMemo", "#inflowAmount")
            await pg.fill("#inflowAmount", "100000"); await to("부가 수입: 금액 → 맨 아래", "#inflowAmount", "end")
            # ── 고치는 창은 그대로 ──
            await tab("list" if await pg.locator("[data-tab=list]").count() else "history")
            await pg.locator(".tx-row, [data-tx]").first.click(); await wait(600)
            has = await pg.locator("#expenseMemo").count(); log(f"{T} 기록 고치기 창 열기", bool(has))
            if has:
                await pg.fill("#expenseMemo", "고친 이름"); await to("기록 고치기: 어디서 → 그대로", "#expenseMemo", None); await to("기록 고치기: 금액 → 그대로", "#expenseAmount", None)
            # ── 저축 목표 ──
            await tab("home"); await pg.get_by_role("button", name="+ 추가").click(); await wait(500)
            await pg.fill("#goalName", "신혼여행"); await to("새 목표: 이름 → 목표 금액", "#goalName", "#goalTarget")
            await pg.fill("#goalTarget", "1000000"); await to("새 목표: 목표 금액 → 맨 아래 ('선택' 두 칸 건너뜀)", "#goalTarget", "end")
            await pg.fill("#goalMonthly", "100000"); await to("새 목표: 매달 → 맨 아래", "#goalMonthly", "end")
            await close(); await pg.locator("button", has_text="목표까지").first.click(); await wait(500)
            await pg.fill("#goalAmount", "50000"); await to("모으기: 금액 → 모으기 버튼", "#goalAmount", "[data-done]"); await shot("deposit")
            await dlg.get_by_role("button", name="목표 수정하기").click(); await wait(500); await to("목표 고치기: 이름 → 그대로", "#goalName", None)
            # ── 정기 결제 · 예산 ──
            await tab("me"); await pg.locator("[data-quick=budget]").click(); await wait(500)
            ids = await pg.evaluate("()=>[...__s().querySelectorAll('input[type=text]')].map(e=>e.id)")
            for i, id in enumerate(ids):  # 예산 칸 전부: 바로 다음 칸, 마지막은 맨 아래
                await pg.fill(f"#{id}", "300000"); await wait(60); await to(f"예산 {i + 1}/{len(ids)} {id}", f"#{id}", f"#{ids[i + 1]}" if i + 1 < len(ids) else "end")
            await dlg.locator(".recurring-fixed button").first.click(); await wait(600)
            await pg.fill("#recMemo", "휴대폰"); await to("새 정기 결제: 이름 → 금액", "#recMemo", "#recAmount")
            await pg.fill("#recAmount", "55000"); await to("새 정기 결제: 금액 → 맨 아래", "#recAmount", "end"); await shot("recurring")
            await dlg.locator(".rec-rule button").first.click(); await wait(900); await to("정기 결제 고치기: 금액 → 그대로", "#recAmount", None)
            log(f"{T} 오류 없음", not errs, str(errs))
        except Exception as e:
            await shot("fail"); log(f"{T} 멈춤", False, str(e)[:600])
        await b.close()

async def main():
    sizes = [(320, 568), (375, 667), (390, 844), (430, 932)]
    if os.environ.get("ONLY"): sizes = [s for s in sizes if str(s[0]) == os.environ["ONLY"]]
    for w, h in sizes: await run(w, h, "dark" if w == 390 else "light")
    print(f"\n{total - len(failed)}/{total}", "ALL OK" if not failed else f"FAILED: {failed}"); sys.exit(1 if failed else 0)
asyncio.run(main())
