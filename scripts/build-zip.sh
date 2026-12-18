#!/usr/bin/env bash
# Membangun paket rilis .shell-extension.zip secara deterministik.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
UUID="sholat-next@aazeed.github.com"
OUT="$ROOT/$UUID.shell-extension.zip"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

cd "$ROOT/extension"

# Berkas yang boleh masuk paket rilis. Jangan menambahkan gschemas.compiled.
cp -a extension.js prefs.js stylesheet.css metadata.json LICENSE "$WORK/"
cp -a assets schemas lib "$WORK/"
rm -f "$WORK/schemas/gschemas.compiled"

node -e 'JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8"))' "$WORK/metadata.json"
glib-compile-schemas --strict --dry-run "$WORK/schemas"

rm -f "$OUT"
(
    cd "$WORK"
    find . -type f | LC_ALL=C sort | zip -X -q "$OUT" -@
)

echo "Paket dibuat: $OUT"
sha256sum "$OUT"
unzip -l "$OUT"
