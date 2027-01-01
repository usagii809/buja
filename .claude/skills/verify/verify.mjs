#!/usr/bin/env node
// 부자 가계부 스스로 확인하기: 테스트 → 빌드 → 아이폰 크기로 직접 눌러보기 → 고치기 전 · 후 화면 비교
// 쓰는 법은 옆의 SKILL.md, 눌러보는 순서와 가짜 내역은 steps.mjs (하루살이 verify 스킬을 가계부에 맞게 고친 것)
//
// 진짜 가계부(태형 · 경은 둘 다)를 안 건드리는 방법 (하나가 뚫려도 다음이 막아요)
// 1. 눌러보는 빌드엔 Firebase가 아예 없어요: e2e/mocks의 메모리 가짜 DB로 바꿔 넣고, 진짜 서버 주소가 남아 있으면 멈춰요
//    (진짜 빌드는 로그인 화면이 열리는지만 봐요. 계정이 없고, 로그인 화면이 스스로 부르는 것도 2번이 막아요)
// 2. 바깥 연결은 세 겹으로 막아요: 요청 끊기(route) · 페이지 잠금(CSP) · 막다른 프록시(바깥 주소는 전부 없는 곳으로)
//    테스트와 --extra 코드처럼 브라우저 밖에서 도는 것은 no-network.mjs가 막아요
// 3. 돌릴 때마다 위의 것을 하나씩 따로 시험하고 (내 컴퓨터에 띄운 가짜 바깥 서버로), 하나라도 안 되면 화면을 열지 않고 멈춰요
// 4. 단계가 끝날 때마다 가짜 장부 전체를 처음과 견줘서, 고치기로 한 것 말고 다른 기록(특히 상대 기록)이 바뀌었으면 실패예요
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import "./no-network.mjs";
import { BASE, NOW, seed, STEPS } from "./steps.mjs";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const TMP = join(tmpdir(), "buja-verify");
const WIN = process.platform === "win32";
const SIZE = { width: 390, height: 844 };
/** 화면 사진은 단계마다 이 간격으로 시계를 맞춰놓고 찍어요 ("방금 전" 같은 말도 전 · 후가 같게) */
const TICK = 30_000;

// ---- 옵션 ----

const stop = (msg) => { console.error(`\n멈췄어요: ${msg}`); process.exit(2); };
const opts = {};
// 오타나 빠진 값을 조용히 넘기면 확인을 덜 하고도 "통과"가 나와서, 모르는 건 멈춰요
for (let a = process.argv.slice(2), i = 0; i < a.length; i++) {
  if (["--help", "--quick"].includes(a[i])) opts[a[i]] = true;
  else if (["--before", "--extra", "--only"].includes(a[i])) {
    if (!a[i + 1] || a[i + 1].startsWith("--")) stop(`${a[i]} 뒤에 값이 없어요`);
    opts[a[i]] = a[++i];
  } else stop(`모르는 옵션이에요: ${a[i]} (--help로 보기)`);
}
if (opts["--help"]) {
  console.log(`node .claude/skills/verify/verify.mjs [옵션]
  --before <커밋>   견줄 "고치기 전" (안 적으면: 아직 안 올린 게 있으면 origin/main, 다 올렸으면 바로 앞 커밋)
  --extra <파일>    이번에 고친 곳을 눌러보는 단계를 더해요 (steps.mjs의 STEPS와 같은 모양을 default로 내보내기)
  --only <이름,…>   그 단계만 (고치는 중에 빨리 볼 때. --extra 단계는 늘 같이 돌아요)
  --quick           테스트 없이 빌드 · 화면만 (고치는 중에만. 올리기 전엔 꼭 옵션 없이)`);
  process.exit(0);
}

const git = (...a) => execFileSync("git", a, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const tryGit = (...a) => { try { return git(...a); } catch { return null; } };

/** 견줄 커밋 */
function beforeRef() {
  const asked = opts["--before"];
  if (asked) return tryGit("rev-parse", "--verify", `${asked}^{commit}`) ?? stop(`${asked} 커밋을 찾을 수 없어요. 얕은 클론이면 git fetch --unshallow 먼저`);
  const head = git("rev-parse", "HEAD");
  // 내 작업이 갈라져 나온 곳 (그 사이 origin/main에 다른 게 올라가도 전 · 후가 뒤바뀌지 않게)
  const base = tryGit("merge-base", "HEAD", "origin/main") ?? tryGit("rev-parse", "--verify", "origin/main^{commit}");
  if (base && base !== head) return base;
  if (git("status", "--porcelain")) return head;
  return tryGit("rev-parse", "--verify", "HEAD~1^{commit}") ?? stop("앞 커밋이 없어요. 얕은 클론이면 git fetch --unshallow 먼저");
}

function run(title, cmd, a, cwd, env = {}) {
  process.stdout.write(`${title} … `);
  const from = Date.now();
  const r = spawnSync(cmd, a, { cwd, encoding: "utf8", shell: WIN, env: { ...process.env, ...env }, maxBuffer: 64e6 });
  const ok = r.status === 0;
  console.log(`${ok ? "통과" : "실패"} (${Math.round((Date.now() - from) / 1000)}초)`);
  if (!ok) console.log(`${r.stdout ?? ""}${r.stderr ?? ""}${r.error ?? ""}`.trim().split("\n").slice(-40).join("\n"));
  return ok;
}

// ---- 빌드 (레포의 dist · e2e/dist는 안 건드려요) ----

const E2E = "e2e/vite.e2e.config.ts";
/** 진짜 빌드(배포와 같은 것 · 타입 확인까지)와 가짜 DB 빌드(눌러보는 것) */
function buildAt(cwd, out, who) {
  rmSync(out, { recursive: true, force: true });
  const env = { GITHUB_SHA: "verify0" };
  return run(`${who} 타입 확인 · 빌드`, "npm", ["run", "build", "--", "--outDir", join(out, "real"), "--emptyOutDir"], cwd, env)
    && run(`${who} 가짜 DB 빌드`, "npx", ["vite", "build", "-c", E2E, "--outDir", join(out, "fake"), "--emptyOutDir"], cwd, env);
}

/** 고치기 전: 그 커밋을 임시 폴더에 풀어서 빌드해요 (지금 작업 폴더는 그대로). 한 번 만든 건 다시 써요 */
function buildBefore(ref) {
  const dir = join(TMP, `before-${ref.slice(0, 12)}`);
  const out = join(dir, "out");
  if (existsSync(join(dir, "ok"))) { console.log("고치기 전 빌드 … 만들어 둔 것 사용"); return out; }
  rmSync(dir, { recursive: true, force: true });
  const src = join(dir, "src");
  mkdirSync(src, { recursive: true });
  git("archive", "--format=tar", "-o", join(dir, "src.tar"), ref);
  execFileSync("tar", ["-xf", "src.tar", "-C", "src"], { cwd: dir });
  if (!existsSync(join(src, E2E))) stop("고치기 전 커밋에 가짜 DB 빌드(e2e)가 없어요. --before로 더 새로운 커밋을 골라주세요");
  // 앱 버전 번호만 다르면 같은 패키지를 써요
  const lock = (root) => { const l = JSON.parse(readFileSync(join(root, "package-lock.json"), "utf8")); delete l.version; if (l.packages?.[""]) delete l.packages[""].version; return JSON.stringify(l); };
  if (lock(src) === lock(ROOT)) symlinkSync(join(ROOT, "node_modules"), join(src, "node_modules"), "junction");
  else if (!run("고치기 전 패키지 설치", "npm", ["ci"], src)) stop("고치기 전 패키지를 설치하지 못했어요");
  if (!buildAt(src, out, "고치기 전")) stop("고치기 전 커밋이 빌드되지 않아요. --before로 다른 커밋을 골라주세요");
  writeFileSync(join(dir, "ok"), "");
  return out;
}

/** 알림 서버 주소 (Worker를 다른 곳으로 옮겨도 따라가게 앱 설정에서 읽어요) */
const PUSH_HOST = /PUSH_WORKER_URL[^"]*"https?:\/\/([^/"]+)/.exec(readFileSync(join(ROOT, "src/lib/pushConfig.ts"), "utf8"))?.[1];
const REAL = new RegExp(`[\\w.-]*(?:${["googleapis.com", "firebaseio.com", "firebaseapp.com", "workers.dev", ...(PUSH_HOST ? [PUSH_HOST] : [])].map((s) => s.replaceAll(".", "\\.")).join("|")})`, "g");
/** 빌드 안에 남아 있는 진짜 서버 주소 (Firebase · 알림 Worker) */
function realServers(dir) {
  const found = new Set();
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (e.isDirectory()) walk(join(d, e.name));
      else if (/\.(m?js|html|json)$/.test(e.name)) for (const m of readFileSync(join(d, e.name), "utf8").matchAll(REAL)) found.add(m[0]);
    }
  };
  walk(dir);
  return [...found];
}

const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json" };
/** 바깥 잠금 하나: 이 페이지는 자기 주소에만 연결할 수 있어요 */
const CSP = "default-src 'self' 'unsafe-inline' data: blob:; connect-src 'self'; form-action 'self'; frame-src 'none'";
/** 다른 잠금(route)만 따로 시험하는 빈 페이지. 여기만 CSP가 없어요 */
const PROBE = "__probe";
/** 진짜 주소처럼 /buja/ 아래에. 내 컴퓨터에서만 열려요 */
function serve(dir) {
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (path === `/buja/${PROBE}`) { res.writeHead(200, { "content-type": "text/html" }).end("probe"); return; }
    const file = resolve(dir, `.${path.replace(/^\/buja/, "") || "/"}`);
    const real = file === resolve(dir) ? join(file, "index.html") : file;
    if (!real.startsWith(resolve(dir) + sep) || !existsSync(real) || !statSync(real).isFile()) { res.writeHead(404).end(); return; }
    res.writeHead(200, { "content-type": MIME[extname(real)] ?? "application/octet-stream", "cache-control": "no-store", "content-security-policy": CSP }).end(readFileSync(real));
  });
  return new Promise((done) => server.listen(0, "127.0.0.1", () => done({ url: `http://127.0.0.1:${server.address().port}/buja/`, close: () => server.close() })));
}

// ---- 브라우저 ----

/** Playwright는 앱 패키지에 안 넣어요 (배포와 상관없게). 있는 걸 쓰고, 없으면 임시 폴더에 받아요 */
function loadPlaywright() {
  const own = join(TMP, "pw");
  const look = () => {
    const globals = spawnSync("npm", ["root", "-g"], { encoding: "utf8", shell: WIN }).stdout?.trim();
    for (const base of [ROOT, own, ...(globals ? [join(globals, "..")] : [])]) {
      for (const name of ["playwright", "playwright-core"]) {
        try { return createRequire(join(base, "x.js"))(name); } catch { /* 다음 */ }
      }
    }
    return globals && existsSync(join(globals, "playwright")) ? createRequire(import.meta.url)(join(globals, "playwright")) : null;
  };
  const found = look();
  if (found) return found;
  mkdirSync(own, { recursive: true });
  writeFileSync(join(own, "package.json"), "{}");
  run("Playwright 받기 (임시 폴더)", "npm", ["install", "--no-audit", "--no-fund", "playwright-core"], own);
  return look() ?? stop("Playwright를 준비하지 못했어요");
}

async function launch(pw) {
  const tries = [{}, ...["/opt/pw-browsers/chromium", "/usr/bin/google-chrome", "/usr/bin/chromium"].filter(existsSync).map((executablePath) => ({ executablePath })), { channel: "chrome" }, { channel: "msedge" }];
  for (const t of tries) {
    try { return await pw.chromium.launch(t); } catch { /* 다음 */ }
  }
  return stop("크롬을 찾지 못했어요. npx playwright install chromium 뒤에 다시");
}

/** 막다른 프록시: 내 컴퓨터(127.0.0.1) 말고는 전부 아무도 안 듣는 곳으로 보내요 */
const DEAD_END = { server: "http://127.0.0.1:9", bypass: "<-loopback>,127.0.0.1" };
const isLocal = (url) => /^(http:\/\/127\.0\.0\.1:\d+\/|data:|blob:|about:)/.test(url);
/** 막은 바깥 주소 → 횟수 · 막지 못한 것 */
const blocked = new Map();
const leaked = new Set();
const block = (url) => { const { host } = new URL(url); blocked.set(host, (blocked.get(host) ?? 0) + 1); };

async function newPage(browser, step = {}, { route: cut = true, proxy = true } = {}) {
  const now = step.now ? new Date(step.now) : NOW;
  const ctx = await browser.newContext({
    viewport: SIZE, screen: SIZE, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "ko-KR", timezoneId: "Asia/Seoul", colorScheme: "light",
    ...(proxy ? { proxy: DEAD_END } : {}),
    serviceWorkers: "block", // 서비스 워커의 요청은 가로챌 수 없어서 아예 꺼요
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"
  });
  if (cut) {
    await ctx.route("**/*", (route) => {
      const url = route.request().url();
      if (isLocal(url)) return route.continue();
      block(url);
      return route.abort("internetdisconnected");
    });
    await ctx.routeWebSocket(/.*/, (ws) => { block(ws.url()); ws.close(); });
  }
  ctx.on("response", (r) => { if (!isLocal(r.url())) leaked.add(new URL(r.url()).host); });
  // 가짜 DB(e2e/mocks/firestore.js)가 window.__store에 장부를 내놓는 순간, 앱이 읽기 전에 우리 가짜 내역으로 바꿔 넣어요
  // 무작위(복권 · 한마디)도 늘 같은 순서로 → 전 · 후 화면이 같게
  await ctx.addInitScript((docs) => {
    if (location.hostname !== "127.0.0.1") return;
    let r = 7;
    Math.random = () => { r = (r * 48271) % 2147483647; return r / 2147483647; };
    let store;
    Object.defineProperty(window, "__store", {
      configurable: true, get: () => store,
      set: (m) => {
        store = m;
        m.clear();
        const kept = sessionStorage.getItem("verify:store"); // t.reopen(): 서버에 저장된 채로 앱만 다시 열기
        for (const [k, v] of kept ? JSON.parse(kept) : docs) m.set(k, v);
        window.__verifySeeded = true;
      }
    });
  }, step.real ? [] : seed(step));
  const page = await ctx.newPage();
  page.setDefaultTimeout(6000);
  await page.clock.install({ time: now });
  return page;
}

/**
 * 잠금이 정말 막는지 먼저 확인. 진짜 서버 대신 내 컴퓨터에 "바깥" 서버를 하나 띄워서 (주소가 달라 앱에는 바깥이에요)
 * 잠금이 없으면 닿고 → 하나씩만 걸어도 안 닿는지 봐요. 인터넷이 없는 곳에서도 제대로 된 시험이 돼요
 */
async function proveSafe(browser, sites) {
  const hits = new Set();
  const outside = createServer((req, res) => { hits.add(req.url.slice(1)); res.writeHead(200, { "access-control-allow-origin": "*" }).end("hi"); });
  outside.on("upgrade", (req, socket) => { hits.add(req.url.slice(1)); socket.destroy(); });
  await new Promise((done) => outside.listen(0, "localhost", done));
  const host = `localhost:${outside.address().port}`;
  const PAGE = ["fetch", "xhr", "img", "beacon", "ws"]; // 페이지 안에서 보내는 것
  const WAYS = [...PAGE, "popup", "go", "request"]; // + 새 창 · 주소 옮기기 · 브라우저를 안 거치는 page.request
  /** 바깥에 닿은 방법들 */
  const reach = async (url, locks) => {
    const page = await newPage(browser, { real: true }, locks);
    await page.goto(url);
    hits.clear();
    await page.evaluate(async (host) => {
      const u = (w) => `http://${host}/${w}`;
      const quiet = (f) => new Promise((done) => { try { f(done); } catch { done(); } });
      await Promise.all([
        fetch(u("fetch")).catch(() => {}),
        quiet((done) => { const x = new XMLHttpRequest(); x.onloadend = done; x.open("POST", u("xhr")); x.send("x"); }),
        quiet((done) => { const i = new Image(); i.onload = i.onerror = done; i.src = u("img"); }),
        quiet((done) => { navigator.sendBeacon(u("beacon"), "x"); done(); }),
        quiet((done) => { const w = new WebSocket(`ws://${host}/ws`); w.onclose = w.onerror = done; })
      ]);
    }, host);
    await page.request.post(`http://${host}/request`, { timeout: 2000 }).catch(() => {});
    await page.evaluate((u) => { window.open(u); }, `http://${host}/popup`);
    await page.waitForTimeout(300);
    await page.goto(`http://${host}/go`, { timeout: 2000 }).catch(() => {});
    await new Promise((r) => setTimeout(r, 300));
    await page.context().close();
    return WAYS.filter((w) => hits.has(w));
  };
  const OFF = { route: false, proxy: false };
  const open = await reach(sites[0] + PROBE, OFF);
  if (open.length < WAYS.length) stop(`안전 시험을 할 수 없어요 (잠금 없이도 시험 서버에 안 닿아요: ${WAYS.filter((w) => !open.includes(w)).join(", ")})`);
  // 하나씩만 걸었을 때 그 잠금이 맡은 것을 막는지 → 마지막엔 실제로 쓰는 것처럼 다 걸고 전부
  const tests = [
    ["요청 끊기(route)", sites[0] + PROBE, { route: true, proxy: false }, WAYS.filter((w) => w !== "request")],
    ["막다른 프록시", sites[0] + PROBE, { route: false, proxy: true }, WAYS],
    ...sites.map((s) => ["페이지 잠금(CSP)", `${s}version.json`, OFF, PAGE]),
    ...sites.map((s) => ["모든 잠금", `${s}version.json`, {}, WAYS])
  ];
  for (const [name, url, locks, ways] of tests) {
    const out = (await reach(url, locks)).filter((w) => ways.includes(w));
    if (out.length) stop(`${name}가 바깥 연결을 막지 못해요 (${out.join(", ")}). 실제 가계부를 건드릴 수 있어서 화면을 열지 않았어요`);
  }
  outside.close();
  blocked.clear();
  leaked.clear();
}

// ---- 한 단계 ----

const CSP_BLOCK = /Content Security Policy/;
const IGNORE = /Content Security Policy|Failed to load resource|net::ERR_|ERR_INTERNET_DISCONNECTED/;

/**
 * 그 글이 그대로 있는지 찾는 정규식. 금액 앞뒤에 숫자 · 부호가 더 붙어 있으면 다른 돈이라 안 맞아요
 * ("2,485,000원"을 찾는데 "-2,485,000원"이나 "12,485,000원"이면 못 찾은 걸로)
 */
const exact = (want) => (want instanceof RegExp ? want : new RegExp(`${/^\d/.test(want) ? "(?<![\\d,.+\\-−])" : ""}${want.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}${/\d$/.test(want) ? "(?![\\d,.])" : ""}`));

/** 어느 화면에서나 지켜야 하는 것 */
const pageProblems = () => {
  const out = [];
  const w = document.documentElement.clientWidth;
  if (document.scrollingElement.scrollWidth > w) out.push(`화면이 옆으로 넘쳐요 (${document.scrollingElement.scrollWidth}px)`);
  const skip = (el) => el.closest('[aria-hidden="true"], [inert], [data-pane]:not([data-pane="cur"])') || !el.checkVisibility({ checkOpacity: true });
  /** 옆으로 밀어서 보는 줄(필터 · 추천)에 든 것 */
  const inRow = (el) => { for (let p = el.parentElement; p; p = p.parentElement) if (["auto", "scroll"].includes(getComputedStyle(p).overflowX) && p.scrollWidth > p.clientWidth) return true; return false; };
  const name = (el) => (el.getAttribute("aria-label") || el.textContent || el.id || el.tagName).trim().replace(/\s+/g, " ").slice(0, 30);
  for (const el of document.querySelectorAll("button, input, select, textarea, h1, h2, h3, h4, .num")) {
    if (skip(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.width && (r.right > w + 1 || r.left < -1) && !inRow(el)) out.push(`화면 밖으로 나갔어요: "${name(el)}" (${Math.round(r.left)} ~ ${Math.round(r.right)})`);
  }
  // 금액은 한 줄로 다 보여야 해요 (…으로 잘리면 틀린 돈으로 읽혀요)
  for (const el of document.querySelectorAll(".num")) if (!skip(el) && el.clientWidth && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== "visible") out.push(`금액이 잘렸어요: "${name(el)}"`);
  // 아래 탭 · 창의 저장 버튼은 늘 화면 안에
  for (const el of document.querySelectorAll('nav[aria-label="메뉴"] button, [role="dialog"] button[type="submit"][form]')) {
    if (!skip(el) && el.getBoundingClientRect().bottom > innerHeight + 1) out.push(`화면 아래로 나갔어요: "${name(el)}"`);
  }
  // 바탕과 거의 같은 색이라 안 보이는 글자 (어둡게에서 색을 빠뜨렸을 때). 그림 바탕 · 반투명이 섞이면 건너뛰어요
  const rgb = (s) => { const m = /rgba?\(([^)]+)\)/.exec(s)?.[1].split(/[ ,/]+/).filter(Boolean).map(Number); return m && { c: m.slice(0, 3), a: m[3] ?? 1 }; };
  const lum = (c) => { const [r, g, b] = c.map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const faint = new Set();
  for (const el of document.querySelectorAll("body *")) {
    const text = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join("").trim();
    if (!/[가-힣A-Za-z0-9]/.test(text) || skip(el) || el.closest("svg, option, script, style, :disabled")) continue;
    const ink = rgb(getComputedStyle(el).color);
    let bg = null;
    for (let p = el; p; p = p.parentElement) {
      const s = getComputedStyle(p), b = rgb(s.backgroundColor);
      if (s.backgroundImage !== "none" || Number(s.opacity) < 1 || (b && b.a > 0 && b.a < 1)) break;
      if (b && b.a === 1) { bg = b.c; break; }
    }
    if (!ink || ink.a < 1 || !bg) continue;
    const [hi, lo] = [lum(ink.c), lum(bg)].sort((a, b) => b - a);
    if ((hi + 0.05) / (lo + 0.05) < 1.4) faint.add(text.slice(0, 20));
  }
  if (faint.size) out.push(`바탕과 색이 비슷해서 글자가 안 보여요: ${[...faint].slice(0, 5).map((s) => `"${s}"`).join(" · ")}${faint.size > 5 ? ` 외 ${faint.size - 5}곳` : ""}`);
  // 계산이 깨지면 나오는 글자
  const values = [...document.querySelectorAll("input, textarea")].filter((e) => e.checkVisibility()).map((e) => e.value).join("\n");
  const broken = /NaN|undefined|Infinity|\[object |Invalid Date/.exec(`${document.body.innerText}\n${values}`);
  if (broken) out.push(`계산이 깨진 글자가 보여요: "${broken[0]}"`);
  return out;
};

/** 장부 문서가 누구 것인지 (어긋난 게 있으면 알려줄 때) */
const ownerOf = (path, d) => d?.spender || d?.owner || d?.who || d?.name || "";
/** 앱이 스스로 고치는 것 (사본 · 최장 기록): 바뀌어도 괜찮아요 */
const AUTO = [/^monthSummaries\//, /^monthArchives\//, /^config\/noSpendBest$/];
/** 내 프로필에서 앱이 스스로 고치는 칸 (화면 설정 · 소식 읽은 시각) */
const MY_AUTO = ["prefs", "updatedAt", "feedSeenAt"];

/** 처음 장부와 달라진 문서 중 고치기로 한 것(changes) 말고 */
function strayChanges(first, last, changes = []) {
  const out = [];
  const plain = (path, d) => {
    if (!d) return null;
    const c = { ...d };
    if (path === "profiles/u1") MY_AUTO.forEach((k) => delete c[k]);
    return JSON.stringify(Object.entries(c).sort(([a], [b]) => a.localeCompare(b)));
  };
  for (const path of new Set([...first.keys(), ...last.keys()])) {
    if ([...AUTO, ...changes].some((r) => (r instanceof RegExp ? r.test(path) : r === path))) continue;
    const [a, b] = [first.get(path), last.get(path)];
    if (plain(path, a) === plain(path, b)) continue;
    const who = ownerOf(path, a ?? b);
    out.push(`손대면 안 되는 기록이 ${!a ? "생겼어요" : !b ? "지워졌어요" : "바뀌었어요"}: ${path}${who ? ` (${who})` : ""}`);
  }
  return out;
}

/** 움직임(창이 올라오기 · 스크롤 · 숫자)이 멎을 때까지. 움직이는 도중에 찍으면 전 · 후가 다르게 나와요 */
const still = async (page) => {
  const look = () => page.evaluate(() => {
    const moving = document.getAnimations().filter((a) => a.playState === "running" && a.effect?.getComputedTiming().iterations !== Infinity).length;
    const spots = [window.scrollY, ...[...document.querySelectorAll("[data-scroller], .overflow-x-auto")].flatMap((e) => [e.scrollTop, e.scrollLeft])];
    return `${moving}|${spots.map(Math.round).join()}|${document.body.innerText}`;
  });
  let last = await look();
  for (let i = 0, same = 0; i < 40 && same < 3; i++) {
    await page.waitForTimeout(100);
    const now = await look();
    same = now === last && now.startsWith("0|") ? same + 1 : 0;
    last = now;
  }
};

async function runStep(browser, step, sites, dir) {
  const page = await newPage(browser, step);
  const url = step.real ? sites.real : sites.fake;
  const now = step.now ? new Date(step.now) : NOW;
  const problems = [];
  const shots = [];
  let lastSaved = null;
  page.on("pageerror", (e) => problems.push(`앱 오류: ${e.message.split("\n")[0]}`));
  page.on("console", (m) => {
    const out = CSP_BLOCK.test(m.text()) && /'((?:https?|wss?):\/\/[^/']+)/.exec(m.text())?.[1];
    if (out) block(out);
    if (m.type() === "error" && !IGNORE.test(m.text()) && isLocal(m.location().url || "about:")) problems.push(`콘솔 오류: ${m.text().split("\n")[0].slice(0, 200)}`);
  });
  page.on("response", (r) => { if (isLocal(r.url()) && r.status() >= 400) problems.push(`앱 파일이 없어요 (${r.status()}): ${new URL(r.url()).pathname}`); });
  const look = async (where) => { for (const p of await page.evaluate(pageProblems)) if (!problems.includes(`${where}: ${p}`)) problems.push(`${where}: ${p}`); };
  const loc = (x) => (typeof x === "string" ? page.getByRole("button", { name: x, exact: true }).filter({ visible: true }).last() : x);
  const readStore = async () => new Map((await page.evaluate(() => [...window.__store].map(([k, v]) => [k, JSON.parse(JSON.stringify(v))]))).map(([k, v]) => [k.replace(BASE, ""), v]));
  const t = {
    page,
    /** 앱 열기 (로딩 화면이 걷힐 때까지) */
    open: async (search = "") => {
      await page.goto(url + search);
      await page.locator(".splash").waitFor({ state: "detached", timeout: 15_000 });
      if (!step.real && !(await page.evaluate(() => window.__verifySeeded === true))) throw new Error("가짜 DB가 아니에요. 여기서 멈춰요");
    },
    /** 저장된 채로 앱만 껐다 켜기 */
    reopen: async () => {
      await page.waitForTimeout(100);
      await page.evaluate(() => sessionStorage.setItem("verify:store", JSON.stringify([...window.__store])));
      await t.open();
    },
    /** 손가락으로 누르기: 버튼 이름(똑같이) 또는 locator */
    tap: (x) => loc(x).tap(),
    /** 아래 탭: 홈 · 내역 · 분석 · 나 (분석은 안의 작은 탭까지: t.tab("분석", "흐름")) */
    tab: async (name, sub) => {
      await page.locator(`[data-tab="${{ 홈: "home", 내역: "list", 분석: "analysis", 나: "me" }[name]}"]`).tap();
      if (sub) await page.locator('[data-pane="cur"]').getByRole("tab", { name: sub, exact: true }).tap();
      await page.waitForTimeout(350);
    },
    /** 지금 탭의 화면 (옆으로 밀 때 보이는 옆 화면 말고) */
    cur: page.locator('[data-pane="cur"]'),
    /** 맨 앞에 떠 있는 창 */
    sheet: page.locator('[role="dialog"]:not([aria-hidden="true"])').last(),
    /** 창이 다 닫혔는지 */
    closed: async () => { await page.locator('[role="dialog"], [role="alertdialog"]').first().waitFor({ state: "detached" }).catch(() => { throw new Error("창이 안 닫혔어요"); }); },
    /** 확인 창: 글자가 맞는지 보고 버튼 누르기. t.ask(["제목", "15,000원 → 16,000원"], "수정하기") */
    ask: async (texts, button) => {
      const box = page.getByRole("alertdialog");
      await box.waitFor().catch(() => { throw new Error(`확인 창이 안 떠요 (${[texts].flat()[0]})`); });
      const said = (await box.innerText()).replace(/\s+/g, " ");
      for (const s of [texts].flat()) if (!exact(s).test(said)) throw new Error(`확인 창에 "${s}"가 없어요: ${said}`);
      if (!button) return;
      await box.getByRole("button", { name: button, exact: true }).tap();
      await box.waitFor({ state: "detached" });
    },
    /** 글자가 보여야 해요 (창 뒤에 가린 글자도 찾으니 다른 데 없는 글자로. 입력 칸에 적은 글은 못 찾아요) / 안 보여야 해요 */
    see: async (text, where = page) => { await where.getByText(exact(text)).filter({ visible: true }).first().waitFor().catch(() => { throw new Error(`"${text}"가 안 보여요`); }); },
    gone: async (text, where = page) => {
      for (let i = 0; i < 60; i++) { if (!(await where.getByText(exact(text)).filter({ visible: true }).count())) return; await page.waitForTimeout(100); }
      throw new Error(`"${text}"가 아직 보여요`);
    },
    /** 화면 한 칸에 그 글이 그대로 있는지 (금액은 이걸로 · 부호나 자릿수가 다르면 실패). 줄바꿈 · 띄어쓰기는 한 칸으로 */
    text: async (what, locator, want) => {
      let got;
      for (let i = 0; i < 40; i++) {
        got = (await locator.first().innerText().catch(() => "(없음)")).replace(/\s+/g, " ").trim();
        if (exact(want).test(got)) return;
        await page.waitForTimeout(50);
      }
      throw new Error(`${what}: "${want}"여야 하는데 "${got}"`);
    },
    /** 가짜 장부에 저장된 것: { transactions: { id: 기록 }, goals, cards, recurring, inflows, months, config, profiles, lottery, settlements … } */
    data: async () => {
      const out = {};
      for (const [path, d] of await readStore()) { const [col, id] = path.split("/"); (out[col] ??= {})[id] = d; }
      return new Proxy(out, { get: (o, k) => o[k] ?? (typeof k === "string" ? {} : undefined) });
    },
    /** 저장된 게 맞는지 (저장은 바로 되지만 혹시 몰라 잠깐 기다려요) */
    saved: async (what, fn) => {
      let last;
      for (let i = 0; i < 20; i++) {
        last = fn(await t.data());
        if (last === true) { lastSaved = { what, fn }; return; }
        await new Promise((r) => setTimeout(r, 50));
      }
      throw new Error(`저장이 달라요: ${what}${last === false || last === undefined ? "" : ` (${JSON.stringify(last)})`}`);
    },
    /** 상대에게 보낼 뻔한 알림들 (가짜 DB 빌드는 진짜 알림 서버를 안 불러요) */
    pushes: () => page.evaluate(() => window.__pushes ?? []),
    /** 창 안을 이 칸이 가운데 오게 내리기 (사진 찍기 전에. 늘 같은 자리가 되게) */
    bring: async (locator) => { await still(page); await locator.evaluate((e) => e.scrollIntoView({ block: "center", behavior: "instant" })); },
    ok: (cond, what) => { if (!cond) throw new Error(what); },
    /** 화면 사진 + 어느 화면에서나 지켜야 하는 것 확인. { full: true }면 아래 끝까지 */
    shot: async (name, { full = false } = {}) => {
      await still(page);
      const at = Number(now) + (shots.length + 1) * TICK;
      const cur = await page.evaluate(() => Date.now());
      await page.clock.pauseAt(at > cur ? at : cur + 1000);
      await page.evaluate(() => document.fonts.ready.then(() => true));
      await look(name);
      const file = join(dir, `${step.name}__${name}.png`.replace(/[\\/:*?"<>| ]/g, "_"));
      // 버전 번호 · 배포 시각은 늘 달라서 가려요
      await page.screenshot({ path: file, fullPage: full, animations: "disabled", caret: "hide", mask: [page.locator("#appVersion")], maskColor: "#D8DEE6",
        // 창 뒤 흐림은 그릴 때마다 점 몇 개가 달라져서 꺼요 (그래서 사진에선 창 뒤가 또렷해요)
        // 긴 사진에서는 떠 있는 아래 탭이 가운데 내용을 가려서 숨겨요 (아래 탭은 보통 사진에서 봐요)
        style: `* { backdrop-filter: none !important; }${full ? ' nav[aria-label="메뉴"] { visibility: hidden !important; }' : ""}` });
      shots.push({ name, file, full });
      await page.clock.resume();
    }
  };
  try {
    if (!step.closed) await t.open(step.search);
    const first = step.real ? null : new Map(seed(step).map(([k, v]) => [k.replace(BASE, ""), v]));
    await step.run(t);
    await look("끝난 화면");
    // 늦게 오는 저장(두 번 저장 · 뒤늦은 덮어쓰기)까지 기다렸다가 마지막 확인을 한 번 더
    await still(page);
    await page.waitForTimeout(300);
    if (lastSaved && lastSaved.fn(await t.data()) !== true) problems.push(`저장한 뒤에 또 바뀌었어요: ${lastSaved.what}`);
    if (first) problems.push(...strayChanges(first, await readStore(), step.changes));
  } catch (e) {
    problems.push(e.message.split("\n").slice(0, 3).join(" ").replace(/\u001b\[\d+m/g, "").slice(0, 400));
    const file = join(dir, `${step.name}__실패.png`.replace(/[\\/:*?"<>| ]/g, "_"));
    await page.screenshot({ path: file, animations: "disabled" }).then(() => shots.push({ name: "실패한 순간", file, fail: true })).catch(() => { /* 화면이 닫혔어요 */ });
  }
  await page.context().close();
  return { name: step.name, problems, shots };
}

/** 넷씩 같이 */
async function runAll(browser, steps, sites, dir) {
  mkdirSync(dir, { recursive: true });
  const out = [];
  let i = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (i < steps.length) { const n = i++; out[n] = await runStep(browser, steps[n], sites, dir); }
  }));
  return out;
}

// ---- 사진 비교 ----

const dataUrl = (file) => `data:image/png;base64,${readFileSync(file).toString("base64")}`;

/** 두 사진의 다른 점: 달라진 비율(%) · 달라진 곳을 표시한 "전 | 후 | 달라진 곳" 사진. 길이가 다르면 긴 쪽에 맞춰요 */
async function compare(page, before, after, title, file) {
  const pct = await page.evaluate(async ([a, b, title]) => {
    const load = async (src) => { const i = new Image(); i.src = src; await i.decode(); return i; };
    const [A, B] = [await load(a), await load(b)];
    const w = Math.max(A.width, B.width), h = Math.max(A.height, B.height);
    const px = (img) => { const c = new OffscreenCanvas(w, h).getContext("2d", { willReadFrequently: true }); c.drawImage(img, 0, 0); return c.getImageData(0, 0, w, h); };
    const p = px(A), q = px(B);
    const d = new ImageData(w, h);
    let n = 0;
    for (let i = 0; i < p.data.length; i += 4) {
      const diff = Math.max(...[0, 1, 2, 3].map((k) => Math.abs(p.data[i + k] - q.data[i + k])));
      const on = diff > 12;
      if (on) n++;
      for (let k = 0; k < 3; k++) d.data[i + k] = on ? [230, 40, 60][k] : 255 - (255 - q.data[i + k]) * 0.25;
      d.data[i + 3] = 255;
    }
    if (!n) return 0;
    const c = document.createElement("canvas");
    c.width = w * 3 + 80; c.height = h + 70;
    const x = c.getContext("2d");
    x.fillStyle = "#444"; x.fillRect(0, 0, c.width, c.height);
    x.fillStyle = "#fff"; x.font = "bold 32px sans-serif";
    ["고치기 전", "고친 뒤", "달라진 곳 (빨강)"].forEach((s, i) => x.fillText(i ? s : `${title} · ${s}`, i * (w + 40) + 10, 46));
    x.drawImage(A, 0, 70); x.drawImage(B, w + 40, 70); x.putImageData(d, (w + 40) * 2, 70);
    c.id = "out"; document.body.replaceChildren(c);
    return (n / (w * h)) * 100;
  }, [dataUrl(before), dataUrl(after), title]);
  if (pct > 0) await page.locator("#out").screenshot({ path: file });
  return pct;
}

/** 여러 장을 한 장에 (한눈에 보기) */
async function sheet(page, list, file) {
  await page.setContent(`<body style="margin:0;background:#444;width:1600px"><div style="display:grid;grid-template-columns:repeat(4,390px);gap:10px;align-items:start;font:bold 15px sans-serif;color:#fff">${list.map((s) => `<div><div style="height:26px;line-height:26px;padding-left:6px;overflow:hidden;white-space:nowrap">${s.title}</div><img width="390" src="${dataUrl(s.file)}"></div>`).join("")}</div>`);
  await page.locator("body").screenshot({ path: file });
}

// ---- 시작 ----

const extraFile = opts["--extra"];
if (extraFile && !existsSync(extraFile)) stop(`--extra 파일이 없어요: ${extraFile}`);
const extra = extraFile ? ((await import(pathToFileURL(resolve(extraFile)))).default ?? []).map((s) => ({ ...s, extra: true })) : [];
if (extraFile && !extra.length) stop("--extra 파일에 단계가 없어요 (export default [ … ])");
const only = opts["--only"]?.split(",").map((s) => s.trim());
const unknown = only?.filter((n) => !STEPS.some((s) => s.name === n)) ?? [];
if (unknown.length) stop(`그런 단계가 없어요: ${unknown.join(", ")}. 있는 것: ${STEPS.map((s) => s.name).join(", ")}`);
const steps = [...STEPS.filter((s) => !only || only.includes(s.name)), ...extra];
if (new Set(steps.map((s) => s.name)).size < steps.length) stop("이름이 같은 단계가 있어요. --extra 단계의 이름을 바꿔주세요");

mkdirSync(TMP, { recursive: true });
const ref = beforeRef();
const OUT = join(TMP, "result");
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

console.log(`고치기 전: ${git("log", "-1", "--format=%h %s", ref)}`);
console.log(`고친 뒤:   지금 작업 폴더 (${git("status", "--porcelain") ? "아직 커밋 안 한 것 포함" : git("log", "-1", "--format=%h %s")})\n`);

if (!existsSync(join(ROOT, "node_modules")) && !run("패키지 설치", "npm", ["ci"], ROOT)) stop("패키지를 설치하지 못했어요");
const quick = !!opts["--quick"];
// 테스트도 바깥에 못 나가게 (Firebase를 부르는 테스트가 생겨도). 정말 막는지 먼저 시험해요 (192.0.2.1 = 어디에도 없는 시험용 주소)
const guard = { NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --import=${new URL("./no-network.mjs", import.meta.url).href}`.trim() };
const tryOut = spawnSync(process.execPath, ["-e", 'fetch("http://192.0.2.1/").catch((e) => console.log(e.cause?.code)); require("net").connect(443, "192.0.2.1").on("error", (e) => console.log(e.code))'], { encoding: "utf8", env: { ...process.env, ...guard }, timeout: 20_000 });
if (tryOut.stdout?.trim().split(/\s+/).join() !== "EVERIFYBLOCKED,EVERIFYBLOCKED") stop(`테스트의 바깥 연결을 막지 못해요 (${tryOut.stdout}${tryOut.stderr})`);
const testOk = quick || run("테스트", "npm", ["test"], ROOT, guard);
const afterDir = join(TMP, "after");
if (!buildAt(ROOT, afterDir, "고친 뒤")) { console.log("\n결과: 실패 (빌드가 안 돼서 화면은 못 열어봤어요)"); process.exit(1); }
const beforeDir = buildBefore(ref);

// 눌러볼 빌드에 진짜 서버 주소가 없는지 (진짜 빌드에서는 찾아내는지 먼저 봐서, 찾는 방법이 되는지도 같이 시험해요)
const inReal = realServers(join(afterDir, "real"));
if (!inReal.some((h) => h.startsWith("firestore.")) || !PUSH_HOST || !inReal.includes(PUSH_HOST)) stop("안전 시험을 할 수 없어요 (진짜 빌드에서 Firebase · 알림 서버 주소를 못 찾아요. REAL을 고쳐주세요)");
for (const d of [beforeDir, afterDir]) {
  const found = realServers(join(d, "fake"));
  if (found.length) stop(`가짜 DB 빌드에 진짜 서버 주소가 있어요 (${found.join(", ")}). e2e/mocks로 안 바뀐 거라 화면을 열지 않았어요`);
}

const browser = await launch(loadPlaywright());
const open = async (dir) => { const [real, fake] = [await serve(join(dir, "real")), await serve(join(dir, "fake"))]; return { real: real.url, fake: fake.url, close: () => { real.close(); fake.close(); } }; };
const [siteA, siteB] = [await open(beforeDir), await open(afterDir)];
await proveSafe(browser, [siteB.fake, siteB.real, siteA.fake, siteA.real]);
console.log("안전 확인 … 통과 (진짜 서버 주소 없는 빌드 · 바깥 연결을 막는 잠금이 모두 돼요)");

console.log(`화면 눌러보기 … ${steps.length}단계 × 전 · 후`);
const before = await runAll(browser, steps, siteA, join(OUT, "before"));
const after = await runAll(browser, steps, siteB, join(OUT, "after"));

const paint = await (await browser.newContext({ viewport: { width: 1600, height: 1000 } })).newPage();
const lines = [];
const changed = [];
let failed = 0;
for (const [i, a] of after.entries()) {
  const b = before[i];
  const bad = a.problems.length > 0;
  if (bad) failed++;
  const note = bad
    ? b.problems.length ? "고치기 전에도 실패" : "이번에 고치면서 깨졌어요"
    : b.problems.length ? "고치기 전엔 실패 → 지금은 통과" : steps[i].extra ? "주의: 고치기 전에도 통과해서, 고친 걸 증명하지 못해요" : "";
  lines.push(`${bad ? "실패" : "통과"}  ${a.name}${note ? `  (${note})` : ""}`);
  for (const p of a.problems) lines.push(`        ${p}`);
  if (!bad) for (const p of b.problems) lines.push(`        고치기 전: ${p}`);
  for (const s of a.shots) {
    if (s.fail) { lines.push(`        사진: ${s.file}`); continue; }
    const old = b.shots.find((x) => x.name === s.name && !x.fail);
    const title = `${a.name} · ${s.name}`;
    if (!old) { changed.push({ title, text: "고치기 전 사진 없음", file: s.file }); continue; }
    const file = join(OUT, "diff", `${a.name}__${s.name}.png`.replace(/[\\/:*?"<>| ]/g, "_"));
    mkdirSync(join(OUT, "diff"), { recursive: true });
    const pct = await compare(paint, old.file, s.file, title, file);
    if (pct > 0) changed.push({ title, text: `${pct < 0.1 ? "0.1% 미만" : `${pct.toFixed(1)}%`} 달라짐${pct < 0.5 ? " (작아도 금액 한 줄일 수 있어요)" : ""}`, file });
  }
  for (const s of b.shots) if (!s.fail && !a.shots.some((x) => x.name === s.name)) changed.push({ title: `${a.name} · ${s.name}`, text: "고친 뒤 사진 없음", file: s.file });
}
const all = after.flatMap((a) => a.shots.map((s) => ({ title: `${a.name} · ${s.name}`, file: s.file, full: s.full })));
const sheets = [];
// 아래 끝까지 찍은 긴 사진은 넷씩, 보통 사진은 여덟씩
for (const [list, n] of [[all.filter((s) => !s.full), 8], [all.filter((s) => s.full), 4]]) {
  for (let i = 0; i < list.length; i += n) {
    const file = join(OUT, `한눈에_${sheets.length + 1}.png`);
    await sheet(paint, list.slice(i, i + n), file);
    sheets.push(file);
  }
}
await browser.close();
siteA.close();
siteB.close();

if (leaked.size) { failed++; lines.push(`실패  바깥 주소에서 답이 왔어요: ${[...leaked].join(", ")}`); }
const good = testOk && !failed;
const report = [
  "", ...lines, "",
  `화면 사진 ${all.length}장 · 달라진 화면 ${changed.length}장`,
  ...changed.map((c) => `  ${c.title} — ${c.text}\n    ${c.file}`),
  "", "고친 뒤 한눈에 보기:", ...sheets.map((s) => `  ${s}`),
  "", `막은 바깥 요청: ${[...blocked].map(([h, n]) => `${h} ${n}번`).join(", ") || "없음"} · 나간 요청 ${leaked.size}개`,
  "", `결과: ${good ? "통과" : `실패 (${[testOk ? "" : "테스트", failed ? `화면 ${failed}개` : ""].filter(Boolean).join(" · ")})`}${quick || only ? " — 일부만 확인했어요. 올리기 전에 옵션 없이 한 번 더" : ""}${good && changed.length ? ` — 달라진 화면 ${changed.length}장의 사진을 열어 봐야 끝나요` : ""}`
].join("\n");
console.log(report);
writeFileSync(join(OUT, "결과.txt"), report);
// 오래된 "고치기 전" 빌드는 이번 것만 남기고 치워요 (임시 폴더 안)
for (const d of readdirSync(TMP)) if (d.startsWith("before-") && d !== `before-${ref.slice(0, 12)}`) rmSync(join(TMP, d), { recursive: true, force: true });
process.exit(good ? 0 : 1);
