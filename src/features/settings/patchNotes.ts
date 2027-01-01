// 📋 업데이트 내역 (앱 '나' 탭 › 업데이트 내역 · v3.1.116)
// docs/CHANGELOG.md는 개발 기록이라 자세해요. 여기엔 앱을 쓰는 사람이 보기 쉽게
// "무엇이 추가 · 변경 · 삭제됐는지"만 짧게 적어요. 수치 · 코드 이름 · 내부 정리는 적지 않아요.
// 버전을 올릴 때 화면에서 달라진 게 있으면 맨 위에 한 덩어리를 추가해요 (화면이 그대로면 안 적어도 돼요).

export type PatchKind = "add" | "change" | "remove";

export interface PatchNote {
  /** package.json 버전 그대로 (예: "3.1.116") */
  version: string;
  /** "2026-12-20" */
  date: string;
  /** 한 줄 제목 (선택) */
  title?: string;
  items: { kind: PatchKind; text: string }[];
}

export const PATCH_KIND_LABEL: Record<PatchKind, string> = { add: "추가", change: "변경", remove: "삭제" };

export const PATCH_NOTES: PatchNote[] = [
  {
    version: "3.4.0", date: "2027-01-01", title: "₿ 비트코인 모으기",
    items: [
      { kind: "add", text: "나 › 비트코인 모으기에 등록하면 홈에서 지금 금액 · 모은 돈 · 평균 매수가 · 수익률이 실시간으로 보여요" },
      { kind: "add", text: "매일 사는 시각이 지나면 그때 시세로 저절로 쌓이고, 업비트 금액으로 맞출 수 있어요" }
    ]
  },
  {
    version: "3.3.1", date: "2027-01-01",
    items: [
      { kind: "add", text: "카드를 골라 지출을 적으면 받은 혜택이 저절로 등록되고, 어떤 혜택인지 알림에 나와요" },
      { kind: "change", text: "지난달 실적을 고르면 질문은 사라지고 결과만 보여요" }
    ]
  },
  {
    version: "3.3.0", date: "2027-01-01", title: "💳 카드 혜택",
    items: [
      { kind: "change", text: "홈 카드 칸에 이번 달 얼마 더 쓰면 무엇이 열리는지, 지금 남은 혜택과 식사권 상태가 보여요" },
      { kind: "add", text: "카드를 누르면 남은 횟수 · 받은 할인 · 식사권 · 1년 실적을 보고, 카드사 앱 금액으로 맞출 수 있어요" },
      { kind: "change", text: "카드를 추가할 때 카드만 고르면 실적과 혜택 조건은 저절로 채워져요" }
    ]
  },
  {
    version: "3.2.193", date: "2027-01-01",
    items: [
      { kind: "change", text: "지난달과 비교할 때 앞날로 미리 적은 지출은 빼고 오늘까지 쓴 돈만 비교해요" },
      { kind: "add", text: "무지출 달력에서 미리 적은 날에도 금액이 보여요. 누르면 그날 내역이 나와요" }
    ]
  },
  {
    version: "3.2.192", date: "2027-01-01",
    items: [{ kind: "change", text: "앞날로 미리 적은 지출도 홈 '이번 달' 지출을 누르면 나오는 내역에 보여요" }]
  },
  {
    version: "3.2.191", date: "2027-01-01",
    items: [
      { kind: "change", text: "경조사비도 1월부터 다른 지출처럼 홈 '지출'과 주간 보고서에 들어가요 (12월까지는 그대로)" },
      { kind: "remove", text: "1월부터 홈의 '경조사비' 줄" }
    ]
  },
  {
    version: "3.2.190", date: "2027-01-01",
    items: [{ kind: "change", text: "아래 메뉴 아이콘의 빛을 조금 더 은은하게 했어요" }]
  },
  {
    version: "3.2.189",
    date: "2027-01-01",
    items: [{ kind: "change", text: "아래 메뉴에서 고른 아이콘이 파란색으로 은은하게 빛나요" }]
  },
  {
    version: "3.2.186", date: "2027-01-01",
    items: [{ kind: "add", text: "카드에 연회비와 나가는 날을 적어 두면 그날 지출로 알아서 기록돼요. 어느 항목으로 넣을지도 고를 수 있어요" }]
  },
  {
    version: "3.2.185", date: "2027-01-01", title: "💳 카드 실적",
    items: [
      { kind: "add", text: "나 › 카드에서 카드와 연회비 · 연회비 나가는 날 · 실적 목표를 등록해요" },
      { kind: "add", text: "지출과 정기 결제에 어떤 카드로 냈는지 고를 수 있어요. 같은 항목이면 지난번 카드가 골라져 있어요" },
      { kind: "add", text: "홈에서 카드마다 이번 달 실적이 얼마나 남았는지 보여요. 누르면 그 카드로 쓴 내역이 나와요" }
    ]
  },
  {
    version: "3.2.184", date: "2026-12-29",
    items: [
      { kind: "change", text: "새 기록에서 추천 버튼(사용처 · 품목)을 눌러도 다음 칸으로 넘어가요" },
      { kind: "change", text: "'(선택)' 칸은 비워 두고 키보드의 ✓를 눌러도 다음 칸으로 넘어가요" }
    ]
  },
  {
    version: "3.2.183", date: "2026-12-29",
    items: [
      { kind: "change", text: "새 기록 · 저축 목표 · 정기 결제 · 예산 설정에서 칸을 적고 키보드의 ✓를 누르면 다음 칸으로 내려가요" }
    ]
  },
  {
    version: "3.2.182", date: "2026-12-29",
    items: [
      { kind: "add", text: "새 기록에서 금액을 적고 키보드의 ✓를 누르면 아래까지 바로 내려가요" }
    ]
  },
  {
    version: "3.2.181", date: "2026-12-28",
    items: [
      { kind: "change", text: "알림을 켜 두면 새 기기에서는 화면을 처음 누를 때 허락 창이 바로 떠요" },
      { kind: "remove", text: "알림의 '이 기기에서도 받기' 버튼을 없앴어요" }
    ]
  },
  {
    version: "3.2.180", date: "2026-12-28",
    items: [
      { kind: "change", text: "카테고리의 이모지 · 색을 지우거나 정기 결제를 옮길 때, 날짜의 연도만 바꿀 때도 물어봐요" },
      { kind: "change", text: "우리 등수 알림을 누르면 우리 등수가 바로 열려요. 인터넷이 느리면 알림이 빠지던 것도 고쳤어요" }
    ]
  },
  {
    version: "3.2.179", date: "2026-12-28",
    items: [
      { kind: "change", text: "기록 · 예산 · 목표 · 정기 결제 · 카테고리를 수정하거나 프로필 사진을 바꾸고 지울 때 한 번 물어봐요" },
      { kind: "add", text: "우리 등수가 바뀌면 상대에게 알림이 가요" }
    ]
  },
  {
    version: "3.2.178", date: "2026-12-28",
    items: [{ kind: "change", text: "창을 밀어서 닫은 뒤 바로 다시 눌러도 열려요. 느릴 때 다시 연 복권이 저절로 닫히던 것도 고쳤어요" }]
  },
  {
    version: "3.2.177", date: "2026-12-27",
    items: [{ kind: "change", text: "버튼을 눌러 새로 나온 칸이 가려져 있으면 저절로 내려가서 바로 보여요" }]
  },
  {
    version: "3.2.176", date: "2026-12-27",
    items: [{ kind: "change", text: "'쓴 돈'은 '지출'로, '들어온 돈'은 '부가 수입'으로 이름을 바꿨어요" }]
  },
  {
    version: "3.2.175", date: "2026-12-27",
    items: [
      { kind: "add", text: "홈 가용 예산에서 이번 달 예상 저축액을 바로 볼 수 있어요 (누르면 자세히)" },
      { kind: "remove", text: "홈 가용 예산의 식비 칸을 뺐어요 (이번 달 식비는 분석 › 예산에서)" }
    ]
  },
  {
    version: "3.2.174", date: "2026-12-27",
    items: [
      { kind: "change", text: "자기계발비 내역의 금액에서 마이너스를 빼고, 내역 금액들의 오른쪽 줄을 맞췄어요" },
      { kind: "remove", text: "자기계발비 내역 제목 아래 '회사가 내준 돈' 문구를 뺐어요" }
    ]
  },
  {
    version: "3.2.173", date: "2026-12-27",
    items: [{ kind: "change", text: "'업데이트 중이에요'가 따로 뜨지 않고 첫 로딩 화면에 나와요" }]
  },
  {
    version: "3.2.172", date: "2026-12-27",
    items: [{ kind: "remove", text: "홈에서 남은 날 하루에 얼마까지 쓰면 되는지 보여주던 칸을 뺐어요" }]
  },
  {
    version: "3.2.171", date: "2026-12-27",
    items: [{ kind: "add", text: "항목별 예산에서 회사 돈 · 상품권으로 쓴 금액도 막대 뒤에 옅게 보여요. 누르면 그 기록이 나와요" }]
  },
  {
    version: "3.2.170", date: "2026-12-27",
    items: [{ kind: "change", text: "전체 쓴 돈에 회사 돈 · 상품권 · 자기계발비 회사 지원분도 더하고, 눌러서 넣고 뺄 수 있어요" }]
  },
  {
    version: "3.2.169", date: "2026-12-27", title: "📮 주간 · 월간 보고서",
    items: [
      { kind: "add", text: "한 주 · 한 달을 어떻게 썼는지 정리한 보고서가 생겼어요. 알림으로 받고, 분석 › 결산에서도 볼 수 있어요" },
      { kind: "add", text: "내역에서 대출금 · 관리비까지 더한 이번 달 전체 쓴 돈을 보고, 누르면 항목을 넣고 뺄 수 있어요" },
      { kind: "add", text: "홈에서 남은 날 하루에 얼마까지 쓰면 되는지 볼 수 있어요" }
    ]
  },
  {
    version: "3.2.168", date: "2026-12-27",
    items: [{ kind: "change", text: "지출을 적을 때 회사 · 상품권 · 바우처를 한 줄 버튼으로 골라요" }]
  },
  {
    version: "3.2.167", date: "2026-12-27",
    items: [
      { kind: "add", text: "홈에서 이번 달 자기계발비를 한도 중 얼마나 썼는지 볼 수 있어요 (태형만)" },
      { kind: "change", text: "내역의 '회사 돈' 필터에 자기계발비도 나와요" },
      { kind: "change", text: "자기계발비가 회사 지원 한도를 넘으면 넘은 만큼은 내 부담으로 계산해요" }
    ]
  },
  {
    version: "3.2.166", date: "2026-12-27",
    items: [
      { kind: "change", text: "'업데이트 중이에요'가 앱 아이콘 카드로 바뀌었어요" },
      { kind: "change", text: "새 버전을 못 받으면 카드를 닫고 그대로 쓸 수 있어요. 쓰는 중에는 새로고침하지 않아요" }
    ]
  },
  {
    version: "3.2.165", date: "2026-12-27",
    items: [{ kind: "add", text: "앱을 열 때 새 버전을 받는 동안 '업데이트 중이에요'가 떠요" }]
  },
  {
    version: "3.2.164", date: "2026-12-26", title: "📈 항목별 흐름",
    items: [
      { kind: "add", text: "모든 항목이 하루하루 쌓이는 큰 그래프가 생겼어요. 누르면 그날까지 쓴 돈이 나와요" },
      { kind: "change", text: "항목마다 이번 달에 쌓이는 모양으로 보여주고, 많이 쓴 순서로 나와요" }
    ]
  },
  {
    version: "3.2.163", date: "2026-12-26",
    items: [
      { kind: "change", text: "내역에서 켜진 필터를 다시 누르면 '전체'로 돌아가요" }
    ]
  },
  {
    version: "3.2.162", date: "2026-12-26",
    items: [
      { kind: "change", text: "내역의 '원래 ○원'을 '정가 ○원'으로 바꿨어요" }
    ]
  },
  {
    version: "3.2.161", date: "2026-12-26", title: "🎟️ 바우처 · 할인",
    items: [
      { kind: "add", text: "바우처나 할인으로 적게 낸 지출에 원래 가격을 같이 적을 수 있어요" }
    ]
  },
  {
    version: "3.2.160", date: "2026-12-26",
    items: [
      { kind: "change", text: "항목별 흐름의 '내역 보기'를 잘 보이게 '달별' 옆으로 옮겼어요" }
    ]
  },
  {
    version: "3.2.158", date: "2026-12-26", title: "📈 항목별 흐름",
    items: [
      { kind: "add", text: "분석 › 흐름에서 항목마다 달별 흐름을 꺾은선으로 볼 수 있어요" },
      { kind: "add", text: "항목을 누르면 이번 달에 쌓인 돈을 지난달과 비교해 볼 수 있어요" }
    ]
  },
  {
    version: "3.2.157", date: "2026-12-26",
    items: [
      { kind: "change", text: "내역의 지원 표시를 '자기계발비'로 바꿨어요" }
    ]
  },
  {
    version: "3.2.156", date: "2026-12-26", title: "💵 내역에서 들어온 돈 보기",
    items: [
      { kind: "add", text: "내역에서 쓴 돈과 들어온 돈을 날짜순으로 같이 볼 수 있어요" },
      { kind: "add", text: "'💵 들어온 돈'을 누르면 들어온 돈만 모아 봐요" }
    ]
  },
  {
    version: "3.2.153", date: "2026-12-24", title: "🧾 항목 나눠 적기",
    items: [
      { kind: "add", text: "한 번 결제한 금액을 식재료 · 소모품처럼 여러 항목으로 나눠 적을 수 있어요" }
    ]
  },
  {
    version: "3.2.152", date: "2026-12-24", title: "📊 예산 채우기",
    items: [
      { kind: "add", text: "예산 설정에서 최근 몇 달 평균으로 예산 칸을 한 번에 채울 수 있어요" }
    ]
  },
  {
    version: "3.2.151", date: "2026-12-24", title: "💵 들어온 돈 소식",
    items: [
      { kind: "add", text: "들어온 돈을 적으면 상대에게 알림이 가고, 같이 보기에도 나와요" }
    ]
  },
  {
    version: "3.2.150", date: "2026-12-24", title: "🔧 버그 고침",
    items: [
      { kind: "change", text: "앱을 켜둔 채 달이 바뀌어도 새 달 화면과 오늘 날짜로 나와요" },
      { kind: "change", text: "말일처럼 앱을 못 연 날의 정기 결제도 다음에 열 때 그 날짜로 기록돼요" },
      { kind: "change", text: "오래된 결제도 환불했는지 알아요" },
      { kind: "change", text: "연간 결산 내역에서 지운 기록이 바로 빠져요" },
      { kind: "change", text: "긴 알림이 화면 밖으로 잘리지 않아요" }
    ]
  },
  {
    version: "3.2.149", date: "2026-12-24", title: "🏷️ 내역의 항목 칸",
    items: [
      { kind: "change", text: "지출 내역의 항목 이름을 색 점이 있는 칸으로 보여줘요" }
    ]
  },
  {
    version: "3.2.148", date: "2026-12-24", title: "🔎 검색어 지우기",
    items: [
      { kind: "add", text: "검색창의 ✕를 누르면 검색어를 한 번에 지워요" }
    ]
  },
  {
    version: "3.2.147", date: "2026-12-23", title: "📚 자기계발비 위치",
    items: [
      { kind: "change", text: "자기계발비는 회사 돈을 켜면 그 아래에 나와요" }
    ]
  },
  {
    version: "3.2.146", date: "2026-12-23", title: "📚 자기계발비",
    items: [
      { kind: "add", text: "자기계발비 스위치를 켜면 회사 지원을 뺀 내 부담만 지출로 들어가요 (원래 가격도 같이 보여요)" }
    ]
  },
  {
    version: "3.2.145", date: "2026-12-23", title: "🎫 쿠폰 알림 창",
    items: [
      { kind: "change", text: "상대가 쿠폰을 쓰면 뜨는 알림을 작은 창으로 바꾸고, 쿠폰함과 같은 쿠폰을 보여줘요" }
    ]
  },
  {
    version: "3.2.144", date: "2026-12-23", title: "🎫 쿠폰을 쓰면 화면 가득",
    items: [
      { kind: "add", text: "상대가 쿠폰을 쓰면 화면 가득 알려줘요 (확인을 누를 때까지)" }
    ]
  },
  {
    version: "3.2.143", date: "2026-12-23", title: "🏆 내 등수는 프로필에",
    items: [
      { kind: "change", text: "나 탭 프로필 이름 옆에 내 등수가 보여요" },
      { kind: "change", text: "우리 등수 줄에는 이름만 남겼어요 (누르면 둘 다 보여요)" }
    ]
  },
  {
    version: "3.2.142", date: "2026-12-23", title: "👆 어디서나 옆으로 밀기",
    items: [
      { kind: "change", text: "회색 바탕이나 그래프 위에서 밀어도 옆 탭으로 넘어가요" },
      { kind: "change", text: "조금 비스듬히 밀어도 잘 넘어가요" }
    ]
  },
  {
    version: "3.2.141", date: "2026-12-22", title: "👆 화면 끝에서도 옆으로 밀기",
    items: [{ kind: "change", text: "화면 맨 끝에서 밀어도 옆 탭으로 잘 넘어가요" }]
  },
  {
    version: "3.2.140", date: "2026-12-22", title: "👆 빈 곳에서도 옆으로 밀기",
    items: [{ kind: "change", text: "결산처럼 내용이 짧은 화면도 아무 데서나 밀어서 넘길 수 있어요" }]
  },
  {
    version: "3.2.138", date: "2026-12-22", title: "👆 옆으로 밀어서 넘기기",
    items: [
      { kind: "add", text: "화면을 옆으로 밀면 옆 탭으로 넘어가요 (홈 · 내역 · 분석 · 나 순서)" },
      { kind: "add", text: "분석에서는 예산 · 비교 · 흐름 · 결산도 밀어서 넘겨요" },
      { kind: "add", text: "창은 왼쪽 끝에서 오른쪽으로 밀면 뒤로 가요" },
      { kind: "change", text: "창에서 뒤로 가면 보던 자리부터 이어서 보여요" }
    ]
  },
  {
    version: "3.2.135", date: "2026-12-21", title: "🏆 우리 등수 정리",
    items: [
      { kind: "change", text: "나 탭 맨 위 카드 대신 알림과 화면 모드 사이 한 줄로 (누르면 열려요)" },
      { kind: "change", text: "\"3등 신랑감\" · \"주부 7단\"처럼 한 번에 보여요" },
      { kind: "change", text: "그래프에서 두 사람을 같이 봐요 (태형 실선 · 경은 점선)" },
      { kind: "remove", text: "설명(?) 버튼" }
    ]
  },
  {
    version: "3.2.134", date: "2026-12-20", title: "🏆 우리 등수",
    items: [
      { kind: "add", text: "나 탭 맨 위에서 태형이 몇 등 신랑감인지, 경은이 주부 몇 단인지 볼 수 있어요 (신랑감은 1등이 최고 · 주부는 9단이 최고)" },
      { kind: "add", text: "서로 잘한 일이 있으면 ▲ 올리기 · 아쉬우면 ▼ 내리기로 바꿔요. 처음엔 맨 아래(9등 · 1단)에서 시작해요" },
      { kind: "add", text: "날짜별로 쌓여서 꺾은선 그래프로 볼 수 있어요 (7일 · 30일 · 전체 · 점을 누르면 그날 등수)" }
    ]
  },
  {
    version: "3.2.132", date: "2026-12-20",
    items: [{ kind: "change", text: "나 탭 알림 · 화면 모드 줄 높이를 다른 줄과 맞췄어요" }]
  },
  {
    version: "3.2.131", date: "2026-12-20",
    items: [
      { kind: "change", text: "나 탭을 깔끔하게 정리했어요: 보면 아는 버튼의 설명을 빼고 숫자 · 상태만 남겼어요" }
    ]
  },
  {
    version: "3.2.124", date: "2026-12-20", title: "🌱 앱 아이콘",
    items: [
      { kind: "change", text: "앱 아이콘을 다듬었어요: 새싹 모양 · 반짝이는 동전 · 원화 표시 (아이폰은 홈 화면 앱을 지우고 다시 추가하면 보여요)" }
    ]
  },
  {
    version: "3.2.123", date: "2026-12-20", title: "💵 들어온 돈",
    items: [
      { kind: "add", text: "보너스처럼 따로 들어온 돈을 기록할 수 있어요 (＋ › 들어온 돈 · 누가 받았는지 태형/경은)" },
      { kind: "add", text: "들어온 돈은 그 달 💸 지출 가용 예산에 더해지고, 가용 예산 카드에 한 줄로 보여요 · 누르면 고치거나 지울 수 있어요" },
      { kind: "change", text: "예상 저축액 · 성적표 저축률은 기본 수입 + 들어온 돈으로 계산해요" },
    ],
  },
  {
    version: "3.1.122", date: "2026-12-20",
    items: [{ kind: "change", text: "작은 화면(아이폰 SE 1세대)에서 맨 위 제목 · 가용 예산 · 예상 저축액이 한 줄에 들어가게 정리했어요" }],
  },
  {
    version: "3.1.121", date: "2026-12-20",
    items: [{ kind: "change", text: "오래된 달의 기록을 지우면 그 달 그래프 · 비교 · 연간 결산에도 바로 반영돼요" }],
  },
  {
    version: "3.1.120", date: "2026-12-20",
    items: [{ kind: "change", text: "\"지울까요?\" 같은 확인 창도 휴대폰 뒤로가기로 닫혀요 (뒤의 창은 그대로)" }],
  },
  {
    version: "3.1.119", date: "2026-12-20",
    items: [{ kind: "change", text: "전체 기간 검색 합계도 목록처럼 쓴 돈은 -, 환불은 +로 보여요" }],
  },
  {
    version: "3.1.118", date: "2026-12-20",
    items: [{ kind: "change", text: "기록을 지우거나 고친 뒤엔 무지출 최장 기록 축하가 뜨지 않아요" }],
  },
  {
    version: "3.1.117", date: "2026-12-20",
    items: [{ kind: "change", text: "기록을 지운 뒤 다른 알림이 떠도 되돌리기 버튼이 사라지지 않아요" }],
  },
  {
    version: "3.1.116", date: "2026-12-20", title: "📋 업데이트 내역",
    items: [{ kind: "add", text: "나 탭에서 버전마다 바뀐 점을 볼 수 있어요" }],
  },
  {
    version: "3.1.115", date: "2026-12-20", title: "🎰 복권 확률 조정",
    items: [
      { kind: "change", text: "당첨 확률이 조금 낮아졌어요" },
      { kind: "change", text: "💣 폭탄이 덜 나와요" },
    ],
  },
  {
    version: "3.1.114", date: "2026-12-16", title: "↩️ 같은 날 환불은 한 줄로",
    items: [{ kind: "change", text: "같은 날 환불한 결제는 내역에서 한 줄로 보여요 (취소선 · 환불됨)" }],
  },
  {
    version: "3.1.113", date: "2026-12-16",
    items: [{ kind: "change", text: "새 기록 창 탭 이름을 '환불 기록'으로" }],
  },
  {
    version: "3.1.112", date: "2026-12-16",
    items: [{ kind: "change", text: "알림 메시지가 조금 더 오래 떠 있어요" }],
  },
  {
    version: "3.1.111", date: "2026-12-16", title: "↩️ 환불 되돌리기",
    items: [
      { kind: "add", text: "환불 직후 알림에서 되돌리기" },
      { kind: "add", text: "환불된 결제를 열면 '환불 취소' 버튼" },
    ],
  },
  {
    version: "3.1.110", date: "2026-12-16", title: "↩️ 환불은 결제에서",
    items: [
      { kind: "add", text: "결제 기록을 열면 '환불하기' 버튼 (전액 · 일부)" },
      { kind: "add", text: "새 기록 창 위에 지출 기록 | 환불 기록" },
      { kind: "remove", text: "기록 창의 '환불 · 취소로 돌려받은 돈이에요' 스위치" },
    ],
  },
  {
    version: "3.1.108", date: "2026-12-15",
    items: [
      { kind: "change", text: "화면 맨 아래 빈칸을 줄였어요" },
      { kind: "change", text: "뒤로가기로 창을 닫을 때 앱이 꺼지던 문제 고침" },
    ],
  },
  {
    version: "3.1.107", date: "2026-12-15", title: "↕️ 묶음 넘어 옮기기",
    items: [
      { kind: "add", text: "카테고리 관리에서 항목을 다른 묶음으로 끌어서 옮겨요" },
      { kind: "add", text: "묶음 순서도 끌어서 바꿔요" },
    ],
  },
  {
    version: "3.1.106", date: "2026-12-15", title: "✂️ 설명 줄이기",
    items: [
      { kind: "change", text: "화면엔 숫자 · 상태만, 설명은 ? 버튼 안으로" },
      { kind: "remove", text: "'기록만' · '직접 추가' · '숨김' 꼬리표" },
    ],
  },
  {
    version: "3.1.104", date: "2026-12-15",
    items: [
      { kind: "add", text: "카테고리마다 '예산 없이 정기 결제만' 설정" },
      { kind: "change", text: "홈 첫 칸 이름을 '💸 지출'로" },
    ],
  },
  {
    version: "3.1.103", date: "2026-12-15", title: "📦 묶음 예산",
    items: [{ kind: "add", text: "묶음 단위로 예산을 잡고, 그 안 항목엔 세부 예산을 따로" }],
  },
  {
    version: "3.0.102", date: "2026-12-15",
    items: [{ kind: "add", text: "카테고리 관리에서도 끌어서 순서 바꾸기" }],
  },
  {
    version: "3.0.100", date: "2026-12-15", title: "💪🍺 운동 · 금주 기록",
    items: [
      { kind: "change", text: "운동 · 금주는 날짜를 눌러 골라서 기록해요" },
      { kind: "remove", text: "'오늘부터 시작' · 시작일 · 연속 며칠" },
    ],
  },
  {
    version: "3.0.96", date: "2026-12-15",
    items: [{ kind: "add", text: "카테고리 색을 직접 골라요" }],
  },
  {
    version: "3.0.95", date: "2026-12-15",
    items: [{ kind: "add", text: "홈에 운동 · 금주 탭" }],
  },
  {
    version: "3.0.93", date: "2026-12-14",
    items: [{ kind: "add", text: "날짜가 지난 정기 결제를 추가할 때 이번 달 것도 바로 기록" }],
  },
  {
    version: "3.0.92", date: "2026-12-14",
    items: [{ kind: "add", text: "기본 예산 설정 (매달 따라가는 예산)" }],
  },
  {
    version: "3.0.91", date: "2026-12-14",
    items: [{ kind: "change", text: "경조사비는 경조사가 있는 달에만 예산을 적어요" }],
  },
  {
    version: "3.0.89", date: "2026-12-14",
    items: [{ kind: "add", text: "금액 · 항목을 누르면 어디서든 쓴 내역이 나와요" }],
  },
  {
    version: "3.0.86", date: "2026-12-14", title: "🧭 아래 탭",
    items: [
      { kind: "add", text: "아래 탭 5칸: 홈 · 내역 · ＋ · 분석 · 나" },
      { kind: "change", text: "긴 한 페이지 화면을 탭으로 나눴어요" },
    ],
  },
];
