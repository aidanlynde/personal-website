#!/usr/bin/env bash
# Run from anywhere in the checkout. Compile the isolated tests outside the app.
set -eu
cd "$(dirname "$0")/.."
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
node_modules/.bin/tsc --noEmit --pretty false
node_modules/.bin/tsc --module commonjs --target es2020 --skipLibCheck \
  --resolveJsonModule --esModuleInterop --outDir "$out" \
  journey-tools/handling.test.ts journey-tools/downhill.test.ts
NODE_PATH="$PWD/node_modules" node --test "$out"/journey-tools/*.test.js
git diff --check
git diff --cached --check
