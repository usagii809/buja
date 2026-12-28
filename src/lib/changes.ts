// ✏️ 수정 확인 창에 보여줄 "전 → 후" (v3.2.179 · 12/28 태형: 지우거나 수정할 땐 꼭 물어보기)

/** [이름, 전, 후] — 전 · 후가 같으면 안 보여요. 문장 하나로 말할 땐 글자 그대로 ("색 바뀜" · 아니면 false) */
export type ChangeRow = [label: string, before: string | undefined, after: string | undefined] | string | false;

const MAX_LINES = 5;
const MAX_CHARS = 16;

/** 긴 글은 잘라서. 앞이 같으면 달라지는 곳부터 보여줘요 (끝만 고치면 전 · 후가 똑같아 보였어요 · v3.2.180) */
function pair(before: string, after: string): [string, string] {
  const a = [...before], b = [...after];
  let same = 0;
  while (same < a.length && same < b.length && a[same] === b[same]) same++;
  const from = Math.max(a.length, b.length) > MAX_CHARS && same > 8 ? same - 4 : 0;
  const cut = (s: string[]) => (!s.length ? "없음" : `${from ? "…" : ""}${s.slice(from, from + MAX_CHARS - 1).join("")}${s.length > from + MAX_CHARS - 1 ? "…" : ""}`);
  return [cut(a), cut(b)];
}

/** 바뀐 것만 한 줄씩. 하나도 안 바뀌었으면 "" (확인 창을 띄우지 않아요) */
export function changeText(rows: ChangeRow[]): string {
  const lines = rows.flatMap((row) => {
    if (!row) return [];
    if (typeof row === "string") return [row];
    const [label, before = "", after = ""] = row;
    return before === after ? [] : [`${label} ${pair(before, after).join(" → ")}`];
  });
  if (lines.length <= MAX_LINES) return lines.join("\n");
  return [...lines.slice(0, MAX_LINES), `외 ${lines.length - MAX_LINES}개`].join("\n");
}

export const editConfirm = (message: string) => ({ title: "이렇게 수정할까요?", message, okText: "수정하기", danger: false });

/** 날짜 전 → 후: 보통 "12/2", 연도가 다르면 연도까지 */
export function dayChange(label: string, before: string, after: string): ChangeRow {
  const withYear = before.slice(0, 4) !== after.slice(0, 4);
  const show = (d: string) => (d ? `${withYear ? `${d.slice(0, 4)}/` : ""}${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}` : "");
  return [label, show(before), show(after)];
}
