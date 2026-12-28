// ✏️ 수정 확인 창에 보여줄 "전 → 후" (v3.2.179 · 12/28 태형: 지우거나 수정할 땐 꼭 물어보기)

/** [이름, 전, 후] — 전 · 후가 같으면 안 보여요 */
export type ChangeRow = [label: string, before: string, after: string];

const MAX_LINES = 5;
const show = (v: string) => (v.length > 16 ? `${v.slice(0, 15)}…` : v || "없음");

/** 바뀐 것만 한 줄씩. 하나도 안 바뀌었으면 "" (확인 창을 띄우지 않아요) */
export function changeText(rows: ChangeRow[]): string {
  const lines = rows.filter(([, a, b]) => a !== b).map(([label, a, b]) => `${label} ${show(a)} → ${show(b)}`);
  if (lines.length <= MAX_LINES) return lines.join("\n");
  return [...lines.slice(0, MAX_LINES), `외 ${lines.length - MAX_LINES}개`].join("\n");
}

export const editConfirm = (message: string) => ({ title: "이렇게 수정할까요?", message, okText: "수정하기", danger: false });
