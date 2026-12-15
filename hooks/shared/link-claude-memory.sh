#!/bin/bash
# Replaces Claude Code's per-project memory directories with symlinks into ~/memories/memory/.
# Usage: link-claude-memory.sh [--merge] [--dry-run] <project-dir-name>=<memory-folder>...
# Honors CLAUDE_CONFIG_DIR, so run it once per Claude target.
set -uo pipefail

store="$HOME/memories/memory"
projects="${CLAUDE_CONFIG_DIR:-$HOME/.claude}/projects"
merge=false
dry_run=false

usage() {
  printf 'usage: %s [--merge] [--dry-run] <project-dir-name>=<memory-folder>...\n' "$(basename "$0")" >&2
  exit 2
}

physical_path() {
  (cd -P -- "$1" 2>/dev/null && pwd -P)
}

same_directory() {
  local left right
  left=$(physical_path "$1")
  right=$(physical_path "$2")
  [ -n "$left" ] && [ "$left" = "$right" ]
}

store_state_of() {
  if [ ! -e "$2" ] && [ ! -L "$2" ]; then
    printf missing
  elif cmp -s "$1" "$2"; then
    printf same
  else
    printf differs
  fi
}

copy_into_store() {
  mkdir -p "$(dirname "$2")" && cp -P -p "$1" "$2"
}

# Only byte-identical files may vanish with the old directory; everything else stays in the pre-link copy.
drop_files_held_by_store() {
  local old="$1" target="$2" rel
  while IFS= read -r -d '' rel; do
    rel=${rel#./}
    [ "$(store_state_of "$old/$rel" "$target/$rel")" = same ] && rm -f "${old:?}/${rel:?}"
  done < <(cd "$old" && find . ! -type d -print0)
  find "$old" -depth -type d -empty -delete
}

link_project() {
  local project="$1" folder="$2"
  local project_dir="$projects/$project" memory="$projects/$project/memory" target="$store/$folder"

  if [ ! -d "$project_dir" ]; then
    printf 'skip %s: no project directory on this machine\n' "$project"
    return 0
  fi
  if [ -L "$memory" ]; then
    if same_directory "$memory" "$target"; then
      printf 'ok   %s: already linked to %s\n' "$project" "$folder"
      return 0
    fi
    printf 'refuse %s: memory is a symlink to %s, expected %s\n' "$project" "$(readlink "$memory")" "$target" >&2
    return 1
  fi
  if [ -e "$memory" ] && [ ! -d "$memory" ]; then
    printf 'refuse %s: memory exists and is not a directory\n' "$project" >&2
    return 1
  fi

  local rel state problems="" differing=0
  if [ -d "$memory" ]; then
    while IFS= read -r -d '' rel; do
      rel=${rel#./}
      state=$(store_state_of "$memory/$rel" "$target/$rel")
      case "$state" in
        missing)
          if ! "$merge"; then
            problems="$problems  missing from store: $rel"$'\n'
          elif "$dry_run"; then
            printf 'would copy %s: %s\n' "$project" "$rel"
          elif copy_into_store "$memory/$rel" "$target/$rel"; then
            printf 'copied %s: %s\n' "$project" "$rel"
          else
            problems="$problems  copy failed: $rel"$'\n'
          fi
          ;;
        differs)
          differing=$((differing + 1))
          if "$merge"; then
            printf 'keep local %s: %s differs from the store\n' "$project" "$rel"
          else
            problems="$problems  differs from store: $rel"$'\n'
          fi
          ;;
      esac
    done < <(cd "$memory" && find . ! -type d -print0)
  fi
  if [ -n "$problems" ]; then
    printf 'refuse %s: its memory holds files the store lacks (rerun with --merge to copy them):\n%s' "$project" "$problems" >&2
    return 1
  fi

  if "$dry_run"; then
    printf 'would link %s -> %s\n' "$project" "$target"
    return 0
  fi

  mkdir -p "$target" || return 1
  local pre_link="$project_dir/memory.pre-link-$(date +%Y%m%d%H%M%S)"
  if [ -d "$memory" ]; then
    mv "$memory" "$pre_link" || return 1
  fi
  if ! ln -s "$target" "$memory"; then
    [ -d "$pre_link" ] && mv "$pre_link" "$memory"
    printf 'refuse %s: could not create the symlink\n' "$project" >&2
    return 1
  fi
  [ -d "$pre_link" ] && drop_files_held_by_store "$pre_link" "$target"
  printf 'linked %s -> %s\n' "$project" "$target"
  if [ "$differing" -gt 0 ]; then
    printf 'review %s: %d file(s) that differ from the store remain in %s\n' "$project" "$differing" "$pre_link"
  fi
}

[ "$#" -gt 0 ] || usage
for arg in "$@"; do
  case "$arg" in
    --merge) merge=true ;;
    --dry-run) dry_run=true ;;
    *=*) ;;
    *) usage ;;
  esac
done

if [ ! -d "$store" ]; then
  printf 'refuse: %s does not exist, clone the shared memory store first\n' "$store" >&2
  exit 1
fi

status=0
for arg in "$@"; do
  case "$arg" in
    --merge | --dry-run) continue ;;
  esac
  project=${arg%%=*}
  folder=${arg#*=}
  case "$project/$folder" in
    /* | */ | */*/* | ./* | ../* | */. | */..)
      printf 'refuse: invalid mapping %s\n' "$arg" >&2
      status=1
      continue
      ;;
  esac
  link_project "$project" "$folder" || status=1
done
exit "$status"
