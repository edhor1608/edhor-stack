# Limit staged files to 5,000 tokens in private setups

`pre-commit-private` is eligible only for `private` usage. Exclude this Git hook from `work` setup and syncs. Install it only in explicitly selected private repositories, never through a global Git hook configuration.

The hook rejects staged authored files over 20,000 bytes. Tokens equal bytes divided by four. Exactly 20,000 bytes passes. The hook reads Git's index, including during partial staging and initial commits. It requires Git and Python 3.9 or later.

Git does not record whether an agent wrote a file. The hook checks all regular files except dependency lockfiles, generated files, vendored files, and binary files. Existing oversized files block only when staged.

## Install the hook

For a private repository, inspect the current hook configuration from its root:

```sh
git config --show-origin --get core.hooksPath
ls "$(git rev-parse --git-path hooks)"
```

If `core.hooksPath` is unset and no hook manager owns the hooks, copy `pre-commit-private` into Git's existing hooks directory as `pre-commit`. Replace the source path with this checkout's absolute path:

```sh
hook_dir="$(git rev-parse --git-path hooks)"
mkdir -p "$hook_dir"
(
    set -C
    cat /absolute/path/to/edhor-stack/hooks/git/pre-commit-private > "$hook_dir/pre-commit"
) && chmod +x "$hook_dir/pre-commit"
```

The copy refuses to overwrite an existing file. Other hooks, including `commit-msg` and `pre-push`, remain in place and active. Git configuration stays unchanged.

If the repository already uses Husky, Lefthook, or another pre-commit hook, add this command to its existing pre-commit sequence and preserve the failure exit status:

```sh
python3 /absolute/path/to/edhor-stack/hooks/git/pre-commit-private || exit $?
```

Do not change `core.hooksPath` to install this hook. The default hooks directory is shared with linked worktrees. If an existing hook calls the checkout directly, keep that checkout at the referenced path. Creating these source files alone does not activate the hook.

## Exclude files that are not authored

The built-in exclusions cover `*.lock`, common dependency lockfile names, `node_modules`, `vendor`, `generated`, `_generated`, and `__generated__` directories. Generated filename patterns include `*.generated.*`, `*.gen.*`, `*.g.cs`, `*.pb.go`, `*_pb2.py`, `*_pb2_grpc.py`, minified JavaScript and CSS, and source maps.

A NUL byte within the first 8,192 staged bytes identifies a binary file. Explicit `binary` and `-diff` Git attributes also exclude files. Comments such as `@generated` do not exempt a file. Authored code and documents can contain those comments as examples.

For other generated, binary, or third-party paths, add specific patterns to the repository's `.gitattributes` and stage that file:

```gitattributes
src/api/client.ts linguist-generated=true
third-party/** linguist-vendored=true
assets/*.png binary
```

The hook reads repository `.gitattributes` files from the index, so unstaged edits to those files do not affect the check. Git still applies local `.git/info/attributes` overrides and configured global attributes. Use exceptions only for files maintained by generators or external sources.

## Verify the hook

```sh
python3 -m unittest discover -s hooks/git -p 'test_*.py' -v
```

The tests use temporary Git repositories and exercise real commits without changing your Git configuration.
