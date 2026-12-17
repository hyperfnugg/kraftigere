#!/usr/bin/env bash
# Sweep up after merged work: removes worktrees and branches whose commits are all on origin/main,
# and lists what's left (unmerged work, sessions in use, processes on dev ports). Kills nothing.
# Usage: scripts/tidy.sh [-n]   (-n: dry run, only report)
set -euo pipefail

dry=false; [[ "${1:-}" == "-n" ]] && dry=true
run() { if $dry; then echo "  would: $*"; else "$@"; fi; }

root=$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")
cd "$root"
git fetch -q --prune origin

# Commits on $1 whose change is not on origin/main (survives rebases, unlike `git branch --merged`).
unmerged() { git cherry origin/main "$1" | grep -c '^+' || true; }

echo "Worktrees:"
path=; branch=; locked=false; kept=" "
keep() { kept="$kept$branch "; echo "  keep $branch: $*"; }
check_worktree() {
  [[ -z "$path" || "$path" == "$root" || -z "$branch" ]] && return
  if $locked; then keep "in use by a session"
  elif [[ -n $(git -C "$path" status --porcelain) ]]; then keep "uncommitted changes in $path"
  elif (( $(unmerged "$branch") > 0 )); then keep "$(unmerged "$branch") commit(s) not on main"
  else echo "  remove $branch (all on main)"; run git worktree remove "$path"
  fi
}
while IFS= read -r line; do
  case "$line" in
    "worktree "*) check_worktree; path=${line#worktree }; branch=; locked=false ;;
    "branch refs/heads/"*) branch=${line#branch refs/heads/} ;;
    locked*) locked=true ;;
  esac
done < <(git worktree list --porcelain)
check_worktree

echo "Branches:"
for b in $(git for-each-ref --format='%(refname:short)' refs/heads); do
  [[ "$b" == main ]] && continue
  [[ "$kept" == *" $b "* ]] && continue
  if (( $(unmerged "$b") > 0 )); then echo "  keep $b: $(unmerged "$b") commit(s) not on main"; continue; fi
  echo "  delete $b (all on main)"; run git branch -D "$b"
  git show-ref -q "refs/remotes/origin/$b" && run git push -q origin --delete "$b"
done
for r in $(git for-each-ref --format='%(refname:lstrip=3)' refs/remotes/origin); do
  [[ "$r" == main || "$r" == HEAD ]] && continue
  git show-ref -q "refs/heads/$r" && continue
  if (( $(unmerged "origin/$r") > 0 )); then echo "  keep origin/$r: $(unmerged "origin/$r") commit(s) not on main"
  else echo "  delete origin/$r (all on main)"; run git push -q origin --delete "$r"; fi
done

echo "Dev ports (5173 vite, 9099/8080/5001 emulators, 4400/4500 emulator hub):"
lsof -nP -iTCP -sTCP:LISTEN 2>/dev/null | awk 'NR>1 {print "  " $1, "pid " $2, $9}' \
  | grep -E ':(5173|9099|8080|5001|4400|4500)$' || echo "  none"
