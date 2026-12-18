#!/usr/bin/env bash
# Pemeriksaan lokal yang sama dengan pipeline CI.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

echo "==> Sintaks JavaScript (ESM)"
node --input-type=module --check < extension/extension.js
node --input-type=module --check < extension/prefs.js
for file in extension/lib/*.js; do
    node --input-type=module --check < "$file"
done

echo "==> Konsistensi impor modul"
node scripts/verify-imports.cjs

echo "==> Skema GSettings"
glib-compile-schemas --strict --dry-run extension/schemas

echo "==> Tes regresi"
node tests/prayer-rollover.cjs
node tests/modules.cjs

echo "==> Whitespace"
if git rev-parse --git-dir >/dev/null 2>&1; then
    git diff --check
    git diff --cached --check
fi

echo "OK: semua pemeriksaan lulus."
