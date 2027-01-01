// 🧭 배포 전 파일 위치 확인 (deploy.yml · 화면 점검에서 맨 처음에 돌려요)
// zip을 풀어 GitHub 웹에 올릴 때 파일이 src/ 같은 제자리가 아니라 레포 맨 위(루트)에 올라가면,
// 앱은 예전 코드로 만들어지고 버전 숫자만 올라가요 (12/15 v3.0.95~96: 파일 22개가 맨 위에 올라감).
// 그래서 맨 위에 있으면 안 되는 코드 파일 · 폴더가 보이면 배포를 멈추고, 어디로 옮길지 알려줘요.
// 로컬에서: node .github/check-layout.mjs
import { appendFileSync, existsSync, readdirSync } from "node:fs";
import { extname, join } from "node:path";

const ROOT = process.cwd();
/** 맨 위에 있어도 되는 파일 */
const ROOT_FILES = new Set([
  ".gitignore", "CLAUDE.md", "README.md", "LICENSE", "index.html",
  "package.json", "package-lock.json", "postcss.config.js", "tailwind.config.js", "tsconfig.json", "vite.config.ts"
]);
/** 맨 위에 있어도 되는 폴더 */
const ROOT_DIRS = new Set([".git", ".github", ".claude", "node_modules", "dist", "src", "public", "e2e", "widget", "worker", "design", "docs"]);
/** 제자리를 찾을 때 안 보는 곳 (만들어지는 파일) */
const SKIP = new Set(["node_modules", "dist", ".git", "out", "__pycache__"]);
/** 코드 · 설정 파일: 맨 위에 있으면 (같은 이름이 레포에 없어도) 잘못 올라간 거예요 */
const CODE = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".css", ".py", ".json", ".yml", ".yaml", ".html", ".md", ".svg"]);

// 제자리 목록: 파일 이름 → 경로들, 폴더 이름 → 경로들
const files = new Map();
const dirs = new Map();
const add = (map, name, path) => map.set(name, [...(map.get(name) || []), path]);
function walk(rel) {
  for (const e of readdirSync(join(ROOT, rel), { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const path = `${rel}/${e.name}`;
    if (e.isDirectory()) { add(dirs, e.name, path); walk(path); }
    else add(files, e.name, path);
  }
}
for (const d of ROOT_DIRS) if (!SKIP.has(d) && existsSync(join(ROOT, d))) walk(d);

const errors = [];
const warnings = [];
const list = (paths) => paths.map((p) => `\`${p}\``).join(" · ");
for (const e of readdirSync(ROOT, { withFileTypes: true })) {
  const name = e.name;
  if (e.isDirectory()) {
    if (ROOT_DIRS.has(name)) continue;
    if (existsSync(join(ROOT, name, "package.json")) || existsSync(join(ROOT, name, "src"))) {
      errors.push([name + "/", `폴더째 올라갔어요. \`${name}/\` 안에 든 것들을 레포 맨 위에 올리고 \`${name}/\`는 지워주세요`]);
    } else if (dirs.has(name)) {
      errors.push([name + "/", `${list(dirs.get(name))} 자리 폴더예요. 맨 위의 것은 지우고 그 자리에 다시 올려주세요`]);
    } else {
      warnings.push([name + "/", "처음 보는 폴더예요. 필요한 폴더가 맞는지 확인해 주세요"]);
    }
    continue;
  }
  if (ROOT_FILES.has(name)) continue;
  if (files.has(name)) {
    errors.push([name, `${list(files.get(name))} 자리 파일이에요. 맨 위의 것은 지우고 그 자리에 다시 올려주세요`]);
  } else if (CODE.has(extname(name).toLowerCase())) {
    errors.push([name, "맨 위에 있으면 안 되는 코드 · 설정 파일이에요. 새 파일이면 맞는 폴더(대개 `src/` 아래)에 올려주세요"]);
  } else {
    warnings.push([name, "처음 보는 파일이에요. 맨 위에 둘 파일이 맞는지 확인해 주세요"]);
  }
}

// GitHub Actions: 줄마다 빨간 · 노란 표시 + 요약 표
const inActions = !!process.env.GITHUB_ACTIONS;
const esc = (s) => s.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
for (const [n, m] of errors) console.log(inActions ? `::error file=${n},title=파일 위치::${esc(`${n} → ${m}`)}` : `❌ ${n} → ${m}`);
for (const [n, m] of warnings) console.log(inActions ? `::warning file=${n},title=파일 위치::${esc(`${n} → ${m}`)}` : `⚠️ ${n} → ${m}`);
if (process.env.GITHUB_STEP_SUMMARY && (errors.length || warnings.length)) {
  const rows = [...errors.map(([n, m]) => `| ❌ | \`${n}\` | ${m} |`), ...warnings.map(([n, m]) => `| ⚠️ | \`${n}\` | ${m} |`)];
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, ["### 🧭 파일 위치 확인", "", "| | 맨 위에 있는 것 | 이렇게 옮겨요 |", "|---|---|---|", ...rows, ""].join("\n") + "\n");
}
if (errors.length) {
  console.log(`\n🧭 레포 맨 위에 잘못 올라간 게 ${errors.length}개 있어서 배포를 멈췄어요. 위 안내대로 옮기면 다시 배포돼요`);
  process.exit(1);
}
console.log(`🧭 파일 위치 확인: 괜찮아요${warnings.length ? ` (확인할 것 ${warnings.length}개)` : ""}`);
