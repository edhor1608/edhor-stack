#!/usr/bin/env bash

set -euo pipefail

script_dir=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
preflight="$script_dir/preflight.sh"
skill_file="$script_dir/../SKILL.md"
tmp_dir=$(mktemp -d "${TMPDIR:-/tmp}/toolchain-preflight.XXXXXX")
trap 'rm -rf -- "$tmp_dir"' EXIT

active_node=$(node --version)
fake_bin="$tmp_dir/fake-bin"
manager_marker="$tmp_dir/package-manager-was-executed"
mkdir -p "$fake_bin"
for manager in pnpm yarn; do
  printf '#!/usr/bin/env bash\n: > %q\nexit 99\n' "$manager_marker" > "$fake_bin/$manager"
  chmod +x "$fake_bin/$manager"
done

run_preflight() {
  PATH="$fake_bin:$PATH" "$preflight" "$@"
}

make_repo() {
  local name=$1
  local manager=$2
  local repo="$tmp_dir/$name"

  mkdir -p "$repo/packages/app"
  repo=$(cd "$repo" && pwd -P)
  git -C "$repo" init -q
  printf '%s\n' "$active_node" > "$repo/.nvmrc"
  printf '{"packageManager":"%s"}\n' "$manager" > "$repo/package.json"
  git -C "$repo" add .nvmrc package.json
  printf '%s\n' "$repo"
}

grep -Fq '<skill-directory>/scripts/preflight.sh' "$skill_file"

pnpm_repo=$(make_repo pnpm 'pnpm@11.20.0')
before_status=$(git -C "$pnpm_repo" status --porcelain)
output=$(run_preflight "$pnpm_repo/packages/app")
after_status=$(git -C "$pnpm_repo" status --porcelain)
grep -Fq 'pnpm@11.20.0 declared' <<<"$output"
grep -Fq 'package manager was not executed' <<<"$output"
grep -Fq 'RESULT ok' <<<"$output"
[ "$before_status" = "$after_status" ]
[ ! -e "$manager_marker" ]

yarn4_repo=$(make_repo yarn4-root 'pnpm@11.20.0')
printf '%s\n' "$active_node" > "$yarn4_repo/packages/app/.node-version"
printf '%s\n' '{"packageManager":"yarn@4.14.1"}' > "$yarn4_repo/packages/app/package.json"
output=$(run_preflight "$yarn4_repo/packages/app")
grep -Fq 'yarn@4.14.1 declared' <<<"$output"
grep -Fq "$yarn4_repo/packages/app/package.json" <<<"$output"
grep -Fq "$yarn4_repo/packages/app/.node-version" <<<"$output"

yarn1_repo=$(make_repo yarn1 'yarn@1.22.22')
rm "$yarn1_repo/.nvmrc"
output=$(run_preflight "$yarn1_repo")
grep -Fq 'yarn@1.22.22 declared' <<<"$output"
grep -Fq 'WARN   node' <<<"$output"
grep -Fq 'RESULT ok' <<<"$output"
[ ! -e "$manager_marker" ]

printf '%s\n' 'lts/*' > "$pnpm_repo/.nvmrc"
if output=$(run_preflight "$pnpm_repo" 2>&1); then
  printf '%s\n' 'expected a non-numeric Node declaration to fail' >&2
  exit 1
fi
grep -Fq 'FAIL   node' <<<"$output"
grep -Fq 'not a numeric Node version declaration' <<<"$output"

printf '%s\n' "$active_node" > "$pnpm_repo/.nvmrc"
if output=$(env -u JAVA_HOME -u ANDROID_HOME PATH="$fake_bin:$PATH" "$preflight" --android "$pnpm_repo" 2>&1); then
  printf '%s\n' 'expected missing Android environment to fail in --android mode' >&2
  exit 1
fi
grep -Fq 'FAIL   java' <<<"$output"
grep -Fq 'FAIL   android' <<<"$output"

if output=$(DEVELOPER_DIR="$tmp_dir/missing-xcode" PATH="$fake_bin:$PATH" "$preflight" --ios "$pnpm_repo" 2>&1); then
  printf '%s\n' 'expected an invalid Xcode developer directory to fail in --ios mode' >&2
  exit 1
fi
grep -Fq 'FAIL   xcode' <<<"$output"

lockfile_repo="$tmp_dir/lockfile-only"
mkdir -p "$lockfile_repo"
git -C "$lockfile_repo" init -q
printf '%s\n' "$active_node" > "$lockfile_repo/.nvmrc"
: > "$lockfile_repo/yarn.lock"
if output=$(run_preflight "$lockfile_repo" 2>&1); then
  printf '%s\n' 'expected a lockfile without packageManager to fail' >&2
  exit 1
fi
grep -Fq 'packageManager is not declared' <<<"$output"

worktree_repo=$(make_repo worktree 'pnpm@11.20.0')
git -C "$worktree_repo" -c user.name=Preflight -c user.email=preflight.invalid commit -qm fixture
linked_worktree="$tmp_dir/linked-worktree"
git -C "$worktree_repo" worktree add -q -b preflight-linked "$linked_worktree"
linked_worktree=$(cd "$linked_worktree" && pwd -P)
output=$(run_preflight "$linked_worktree")
grep -Fq 'linked worktree' <<<"$output"
grep -Fq "$linked_worktree/package.json" <<<"$output"
[ ! -e "$manager_marker" ]

no_corepack_bin="$tmp_dir/no-corepack-bin"
mkdir -p "$no_corepack_bin"
for tool in bash git sed dirname basename python3 plutil; do
  if tool_path=$(command -v "$tool" 2>/dev/null); then
    ln -sf "$tool_path" "$no_corepack_bin/$tool"
  fi
done
if output=$(PATH="$no_corepack_bin" "$preflight" "$pnpm_repo" 2>&1); then
  printf '%s\n' 'expected missing Corepack to fail' >&2
  exit 1
fi
grep -Fq 'FAIL   corepack' <<<"$output"

printf '%s\n' 'toolchain-preflight mechanics: ok'
