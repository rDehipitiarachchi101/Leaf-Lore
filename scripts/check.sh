#!/usr/bin/env bash
# One command for every check a change must pass before it counts as done.
#
#   scripts/check.sh               quick mode (aim: under 2 minutes): secrets, banned words, migrations, frontend lint,
#                                  types, tests and browser layout test, and a backend smoke test that compiles
#                                  everything and runs every migration on a fresh Postgres (Testcontainers)
#   scripts/check.sh --full        the same, but with the whole backend test suite (what CI runs)
#   scripts/check.sh --base REF    compare against REF instead of origin/main
#   scripts/check.sh --task FILE   also fail if the change touches a path listed under
#                                  "## Must not change" in FILE
#
# Prints one line per check: PASS, FAIL, SKIP or BLOCKED, with the file or test and the first error.
# Full tool output goes to .check-logs/ (git-ignored).
# Exit code: 0 = nothing failed (skips allowed), 1 = a check failed, 2 = blocked (a tool is missing or a port is busy).

set -uo pipefail

MODE=quick
BASE=origin/main
TASK=""
while [ $# -gt 0 ]; do
  case "$1" in
    --full) MODE=full ;;
    --base) BASE="${2:?--base needs a ref}"; shift ;;
    --task) TASK="${2:?--task needs a file}"; shift ;;
    -h|--help) sed -n '2,15p' "$0"; exit 0 ;;
    *) echo "unknown option: $1 (try --help)" >&2; exit 2 ;;
  esac
  shift
done

ROOT=$(git rev-parse --show-toplevel) || exit 2
cd "$ROOT" || exit 2
LOGS="$ROOT/.check-logs"
mkdir -p "$LOGS"
rm -f "$LOGS"/*.log "$LOGS"/result-* "$LOGS"/summary.txt

MB=$(git merge-base HEAD "$BASE" 2>/dev/null) || {
  echo "BLOCKED  can't find base '$BASE'. Run: git fetch origin"
  exit 2
}
MIG=backend/src/main/resources/db/migration
MAX_LINES=6   # failure lines shown per check; the rest are in the log

# Files changed since the base: committed, staged, unstaged and new untracked files.
CHANGED=$( { git diff --name-only "$MB"; git ls-files --others --exclude-standard; } | sort -u)

# result NUMBER NAME STATUS SECONDS DETAIL... -> one file per check, printed in order at the end
result() {
  local n=$1 name=$2 status=$3 secs=$4; shift 4
  { echo "$status|$name|$secs"; printf "%s\n" "$@" | sed "/^$/d" | cut -c1-240 | head -n "$MAX_LINES"; } > "$LOGS/result-$n-$name"
}
now() { date +%s; }

# ---------- 1. secrets ----------
check_secrets() {
  local t0; t0=$(now)
  local added="$LOGS/added-lines.tsv" hits="$LOGS/secrets.log"
  : > "$hits"
  # Added lines as "file<TAB>line<TAB>text": from the diff for tracked files, whole files for new ones.
  git diff -U0 --no-color --no-ext-diff "$MB" -- . ':!*package-lock.json' | awk '
    /^\+\+\+ / { f = substr($0, 7); next }
    /^@@/      { match($0, /\+[0-9]+/); n = substr($0, RSTART + 1, RLENGTH - 1) + 0; next }
    /^\+/      { print f "\t" n "\t" substr($0, 2); n++ }' > "$added"
  git ls-files --others --exclude-standard | while IFS= read -r f; do
    [ -f "$f" ] && grep -Iq . "$f" 2>/dev/null && awk -v f="$f" '{ print f "\t" NR "\t" $0 }' "$f"
  done >> "$added"

  # Known token shapes, anywhere. A line ending in "check:allow-secret" is skipped (for test fixtures).
  local rules=(
    'private key|-----BEGIN ([A-Z]+ )?PRIVATE KEY-----'
    'AWS access key|(AKIA|ASIA)[0-9A-Z]{16}'
    'AWS secret key|aws_secret_access_key[[:space:]]*[:=]'
    'GitHub token|(gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})'
    'API key|(^|[^A-Za-z0-9])sk-(ant-|proj-)?[A-Za-z0-9_-]{24,}'
    'Slack token|xox[abprs]-[A-Za-z0-9-]{10,}'
    'JWT|eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.'
  )
  local r name re
  for r in "${rules[@]}"; do
    name=${r%%|*}; re=${r#*|}
    grep -E -- "$re" "$added" | grep -v 'check:allow-secret' | awk -F'\t' -v n="$name" '{ print $1 ":" $2 "  " n }' >> "$hits"
  done
  # Hard-coded passwords in config-like files (values that are ${VARS} or obvious placeholders are fine).
  awk -F'\t' '
    $1 ~ /(\.(properties|ya?ml|env|json|sh|conf|toml|ini|sql)$|Dockerfile|compose)/ && $0 !~ /check:allow-secret/ {
      line = tolower($0)
      if (match(line, /(password|passwd|secret|token|api_?key)[a-z_]*[[:space:]]*[:=][[:space:]]*["\047]?[^"\047[:space:]]+/)) {
        v = substr(line, RSTART, RLENGTH); sub(/^[^:=]*[:=][[:space:]]*["\047]?/, "", v)
        if (length(v) >= 6 && v !~ /^(\$|<|changeme|example|placeholder|dummy|test|leaflore|xxx|\.\.\.|…)/)
          print $1 ":" $2 "  hard-coded password or secret"
      }
    }' "$added" >> "$hits"
  # Secret files that should never be committed.
  local f
  while IFS= read -r f; do
    [ -f "$f" ] || continue
    case "${f##*/}" in
      .env.example) ;;
      .env|.env.*|*.pem|*.key|*.p12|*.pfx|*.jks|id_rsa*|id_ed25519*|id_ecdsa*) echo "$f  secret file in the change" >> "$hits" ;;
    esac
  done <<< "$CHANGED"

  # gitleaks, the same scanner as CI and scripts/pre-commit: this branch's commits, staged and unstaged
  # changes, and new files. Its marker for a test fixture is a trailing "gitleaks:allow" comment.
  local scanner="built-in rules only (install gitleaks to match CI)"
  if command -v gitleaks > /dev/null 2>&1; then
    scanner="gitleaks and built-in rules"
    local gl_log="$LOGS/gitleaks.log" n=0 code args
    rm -f "$LOGS"/gitleaks-*.json; : > "$gl_log"
    local scans=("git --log-opts=$MB..HEAD ." "git --pre-commit --staged ." "git --pre-commit .")
    while IFS= read -r f; do
      [ -f "$f" ] && scans+=("dir $f")
    done < <(git ls-files --others --exclude-standard)
    for args in "${scans[@]}"; do
      n=$((n + 1))
      # word splitting is wanted here: each entry is a subcommand plus its arguments
      # shellcheck disable=SC2086
      gitleaks $args --no-banner --redact --exit-code 3 -f json -r "$LOGS/gitleaks-$n.json" >> "$gl_log" 2>&1
      code=$?
      # exit 3 means leaks were found; any other non-zero exit means gitleaks itself failed, which must not pass
      [ "$code" -ne 0 ] && [ "$code" -ne 3 ] && echo "gitleaks failed on '$args': see .check-logs/gitleaks.log" >> "$hits"
    done
    python3 - "$LOGS"/gitleaks-*.json >> "$hits" <<'PY'
import json, sys
for path in sys.argv[1:]:
    try:
        findings = json.load(open(path)) or []
    except (OSError, ValueError):
        continue
    for f in findings:
        print(f"{f['File']}:{f['StartLine']}  gitleaks {f['RuleID']}")
PY
  fi

  local count; count=$(sort -u "$hits" | grep -c . || true)
  if [ "$count" -eq 0 ]; then
    result 1 secrets PASS $(( $(now) - t0 )) "no secrets in $(grep -c . <<< "$CHANGED" || true) changed files ($scanner)"
  else
    result 1 secrets FAIL $(( $(now) - t0 )) "$(sort -u "$hits")"
  fi
}

# ---------- 8. banned words (scripts/banned-words.sh, word list in .git/info/banned-words) ----------
check_words() {
  local t0 out code; t0=$(now)
  out=$(scripts/banned-words.sh --worktree "$MB" 2>&1); code=$?
  case "$code" in
    0) result 8 words PASS $(( $(now) - t0 )) "no banned words in commit messages, changes, file names or the branch name" ;;
    1) result 8 words FAIL $(( $(now) - t0 )) "$out" ;;
    *) result 8 words BLOCKED $(( $(now) - t0 )) "$out" ;;
  esac
}

# ---------- 2. migrations ----------
check_migrations() {
  local t0; t0=$(now)
  local problems="" st old new f v
  local base_max
  base_max=$(git ls-tree --name-only "$MB" "$MIG/" | sed -nE 's#.*/V([0-9]+)__.*#\1#p' | sort -n | tail -1)
  base_max=${base_max:-0}
  # Migrations already on the base branch are frozen: no edits, renames or deletes.
  while IFS=$'\t' read -r st old new; do
    [ -z "$st" ] && continue
    case "$st" in
      M*) problems+="${old##*/}: edited, but it is already on $BASE. Add a new V$((base_max + 1))__ file instead"$'\n' ;;
      D*) problems+="${old##*/}: deleted, but it is already on $BASE"$'\n' ;;
      R*) problems+="${old##*/}: renamed to ${new##*/}, but it is already on $BASE"$'\n' ;;
    esac
  done < <(git diff --name-status -M "$MB" -- "$MIG")
  # New migrations: Flyway's name pattern, a version above everything on the base, no duplicates.
  local new_files
  new_files=$( { git diff --name-only --diff-filter=AR "$MB" -- "$MIG"; git ls-files --others --exclude-standard -- "$MIG"; } | sort -u)
  while IFS= read -r f; do
    [ -z "$f" ] && continue
    if [[ ! "${f##*/}" =~ ^V([0-9]+)__[A-Za-z0-9_]+\.sql$ ]]; then
      problems+="${f##*/}: name must look like V$((base_max + 1))__short_description.sql"$'\n'
    elif [ "${BASH_REMATCH[1]}" -le "$base_max" ]; then
      problems+="${f##*/}: version ${BASH_REMATCH[1]} is not above V$base_max, the newest on $BASE"$'\n'
    fi
  done <<< "$new_files"
  local dups
  dups=$(ls "$MIG" 2>/dev/null | sed -nE 's/^V([0-9]+)__.*/\1/p' | sort | uniq -d)
  for v in $dups; do problems+="two migrations use version V$v"$'\n'; done

  if [ -z "$problems" ]; then
    local n; n=$(grep -c . <<< "$new_files" || true)
    result 2 migrations PASS $(( $(now) - t0 )) "V1-V$base_max untouched, $n new"
  else
    result 2 migrations FAIL $(( $(now) - t0 )) "$problems"
  fi
}

# ---------- 3. scope (only with --task) ----------
check_scope() {
  local t0; t0=$(now)
  if [ -z "$TASK" ]; then return; fi
  if [ ! -f "$TASK" ]; then result 3 scope BLOCKED 0 "task file not found: $TASK"; return; fi
  # Bullets under "## Must not change", until the next heading. Backticks and trailing notes are dropped.
  local pats
  pats=$(awk '/^## /{ on = ($0 ~ /^## [Mm]ust not change/); next } on && /^[[:space:]]*[-*] /' "$TASK" |
         sed -E 's/^[[:space:]]*[-*][[:space:]]+//; s/`//g; s/[[:space:]]+(—|--|\().*$//; s/[[:space:]]+$//' |
         grep -vE '^\(|^$|^(nothing|none)$' || true)
  local hits="" f p
  while IFS= read -r f; do
    [ -z "$f" ] && continue
    while IFS= read -r p; do
      [ -z "$p" ] && continue
      case "$p" in */) [[ "$f" == "$p"* ]] && hits+="$f  (protected by: $p)"$'\n' ;;
                   *) [[ "$f" == $p ]] && hits+="$f  (protected by: $p)"$'\n' ;; esac
    done <<< "$pats"
  done <<< "$CHANGED"
  if [ -z "$hits" ]; then
    result 3 scope PASS $(( $(now) - t0 )) "nothing listed under 'Must not change' was touched"
  else
    result 3 scope FAIL $(( $(now) - t0 )) "$hits"
  fi
}

# ---------- 4-6. frontend ----------
FE_READY=yes
if [ ! -x frontend/node_modules/.bin/tsc ]; then FE_READY=no; fi

check_lint() {
  local t0; t0=$(now)
  [ "$FE_READY" = no ] && { result 4 frontend-lint BLOCKED 0 "frontend/node_modules is missing. Run: cd frontend && npm ci"; return; }
  if (cd frontend && npx --no-install oxlint --format unix) > "$LOGS/frontend-lint.log" 2>&1; then
    local w; w=$(grep -c 'Warning/' "$LOGS/frontend-lint.log" || true)
    result 4 frontend-lint PASS $(( $(now) - t0 )) "no errors ($w warnings)"
  else
    result 4 frontend-lint FAIL $(( $(now) - t0 )) \
      "$(grep 'Error/' "$LOGS/frontend-lint.log" | sed -E 's#^([^:]+):([0-9]+):[0-9]+: (.*) \[Error/(.*)\]$#frontend/\1:\2  \4: \3#')" \
      "$(grep -q 'Error/' "$LOGS/frontend-lint.log" || tail -3 "$LOGS/frontend-lint.log")"
  fi
}

check_types() {
  local t0; t0=$(now)
  [ "$FE_READY" = no ] && { result 5 frontend-types BLOCKED 0 "frontend/node_modules is missing. Run: cd frontend && npm ci"; return; }
  if (cd frontend && npx --no-install tsc -b --pretty false) > "$LOGS/frontend-types.log" 2>&1; then
    result 5 frontend-types PASS $(( $(now) - t0 )) "tsc -b: no type errors"
  else
    result 5 frontend-types FAIL $(( $(now) - t0 )) \
      "$(sed -nE 's#^([^(]+)\(([0-9]+),[0-9]+\): error (TS[0-9]+): (.*)$#frontend/\1:\2  \3 \4#p' "$LOGS/frontend-types.log")" \
      "$(grep -q ': error TS' "$LOGS/frontend-types.log" || tail -3 "$LOGS/frontend-types.log")"
  fi
}

check_fe_tests() {
  local t0; t0=$(now)
  if ! grep -qE '"test"[[:space:]]*:' frontend/package.json; then
    result 6 frontend-tests SKIP 0 "no test runner yet: frontend/package.json has no \"test\" script (runs automatically once it does)"
    return
  fi
  [ "$FE_READY" = no ] && { result 6 frontend-tests BLOCKED 0 "frontend/node_modules is missing. Run: cd frontend && npm ci"; return; }
  if (cd frontend && CI=true npm test --silent) > "$LOGS/frontend-tests.log" 2>&1; then
    result 6 frontend-tests PASS $(( $(now) - t0 )) "$(grep -E 'Tests? +[0-9]+ passed|Tests:' "$LOGS/frontend-tests.log" | tail -1 | sed -E 's/^[[:space:]]+//')"
  else
    result 6 frontend-tests FAIL $(( $(now) - t0 )) \
      "$(grep -E '(FAIL|✗|×) ' "$LOGS/frontend-tests.log" | sed -E 's/^[[:space:]]+//' | sort -u)" \
      "$(grep -qE '(FAIL|✗|×) ' "$LOGS/frontend-tests.log" || tail -3 "$LOGS/frontend-tests.log")"
  fi
}

# ---------- 9. frontend layout in a real browser (Playwright) ----------
check_browser() {
  local t0 log="$LOGS/frontend-layout.log"; t0=$(now)
  # Checked apart from FE_READY: a node_modules from before Playwright was added has tsc but not this
  if [ ! -x frontend/node_modules/.bin/playwright ]; then
    result 9 frontend-layout BLOCKED 0 "Playwright is missing. Run: cd frontend && npm ci"
    return
  fi
  if (cd frontend && CI=true npm run test:browser --silent) > "$log" 2>&1; then
    result 9 frontend-layout PASS $(( $(now) - t0 )) "$(grep -E '^ +[0-9]+ passed' "$log" | sed -E 's/^ +//')"
  # A busy port or a missing browser says nothing about the change, so neither is a FAIL
  elif grep -qE '4183.* already (used|in use)' "$log"; then
    result 9 frontend-layout BLOCKED $(( $(now) - t0 )) "port 4183 is in use, perhaps by check.sh in another worktree. Free it, then run this again"
  elif grep -q "distribution '[a-z-]*' is not found" "$log"; then
    result 9 frontend-layout BLOCKED $(( $(now) - t0 )) "Google Chrome isn't installed, and the layout test needs it. Install it from google.com/chrome"
  else
    result 9 frontend-layout FAIL $(( $(now) - t0 )) \
      "$(grep -E '^ +✘' "$log" | sed -E 's/^ +✘ +[0-9]+ //')" \
      "$(grep -qE '^ +✘' "$log" || tail -3 "$log")"
  fi
}

# ---------- 7. backend ----------
check_backend() {
  local t0; t0=$(now)
  local name=backend-smoke
  [ "$MODE" = full ] && name=backend-tests
  if [ "$MODE" = quick ] && ! grep -q '^backend/' <<< "$CHANGED"; then
    result 7 $name SKIP 0 "no backend changes since $BASE (--full runs it anyway)"
    return
  fi
  if ! docker info > /dev/null 2>&1; then
    result 7 $name BLOCKED 0 "Docker isn't running, and the backend tests need it (Testcontainers). Start Docker Desktop"
    return
  fi
  local log="$LOGS/$name.log" args
  if [ "$MODE" = full ]; then
    args=(-B -ntp clean verify)
  else  # compiles main and test code, then boots the app on a fresh Postgres: Flyway runs and validates every migration
    args=(-B -ntp -Dtest=LeafloreApplicationTests -Dsurefire.failIfNoSpecifiedTests=false clean test)
  fi
  if (cd backend && ./mvnw "${args[@]}") > "$log" 2>&1; then
    local summary
    summary=$(grep -E '^\[(INFO|WARNING)\] Tests run: [0-9]+, Failures' "$log" | tail -1 | sed -E 's/^\[[A-Z]+\] //')
    result 7 $name PASS $(( $(now) - t0 )) "${summary:-build passed}$([ "$MODE" = quick ] && echo '; migrations applied to a fresh Postgres')"
  else
    local compile tests
    compile=$(sed -nE "s#^\[ERROR\] $ROOT/(.*\.java):\[([0-9]+),[0-9]+\] (.*)#\1:\2  \3#p" "$log" | sort -u)
    tests=$(awk '/^\[ERROR\] (Failures|Errors):/{on=1; next} on && /^\[ERROR\]   [A-Za-z]/{sub(/^\[ERROR\]   /, ""); print; next} on && !/^\[ERROR\]   /{on=0}' "$log")
    local flyway
    flyway=$(grep -E 'to version "[^"]+" failed|Validate failed|ERROR: [a-z]|Found more than one migration' "$log" |
             sed -E 's/^.*to version ("[^"]+") failed.*$/Flyway: migration \1 failed/; s/^.*(Validate failed|Found more than one|ERROR: )/\1/' |
             sort -u | head -3)
    # Spring's "Failed to load ApplicationContext for [...]" is long and says nothing; keep only the cause.
    tests=$(sed -E 's/ » IllegalState Failed to load ApplicationContext for \[.*$/ » app failed to start (cause below)/' <<< "$tests")
    result 7 $name FAIL $(( $(now) - t0 )) "$compile" "$tests" "$flyway" \
      "$([ -z "$compile$tests$flyway" ] && grep -E '^\[ERROR\]' "$log" | head -3)"
  fi
}

# ---------- run: backend in the background, the fast checks meanwhile ----------
echo "check.sh $MODE   base $BASE ($(git rev-parse --short "$MB"))   $(grep -c . <<< "$CHANGED" || true) files changed"
START=$(now)
check_backend & BACKEND_PID=$!
check_secrets
check_words
check_migrations
check_scope
check_lint
check_types
check_fe_tests
check_browser
wait "$BACKEND_PID"

failed=0; skipped=0; blocked=0
for f in $(ls "$LOGS"/result-* | sort -t- -k2 -n); do
  IFS='|' read -r status name secs < "$f"
  printf '%-8s %-15s %4ss  ' "$status" "$name" "$secs"
  detail=$(tail -n +2 "$f")
  first=$(head -1 <<< "$detail"); echo "$first"
  tail -n +2 <<< "$detail" | sed 's/^/                                /'
  case "$status" in
    FAIL) failed=$((failed + 1)); { echo "FAIL $name"; sed 's/^/  /' <<< "$detail"; } >> "$LOGS/summary.txt" ;;
    SKIP) skipped=$((skipped + 1)) ;;
    BLOCKED) blocked=$((blocked + 1)); { echo "BLOCKED $name"; sed 's/^/  /' <<< "$detail"; } >> "$LOGS/summary.txt" ;;
  esac
done

took=$(( $(now) - START ))
if [ "$failed" -gt 0 ]; then
  echo "RESULT: FAIL   $failed failed, $blocked blocked, $skipped skipped   ${took}s   logs: .check-logs/"; exit 1
elif [ "$blocked" -gt 0 ]; then
  echo "RESULT: BLOCKED   $blocked blocked, $skipped skipped   ${took}s   logs: .check-logs/"; exit 2
else
  echo "RESULT: PASS   $skipped skipped   ${took}s"; exit 0
fi
