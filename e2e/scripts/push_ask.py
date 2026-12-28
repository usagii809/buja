import asyncio, os
from playwright.async_api import async_playwright
# 🔔 새 기기 알림 허락 (v3.2.181): 계정은 켜짐 · 이 기기는 아직 → 화면을 처음 누를 때 허락 창 한 번
URL = os.environ.get("BUJA_URL", "http://localhost:4173/")
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
os.makedirs(OUT, exist_ok=True)
LAUNCH = {"args": ["--no-sandbox"], **({"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {})}
bad = []
def log(name, ok, info=""):
    print("✅" if ok else "❌", name, info, flush=True)
    if not ok: bad.append(name)

# 허락 창 · 구독은 가짜로 (window.__answer대로 답하고 물어본 횟수를 세요)
FAKE = """(()=>{
 window.__asked=0; window.__answer='granted'; let perm='default', sub=null;
 class N{static get permission(){return perm} static async requestPermission(){window.__asked++;window.__active=navigator.userActivation.isActive;perm=window.__answer;return perm}}
 Object.defineProperty(window,'Notification',{value:N,configurable:true});
 const mk=()=>({endpoint:'https://push.test/abc',toJSON:()=>({keys:{p256dh:'p',auth:'a'}}),unsubscribe:async()=>{sub=null;return true}});
 const reg={scope:location.href,pushManager:{getSubscription:async()=>sub,subscribe:async()=>(sub=mk())},update:async()=>{},addEventListener(){},getNotifications:async()=>[]};
 const sw=new EventTarget();Object.assign(sw,{ready:Promise.resolve(reg),controller:null,register:async()=>reg,getRegistration:async()=>reg,getRegistrations:async()=>[reg]});
 Object.defineProperty(navigator,'serviceWorker',{value:sw,configurable:true});
})()"""
SUBS = "()=>[...window.__store.keys()].filter(k=>k.includes('/pushSubs/')).length"

async def fresh(b, width, scheme, on, answer="granted"):
    ctx = await b.new_context(viewport={"width": width, "height": 844}, device_scale_factor=2, color_scheme=scheme)
    pg = await ctx.new_page(); pg.set_default_timeout(5000)
    await pg.add_init_script(FAKE)
    await pg.goto(URL); await pg.wait_for_timeout(1800)
    await pg.evaluate("([on,a])=>{window.__answer=a;const S=window.__store,k='ledgers/shared_household/profiles/u1',v=S.get(k)||{name:'태형'};S.set(k,{...v,prefs:{...(v.prefs||{}),pushOn:on}});window.__fire();}", [on, answer])
    await pg.wait_for_timeout(500)
    return ctx, pg

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(**LAUNCH)
        for width, scheme in ((430, "light"), (390, "dark")):
            t = f"[{width}-{scheme}]"
            asked = lambda: pg.evaluate("window.__asked")
            tap = lambda n: pg.locator(f"[data-tab={n}]").click()
            ctx, pg = await fresh(b, width, scheme, True)
            log(f"{t} 열자마자는 안 물어봐요", await asked() == 0)
            await tap("me"); await pg.wait_for_timeout(900)
            log(f"{t} 처음 누르면 허락 창 (누른 순간에)", await asked() == 1 and await pg.evaluate("window.__active"))
            log(f"{t} 누른 일도 그대로 (나 탭이 열려요)", await pg.locator("#notifyRow").is_visible())
            log(f"{t} 허락하면 이 기기 등록", await pg.evaluate(SUBS) == 1)
            row = await pg.locator("#notifyRow").inner_text()
            log(f"{t} 설정에 '(이 기기)' · 버튼 없음", "(이 기기)" in row and "이 기기에서도" not in row, row.split("\n")[1])
            await pg.screenshot(path=os.path.join(OUT, f"push_ask_{width}.png"))
            await tap("home"); await pg.wait_for_timeout(300)
            log(f"{t} 한 번만", await asked() == 1)
            await tap("me"); await pg.wait_for_timeout(300)
            await pg.locator("#notifyRow [role=switch]").click(); await pg.wait_for_timeout(700)
            log(f"{t} 끄면 등록도 지워져요", await pg.evaluate(SUBS) == 0)
            await ctx.close()

            ctx, pg = await fresh(b, width, scheme, True, "denied")
            await tap("me"); await pg.wait_for_timeout(500); await tap("home"); await tap("me"); await pg.wait_for_timeout(600)
            log(f"{t} 거절하면 다시 안 물어봐요", await asked() == 1 and await pg.evaluate(SUBS) == 0)
            await ctx.close()

            ctx, pg = await fresh(b, width, scheme, False)
            await tap("me"); await pg.wait_for_timeout(400)
            log(f"{t} 계정이 꺼져 있으면 안 물어봐요", await asked() == 0)
            await pg.locator("#notifyRow [role=switch]").click(); await pg.wait_for_timeout(900)
            log(f"{t} 스위치로 켜면 한 번 물어보고 등록", await asked() == 1 and await pg.evaluate(SUBS) == 1)
            await ctx.close()

            # 나 탭을 이미 연 채 다른 기기에서 켰을 때: 알림 칸을 눌러 끄는 건 끄기만
            ctx, pg = await fresh(b, width, scheme, False)
            await tap("me"); await pg.wait_for_timeout(400)
            await pg.evaluate("()=>{const S=window.__store,k='ledgers/shared_household/profiles/u1',v=S.get(k);S.set(k,{...v,prefs:{...v.prefs,pushOn:true}});window.__fire();}"); await pg.wait_for_timeout(500)
            await pg.locator("#notifyRow [role=switch]").click(); await pg.wait_for_timeout(700)
            log(f"{t} 알림 칸을 눌러 끌 땐 안 물어봐요", await asked() == 0 and await pg.evaluate("()=>window.__store.get('ledgers/shared_household/profiles/u1').prefs.pushOn") is False)
            await ctx.close()
        await b.close()
    print("ALL OK" if not bad else f"❌ {len(bad)}개")
    raise SystemExit(1 if bad else 0)
asyncio.run(main())
