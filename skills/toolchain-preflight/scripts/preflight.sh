#!/usr/bin/env bash

set -u

failures=0
warnings=0
require_android=0
require_ios=0
start_path=""

usage() {
  printf 'Usage: %s [--android] [--ios] [path]\n' "$(basename "$0")"
}

row() {
  printf '%-6s %-12s %s\n' "$1" "$2" "$3"
}

info() {
  row "INFO" "$1" "$2"
}

ok() {
  row "OK" "$1" "$2"
}

fail() {
  failures=$((failures + 1))
  row "FAIL" "$1" "$2"
}

warn() {
  warnings=$((warnings + 1))
  row "WARN" "$1" "$2"
}

next() {
  row "NEXT" "$1" "$2"
}

while [ "$#" -gt 0 ]; do
  case "$1" in
    --android)
      require_android=1
      ;;
    --ios)
      require_ios=1
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    -*)
      usage >&2
      printf 'Unknown option: %s\n' "$1" >&2
      exit 2
      ;;
    *)
      if [ -n "$start_path" ]; then
        usage >&2
        printf 'Only one path may be provided.\n' >&2
        exit 2
      fi
      start_path=$1
      ;;
  esac
  shift
done

if [ -z "$start_path" ]; then
  start_path=$PWD
fi

if [ ! -d "$start_path" ]; then
  printf 'Not a directory: %s\n' "$start_path" >&2
  exit 2
fi

start_path=$(cd "$start_path" && pwd -P) || exit 2

if repo_root=$(git -C "$start_path" rev-parse --show-toplevel 2>/dev/null); then
  checkout_type="main checkout"
  git_dir=$(git -C "$start_path" rev-parse --git-dir 2>/dev/null || true)
  case "$git_dir" in
    */.git/worktrees/*) checkout_type="linked worktree" ;;
  esac
else
  repo_root=$start_path
  checkout_type="not a Git checkout"
fi

info "cwd" "$start_path"
info "repo" "$repo_root"
info "checkout" "$checkout_type"

find_up_file() {
  local dir=$1
  local limit=$2
  shift 2

  while :; do
    local name
    for name in "$@"; do
      if [ -f "$dir/$name" ]; then
        printf '%s\n' "$dir/$name"
        return 0
      fi
    done

    if [ "$dir" = "$limit" ] || [ "$dir" = "/" ]; then
      return 1
    fi
    dir=$(dirname "$dir")
  done
}

trim_first_line() {
  sed -n '1{s/^[[:space:]]*//;s/[[:space:]]*$//;p;}' "$1"
}

versions_match() {
  local expected=${1#v}
  local actual=${2#v}

  if [[ "$expected" =~ ^[0-9]+$ ]]; then
    [[ "$actual" = "$expected" || "$actual" = "$expected".* ]]
  elif [[ "$expected" =~ ^[0-9]+\.[0-9]+$ ]]; then
    [[ "$actual" = "$expected" || "$actual" = "$expected".* ]]
  elif [[ "$expected" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
    [ "$actual" = "$expected" ]
  else
    return 2
  fi
}

read_package_manager() {
  local package_json=$1
  if [ -x /usr/bin/plutil ]; then
    /usr/bin/plutil -extract packageManager raw -o - "$package_json" 2>/dev/null || true
  elif command -v python3 >/dev/null 2>&1; then
    python3 -c 'import json, sys; v = json.load(open(sys.argv[1])).get("packageManager"); print(v if isinstance(v, str) else "", end="")' "$package_json" 2>/dev/null || true
  elif command -v node >/dev/null 2>&1; then
    node -e 'const v = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).packageManager; if (typeof v === "string") process.stdout.write(v);' "$package_json" 2>/dev/null || true
  fi
}

pm_name=""
pm_spec=""
pm_source=""
pm_ambiguous=""

resolve_package_manager() {
  local dir=$start_path

  while :; do
    if [ -f "$dir/package.json" ]; then
      local declared
      declared=$(read_package_manager "$dir/package.json")
      if [ -n "$declared" ]; then
        pm_spec=$declared
        pm_name=${declared%%@*}
        pm_source="$dir/package.json"
        return 0
      fi
    fi

    local count=0
    local inferred=""
    if [ -f "$dir/pnpm-lock.yaml" ]; then count=$((count + 1)); inferred="pnpm"; fi
    if [ -f "$dir/yarn.lock" ]; then count=$((count + 1)); inferred="yarn"; fi
    if [ -f "$dir/package-lock.json" ]; then count=$((count + 1)); inferred="npm"; fi
    if [ -f "$dir/bun.lock" ] || [ -f "$dir/bun.lockb" ]; then count=$((count + 1)); inferred="bun"; fi

    if [ "$count" -eq 1 ]; then
      pm_name=$inferred
      pm_source="lockfile in $dir"
      return 0
    elif [ "$count" -gt 1 ]; then
      pm_ambiguous="multiple package-manager lockfiles in $dir"
      return 1
    fi

    if [ "$dir" = "$repo_root" ] || [ "$dir" = "/" ]; then
      return 1
    fi
    dir=$(dirname "$dir")
  done
}

resolve_package_manager || true

supported_manager=0
if [ -n "$pm_ambiguous" ]; then
  fail "manager" "$pm_ambiguous"
  next "manager" "choose the checkout's canonical package manager before installing"
elif [ -z "$pm_name" ]; then
  info "manager" "no package manager declaration or lockfile found"
elif [ "$pm_name" != "pnpm" ] && [ "$pm_name" != "yarn" ]; then
  info "manager" "$pm_name at $pm_source is outside this pnpm/Yarn preflight"
else
  supported_manager=1
  if [ -z "$pm_spec" ]; then
    fail "manager" "$pm_name is inferred from $pm_source, but packageManager is not declared"
    next "manager" "confirm the intended exact packageManager declaration with the repository owner"
  elif [ "$pm_name" = "$pm_spec" ]; then
    fail "manager" "invalid packageManager value $pm_spec in $pm_source"
    next "manager" "declare an exact version such as $pm_name@1.2.3"
  else
    declared_version=${pm_spec#*@}
    comparable_version=${declared_version%%+*}
    if [[ "$comparable_version" =~ ^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$ ]]; then
      ok "manager" "$pm_spec declared in $pm_source; package manager was not executed"
    else
      fail "manager" "$pm_spec in $pm_source is not an exact version declaration"
      next "manager" "confirm the intended exact packageManager version with the repository owner"
    fi
  fi

  if command -v corepack >/dev/null 2>&1; then
    corepack_version=$(corepack --version 2>/dev/null || true)
    ok "corepack" "${corepack_version:-available}; $pm_name was not executed"
  else
    fail "corepack" "missing for the declared $pm_name toolchain"
    next "corepack" "make Corepack available before using $pm_name"
  fi
fi

node_file=$(find_up_file "$start_path" "$repo_root" .nvmrc .node-version || true)
if command -v node >/dev/null 2>&1; then
  active_node=$(node --version 2>/dev/null || true)
else
  active_node=""
fi

if [ -n "$node_file" ]; then
  expected_node=$(trim_first_line "$node_file")
  if [ -z "$active_node" ]; then
    fail "node" "Node is missing; expected $expected_node from $node_file"
    next "node" "activate $expected_node for this checkout"
  elif versions_match "$expected_node" "$active_node"; then
    ok "node" "$active_node matches $expected_node from $node_file"
  else
    match_exit=$?
    if [ "$match_exit" -eq 2 ]; then
      fail "node" "$expected_node in $node_file is not a numeric Node version declaration"
      next "node" "confirm the intended numeric Node version with the repository owner"
    else
      fail "node" "$active_node does not match $expected_node from $node_file"
      if command -v fnm >/dev/null 2>&1; then
        next "node" "fnm use \"$expected_node\""
      else
        next "node" "activate $expected_node for this checkout"
      fi
    fi
  fi
elif [ "$supported_manager" -eq 1 ]; then
  warn "node" "no .nvmrc or .node-version exists up to $repo_root; active ${active_node:-Node unavailable} is unverified"
elif [ -n "$active_node" ]; then
  info "node" "$active_node is active; this checkout has no Node declaration"
else
  info "node" "no Node declaration or active Node found"
fi

if [ "$require_android" -eq 1 ]; then
  if [ -n "${JAVA_HOME:-}" ] && [ -x "$JAVA_HOME/bin/java" ]; then
    ok "java" "JAVA_HOME=$JAVA_HOME"
  else
    fail "java" "JAVA_HOME is unset or does not contain bin/java"
    android_jbr='/Applications/Android Studio.app/Contents/jbr/Contents/Home'
    if [ -x "$android_jbr/bin/java" ]; then
      next "java" "export JAVA_HOME=\"$android_jbr\""
    else
      next "java" "set JAVA_HOME to an installed JDK"
    fi
  fi

  android_sdk=${ANDROID_HOME:-}
  if [ -n "$android_sdk" ] && [ -d "$android_sdk" ]; then
    ok "android" "ANDROID_HOME=$android_sdk"
  else
    fail "android" "ANDROID_HOME is unset or not a directory"
    default_android_sdk="$HOME/Library/Android/sdk"
    if [ -d "$default_android_sdk" ]; then
      next "android" "export ANDROID_HOME=\"$default_android_sdk\""
      android_sdk=$default_android_sdk
    else
      next "android" "set ANDROID_HOME to the installed Android SDK"
    fi
  fi

  if [ -n "${android_sdk:-}" ] && [ -x "$android_sdk/platform-tools/adb" ]; then
    ok "adb" "$android_sdk/platform-tools/adb"
  else
    fail "adb" "platform-tools/adb is unavailable"
    next "adb" "install Android SDK Platform-Tools or check ANDROID_HOME"
  fi
fi

if [ "$require_ios" -eq 1 ]; then
  xcode_path=$(xcode-select -p 2>/dev/null || true)
  if [ -n "$xcode_path" ] && [ -d "$xcode_path" ] && command -v xcodebuild >/dev/null 2>&1; then
    xcode_version=$(xcodebuild -version 2>/dev/null | sed -n '1p')
    ok "xcode" "${xcode_version:-available} at $xcode_path"
  else
    fail "xcode" "active Xcode developer directory is unavailable"
    next "xcode" "select an installed Xcode with xcode-select"
  fi
fi

if [ "$require_android" -eq 0 ] && [ "$require_ios" -eq 0 ]; then
  info "native" "skipped; pass --android or --ios before native commands"
fi

if [ "$failures" -gt 0 ]; then
  row "RESULT" "fail" "$failures failure(s)"
  exit 1
fi

if [ "$warnings" -gt 0 ]; then
  row "RESULT" "ok" "preflight passed with $warnings warning(s)"
else
  row "RESULT" "ok" "preflight passed"
fi
exit 0
