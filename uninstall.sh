#!/bin/bash
set -e

UUID="sholat-next@aazeed.github.com"
BIN_TARGET="$HOME/.local/bin"
EXT_TARGET="$HOME/.local/share/gnome-shell/extensions/$UUID"
APP_TARGET="$HOME/.local/share/applications"
CFG_DIR="$HOME/.config/sholat"
CACHE_DIR="$HOME/.cache/sholat"

echo "=== Menghapus Sholat Next ==="

if command -v gnome-extensions &>/dev/null; then
    gnome-extensions disable "$UUID" 2>/dev/null || true
fi

echo "Menghapus ekstensi GNOME Shell..."
rm -rf "$EXT_TARGET"

echo "Menghapus skrip pembantu di ~/.local/bin..."
rm -f "$BIN_TARGET/sholat-next"
rm -f "$BIN_TARGET/sholat-calendar"
rm -f "$BIN_TARGET/sholat-setup"
rm -f "$BIN_TARGET/sholat-today"
rm -f "$BIN_TARGET/sholat-reset-cache"

echo "Menghapus shortcut desktop..."
rm -f "$APP_TARGET/sholat-calendar.desktop"

read -p "Hapus juga konfigurasi (~/.config/sholat) dan cache? (y/N): " answer
if [[ "$answer" =~ ^[Yy]$ ]]; then
    rm -rf "$CFG_DIR" "$CACHE_DIR"
    echo "✓ Konfigurasi dan cache jadwal berhasil dihapus."
fi

echo "================================="
echo "Pencopotan selesai."
echo "Silakan restart GNOME Shell atau Log Out & Log In kembali."
