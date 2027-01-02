#!/usr/bin/env python3
"""🖥️ GitHub '화면 점검'이 부르는 실행기: 점검 목록 · 묶음 나누기 · 통과 판정을 여기 한 곳에서 해요

  python3 e2e/run_checks.py --list --of 5              # 묶음마다 무엇이 들어가는지만 보기
  python3 e2e/run_checks.py --group 2 --of 5           # 2번 묶음 돌리기 (미리 4173에 가짜 DB 빌드를 띄워 두기)
  python3 e2e/run_checks.py --report 폴더              # 묶음들의 결과를 모아 표로 · 빠진 점검이 있으면 실패

- 새 점검 스크립트를 만들면 CHECKS에 한 줄만 더해요. 어느 묶음에 넣을지는 걸린 시간으로 알아서 정해요
- 걸린 시간이 적어둔 것과 많이 달라지면 결과 표에 나와요 → CHECKS의 초를 고치면 다시 고르게 나뉘어요
- 로그(<이름>.log)는 실행한 자리에, 스크린샷은 e2e/scripts/out/에 남아요
"""
import argparse, json, os, re, signal, subprocess, sys, threading, time
from pathlib import Path

HERE = Path(__file__).resolve().parent
SCRIPTS = HERE / "scripts"
OUT = SCRIPTS / "out"

# 통과 기준: 스크립트가 끝까지 돌고(종료 코드 0) 로그가 아래에 맞아야 해요
ALL_OK = lambda s: "ALL OK" in s
NONE_FAILED = lambda s: "FAILED: []" in s and "❌" not in s
NO_X = lambda s: "❌" not in s
RUNS = lambda s: True  # 참고용: 숫자 · 상태를 로그로 남겨요 · 스크립트가 멈출 때만 실패

# (이름, 걸리는 초 = 2027-01-01 GitHub에서 잰 값, 통과 기준, 하는 일)
CHECKS = [
    ("smoke", 85, NONE_FAILED, "모든 창 · 기록 · 수정 · 지우기 · 뒤로가기"),
    ("features", 360, ALL_OK, "도넛 · 내역 · 예산 · 카테고리 관리 · 업데이트"),
    ("updating", 70, ALL_OK, "⏳ 로딩 화면의 업데이트 중 · 실패 · 10초 · 쓰는 중"),
    ("confirm", 148, ALL_OK, "✏️ 수정 · 지우기 확인 창 · 🏆 등수 알림"),
    ("cards", 260, ALL_OK, "💳 카드 등록 · 결제 카드 · 홈 목표 · 혜택 상세 · 🎁 이벤트"),
    ("coin", 150, ALL_OK, "₿ 비트코인 등록 · 저절로 쌓기 · 맞추기 · 10초에 한 번"),
    ("inflow", 48, NONE_FAILED, "💵 들어온 돈 기록 · 가용 예산 · 고치기 · 지우기"),
    ("support", 47, NO_X, "📚 자기계발비 내 부담 30%만 저장 · 고치기 · 끄기 · 환불"),
    ("company", 75, NO_X, "🏢 회사 지원 · 카드 실적은 전체 요금 · 회사에서 받을 돈"),
    ("brief", 68, ALL_OK, "💳 전체 쓴 돈 · 📮 주간 · 월간 보고서"),
    ("budget_extra", 23, ALL_OK, "📊 항목별 예산의 회사 돈 · 상품권 옅은 막대"),
    ("discount", 52, NO_X, "🎟️ 바우처 · 할인 원래 가격 · 고치기 · 끄기 · 환불"),
    ("rollover", 17, ALL_OK, "🗓️ 달 · 해가 바뀔 때 · 오래된 기록"),
    ("search_reads", 13, ALL_OK, "🔎 전체 검색이 읽는 양 · 오래된 기록 고치기"),
    ("year_reads", 23, ALL_OK, "📦 연간 결산이 읽는 양 · 오래된 기록 고치기"),
    ("budget_fill", 7, ALL_OK, "📊 최근 평균으로 예산 채우기"),
    ("rest", 15, ALL_OK, "😴 숨은 화면은 연결 쉬기"),
    ("receipt", 40, ALL_OK, "📷 영수증으로 채우기 · 덮어쓰기 확인 · 실패"),
    ("split", 36, ALL_OK, "🧾 항목 나눠 적기"),
    ("cat_trend", 44, ALL_OK, "📈 항목별 흐름 꺾은선 · 지난달과 쌓이는 돈 비교"),
    ("rank", 51, NONE_FAILED, "🏆 우리 등수 한 줄 · 올리기 · 내리기 · 두 사람 꺾은선"),
    ("push_ask", 35, ALL_OK, "🔔 새 기기는 화면을 처음 누를 때 허락 창 한 번"),
    ("coupon_alert", 37, NONE_FAILED, "🎫 상대가 쓴 쿠폰 알림 창"),
    ("reveal", 300, ALL_OK, "👇 눌러서 새로 나온 칸이 버튼 · 키보드에 안 가리는지"),
    ("next_field", 329, ALL_OK, "⌨️ 키보드 ✓를 누르면 다음 칸으로"),
    ("swipe", 345, NONE_FAILED, "👆 옆으로 밀기 · 창 왼쪽 끝에서 뒤로"),
    ("reopen", 24, NONE_FAILED, "🔁 닫고 바로 다시 열기"),
    ("lottery_stale", 70, NONE_FAILED, "🎟️ 실시간 연결이 막혀도 긁은 복권이 홈에 바로 · 안 나오면 다시 시도"),
    ("offline", 12, RUNS, "오프라인 띠 · 저장 막기 · 다시 연결 (참고용)"),
    ("atomic", 3, RUNS, "동시에 누르기 (참고용)"),
    ("loading", 17, RUNS, "느린 인터넷 로딩 표시 (참고용)"),
    ("reads", 13, RUNS, "앱을 켤 때 읽는 문서 수 (참고용)"),
]
# 손으로만 돌리는 것 (GitHub에서는 처음부터 안 돌렸어요)
MANUAL = {"monkey", "numcheck"}

# 묶음 하나가 이 시간을 넘기면 남은 점검은 실패로 적고 끝내요. GitHub의 시간 제한(30분)에 걸리면
# 빨간 ✕가 아니라 회색 '취소'가 되고 무엇이 남았는지도 알 수 없어서, 그 전에 스스로 멈춰요
GROUP_LIMIT = 24 * 60


def plan(of):
    """오래 걸리는 것부터, 지금까지 가장 짧은 묶음에 넣어요 (늘 같은 결과)"""
    groups = [[] for _ in range(of)]
    for c in sorted(CHECKS, key=lambda c: (-c[1], c[0])):
        min(groups, key=lambda g: sum(x[1] for x in g)).append(c)
    return groups


def check_list():
    """스크립트를 만들고 목록에 안 넣었거나, 목록에만 있는 게 있으면 멈춰요"""
    names = [c[0] for c in CHECKS]
    files = {p.stem for p in SCRIPTS.glob("*.py")}
    wrong = [f"{n}.py가 목록에 없어요 (CHECKS나 MANUAL에 넣어주세요)" for n in sorted(files - set(names) - MANUAL)]
    wrong += [f"{n}.py 파일이 없어요" for n in names if n not in files]
    wrong += [f"{n}이 목록에 두 번 있어요" for n in sorted({n for n in names if names.count(n) > 1})]
    for w in wrong:
        note("error", "점검 목록", w)
    return not wrong


def mmss(s):
    return f"{int(s) // 60}분 {int(s) % 60:02d}초" if s >= 60 else f"{round(s)}초"


def note(kind, title, text):
    """GitHub 실행 화면 맨 위에 뜨는 표시 (로컬에서는 그냥 한 줄)"""
    if os.environ.get("GITHUB_ACTIONS"):
        esc = lambda s: s.replace("%", "%25").replace("\r", "%0D").replace("\n", "%0A")
        print(f"::{kind} title={esc(title).replace(':', '%3A').replace(',', '%2C')}::{esc(text)}", flush=True)
    else:
        print(f"[{title}] {text}", flush=True)


def summary(lines):
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as f:
            f.write("\n".join(lines) + "\n\n")


def family(pid):
    """그 프로그램이 띄운 것 전부 (크롬은 따로 떨어져 나가서 묶음으로 끄면 남아요)"""
    kids = {}
    for l in subprocess.run(["ps", "-eo", "pid=,ppid="], capture_output=True, text=True).stdout.splitlines():
        a, b = map(int, l.split())
        kids.setdefault(b, []).append(a)
    found, todo = [], [pid]
    while todo:
        p = todo.pop()
        found.append(p)
        todo += kids.get(p, [])
    return found


def run_one(name, rule, limit):
    """점검 하나: 화면과 <이름>.log에 같이 적어요 · (이유 또는 빈 글자, 걸린 초)"""
    env = {**os.environ, "PYTHONUNBUFFERED": "1"}
    if name == os.environ.get("BREAK_CHECK"):  # 🧪 빨간 표시가 제대로 나오는지 시험할 때만: 아무도 없는 주소를 열게 해요
        env["BUJA_URL"] = "http://localhost:9/"
    start, text, late = time.monotonic(), [], threading.Event()
    p = subprocess.Popen([sys.executable, str(SCRIPTS / f"{name}.py")], stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                         text=True, encoding="utf-8", errors="replace", env=env)

    def stop():
        late.set()
        for pid in family(p.pid):
            try:
                os.kill(pid, signal.SIGKILL)
            except ProcessLookupError:
                pass

    timer = threading.Timer(limit, stop)
    timer.start()
    with open(f"{name}.log", "w", encoding="utf-8") as f:
        for line in p.stdout:
            text.append(line)
            f.write(line)
            f.flush()
            print(line, end="", flush=True)
        code = p.wait()
        timer.cancel()
        why = ""
        if late.is_set():
            why = f"{mmss(limit)}가 지나도 안 끝나서 멈췄어요"
        elif code:
            why = f"스크립트가 실패로 끝났어요 (종료 코드 {code})"
        elif not rule("".join(text)):
            why = "통과 표시가 없거나 ❌가 있어요"
        if why:
            f.write(f"\n❌ {name}: {why}\n")
    if why:
        last = [l.strip() for l in text if "❌" in l or "FAILED" in l or "Error" in l] or [l.strip() for l in text if l.strip()]
        why += "".join(f"\n{l[:300]}" for l in last[-3:])
    return why, time.monotonic() - start


def run_group(no, of):
    if not check_list():
        return 1
    test = os.environ.get("BREAK_CHECK", "")
    if test and test not in {c[0] for c in CHECKS}:  # 잘못 적으면 아무것도 안 망가져서 '시험 통과'처럼 보여요
        note("error", "일부러 실패시키는 시험", f"'{test}'라는 점검이 없어요 (예: reopen)")
        return 1
    mine = plan(of)[no - 1]
    OUT.mkdir(parents=True, exist_ok=True)
    start, done = time.monotonic(), []
    for name, sec, rule, label in mine:
        print(f"::group::{name}.py · {label}" if os.environ.get("GITHUB_ACTIONS") else f"\n── {name}.py · {label}", flush=True)
        left = GROUP_LIMIT - (time.monotonic() - start)
        if left < 10:
            why, took = "묶음의 시간이 다 돼서 못 돌렸어요", 0
        else:
            why, took = run_one(name, rule, min(left, max(180, sec * 3)))
        if os.environ.get("GITHUB_ACTIONS"):
            print("::endgroup::", flush=True)
        print(f"{'❌' if why else '✅'} {name}.py · {mmss(took)}", flush=True)
        if why:
            note("error", f"{name}.py 실패", why)
        done.append({"name": name, "ok": not why, "why": why, "seconds": round(took, 1)})
        # 하나 끝날 때마다 적어둬요 (중간에 멈춰도 거기까지는 남게)
        (OUT / f"result-{no}.json").write_text(json.dumps({"group": no, "checks": done}, ensure_ascii=False, indent=1), encoding="utf-8")
    bad = [d["name"] for d in done if not d["ok"]]
    print(f"\n묶음 {no}/{of}: {len(done) - len(bad)}/{len(mine)} 통과 · {mmss(time.monotonic() - start)}" + (f" · 실패: {', '.join(bad)}" if bad else ""))
    return 1 if bad else 0


def report(folder):
    """묶음들이 남긴 결과 · 로그를 모아서, 목록에 있는 점검이 하나도 안 빠졌는지까지 봐요"""
    folder, got, sums = Path(folder), {}, {}
    for p in sorted(folder.rglob("result-*.json")):
        r = json.loads(p.read_text(encoding="utf-8"))
        sums[r["group"]] = sum(c["seconds"] for c in r["checks"])
        for c in r["checks"]:
            got[c["name"]] = {**c, "group": r["group"]}
    logs = {p.stem for p in folder.rglob("*.log")} & {c[0] for c in CHECKS}
    shots = len(list(folder.rglob("*.png")))
    rows, bad = [], []
    for name, sec, _, label in CHECKS:
        c = got.get(name)
        why = "결과가 없어요 (묶음이 중간에 멈췄어요)" if not c else c["why"] or ("" if name in logs else "로그가 없어요")
        if why:
            bad.append(name)
        took = c["seconds"] if c else 0
        drift = " ⏱️" if c and c["ok"] and abs(took - sec) > max(20, sec * 0.3) else ""
        rows.append((c["group"] if c else 99, f"| {'❌' if why else '✅'} | {c['group'] if c else '-'} | `{name}.py` | {label} | {mmss(took)}{drift} | {mmss(sec)} | {why.splitlines()[0] if why else ''} |"))
    head = f"{len(CHECKS) - len(bad)}/{len(CHECKS)} 통과" + (f" · 실패: {', '.join(bad)}" if bad else "")
    # 다시 돌릴 때 준비하다 멈추면 지난번 결과가 남아 있을 수 있어서, 묶음이 정말 다 통과했는지도 GitHub에 물어봐요
    stopped = os.environ.get("GROUPS_RESULT", "success") != "success"
    if stopped and not bad:
        head += " · 그런데 끝까지 못 돈 묶음이 있어요 (표는 지난번 결과일 수 있어요)"
    groups = " · ".join(f"묶음 {g} {mmss(s)}" for g, s in sorted(sums.items()))
    files = f"스크린샷 {shots}장 · 로그 {len(logs)}개"
    summary([f"### 🖥️ 화면 점검: {head}", "", f"{groups} · {files}", "",
             "| | 묶음 | 점검 | 하는 일 | 걸린 시간 | 적어둔 시간 | 이유 |", "|---|---|---|---|---|---|---|",
             *[r for _, r in sorted(rows, key=lambda r: r[0])], "", "⏱️ = 적어둔 시간과 많이 달라요. `e2e/run_checks.py`의 CHECKS를 고치면 묶음이 다시 고르게 나뉘어요"])
    for _, r in sorted(rows, key=lambda r: r[0]):
        print(r)
    note("error" if bad or stopped else "notice", "화면 점검 결과", f"{head}\n{groups}\n{files}")
    return 1 if bad or stopped else 0


if __name__ == "__main__":
    a = argparse.ArgumentParser()
    a.add_argument("--group", type=int)
    a.add_argument("--of", type=int, default=5)
    a.add_argument("--list", action="store_true")
    a.add_argument("--report")
    a = a.parse_args()
    if a.report:
        sys.exit(report(a.report))
    if a.list:
        for i, g in enumerate(plan(a.of), 1):
            print(f"묶음 {i} · {mmss(sum(c[1] for c in g))}: " + " · ".join(f"{c[0]} {c[1]}" for c in g))
        sys.exit(0 if check_list() else 1)
    if not a.group or not 1 <= a.group <= a.of:
        sys.exit("--group 1 … --of 묶음 수 로 불러주세요")
    sys.exit(run_group(a.group, a.of))
