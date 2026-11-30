# 두 기기가 동시에 같은 일을 할 때 한 번만 되는지 (트랜잭션 점검)
import asyncio, os
from playwright.async_api import async_playwright
URL = os.environ.get("BUJA_URL", "http://localhost:4173/")
LAUNCH = {"args": ["--no-sandbox"], **({"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {})}

# 앱이 쓰는 db 함수를 그대로 불러서 '동시에' 두 번 실행해요 (폰 · PC 흉내)
JS = """async (which) => {
  const db = await import('/src/data/db.ts').catch(() => null);
  return !!db;
}"""
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(**LAUNCH)
        pg = await (await b.new_context(viewport={"width":390,"height":844})).new_page(); pg.set_default_timeout(8000)
        await pg.goto(URL); await pg.wait_for_timeout(1500)
        ok = await pg.evaluate("typeof window.__buja === 'object'")
        if not ok: print("window.__buja 없음 (e2e 빌드에서만 열려요)"); await b.close(); return
        S = "ledgers/shared_household/"
        # 1) 복권: 두 기기가 동시에 오늘 복권을 꺼내면 → 같은 한 장
        r = await pg.evaluate("""async () => { const f = window.__buja; const d='2026-12-25';
          const [a, b] = await Promise.all([f.getOrCreateTicket('u1', d, () => f.drawTicket()), f.getOrCreateTicket('u1', d, () => f.drawTicket())]);
          const saved = window.__store.get('ledgers/shared_household/lottery/'+d+'_u1');
          return { same: JSON.stringify(a.symbols)===JSON.stringify(b.symbols) && a.tier===b.tier, matchesSaved: JSON.stringify(saved.symbols)===JSON.stringify(a.symbols), retries: window.__txRetries||0 }; }""")
        print("1) 복권 동시에 꺼내기:", r)
        # 2) 정산: 둘이 동시에 11월 정산 → 목표에는 한 번만
        r = await pg.evaluate("""async () => { const f = window.__buja; const S=window.__store, P='ledgers/shared_household/';
          S.set(P+'goals/gx', {name:'시험', emoji:'🧪', target:1000000, saved:0, history:[], createdAt:Date.now()}); S.delete(P+'settlements/2026-10');
          const res = await Promise.allSettled([f.settleMonth('2026-10', {id:'gx', name:'시험'}, 300000, '태형'), f.settleMonth('2026-10', {id:'gx', name:'시험'}, 300000, '경은')]);
          const g = S.get(P+'goals/gx'); return { saved: g.saved, history: g.history.length, results: res.map(x=>x.status+(x.reason?':'+x.reason.message:'')) }; }""")
        print("2) 동시에 정산:", r)
        # 3) 정산한 달에 '이번 달은 안 옮기기'를 눌러도 정산 기록이 안 바뀜
        r = await pg.evaluate("""async () => { const f = window.__buja; const S=window.__store, P='ledgers/shared_household/';
          const e = await f.skipSettlement('2026-10', '경은').then(()=>'ok', (x)=>x.message); return { result: e, settlement: S.get(P+'settlements/2026-10').skipped ? '건너뜀으로 바뀜' : '정산 그대로' }; }""")
        print("3) 정산 후 건너뛰기:", r)
        # 4) 쿠폰: 둘이 동시에 같은 쿠폰 쓰기 → 한 번만
        r = await pg.evaluate("""async () => { const f = window.__buja; const S=window.__store, P='ledgers/shared_household/';
          S.set(P+'lottery/cpn', {uid:'u2', date:'2026-11-20', symbols:['💎','💎','💎'], tier:'prize', rank:2, prize:'', revealed:true});
          const res = await Promise.allSettled([f.markCouponUsed('cpn'), f.markCouponUsed('cpn')]); return res.map(x=>x.status+(x.reason?':'+x.reason.message:'')); }""")
        print("4) 쿠폰 동시에 쓰기:", r)
        # 5) 목표 꺼내기: 30만원 모았는데 둘이 동시에 20만원씩 → 하나만
        r = await pg.evaluate("""async () => { const f = window.__buja; const S=window.__store, P='ledgers/shared_household/';
          const res = await Promise.allSettled([f.moveGoalMoney('gx', -200000), f.moveGoalMoney('gx', -200000)]);
          return { saved: S.get(P+'goals/gx').saved, results: res.map(x=>x.status+(x.reason?':'+x.reason.message:'')) }; }""")
        print("5) 동시에 꺼내기:", r)
        # 6) 정기 결제: 두 기기가 동시에 → 기록 1개, 지운 뒤 다시 열어도 안 되살아남
        r = await pg.evaluate("""async () => { const f = window.__buja; const S=window.__store, P='ledgers/shared_household/';
          S.set(P+'recurring/rx', {memo:'시험 구독', amount:9900, day:1, category:'livingTelecom', spender:'공동', postedMonths:[], createdAt:1});
          const rule = {id:'rx', ...S.get(P+'recurring/rx')};
          const n = await Promise.all([f.runRecurringUnlocked([rule], 'u1'), f.runRecurringUnlocked([rule], 'u2')]);
          const ym = (d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0'))(new Date()); const id = P+'transactions/rec_rx_'+ym;
          const posted = !!S.get(id); S.delete(id);
          const again = await f.runRecurringUnlocked([{id:'rx', ...S.get(P+'recurring/rx'), postedMonths: []}], 'u1');
          return { postedCounts: n, recordMade: posted, revivedAfterDelete: !!S.get(id) }; }""")
        print("6) 정기 결제 동시에 · 지운 뒤:", r)
        await b.close()
asyncio.run(main())
