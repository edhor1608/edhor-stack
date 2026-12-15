#!/usr/bin/env python3
"""usage-guard: end runs gracefully before available usage is exhausted.

PostToolUse + UserPromptSubmit hook. Reads https://api.anthropic.com/api/oauth/usage
(cached for CACHE_TTL_S) and injects `additionalContext` when a limit needs action:

  warn     a plan window runs out before its reset at its current pace,
           or the paid extra usage budget crosses WARN_AT (80%)
  wrapup   a plan window runs out within WRAPUP_ETA_S at its pace or is at 100%,
           or the paid extra usage budget crosses WRAPUP_AT (90%)
           or more than DAILY_SHARE (5%) of it was spent today
  overage  a plan window is at 100% while paid extra usage is active;
           repeats every OVERAGE_STEP spent

Extra usage with budget left carries a run past its plan windows, so they stay silent
and the budget only counts once a plan window is exhausted. An exhausted budget counts
as no extra usage, and the plan windows decide again.

Pace is the window's average rate since it began, as CodexBar computes it for Claude:
it runs out after (100 - percent) * elapsed / percent seconds. A high percentage
shortly before the reset is safe; a low one at a fast pace warns. Because the API
reports whole percents, the rate uses one percent less, needs MIN_ELAPSED_S of window
history, and below PACE_FLOOR percent only an imminent run-out counts.

Every failure exits 0 without output, so the hook never breaks a run. The OAuth
token is read where Claude Code stores it: on macOS the keychain item
"Claude Code-credentials" (account $USER), elsewhere $CLAUDE_CONFIG_DIR/.credentials.json
(default ~/.claude). State lives in the same config directory, so two accounts on one
machine never share a cache.
Each (session, window, level) fires once; keying on resets_at re-arms it after a reset.

Tests: USAGE_GUARD_FAKE_JSON (canned response), USAGE_GUARD_STATE_DIR,
USAGE_GUARD_WARN_AT, USAGE_GUARD_WRAPUP_AT.
"""

import fcntl
import json
import math
import os
import subprocess
import sys
import time
import urllib.request
from datetime import datetime

USAGE_URL = "https://api.anthropic.com/api/oauth/usage"
CACHE_TTL_S = 120
CURL_TIMEOUT_S = 5
WINDOW_S = {"session": 5 * 3600, "weekly_all": 7 * 86400, "weekly_scoped": 7 * 86400}
PACE_FLOOR = 20
MIN_ELAPSED_S = 120
WRAPUP_ETA_S = 600

CONFIG_DIR = os.environ.get("CLAUDE_CONFIG_DIR") or os.path.expanduser("~/.claude")
STATE_DIR = os.environ.get(
    "USAGE_GUARD_STATE_DIR",
    os.path.join(CONFIG_DIR, "hooks/usage-guard-state"),
)
CACHE_FILE = os.path.join(STATE_DIR, "usage-cache.json")
LATCH_FILE = os.path.join(STATE_DIR, "latches.json")
LOG_FILE = os.path.join(STATE_DIR, "usage-guard.log")
LOCK_FILE = os.path.join(STATE_DIR, "usage-guard.lock")
DAY_FILE = os.path.join(STATE_DIR, "daily-spend.json")

WARN_AT = int(os.environ.get("USAGE_GUARD_WARN_AT", "80"))
WRAPUP_AT = int(os.environ.get("USAGE_GUARD_WRAPUP_AT", "90"))
OVERAGE_STEP = 50
DAILY_SHARE = 5


def log(msg: str) -> None:
    try:
        with open(LOG_FILE, "a") as f:
            f.write(f"{time.strftime('%Y-%m-%dT%H:%M:%S')} {msg}\n")
    except OSError:
        pass


def read_credentials() -> str:
    if sys.platform == "darwin":
        return subprocess.run(
            ["security", "find-generic-password",
             "-s", "Claude Code-credentials",
             "-a", os.environ.get("USER", ""), "-w"],
            capture_output=True, text=True, timeout=5,
        ).stdout
    with open(os.path.join(CONFIG_DIR, ".credentials.json")) as f:
        return f.read()


def read_token() -> str:
    return json.loads(read_credentials())["claudeAiOauth"]["accessToken"]


def fetch_usage() -> dict:
    fake = os.environ.get("USAGE_GUARD_FAKE_JSON")
    if fake:
        with open(fake) as f:
            return json.load(f)
    req = urllib.request.Request(
        USAGE_URL,
        headers={
            "Authorization": f"Bearer {read_token()}",
            "anthropic-beta": "oauth-2025-04-20",
        },
    )
    with urllib.request.urlopen(req, timeout=CURL_TIMEOUT_S) as resp:
        return json.load(resp)


def write_json(path: str, data: dict) -> None:
    os.makedirs(STATE_DIR, exist_ok=True)
    tmp = f"{path}.{os.getpid()}.tmp"
    with open(tmp, "w") as f:
        json.dump(data, f)
    os.replace(tmp, path)


def read_json(path: str) -> dict:
    try:
        with open(path) as f:
            data = json.load(f)
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def get_usage_cached() -> dict:
    cache = read_json(CACHE_FILE)
    if time.time() - cache.get("fetched_at", 0) < CACHE_TTL_S:
        return cache.get("data", {})
    # Stamp the attempt first, so a failing endpoint is retried once per TTL, not per tool call.
    write_json(CACHE_FILE, {"fetched_at": time.time()})
    try:
        data = fetch_usage()
        if "limits" not in data:
            raise ValueError(f"unexpected usage response: {list(data)[:5]}")
    except Exception as e:
        log(f"fetch failed: {e!r}")
        return {}
    write_json(CACHE_FILE, {"fetched_at": time.time(), "data": data})
    return data


def day_start(amount) -> float:
    today = time.strftime("%Y-%m-%d")
    day = read_json(DAY_FILE)
    if day.get("date") != today:
        day = {"date": today, "amount": amount}
        write_json(DAY_FILE, day)
    return day.get("amount", amount)


def reset_time(lim: dict):
    try:
        reset = datetime.fromisoformat(lim["resets_at"])
    except (KeyError, TypeError, ValueError):
        return None
    return reset.timestamp() if reset.tzinfo else None


def reset_minute(lim: dict):
    reset = reset_time(lim)
    return lim.get("resets_at") if reset is None else round(reset / 60)


def expired(lim: dict) -> bool:
    reset = reset_time(lim)
    return reset is not None and reset < time.time()


def runout_seconds(lim: dict):
    """Seconds until the window runs out at its average pace; None when it lasts or is unknown."""
    window = WINDOW_S.get(lim.get("kind"))
    reset = reset_time(lim)
    pct = lim["percent"]
    if window is None or reset is None:
        return None
    left = reset - time.time()
    elapsed = window - left
    if not 0 < left <= window or elapsed <= 0:
        return None
    if elapsed < MIN_ELAPSED_S or pct <= 1:
        return None
    eta = (100 - pct) * elapsed / (pct - 1)
    return eta if eta < left else None


def limit_label(lim: dict) -> str:
    if "label" in lim:
        return lim["label"]
    scope = lim.get("scope") or {}
    model = (scope.get("model") or {}).get("display_name")
    base = {"session": "5-hour session window",
            "weekly_all": "weekly limit (all models)",
            "weekly_scoped": "weekly limit"}.get(lim["kind"], lim["kind"])
    return f"{base} for {model}" if model else base


def effective_limits(data: dict) -> tuple:
    limits = data.get("limits", [])
    extra = data.get("extra_usage") or {}
    spend = data.get("spend") or {}
    if not extra.get("is_enabled", spend.get("enabled", False)):
        return limits, []
    if (extra.get("user_disabled") or extra.get("disabled_reason")
            or extra.get("spend_limit_reached") or spend.get("disabled_reason")):
        return limits, []

    used = spend.get("used") or {}
    budget = spend.get("limit") or {}
    amount = used.get("amount_minor", extra.get("used_credits"))
    cap = budget.get("amount_minor", extra.get("monthly_limit"))
    currency = used.get("currency", extra.get("currency", ""))
    scale = 10 ** used.get("exponent", extra.get("decimal_places", 2))
    if cap is not None and (cap < 0 or amount is None or amount >= cap):
        return limits, []
    start = None if cap is None else day_start(amount)
    spent = (amount or 0) / scale
    overage = [{
        **lim,
        "window": f"{reset_minute(lim)}|{int(spent // OVERAGE_STEP)}",
        "label": f"{limit_label(lim)} (extra usage: {currency} {spent:.2f} spent)",
    } for lim in limits if (lim.get("percent") or 0) >= 100]
    if cap is None or not overage:
        return [], overage

    return [{
        "kind": "extra_usage",
        "percent": round(amount / cap * 100, 2),
        "resets_at": extra.get("resets_at") or "next billing period",
        "window": extra.get("resets_at") or time.strftime("%Y-%m"),
        "label": (f"extra usage budget ({currency} {amount / scale:.2f} used, "
                  f"{max(0, cap - amount) / scale:.2f} remaining of {cap / scale:.2f})"),
    }, {
        "kind": "extra_usage_daily",
        "percent": round((amount - start) / cap * 100, 2),
        "resets_at": "midnight",
        "window": time.strftime("%Y-%m-%d"),
        "label": f"extra usage spent today ({currency} {(amount - start) / scale:.2f} of the budget)",
    }], overage


def level_of(lim: dict):
    pct = lim.get("percent")
    if isinstance(pct, bool) or not isinstance(pct, (int, float)) or not math.isfinite(pct):
        return None
    if lim.get("kind") == "extra_usage_daily":
        return "wrapup" if pct > DAILY_SHARE else None
    if lim.get("kind") == "extra_usage":
        return "wrapup" if pct >= WRAPUP_AT else "warn" if pct >= WARN_AT else None
    if reset_time(lim) is None:
        return None
    if pct >= 100:
        return "wrapup"
    eta = runout_seconds(lim)
    if eta is None or (eta > WRAPUP_ETA_S and pct < PACE_FLOOR):
        return None
    lim["eta"] = eta
    return "wrapup" if eta <= WRAPUP_ETA_S else "warn"


def describe(lim: dict) -> str:
    eta = lim.get("eta")
    pace = f"; at this pace it runs out in {eta / 60:.0f} minutes" if eta is not None else ""
    return f"- {limit_label(lim)}: {lim['percent']}% used, resets {lim['resets_at']}{pace}"


ACTIONS = {
    "wrapup": (
        "Reroute before you stop. Start no new tasks or fan-outs in this thread, then:\n"
        "1. Same model elsewhere: check with orchestrator_capabilities whether this model runs in "
        "another harness or provider instance with its own limits. If so, hand the remaining work "
        "there with delegate_task.\n"
        "2. Another model: otherwise judge whether another model can take the task, given its "
        "reasoning and quality needs, context, tools and remaining size. Hand over only what it can "
        "do; a bounded part may fit when the whole task does not.\n"
        "3. Handover: if no reroute is responsible, bring the work to a safe state and write a "
        "handover (prefer the /handoff skill): goal, verified results, exact work and Git state, "
        "open work, next step after reset. Then end the turn.\n"
        "A delegate gets a complete brief, since it does not see this conversation; you keep "
        "ownership of verifying its result. Tell the user which limit runs out, when it resets, "
        "and what you did."),
    "warn": (
        "Keep working, but avoid large new tasks or agent fan-outs, prefer finishing work in "
        "flight, and persist intermediate results. Shortly before the limit runs out you will "
        "be asked to reroute or wrap up."),
    "overage": (
        "A plan limit is exhausted and this run consumes paid extra usage. Keep working, but "
        "start no new fan-outs or long-running work and run helpers on cheaper models. Tell the "
        "user which limit is exhausted, when it resets, and the options: pause until the reset, "
        "switch the main model with /model, or continue on extra usage. The user decides."),
}

SYSTEM_MESSAGES = {
    "wrapup": "usage-guard: a limit is about to run out; agent asked to reroute or hand over.",
    "overage": "usage-guard: plan limit exhausted, running on extra usage; pause or /model is your call.",
}


def main() -> None:
    try:
        hook_input = json.load(sys.stdin)
    except ValueError:
        hook_input = {}
    event = hook_input.get("hook_event_name", "PostToolUse")
    session = hook_input.get("session_id", "unknown")

    limits, overage = effective_limits(get_usage_cached())
    limits = [l for l in limits if not expired(l)]
    overage = [l for l in overage if not expired(l)]

    rated = [(lim, level_of(lim)) for lim in limits]
    level = next((lvl for wanted in ("wrapup", "warn") for _, lvl in rated if lvl == wanted), None)
    crossed = [lim for lim, lvl in rated if lvl == level] if level else []
    if level != "wrapup" and overage:
        level, crossed = "overage", overage
    if not level:
        return

    latches = read_json(LATCH_FILE)
    fresh = []
    for lim in crossed:
        scope = json.dumps(lim.get("scope"), sort_keys=True)
        key = f"{session}|{lim.get('kind')}|{scope}|{lim.get('window', reset_minute(lim))}|{level}"
        if key not in latches:
            latches[key] = time.time()
            fresh.append(lim)
    if not fresh:
        return
    cutoff = time.time() - 14 * 86400
    write_json(LATCH_FILE, {k: v for k, v in latches.items() if v > cutoff})

    message = f"[usage-guard] {level.upper()}\n" + "\n".join(map(describe, fresh)) + f"\n\n{ACTIONS[level]}"
    out = {"hookSpecificOutput": {"hookEventName": event, "additionalContext": message}}
    if level in SYSTEM_MESSAGES:
        out["systemMessage"] = SYSTEM_MESSAGES[level]
    log(f"fired level={level} event={event} session={session} "
        f"limits={[(l.get('kind'), l['percent'], l.get('eta')) for l in fresh]}")
    print(json.dumps(out))


if __name__ == "__main__":
    try:
        os.makedirs(STATE_DIR, exist_ok=True)
        with open(LOCK_FILE, "w") as lock:
            # A parallel hook already fetches and notifies; this one stays silent.
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            main()
    except BlockingIOError:
        pass
    except Exception as e:  # fail open, never break the run
        log(f"guard failed: {e!r}")
