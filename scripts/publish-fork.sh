#!/usr/bin/env bash
# Publish this working tree as a GitHub fork of ComposioHQ/botstack, push the de-Vercel
# plan, and open the issues that implement it.
#
#   gh auth login            # once, interactive
#   bash scripts/publish-fork.sh
#
# Env: FORK_NAME (default: botstack), BRANCH (default: de-vercel)
set -euo pipefail

UPSTREAM="ComposioHQ/botstack"
FORK_NAME="${FORK_NAME:-botstack}"
BRANCH="${BRANCH:-de-vercel}"

command -v gh >/dev/null || { echo "gh not installed"; exit 1; }
gh auth status >/dev/null 2>&1 || { echo "Run: gh auth login"; exit 1; }

USER="$(gh api user --jq .login)"
FORK_FULL="$USER/$FORK_NAME"

gh auth setup-git >/dev/null 2>&1 || true

# 1. Fork (skip if it already exists)
if ! gh repo view "$FORK_FULL" >/dev/null 2>&1; then
  gh repo fork "$UPSTREAM" --clone=false
fi
gh repo view "$FORK_FULL" >/dev/null || { echo "fork $FORK_FULL not visible"; exit 1; }

# 2. Remotes: origin = our fork, upstream = theirs (so we can pull their changes)
git remote remove upstream 2>/dev/null || true
git remote add upstream "https://github.com/$UPSTREAM.git"
git remote set-url origin "https://github.com/$FORK_FULL.git"

# 3. Commit the plan + issues on a branch
git checkout -B "$BRANCH"
git add PLAN.md docs/comparison.md docs/issues TASKS.md scripts/publish-fork.sh
if ! git diff --cached --quiet; then
  git -c user.name="$(gh api user --jq .name)" \
      -c user.email="$(gh api user --jq .email)" \
      commit -m "docs: de-Vercel self-host plan, comparison, and issue set"
fi
git push -u origin "$BRANCH"

# 4. Labels
for l in de-vercel phase-1 phase-2 phase-3 phase-4 phase-5 feature docs; do
  gh label create "$l" --repo "$FORK_FULL" --force >/dev/null 2>&1 || true
done

# 5. Issues, in order, skipping ones that already exist
for f in docs/issues/*.md; do
  title="$(head -1 "$f" | sed 's/^# //')"
  if gh issue list --repo "$FORK_FULL" --state all --search "$title" --json title \
     | grep -qF "\"$title\""; then
    echo "skip (exists): $title"; continue
  fi
  gh issue create --repo "$FORK_FULL" --title "$title" --body-file "$f" >/dev/null
  echo "created: $title"
done

echo
echo "fork:   https://github.com/$FORK_FULL"
echo "sync:   gh repo sync $FORK_FULL --source $UPSTREAM"
