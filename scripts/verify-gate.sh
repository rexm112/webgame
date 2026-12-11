#!/usr/bin/env bash
# Merge gate: unit tests for both games' core logic + a syntax check of every inline script.
set -euo pipefail
cd "$(dirname "$0")/.."
node scripts/check-syntax.mjs
if [ ! -f node_modules/three/build/three.module.js ] && [ -z "${THREE_MODULE:-}" ]; then
  echo "! three.js not installed: whole-game flow tests will be skipped (run: npm i)"
fi
node --test tests/*.test.mjs
