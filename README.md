# 태형이와 경은이의 부자 되기 프로젝트 💰

둘이 같이 쓰는 가계부 웹앱이에요. 아이폰 홈 화면에 추가해서 앱처럼 써요.

- **주소:** https://usagii809.github.io/buja/
- **기술:** TypeScript · React · Vite · Tailwind CSS · Firebase(로그인, Firestore) · PWA

## 처음 한 번만

1. [Node.js](https://nodejs.org) 22 버전을 설치해요.
2. 이 폴더에서 `npm install`을 실행해요.

## 자주 쓰는 명령

| 명령 | 하는 일 |
|---|---|
| `npm run dev` | 내 컴퓨터에서 미리보기 (저장하면 바로 반영) |
| `npm test` | 계산 로직 자동 테스트 |
| `npm run build` | 배포용 파일 만들기 (`dist/`) |

## 배포

`main` 브랜치에 올리면 GitHub Actions가 테스트 → 빌드 → GitHub Pages 배포까지 자동으로 해요.
처음 한 번은 저장소 **Settings → Pages → Build and deployment → Source**를 **GitHub Actions**로 바꿔야 해요.

## 버전

앱 설정(아래 탭 **나**, v2.9까지는 오른쪽 위 프로필 버튼) 맨 아래에 지금 버전이 보여요. 예) **v2.8.58** · 11/27 03:00 배포 · a1b2c3d

| 자리 | 뜻 | 바꾸는 법 |
|---|---|---|
| 첫째 `2` | 큰 변화 (앱을 새로 만들 정도) | `package.json`의 `version`을 `3.0.0`처럼 직접 |
| 둘째 `8` | 기능 묶음 (큰 기능이 들어갔을 때) | `package.json`의 `version`을 `2.9.x`처럼 직접 |
| 셋째 `58` | 업데이트 번호 | 바꿀 때마다 `package.json` 셋째 자리를 1 올리고, `docs/CHANGELOG.md` 맨 위에 **같은 번호**로 한 줄 |

- 앱에 보이는 버전 = `package.json`의 `version` = `docs/CHANGELOG.md` 맨 윗줄 번호예요. 셋 다 늘 같아요.
- 셋째 자리는 앞자리를 올려도 0으로 돌아가지 않고 계속 이어져요 (v2.8.90 → v2.9.91). 숫자가 클수록 최신이에요.
- 작은 글씨의 7자리(`a1b2c3d`)는 커밋 번호예요. GitHub 커밋 목록과 맞춰보면 어떤 업로드가 반영됐는지 알 수 있어요.
- 배포할 때 `dist/version.json`도 같이 만들어요. 앱을 열거나 다시 볼 때 더 새 버전이 있으면 **자동으로 업데이트**해요. 창이 열려 있거나 글자를 쓰는 중이면 (또는 받기에 실패하면) 프로필 사진에 빨간 점만 띄우고, 설정 맨 아래 **"새 버전이 있어요 · 지금 업데이트"**로 바로 바꿀 수 있어요.

## 업데이트 내역

버전마다 한 줄씩 [docs/CHANGELOG.md](docs/CHANGELOG.md)에 있어요 (v1부터 전부). 앱에서는 **나 탭 › 업데이트 내역**에서 짧게 볼 수 있어요.

## 폴더 구조

```
src/
  features/          기능별 폴더 (화면 + 계산)
    budget/          예산 · 예상 저축액 · 도넛 · 가용 예산 · 항목별 예산
    expenses/        지출 기록 · 내역 · 사용처 자동완성
    goals/           저축 목표
    recurring/       정기 결제 (매달 자동 기록 · 12월부터 고정지출로 계산)
    report/          월말 성적표
    noSpend/         무지출 챌린지
    rank/            🏆 태형 신랑감 등수 · 경은 주부 단수 (나 탭 한 줄 → 창 · 두 사람 같이 보는 꺾은선 그래프)
    trend/           지난달 오늘과 비교 · 최근 6개월 지출 그래프
    quips/           지출 페이스별 오늘의 한마디 (문구는 quips.ts에서 추가)
    settings/        설정 · 백업/복원
    auth/            로그인
  data/              Firebase 읽기/쓰기 (db.ts), 실시간 구독 (hooks.ts)
  lib/               카테고리, 날짜, 금액 포맷 같은 공통 도구 + 테스트
  ui/                시트, 토스트, 확인창, 입력칸, 아래 탭(TabBar.tsx), 옆으로 밀기(usePager · useSwipeBack), 새로 나온 칸 보여주기(reveal.ts) 같은 공통 부품
  app/               App.tsx에서 나눈 것: 창 열고 닫기(sheetNav) · 창 그리기(Sheets) · 머리(AppHeader) · 같이 보기 · 새 버전 · 무지출 기록
  App.tsx            화면 조립 (탭마다 어떤 카드를 보여줄지)
CLAUDE.md            이어서 작업할 때 먼저 읽는 인수인계 (같이 일하는 방식 · 꼭 지킬 규칙 · 남은 일)
docs/                지난 내역: CHANGELOG.md(버전별 업데이트) · decisions.md(정해둔 규칙의 자세한 내용 · 이유 · 끝난 일)
e2e/                 가짜 DB로 화면을 띄워보는 테스트용 설정
e2e/scripts/         가짜 DB 화면 점검 스크립트 (스모크 · 기능 · 읽기 양 · 오프라인 · 로딩 · 동시에 누르기) · GitHub Actions '화면 점검'에서도 돌아요 (목록 · 묶음 나누기: e2e/run_checks.py)
.claude/skills/verify/ 고친 뒤 스스로 확인하는 스킬 (테스트 · 빌드 · 390×844에서 눌러보기 · 고치기 전 · 후 비교)
.github/             파일 위치 확인(check-layout.mjs) · 배포(workflows/deploy.yml: 파일 위치 확인 → 테스트 → 빌드 → 배포) · 화면 점검(workflows/screen-check.yml)
worker/              🔔 알림 서버 (Cloudflare Workers에 붙여넣는 파일 하나)
design/              🎨 앱 아이콘 원본 (app-icon.svg · maskable · favicon · og-image 공유 미리보기) · PNG 만들기 (make-icons.sh → public/ 아이콘들)
public/push-sw.js    🔔 알림 받기 · 누르면 같이 보기 · 보고서 · 우리 등수 열기 (서비스 워커)
```

- **새 기능**은 `src/features/`에 폴더를 하나 만들고 `App.tsx`에 붙이면 돼요.
- **돈 계산**은 각 기능의 `calc.ts`에 있고, `src/lib/calc.test.ts`에 테스트가 있어요. 계산을 바꾸면 `npm test`로 확인해 주세요.
- **DB 구조**(`ledgers/shared_household/...`)는 예전 index.html 버전과 같아서 기존 데이터를 그대로 써요.

## Firestore 데이터

| 경로 | 내용 |
|---|---|
| `config/defaultBudget` | 기본 예산 (`v29: true` = 경조사비 · 정기 결제 옮기기를 마친 예산 · 📦 묶음 예산 `grp_FOOD` · `grp_LIVING` · `grp_ESSENTIALS` · `grp_EXTRA`, 0이면 없음) |
| `months/{YYYY-MM}` | 달별 예산 (첫 지출 때 그 달 예산이 고정됨 · 11월까지는 고정지출 `fixedEvents`(경조사비)가 남아 있어요) |
| `transactions/{id}` | 지출 내역 (`auto: true`면 자동 기록 · `company: true`면 회사 돈 · `gift: true`면 쿠폰/상품권, 둘 다 가계부 계산에서 빠져요 · `fullPrice`가 있으면 자기계발비: `amount`는 내가 낸 30%(회사 지원이 한 달 10만원을 넘으면 넘은 만큼 더), `fullPrice`는 원래 가격 · `companyPaid`가 있으면 회사가 내준 금액(통신비 지원 등 · `amount`는 내 부담, 더하면 전체 요금 · 정기 결제 `recurring`도 같아요) · `listPrice`가 있으면 바우처 · 할인 전 원래 가격(`amount`는 실제로 낸 돈) · `splitId`가 같으면 한 번 결제를 여러 항목으로 나눠 적은 기록) |
| `recurring/{id}` | 매달 자동 기록 규칙 |
| `goals/{id}` | 저축 목표 |
| `lottery/{id}` | 오늘의 복권 · 쿠폰 (`usedAt` 쓴 시각 · `usedSeenAt` 상대가 전체 화면 알림을 확인한 시각) |
| `feedReactions/{소식 id}` | 같이 보기의 복권 · 쿠폰 · 저축 소식에 단 반응 (uid → 이모지) |
| `profiles/{uid}` | 이름 · 사진 · 같이 보기 읽은 시각 · `prefs`(화면 모드 · 탭 선택 · 알림 종류 · 본 성적표 등 내 설정 → 모든 기기 공통) · `habits`(💪 운동한 날 `exercise` · 🍵 안 마신 날 `sober` · 🍺 마신 날 `drink`, 사람마다 따로) |
| `config/categories` | 직접 추가한 항목 `custom` · 숨긴 항목 `hidden` · 기본 항목 고친 내용 `overrides` · 묶음 이름 · 추가한 묶음 `groups` (`[{key, label}]`, 합쳐서 4개까지) · 💰 예비비에서 쓰는 항목 `reserveFrom` · ↕️ 항목 순서 `order` · 묶음 순서 `groupOrder` (항목 색은 `overrides.color` · `custom[].color`) |
| `monthSummaries/{YYYY-MM}` | 📦 오래된 달의 요약 (날짜 · 카테고리 · 사람 · 자동 기록별 합계). 진짜 기록에서 언제든 다시 만들 수 있어요 |
| `monthArchives/{YYYY-MM}` | 🔎 오래된 달의 기록을 통째로 담은 묶음 (전체 기간 검색 · 연간 결산용 · `json` 글자 하나 · `rev`는 고칠 때마다 +1). 이것도 진짜 기록에서 다시 만들 수 있어요 |
| `pushSubs/{id}` | 🔔 알림 받을 기기 (uid · 구독 주소 · 꺼둔 알림 종류) |
| `config/ranks` | 🏆 태형 신랑감 등수 `groom` · 경은 주부 단수 `wife` (`{ "YYYY-MM-DD": 1~9 }` · 날짜마다 그날 마지막 값 · 기록 없는 날은 그 전 값 · 신랑감 1등이 최고 · 주부 9단이 최고 · 처음엔 9등 · 1단). 두 사람이 서로 올리고 내려요 |
| `inflows/{id}` | 💵 부가 수입 (보너스 · 성과급: `date` · `yearMonth` · `amount` · `who`(태형/경은) · `memo`). 지출 기록과 따로라 무지출 · 그래프엔 안 들어가고, 내역 탭엔 같이 보여요 |
| `config/coin` | ₿ 비트코인 모으기 · 2027년 1월부터 고정지출로 계산 (`amount` 매일 사는 금액 · `time` 사는 시각 HH:MM 한국 · `base` 업비트 금액으로 맞춘 것 `{date, won, qty}` · `from` 이 날부터 쌓기 · `until` 있으면 멈춤 · `days.{YYYY-MM-DD}` 쌓은 날 `{p 산 가격, w 낸 돈, q 수량}` · 예상값). 업비트 계정 정보는 없어요 |
| `cards/{id}` | 💳 카드 (`name` · `owner`(태형/경은) · `fee` 연회비 · `feeMonth`/`feeDay` 나가는 날(모르면 0 · 그 달이 되면 그 날짜로 미리 지출에 기록) · `feeCategory` 항목 · `feeSince` 이 날부터 · `feeYears` 기록한 해 · `monthlyGoal` · `yearlyGoal` · `yearlyName` · `yearlyFrom` 세기 시작하는 달 · `kind` · `issued` 발급한 달 · `months.{YYYY-MM}` 그 달에 손으로 적은 것(`met` 실적 구간 · `adj` 맞춘 차이 · `uses` 기록에 없는 사용 · `got` 받은 금액) · `picks` 혜택으로 센 결제 추가/제외(한도형 할인은 영역 이름) · `answers` 카드 질문의 답(해외겸용 · 결합 요금 · 구독 결제) · `events.{id}` 🎁 이벤트로 받을 돈 · `yearAdj` · `gifts.{YYYY}` 식사권 상태). 지출 · 정기 결제의 `card`가 이 문서 id예요. 카드 번호는 저장하지 않아요 |

## 🔔 알림 서버 (Cloudflare Workers)

알림을 보내려면 중간에 서버가 하나 있어야 해서 Cloudflare Workers(무료)를 써요.

1. 앱에서 무언가 하면(기록 · 반응 · 복권 · 쿠폰 · 저축) 앱이 Worker의 `/notify`를 불러요. 이때 Firebase 로그인 토큰을 같이 보내요.
2. Worker는 그 토큰으로 Firestore의 `pushSubs`를 읽어요. 보안 규칙을 통과한 사람만 읽을 수 있어서, 우리 둘이 아니면 알림을 보낼 수 없어요.
3. 보낸 사람 기기와, 그 종류를 꺼둔 기기를 빼고 웹 푸시를 보내요. 없어진 기기는 목록에서 지워요.

- 코드: `worker/push-worker.js` (라이브러리 없이 파일 하나). 고치면 Cloudflare 대시보드에 다시 붙여넣고 Deploy 해주세요.
- 📮 **보고서 예약 발송** (v3.2.169): 앱이 `/report`로 올린 문구 + 기기 목록을 KV에 두고, Cron이 깨우면 월요일엔 지난주 · 1일엔 지난달 보고서를 보내요. Cloudflare 대시보드에서 한 번 해둘 것: ① KV namespace 만들기 → Worker Settings › Bindings에 변수 이름 `REPORTS`로 연결 ② Settings › Triggers › Cron Triggers에 `30 23 * * *` (UTC · 한국 아침 8:30). Worker 주소를 열어 `"reportStore":true`면 연결된 거예요
- 📷 **영수증 읽기** (v3.8.207): 앱이 `/receipt`로 사진을 보내면 Worker가 로그인(위 2번과 같게)을 확인하고 Claude API에 물어봐요. 사진은 저장하지 않아요. Secret에 `ANTHROPIC_API_KEY`를 넣으면 켜지고, Worker 주소를 열어 `"receipt":true`면 된 거예요 (없으면 앱에 버튼이 안 보여요)
- Worker 설정값: `FIREBASE_PROJECT_ID` · `VAPID_PUBLIC` · `VAPID_PRIVATE`(Secret) · `VAPID_SUBJECT` · `ALLOWED_ORIGINS` · `ANTHROPIC_API_KEY`(Secret · 영수증)
- 앱 설정값: `src/lib/pushConfig.ts`의 `PUSH_WORKER_URL`(Worker 주소)과 `VAPID_PUBLIC_KEY`(공개키)
- 아이폰은 iOS 16.4 이상, **홈 화면에 추가한 앱**에서만 알림을 받을 수 있어요.

## 기기에만 남는 것 (일부러)

모든 기록과 설정은 Firestore(계정)에 저장돼서 폰 · 웹이 같아요. 기기 안에는 아래만 남아요.

- **알림 켜기/끄기**: 알림 권한과 구독은 폰 · 브라우저마다 따로라 기기별이에요. (어떤 종류를 받을지는 계정에 저장돼서 모든 기기 공통)
- **첫 화면용 사본**: 화면 모드 · 설정을 계정에서 받기 전 첫 화면에 쓰는 사본(`prefsCache`, `themePref`). 계정 값을 받으면 바로 맞춰져요.
- **오프라인 사본**: 인터넷이 없을 때 쓰는 Firestore 자체 저장소. 연결되면 알아서 맞춰져요.

## 📦 기록 읽기 (Firestore 무료 한도 아끼기)

Firestore는 문서 한 건 읽을 때마다 1번으로 세요 (무료: 하루 5만 번). 앱을 켤 때 읽는 양이 몇 년 써도 늘지 않게 이렇게 나눠요.

- **최근 기록 (실시간 1개)**: 오늘로부터 120일 전이 속한 달의 1일부터 (앞으로 날짜 포함). 이번 달 · 지난달 · 무지출 · 자동완성 · 같이 보기 · 카테고리 비교가 모두 이걸 나눠 써요 (`useSharedData` → `hist`).
- **오래된 달**: 그래프(최대 11개월 전)와 오래된 달 비교는 `monthSummaries/{YYYY-MM}` 요약 문서 1개씩만 읽어요. 그래프 카드가 화면 근처에 와야 읽어요.
- **요약이 틀어지지 않게**: 요약은 진짜 기록에서 다시 만들어요. 없거나, 오래된 달 기록을 고치면(`stale` 표시) 다음에 다시 만들고, 그 달을 열어보면 그 자리에서 다시 맞춰요.
- **전체 기간 검색** (v3.2.154): 최근 기록은 실시간으로 받아둔 걸 쓰고, 오래된 달은 `monthArchives/{YYYY-MM}` 묶음 문서 1개씩만 읽어요. 묶음이 없거나 낡았으면(`stale`) 그 달만 읽어서 새로 만들어요. 5분 안에 다시 열면 0번. (18개월 · 한 달 150건: 2,680 → 14)
- **연간 결산** (v3.2.155): 전체 검색과 같은 묶음으로 그 해 오래된 달만 읽고, 최근 기록은 받아둔 걸 합쳐요 (`mergeYearTxs`). 달별 예산 · 복권 · 부가 수입은 열 때 읽어요. (한 달 150건짜리 한 해: 1,784 → 12)
- **아이폰 위젯** (v3.2.154): 새로고침마다 새로 적거나 고친 기록과 달마다 건수만 물어봐요 (바뀐 게 없으면 4번). 건수가 다르면 지운 기록이 있는 거라 그 달만 다시 읽어요. 설정은 30분마다, 하루 한 번은 전부 새로. 위젯이 여러 개면 5분 안엔 같이 써요.
- **숨은 화면** (v3.8.208): 숨은 지 1분이면 서버 연결을 쉬고, 다시 보거나 누르면 이어요 (`src/lib/restNet.ts`). 숨은 화면 여러 개가 서로 연결을 뺏으며 구독을 다시 거는 걸 막아요.
- **열 때만 읽는 것**: 최근 기록보다 오래된 달을 열 때 그 달 기록.

## 📴 오프라인 모드

폰 연결 상태 + Firebase가 서버 답을 10초 넘게 못 받는지를 같이 봐요 (`src/lib/online.ts`). 오프라인이면 맨 위에 띠가 붙고, 저장하는 동작(기록 · 수정 · 반응 · 복권 · 목표 · 정산 · 설정 등)은 `offlineBlocked()`로 막아요. 폰에 저장돼 있는 내용은 그대로 보여줘요.
