/**
 * 📱 아이폰 홈 화면에 추가한 앱인지 (v3.2.141 · 12/22 태형 "결산탭에서는 오른쪽 나 탭으로 안 넘어가네").
 * 여기선 방문 기록을 안 쌓아요: 기록이 하나라도 남으면 화면 양 끝에서 밀 때 아이폰이 스스로 '뒤로 · 앞으로 가기'를 해서 우리 밀기를 뺏어가요.
 * 아이폰엔 '뒤로' 버튼이 없고, 창은 왼쪽 끝에서 밀어 닫아요 (ui/useSwipeBack.ts). 안드로이드 · PC · 사파리 탭은 예전처럼 방문 기록을 써요.
 */
export const isIosHomeApp = () => (navigator as Navigator & { standalone?: boolean }).standalone === true;
