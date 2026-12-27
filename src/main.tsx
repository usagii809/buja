import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { FeedbackProvider } from "./ui/feedback";
import "./index.css";
import { initTheme } from "./lib/theme";
import { watchKeyboard } from "./ui/reveal";

// 화면이 그려지기 전에 밝게 · 어둡게를 먼저 입혀요 (깜빡임 없이)
initTheme();
watchKeyboard();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <FeedbackProvider>
      <App />
    </FeedbackProvider>
  </StrictMode>
);

// 🧪 화면 시험 빌드에서만: 앱이 쓰는 저장 함수를 그대로 불러볼 수 있게 (진짜 배포에는 안 들어가요)
if (import.meta.env.MODE === "e2e") {
  Promise.all([import("./data/db"), import("./features/lottery/ticket")]).then(([db, ticket]) => {
    (window as unknown as { __buja: unknown }).__buja = { ...db, drawTicket: ticket.drawTicket, runRecurringUnlocked: db.postRecurring };
  });
}
