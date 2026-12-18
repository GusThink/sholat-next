// Navigasi keyboard grid kalender. Murni tanpa ketergantungan GNOME agar mudah diuji.
// Panah kiri/kanan bergerak satu hari mengikuti arah baca (RTL dibalik), panah atas/bawah
// bergerak satu minggu. Mengembalikan Date baru; input tidak diubah.

export function shiftCalendarDate(date, key, isRtl = false) {
    if (!(date instanceof Date) || Number.isNaN(date.getTime())) return null;
    let delta;
    if (key === 'left') {
        delta = isRtl ? 1 : -1;
    } else if (key === 'right') {
        delta = isRtl ? -1 : 1;
    } else if (key === 'up') {
        delta = -7;
    } else if (key === 'down') {
        delta = 7;
    } else {
        return null;
    }
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() + delta);
}

export function dateKey(date) {
    if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '';
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}-${month}-${day}`;
}
