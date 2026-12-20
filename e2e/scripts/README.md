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
| `numcheck.py` | 숫자 맞추기: 홈 💸 지출 · 식비 · ✉️ 경조사비 · 내역 머리 = 저장된 기록으로 직접 센 값 · 다른 기기 기록(추가 · 회사 돈 · 상품권 · 경조사비 · 환불 · 예비비 · 정기 결제 · 고치기 · 지우기)만큼만 움직이는지 · 금액이 보이는 곳을 누르면 나오는 내역 합계가 그 금액인지 (이번 달 · 지난 달) | `ALL OK` |
| `monkey.py` | 마구 누르기: 무작위로 누르기 · 두 번 누르기 · 이상한 값 넣기 · 끌기 · Esc · 뒤로 · 오프라인을 섞어서 오류 · 앱 밖으로 나감 · `NaN`/`undefined` 글자 · 가로 넘침 · 창 겹침 · 깨진 기록을 찾아요. 같은 씨앗이면 똑같이 다시 돌아요 (`MONKEY_SEEDS=2 MONKEY_WIDTHS=390 MONKEY_STEPS=230 MONKEY_LOG=1`로 재현) · 결과 `out/monkey_report.json` | `ALL OK` |
| `features.py` | 390 · 360 · 320px에서 도넛 · 항목/묶음/날짜 내역 · 고치기 후 목록으로 · "덜 썼어요 👍" 칸 안 · 지난 달 목표 안내 | `ALL OK` |
| `inflow.py` | 430 · 320px에서 💵 들어온 돈: ＋ › 들어온 돈 탭 · 가용 예산 카드 한 줄 · 💸 지출 예산 +금액 · ? 계산 방법 · 예상 저축액 줄 · 목록 › 고치기 · 지우기 · 되돌리기 · 다른 달 날짜면 그 달로 | `FAILED: []` |
| `rank.py` | 430 · 390 · 360 · 320px에서 🏆 우리 등수(나 탭 맨 위): 처음 9등 · 1단 · ▲ 올리기 · ▼ 내리기(빠르게 3번도 한 칸씩) · 1등 · 9단에서 ▲ 막힘 · 오늘 날짜로 저장 · 어제보다 ▲▼ · 꺾은선(위가 좋은 쪽 · 신랑감 1등 / 주부 9단) · 7일 \| 30일 \| 전체 · 눌러서 그날 값 · 가로 넘침 없음 | `FAILED: []` |

## 가짜 DB 도구 (브라우저 콘솔 · 스크립트에서)

- 주소 옵션: `?bulk=150`(지난 18개월 기록 넣기), `?slow=2500`(처음 받는 데 2.5초)
- `window.__store`: 문서 Map (`ledgers/shared_household/...` 경로로 읽고 쓰기)
- `window.__fire()`: 바꾼 내용을 구독 중인 화면에 알리기
- `window.__reads`: 읽은 문서 수 (`total`, 종류별 `by`)
- `window.__offline = true` + `__fire()`: 서버 답이 없는 상태(폰 사본만) 흉내
- `window.__buja`: 가짜 DB 빌드에서만 열리는 db 함수 모음 (동시에 부르기 시험용 · 진짜 앱엔 없어요). `window.__txRetries`: 트랜잭션이 다시 시도한 횟수
- 로그인은 늘 `u1`(태형)이에요. 상대는 `u2`(경은)로 넣으면 돼요.
