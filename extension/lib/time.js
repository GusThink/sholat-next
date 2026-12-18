// Sholat Next — utilitas waktu & format hitung mundur (murni, tanpa GNOME/GLib).

export function formatCountdownClock(diffSec) {
    // Format penuh HH:MM:SS agar hitung mundur tidak pernah terbaca sebagai jam (06:04 vs 07:04).
    const total = Math.max(0, Math.floor(diffSec));
    const pad = (value) => String(value).padStart(2, '0');
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const seconds = total % 60;
    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

export function formatCountdownShort(diffSec) {
    // Format HH:MM untuk panel hemat daya (tanpa detik).
    const total = Math.max(0, Math.floor(diffSec));
    const pad = (value) => String(value).padStart(2, '0');
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    return `${pad(hours)}:${pad(minutes)}`;
}

export function toMinutes(timeStr) {
    if (!timeStr || timeStr === '--:--') return 0;
    const [h, m] = timeStr.split(':').map(Number);
    return (isNaN(h) || isNaN(m)) ? 0 : h * 60 + m;
}

export function adjustTime(timeStr, minutes) {
    if (!timeStr || !minutes) return timeStr;
    const [h, m] = timeStr.split(':').map(Number);
    if (isNaN(h) || isNaN(m)) return timeStr;
    let total = h * 60 + m + minutes;
    total = (total + 1440) % 1440;
    const nh = String(Math.floor(total / 60)).padStart(2, '0');
    const nm = String(total % 60).padStart(2, '0');
    return `${nh}:${nm}`;
}
