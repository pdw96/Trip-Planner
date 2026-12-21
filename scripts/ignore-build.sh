#!/bin/sh
# Vercel skips the build on exit 0. Build whenever the comparison is uncertain.
base=${VERCEL_GIT_PREVIOUS_SHA:-}
if [ -z "$base" ]; then
  [ "$VERCEL_ENV" = preview ] || exit 1
  # Vercel's checkout is shallow and has no "origin" remote, so fetch dev from the
  # public GitHub repository directly. Preview branches in this repository target dev.
  [ "${VERCEL_GIT_PROVIDER:-}" = github ] || exit 1
  [ -n "${VERCEL_GIT_REPO_OWNER:-}" ] && [ -n "${VERCEL_GIT_REPO_SLUG:-}" ] || exit 1
  repo="https://github.com/$VERCEL_GIT_REPO_OWNER/$VERCEL_GIT_REPO_SLUG.git"
  git fetch --quiet --no-tags "$repo" refs/heads/dev || exit 1
  # Building dev itself (staging) has HEAD at the fetched tip, so the diff would be empty. Build.
  [ "$(git rev-parse HEAD)" != "$(git rev-parse FETCH_HEAD)" ] || exit 1
  # Compare all branch commits. Fails (and builds) if the shallow history lacks the merge base.
  base=$(git merge-base FETCH_HEAD HEAD) || exit 1
else
  # An explicit redeployment of the same commit should build again.
  [ "$base" != "$VERCEL_GIT_COMMIT_SHA" ] || exit 1
fi

git diff --quiet "$base" HEAD -- . ':!docs' ':(exclude,glob)*.md' ':!.claude' ':!.github' ':!*.test.mjs' ':!infra' || exit 1
