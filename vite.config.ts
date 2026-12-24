import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

// 버전: package.json의 version 그대로  예) v2.8.76
// - docs/CHANGELOG.md 맨 윗줄 번호와 똑같이 맞춰요 (바꿀 때마다 package.json 셋째 자리를 1 올리고 거기에 같은 번호로 한 줄)
// - 예전엔 셋째 자리가 GitHub Actions 배포 번호라 커밋을 두 번 나눠 올리면 숫자가 업데이트 내역과 어긋났어요
const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as { version: string };
const version = `v${pkg.version}`;
const sha = (process.env.GITHUB_SHA || (() => {
  try { return execSync("git rev-parse HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); } catch { return "local"; }
})()).slice(0, 7);
const builtAt = new Date();

/** 배포 결과에 version.json을 넣어요 → 앱이 지금 서버 버전과 비교해서 '새 버전이 있어요'를 알려줘요 */
const versionFile = (): Plugin => ({
  name: "version-file",
  apply: "build",
  writeBundle(opts) {
    writeFileSync(resolve(opts.dir || "dist", "version.json"), JSON.stringify({ version, sha, builtAt: builtAt.getTime() }));
  }
});

// GitHub Pages(usagii809.github.io/buja/) 하위 경로에서도 동작하도록 상대 경로로 빌드
export default defineConfig({
  base: "./",
  define: {
    __APP_VERSION__: JSON.stringify(version),
    __APP_SHA__: JSON.stringify(sha),
    __APP_BUILT_AT__: JSON.stringify(builtAt.getTime())
  },
  plugins: [
    react(),
    versionFile(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["apple-touch-icon.png", "favicon.svg"],
      manifest: {
        name: "태형이와 경은이의 부자 되기 프로젝트",
        short_name: "부자 가계부",
        description: "태형이와 경은이의 공동 가계부",
        lang: "ko",
        start_url: "./",
        scope: "./",
        display: "standalone",
        background_color: "#F2F4F6",
        theme_color: "#F2F4F6",
        icons: [
          { src: "icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }
        ]
      },
      workbox: {
        // 앱 화면은 오프라인에서도 뜨게, 데이터(Firebase)는 항상 네트워크로
        globPatterns: ["**/*.{js,css,html,png,svg}"],
        navigateFallback: "index.html",
        // 🔔 알림 받기 · 누르면 같이 보기 열기 (public/push-sw.js)
        importScripts: ["push-sw.js"]
      }
    })
  ],
  build: {
    // Firebase·React는 따로 묶어서, 앱 코드만 바뀌면 그 부분만 새로 받게
    chunkSizeWarningLimit: 800,
    rollupOptions: {
      output: {
        manualChunks: {
          firebase: ["firebase/app", "firebase/auth", "firebase/firestore"],
          react: ["react", "react-dom"]
        }
      }
    }
  },
  test: {
    include: ["src/**/*.test.ts"]
  }
});
