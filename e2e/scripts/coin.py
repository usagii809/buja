import asyncio, json, os, re, sys, time
from datetime import datetime, timedelta, timezone
from playwright.async_api import async_playwright
# ₿ 비트코인 모으기 (v3.4.196): 등록 → 홈 금액 · 수익률 → 사는 시각이 지나면 저절로 쌓기 → 맞추기 → 멈추기 · 지우기 · 되돌리기 · 10초에 한 번
# 업비트는 가짜예요 (진짜처럼 10초 안에 또 부르면 거절해요)
URL = os.environ.get("BUJA_URL", "http://localhost:4173/")
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out"); os.makedirs(OUT, exist_ok=True)
LAUNCH = {"args": ["--no-sandbox"], **({"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {})}
KST = timezone(timedelta(hours=9))
bad = []
def log(name, ok, info=""):
    print("✅" if ok else "❌", name, info, flush=True)
    if not ok: bad.append(name)
flat = lambda s: " ".join(s.split())
COIN = "()=>window.__store.get('ledgers/shared_household/config/coin')??null"
# 산 가격: 1/16 = 5,000만 · 1/17 = 4,000만 · 그 밖 6,000만
DAY_PRICE = {"2027-01-16": 50_000_000, "2027-01-17": 40_000_000}

class Upbit:
    """가짜 업비트: 부른 시각(앱의 시계)을 적어두고 10초 안이면 429"""
    def __init__(self, pg): self.pg, self.calls, self.refused, self.price, self.down, self.ws_down, self.sock = pg, [], 0, 55_000_000, False, False, None
    async def gate(self, what):
        t = await self.pg.evaluate("window.__up.shift() ?? Date.now()")  # 앱이 부른 바로 그 시각 (답하는 사이에 시계가 가요)
        last = self.calls[-1][0] if self.calls else 0
        if self.down or t - last < 10_000:
            self.refused += 0 if self.down else 1; return None
        self.calls.append((t, what)); return t
    def candle(self, start):
        k = start.astimezone(KST); p = DAY_PRICE.get(k.strftime("%Y-%m-%d"), 60_000_000) if k.strftime("%H:%M") == "14:30" else self.price
        return {"market": "KRW-BTC", "candle_date_time_utc": start.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S"), "trade_price": p + 1000, "candle_acc_trade_price": p * 2, "candle_acc_trade_volume": 2}
    async def rest(self, route):
        u = route.request.url; t = await self.gate(u.split("/v1/")[1][:60])
        if t is None: return await route.fulfill(status=429, body="{}")   # CORS 머리글도 없어요 (진짜와 같게)
        h = {"access-control-allow-origin": "*"}
        if "/ticker" in u: return await route.fulfill(json=[{"trade_price": self.price, "signed_change_rate": 0.0123}], headers=h)
        q = dict(x.split("=") for x in u.split("?")[1].split("&")); n = int(q["count"])
        end = datetime.fromisoformat(q["to"].replace("Z", "+00:00")) - timedelta(microseconds=1) if "to" in q else datetime.fromtimestamp(t / 1000, timezone.utc)
        end = end.replace(minute=end.minute // 5 * 5, second=0, microsecond=0)
        await route.fulfill(json=[self.candle(end - timedelta(minutes=5 * i)) for i in range(n)], headers=h)
    async def ws(self, s):
        t = None if self.ws_down else await self.gate("ws")
        if t is None: return await s.close()
        def got(m): self.sock = s; self.tick()
        s.on_message(got)
    def tick(self, rate=0.0123):
        """진짜처럼 시세를 계속 보내요"""
        if not self.sock: return
        try: self.sock.send(json.dumps({"type": "ticker", "code": "KRW-BTC", "trade_price": self.price, "signed_change_rate": rate}).encode())
        except Exception: self.sock = None  # 앱이 끊었어요
SPY = """()=>{window.__up=[];const f=window.fetch,W=window.WebSocket;
window.fetch=(u,o)=>{if(String(u).includes('upbit'))window.__up.push(Date.now());return f(u,o)};
window.WebSocket=new Proxy(W,{construct(T,a){if(String(a[0]).includes('upbit'))window.__up.push(Date.now());return new T(...a)}})}"""

async def fresh(b, when, width, scheme, coin=None, me="태형"):
    ctx = await b.new_context(viewport={"width": width, "height": 932 if width == 430 else 844}, device_scale_factor=2, color_scheme=scheme, timezone_id="Asia/Seoul", locale="ko-KR")
    pg = await ctx.new_page(); pg.set_default_timeout(6000)
    pg.on("pageerror", lambda e: log("페이지 오류", False, str(e)[:160]))
    up = Upbit(pg)
    await ctx.route("https://api.upbit.com/**", up.rest); await ctx.route_web_socket("wss://api.upbit.com/**", up.ws)
    await pg.clock.install(time=f"{when}+09:00"); await pg.clock.resume()
    await pg.goto(URL); await pg.evaluate(SPY); await pg.wait_for_timeout(1800); pg.up = up
    await pg.evaluate("([m,t,c])=>{const S=window.__store,B='ledgers/shared_household/';S.set(B+'profiles/u1',{name:m,prefs:{theme:t}});S.set(B+'profiles/u2',{name:m==='태형'?'경은':'태형'});if(c)S.set(B+'config/coin',c);window.__fire();}", [me, scheme, coin])
    await pg.wait_for_timeout(600)
    return ctx, pg, up
async def skip(pg, sec):
    """시계를 앞으로. 한 번에 건너뛰면 가짜 업비트가 답하기 전에 앱의 10초 제한이 먼저 끝나서, 조금씩 가요"""
    if sec > 600: await pg.clock.run_for(sec * 1000)
    else:
        for left in range(sec, 0, -3): pg.up.tick(); await pg.clock.run_for(min(3, left) * 1000); await pg.wait_for_timeout(70)
    await pg.wait_for_timeout(350)
SEED = {"amount": 10000, "time": "14:30", "base": {"date": "2027-01-15", "won": 1000000, "qty": 0.02}, "from": "2027-01-16"}

async def flow(b, width, scheme):
    t = f"[{width}-{scheme}]"
    ctx, pg, up = await fresh(b, "2027-01-15T20:00:00", width, scheme)
    dlg = pg.locator("[role=dialog]"); alert = pg.locator("[role=alertdialog]"); card = pg.locator("[data-pane=cur] .coin-card")
    async def shot(n): await pg.screenshot(path=os.path.join(OUT, f"{width}-{scheme}_coin_{n}.png"))
    async def overflow(name):
        o = await pg.evaluate("()=>{const d=document.querySelector('[role=dialog] [data-scroller]');return [document.documentElement.scrollWidth-innerWidth, d?d.scrollWidth-d.clientWidth:0]}")
        log(f"{t} {name} 옆으로 안 넘침", max(o) <= 0, str(o))
    async def ok():
        await pg.wait_for_timeout(300); x = flat(await alert.inner_text()); await alert.locator("button", has_text=re.compile("수정하기|지우기")).click(); await pg.wait_for_timeout(600); return x
    log(f"{t} 등록 전엔 카드도 연결도 없음", await card.count() == 0 and not up.calls)
    # 등록
    await pg.locator("[data-tab=me]").click(); await pg.wait_for_timeout(450); await pg.locator("#openCoinBtn").click(); await pg.wait_for_timeout(500)
    await pg.fill("#coinWon", "1000000"); await pg.locator("button[form=coinForm]").click(); await pg.wait_for_timeout(300)
    log(f"{t} 수량이 없으면 저장 안 됨", await pg.evaluate(COIN) is None)
    await pg.fill("#coinQty", "0.002"); await pg.fill("#coinAmount", "10000"); await pg.fill("#coinTime", "14:30"); await skip(pg, 12)
    await pg.locator("button[form=coinForm]").click(); await pg.wait_for_timeout(300)
    log(f"{t} 자릿수를 틀리면 막음", await pg.evaluate(COIN) is None and len(up.calls) == 1, str(len(up.calls)))
    await pg.fill("#coinTime", "14:32")  # 5분 단위로 내려요
    await pg.fill("#coinQty", "0.02"); await pg.wait_for_timeout(200)
    log(f"{t} 평균 매수가가 바로 보임", "50,000,000원" in await dlg.locator(".coin-avg").inner_text()); await shot("form"); await overflow("등록 창")
    await pg.locator("button[form=coinForm]").click(); await pg.wait_for_timeout(700)
    c = await pg.evaluate(COIN)
    log(f"{t} 오늘 산 것까지로 저장", c and c["base"] == {"date": "2027-01-15", "won": 1000000, "qty": 0.02} and c["from"] == "2027-01-16" and c["time"] == "14:30" and c["amount"] == 10000, str(c))
    await skip(pg, 12); x = flat(await dlg.inner_text())
    # 0.02 × 5,500만 = 110만 → +10만 (10%)
    log(f"{t} 등록하면 그 자리에서 비트코인 창", all(s in x for s in ["1,100,000원", "+100,000원 (+10.00%)", "0.02000000개", "50,000,000원", "55,000,000원 +1.23%", "1월 16일 오후 2:30"]), x[:260]); await shot("sheet"); await overflow("비트코인 창")
    await pg.keyboard.press("Escape"); await pg.wait_for_timeout(500); await pg.locator("[data-tab=home]").click(); await pg.wait_for_timeout(600)
    await skip(pg, 12); await card.scroll_into_view_if_needed(); x = flat(await card.inner_text())
    log(f"{t} 홈 금액 · 수익률", "1,100,000원 +100,000원 (+10.00%)" in x and "모은 돈 1,000,000원" in x and "평균 매수가 50,000,000원" in x, x); await shot("home"); await overflow("홈")
    # 실시간
    up.price = 45_000_000; up.tick(-0.02); await pg.clock.run_for(1100); await pg.wait_for_timeout(200); x = flat(await card.inner_text())
    log(f"{t} 시세가 바뀌면 바로 · 잃으면 파랑", "900,000원 -100,000원 (-10.00%)" in x and "text-toss-blue" in await card.locator(".coin-profit").get_attribute("class"), x); await shot("loss")
    log(f"{t} 10초에 한 번만 부름", up.refused == 0, f"{len(up.calls)}번")
    await ctx.close()

async def fill(b):
    # 며칠 만에 열면 빠진 날을 모두: 1/16 5,000만 · 1/17 4,000만 · 1/18 6,000만
    ctx, pg, up = await fresh(b, "2027-01-18T15:00:00", 390, "light", SEED)
    for _ in range(6): await skip(pg, 12)
    c = await pg.evaluate(COIN); d = c.get("days", {})
    log("빠진 날을 그 시각 가격으로", {k: v["p"] for k, v in d.items()} == {"2027-01-16": 50_000_000, "2027-01-17": 40_000_000, "2027-01-18": 60_000_000}, str(d))
    log("산 수량", [d[k]["q"] for k in sorted(d)] == [0.0002, 0.00025, 0.00016667], str(d)); log("부르는 간격", up.refused == 0, str([x[1] for x in up.calls]))
    card = pg.locator("[data-pane=cur] .coin-card"); x = flat(await card.inner_text())
    # 103만 · 0.02061667 × 5,500만 = 1,133,916
    log("쌓은 날까지 더한 금액", "1,133,916원 +103,916원 (+10.09%)" in x and "모은 돈 1,030,000원" in x, x)
    await card.locator(".coin-tile").click(); await pg.wait_for_timeout(500); dlg = pg.locator("[role=dialog]")
    log("산 기록은 최근 것부터", [await r.get_attribute("data-day") for r in await dlg.locator(".coin-day").all()] == ["2027-01-18", "2027-01-17", "2027-01-16"]); log("예상값이라고 알림", "그 뒤 3번은 예상값" in flat(await dlg.inner_text()))
    await pg.screenshot(path=os.path.join(OUT, "coin_days.png"))
    # 맞추기
    await dlg.locator(".coin-fit").click(); await pg.wait_for_timeout(400); await pg.fill("#coinWon", "1030009"); await pg.fill("#coinQty", "0.2061"); await dlg.get_by_role("button", name="맞추기", exact=True).click(); await pg.wait_for_timeout(300)
    log("맞출 때 자릿수가 틀리면 막음", (await pg.evaluate(COIN))["base"]["won"] == 1000000 and await pg.locator("[role=alertdialog]").count() == 0)
    await pg.fill("#coinQty", "0.0206"); await dlg.get_by_role("button", name="맞추기", exact=True).click(); await pg.wait_for_timeout(300)
    x = flat(await pg.locator("[role=alertdialog]").inner_text()); log("맞추기 전 확인 창", "1,030,000원 → 1,030,009원" in x, x); await pg.screenshot(path=os.path.join(OUT, "coin_fit.png")); await pg.locator("[role=alertdialog] button", has_text="수정하기").click(); await pg.wait_for_timeout(600)
    c = await pg.evaluate(COIN); log("맞춘 날 뒤로 두 번 안 셈", c["base"] == {"date": "2027-01-18", "won": 1030009, "qty": 0.0206} and "1,030,009원" in await dlg.locator(".coin-won").inner_text() and len(c["days"]) == 3, str(c["base"]))
    # 고치기 · 멈추기 · 지우기
    await dlg.get_by_role("button", name="모으기 고치기").click(); await pg.wait_for_timeout(500); await pg.fill("#coinAmount", "30000"); await pg.locator("button[form=coinForm]").click(); await pg.wait_for_timeout(300)
    x = flat(await pg.locator("[role=alertdialog]").inner_text()); log("고치기 확인 창", "10,000원 → 30,000원" in x, x); await pg.locator("[role=alertdialog] button", has_text="수정하기").click(); await pg.wait_for_timeout(600)
    c = await pg.evaluate(COIN); log("금액만 바뀜", c["amount"] == 30000 and c["time"] == "14:30" and c["from"] == "2027-01-16", str(c["amount"]))
    await pg.locator("[role=dialog]").last.get_by_role("button", name="모으기 고치기").click(); await pg.wait_for_timeout(500); await pg.screenshot(path=os.path.join(OUT, "coin_edit.png"))
    await pg.locator("#coinPause").click(); await pg.wait_for_timeout(400); log("멈추기", (await pg.evaluate(COIN)).get("until") == "2027-01-18")
    await skip(pg, 86400); await skip(pg, 40); log("멈춘 동안 안 쌓임", len((await pg.evaluate(COIN))["days"]) == 3)
    await pg.locator("#coinPause").click(); await pg.wait_for_timeout(400); c = await pg.evaluate(COIN); log("다시 시작하면 다음 날부터", "until" not in c and c["from"] == "2027-01-20", str(c["from"]))
    await pg.get_by_role("button", name="지우기", exact=True).last.click(); await pg.wait_for_timeout(300); await pg.locator("[role=alertdialog] button", has_text="지우기").click(); await pg.wait_for_timeout(800)
    log("지우면 홈에서도 사라짐", await pg.evaluate(COIN) is None and await card.count() == 0 and await pg.locator("[role=dialog]:not([aria-hidden])").count() == 0)
    await pg.get_by_role("button", name="되돌리기").click(); await pg.wait_for_timeout(600); c = await pg.evaluate(COIN); log("되돌리기", c and c["base"]["won"] == 1030009 and len(c["days"]) == 3 and await card.count() == 1)
    await ctx.close()

async def more(b):
    # 웹소켓만 막혀도 오래된 날이 쌓임 · 쌓는 중엔 고치기 · 멈추기를 막음
    ctx, pg, up = await fresh(b, "2027-01-18T15:00:00", 390, "light"); up.ws_down = True
    await pg.evaluate("(c)=>{window.__store.set('ledgers/shared_household/config/coin',c);window.__fire()}", SEED); await pg.wait_for_timeout(500)
    await pg.locator("[data-pane=cur] .coin-tile").click(); await pg.wait_for_timeout(400); await pg.get_by_role("button", name="모으기 고치기").click(); await pg.wait_for_timeout(500)
    await pg.locator("#coinPause").click(); await pg.wait_for_timeout(300); log("쌓는 중엔 멈추기를 막음", "until" not in await pg.evaluate(COIN) and "아직 쌓는 중" in await pg.locator("body").inner_text())
    await pg.fill("#coinAmount", "30000"); await pg.locator("button[form=coinForm]").click(); await pg.wait_for_timeout(300); log("쌓는 중엔 금액도 못 바꿈", (await pg.evaluate(COIN))["amount"] == 10000)
    for _ in range(10): await skip(pg, 15)
    log("웹소켓만 막혀도 빠진 날을 쌓음", len((await pg.evaluate(COIN)).get("days", {})) == 3 and up.refused == 0, f"{list((await pg.evaluate(COIN)).get('days', {}))} · 거절 {up.refused} · {[x[1][-32:] for x in up.calls]}"); await ctx.close()
    # 저장 공간을 못 쓰는 폰에서도 10초 간격
    ctx, pg, up = await fresh(b, "2027-01-15T20:00:00", 390, "light"); await pg.evaluate("()=>{Storage.prototype.setItem=()=>{throw new Error('x')};Storage.prototype.getItem=()=>null}"); up.down = True; seen = []
    pg.on("request", lambda r: seen.append(r.url) if "upbit" in r.url else None)
    await pg.evaluate("(c)=>{window.__store.set('ledgers/shared_household/config/coin',c);window.__fire()}", {**SEED, "base": {**SEED["base"], "date": "2027-01-13"}, "from": "2027-01-14"})
    for _ in range(4): await skip(pg, 15)
    log("저장 공간이 없어도 마구 안 부름", len(seen) <= 6, f"1분에 {len(seen)}번"); await ctx.close()

async def edge(b):
    # 켜둔 채 사는 시각이 지나면
    ctx, pg, up = await fresh(b, "2027-01-16T14:33:00", 390, "light", SEED)
    await skip(pg, 60); log("5분이 지나기 전엔 안 쌓음", not (await pg.evaluate(COIN)).get("days"))
    await pg.locator("[data-pane=cur] .coin-tile").click(); await pg.wait_for_timeout(400); await pg.locator(".coin-fit").click(); await pg.wait_for_timeout(300); await pg.fill("#coinWon", "1010000"); await pg.fill("#coinQty", "0.0202")
    await pg.get_by_role("button", name="맞추기", exact=True).click(); await pg.wait_for_timeout(300); log("사는 중엔 맞추기를 막음", (await pg.evaluate(COIN))["base"]["won"] == 1000000 and "몇 분 뒤" in await pg.locator("body").inner_text())
    await skip(pg, 180); await pg.get_by_role("button", name="맞추기", exact=True).click(); await pg.wait_for_timeout(300); log("적는 사이에 샀으면 금액을 다시 보게", (await pg.evaluate(COIN))["base"]["won"] == 1000000 and "다시 확인해 주세요" in await pg.locator("body").inner_text())
    await skip(pg, 15); d = (await pg.evaluate(COIN)).get("days", {}); log("켜둔 채 지나도 쌓임", list(d) == ["2027-01-16"], f"{d} · 거절 {up.refused} · {[x[1][-32:] for x in up.calls]} · {await pg.evaluate('new Date().toString()')}"); await ctx.close()
    # 내역 탭에서도 쌓이고, 현재가 연결은 홈에서만
    ctx, pg, up = await fresh(b, "2027-01-15T20:00:00", 390, "light", {**SEED})
    await pg.locator("[data-tab=list]").click(); await pg.wait_for_timeout(400); n = len(up.calls); await skip(pg, 60); log("다른 탭에선 안 부름", len(up.calls) == n, f"{n}번"); await ctx.close()
    # 웹소켓이 막히면 REST로 · 다 막히면 앱은 그대로
    ctx, pg, up = await fresh(b, "2027-01-15T20:00:00", 390, "dark", SEED); up.ws_down = True
    await pg.evaluate("localStorage.clear()"); await pg.reload(); await pg.evaluate(SPY); await pg.wait_for_timeout(1500); await pg.evaluate("(c)=>{window.__store.set('ledgers/shared_household/config/coin',c);window.__fire()}", SEED); await pg.wait_for_timeout(500)
    for _ in range(6): await skip(pg, 12)
    x = flat(await pg.locator("[data-pane=cur] .coin-card").inner_text()); log("웹소켓이 안 되면 다른 길로", "1,100,000원" in x, x); await ctx.close()
    ctx, pg, up = await fresh(b, "2027-01-15T20:00:00", 320, "dark"); up.down = True
    await pg.evaluate("(c)=>{window.__store.set('ledgers/shared_household/config/coin',c);window.__fire()}", SEED)
    for _ in range(3): await skip(pg, 30)
    x = flat(await pg.locator("[data-pane=cur] .coin-card").inner_text()); log("업비트가 안 되면 모은 돈만", "시세 받는 중" in x and "1,000,000원" in x and "NaN" not in x, x); await pg.locator("[data-pane=cur] .coin-card").scroll_into_view_if_needed(); await pg.screenshot(path=os.path.join(OUT, "coin_down.png")); await ctx.close()

async def main():
    t0 = time.time()
    async with async_playwright() as p:
        b = await p.chromium.launch(**LAUNCH)
        for job in (lambda: flow(b, 430, "light"), lambda: flow(b, 320, "dark"), lambda: fill(b), lambda: more(b), lambda: edge(b)):
            try: await job()
            except Exception as e: log("점검이 멈춤", False, repr(e)[:400])
        await b.close()
    print("ALL OK" if not bad else f"FAILED: {bad}", f"{time.time()-t0:.0f}초"); sys.exit(1 if bad else 0)
asyncio.run(main())
