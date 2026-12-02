#!/bin/sh
# Vercel skips the build on exit 0. Build whenever the comparison is uncertain.
base=${VERCEL_GIT_PREVIOUS_SHA:-}
if [ -z "$base" ]; then
  [ "$VERCEL_ENV" = preview ] || exit 1
  # Preview branches in this repository target main. Compare all branch commits.
  git fetch --quiet --no-tags origin refs/heads/main || exit 1
  base=$(git merge-base FETCH_HEAD HEAD) || exit 1
else
  # An explicit redeployment of the same commit should build again.
  [ "$base" != "$VERCEL_GIT_COMMIT_SHA" ] || exit 1
fi

git diff --quiet "$base" HEAD -- . ':!docs' ':(exclude,glob)*.md' ':!.claude' ':!.github' ':!*.test.mjs' || exit 1
