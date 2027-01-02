# CLAUDE.md: 이어서 작업할 때 먼저 읽기

이 레포는 **태형 · 경은 두 사람이 같이 쓰는 가계부 PWA**예요 (https://usagii809.github.io/buja/). 대화는 **한국어**로 해요.
이 문서는 매번 통째로 읽히니까 **꼭 지킬 것만 짧게** 적어요. 자세한 건 필요할 때 찾아 읽어요:

- `README.md`: 기술 · 폴더 구조 · 데이터 구조 · 버전 규칙 · 읽기 줄이기 · 알림 서버
- `docs/decisions.md`: 기능별로 정해둔 규칙의 자세한 내용 · 이유 · 끝난 일. **기능을 고치기 전에 그 기능 줄을 꼭 찾아 읽어요** (`grep -n "환불" docs/decisions.md` · 통째로 읽지 않기)
- `docs/CHANGELOG.md`: 버전별 업데이트 내역 (v1부터 · 통째로 읽지 않기)

## 시작하기 전에

- **🎚️ 추천 한 줄 먼저 ("무적권"):** 무엇을 고쳐 달라고 하든 시작 전에 ① 이 대화 / 새 대화 ② 모델 ③ 노력 단계를 한 줄로 알려줘요. 예: "추천: 이 대화에서 · Opus · 노력 높음"
  - **추천보다 낮으면 멈추고, 같거나 높으면 바로 진행해요** (2027-01-01 태형 · 하루살이와 같게. 예전엔 둘 다 똑같을 때만 진행). 가장 큰 이유는 **결과물의 퀄리티**: Opus나 Fable이 필요한 일을 더 낮은 모델로 해서 품질이 떨어지는 걸 막으려는 거예요
    - 순서: 모델은 Haiku < Sonnet < Opus < Fable, 노력은 낮음 < 중간 < 높음 < 그 위
    - **둘 다 추천과 같거나 높으면:** 추천 한 줄을 알려주고 바로 진행
    - **하나라도 낮으면:** 추천 한 줄만 쓰고 턴을 끝내요 (파일 열기 · 고치기 · 명령 · 푸시 하나도 하지 않기). 태형이 바꾸고 답을 주면 시작
    - **지금 노력 단계를 알 수 없으면:** 높음 이상이 필요한 일일 때만 멈추고 물어봐요 (짐작하지 않기)
    - 태형이 모델과 노력 단계를 맞췄다고 적었으면 바로 진행
  - **낮음** = 문구 · 색 하나 (간단한 질문은 추천 없이 바로 답해요) / **중간** = 화면 한두 곳 · 계산 하나 / **높음** = 여러 파일 · 저장 방식 · 돈 계산 규칙 · 보안(비밀키 · Worker) · 새 기능. **Sonnet** = 낮음 ~ 중간 / **Opus** = 높음. 아주 작은 일도 같은 규칙
  - 여러 개를 한 번에 받으면 노력별로 묶어 보여주고, 지금 설정으로 할 수 있는 것 먼저 · 더 높은 게 필요한 건 설정을 바꿔서 따로 보내기를 권해요
  - 다음 할 일을 제안할 때도 '이 대화 / 새 대화' + 노력 단계를 같이. 새 대화가 나은 때 = 대화가 길어졌거나 앞 작업과 상관없는 일. 그땐 첫 메시지로 붙여 넣을 한두 줄도 써줘요
- **최신 `main`부터:** `package.json` 버전과 `.github/`의 `check-layout.mjs` · `workflows/deploy.yml` · `workflows/screen-check.yml`이 있는지 확인해요. 문서와 레포가 다르면 (문서에 적힌 파일이 없는 등) 작업 전에 먼저 알려줘요

## 고치고 올리기

- **확인 순서:** **verify 스킬** (`.claude/skills/verify`: 테스트 → 타입 · 빌드 → 아이폰 390×844에서 가짜 장부로 눌러보기 → 고치기 전 · 후 화면 비교) → 고친 기능의 점검 스크립트(아래) → 푸시. 진짜 가계부 · Firebase · 알림 서버는 건드리지 않아요 (경은 것도). 화면 · 버튼 이름이나 계산을 바꾸면 그 안의 `steps.mjs`도 같이 고쳐요
- **버전:** 바뀔 때마다 `package.json` 셋째 자리 +1 (`package-lock.json` 두 군데도). 한 번 보낸 번호는 다시 쓰지 않아요. 셋째 자리는 **전체 업데이트 번호**라 계속 이어져요: 큰 기능이라 가운데 숫자를 올려도 0으로 돌아가지 않아요 (v3.5.198 → v3.6.199 · 1/1 태형)
- **기록 (같은 커밋에):**
  - `docs/CHANGELOG.md` 맨 위 표에 **같은 번호**로 한 줄 (무엇이 바뀌었는지만 · 200자 안팎)
  - 정한 규칙 · 이유는 `docs/decisions.md` 표에. 모르면 바로 틀리는 것만 이 문서에도 한 줄
  - 화면에서 달라진 게 있으면 `src/features/settings/patchNotes.ts` 맨 위에도 쓰는 사람 말로 짧게 (추가 · 변경 · 삭제만 · 수치 · 코드 이름 없이). 화면이 그대로면 안 적어요
- **`main`에 바로 커밋 · 푸시해요** (PR · 브랜치 안 써요). 커밋 메시지는 작업 기록용이라 자세히: 첫 줄 `vX.Y.Z 무엇을 했는지`, 본문에 무엇을 왜(요청 · 정한 숫자 · 문구 그대로) · 파일마다 달라진 것 · 확인한 결과 · 남은 일(레포 밖에서 할 일)
- **푸시한 뒤:** Actions의 **Deploy to GitHub Pages**(1분쯤)가 초록 ✓인지 직접 보고 알려줘요. **모양만 바꾼 작업**(색 · 여백 · 문구)은 배포가 초록이면 **바로 알려요**: 10분 안팎 걸리는 **화면 점검**은 "아직 도는 중"이라고만 하고 실패했을 때만 따로 말해요 (1/1 태형 · 실패해도 배포는 돼요). 그 밖의 작업도 못 기다리면 같게
- **`worker/push-worker.js` · `widget/buja-widget.js`가 바뀌면** 푸시 직후 `SendUserFile`로 그 파일을 바로 보내고, 붙여넣을 곳(Worker = Cloudflare 대시보드 / 위젯 = Scriptable)과 확인할 버전 문구만 한 줄. 안 바뀐 쪽은 "안 바뀌었어요"
- 레포 맨 위에 새 파일 · 폴더를 만들면 `.github/check-layout.mjs` 목록에도 넣어요 (아니면 배포가 멈춰요)
- GitHub 연결이 안 된 세션이면 바뀐 파일을 zip으로 전달해요 (방법: `docs/decisions.md`의 'zip으로 전달할 때')

## 화면 · 문구 취향

- **기기:** 태형 iPhone 16 Plus(430px), 경은 iPhone 12 Pro(390px), 둘 다 홈 화면에 추가한 앱. PC는 크롬
- 짧고 깔끔하게. 과장되거나 "짜친" 멘트는 싫어해요. 태형이 고쳐준 문구는 그대로 써요
- 제안할 땐 고를 수 있게 몇 가지를, 필요하면 그림으로 보여줘요
- **지우기 · 수정 · 덮어쓰기는 꼭 확인 창** (`confirm` · 12/28 태형): 수정은 바뀐 것만 "전 → 후"(`lib/changes.ts`), 안 바뀌면 안 띄움. 켜기/끄기 · 순서 · 등수 ▲▼처럼 바로 되돌리는 건 빼요
- **설명은 넣지 않아요** (부자 · 하루살이 공통): 화면엔 숫자 · 상태만. 정말 어려운 기능(돈 계산 규칙)일 때만 `?` 하나(`ui/Help.tsx`). 글로 늘 보이는 건 경고뿐 · 같은 말을 줄마다 되풀이하지 않기 · 꼬리표는 🔁 정기 결제 · 💰 예비비 · 📦 나머지 셋만
- 금액 · 항목이 보이는 곳은 **눌러서 쓴 내역**이 나오게 (숫자와 같은 기준으로 · `›` 표시). `openList` · `goMonthList` · `ListTarget.txs`
- 목록 금액 색은 `moneyTone()`. 화면 모드는 밝게 · 어둡게 둘만. 달 이름은 한 줄 ("이번 달로" 버튼 없음)

## 꼭 지킬 규칙 (자세한 건 docs/decisions.md)

**저장 · 읽기**
- Firestore 읽기 · 쓰기는 `src/data/db.ts`에서만. 무료 한도라 읽는 양을 아껴요: 새로 읽는 게 생기면 `reads.py`로 확인
- 기록을 고치는 새 함수는 `updatedAt`(위젯이 바뀐 걸 아는 표시) · `staleInBatch`(오래된 달 요약 · 검색 묶음 낡음 표시) · `rememberEdits`를 같이, **기록과 한 배치로**
- 실시간으로 받는 건 최근 120일뿐이에요. 그보다 오래된 기록은 `loadOldMonthCached` · `loadOldTransactions` · `useRefundFamily` · `withLocalEdit`
- 여러 기기가 같은 문서를 읽고 고치는 일은 트랜잭션으로 (점검 `atomic.py`). 저축 목표 '모은 돈'은 고친 만큼만 (`savedDelta`)
- 저장 버튼 · 창은 ref 잠금으로 한 번만 (`useSubmitOnce` · `useOnce`). 오프라인이면 보기만 (`offlineBlocked()`)
- 😴 숨은 화면은 1분 뒤 서버 연결을 쉬어요 (`lib/restNet.ts` · 안 그러면 숨은 화면끼리 연결을 뺏어 읽기 한도를 넘겨요). 저절로 되풀이해서 서버를 부르는 일을 새로 만들면 `useResting()`일 때도 멈추기. Claude가 내장 브라우저로 부자를 열었으면 끝나고 **탭을 꼭 닫기**
- 모든 설정은 계정(`profiles/{uid}.prefs`)에. 기기마다 다른 건 알림 켜기/끄기뿐
- 기록을 지우거나 고치는 곳을 새로 만들면 `quietNoSpendRecord()`를 먼저 불러요

**돈 계산** (바꾸면 위젯 `widget/buja-widget.js`도 같이 · `widget.test.ts`가 비교해요)
- 가계부 계산에서 뺄 땐 `isHousehold()` (🏢 회사 돈 · 🎁 상품권 둘 다). `!t.company`만 보지 않기
- 🔁 정기 결제(코드 이름 `recurring` · `tx.auto`)는 2026년 12월부터 고정지출: 변동지출은 `isVariable()`. 11월까지 결과는 그대로. 정기 결제와 항목은 같이 움직여요
- ✉️ 경조사비(`livingEvents`)는 예산은 그 달에만(`MONTH_ONLY`). 2027년 1월부터 💸 지출에 넣고 쓴 만큼 그 달 예산도 저절로 늘어요(`withEventBudget` · 계산만 하고 저장 안 함 → 화면엔 `month.budget` 말고 `summary.budget` · 하루 기준은 안 나눔), 2026년 12월까지는 따로 (`inAllowance(key, ym)` · 달을 꼭 넘기기)
- 📱 통신비처럼 '예산 없이 정기 결제만' 항목은 `config/categories.noBudget`
- 📦 묶음 예산(`grp_…`): 나머지 = 묶음 − 세부 예산, 넘쳐도 묶음 안에서 메워요 (`groupPlanOf` · `variableBudgetOf`). 💰 예비비는 `reserveFrom` 항목 지출까지 합쳐서 (`pooledSpent`)
- 📚 자기계발비: `amount` = 내 부담 30%, `fullPrice` = 원래 가격 (`lib/support.ts`). 🏢 회사 돈을 켰을 때만 · 태형만. 이 지원만 한 달 10만원까지(`SUPPORT_LIMIT`), 넘으면 내 부담
- 🏢 회사 지원(통신비 등): `amount` = 내 부담, `companyPaid` = 회사 몫, 전체 요금 = `paidPrice()`. 정기 결제 규칙도 같아요. 한도(`supportUsed`)엔 안 세요. 회사에서 받을 돈(`features/company/`)은 표시만 · 부가 수입에 안 더해요
- 💳 카드 실적: `tx.card` = `cards` 문서 id. 카드에 결제된 금액은 `cardPaid()`(회사 돈 · 자기계발비 정가 · 회사 지원 포함 · 상품권 빼고), 어느 카드인지는 `cardIdOf()`(연결된 환불은 원래 결제를 따라감) · `features/cards/calc.ts`. 혜택 · 실적 조건은 `rules.ts`에만(바뀌면 여기 + 확인한 날 · 한도형 할인은 `areas` 표 하나에서 계산과 설명이 같이), 목표 · 남은 혜택 계산은 `benefits.ts`. 🎁 이벤트로 받을 돈은 카드 문서의 `events`(`events.ts`)이고 '받은 혜택'에만 더해요. 이번 달 쓴 돈 = **다음 달** 혜택. 예산 계산과는 따로
- ₿ 비트코인(`config/coin`)은 2027년 1월부터 고정지출 (`coinMonth()` · 산 날 + 그 달에 살 날 → `computeSummary`의 마지막 칸으로 넘기기 · 기록으로는 안 남겨요 · 지출 예산은 그대로). 업비트는 브라우저에서 10초에 한 번만 부를 수 있어서 꼭 `features/coin/upbit.ts`로만 (따로 `fetch`하지 않기)
- 🎟️ 바우처 · 할인: `amount` = 실제로 낸 돈, `listPrice` = 원래 가격 (`lib/discount.ts` · 표시용이라 계산엔 안 써요)
- 💵 부가 수입(`inflows` · v3.2.176까지 '들어온 돈' · 화면 문구는 '지출' / '부가 수입')은 지출과 따로: 💸 지출 예산에 더하고, 저축은 기본 수입 + 부가 수입
- ↩️ 환불은 결제에서 시작 (`refundOf`). 같은 날 연결된 환불은 결제 한 줄로, 무지출 상쇄도 같은 날만
- 📷 영수증(`features/receipt/` · Worker `/receipt`)은 지출 창을 채우기만 해요. 저절로 저장하지 않고, 사진도 저장하지 않아요. 프롬프트 · 모델은 Worker에
- 🧾 나눠 적기는 따로 된 기록 + 같은 `splitId`. 📝 예산은 기본 예산 / 그 달 예산 두 가지
- 💳 전체 쓴 돈 = `totalSpentOf()` (변동지출 + 고정지출 전부) + `extraSpentOf().total` (회사 돈 · 상품권 · 자기계발 지원 · 회사 지원). 📮 보고서 문장 · 숫자는 `features/brief/calc.ts` 한 곳에서 (Worker엔 계산을 넣지 않아요)
- 비교 문구엔 기간을 넣어요 ("지난달 1~15일보다"). 카테고리 비교는 지난달 한 달 전체가 기준

**화면 구조**
- 아래 탭 5칸(홈 · 내역 · ＋ · 분석 · 나), 카드 배치는 `App.tsx` 한 곳에서. 맨 아래 여백도 `App.tsx` 바깥 칸에서만 (body엔 넣지 않기)
- 창 열고 닫기는 `app/sheetNav.ts`, 한 단계 들어가는 화면은 `openOver`나 `SheetLayers`로. **새로 `history.pushState`를 쓰지 않아요** (아이폰 홈 화면 앱의 탭 밀기를 뺏어가요)
- 👆 옆으로 밀기는 화면 어디서 시작해도 돼야 해요. 옆으로 끌어 쓰는 그래프만 `data-noswipe`. 뒤에 살짝 보이는 창(`useSheetPeek`)은 서버 읽기 · 저장을 안 해요. `overscroll-behavior: none`은 `html`에만
- 👇 눌러서 새 칸이 나오는 곳은 `useReveal()` (`ui/reveal.ts` · 아래 버튼 · 키보드에 안 가리게). `scrollIntoView`를 따로 쓰지 않아요 · 점검 `reveal.py`
- 알림(토스트)은 3~5초 · 버튼 있으면 6초이고 안 덮여요. 🎫 상대가 쓴 쿠폰 창은 [확인]으로만 닫혀요
- 항목 · 묶음 순서는 `CATEGORIES` · `GROUPS`를 따라가요 (묶음은 4개까지 · 📈 항목별 흐름만 많이 쓴 순서). 색은 `categoryColor()`
- '오늘'은 `useNow` 하나로

**안 하기로 한 것:** 카드 명세서 불러오기(엑셀을 주면 대화에서 분석만) · 백업 알림 · 운동/금주의 시작일 · 연속 며칠 · 우리 등수 자동 점수

## 외부 설정 (레포 밖)

- **Firebase 프로젝트:** `keth-buza-gogo`. 무료 요금제로 보고 읽기 양을 아껴요 (README "기록 읽기").
  - 보안 규칙은 Firebase 콘솔에만 있어요. `ledgers/shared_household/{document=**}`를 두 계정 uid에만 허용해서 새 컬렉션(`pushSubs`, `feedReactions`, `monthSummaries`, `inflows` …)도 저절로 허용돼요 (12/20 확인, v3.2.127). 그 밖의 경로는 막혀 있어요.
- **알림 서버:** Cloudflare Worker `https://buja-push.wooth809.workers.dev` (코드: `worker/push-worker.js`, 대시보드에 붙여넣어 배포).
  - 설정값 이름은 README "알림 서버"에 있어요.
  - **VAPID 비밀키 · Claude API 키(`ANTHROPIC_API_KEY` · 📷 영수증)는 Cloudflare Secret에만 있어요. 레포에 넣지 마세요.** 공개키는 `src/lib/pushConfig.ts`에 있어요.
- **아이폰 위젯:** Scriptable용 스크립트는 `widget/buja-widget.js` (설치 · 보기 모드는 `widget/README.md`).

## 가짜 DB로 화면 점검하기

진짜 Firebase 대신 메모리 가짜 DB(`e2e/mocks/`)로 앱을 띄워요 (verify 스킬도 이 빌드를 써요). **스크립트마다 하는 일 · 통과 기준은 `e2e/scripts/README.md`** (고친 기능의 스크립트를 골라 돌려요. 새 스크립트를 만들면 거기 한 줄 + `e2e/run_checks.py`의 `CHECKS`에 한 줄).

```bash
npx vite build -c e2e/vite.e2e.config.ts
npx vite preview -c e2e/vite.e2e.config.ts --outDir e2e/dist --port 4173 &
python3 e2e/scripts/smoke.py      # 모든 창 열고 닫기 · 기록 · 수정 · 지우기 · 뒤로가기 (늘)
python3 e2e/scripts/numcheck.py   # 화면 숫자 = 기록으로 직접 센 값 (돈 계산을 건드렸을 때)
python3 e2e/scripts/reads.py      # 앱을 켤 때 읽는 문서 수 (약 755)
rm -rf e2e/dist                   # 끝나면 지우기 (커밋하지 않아요)
```

## 남은 일 · 아이디어 (급하지 않음)

- 연간 결산은 열 때 그 해 복권을 전부 읽어요 (둘이 매일 긁으면 한 해 730장). 무거워지면 이것도 줄일 수 있어요
- 탭 화면(홈 · 분석)을 따로 빼면 `App.tsx`가 더 줄어요
- 다른 사람들에게 열려면: 장부를 사용자별로 나누기, 가입 · 초대, "태형/경은" 하드코딩 걷어내기, 멤버 기반 보안 규칙
