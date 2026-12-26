import asyncio, json, os, random, re, sys, time
from playwright.async_api import async_playwright
# 🐒 마구 누르기 점검: 가짜 DB 앱에서 아무거나 마구 눌러보며 오류 · 앱 밖으로 나감 · 이상한 글자 · 깨진 기록을 찾아요.
# 무작위지만 '씨앗 번호'가 같으면 똑같이 다시 돌아요 → 걸린 것마다 씨앗 · 몇 번째 · 직전 조작 · 스크린샷을 남겨요.
#   python3 e2e/scripts/monkey.py                 # 기본: 씨앗 4개(430 · 390 · 360 · 320px) × 600번
#   MONKEY_STEPS=2000 MONKEY_SEEDS=7,8 python3 e2e/scripts/monkey.py
#   MONKEY_SEEDS=812 MONKEY_WIDTHS=390 MONKEY_STEPS=140 python3 e2e/scripts/monkey.py   # 걸린 것 다시 돌려보기
# 결과: out/monkey_report.json · out/monkey_*.png · 걸린 게 있으면 "❌ 걸린 것 N가지" (없으면 "ALL OK")
URL = os.environ.get("BUJA_URL", "http://localhost:4173/")
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out"); os.makedirs(OUT, exist_ok=True)
LAUNCH = {"args": ["--no-sandbox"], **({"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {})}
STEPS = int(os.environ.get("MONKEY_STEPS", "600"))
WIDTHS = [int(w) for w in os.environ.get("MONKEY_WIDTHS", "430,390,360,320").split(",")]
SEEDS = [int(s) for s in os.environ.get("MONKEY_SEEDS", "1,2,3,4").split(",")]
BULK = int(os.environ.get("MONKEY_BULK", "20"))

# 넣어볼 이상한 값들 (금액 칸 · 글자 칸 둘 다)
WEIRD = ["", "0", "-5000", "99999999999", "1+2*", "3000*1.5", "10000/3", "1e9", "１２０００", "12,000", " 5000 ", "abc", "😀🎉", "가" * 60,
         "<b>x</b>", "0.5", "-0", "00012", "=SUM(A1)", "\\n", "1/0", "2026-02-31"]
# 누르면 안 되는 것 (앱을 새로 띄우거나 바깥으로 나가는 버튼 · 점검 대상이 아님)
SKIP_TEXT = re.compile(r"로그아웃|지금 업데이트|새로 고침|새로고침|다운로드|CSV|내보내기")
# 오류로 안 보는 콘솔 글 (이 점검 환경엔 인터넷이 없어서 생기는 것)
NOISE = re.compile(r"Failed to load resource|ERR_|Failed to fetch|NetworkError|알림|push|workers\.dev|googleapis|gstatic|service ?worker|sw\.js|Notification", re.I)
# 화면에 보이면 안 되는 글자
BAD_TEXT = re.compile(r"\bNaN\b|undefined|\bInfinity\b|\[object Object\]|\bnull\s*원|-0원|Invalid Date")

SEED_JS = """(bulk) => { const S=window.__store, B='ledgers/shared_household/';
  S.set(B+'profiles/u1',{name:'태형', prefs:{periodMode:'month'}}); S.set(B+'profiles/u2',{name:'경은'});
  S.set(B+'config/defaultBudget',{income:4000000, foodIngredients:400000, foodDining:300000, foodCafe:100000, livingTransport:150000, livingOther:200000, livingReserve:100000, grp_LIVING:600000, v29:true});
  S.set(B+'config/categories',{custom:[{key:'c_book1',label:'도서',group:'LIVING',paced:false},{key:'c_pet01',label:'반려동물',group:'EXTRA',emoji:'🐶'}],
    groups:[{key:'EXTRA',label:'취미'}], reserveFrom:['c_book1'], hidden:[], overrides:{}, order:[], noBudget:['livingTelecom']});
  const now=new Date(), ym=now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0'), d=(n)=>ym+'-'+String(Math.min(n, now.getDate())).padStart(2,'0');
  S.delete(B+'months/'+ym);
  const add=(id,day,cat,amt,extra={})=>S.set(B+'transactions/'+id,{date:d(day),yearMonth:ym,category:cat,amount:amt,memo:id,spender:'태형',createdBy:'u1',createdAt:day*1000,...extra});
  add('마트',2,'foodIngredients',52000); add('카페',2,'foodCafe',6500); add('치킨',3,'foodDining',28000,{spender:'경은',createdBy:'u2'});
  add('지하철',3,'livingTransport',1450); add('회사점심',3,'foodDining',12000,{company:true}); add('상품권밥',4,'foodDining',20000,{gift:true});
  add('다이소',5,'livingOther',8000); add('책',5,'c_book1',18000); add('사료',6,'c_pet01',35000); add('축의금',6,'livingEvents',100000);
  add('마트환불',6,'foodIngredients',-12000,{refundOf:'마트'});
  S.set(B+'goals/btc',{name:'비트코인', emoji:'📈', target:10000000, saved:500000, history:[{at:new Date(ym+'-01').getTime(),amount:500000}], createdAt:new Date(ym+'-01').getTime()});
  window.__fire(); }"""

# 지금 맨 위 창(있으면 그 안) 안에서 누를 수 있는 것들 (보이는 것만) → data-mk 번호를 붙여요
PICK_JS = r"""() => {
  document.querySelectorAll('[data-mk]').forEach(e => e.removeAttribute('data-mk'));
  const modal = [...document.querySelectorAll('[role=alertdialog],[role=dialog]')].filter(d => d.getAttribute('aria-hidden') !== 'true').pop();
  const root = modal || document.body;
  const sel = 'button, [role=tab], [role=button], a[href], input, textarea, select, summary, label[for]';
  const out = [];
  root.querySelectorAll(sel).forEach((e) => {
    if (e.disabled || e.type === 'file' || e.type === 'hidden') return;
    if (e.tagName === 'A' && /^https?:/.test(e.getAttribute('href') || '') && !e.href.startsWith(location.origin)) return;
    const r = e.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return;
    const cs = getComputedStyle(e);
    if (cs.visibility === 'hidden' || cs.display === 'none' || cs.pointerEvents === 'none') return;
    const label = (e.getAttribute('aria-label') || e.textContent || e.placeholder || e.id || e.name || e.className || e.tagName).replace(/\s+/g, ' ').trim().slice(0, 28);
    const kind = e.tagName === 'INPUT' || e.tagName === 'TEXTAREA' ? 'input:' + (e.type || 'text') : e.tagName === 'SELECT' ? 'select' : 'tap';
    out.push({ i: out.length, label, kind, handle: e.classList.contains('sort-handle') || e.classList.contains('group-handle') });
    e.setAttribute('data-mk', String(out.length - 1));
  });
  return { modal: !!modal, sheet: !!modal && modal.getAttribute('role') === 'dialog',
    confirm: !!modal && modal.matches('[role=alertdialog]:not([aria-labelledby=couponAlertTitle])'), title: modal ? (modal.querySelector('h3,h2')?.textContent || '').trim().slice(0, 24) : '', list: out };
}"""

# 화면 상태 점검 (매 조작 뒤)
CHECK_JS = r"""() => {
  const out = {};
  out.text = (document.body.innerText || '');
  const bad = out.text.match(/\bNaN\b|undefined|\bInfinity\b|\[object Object\]|\bnull\s*원|-0원|Invalid Date/);
  out.bad = bad ? out.text.slice(Math.max(0, bad.index - 30), bad.index + 30).replace(/\s+/g, ' ') : null;
  delete out.text;
  out.hscroll = document.documentElement.scrollWidth - window.innerWidth;
  const open = [...document.querySelectorAll('[role=dialog]')].filter(d => d.getAttribute('aria-hidden') !== 'true');
  out.dialogs = open.length;
  out.tabbar = !!document.querySelector('.tab-bar');
  // 📱 '뒤로' 기록이 창과 맞는지: 창이 없으면 맨 처음 기록, 창이 있으면 창 기록 위 (어긋나면 다음 '뒤로'에 앱 밖으로 나가요)
  // 확인 창("지울까요?")이 떠 있으면 맨 위는 확인 창 기록({layer:true})이에요 (backLayer.ts · 예전엔 이걸 몰라서 잘못 걸렸어요 · v3.2.159)
  const sheetState = (history.state && history.state.sheet) || 0, layerState = !!(history.state && history.state.layer);
  const confirmOpen = !!document.querySelector('[role=alertdialog]:not([aria-labelledby=couponAlertTitle])');
  const ok = confirmOpen ? layerState : !layerState && (open.length > 0) === (sheetState > 0);
  out.histMismatch = ok ? null : `창 ${open.length}개 · 확인 창 ${confirmOpen ? "있음" : "없음"} · 기록 ${JSON.stringify(history.state)}`;
  out.login = !!document.querySelector('input[type=password]');
  // 창 안 내용이 옆으로 넘치는지 (창 안은 가로 스크롤이 숨겨져 있어서 잘려 보여요)
  out.dlgOverflow = open.map(d => { const c = d.querySelector('.overflow-y-auto'); return c ? c.scrollWidth - c.clientWidth : 0; }).reduce((a, b) => Math.max(a, b), 0);
  return out;
}"""

# 저장된 기록이 멀쩡한지 (가끔)
DATA_JS = r"""() => {
  const S = window.__store, B = 'ledgers/shared_household/', bad = [];
  const fin = (v) => typeof v === 'number' && Number.isFinite(v);
  for (const [p, d] of S) {
    if (!p.startsWith(B)) continue;
    const k = p.slice(B.length);
    if (k.startsWith('transactions/')) {
      if (!fin(d.amount)) bad.push(k + ' amount=' + JSON.stringify(d.amount));
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date || '') || isNaN(new Date(d.date).getTime())) bad.push(k + ' date=' + d.date);
      else if (d.yearMonth !== d.date.slice(0, 7)) bad.push(k + ' yearMonth=' + d.yearMonth + ' date=' + d.date);
      if (typeof d.category !== 'string' || !d.category) bad.push(k + ' category=' + d.category);
    } else if (k.startsWith('months/') || k === 'config/defaultBudget') {
      for (const [f, v] of Object.entries(d)) if (typeof v === 'number' && !Number.isFinite(v)) bad.push(k + ' ' + f + '=' + v);
      for (const [f, v] of Object.entries(d)) if (typeof v === 'number' && v < 0 && f !== 'income') bad.push(k + ' ' + f + '=' + v + ' (음수 예산)');
    } else if (k.startsWith('goals/')) {
      if (!fin(d.saved) || !fin(d.target)) bad.push(k + ' saved=' + d.saved + ' target=' + d.target);
    } else if (k.startsWith('recurring/')) {
      if (!fin(d.amount) || !(d.day >= 1 && d.day <= 31)) bad.push(k + ' amount=' + d.amount + ' day=' + d.day);
    }
  }
  return bad;
}"""

def norm(s):
    return re.sub(r"\d+", "#", s)[:160]

async def run(seed, width, findings):
    rnd = random.Random(seed * 1000 + width)
    hist = []  # 직전 조작들
    async with async_playwright() as p:
        b = await p.chromium.launch(**LAUNCH)
        ctx = await b.new_context(viewport={"width": width, "height": 844}, device_scale_factor=1, has_touch=False)
        pg = await ctx.new_page(); pg.set_default_timeout(2500)
        errs = []
        pg.on("pageerror", lambda e: errs.append("페이지 오류: " + str(e).split("\n")[0][:200]))
        pg.on("console", lambda m: errs.append("콘솔 오류: " + m.text[:200]) if m.type == "error" and not NOISE.search(m.text) else None)
        pg.on("dialog", lambda d: (errs.append(f"브라우저 기본 창({d.type}): {d.message[:80]}"), asyncio.ensure_future(d.dismiss())))

        async def boot():
            await pg.goto(URL + (f"?bulk={BULK}" if BULK else "")); await pg.wait_for_timeout(1200)
            await pg.evaluate(SEED_JS, BULK); await pg.wait_for_timeout(500)

        async def found(kind, msg, step):
            key = kind + "|" + norm(msg)
            f = findings.get(key)
            if f:
                f["count"] += 1
                if len(f["more"]) < 3: f["more"].append({"seed": seed, "width": width, "step": step})
                return
            shot = f"monkey_{len(findings) + 1:02d}.png"
            try: await pg.screenshot(path=os.path.join(OUT, shot))
            except Exception: shot = None
            findings[key] = {"kind": kind, "msg": msg, "seed": seed, "width": width, "step": step, "count": 1, "shot": shot, "last": hist[-15:], "more": []}
            print(f"❌ [{kind}] {msg}  (씨앗 {seed} · {width}px · {step}번째)", flush=True)

        await boot()
        offline = False
        data_ok_until = 0
        for step in range(1, STEPS + 1):
            try:
                if not pg.url.startswith(URL.rstrip("/")):
                    await found("앱 밖으로 나감", f"주소가 {pg.url}", step); hist.append("(다시 띄움)"); await boot(); continue
                st = await pg.evaluate(PICK_JS)
                items = st["list"]
                r = rnd.random()
                where = f"[{st['title']}] " if st["modal"] else ""
                if r < 0.06:
                    act = "Esc"; await pg.keyboard.press("Escape")
                elif r < 0.10:
                    # 창(시트)이나 확인 창이 열려 있을 때만 (창이 없을 때 '뒤로'는 앱을 닫는 게 맞아요 · 홈 화면 앱도 같아요)
                    if st["sheet"] or st["confirm"]: act = "뒤로가기"; await pg.go_back(timeout=1500, wait_until="commit")
                    else: act = "Esc (창 없음)"; await pg.keyboard.press("Escape")
                elif r < 0.14:
                    t = rnd.choice(["home", "list", "analysis", "me"]); act = f"아래 탭 {t}"
                    if not st["modal"]: await pg.locator(f"[data-tab={t}]").click(timeout=1500)
                    else: act += " (창이 열려 있어 Esc)"; await pg.keyboard.press("Escape")
                elif r < 0.18:
                    dy = rnd.choice([-900, -400, 400, 900, 3000]); act = f"스크롤 {dy}"; await pg.mouse.wheel(0, dy)
                elif r < 0.22 and st["sheet"] and items:
                    # 창을 닫자마자 바로 뒤 화면 누르기 (닫히는 0.22초 사이에 누르는 손가락)
                    act = "Esc + 바로 누르기"; await pg.keyboard.press("Escape"); await pg.wait_for_timeout(rnd.choice([20, 60, 120]))
                    vis = await pg.evaluate("()=>{const r=[...document.querySelectorAll('button')].filter(b=>!b.closest('[role=dialog]')&&!b.closest('.tab-bar')).map(b=>b.getBoundingClientRect()).filter(r=>r.width>20&&r.top>60&&r.bottom<innerHeight-80);return r.map(x=>[x.x+x.width/2,x.y+x.height/2])}")
                    if vis: x, y = rnd.choice(vis); await pg.mouse.click(x, y)
                elif r < 0.235:
                    offline = not offline; act = "오프라인 " + ("켜기" if offline else "끄기")
                    await pg.evaluate("(o)=>{window.__offline=o; window.dispatchEvent(new Event(o?'offline':'online')); window.__fire()}", offline)
                elif not items:
                    act = "(누를 게 없음) Esc"; await pg.keyboard.press("Escape")
                else:
                    it = rnd.choice(items)
                    if SKIP_TEXT.search(it["label"]):
                        hist.append(f"{step}: (건너뜀) {it['label']}"); continue
                    loc = pg.locator(f'[data-mk="{it["i"]}"]')
                    if it["kind"].startswith("input"):
                        v = rnd.choice(WEIRD) if rnd.random() < 0.6 else str(rnd.choice([1000, 5000, 12000, 30000, 250000]))
                        typ = it["kind"].split(":")[1]
                        if typ in ("checkbox", "radio"):
                            act = f"체크 {it['label']}"; await loc.click(timeout=1500)
                        elif typ in ("date", "month", "time", "range", "color"):
                            act = f"{typ} 칸 {it['label']}"; await loc.click(timeout=1500)
                        else:
                            act = f"입력 {it['label']} ← {v[:20]!r}"
                            await loc.click(timeout=1500); await pg.keyboard.press("Control+A"); await pg.keyboard.insert_text(v)
                            if rnd.random() < 0.4: act += " + Enter"; await pg.keyboard.press("Enter")
                    elif it["kind"] == "select":
                        opts = await loc.evaluate("e=>[...e.options].map(o=>o.value)")
                        v = rnd.choice(opts) if opts else ""; act = f"고르기 {it['label']} ← {v}"; await loc.select_option(v, timeout=1500)
                    elif it["handle"]:
                        bb = await loc.bounding_box()
                        if bb:
                            dy = rnd.choice([-200, -80, 60, 150, 400]); act = f"끌기 {it['label']} {dy}px"
                            x, y = bb["x"] + bb["width"] / 2, bb["y"] + bb["height"] / 2
                            await pg.mouse.move(x, y); await pg.mouse.down()
                            for k in range(1, 7): await pg.mouse.move(x, y + dy * k / 6); await pg.wait_for_timeout(20)
                            await pg.mouse.up()
                        else: act = "끌기 (안 보임)"
                    else:
                        await loc.scroll_into_view_if_needed(timeout=1500)
                        bb = await loc.bounding_box()
                        if not bb: hist.append(f"{step}: (안 보임) {it['label']}"); continue
                        x, y = bb["x"] + bb["width"] / 2, bb["y"] + bb["height"] / 2
                        if rnd.random() < 0.12:
                            act = f"두 번 누르기 {it['label']}"; await pg.mouse.click(x, y); await pg.wait_for_timeout(70); await pg.mouse.click(x, y)
                        else:
                            act = f"누르기 {it['label']}"; await pg.mouse.click(x, y)
                hist.append(f"{step}: {where}{act}")
                if os.environ.get("MONKEY_LOG"): print("  ", hist[-1], flush=True)
                await pg.wait_for_timeout(rnd.choice([60, 120, 250, 400]))
                # ── 점검 ──
                while errs:
                    await found("오류", errs.pop(0), step)
                if not pg.url.startswith(URL.rstrip("/")):
                    await found("앱 밖으로 나감", f"주소가 {pg.url}", step); hist.append("(다시 띄움)"); await boot(); continue
                c = await pg.evaluate(CHECK_JS)
                if c["bad"]: await found("이상한 글자", c["bad"], step)
                if c["hscroll"] > 1: await found("가로로 넘침", f"화면이 옆으로 {c['hscroll']}px 넘쳐요", step)
                if c["dlgOverflow"] > 1: await found("창 안 가로 넘침", f"창 내용이 옆으로 {c['dlgOverflow']}px 넘쳐서 잘려요", step)
                if c["dialogs"] > 1: await found("창 겹침", f"창이 {c['dialogs']}개 동시에 열려 있어요", step)
                if c["histMismatch"]:
                    await pg.wait_for_timeout(400)  # 기록 되돌리기는 조금 늦게 끝나요 → 다시 보고도 어긋나면
                    c2 = await pg.evaluate(CHECK_JS)
                    if c2["histMismatch"]: await found("뒤로 기록 어긋남", "다음 '뒤로'에 앱 밖으로 나가거나 창이 안 닫혀요 (" + c2["histMismatch"] + ")", step)
                if not c["tabbar"] and not c["login"]: await found("화면 사라짐", "아래 탭이 없어요 (흰 화면?)", step)
                if step >= data_ok_until and step % 20 == 0:
                    for msg in await pg.evaluate(DATA_JS): await found("깨진 기록", msg, step)
            except Exception as e:
                msg = str(e).split("\n")[0][:160]
                hist.append(f"{step}: (조작 실패: {msg[:60]})")
                if "Target page, context or browser has been closed" in msg: break
        # 끝: 남은 오류 · 기록
        while errs: await found("오류", errs.pop(0), STEPS)
        try:
            for msg in await pg.evaluate(DATA_JS): await found("깨진 기록", msg, STEPS)
        except Exception: pass
        await b.close()

async def main():
    findings = {}
    t0 = time.time()
    # 씨앗마다 화면 너비를 돌아가며 (씨앗 1 → 430px, 2 → 390px …)
    for i, s in enumerate(SEEDS):
        w = WIDTHS[i % len(WIDTHS)]
        print(f"── 씨앗 {s} · {w}px · {STEPS}번", flush=True)
        await run(s, w, findings)
    rep = sorted(findings.values(), key=lambda f: -f["count"])
    with open(os.path.join(OUT, "monkey_report.json"), "w") as fp: json.dump(rep, fp, ensure_ascii=False, indent=1)
    print(f"\n🐒 {len(SEEDS) * STEPS}번 눌러봤어요 · {int(time.time() - t0)}초")
    print("ALL OK" if not rep else f"❌ 걸린 것 {len(rep)}가지 (out/monkey_report.json)")

if __name__ == "__main__":
    asyncio.run(main())
