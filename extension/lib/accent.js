// Palet aksen GNOME (org.gnome.desktop.interface accent-color, GNOME 47+).
// Nilai mengikuti palet aksen libadwaita agar warna panel selaras dengan aplikasi
// sistem. Bila nama tidak dikenal (mis. GNOME 45/46 tanpa key accent-color),
// ekstensi kembali ke biru bawaan.

const ACCENT_PALETTE = Object.freeze({
    blue: Object.freeze([0x35, 0x84, 0xe4]),
    teal: Object.freeze([0x21, 0x90, 0xa4]),
    green: Object.freeze([0x3a, 0x94, 0x4a]),
    yellow: Object.freeze([0xc8, 0x88, 0x00]),
    orange: Object.freeze([0xed, 0x5b, 0x00]),
    red: Object.freeze([0xe6, 0x2d, 0x42]),
    pink: Object.freeze([0xd5, 0x61, 0x99]),
    purple: Object.freeze([0x91, 0x41, 0xac]),
    slate: Object.freeze([0x6f, 0x83, 0x96]),
});

export const ACCENT_NAMES = Object.freeze(Object.keys(ACCENT_PALETTE));

export function isAccentName(name) {
    return Object.prototype.hasOwnProperty.call(ACCENT_PALETTE, name);
}

// Kembalikan salinan [r, g, b] 0-255 agar pemanggil tidak bisa mengubah palet.
export function accentRgb(name) {
    const rgb = isAccentName(name) ? ACCENT_PALETTE[name] : ACCENT_PALETTE.blue;
    return [rgb[0], rgb[1], rgb[2]];
}

export function accentHex(name) {
    const [r, g, b] = accentRgb(name);
    return `#${[r, g, b].map(v => v.toString(16).padStart(2, '0')).join('')}`;
}
