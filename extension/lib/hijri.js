// Sholat Next — konversi tanggal Hijriah dan penanda puasa sunnah/wajib.
import {I18N, HIJRI_MONTH_NAMES} from './i18n.js';

export function getHijriForDate(date, offsetDays = 0) {
    try {
        const target = new Date(date);
        if (offsetDays !== 0) {
            target.setDate(target.getDate() + offsetDays);
        }
        const fmt = new Intl.DateTimeFormat('id-ID-u-ca-islamic-umalqura', {
            day: 'numeric',
            month: 'numeric',
            year: 'numeric',
        });
        const parts = fmt.formatToParts(target);
        const day = parseInt(parts.find(p => p.type === 'day')?.value || '1', 10);
        const month = parseInt(parts.find(p => p.type === 'month')?.value || '1', 10);
        const year = parseInt(parts.find(p => p.type === 'year')?.value || '1448', 10);
        return { day, month, year };
    } catch (e) {
        return { day: date.getDate(), month: 1, year: 1448 };
    }
}

export function getIslamicEvent(hDay, hMonth, loc = null, isLight = false) {
    const e = loc?.events || I18N.id.events;
    if (hMonth === 10 && hDay === 1) {
        return { type: 'idul_fitri', label: e.idulFitri, color: isLight ? '#813d9c' : '#dc8add' };
    }
    if (hMonth === 12 && hDay === 10) {
        return { type: 'idul_adha', label: e.idulAdha, color: isLight ? '#813d9c' : '#dc8add' };
    }
    if (hMonth === 9) {
        return { type: 'tarawih', label: e.tarawih, color: isLight ? '#007b6c' : '#4fd6c0' };
    }
    return null;
}

export function getFastingInfo(gregDate, hDay, hMonth, loc = null, isLight = false) {
    const dow = gregDate.getDay(); // 0 Sun, 1 Mon, ... 4 Thu, 5 Fri, 6 Sat
    const f = loc ? loc.fasting : I18N.id.fasting;
    if (hMonth === 9) {
        return { type: 'ramadhan', label: f.ramadan, color: isLight ? '#c64600' : '#ffb300' };
    }
    if ((hMonth === 10 && hDay === 1) || (hMonth === 12 && (hDay >= 10 && hDay <= 13))) {
        return { type: 'haram', label: f.prohibited, color: isLight ? '#c01c28' : '#e05252' };
    }
    if (hDay === 13 || hDay === 14 || hDay === 15) {
        return { type: 'bidh', label: f.ayyamulBidh, color: isLight ? '#b58300' : '#f6d32d' };
    }
    if (hMonth === 1 && (hDay === 9 || hDay === 10)) {
        return { type: 'asyura', label: hDay === 9 ? f.tasua : f.ashura, color: isLight ? '#1c71d8' : '#62a0ea' };
    }
    if (hMonth === 12 && hDay === 9) {
        return { type: 'arafah', label: f.arafah, color: isLight ? '#1c71d8' : '#62a0ea' };
    }
    if (dow === 1) {
        return { type: 'senin', label: f.monday, color: isLight ? '#26a269' : '#57e389' };
    }
    if (dow === 4) {
        return { type: 'kamis', label: f.thursday, color: isLight ? '#26a269' : '#57e389' };
    }
    return null;
}

export function getHijriMonthRangeString(year, month, offsetDays = 0, loc = null) {
    const d1 = new Date(year, month - 1, 1);
    const d2 = new Date(year, month, 0);
    const h1 = getHijriForDate(d1, offsetDays);
    const h2 = getHijriForDate(d2, offsetDays);
    const hMonths = loc ? loc.hijriMonths : HIJRI_MONTH_NAMES;
    const suffix = loc ? loc.hijriSuffix : ' H';
    const m1Name = hMonths[h1.month] || '';
    const m2Name = hMonths[h2.month] || '';
    if (m1Name === m2Name) {
        return `${m1Name} ${h1.year}${suffix}`;
    }
    return `${m1Name} - ${m2Name} ${h2.year}${suffix}`;
}
