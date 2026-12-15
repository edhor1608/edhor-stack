import os
from pathlib import Path
import shlex
import subprocess
import tempfile
import unittest

HOOK = Path(__file__).resolve().with_name("pre-commit-private")


class PreCommitTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory(prefix="staged-token-limit-")
        self.addCleanup(self.directory.cleanup)
        self.repo = Path(self.directory.name)
        self.env = {
            key: value for key, value in os.environ.items()
            if not key.startswith("GIT_")
        }
        self.env.update(GIT_CONFIG_NOSYSTEM="1", GIT_CONFIG_GLOBAL=os.devnull)
        self.git("init", "-q")
        self.git("config", "user.name", "Hook test")
        self.git("config", "user.email", "hook@example.invalid")
        hooks = self.repo / ".git" / "token-limit-hooks"
        hooks.mkdir()
        installed = hooks / "pre-commit"
        installed.write_bytes(HOOK.read_bytes())
        installed.chmod(0o755)
        self.git("config", "core.hooksPath", str(hooks))
        self.git("config", "commit.gpgsign", "false")

    def git(self, *args, check=True, env=None):
        return subprocess.run(
            ["git", *args], cwd=self.repo, env=env or self.env,
            capture_output=True, check=check,
        )

    def stage(self, name, content):
        path = self.repo / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(content)
        self.git("--literal-pathspecs", "add", "--", name)

    def hook(self, env=None, cwd=None):
        return subprocess.run(
            [str(HOOK)], cwd=cwd or self.repo, env=env or self.env,
            capture_output=True,
        )

    def baseline(self):
        self.git("-c", "core.hooksPath=/dev/null", "commit", "-qm", "Baseline")

    def documented_install(self):
        instructions = HOOK.with_name("README.md").read_text()
        commands = [block.split("```", 1)[0] for block in instructions.split("```sh\n")[1:]]
        install = next(command for command in commands if command.startswith("hook_dir="))
        install = install.replace(
            "/absolute/path/to/edhor-stack/hooks/git/pre-commit-private", shlex.quote(str(HOOK)),
        )
        return subprocess.run(
            ["sh", "-c", install], cwd=self.repo, env=self.env, capture_output=True,
        )

    def test_empty_index_passes(self):
        result = self.hook()
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_boundary_uses_bytes_divided_by_four(self):
        for size in (19_999, 20_000):
            with self.subTest(size=size):
                self.stage("source.py", b"x" * size)
                result = self.hook()
                self.assertEqual(result.returncode, 0, result.stderr)
        self.stage("source.py", b"x" * 20_001)
        result = self.hook()
        self.assertEqual(result.returncode, 1, result.stderr)
        self.assertIn(b"20,001 bytes = 5,000.25 tokens", result.stderr)
        for instruction in (b"responsibility", b"Update imports", b"Preserve behavior", b"git add --"):
            self.assertIn(instruction, result.stderr)

    def test_multibyte_text_counts_encoded_bytes(self):
        self.stage("source.py", ("é" * 10_001).encode())
        result = self.hook()
        self.assertEqual(result.returncode, 1, result.stderr)
        self.assertIn(b"20,002 bytes = 5,000.50 tokens", result.stderr)

    def test_untracked_and_unstaged_files_are_not_checked(self):
        self.stage("source.py", b"small")
        (self.repo / "source.py").write_bytes(b"x" * 20_001)
        (self.repo / "untracked.py").write_bytes(b"x" * 20_001)
        result = self.hook()
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_unstaged_fix_does_not_hide_large_staged_content(self):
        self.stage("source.py", b"x" * 20_001)
        (self.repo / "source.py").write_bytes(b"small")
        result = self.hook()
        self.assertEqual(result.returncode, 1, result.stderr)

    def test_unchanged_large_files_are_not_checked(self):
        self.stage("legacy.py", b"x" * 20_001)
        self.baseline()
        self.stage("new.py", b"small")
        result = self.hook()
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_deleted_large_files_are_not_checked(self):
        self.stage("legacy.py", b"x" * 20_001)
        self.baseline()
        self.git("rm", "legacy.py")
        result = self.hook()
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_renamed_large_file_is_checked(self):
        self.stage("legacy.py", b"x" * 20_001)
        self.baseline()
        self.git("mv", "legacy.py", "renamed.py")
        result = self.hook()
        self.assertEqual(result.returncode, 1, result.stderr)
        self.assertIn(b"renamed.py", result.stderr)

    def test_lockfiles_generated_files_and_vendor_are_excluded(self):
        names = (
            "package-lock.json", "nested/pnpm-lock.yaml", "bun.lock", "bun.lockb",
            "Cargo.lock", "poetry.lock", "uv.lock", "yarn.lock", "composer.lock",
            "go.sum", "Package.resolved", "packages.lock.json", "npm-shrinkwrap.json",
            ".terraform.lock.hcl", "gradle.lockfile",
            "src/client.generated.ts", "src/client.gen.ts", "src/Client.g.cs",
            "src/messages.pb.go", "src/messages_pb2.py", "src/messages_pb2_grpc.py",
            "static/client.min.js", "static/style.min.css", "static/client.js.map",
            "node_modules/pkg/index.js", "src/__generated__/types.ts",
            "generated/types.ts", "convex/_generated/api.js", "vendor/library.c",
        )
        for name in names:
            self.stage(name, b"x" * 20_001)
        result = self.hook()
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_regular_declarations_and_build_scripts_are_checked(self):
        for name in ("src/types.d.ts", "build/tasks.py", "dist/handwritten.js"):
            self.stage(name, b"x" * 20_001)
        result = self.hook()
        self.assertEqual(result.returncode, 1, result.stderr)
        for name in (b"src/types.d.ts", b"build/tasks.py", b"dist/handwritten.js"):
            self.assertIn(name, result.stderr)

    def test_generated_comment_headers_require_explicit_metadata(self):
        headers = (
            b"// @generated\n", b"/* @generated */\n", b"# This file is generated\n",
            b"// Code generated by protoc. DO NOT EDIT.\n", b"// <auto-generated>\n",
            b"<!-- Automatically generated -->\n", b"// Generated by tool\n",
        )
        for index, header in enumerate(headers):
            self.stage(f"output{index}.txt", header + b"x" * 20_001)
        result = self.hook()
        self.assertEqual(result.returncode, 1, result.stderr)
        self.assertEqual(result.stderr.count(b" bytes = "), len(headers))

    def test_binary_prefix_is_excluded(self):
        self.stage("binary.dat", b"\0" + b"x" * 20_001)
        result = self.hook()
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_generation_comments_in_authored_code_and_docs_do_not_exempt_files(self):
        self.stage("source.py", b"def fetch():\n    # Generated by remote API\n" + b"x" * 20_001)
        self.stage("guide.md", b"# Examples\n\n```js\n// @generated\n```\n" + b"x" * 20_001)
        result = self.hook()
        self.assertEqual(result.returncode, 1, result.stderr)
        self.assertIn(b"source.py", result.stderr)
        self.assertIn(b"guide.md", result.stderr)

    def test_generated_phrase_in_authored_code_is_checked(self):
        self.stage("source.py", b'header = "@generated"\n' + b"x" * 20_001)
        result = self.hook()
        self.assertEqual(result.returncode, 1, result.stderr)

    def test_staged_attributes_exclude_specific_paths(self):
        rules = (
            "output.txt linguist-generated=true", "vendored.txt linguist-vendored",
            "binary.txt binary", "nodiff.txt -diff",
        )
        self.stage(".gitattributes", "\n".join(rules).encode())
        for name in ("output.txt", "vendored.txt", "binary.txt", "nodiff.txt"):
            self.stage(name, b"x" * 20_001)
        (self.repo / ".gitattributes").write_bytes(b"")
        result = self.hook()
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_unstaged_attributes_do_not_exclude_paths(self):
        self.stage("output.txt", b"x" * 20_001)
        (self.repo / ".gitattributes").write_text("output.txt linguist-generated=true\n")
        result = self.hook()
        self.assertEqual(result.returncode, 1, result.stderr)

    def test_local_attribute_overrides_are_honored(self):
        self.stage("output.txt", b"x" * 20_001)
        (self.repo / ".git" / "info" / "attributes").write_text(
            "output.txt linguist-generated=true\n",
        )
        result = self.hook()
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_unusual_filenames_are_checked_and_reported(self):
        for name in ("space name.py", "tab\tname.py", "line\nname.py", "-option.py", "ümlaut.py", ":name.py"):
            self.stage(name, b"x" * 20_001)
        result = self.hook()
        self.assertEqual(result.returncode, 1, result.stderr)
        self.assertEqual(result.stderr.count(b"20,001 bytes"), 6)
        self.assertIn(b"line\\nname.py", result.stderr)

    def test_subdirectory_invocation_checks_repository_paths(self):
        self.stage("sub/source.py", b"x" * 20_001)
        result = self.hook(cwd=self.repo / "sub")
        self.assertEqual(result.returncode, 1, result.stderr)
        self.assertIn(b"sub/source.py", result.stderr)

    def test_alternate_index_is_respected(self):
        self.stage("source.py", b"small")
        env = dict(self.env, GIT_INDEX_FILE=str(self.repo / ".git" / "other-index"))
        self.git("read-tree", "--empty", env=env)
        (self.repo / "source.py").write_bytes(b"x" * 20_001)
        self.git("add", "--", "source.py", env=env)
        self.assertEqual(self.hook().returncode, 0)
        result = self.hook(env=env)
        self.assertEqual(result.returncode, 1, result.stderr)

    def test_real_commit_is_blocked_then_succeeds_after_split(self):
        self.stage("source.py", b"x" * 20_001)
        result = self.git("commit", "-qm", "Too large", check=False)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn(b"Commit blocked", result.stderr)
        self.assertNotEqual(self.git("rev-parse", "--verify", "HEAD", check=False).returncode, 0)
        self.stage("source.py", b"x" * 10_000)
        self.stage("helper.py", b"x" * 10_001)
        self.git("commit", "-qm", "Split files")
        self.assertEqual(self.git("status", "--porcelain").stdout, b"")
        self.assertEqual(self.git("show", "HEAD:helper.py").stdout, b"x" * 10_001)

    def test_commit_only_checks_the_temporary_commit_index(self):
        self.stage("selected.py", b"small")
        self.baseline()
        self.stage("unselected.py", b"x" * 20_001)
        (self.repo / "selected.py").write_bytes(b"updated")
        self.git("commit", "--only", "-qm", "Selected file", "--", "selected.py")
        self.assertEqual(self.git("show", "HEAD:selected.py").stdout, b"updated")
        self.assertNotEqual(self.git("show", "HEAD:unselected.py", check=False).returncode, 0)
        self.assertEqual(self.hook().returncode, 1)

    def test_symlinks_and_submodules_are_not_followed(self):
        self.stage("baseline.py", b"small")
        self.baseline()
        oid = self.git("rev-parse", "HEAD").stdout.strip().decode()
        self.git("update-index", "--add", "--cacheinfo", f"160000,{oid},submodule")
        (self.repo / "large-target.py").write_bytes(b"x" * 20_001)
        (self.repo / "link.py").symlink_to("large-target.py")
        self.git("add", "--", "link.py")
        result = self.hook()
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_type_change_to_authored_regular_file_is_checked(self):
        (self.repo / "source.py").symlink_to("missing.py")
        self.git("add", "--", "source.py")
        self.baseline()
        (self.repo / "source.py").unlink()
        self.stage("source.py", b"x" * 20_001)
        result = self.hook()
        self.assertEqual(result.returncode, 1, result.stderr)

    def test_documented_install_preserves_other_git_hooks(self):
        self.git("config", "--unset", "core.hooksPath")
        commit_msg = self.repo / ".git" / "hooks" / "commit-msg"
        commit_msg.write_text("#!/bin/sh\nexit 1\n")
        commit_msg.chmod(0o755)
        result = self.documented_install()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.stage("source.py", b"small")
        result = self.git("commit", "-qm", "Rejected by commit-msg", check=False)
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(commit_msg.read_text(), "#!/bin/sh\nexit 1\n")
        self.assertNotEqual(self.git("config", "--get", "core.hooksPath", check=False).returncode, 0)

    def test_documented_install_enforces_token_limit(self):
        self.git("config", "--unset", "core.hooksPath")
        result = self.documented_install()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.stage("source.py", b"x" * 20_001)
        result = self.git("commit", "-qm", "Too large", check=False)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn(b"Commit blocked", result.stderr)

    def test_documented_install_refuses_to_replace_existing_precommit(self):
        self.git("config", "--unset", "core.hooksPath")
        precommit = self.repo / ".git" / "hooks" / "pre-commit"
        precommit.write_text("#!/bin/sh\nexit 1\n")
        precommit.chmod(0o755)
        result = self.documented_install()
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(precommit.read_text(), "#!/bin/sh\nexit 1\n")
        self.assertNotEqual(self.git("config", "--get", "core.hooksPath", check=False).returncode, 0)

    def test_outside_repository_fails_closed(self):
        with tempfile.TemporaryDirectory(prefix="not-a-repo-") as directory:
            result = self.hook(cwd=directory)
        self.assertEqual(result.returncode, 1, result.stderr)
        self.assertIn(b"Token limit check failed", result.stderr)


if __name__ == "__main__":
    unittest.main()
