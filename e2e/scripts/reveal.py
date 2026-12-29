import asyncio, os, sys
from playwright.async_api import async_playwright
# 👇 눌러서 새로 나온 내용이 화면 밖 · 아래 버튼 · 키보드 뒤에 가리지 않는지 (v3.2.177 · src/ui/reveal.ts)
# 누를 버튼을 화면 맨 아래에 걸쳐 두고(가장 나쁜 자리) 진짜로 눌러서, 새 칸이 다 보이는지 · 딱 필요한 만큼만 움직였는지 봐요
URL = os.environ.get("BUJA_URL", "http://localhost:4173/")
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
os.makedirs(OUT, exist_ok=True)
LAUNCH = {"args": ["--no-sandbox"], **({"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {})}
failed = []; total = 0
def log(name, ok, info=""):
    global total; total += 1
    if not ok: failed.append(name)
    print(("✅" if ok else "❌"), name, "" if ok and not os.environ.get("VERBOSE") else info, flush=True)

# 가짜 키보드: window.__kb(높이) → 화면(visualViewport)만 줄고 앱 크기는 그대로 (아이폰처럼)
INIT = """(()=>{const vv=new EventTarget();vv.scale=1;vv.offsetTop=0;vv.offsetLeft=0;vv.kb=0;
Object.defineProperty(vv,'height',{get:()=>innerHeight-vv.kb});Object.defineProperty(vv,'width',{get:()=>innerWidth});
Object.defineProperty(window,'visualViewport',{value:vv,configurable:true});
window.__kb=(h)=>{vv.kb=h;vv.dispatchEvent(new Event('resize'));};
const $=(q)=>typeof q==='string'?[...document.querySelectorAll(q)].at(-1):q;
const S=(e)=>e.closest('[data-scroller],.overflow-y-auto')||document.scrollingElement;
const band=(e)=>{const s=S(e);let t=0,b=innerHeight;if(s===document.scrollingElement)b=Math.min(...[...document.querySelectorAll('.tab-bar,.tab-add')].map(x=>x.getBoundingClientRect().top),b);else{const r=s.getBoundingClientRect();t=r.top;b=r.bottom;}return[t,Math.min(b,innerHeight-vv.kb)];};
window.__see=(q)=>{const e=$(q);if(!e)return null;const[t,b]=band(e),r=e.getBoundingClientRect();
  return{over:Math.round(r.bottom-b),above:Math.round(t-r.top),tall:r.height>b-t-24,h:Math.round(r.height),y:Math.round(r.top),st:Math.round(S(e).scrollTop)};};
window.__edge=(q)=>{const e=$(q);if(!e)return false;const s=S(e),[t,b]=band(e);s.scrollTop+=e.getBoundingClientRect().bottom-b+3;const r=e.getBoundingClientRect();return[r.left+Math.min(r.width/2,60),r.top+Math.min(r.height/2,r.height-3)];};
window.__at=(q)=>{const r=$(q).getBoundingClientRect();return[r.left+Math.min(r.width/2,60),r.top+r.height/2];};
window.__rec=(q)=>{const s=S($(q));const e=$(q),y=()=>e.isConnected?e.getBoundingClientRect().top:NaN;window.__path=[s.scrollTop];window.__ys=[y()];const t0=performance.now();const f=()=>{window.__path.push(s.scrollTop);window.__ys.push(y());if(performance.now()-t0<700)requestAnimationFrame(f)};requestAnimationFrame(f);};
})();"""
SAFARI = "*{overflow-anchor:none!important}"  # 사파리는 위쪽 내용이 늘면 화면이 같이 밀려요

SEED = """()=>{const S=window.__store,B='ledgers/shared_household/';const now=new Date();const p=(n)=>String(n).padStart(2,'0');
const ym=now.getFullYear()+'-'+p(now.getMonth()+1),today=ym+'-'+p(now.getDate());
S.set(B+'profiles/u1',{name:'태형'});S.set(B+'profiles/u2',{name:'경은'});
for(let i=0;i<7;i++)S.set(B+'recurring/r'+i,{memo:'구독 '+i,amount:9900+i,day:28,category:'livingOther',spender:'공동',postedMonths:[ym],createdAt:i+1});
for(let i=0;i<6;i++)S.set(B+'transactions/rv'+i,{date:today,yearMonth:ym,category:'foodDining',amount:20000+i*1000,memo:'리빌상점',items:'물건'+i,spender:'태형',createdBy:'u1',createdAt:Date.now()-i*1000});
S.set(B+'transactions/rvd',{date:today,yearMonth:ym,category:'foodDining',amount:48000,listPrice:448000,memo:'바우처집',spender:'태형',createdBy:'u1',createdAt:Date.now()-9000});
for(let i=0;i<9;i++)S.set(B+'transactions/pt'+i,{date:today,yearMonth:ym,category:'foodDining',amount:5000+i,memo:'경은가게'+i,spender:'경은',createdBy:'u2',createdAt:Date.now()-i*60000});
for(let i=0;i<14;i++)S.set(B+'lottery/u1_2026-01-'+p(i+1),{uid:'u1',name:'태형',date:'2026-01-'+p(i+1),tier:'prize',rank:5,prize:'안마 10분',symbols:['🍀','🍀','🍀'],revealed:true,used:true,usedAt:Date.now()-i*1000,usedSeenAt:1,createdAt:i+1});
window.__fire();return ym;}"""

async def run(w, h, scheme="light", safari=True):
    async with async_playwright() as p:
        b = await p.chromium.launch(**LAUNCH)
        ctx = await b.new_context(viewport={"width": w, "height": h}, device_scale_factor=2, color_scheme=scheme, has_touch=True, is_mobile=True)
        pg = await ctx.new_page(); pg.set_default_timeout(5000)
        await pg.add_init_script(INIT)
        errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        T = f"[{w}x{h}{'' if safari else ' 크롬'}]"
        await pg.goto(URL + "?bulk=60"); await pg.wait_for_timeout(1800)
        if safari: await pg.add_style_tag(content=SAFARI)
        await pg.evaluate(SEED); await pg.wait_for_timeout(500)
        dlg = pg.locator("[role=dialog]")
        see = lambda q: pg.evaluate("(q)=>__see(q)", q)
        async def shot(n): await pg.screenshot(path=os.path.join(OUT, f"{w}_reveal_{n}.png"))
        async def tap(xy): await pg.touchscreen.tap(*xy)
        async def close():
            await pg.evaluate("__kb(0)")
            for _ in range(5):
                if await dlg.count() == 0: return
                await pg.keyboard.press("Escape"); await pg.wait_for_timeout(330)
        async def tab(name, sub=None):
            await pg.locator(f"[data-tab={name}]").click(); await pg.wait_for_timeout(300)
            if sub: await pg.locator(f"[data-sub={sub}]").click(); await pg.wait_for_timeout(450)
        async def new():
            await close(); await pg.get_by_role("button", name="지출 기록").click(); await pg.wait_for_timeout(450)
        def shown(s):  # 다 보이거나, 화면보다 길면 화면을 꽉 채워요
            return bool(s) and (s["above"] <= 0 and s["over"] <= 0 or s["tall"] and (s["above"] <= 0 or s["over"] >= 0))
        async def press(name, btn, target, keep=True, kb=0, smooth=False):
            """btn을 맨 아래에 걸쳐 두고 누르면 target이 다 보여요"""
            if kb: await pg.evaluate("(h)=>__kb(h)", kb); await pg.wait_for_timeout(60)
            xy = await pg.evaluate("(q)=>__edge(q)", btn)
            if not xy: log(f"{T} {name}", False, "버튼 없음"); return
            await pg.wait_for_timeout(60); await pg.evaluate("(q)=>__rec(q)", btn)
            await tap(xy); await pg.wait_for_timeout(850)
            s = await see(target); k = await see(btn) if keep else None
            path = await pg.evaluate("__path")
            ok = shown(s) and (not keep or h < 600 or (k and k["over"] <= 1 and k["above"] <= 1))
            # 필요한 만큼만: 내려갔다면 새 칸이 맨 아래 바로 위(여백 12~17px)에서 멈춰요
            just = path[-1] - path[0] <= 1 or s is None or s["tall"] or -20 <= s["over"]
            log(f"{T} {name}{' · 키보드' if kb else ''}", ok and just, f"새 칸 {s} · 버튼 {k} · 스크롤 {path[0]:.0f}→{path[-1]:.0f}")
            if smooth:
                steps = len({round(x) for x in path}); log(f"{T} {name}: 한 번에 튀지 않고 부드럽게", steps >= 5, f"{steps}단계")
            return s
        async def still(name, btn):
            """이미 다 보이면 · 끌 때는 버튼이 제자리"""
            a = await see(btn); await pg.evaluate("(q)=>__rec(q)", btn); await tap(await pg.evaluate("(q)=>__at(q)", btn)); await pg.wait_for_timeout(700)
            c = await see(btn); ys = await pg.evaluate("__ys")
            log(f"{T} {name}", max(ys) - min(ys) <= 1.5, f"버튼 {min(ys):.0f}~{max(ys):.0f}")
        KB = 291 if h > 700 else 253  # 아이폰 키보드 높이 어림
        try:
            # ── 지출 기록 창 ──
            await new(); await pg.fill("#expenseAmount", "50000"); await pg.fill("#expenseMemo", "리빌")
            await pg.locator("[role=dialog] button", has_text="태형").first.click()
            await press("🏢 회사 → 자기계발비", ".company-switch", ".support-switch", smooth=True); await shot("company")
            await still("회사 끄기: 안 튐", ".company-switch")
            await still("다시 켜기: 이미 보이는 자리라 안 움직임", ".company-switch")
            await press("📚 자기계발비 → 내 부담 줄", ".support-switch", ".support-line"); await shot("support")
            await still("자기계발비 끄기: 안 튐", ".support-switch")
            await press("🎟️ 바우처 → 정가 칸", ".discount-switch", ".discount-box"); await shot("discount")
            await still("🎁 상품권으로 옮기기: 안 튐", ".gift-switch")
            await pg.locator(".gift-switch").click()
            await new(); await pg.fill("#expenseAmount", "50000")
            await pg.locator("[role=dialog] button", has_text="경은").first.click(); await pg.locator(".company-switch").click()
            await press("누가 썼나요 태형 → 자기계발비", "[role=dialog] .grid-cols-3.gap-2 button:first-child", ".support-switch")
            # 키보드가 떠 있을 때
            await new(); await pg.fill("#expenseAmount", "50000"); await pg.locator("[role=dialog] button", has_text="태형").first.click()
            await press("🏢 회사 → 자기계발비", ".company-switch", ".support-switch", kb=KB)
            await press("🎟️ 바우처 → 정가 칸", ".discount-switch", ".discount-box", kb=KB)
            await pg.locator("#expenseListPrice").focus(); await pg.keyboard.type("448000"); await pg.wait_for_timeout(700)
            log(f"{T} 정가를 적으면 나오는 혜택 줄 · 키보드", shown(await see(".discount-line")), str(await see(".discount-line")))
            await pg.evaluate("__kb(0)"); await pg.wait_for_timeout(700)
            gap = await pg.evaluate("()=>{const s=[...document.querySelectorAll('[data-scroller]')].at(-1);return Math.round(s.getBoundingClientRect().bottom-s.firstElementChild.getBoundingClientRect().bottom)}")
            log(f"{T} 키보드가 내려가면 아래 빈자리도 없어짐", gap <= 17, f"{gap}px")
            # 나눠 적기
            await new(); await pg.fill("#expenseAmount", "50000"); await pg.locator("#expenseAmount").blur()
            await press("🧾 항목 나눠 적기", ".split-open", ".split-box", keep=False)
            await press("＋ 항목 추가", ".split-add", ".split-box"); await press("＋ 항목 추가", ".split-add", ".split-box", kb=KB); await shot("split")
            # 계산 버튼
            await new(); await pg.fill("#expenseAmount", "12000")
            xy = await pg.evaluate("()=>__edge('.calc-op')"); await tap(xy); await pg.evaluate("(h)=>__kb(h)", KB); await pg.wait_for_timeout(900)
            q = "()=>__see([...document.querySelectorAll('[role=dialog] p')].find(p=>p.textContent.startsWith('= ')))"
            s = await pg.evaluate(q); log(f"{T} ＋ − × ÷ → 계산 줄 (누르면서 키보드가 올라와도)", shown(s), str(s))
            # 탭
            for name, sel in (("환불 기록", "#expenseDate"), ("부가 수입", "#inflowDate"), ("지출 기록", "#expenseDate")):
                await pg.evaluate("()=>{const s=[...document.querySelectorAll('[data-scroller],.overflow-y-auto')].at(-1);s.scrollTop=9999}")
                await pg.locator(".expense-tabs button", has_text=name).click(); await pg.wait_for_timeout(300)
                s = await see(sel); log(f"{T} {name} 탭은 맨 위부터", shown(s) and s["st"] == 0, str(s))
            # 환불할 결제 고르기 → 전액 버튼
            await pg.locator(".expense-tabs button", has_text="환불 기록").click(); await pg.fill("#expenseMemo", "리빌상점"); await pg.locator("#expenseMemo").blur(); await pg.wait_for_timeout(300)
            await press("환불할 결제 고르기 → 전액 ○원", ".refund-picker button:nth-of-type(2)", "[role=dialog] button.bg-green-50.rounded-full")
            # 고치기로 열 때
            await close(); await tab("list"); await pg.locator(".tx-row", has_text="바우처집").first.click(); await pg.wait_for_timeout(900)
            s = await see(".discount-box"); log(f"{T} 바우처를 켜둔 기록을 열어도 맨 위 그대로", s["st"] == 0, str(s))
            # ── 다른 창 ──
            await close(); await tab("me"); await pg.locator("#openRecurringBtn").click(); await pg.wait_for_timeout(450)
            await pg.locator(".rec-rule button").first.click(); await pg.wait_for_timeout(900)
            s = await see("[role=dialog] form"); log(f"{T} 정기 결제를 누르면 고치는 칸으로", shown(s), str(s)); await shot("recurring")
            await pg.locator("[role=dialog] form button", has_text="취소").click(); await pg.evaluate("()=>__edge('#recDay')")
            await pg.select_option("#recDay", "31"); await pg.wait_for_timeout(500); await pg.evaluate("()=>__edge('#recDay')")
            await pg.select_option("#recDay", "1"); await pg.wait_for_timeout(900)
            if await pg.locator("#recPostNow").count(): s = await see("#recSubmitBtn"); log(f"{T} 지난 날짜 → '이번 달 것도' 줄 · 추가하기 버튼", shown(s) and shown(await see("#recPostNow")), str(s))
            await close(); await pg.locator("#openCategoriesBtn").click(); await pg.wait_for_timeout(450)
            await pg.locator(".cat-edit").first.click(); await pg.wait_for_timeout(450)
            await press("🎨 색 바꾸기", ".color-toggle", ".color-picker", smooth=True); await shot("color")
            await still("색 접기: 안 튐", ".color-toggle") if h > 800 else None
            if not await pg.locator(".color-picker").count(): await pg.locator(".color-toggle").click(); await pg.wait_for_timeout(500)
            await pg.locator("#colorHex").focus(); await pg.evaluate("()=>__edge('#colorHex')"); await pg.keyboard.press("Control+A"); await pg.keyboard.type("zz"); await pg.keyboard.press("Enter"); await pg.wait_for_timeout(700)
            s = await see(".color-picker .text-toss-red"); log(f"{T} 색 코드 오류 문구", shown(s), str(s))
            await close(); await pg.locator("[data-quick=coupons]").click(); await pg.wait_for_timeout(450)
            await press("다 쓴 쿠폰 펼치기", "[role=dialog] section:last-child > button", "[role=dialog] section:last-child .divide-y")
            await close(); await pg.locator("[data-quick=budget]").click(); await pg.wait_for_timeout(450)
            await press("지출 예산 ? 설명", "[role=dialog] .help-btn", ".help-note", keep=False)
            await close(); await tab("home"); await pg.locator("header button[aria-label*='같이 보기'], button[aria-label*='소식'], button[aria-label*='같이 보기']").first.click(); await pg.wait_for_timeout(600)
            await press("💌 이모지 펼치기", ".reaction-more", ".emoji-picker"); await shot("emoji")
            await close()
            await pg.evaluate("()=>{const d=new Date(),p=n=>String(n).padStart(2,'0');window.__store.set('ledgers/shared_household/lottery/u1_'+d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate()),{uid:'u1',name:'태형',date:d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate()),tier:'prize',rank:3,prize:'커피 사주기',symbols:['☕','☕','☕'],revealed:false,createdAt:Date.now()});window.__fire();}")
            await pg.wait_for_timeout(300); await pg.locator("button", has_text="복권").first.click(); await pg.wait_for_timeout(700)
            if await dlg.count() and await pg.locator("button[aria-label='당첨표 보기']").count():
                await press("당첨표", "button[aria-label='당첨표 보기']", "[role=dialog] .rounded-2xl.bg-toss-bg.animate-sheet-up")
                o = pg.locator("button", has_text="한 번에 열기")
                if await o.count(): await o.click(); await pg.wait_for_timeout(1000); s = await see("[role=dialog] .rounded-2xl.text-center"); log(f"{T} 복권 결과 칸", shown(s), str(s)); await shot("lottery")
            else: log(f"{T} 복권 창 열기", False)
            await close(); await pg.locator("[data-tab=me]").click(); await pg.wait_for_timeout(300)
            await pg.locator("[data-quick=year]").click(); await pg.wait_for_timeout(900)
            await pg.evaluate("()=>{const s=[...document.querySelectorAll('[data-scroller],.overflow-y-auto')].at(-1);s.scrollTop=9999}")
            await pg.locator("button[aria-label='이전 해']").click(); await pg.wait_for_timeout(900)
            s = await see("#yearReport"); log(f"{T} 결산에서 연도를 바꾸면 맨 위부터", bool(s) and s["st"] == 0, str(s))
            # ── 탭 화면 (아래 탭 · ＋ 버튼 뒤) ──
            await close(); await tab("me"); sw = "#notifyRow [role=switch]"
            if await pg.locator(sw).get_attribute("aria-checked") == "true": await pg.locator(sw).click(); await pg.wait_for_timeout(500)
            await press("🔔 알림 켜기 → 알림 종류", sw, "#notifyRow .flex-wrap")
            await tab("home"); await pg.get_by_role("button", name="+ 추가").click()
            await pg.wait_for_timeout(500); await pg.fill("#goalTarget", "1000000"); await pg.evaluate("(h)=>__kb(h)", KB); await pg.locator("#goalMonthly").focus(); await pg.keyboard.type("100000"); await pg.wait_for_timeout(800)
            q = "()=>__see([...document.querySelectorAll('[role=dialog] p')].find(p=>p.textContent.includes('개월 뒤에')))"
            s = await pg.evaluate(q); log(f"{T} 목표 '○개월 뒤에' 줄 · 키보드", shown(s), str(s))
            await pg.evaluate("__kb(0)"); await pg.wait_for_timeout(700)
            room = await pg.evaluate("[...document.querySelectorAll('[data-scroller]')].at(-1).style.getPropertyValue('--room')"); log(f"{T} 짧은 창도 키보드가 내려가면 빈자리 없음", room == "", room)
            await close(); await tab("home")
            await press("홈 ? 계산 방법", "button[aria-label='계산 방법']", ".bg-toss-bg.animate-sheet-up", keep=False); await shot("calc")
            await press("무지출 ? 설명", "button[aria-label='무지출 세는 방법']", ".help-note", keep=False)
            await tab("analysis", "budget"); await press("항목별 예산 ? 설명", ".help-btn", ".help-note", keep=False)
            await tab("analysis", "compare"); tg = "button:is(.insight-toggle, .mt-3.text-xs)"
            await pg.evaluate("(q)=>[...document.querySelectorAll(q)].at(-1).click()", tg); await pg.wait_for_timeout(300)
            await press("카테고리별로 자세히", tg, ".insight-toggle + div, .insight-card .mt-2.space-y-3"); await shot("insight")
            # ── 금액 칸에서 키보드 ✓ (화면을 안 건드리고 벗어남) → 맨 아래로 ──
            end = "()=>{const s=[...document.querySelectorAll('[data-scroller]')].at(-1);return [Math.round(s.scrollTop),s.scrollHeight-s.clientHeight];}"
            async def done(touch=False):
                """금액 칸을 잡았다가 벗어나기 → (벗어나기 전 자리, 뒤 자리, 끝)"""
                await pg.locator("#expenseAmount").focus(); await pg.evaluate("(h)=>__kb(h)", KB); await pg.wait_for_timeout(700)
                # 맨 위로 올려 두고 벗어나야 움직였는지 알 수 있어요
                await pg.evaluate("[...document.querySelectorAll('[data-scroller]')].at(-1).scrollTop=0"); await pg.wait_for_timeout(600)
                if touch: await tap(await pg.evaluate("()=>{const r=document.querySelector('[role=dialog] [data-scroller]').getBoundingClientRect();return[r.left+4,r.top+4]}"))
                a, _ = await pg.evaluate(end)
                await pg.evaluate("document.activeElement.blur();__kb(0)"); await pg.wait_for_timeout(900)
                c, bot = await pg.evaluate(end); return a, c, bot
            await new(); a, c, bot = await done()
            log(f"{T} ✓ · 금액이 비면 그대로", abs(c - a) <= 1, f"{a}→{c}/{bot}")
            await new(); await pg.fill("#expenseAmount", "12000"); await pg.wait_for_timeout(600); a, c, bot = await done()
            log(f"{T} ✓ · 금액을 적으면 맨 아래로", bot - c <= 2 and a < 5, f"{a}→{c}/{bot}")
            await new(); await pg.fill("#expenseAmount", "12000"); await pg.wait_for_timeout(600); a, c, bot = await done(touch=True)
            log(f"{T} 화면을 눌러 벗어나면 그대로", abs(c - a) <= 1, f"{a}→{c}/{bot}")
            await close()
            # ── 알림 · 확인창 (키보드 위) ──
            await new(); await pg.locator("#expenseAmount").focus(); await pg.evaluate("(h)=>__kb(h)", KB); await pg.keyboard.press("Enter"); await pg.wait_for_timeout(400)
            y = await pg.evaluate("()=>Math.round(document.querySelector('.toast-msg').getBoundingClientRect().bottom)")
            log(f"{T} '금액을 입력해 주세요'가 키보드 위에", y <= h - KB, f"{y} / {h - KB}")
            await pg.evaluate("__kb(0)"); await pg.wait_for_timeout(100)
            await pg.fill("#expenseAmount", "20000"); await pg.locator("#expenseAmount").focus(); await pg.keyboard.press("Enter"); await pg.wait_for_timeout(500)
            f = await pg.evaluate("()=>[!!document.querySelector('[role=alertdialog]'),document.activeElement.tagName]")
            log(f"{T} 확인창이 뜨면 키보드 내려감", f == [True, "BODY"], str(f))
            if f[0]: await pg.locator("[role=alertdialog] button", has_text="취소").click(); await pg.wait_for_timeout(300)
            await close()
            ov = await pg.evaluate("document.documentElement.scrollWidth-innerWidth")
            await pg.goto(URL + "?login=1"); await pg.wait_for_timeout(1200)
            await pg.fill("#loginEmail", "a@b.c"); await pg.fill("#loginPassword", "x"); await pg.evaluate("(h)=>__kb(h)", KB); await pg.locator("#loginPassword").focus(); await pg.keyboard.press("Enter"); await pg.wait_for_timeout(500)
            if await pg.evaluate("document.activeElement.tagName") == "BODY": await pg.evaluate("__kb(0)")  # 앱이 키보드를 내렸어요
            await pg.wait_for_timeout(700); s = await see("form .bg-red-50"); log(f"{T} 로그인 오류 문구", shown(s), str(s))
            log(f"{T} 가로 넘침 · 오류 없음", ov <= 0 and not errs, f"{ov} {errs}")
        except Exception as e:
            await shot("fail"); log(f"{T} 멈춤", False, str(e)[:500])
        await b.close()

async def main():
    sizes = [(320, 568), (375, 667), (390, 844), (430, 932)]
    if os.environ.get("ONLY"): sizes = [s for s in sizes if str(s[0]) == os.environ["ONLY"]]
    for w, h in sizes: await run(w, h, "dark" if w == 390 else "light")
    if not os.environ.get("ONLY"): await run(375, 667, safari=False)
    print(f"\n{total - len(failed)}/{total}", "ALL OK" if not failed else f"FAILED: {failed}"); sys.exit(1 if failed else 0)
asyncio.run(main())
