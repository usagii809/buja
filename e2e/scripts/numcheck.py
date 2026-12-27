import asyncio, os, re, sys
from playwright.async_api import async_playwright
# 🔢 숫자 맞추기 점검: 화면에 보이는 금액끼리, 그리고 저장된 기록으로 따로 계산한 값과 맞는지 봐요.
#  1) 홈 '💸 지출' · 식비 · ✉️ 경조사비 = 저장된 기록으로 직접 센 값 (회사 돈 · 상품권 · 12월부터 정기 결제는 빼고, 환불은 빼서)
#  2) 다른 기기에서 기록이 들어오면(추가 · 회사 돈 · 상품권 · 경조사비 · 환불 · 예비비 항목) 숫자가 정확히 그만큼만 움직이는지
#  3) 🧾 금액이 보이는 곳을 누르면 나오는 내역의 합계가 누른 곳에 보이던 금액 중 하나인지 (홈 · 내역 · 분석 4칸 · 지난 달)
#  4) 내역 탭 '○건 · ○원' = 직접 센 값
# 결과: 걸린 게 없으면 "ALL OK", 있으면 "❌ …" 줄과 out/numcheck_*.png
#   python3 e2e/scripts/numcheck.py            (화면 너비: NUMBERS_WIDTH=390)
URL = os.environ.get("BUJA_URL", "http://localhost:4173/")
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out"); os.makedirs(OUT, exist_ok=True)
LAUNCH = {"args": ["--no-sandbox"], **({"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {})}
WIDTH = int(os.environ.get("NUMBERS_WIDTH", "390"))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from monkey import DATA_JS, SEED_JS  # 마구 누르기와 같은 기록 묶음 (회사 돈 · 상품권 · 환불 · 경조사비 · 예비비 · 묶음 예산 · 추가 묶음)

problems = []
def bad(name, info, shot=None):
    problems.append(name); print("❌", name, info, flush=True)
def ok(name, info=""):
    print("✅", name, info, flush=True)

def amounts(text):
    """'1,234원' · '1만 2,300원' · '50만원' · '-5,000원' → 숫자들"""
    out = []
    for m in re.finditer(r"(-?)(?:(\d[\d,]*)만\s?)?(\d[\d,]*)?원", text):
        if not m.group(2) and not m.group(3): continue
        man = int(m.group(2).replace(",", "")) if m.group(2) else 0
        rest = int(m.group(3).replace(",", "")) if m.group(3) else 0
        out.append((-1 if m.group(1) else 1) * (man * 10000 + rest))
    return out

# 저장된 기록으로 직접 세기 (앱 계산을 쓰지 않고 CLAUDE.md 규칙대로)
ORACLE_JS = r"""(ym) => {
  const S = window.__store, B = 'ledgers/shared_household/';
  const cfg = S.get(B + 'config/categories') || {};
  const groupOf = (k) => {
    const c = (cfg.custom || []).find((x) => x.key === k);
    if (c) return c.group;
    const o = (cfg.overrides || {})[k];
    if (o && o.group) return o.group;
    return k.startsWith('food') ? 'FOOD' : k.startsWith('essential') ? 'ESSENTIALS' : 'LIVING';
  };
  const out = { all: 0, food: 0, events: 0, n: 0, household: 0, company: 0, gift: 0 };
  for (const [p, t] of S) {
    if (!p.startsWith(B + 'transactions/') || t.yearMonth !== ym) continue;
    const amt = Number(t.amount) || 0;
    // ↩️ 같은 날 결제에 합친 환불은 내역 건수에서 빠져요 (v3.1.114 · 금액은 그대로)
    const orig = amt < 0 && t.refundOf ? S.get(B + 'transactions/' + t.refundOf) : null;
    if (!(orig && orig.date === t.date && (Number(orig.amount) || 0) > 0)) out.n++;
    if (t.company) { out.company += amt; continue; }
    if (t.gift) { out.gift += amt; continue; }
    out.household += amt;
    if (t.auto && ym >= '2026-12') continue;               // 🔁 정기 결제는 고정지출 (12월부터)
    if (t.category === 'livingEvents') { out.events += amt; continue; } // ✉️ 경조사비는 가용 예산 밖
    out.all += amt;
    if (groupOf(t.category) === 'FOOD') out.food += amt;
  }
  return out;
}"""

READ_HOME_JS = r"""() => {
  const box = (pred) => [...document.querySelectorAll('[aria-label$="쓴 내역 보기"]')].find(pred);
  const spent = (el) => { if (!el) return null; const m = el.innerText.match(/([\d,]+)원 썼어요/); return m ? Number(m[1].replace(/,/g, '')) : null; };
  const all = box((e) => e.getAttribute('aria-label').startsWith('지출'));
  const food = box((e) => !e.getAttribute('aria-label').startsWith('지출'));
  const ev = [...document.querySelectorAll('button')].find((b) => /경조사비 [\d,]+원/.test(b.innerText) && b.innerText.includes('✉️'));
  const evm = ev && ev.innerText.match(/경조사비 ([\d,]+)원/);
  return { all: spent(all), food: spent(food), events: evm ? Number(evm[1].replace(/,/g, '')) : 0, title: document.querySelector('h2')?.innerText };
}"""

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(**LAUNCH)
        ctx = await b.new_context(viewport={"width": WIDTH, "height": 844}, device_scale_factor=1)
        pg = await ctx.new_page(); pg.set_default_timeout(4000)
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        await pg.goto(URL + "?bulk=20"); await pg.wait_for_timeout(1300)
        await pg.evaluate(SEED_JS, 20); await pg.wait_for_timeout(900)

        async def close_all():
            for _ in range(5):
                ad = pg.locator("[role=alertdialog] button", has_text="취소")
                if await ad.count(): await ad.first.click(); await pg.wait_for_timeout(250); continue
                if await pg.locator("[role=dialog]").count() == 0: return
                await pg.keyboard.press("Escape"); await pg.wait_for_timeout(300)
        async def tab(name, sub=None):
            await close_all()
            try: await pg.locator(f"[data-tab={name}]").click()
            except Exception:
                await pg.screenshot(path=os.path.join(OUT, "numcheck_tabfail.png")); print("DBG dialogs", await pg.evaluate("()=>[...document.querySelectorAll('[role=dialog],[role=alertdialog]')].map(d=>d.outerHTML.slice(0,150))")); raise
            await pg.wait_for_timeout(450)
            if sub: await pg.locator(f"[data-sub={sub}]").click(); await pg.wait_for_timeout(450)
        start_ids = await pg.evaluate("()=>[...window.__store.keys()].filter(p=>p.includes('/transactions/'))")
        ym_now = await pg.evaluate("()=>{const n=new Date();return n.getFullYear()+'-'+String(n.getMonth()+1).padStart(2,'0')}")

        # ── 1) 홈 숫자 = 직접 센 값 ──
        async def home_vs_oracle(ym, label):
            await tab("home")
            month_btn = pg.get_by_role("button", name="이번 달", exact=True)
            if await month_btn.count(): await month_btn.first.click(); await pg.wait_for_timeout(300)
            h = await pg.evaluate(READ_HOME_JS); o = await pg.evaluate(ORACLE_JS, ym)
            for k, name in (("all", "💸 지출"), ("food", "식비"), ("events", "✉️ 경조사비")):
                if h[k] is None: bad(f"[{label}] 홈 {name} 칸을 못 읽었어요", str(h)); continue
                (ok if h[k] == o[k] else bad)(f"[{label}] 홈 {name} = 직접 센 값", f"화면 {h[k]:,} · 기록 {o[k]:,}")
            return h, o

        h0, o0 = await home_vs_oracle(ym_now, "이번 달")

        # ── 2) 다른 기기에서 들어온 기록만큼만 움직이는지 ──
        ADD = """([id, cat, amt, extra]) => { const n=new Date(), ym=n.getFullYear()+'-'+String(n.getMonth()+1).padStart(2,'0'), d=ym+'-'+String(n.getDate()).padStart(2,'0');
          window.__store.set('ledgers/shared_household/transactions/'+id, {date:d, yearMonth:ym, category:cat, amount:amt, memo:id, spender:'경은', createdBy:'u2', createdAt:Date.now(), ...extra}); window.__fire(); }"""
        cases = [
            ("외식 +5,000", ["n_dine", "foodDining", 5000, {}], {"all": 5000, "food": 5000, "events": 0}),
            ("🏢 회사 돈 +5,000", ["n_comp", "foodDining", 5000, {"company": True}], {"all": 0, "food": 0, "events": 0}),
            ("🎁 상품권 +5,000", ["n_gift", "foodCafe", 5000, {"gift": True}], {"all": 0, "food": 0, "events": 0}),
            ("✉️ 경조사비 +50,000", ["n_evt", "livingEvents", 50000, {}], {"all": 0, "food": 0, "events": 50000}),
            ("↩️ 식재료 환불 -3,000", ["n_ref", "foodIngredients", -3000, {"refundOf": "마트"}], {"all": -3000, "food": -3000, "events": 0}),
            ("💰 도서(예비비에서) +7,000", ["n_book", "c_book1", 7000, {}], {"all": 7000, "food": 0, "events": 0}),
            ("🔁 정기 결제 기록 +9,900", ["n_auto", "c_pet01", 9900, {"auto": True, "recurringId": "x"}], {"all": 0, "food": 0, "events": 0}),
        ]
        prev = await pg.evaluate(READ_HOME_JS)
        for name, args, want in cases:
            await pg.evaluate(ADD, args); await pg.wait_for_timeout(500)
            cur = await pg.evaluate(READ_HOME_JS)
            got = {k: (cur[k] or 0) - (prev[k] or 0) for k in want}
            (ok if got == want else bad)(f"기록 들어오면: {name}", f"움직인 만큼 {got} · 기대 {want}")
            prev = cur
        # 고치기 · 지우기도 (금액 바꾸기 → 그 차이만, 지우기 → 원래대로)
        await pg.evaluate("()=>{const k='ledgers/shared_household/transactions/n_dine';const t=window.__store.get(k);window.__store.set(k,{...t,amount:8000});window.__fire()}"); await pg.wait_for_timeout(500)
        cur = await pg.evaluate(READ_HOME_JS)
        (ok if (cur["all"] - prev["all"], cur["food"] - prev["food"]) == (3000, 3000) else bad)("기록 고치기: 외식 5,000 → 8,000", f"{cur['all'] - prev['all']:,} · {cur['food'] - prev['food']:,}")
        prev = cur
        await pg.evaluate("()=>{['n_dine','n_comp','n_gift','n_evt','n_ref','n_book','n_auto'].forEach(i=>window.__store.delete('ledgers/shared_household/transactions/'+i));window.__fire()}"); await pg.wait_for_timeout(500)
        cur = await pg.evaluate(READ_HOME_JS)
        (ok if (cur["all"], cur["food"], cur["events"]) == (h0["all"], h0["food"], h0["events"]) else bad)("넣은 기록을 다 지우면 처음 숫자로", f"{(cur['all'], cur['food'], cur['events'])} · 처음 {(h0['all'], h0['food'], h0['events'])}")

        # ── 4) 내역 탭 머리 '○건 · ○원' ──
        async def list_vs_oracle(ym, label):
            await tab("list")
            s = await pg.locator(".list-summary").inner_text()
            o = await pg.evaluate(ORACLE_JS, ym)
            m = re.match(r"쓴 돈 (\d+)건 · ([\d,]+)원", s)
            if not m: bad(f"[{label}] 내역 머리를 못 읽었어요", s); return
            n, amt = int(m.group(1)), int(m.group(2).replace(",", ""))
            (ok if (n, amt) == (o["n"], o["household"]) else bad)(f"[{label}] 내역 머리 '○건 · ○원' = 직접 센 값", f"화면 {n}건 {amt:,} · 기록 {o['n']}건 {o['household']:,}")
            if (n, amt) != (o["n"], o["household"]) and os.environ.get("NB_DEBUG"):
                rows = await pg.evaluate("()=>[...document.querySelectorAll('.tx-row')].map(r=>r.innerText.replace(/\\s+/g,' ').slice(0,60))")
                print("   (보이는 줄)", len(rows)); [print("    ", r) for r in rows]
        await list_vs_oracle(ym_now, "이번 달")

        # ── 3) 누르면 나오는 내역 합계 = 누른 곳 금액 ──
        CANDS_JS = r"""() => {
          document.querySelectorAll('[data-nb]').forEach(e => e.removeAttribute('data-nb'));
          const out = [];
          document.querySelectorAll('main button, #root button, button').forEach((e) => {
            if (e.closest('.tab-bar') || e.closest('[role=dialog]') || e.closest('[data-nb]')) return;
            const t = e.innerText.replace(/\s+/g, ' ').trim();
            if (!/원/.test(t) || e.disabled) return;
            const r = e.getBoundingClientRect(); if (r.width < 4 || r.height < 4) return;
            e.setAttribute('data-nb', String(out.length)); out.push(t.slice(0, 90));
          });
          return out;
        }"""
        async def click_through(where):
            labels = await pg.evaluate(CANDS_JS)
            checked = 0
            for i, label in enumerate(labels):
                el = pg.locator(f'[data-nb="{i}"]')
                if await el.count() == 0: continue
                try:
                    # 가운데로 굴려서 (아래 탭 · 알림에 가리지 않게) 사람처럼 그 자리를 눌러요
                    await el.evaluate("e=>e.scrollIntoView({block:'center'})"); await pg.wait_for_timeout(150)
                    text = await el.inner_text()
                    bb = await el.bounding_box()
                    await pg.mouse.click(bb["x"] + bb["width"] / 2, bb["y"] + min(bb["height"] / 2, 30)); await pg.wait_for_timeout(500)
                except Exception as ex:
                    if os.environ.get("NB_DEBUG"): print("   (못 누름)", label[:40], str(ex).split(chr(10))[0][:100])
                    continue
                summ = pg.locator("[role=dialog] .tx-list-summary")
                if await summ.count():
                    s = await summ.inner_text()
                    total = amounts(s)[0] if amounts(s) else None
                    shown = amounts(text)
                    if text.strip().endswith("별도 ›"): shown = [sum(shown)]  # 🏢 · 🎁 · 📚 한 줄은 더한 값 = 내역 합계 (v3.2.171)
                    title = (await pg.locator("[role=dialog] h3").first.inner_text()).strip()
                    checked += 1
                    if total is not None and shown and total not in shown and -total not in shown:
                        shot = f"numcheck_{len(problems) + 1:02d}.png"
                        await pg.screenshot(path=os.path.join(OUT, shot))
                        bad(f"[{where}] 누른 곳 금액 ≠ 내역 합계: '{' '.join(text.split())[:50]}'", f"→ '{title}' 합계 {total:,} · 누른 곳 금액 {shown} ({shot})")
                await close_all()
                await pg.evaluate(CANDS_JS)  # 다시 번호 붙이기 (화면이 다시 그려졌을 수 있어요)
            ok(f"[{where}] 눌러서 내역 확인", f"{checked}곳")
        for where, t, sub in [("홈", "home", None), ("분석 › 예산", "analysis", "budget"), ("분석 › 비교", "analysis", "compare"), ("분석 › 흐름", "analysis", "trend"), ("분석 › 결산", "analysis", "report")]:
            await tab(t, sub); await click_through(where)

        # ── 지난 달도 같은 규칙 ──
        await tab("home")
        # 누르다 다른 달로 넘어갔을 수 있어요 (🧾 다른 달 숫자는 그 달 내역 탭으로) → 머리의 'YYYY년 M월'을 보고 이번 달로 돌아온 뒤 한 달 전으로
        shown_ym = lambda: pg.evaluate(r"()=>{const m=document.body.innerText.match(/(\d{4})년 (\d{1,2})월/);return m?m[1]+'-'+m[2].padStart(2,'0'):null}")
        for _ in range(24):
            cur = await shown_ym()
            if cur == ym_now: break
            await pg.get_by_role("button", name="다음 달" if cur < ym_now else "이전 달").first.click(); await pg.wait_for_timeout(900)
        await pg.get_by_role("button", name="이전 달").first.click(); await pg.wait_for_timeout(1500)
        ym_prev = await shown_ym()
        await home_vs_oracle(ym_prev, "지난 달")
        await list_vs_oracle(ym_prev, "지난 달")
        for where, t, sub in [("지난 달 홈", "home", None), ("지난 달 분석 › 예산", "analysis", "budget")]:
            await tab(t, sub); await click_through(where)

        # 누르다 새로 생긴 기록 · 깨진 기록 (내역 합계가 안 맞을 때 원인 찾기용)
        made = await pg.evaluate("(ids)=>[...window.__store].filter(([p])=>p.includes('/transactions/')&&!ids.includes(p)).map(([p,t])=>[p.split('/').pop(),t.date,t.yearMonth,t.amount,t.category,t.memo])", start_ids)
        if made: print("   (점검하다 새로 생긴 기록)", made)
        for msg in await pg.evaluate(DATA_JS): bad("깨진 기록", msg)
        (ok if not errs else bad)("페이지 오류 없음", "; ".join(errs)[:200])
        await b.close()
    print("ALL OK" if not problems else f"❌ 안 맞는 것 {len(problems)}가지")

if __name__ == "__main__":
    asyncio.run(main())
