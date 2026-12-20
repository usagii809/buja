// 🤫 기록을 지우거나 고친 직후엔 '🏆 무지출 최장 기록 경신!'을 조용히 넘겨요 (v3.1.118)
// 지우면 그날이 무지출이 되면서 기록이 늘어나 폭죽이 터졌어요. 기록 자체는 그대로 다시 세서 저장해요
// (CLAUDE.md '무지출 최장 기록은 기록에서 다시 세요'). 알림 · 폭죽만 안 띄워요.

const QUIET_MS = 15000;
let quietUntil = 0;

/** 기록을 지우거나 고치기 바로 전에 불러요 */
export function quietNoSpendRecord(now = Date.now()) {
  quietUntil = now + QUIET_MS;
}

/** 지금 '최장 기록 경신'을 축하해도 되나요? (방금 지우거나 고쳤으면 false) */
export function noSpendRecordQuiet(now = Date.now()) {
  return now < quietUntil;
}
