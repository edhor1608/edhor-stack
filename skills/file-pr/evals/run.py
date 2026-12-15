#!/usr/bin/env python3
"""Generic eval harness for skills (canonical copy; other skills' evals/ symlink it).

Reads cases.json from its own directory (the symlink's directory, so each skill
gets its own cases). Runs each case as a headless `claude -p` session in an
isolated empty cwd (so the agent can't cheat off repo context), then asserts:
  1. trigger behavior — was the skill invoked (or correctly NOT invoked)?
  2. outcome — regex must_match / must_not_match against the final answer text,
     plus optional filesystem asserts for skills with side effects.

Per the "outcomes, not paths" rule: trigger mismatches on should_trigger=true
cases are warnings, not failures — correct answers without the skill signal the
skill may be retirable. should_trigger=false cases DO fail on trigger.

cases.json top-level keys:
  skill          — skill name for trigger detection (required)
  seed_files     — {abs-path: content} written before the run, removed after
  guard_dir      — dir watched for files the run creates; they're deleted after
  restore_files  — files snapshotted before and byte-restored after the run

per-case keys: id, prompt, should_trigger, must_match, must_not_match,
  fs_must_exist / fs_must_not_exist (globs), fs_must_contain ([[path, regex]]),
  fs_max_matches ([[glob, n]])

Usage:
  ./run.py                 # all cases, 1 trial each
  ./run.py --trials 3      # reliability check
  ./run.py --case some-id
  ./run.py --model sonnet  # eval against a different model
  ./run.py --ablate        # run with the skill hidden: if outcomes still pass,
                           # the base model has absorbed the skill (retirement signal)
"""
import argparse, concurrent.futures, glob, json, os, pathlib, re, subprocess, sys, tempfile

HERE = pathlib.Path(__file__).parent
CFG = json.loads((HERE / "cases.json").read_text())
SKILL_NAME = CFG["skill"]


def run_case(case, model, timeout):
    cmd = ["claude", "-p", case["prompt"], "--output-format", "stream-json",
           "--verbose", "--max-turns", "12"]
    if model:
        cmd += ["--model", model]
    with tempfile.TemporaryDirectory(prefix="skill-eval-") as cwd:
        try:
            proc = subprocess.run(cmd, capture_output=True, text=True,
                                  timeout=timeout, cwd=cwd, stdin=subprocess.DEVNULL)
        except subprocess.TimeoutExpired:
            return {"error": "timeout", "triggered": None, "answer": ""}
    triggered, answer = False, ""
    for line in proc.stdout.splitlines():
        try:
            ev = json.loads(line)
        except json.JSONDecodeError:
            continue
        if ev.get("type") == "assistant":
            for block in ev.get("message", {}).get("content", []):
                if (block.get("type") == "tool_use" and block.get("name") == "Skill"
                        and block.get("input", {}).get("skill") == SKILL_NAME):
                    triggered = True
        elif ev.get("type") == "result":
            answer = ev.get("result") or ""
    if not answer:
        return {"error": f"no result (rc={proc.returncode}): {proc.stderr[-300:]}",
                "triggered": triggered, "answer": ""}
    return {"error": None, "triggered": triggered, "answer": answer}


def _expand(p):
    return os.path.expanduser(p)


def judge(case, out):
    """Returns (passed, notes)."""
    if out["error"]:
        return False, [f"run error: {out['error']}"]
    notes, passed = [], True
    for rx in case.get("must_match", []):
        if not re.search(rx, out["answer"], re.I):
            passed = False
            notes.append(f"missing /{rx}/")
    for rx in case.get("must_not_match", []):
        if re.search(rx, out["answer"], re.I):
            passed = False
            notes.append(f"forbidden /{rx}/ matched")
    for g in case.get("fs_must_exist", []):
        if not glob.glob(_expand(g)):
            passed = False
            notes.append(f"fs missing {g}")
    for g in case.get("fs_must_not_exist", []):
        hits = glob.glob(_expand(g))
        if hits:
            passed = False
            notes.append(f"fs unexpected {hits}")
    for path, rx in case.get("fs_must_contain", []):
        p = pathlib.Path(_expand(path))
        if not (p.exists() and re.search(rx, p.read_text(), re.I)):
            passed = False
            notes.append(f"{path} lacks /{rx}/")
    for g, n in case.get("fs_max_matches", []):
        hits = glob.glob(_expand(g))
        if len(hits) > n:
            passed = False
            notes.append(f"{g}: {len(hits)} files, max {n}")
    if case["should_trigger"] and not out["triggered"]:
        notes.append("WARN: skill not triggered (retirement signal if answer still correct)")
    if not case["should_trigger"] and out["triggered"]:
        passed = False
        notes.append("over-trigger: skill loaded on a case that shouldn't need it")
    return passed, notes


def snapshot_guard():
    guard = CFG.get("guard_dir")
    if not guard:
        return None, set(), {}
    gdir = pathlib.Path(_expand(guard))
    pre = {p for p in gdir.rglob("*") if p.is_file()} if gdir.exists() else set()
    saved = {}
    for f in CFG.get("restore_files", []):
        p = pathlib.Path(_expand(f))
        saved[p] = p.read_bytes() if p.exists() else None
    return gdir, pre, saved


def cleanup_guard(gdir, pre, saved):
    if gdir is None:
        return
    for p in {p for p in gdir.rglob("*") if p.is_file()} - pre:
        print(f"[cleanup] removing eval-created file {p}", flush=True)
        p.unlink()
    for p, content in saved.items():
        if content is None:
            p.unlink(missing_ok=True)
        else:
            p.write_bytes(content)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--trials", type=int, default=1)
    ap.add_argument("--case", help="run only this case id")
    ap.add_argument("--model", help="model override for the session under eval")
    ap.add_argument("--timeout", type=int, default=240)
    ap.add_argument("--jobs", type=int, default=4)
    ap.add_argument("--ablate", action="store_true",
                    help="hide the skill for the whole run (ablation test)")
    args = ap.parse_args()

    cases = CFG["cases"]
    if args.ablate:
        # Trigger asserts are meaningless without the skill; judge outcomes only.
        for c in cases:
            c["should_trigger"] = False
    if args.case:
        cases = [c for c in cases if c["id"] == args.case]
        if not cases:
            sys.exit(f"no case named {args.case}")

    skill_dir = HERE.parent
    hidden = skill_dir.parent / f".{skill_dir.name}.ablated"
    gdir, pre, saved = snapshot_guard()
    for path, content in CFG.get("seed_files", {}).items():
        p = pathlib.Path(_expand(path))
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(content)
        print(f"[seed] {p}", flush=True)
    if args.ablate:
        # Hiding the directory removes the skill from the agent's listing.
        # NOTE: temporarily breaks symlinks into this dir and any concurrent
        # session's access to this skill — don't run alongside real work.
        skill_dir.rename(hidden)
        print(f"[ablation] skill hidden at {hidden}", flush=True)

    jobs = [(c, t) for c in cases for t in range(args.trials)]
    results = {}
    try:
        run_all(jobs, results, args)
    finally:
        if args.ablate:
            hidden.rename(skill_dir)
            print("[ablation] skill restored", flush=True)
        cleanup_guard(gdir, pre, saved)
    report(cases, results)


def run_all(jobs, results, args):
    with concurrent.futures.ThreadPoolExecutor(max_workers=args.jobs) as pool:
        futs = {pool.submit(run_case, c, args.model, args.timeout): (c, t) for c, t in jobs}
        for fut in concurrent.futures.as_completed(futs):
            c, t = futs[fut]
            out = fut.result()
            passed, notes = judge(c, out)
            results.setdefault(c["id"], []).append((passed, notes, out))
            state = "PASS" if passed else "FAIL"
            print(f"[{state}] {c['id']} trial {t+1}"
                  + (f"  ({'; '.join(notes)})" if notes else ""), flush=True)


def report(cases, results):
    print("\n=== summary ===")
    total_pass = total = 0
    any_fail = False
    for c in cases:
        runs = results.get(c["id"], [])
        n_pass = sum(1 for p, _, _ in runs if p)
        total_pass += n_pass
        total += len(runs)
        if n_pass < len(runs):
            any_fail = True
        print(f"{c['id']}: {n_pass}/{len(runs)}")
        for p, notes, out in runs:
            if not p:
                print(f"    answer was: {out['answer'][:200]!r}")
    print(f"\ntotal: {total_pass}/{total}")
    sys.exit(1 if any_fail else 0)


if __name__ == "__main__":
    main()
