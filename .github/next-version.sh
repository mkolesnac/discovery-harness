#!/bin/sh
# Prints the version tag the commit at HEAD gets, or nothing when it already has one.
# Run by .github/workflows/tag-version.yml on every push to main; run it by hand to see
# what the next push will be tagged.
#
# The minor number moves on every push. The major number moves when README.md gains a
# section „## Upgrading from <major>.x" for the current major that the last version's
# README did not have: a change that renames, removes or changes the meaning of what a
# project may rely on writes that section (plugins/discovery-harness/docs/settings.md →
# „What a project may rely on").
set -eu

pattern='[0-9]*.[0-9]*.[0-9]*'

if git tag --points-at HEAD --list "$pattern" | grep -q .; then
  exit 0
fi

last=$(git tag --list "$pattern" --sort=-v:refname | head -n 1)
if [ -z "$last" ]; then
  echo 1.0.0
  exit 0
fi

major=${last%%.*}
rest=${last#*.}
minor=${rest%%.*}
heading="## Upgrading from ${major}.x"

has_heading() {
  git show "$1:README.md" 2>/dev/null | grep -qxF "$heading"
}

if has_heading HEAD && ! has_heading "$last"; then
  echo "$((major + 1)).0.0"
else
  echo "${major}.$((minor + 1)).0"
fi
