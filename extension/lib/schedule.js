// Sumber cache jadwal dan parser respons bulanan (MyQuran / Aladhan).
// Modul murni agar bisa dipakai extension, prefs, dan pengujian Node.
import {adjustTime} from './time.js';

export function scheduleCacheSource(config) {
    const coords = config.LOCATION_MODE === 'coords';
    const country = config.COUNTRY || 'ID';
    const school = config.ASR_SCHOOL || 0;
    return coords
        ? ['coords', config.LATITUDE || 0, config.LONGITUDE || 0, config.CALC_METHOD || 20, school]
        : country === 'ID'
            ? ['myquran', Number(config.CITY_ID || '0606')]
            : ['city', country, config.CITY_NAME || 'Makkah', config.COUNTRY_NAME || 'Saudi Arabia', config.CALC_METHOD || 4, school];
}

export function cleanScheduleTime(value) {
    if (typeof value !== 'string') return '--:--';
    const head = value.trim().split(/\s+/)[0];
    if (!/^\d{1,2}:\d{2}$/.test(head)) return '--:--';
    const [h, m] = head.split(':');
    return `${h.padStart(2, '0')}:${m}`;
}

export function ensureImsak(day) {
    if (!day) return day;
    if (day.imsak && day.imsak !== '--:--') return day;
    if (!day.subuh || day.subuh === '--:--') return day;
    return {...day, imsak: adjustTime(day.subuh, -10)};
}

export function parseMyQuranMonth(parsed) {
    if (!parsed || parsed.status !== true || !Array.isArray(parsed.data?.jadwal)) return [];
    const days = [];
    for (const item of parsed.data.jadwal) {
        if (!item || !item.date) continue;
        const terbit = cleanScheduleTime(item.terbit);
        const dhuha = cleanScheduleTime(item.dhuha);
        days.push(ensureImsak({
            date: item.date,
            imsak: cleanScheduleTime(item.imsak),
            subuh: cleanScheduleTime(item.subuh),
            terbit,
            dhuha: dhuha !== '--:--' ? dhuha : adjustTime(terbit, 20),
            dzuhur: cleanScheduleTime(item.dzuhur),
            ashar: cleanScheduleTime(item.ashar),
            maghrib: cleanScheduleTime(item.maghrib),
            isya: cleanScheduleTime(item.isya),
        }));
    }
    return days;
}

export function parseAladhanMonth(parsed) {
    if (!parsed || parsed.code !== 200 || !Array.isArray(parsed.data)) return [];
    const days = [];
    for (const item of parsed.data) {
        const rawDate = item?.date?.gregorian?.date;
        if (typeof rawDate !== 'string') continue;
        const [d, m, y] = rawDate.split('-');
        if (!d || !m || !y) continue;
        const timings = item.timings || {};
        const terbit = cleanScheduleTime(timings.Sunrise);
        const imsak = cleanScheduleTime(timings.Imsak);
        days.push(ensureImsak({
            date: `${y}-${m}-${d}`,
            imsak,
            subuh: cleanScheduleTime(timings.Fajr),
            terbit,
            dhuha: adjustTime(terbit, 20),
            dzuhur: cleanScheduleTime(timings.Dhuhr),
            ashar: cleanScheduleTime(timings.Asr),
            maghrib: cleanScheduleTime(timings.Maghrib),
            isya: cleanScheduleTime(timings.Isha),
        }));
    }
    return days;
}

export function parseMonthResponse(parsed) {
    const myquran = parseMyQuranMonth(parsed);
    return myquran.length ? myquran : parseAladhanMonth(parsed);
}

export function applyTimeCorrections(day, corrections = {}) {
    const out = {...day};
    for (const [key, minutes] of Object.entries(corrections)) {
        if (!minutes) continue;
        if (out[key] && out[key] !== '--:--') {
            out[key] = adjustTime(out[key], minutes);
        }
    }
    return out;
}
