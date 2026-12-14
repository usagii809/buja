# 가짜 DB 화면 점검 스크립트

진짜 Firebase 대신 메모리 가짜 DB(`e2e/mocks/`)로 앱을 띄우고, Playwright(파이썬)로 눌러보며 확인해요.
스크린샷은 `e2e/scripts/out/`에 저장돼요 (커밋하지 않아요).

v3부터 화면이 아래 탭(홈 · 내역 · ＋ · 분석 · 나)이라, 스크립트는 `[data-tab=list]` · `[data-sub=trend]`처럼 탭을 먼저 눌러요. 지출 기록 ＋는 `aria-label="지출 기록"`이라 어느 탭에서나 그대로 눌러요.

## 준비 (처음 한 번)

```bash
pip install playwright
python -m playwright install chromium   # 크롬이 따로 있으면 CHROME=/경로/크롬 으로 대신 써도 돼요
```

## 실행

```bash
npx vite build -c e2e/vite.e2e.config.ts
npx vite preview -c e2e/vite.e2e.config.ts --outDir e2e/dist --port 4173 &
python3 e2e/scripts/smoke.py
rm -rf e2e/dist
```

| 스크립트 | 하는 일 | 통과 기준 |
|---|---|---|
| `smoke.py` | 390px 밝게 · 320px 어둡게에서 기록 · 계산식 · 같은 지출 경고 · 수정 · 지우기/되돌리기 · 모든 창 · 뒤로가기 · 달 이동 · 빠르게 열고 닫기 | 모두 ✅, 콘솔 오류 0 |
| `reads.py` | 18개월(한 달 150건) 넣고 앱을 켤 때 읽는 문서 수 | 약 755 (예전 방식 약 2,700) |
| `offline.py` | 오프라인 띠 · 저장 막기 · 다시 연결 · 약한 신호(4초) | 전부 True |
| `loading.py` | 느린 인터넷(`?slow=2500`)에서 로딩 표시 | 반짝이는 자리 · 위쪽 막대가 나왔다 사라짐 |
| `atomic.py` | 두 기기가 동시에 누른 상황 (`window.__buja`로 직접 호출) | 복권 같은 표 · 정산/쿠폰/꺼내기 하나만 성공 · 자동 기록 1건 |
| `features.py` | 390 · 360 · 320px에서 도넛 · 항목/묶음/날짜 내역 · 고치기 후 목록으로 · "덜 썼어요 👍" 칸 안 · 지난 달 목표 안내 | `ALL OK` |

## 가짜 DB 도구 (브라우저 콘솔 · 스크립트에서)

- 주소 옵션: `?bulk=150`(지난 18개월 기록 넣기), `?slow=2500`(처음 받는 데 2.5초)
- `window.__store`: 문서 Map (`ledgers/shared_household/...` 경로로 읽고 쓰기)
- `window.__fire()`: 바꾼 내용을 구독 중인 화면에 알리기
- `window.__reads`: 읽은 문서 수 (`total`, 종류별 `by`)
- `window.__offline = true` + `__fire()`: 서버 답이 없는 상태(폰 사본만) 흉내
- `window.__buja`: 가짜 DB 빌드에서만 열리는 db 함수 모음 (동시에 부르기 시험용 · 진짜 앱엔 없어요). `window.__txRetries`: 트랜잭션이 다시 시도한 횟수
- 로그인은 늘 `u1`(태형)이에요. 상대는 `u2`(경은)로 넣으면 돼요.
