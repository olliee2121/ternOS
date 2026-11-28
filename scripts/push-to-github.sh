#!/usr/bin/env bash
set -Eeuo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
if [[ $# -ne 1 ]]; then
  echo "Usage: $0 https://github.com/OWNER/REPOSITORY.git" >&2
  exit 2
fi
REMOTE="$1"
command -v git >/dev/null || { echo "git is required." >&2; exit 1; }
cd "$ROOT"
if [[ ! -d .git ]]; then git init -b main; fi
git add .
if ! git diff --cached --quiet; then git commit -m "Initial TernOS source project"; fi
if git remote get-url origin >/dev/null 2>&1; then
  git remote set-url origin "$REMOTE"
else
  git remote add origin "$REMOTE"
fi
git push -u origin main
