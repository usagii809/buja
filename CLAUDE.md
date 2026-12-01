# CLAUDE.md: 이어서 작업할 때 먼저 읽기

이 레포는 **태형 · 경은 두 사람이 같이 쓰는 가계부 PWA**예요 (https://usagii809.github.io/buja/).
기술 · 폴더 구조 · 데이터 구조 · 버전 규칙 · 업데이트 내역은 **README.md**에 있어요. 여기엔 README에 없는
"어떻게 같이 일해왔는지"와 "정해둔 것들"을 적어요. 대화는 **한국어**로 해요.

## 함께 일하는 방식

- **태형(레포 주인)이 직접 GitHub 웹에서 파일을 올려요.**
  - 바뀐 파일을 폴더 구조 그대로 zip으로 묶어서 전달해요.
  - "zip을 풀어서 `src` 폴더 · `README.md` …를 레포 맨 위(루트)에 덮어 올리면 돼요"처럼 어디에 올릴지 꼭 적어요.
  - 예전에 `App.tsx`를 `src/`가 아니라 루트에 올린 적이 있어서, 위치 안내가 중요해요.
- **Claude가 GitHub에 직접 올릴 수 있는 세션이면** 브랜치를 만들어 PR을 열고, 태형이 머지해요. `main`에 올라가면 GitHub Actions가 테스트 → 빌드 → Pages 배포를 해요.
- **기기:** 태형 iPhone 16 Plus(430px), 경은 iPhone 12 Pro(390px). 둘 다 홈 화면에 추가한 앱으로 써요. PC에선 크롬(웹)으로 봐요.
- **확인:** 바꿀 때마다 `npm test` → 타입 체크(`npx tsc --noEmit`) → 빌드 → 가짜 DB로 화면 점검(아래) 순서로 확인하고, 스크린샷으로 보여줘요.
- **기록:** 바뀔 때마다 `package.json` 버전 셋째 자리를 1 올리고(`package-lock.json`의 version 두 군데도), README "업데이트 내역" 맨 위에 **같은 번호**로 한 줄을 추가해요. 앱에 보이는 버전이 이 번호예요. 큰 기능이면 가운데 숫자를 올려요 (예: 2.8 → 2.9).
- **말투 · 문구 취향:**
  - 짧고 깔끔하게. 과장되거나 "짜친" 멘트는 싫어해요.
  - 문구는 직접 고쳐줄 때가 많으니 그대로 반영해요 (예: "월~일 둘 다" → "일주일간", "폭탄 세 개!" → "폭탄 발견!").
  - 제안할 땐 고를 수 있게 몇 가지를 보여주고, 필요하면 그림으로 보여줘요.

## 정해둔 규칙 (이유가 있어서 바꾸지 않은 것)

| 규칙 | 메모 |
|---|---|
| 카드 명세서 불러오기는 앱에 넣지 않아요 | 엑셀을 주면 대화에서 분석만 해줘요 |
| 환불은 같은 날짜 기록끼리만 무지출에서 상쇄해요 | 한 달 전 지출 취소 등은 그대로 둬요 |
| 복권 💣 폭탄은 **다음 주**(월~일) 외식 · 배달 금지예요 | 오늘의 한마디는 평소대로, 모드 이름표 옆에 `💣 외식 금지` |
| 무지출 최장 기록은 기록에서 다시 세요 | 지우거나 늦게 적으면 늘거나 줄 수 있어요 (그대로 두기로 함) |
| "이번 달로" 버튼은 없애요 | 달 이름은 항상 한 줄 |
| 모든 설정은 계정(`profiles/{uid}.prefs`)에 저장해요 | 폰 · 웹이 완전히 같아야 해요. 기기마다 다른 건 알림 켜기/끄기뿐이에요 |
| 오프라인이면 보기만 해요 | 저장은 `offlineBlocked()`로 막아요. 오프라인 저장은 쓰지 않아요 |
| 기념일 4개(경은 생일 2/12 · 결혼기념일 6/28 · 탱이 생일 8/9 · 사귄 날 12/12)는 꽃가루 + 누르면 이모지 효과 | 문구는 `src/features/fun/eggs.ts` |
| 목록 금액 색은 `moneyTone()` (lib/format) | 천 남색(blue-900) · 만 하늘색(sky-600) · 십만 초록 · 백만 주황 · 천만 빨강. 환불은 회색 글씨 + ↩️ 배지 |
| 아이폰 위젯은 `widget/buja-widget.js` (Scriptable) | 앱 항목 · 계산이 바뀌면 위젯도 맞추고, 사용자에게 Scriptable에 다시 붙여넣으라고 알려요 |
| 알림 켜짐/꺼짐은 `prefs.pushOn` (계정 하나) | 기기 등록은 `syncPushDevice`가 맞춰요. 허락 창은 버튼을 눌러야만 띄울 수 있어요 |
| 저장은 ref 잠금으로 한 번만 (`useSubmitOnce` · `useOnce` in `ui/Sheet.tsx`, 지출은 `submitLock`) | busy state만으론 엔터 + 버튼 동시 입력 · 두 번 탭을 못 막아요. 새 저장 창 · 버튼도 꼭 감싸요 |
| 매달 나가는 돈 기능의 이름은 **정기 결제** | 코드 이름은 그대로 `recurring` · `tx.auto` |
| 화면 모드는 밝게 · 어둡게 둘만 | '자동'은 없앴어요 (예전 값은 폰 설정으로 한 번 바꿔 저장) |
| 여러 기기가 같은 문서를 읽고-고치는 일은 트랜잭션으로 | 복권 · 정산 · 건너뛰기 · 쿠폰 · 목표 꺼내기 · 자동 기록. 기록 + 요약 낡음 표시는 같은 배치로. 새로 만들 때도 지켜요 (`e2e/scripts/atomic.py`로 확인) |
| 지난 달 화면의 저축 목표는 그 달 말 기준 (`goalsAsOf`) | 비트코인은 2026년 11월부터 |
| 이모지 폭죽은 물리 계산(`burst`)으로 | 너무 멀리 날아가지 않게 조절해둠 (`src/features/fun/confetti.ts`) |

## 외부 설정 (레포 밖)

- **Firebase 프로젝트:** `keth-buza-gogo`. 무료 요금제로 보고 읽기 양을 아껴요 (README "기록 읽기").
  - 보안 규칙은 Firebase 콘솔에만 있어요. 새 컬렉션(`pushSubs`, `feedReactions`, `monthSummaries`)이 허용되는지 **아직 확인 안 됐어요**.
- **알림 서버:** Cloudflare Worker `https://buja-push.wooth809.workers.dev` (코드: `worker/push-worker.js`, 대시보드에 붙여넣어 배포).
  - 설정값 이름은 README "알림 서버"에 있어요.
  - **VAPID 비밀키는 Cloudflare Secret에만 있어요. 레포에 넣지 마세요.** 공개키는 `src/lib/pushConfig.ts`에 있어요.
- **아이폰 위젯:** Scriptable용 스크립트는 `widget/buja-widget.js` (설치 · 보기 모드는 `widget/README.md`).

## 가짜 DB로 화면 점검하기

진짜 Firebase 대신 메모리 가짜 DB(`e2e/mocks/`)로 앱을 띄워요. 자세한 건 `e2e/scripts/README.md`를 보세요.

```bash
npx vite build -c e2e/vite.e2e.config.ts
npx vite preview -c e2e/vite.e2e.config.ts --outDir e2e/dist --port 4173 &
python3 e2e/scripts/smoke.py      # 모든 창 열고 닫기 · 기록 · 수정 · 지우기 · 뒤로가기 (23개)
python3 e2e/scripts/reads.py      # 앱을 켤 때 읽는 문서 수 (18개월 · 한 달 150건 기준 약 755)
python3 e2e/scripts/offline.py    # 오프라인 모드
python3 e2e/scripts/loading.py    # 느린 인터넷에서 로딩 표시
python3 e2e/scripts/atomic.py     # 동시에 누르기 (복권 · 정산 · 쿠폰 · 꺼내기 · 자동 기록)
python3 e2e/scripts/features.py   # 도넛 · 항목/날짜 내역 · "덜 썼어요" 한 줄 · 지난 달 목표
rm -rf e2e/dist                   # 끝나면 지우기 (커밋하지 않아요)
```

가짜 DB 주소 옵션: `?bulk=150`(18개월치 기록 넣기), `?slow=2500`(처음 받는 데 2.5초). 그리고 `window.__store`, `window.__fire()`, `window.__reads`(읽은 수), `window.__offline`(서버 답 없음 흉내)을 쓸 수 있어요.

## 남은 일 · 아이디어 (급하지 않음)

- Firestore 보안 규칙에 새 컬렉션 3개가 허용되는지 확인
- 실제 아이폰 두 대에서 푸시 알림이 오는지 확인 (설정 → 🔔 알림)
- 전체 기간 검색 · 연간 결산은 열 때 기록을 전부 읽어요. 몇 년 쓰면 무거워지니 그때 줄이기
- 320px(1세대 SE) 화면에서 헤더 · 탭 · 큰 금액이 좁아요 (두 분 폰과는 상관없음)
- 확인 창("지울까요?")은 휴대폰 뒤로가기로 안 닫혀요
- `App.tsx`가 커요 (약 600줄). 홈 화면 · 시트 관리 · 알림으로 나누면 좋아요
- 화면 점검 스크립트를 GitHub Actions에서도 자동으로 돌리기
- 다른 사람들에게 열려면: 장부를 사용자별로 나누기, 가입 · 초대, "태형/경은" 하드코딩 걷어내기, 멤버 기반 보안 규칙
