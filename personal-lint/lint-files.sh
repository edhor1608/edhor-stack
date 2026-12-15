#!/bin/bash
# Shared runner for personal lint rules (.oxlintrc.json in this directory).
# Invoked by the cross-harness hook session-lint.sh.
# Usage: lint-files.sh <absolute-file> [...] - prints violations, otherwise nothing.
# Four phases:
#   1. oxlint with custom + anti-slop rules, scoped to changed lines
#   2. type-aware Promise rules, scoped to changed lines
#   3. export check: unused and test-only named exports
#   4. lightweight text rules for Kotlin, Swift, and SQL
export PATH="$HOME/.local/share/fnm/aliases/default/bin:/opt/homebrew/bin:$PATH"
LINT_DIR="${PERSONAL_LINT_DIR:-$(cd "$(dirname "$0")" && pwd -P)}"

code_files=()
type_files=()
native_files=()
for f in "$@"; do
  case "$f" in
    *.ts|*.tsx|*.mts|*.cts) code_files+=("$f"); type_files+=("$f") ;;
    *.js|*.jsx|*.mjs|*.cjs) code_files+=("$f") ;;
    *.kt|*.kts|*.swift|*.sql) native_files+=("$f") ;;
  esac
done

if [ ${#code_files[@]} -gt 0 ]; then
  node "$LINT_DIR/check-oxlint.mjs" "${code_files[@]}"
fi

if [ ${#type_files[@]} -gt 0 ]; then
  node "$LINT_DIR/check-type-aware.mjs" "${type_files[@]}"
fi

# Phase 3: unnötige Exports. Heuristik: Namens-Grep statt echtem Import-Graph.
# Unbenutzte Exports blockieren wie bisher. Nur von Tests benutzte Exports warnen,
# weil öffentliche Paket-APIs legitime Ausnahmen sind.
# ohne rg keine Aussage möglich — lieber still aussteigen als alles als unbenutzt melden
if command -v rg >/dev/null 2>&1; then
for f in "${code_files[@]}"; do
  root=$(git -C "$(dirname "$f")" rev-parse --show-toplevel 2>/dev/null) || continue
  classifications=$(node "$LINT_DIR/check-exports.mjs" --classify "$root" "$f" 2>/dev/null)
  [ -n "$classifications" ] || continue
  header_printed=""
  warning_header_printed=""
  while IFS=$'\t' read -r kind n; do
    [ -n "$n" ] || continue
    case "$kind" in
      unused)
        [ -z "$header_printed" ] && { echo; echo "$f"; header_printed=1; }
        echo "  export '$n' is unused elsewhere in this repo: does it need to be exported? (personal/unused-export)"
        ;;
      # Warns on production exports imported exclusively by tests.
      test-only)
        [ -z "$warning_header_printed" ] && { echo >&2; echo "$f" >&2; warning_header_printed=1; }
        echo "  warning personal/test-only-export: export '$n' is only used by tests; prefer testing through public behavior." >&2
        ;;
    esac
  done <<< "$classifications"
done
fi

if [ ${#native_files[@]} -gt 0 ]; then
  node "$LINT_DIR/native-rules.mjs" "${native_files[@]}"
fi
exit 0
