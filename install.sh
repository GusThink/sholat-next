#!/bin/bash
set -e

GREEN='\033[0;32m'
BLUE='\033[0;34m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m'

UUID="sholat-next@aazeed.github.com"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BIN_TARGET="$HOME/.local/bin"
EXT_TARGET="$HOME/.local/share/gnome-shell/extensions/$UUID"
APP_TARGET="$HOME/.local/share/applications"
CFG_DIR="$HOME/.config/sholat"
CFG_FILE="$CFG_DIR/config"

echo -e "${BLUE}=== Memasang Sholat Next untuk GNOME Shell ===${NC}"

# 1. Cek Dependensi
echo -e "\n${BLUE}[1/5] Memeriksa dependensi sistem...${NC}"
MISSING_DEPS=()
for cmd in curl jq; do
    if ! command -v "$cmd" &>/dev/null; then
        MISSING_DEPS+=("$cmd")
    fi
done

if [ ${#MISSING_DEPS[@]} -ne 0 ]; then
    echo -e "${RED}Error: Paket berikut diperlukan namun belum terpasang: ${MISSING_DEPS[*]}${NC}"
    echo "Silakan pasang terlebih dahulu:"
    echo "  - Ubuntu/Debian : sudo apt install ${MISSING_DEPS[*]}"
    echo "  - Fedora/RHEL   : sudo dnf install ${MISSING_DEPS[*]}"
    echo "  - Arch Linux    : sudo pacman -S ${MISSING_DEPS[*]}"
    exit 1
fi
echo -e "${GREEN}✓ Semua dependensi sistem (curl, jq) terpenuhi.${NC}"

# 2. Pasang Skrip CLI
echo -e "\n${BLUE}[2/5] Memasang skrip pendukung ke $BIN_TARGET...${NC}"
mkdir -p "$BIN_TARGET"
cp -f "$SCRIPT_DIR/bin/"* "$BIN_TARGET/"
chmod +x "$BIN_TARGET/sholat-"*
echo -e "${GREEN}✓ Skrip (sholat-next, sholat-setup, sholat-calendar, sholat-today, sholat-reset-cache) terpasang.${NC}"

if [[ ":$PATH:" != *":$HOME/.local/bin:"* ]]; then
    echo -e "${YELLOW}Catatan: $HOME/.local/bin belum ada di PATH lingkungan Anda.${NC}"
    echo -e "Tambahkan baris berikut ke ~/.bashrc jika ingin memanggilnya langsung:"
    echo -e "  export PATH=\"\$HOME/.local/bin:\$PATH\""
fi

# 3. Pasang GNOME Extension
echo -e "\n${BLUE}[3/5] Memasang ekstensi GNOME Shell...${NC}"
mkdir -p "$EXT_TARGET"
cp -rf "$SCRIPT_DIR/extension/"* "$EXT_TARGET/"
if command -v glib-compile-schemas &>/dev/null && [ -d "$EXT_TARGET/schemas" ]; then
    glib-compile-schemas "$EXT_TARGET/schemas"
fi
echo -e "${GREEN}✓ Ekstensi disalin ke $EXT_TARGET.${NC}"

# 4. Pasang Desktop Entry
if [ -f "$SCRIPT_DIR/sholat-calendar.desktop" ]; then
    mkdir -p "$APP_TARGET"
    cp -f "$SCRIPT_DIR/sholat-calendar.desktop" "$APP_TARGET/"
    echo -e "${GREEN}✓ Shortcut desktop Kalender Sholat terpasang.${NC}"
fi

# 5. Inisialisasi Konfigurasi
echo -e "\n${BLUE}[4/5] Memeriksa konfigurasi awal...${NC}"
mkdir -p "$CFG_DIR"
if [ ! -f "$CFG_FILE" ]; then
    echo -e "${YELLOW}Konfigurasi kota belum ditemukan.${NC}"
    echo -e "Menjalankan wizard 'sholat-setup' untuk memilih kota Anda..."
    "$BIN_TARGET/sholat-setup" || {
        echo -e "${YELLOW}Setup dilewati. Anda dapat menjalankannya nanti dengan perintah: sholat-setup${NC}"
    }
else
    echo -e "${GREEN}✓ Konfigurasi sudah ada di $CFG_FILE.${NC}"
fi

# 6. Aktifkan Ekstensi
echo -e "\n${BLUE}[5/5] Mengaktifkan ekstensi GNOME Shell...${NC}"
if command -v gnome-extensions &>/dev/null; then
    gnome-extensions enable "$UUID" 2>/dev/null || true
    echo -e "${GREEN}✓ Ekstensi $UUID diaktifkan.${NC}"
fi

echo -e "\n${GREEN}==================================================${NC}"
echo -e "${GREEN}  Pemasangan Sholat Next Berhasil!               ${NC}"
echo -e "${GREEN}==================================================${NC}"
echo -e "Agar GNOME Shell memuat ekstensi baru:"
echo -e "  • ${YELLOW}Wayland${NC} : Silakan Log Out lalu Log In kembali."
echo -e "  • ${YELLOW}X11${NC}     : Tekan Alt + F2, ketik 'r', lalu tekan Enter."
echo -e "\nUntuk mengubah kota atau koreksi waktu kapan saja:"
echo -e "  • Jalankan perintah: ${BLUE}sholat-setup${NC}"
echo -e "  • Atau buka Pengaturan di aplikasi ${BLUE}Extensions / Extension Manager${NC}."
