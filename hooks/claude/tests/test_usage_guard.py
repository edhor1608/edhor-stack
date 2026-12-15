import importlib.util
import json
import os
import subprocess
import sys
import tempfile
import unittest
import unittest.mock
from datetime import datetime, timedelta, timezone
from pathlib import Path

SCRIPT = Path(__file__).parents[1] / "scripts/usage-guard.py"


def at(minutes: float) -> str:
    return (datetime.now(timezone.utc) + timedelta(minutes=minutes)).isoformat()


def plan(percent, reset_minutes, kind="session"):
    return {"kind": kind, "percent": percent, "resets_at": at(reset_minutes)}


class UsageGuardTest(unittest.TestCase):
    def setUp(self):
        self.state = tempfile.mkdtemp()

    def run_guard(self, response, session="s1"):
        fake = Path(self.state) / "fake.json"
        fake.write_text(response if isinstance(response, str) else json.dumps(response))
        (Path(self.state) / "usage-cache.json").unlink(missing_ok=True)
        env = {**os.environ, "USAGE_GUARD_FAKE_JSON": str(fake), "USAGE_GUARD_STATE_DIR": self.state}
        result = subprocess.run([sys.executable, str(SCRIPT)], input=json.dumps({"session_id": session}),
                                capture_output=True, text=True, env=env, timeout=20)
        self.assertEqual(result.returncode, 0, result.stderr)
        return json.loads(result.stdout) if result.stdout.strip() else None

    def context(self, output):
        return output["hookSpecificOutput"]["additionalContext"]

    def test_high_percentage_close_to_reset_is_safe(self):
        self.assertIsNone(self.run_guard({"limits": [plan(95, 10)]}))

    def test_slow_weekly_pace_is_safe(self):
        self.assertIsNone(self.run_guard({"limits": [plan(87, 6 * 60, "weekly_all")]}))

    def test_fresh_window_below_floor_never_fires(self):
        self.assertIsNone(self.run_guard({"limits": [plan(3, 280)]}))

    def test_fast_pace_at_half_usage_warns(self):
        output = self.run_guard({"limits": [plan(50, 4 * 60)]})
        self.assertIn("WARN", self.context(output))
        self.assertRegex(self.context(output), r"runs out in 6\d minutes")
        self.assertNotIn("systemMessage", output)

    def test_imminent_runout_asks_to_reroute(self):
        output = self.run_guard({"limits": [plan(92, 4 * 60)]})
        self.assertIn("WRAPUP", self.context(output))
        self.assertIn("Same model elsewhere", self.context(output))
        self.assertIn("systemMessage", output)

    def test_exhausted_plan_without_extra_usage_wraps_up(self):
        self.assertIn("WRAPUP", self.context(self.run_guard({"limits": [plan(100, 30)]})))

    def test_burst_below_floor_still_wraps_up(self):
        self.assertIn("WRAPUP", self.context(self.run_guard({"limits": [plan(19, 298)]})))

    def test_scoped_weekly_limits_fire_separately(self):
        limits = [dict(plan(60, 5 * 86400 / 60, "weekly_scoped"), scope={"model": {"display_name": name}})
                  for name in ("Opus", "Sonnet")]
        output = self.run_guard({"limits": limits})
        self.assertIn("Opus", self.context(output))
        self.assertIn("Sonnet", self.context(output))

    def test_invalid_rows_stay_silent(self):
        for row in ({"kind": "session", "percent": 100, "resets_at": "invalid"},
                    {"kind": "session", "percent": 100, "resets_at": "2026-10-26T12:00:00"},
                    {"kind": "session", "percent": float("inf"), "resets_at": at(60)}):
            with self.subTest(row=row):
                self.assertIsNone(self.run_guard({"limits": [row]}))

    def test_fires_once_per_session_and_window(self):
        response = {"limits": [plan(92, 4 * 60)]}
        self.assertIsNotNone(self.run_guard(response))
        self.assertIsNone(self.run_guard(response))
        self.assertIsNotNone(self.run_guard(response, session="s2"))

    def test_exhausted_plan_on_extra_usage_throttles(self):
        response = {"limits": [plan(100, 60)], "extra_usage": {"is_enabled": True},
                    "spend": {"enabled": True, "used": {"amount_minor": 1200, "currency": "EUR", "exponent": 2}}}
        output = self.run_guard(response)
        self.assertIn("OVERAGE", self.context(output))
        self.assertIn("EUR 12.00", self.context(output))

    def test_extra_usage_budget_has_no_pace_exemption(self):
        response = {"limits": [plan(100, 10)], "extra_usage": {"is_enabled": True},
                    "spend": {"enabled": True, "used": {"amount_minor": 9200, "currency": "EUR", "exponent": 2},
                              "limit": {"amount_minor": 10000}}}
        self.assertIn("WRAPUP", self.context(self.run_guard(response)))

    def test_extra_usage_budget_waits_for_an_exhausted_plan(self):
        response = {"limits": [plan(50, 4 * 60)], "extra_usage": {"is_enabled": True},
                    "spend": {"enabled": True, "used": {"amount_minor": 9200, "currency": "EUR", "exponent": 2},
                              "limit": {"amount_minor": 10000}}}
        self.assertIsNone(self.run_guard(response))

    def test_exhausted_extra_usage_budget_leaves_plan_limits_in_charge(self):
        spend = {"enabled": True, "used": {"amount_minor": 213719, "currency": "EUR", "exponent": 2},
                 "limit": {"amount_minor": 0}}
        response = {"extra_usage": {"is_enabled": True}, "spend": spend}
        self.assertIsNone(self.run_guard({**response, "limits": [plan(8, 4 * 60)]}))
        self.assertIn("WRAPUP", self.context(self.run_guard({**response, "limits": [plan(100, 60)]})))

    def test_daily_extra_usage_over_five_percent_wraps_up(self):
        (Path(self.state) / "daily-spend.json").write_text(
            json.dumps({"date": datetime.now().strftime("%Y-%m-%d"), "amount": 1000}))
        for spent, expected in ((1400, "OVERAGE"), (1600, "WRAPUP")):
            with self.subTest(spent=spent):
                response = {"limits": [plan(100, 60)], "extra_usage": {"is_enabled": True},
                            "spend": {"enabled": True, "used": {"amount_minor": spent, "currency": "EUR", "exponent": 2},
                                      "limit": {"amount_minor": 10000}}}
                self.assertIn(expected, self.context(self.run_guard(response, session=str(spent))))

    def test_expired_window_is_ignored(self):
        self.assertIsNone(self.run_guard({"limits": [plan(99, -5)]}))

    def test_bad_responses_fail_open(self):
        for response in ("not json", {"unexpected": True}, {"limits": [{"percent": 95}]}):
            with self.subTest(response=response):
                self.assertIsNone(self.run_guard(response))

    @unittest.skipIf(sys.platform == "darwin", "macOS reads the keychain")
    def test_token_comes_from_the_credentials_file_outside_macos(self):
        (Path(self.state) / ".credentials.json").write_text(
            json.dumps({"claudeAiOauth": {"accessToken": "token-1"}}))
        spec = importlib.util.spec_from_file_location("usage_guard", SCRIPT)
        guard = importlib.util.module_from_spec(spec)
        with unittest.mock.patch.dict(os.environ, {"CLAUDE_CONFIG_DIR": self.state}):
            spec.loader.exec_module(guard)
        self.assertTrue(guard.read_token() == "token-1", "token not read from CLAUDE_CONFIG_DIR")


if __name__ == "__main__":
    unittest.main()
