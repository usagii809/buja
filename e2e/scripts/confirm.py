import asyncio, os, sys
from playwright.async_api import async_playwright
# ✏️ 수정 · 지우기 확인 창 (v3.2.179 · 180): 꼭 물어보는지 · 취소하면 그대로인지 · 안 바꾸면 안 묻는지 + 🏆 등수 알림
URL = os.environ.get("BUJA_URL", "http://localhost:4173/")
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out"); os.makedirs(OUT, exist_ok=True)
LAUNCH = {"args": ["--no-sandbox"], **({"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {})}
B = "ledgers/shared_household/"
bad = []
def log(name, ok, info=""):
    if not ok: bad.append(name)
    print("✅" if ok else "❌", name, info, flush=True)

SEED = """()=>{const S=window.__store,B='ledgers/shared_household/';S.set(B+'profiles/u1',{name:'태형',photo:'data:image/gif;base64,R0lGODlhAQABAAAAACw='});S.set(B+'profiles/u2',{name:'경은'});
 const n=new Date(),ym=n.getFullYear()+'-'+String(n.getMonth()+1).padStart(2,'0');
 S.set(B+'transactions/a1',{date:ym+'-01',yearMonth:ym,category:'foodCafe',amount:6500,memo:'가나다라마바사아자차카타파하 첫번째',spender:'태형',createdBy:'u1',createdAt:1000});
 S.set(B+'config/categories',{custom:[{key:'c_pet01',label:'반려동물',group:'LIVING',emoji:'🐶',color:'#ff0000',paced:true}],groups:[],reserveFrom:[],hidden:[],overrides:{foodCafe:{emoji:'🍩',color:'#00ff00'}},order:[],noBudget:[]});
 S.set(B+'recurring/r1',{memo:'넷플릭스',amount:17000,day:1,category:'livingTelecom',spender:'태형',postedMonths:[ym],createdAt:1});
 S.set(B+'goals/g1',{name:'여행',target:1000000,saved:0,createdAt:1});window.__fire();}"""

# 서비스 워커(push-sw.js)를 가짜 self로 돌려봐요: 등수 알림 → 우리 등수, 나머지는 예전 그대로
SW = """async (code)=>{const run=async(data,visible)=>{const h={},shown=[],sent=[],opened=[];let closed=0;
 const reg={scope:'https://x/buja/',showNotification:async(t,o)=>shown.push(o),getNotifications:async()=>[{close(){closed++}}]};
 const win={url:'https://x/buja/',visibilityState:visible?'visible':'hidden',focus:async()=>{},postMessage:(m)=>sent.push(m.type)};
 let wins=[win];const self={registration:reg,addEventListener:(k,f)=>{h[k]=f},clients:{matchAll:async()=>wins,openWindow:async(u)=>opened.push(u)}};
 new Function('self',code)(self);let p;h.push({data:{json:()=>data},waitUntil:(x)=>{p=x}});await p;
 const click=async()=>{h.notificationclick({notification:{close(){},data:shown[0].data},waitUntil:(x)=>{p=x}});await p};
 await click();wins=[];await click();return [closed,sent[0],opened[0]].join(' ')};
 return {rank:await run({title:'t',tag:'rank',kind:'record',url:'./?feed=1'},true),rec:await run({title:'t',tag:'record',kind:'record',url:'./?feed=1'},true),rep:await run({title:'t',tag:'w',kind:'report',url:'./?report=week-1'},true)}}"""

async def run(b, width, scheme):
    tag = f"{width}-{scheme}"
    async def fresh(q=""):
        ctx = await b.new_context(viewport={"width": width, "height": 844}, color_scheme=scheme)
        pg = await ctx.new_page(); pg.set_default_timeout(6000); pg.errs = []
        pg.on("pageerror", lambda e: pg.errs.append(str(e)[:140]))
        await pg.goto(URL + q); await pg.wait_for_timeout(1500); await pg.evaluate(SEED); await pg.wait_for_timeout(600)
        return pg
    get = lambda pg, k: pg.evaluate("(k)=>window.__store.get(k)||null", B + k)
    async def ask(pg):
        await pg.wait_for_timeout(500); d = pg.locator("[role=alertdialog]")
        return await d.inner_text() if await d.count() else ""
    async def press(pg, text):
        await pg.locator("[role=alertdialog] button", has_text=text).last.click(); await pg.wait_for_timeout(700)
    async def case(name, fn):
        pg = await fresh()
        try:
            ok, info = await fn(pg)
            log(f"[{tag}] {name}", ok and not pg.errs, f"{info} {pg.errs or ''}".replace("\n", " / "))
        except Exception as e:
            log(f"[{tag}] {name}", False, str(e).split("\n")[0][:160] + str(pg.errs)); await pg.screenshot(path=os.path.join(OUT, f"FAIL_confirm_{len(bad)}.png"))
        await pg.context.close()
    async def cat(pg, label):
        await pg.locator("[data-tab=me]").click(); await pg.click("#openCategoriesBtn"); await pg.wait_for_timeout(500)
        await pg.locator(".category-row", has_text=label).first.locator(".cat-edit").click(); await pg.wait_for_timeout(500)
    csave = lambda pg: pg.locator("button[form=categoryForm]").click()
    async def cfg(pg): return await get(pg, "config/categories")
    async def tx(pg):
        await pg.locator("[data-tab=list]").click(); await pg.wait_for_timeout(400); await pg.locator(".tx-row", has_text="가나다").first.click(); await pg.wait_for_timeout(600)
    tsave = lambda pg: pg.locator("button[form=expenseForm]").click()

    async def emoji(pg):
        await cat(pg, "반려동물"); await pg.fill("#catEmoji", ""); await csave(pg); t = await ask(pg)
        await press(pg, "취소"); kept = (await cfg(pg))["custom"][0].get("emoji") == "🐶"
        await csave(pg); await ask(pg); await press(pg, "수정하기"); gone = "emoji" not in (await cfg(pg))["custom"][0]
        return "이모지 🐶 → 없음" in t and kept and gone, f"{t} 취소={kept} 저장={gone}"
    async def reset(pg):
        await cat(pg, "카페"); await pg.get_by_role("button", name="원래대로").first.click(); await csave(pg); t = await ask(pg)
        await press(pg, "수정하기"); o = (await cfg(pg))["overrides"]
        return "이모지 🍩 → 없음" in t and "색 기본으로" in t and not o, f"{t} {o}"
    async def pull(pg):
        await cat(pg, "반려동물"); await pg.locator(".cat-rule", has_text="넷플릭스").click(); await csave(pg); t = await ask(pg)
        await press(pg, "취소"); k = (await get(pg, "recurring/r1"))["category"]
        await csave(pg); await ask(pg); await press(pg, "수정하기"); a = (await get(pg, "recurring/r1"))["category"]
        return "넷플릭스 통신비 → 반려동물" in t and k == "livingTelecom" and a == "c_pet01", f"{t} {k}→{a}"
    async def pull_builtin(pg):
        await cat(pg, "교통비"); await pg.locator(".cat-rule", has_text="넷플릭스").click(); await csave(pg); t = await ask(pg)
        await press(pg, "수정하기"); a = (await get(pg, "recurring/r1"))["category"]
        return "넷플릭스 통신비 → 교통비" in t and a == "livingTransport", f"{t} {a}"
    async def pace(pg):
        await cat(pg, "반려동물"); await pg.get_by_role("button", name="가끔 한 번에").click(); await csave(pg); t = await ask(pg)
        return "쓰는 방식 조금씩 자주 → 가끔 한 번에" in t, t
    async def same_cat(pg):
        await cat(pg, "반려동물"); await csave(pg); t = await ask(pg); return t == "", t
    async def new_cat(pg):
        await pg.locator("[data-tab=me]").click(); await pg.click("#openCategoriesBtn"); await pg.wait_for_timeout(500); await pg.click("#addCategoryBtn"); await pg.wait_for_timeout(400)
        await pg.fill("#catLabel", "운동"); await csave(pg); t = await ask(pg); n = len((await cfg(pg))["custom"]); return t == "" and n == 2, f"{t} n={n}"
    async def year(pg):
        await tx(pg); i = pg.locator("[role=dialog] input[type=date]").first; v = await i.input_value(); await i.fill(f"{int(v[:4]) - 1}{v[4:]}"); await tsave(pg); t = await ask(pg)
        await press(pg, "취소"); d = (await get(pg, "transactions/a1"))["date"]
        return f"{v[:4]}/" in t and f"{int(v[:4]) - 1}/" in t and d == v, f"{t} {d}"
    async def memo(pg):
        await tx(pg); await pg.fill("#expenseMemo", "가나다라마바사아자차카타파하 두번째"); await tsave(pg); t = await ask(pg); return "첫번째" in t and "두번째" in t, t
    async def same_tx(pg):
        await tx(pg); await tsave(pg); t = await ask(pg); return t == "", t
    async def goal(pg):
        g = pg.locator("[data-pane=cur] button", has_text="목표까지").first; await g.scroll_into_view_if_needed(); await g.click(); await pg.wait_for_timeout(500)
        await pg.locator("[role=dialog] button", has_text="수정").first.click(); await pg.wait_for_timeout(500); await pg.fill("#goalName", "제주"); await pg.locator("button[form=goalForm]").click(); t = await ask(pg)
        await press(pg, "수정하기"); n = (await get(pg, "goals/g1"))["name"]; return "이름 여행 → 제주" in t and n == "제주", f"{t} {n}"
    async def photo(pg):
        await pg.locator("[data-tab=me]").click(); await pg.wait_for_timeout(400); rm = pg.get_by_role("button", name="사진 지우기"); await rm.click(); t = await ask(pg)
        await press(pg, "취소"); k = bool((await get(pg, "profiles/u1")).get("photo")); await rm.click(); await ask(pg); await press(pg, "지우기"); g = not (await get(pg, "profiles/u1")).get("photo")
        return "프로필 사진을 지울까요?" in t and k and g, f"{t} 취소={k} 지움={g}"
    async def rank_slow(pg):
        await pg.locator("[data-tab=me]").click(); await pg.click("#openRanksBtn"); await pg.wait_for_timeout(500); await pg.evaluate("window.__setDelays=[2000]")
        for _ in range(3): await pg.locator("[data-rank=wife] [data-step=up]").click(); await pg.wait_for_timeout(120)
        await pg.wait_for_timeout(7500); p = await pg.evaluate("(window.__pushes||[]).filter(p=>p.tag==='rank').map(p=>p.body)")
        return p == ["주부 1단 → 주부 4단"], str(p)
    async def rank_msg(pg):
        await pg.evaluate("navigator.serviceWorker.dispatchEvent(new MessageEvent('message',{data:{type:'buja-open-ranks'}}))"); await pg.wait_for_timeout(700)
        return await pg.locator(".rank-card").count() == 1, ""
    for n, f in [("항목 이모지 비우기", emoji), ("기본 항목 원래대로", reset), ("정기 결제 끌어오기", pull), ("기본 항목으로 끌어오기", pull_builtin), ("쓰는 방식", pace), ("항목 그대로 저장 → 안 물음", same_cat), ("새 항목 → 안 물음", new_cat),
                 ("연도만 바꾸기", year), ("긴 사용처 끝만 바꾸기", memo), ("지출 그대로 저장 → 안 물음", same_tx), ("이모지 없는 목표", goal), ("사진 지우기", photo), ("느린 저장에도 등수 알림 한 번", rank_slow), ("열린 앱에서 등수 알림 누르기", rank_msg)]:
        await case(n, f)
    pg = await fresh("?ranks=1"); await pg.wait_for_timeout(500)
    log(f"[{tag}] 등수 알림으로 앱 열기", await pg.locator(".rank-card").count() == 1 and "ranks" not in pg.url and not pg.errs, pg.url); await pg.context.close()

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(**LAUNCH)
        pg = await b.new_page(); r = await pg.evaluate(SW, open(os.path.join(HERE, "../../public/push-sw.js")).read())
        log("서비스 워커: 등수 → 우리 등수 (알림 안 치움)", r["rank"] == "0 buja-open-ranks https://x/buja/?ranks=1", r["rank"])
        log("서비스 워커: 기록 · 보고서는 그대로", r["rec"] == "1 buja-open-feed https://x/buja/?feed=1" and r["rep"] == "0 buja-open-report https://x/buja/?report=week-1", f"{r['rec']} | {r['rep']}")
        for w, s in [(430, "light"), (390, "dark")]: await run(b, w, s)
        await b.close()
    print("\nALL OK" if not bad else f"\n❌ {len(bad)}개: {bad}")
    sys.exit(1 if bad else 0)
asyncio.run(main())
