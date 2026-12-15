import json
from pathlib import Path
import subprocess
import unittest

HOOK = Path(__file__).resolve().with_name("block-pr-comments.py")


def run_hook(raw):
    result = subprocess.run(["python3", str(HOOK)], input=raw, capture_output=True, text=True)
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout) if result.stdout.strip() else None


def claude(command):
    return run_hook(json.dumps({"tool_name": "Bash", "tool_input": {"command": command}}))


def cursor(command):
    return run_hook(json.dumps({"hook_event_name": "beforeShellExecution", "command": command, "cwd": "/tmp"}))


def denied(output):
    return output is not None and (
        output.get("permission") == "deny"
        or output.get("hookSpecificOutput", {}).get("permissionDecision") == "deny"
    )


class BlockPrCommentsTests(unittest.TestCase):
    def assert_denied(self, *commands):
        for command in commands:
            with self.subTest(command=command):
                self.assertTrue(denied(claude(command)))

    def assert_allowed(self, *commands):
        for command in commands:
            with self.subTest(command=command):
                self.assertIsNone(claude(command))

    def test_blocks_comment_commands(self):
        self.assert_denied(
            "gh pr comment 12 --body hi",
            "gh issue comment 12 --body hi",
            "gh pr review 12 --comment --body hi",
            "cd repo && timeout 30 gh pr comment 12 -b hi",
        )

    def test_allows_close_reopen_and_reads(self):
        self.assert_allowed("gh pr close 12 --comment done", "gh pr reopen 12 -c again", "gh pr view 12 --json reviews,comments")

    def test_blocks_rest_writes_and_allows_reads(self):
        self.assert_denied(
            "gh api --method POST repos/o/r/pulls/1/comments/5/replies --input reply.json",
            "gh api repos/o/r/issues/1/comments -f body=hi",
        )
        self.assert_allowed("gh api repos/o/r/pulls/1/comments --paginate")

    def test_blocks_graphql_comment_mutations(self):
        self.assert_denied(
            "gh api graphql -f query='mutation { addPullRequestReviewThreadReply(input:{pullRequestReviewThreadId:\"T\", body:\"x\"}) { comment { id } } }'",
            "gh api graphql -f query='mutation { addComment(input:{subjectId:\"S\", body:\"x\"}) { clientMutationId } }'",
            "gh api graphql -f query='mutation { submitPullRequestReview(input:{pullRequestReviewId:\"R\", event:COMMENT}) { clientMutationId } }'",
        )

    def test_allows_resolving_and_minimizing_threads(self):
        self.assert_allowed(
            "gh api graphql -f query='mutation { resolveReviewThread(input:{threadId:\"T\"}) { thread { id } } }'",
            "gh api graphql -f query='mutation { minimizeComment(input:{subjectId:\"C\", classifier:RESOLVED}) { clientMutationId } }'",
        )

    def test_allows_graphql_reads_with_variables(self):
        self.assert_allowed(
            "gh api graphql -f query='query($owner: String!, $pr: Int!) { repository(owner: $owner, name: \"r\") { pullRequest(number: $pr) { reviewThreads(first: 50) { nodes { isResolved } } } } }' -F owner=o -F pr=1",
        )

    def test_malformed_input_never_crashes(self):
        for raw in ("", "not json", "{}", '{"tool_input": null}', '{"command": null, "hook_event_name": "beforeShellExecution"}'):
            with self.subTest(raw=raw):
                self.assertIsNone(run_hook(raw))

    def test_blocks_t3_review_and_reply_tools_but_allows_resolve_and_reads(self):
        def t3(tool, tool_input):
            return run_hook(json.dumps({"hook_event_name": "PreToolUse", "tool_name": f"mcp__t3-code__{tool}", "tool_input": tool_input}))

        self.assertTrue(denied(t3("pull_request_review", {"verdict": "comment", "body": "hi"})))
        self.assertTrue(denied(t3("pull_request_respond", {"reviewThreadId": "T", "body": "done"})))
        self.assertTrue(denied(t3("pull_request_respond", {"body": "top-level comment"})))
        self.assertIsNone(t3("pull_request_respond", {"reviewThreadId": "T", "resolved": True}))
        self.assertIsNone(t3("pull_request_read", {"include": ["threads"]}))

    def test_blocks_pr_writes_routed_through_a_generic_tool_call(self):
        def wrapped(name, arguments):
            return run_hook(json.dumps({"hook_event_name": "PreToolUse", "tool_name": "tool_call", "tool_input": {"name": name, "arguments": arguments}}))

        self.assertTrue(denied(wrapped("mcp__t3-code__pull_request_review", {"verdict": "comment", "body": "hi"})))
        self.assertTrue(denied(wrapped("pull_request_respond", {"body": "top-level comment"})))
        self.assertIsNone(wrapped("pull_request_respond", {"reviewThreadId": "T", "resolved": True}))
        self.assertIsNone(wrapped("pull_request_read", {"include": ["threads"]}))

    def test_cursor_matcher_prefix_is_accepted(self):
        output = run_hook(json.dumps({"hook_event_name": "beforeMCPExecution", "tool_name": "MCP:pull_request_review", "tool_input": "{}"}))
        self.assertEqual(output["permission"], "deny")

    def test_cursor_mcp_hook_gets_cursor_shaped_deny(self):
        output = run_hook(json.dumps({"hook_event_name": "beforeMCPExecution", "tool_name": "pull_request_review", "tool_input": json.dumps({"verdict": "comment"}), "mcp_server_name": "t3-code"}))
        self.assertEqual(output["permission"], "deny")

    def test_antigravity_shell_and_mcp_calls_get_a_bare_decision(self):
        def antigravity(name, args):
            return run_hook(json.dumps({"hookEventName": "PreToolUse", "conversationId": "c", "cwd": "/tmp", "stepIdx": 2, "toolCall": {"id": "call_1", "name": name, "args": args}}))

        def lazy(tool, arguments):
            return antigravity("call_mcp_tool", {"ServerName": "t3-code", "ToolName": tool, "Arguments": arguments})

        for output in (
            antigravity("run_command", {"CommandLine": "cd repo && gh pr comment 12 --body hi", "WaitMsBeforeAsync": 5000}),
            lazy("pull_request_review", {"verdict": "comment", "body": "hi"}),
            lazy("pull_request_respond", json.dumps({"body": "top-level comment"})),
            lazy("tool_call", {"name": "pull_request_respond", "arguments": {"reviewThreadId": "T", "body": "done"}}),
            antigravity("mcp_t3-code_pull_request_review", {"verdict": "comment"}),
            antigravity("mcp_t3code_pull_request_review", {"verdict": "comment"}),
            antigravity("mcp_t3-code_pull_request_respond", None),
        ):
            # Antigravity parses hook output strictly: any key besides decision and reason invalidates it
            self.assertEqual(output.keys(), {"decision", "reason"})
            self.assertEqual(output["decision"], "deny")
        self.assertIsNone(antigravity("run_command", {"CommandLine": "gh pr checks 12"}))
        self.assertIsNone(lazy("pull_request_respond", {"reviewThreadId": "T", "resolved": True}))
        self.assertIsNone(lazy("orchestrator_capabilities", {}))
        self.assertIsNone(antigravity("read_file", {"Path": "/tmp/gh pr comment"}))

    def test_cursor_gets_cursor_shaped_deny_and_silent_allow(self):
        output = cursor("gh pr comment 12 --body hi")
        self.assertEqual(output["permission"], "deny")
        self.assertIn("pull/<n>#discussion_r<id>", output["agent_message"])
        self.assertIsNone(cursor("gh pr checks 12"))


if __name__ == "__main__":
    unittest.main()
