#!/usr/bin/env bash
# Refuse words that must never reach this repo, in commit messages, branch names, file names and added lines.
#
# The word list is private and never committed: one word per line, matched case-insensitively as plain text.
# It comes from $BANNED_WORDS (comma or newline separated; CI sets it from a repository secret) or, locally,
# from .git/info/banned-words, which git never commits and which all worktrees share.
#
#   scripts/banned-words.sh --message FILE       a commit message (the commit-msg hook)
#   scripts/banned-words.sh --staged             staged added lines and file names, and the branch name
#   scripts/banned-words.sh --worktree BASE      everything since BASE: commit messages, committed, staged and
#                                                unstaged added lines, new files and their names, the branch name
#   scripts/banned-words.sh --range BASE [HEAD]  commit messages and added lines in BASE..HEAD, and the branch (CI)
#   scripts/banned-words.sh --all                every commit message and author, and every file as it is now (CI)
#
# Prints only where a word was found, never the word, so CI logs don't repeat it.
# Exit code: 0 = clean, 1 = found, 2 = no word list or bad usage.

set -uo pipefail

words=$(mktemp) || exit 2
trap 'rm -f "$words"' EXIT
if [ -n "${BANNED_WORDS:-}" ]; then
  printf '%s\n' "$BANNED_WORDS" | tr ',' '\n'
else
  list="$(git rev-parse --git-common-dir 2>/dev/null)/info/banned-words"
  [ -f "$list" ] && cat "$list"
fi | sed 's/#.*//; s/^[[:space:]]*//; s/[[:space:]]*$//' | grep . > "$words"
if [ ! -s "$words" ]; then
  echo "banned-words: no word list. Set BANNED_WORDS, or put one word per line in .git/info/banned-words" >&2
  exit 2
fi

found=0
report() { echo "banned word in $1"; found=1; }
has_word() { grep -qiF -f "$words"; }

# Added lines of a diff as "file:line<TAB>text".
added_lines() {
  git diff --no-color --no-ext-diff -U0 "$@" | awk '
    /^\+\+\+ / { file = substr($0, 7); next }
    /^@@/      { split($3, a, ","); line = substr(a[1], 2) + 0; next }
    /^\+/      { print file ":" line "\t" substr($0, 2); line++ }'
}
check_diff() {
  local loc text
  while IFS=$'\t' read -r loc text; do
    printf '%s\n' "$text" | has_word && report "$loc"
  done < <(added_lines "$@")
  # names of added or renamed files, in case a word is only in the path
  while IFS= read -r f; do
    printf '%s\n' "$f" | has_word && report "file name $f"
  done < <(git diff --name-only --diff-filter=AR "$@")
}
check_branch() {
  local b="${GITHUB_HEAD_REF:-$(git symbolic-ref --short -q HEAD || true)}"
  [ -n "$b" ] && printf '%s\n' "$b" | has_word && report "branch name"
}
check_messages() {
  local c
  for c in $(git rev-list "$1"); do
    git log -1 --format=%B "$c" | has_word && report "commit $(git rev-parse --short "$c") message"
    git log -1 --format='%an%n%ae%n%cn%n%ce' "$c" | has_word && report "commit $(git rev-parse --short "$c") author"
  done
}

case "${1:-}" in
  --message)
    [ -f "${2:-}" ] || { echo "banned-words: --message needs a file" >&2; exit 2; }
    # git strips comment lines from the message, so they don't count
    grep -v '^#' "$2" | has_word && report "the commit message"
    ;;
  --staged)
    check_diff --cached
    check_branch
    ;;
  --worktree)
    base="${2:?--worktree needs a base}"
    check_messages "$base..HEAD"
    check_diff "$base"
    while IFS= read -r f; do
      printf '%s\n' "$f" | has_word && report "file name $f"
      [ -f "$f" ] || continue
      while IFS= read -r n; do report "$f:$n"; done < <(grep -IinF -f "$words" -- "$f" | cut -d: -f1)
    done < <(git ls-files --others --exclude-standard)
    check_branch
    ;;
  --range)
    base="${2:?--range needs a base}"; head="${3:-HEAD}"
    check_messages "$base..$head"
    check_diff "$base" "$head"
    check_branch
    ;;
  --all)
    empty_tree=$(git hash-object -t tree /dev/null)
    check_messages HEAD
    check_diff "$empty_tree" HEAD
    check_branch
    ;;
  *) sed -n '2,14p' "$0"; exit 2 ;;
esac
exit "$found"
