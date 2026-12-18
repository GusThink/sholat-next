// Pembuat berkas iCalendar (.ics) murni untuk jadwal sholat bulanan dan
// hari penting Islam. Tanpa dependensi GNOME agar mudah diuji.

const CRLF = '\r\n';
const DEFAULT_LABELS = {
    subuh: 'Subuh',
    dzuhur: 'Dzuhur',
    ashar: 'Ashar',
    maghrib: 'Maghrib',
    isya: 'Isya',
    imsak: 'Imsak',
};

function utf8Length(ch) {
    const cp = ch.codePointAt(0);
    if (cp < 0x80) return 1;
    if (cp < 0x800) return 2;
    if (cp < 0x10000) return 3;
    return 4;
}

export function escapeIcsText(value) {
    return String(value ?? '')
        .replace(/\\/g, '\\\\')
        .replace(/;/g, '\\;')
        .replace(/,/g, '\\,')
        .replace(/\r\n|\r|\n/g, '\\n');
}

// RFC 5545: baris maksimal 75 oktet; sambungan diawali satu spasi.
export function foldIcsLine(line, maxOctets = 75) {
    const text = String(line ?? '');
    if (!text) return '';
    const parts = [];
    let current = '';
    let bytes = 0;
    let limit = maxOctets;
    for (const ch of text) {
        const len = utf8Length(ch);
        if (current && bytes + len > limit) {
            parts.push(current);
            current = ch;
            bytes = len;
            limit = maxOctets - 1;
        } else {
            current += ch;
            bytes += len;
        }
    }
    if (current) parts.push(current);
    return parts.join(`${CRLF} `);
}

export function compactDate(ymd) {
    return String(ymd || '').replace(/-/g, '').slice(0, 8);
}

export function nextDateYmd(ymd) {
    const [y, m, d] = String(ymd).split('-').map(Number);
    if (!y || !m || !d) return ymd;
    const next = new Date(Date.UTC(y, m - 1, d + 1));
    const pad = n => String(n).padStart(2, '0');
    return `${next.getUTCFullYear()}-${pad(next.getUTCMonth() + 1)}-${pad(next.getUTCDate())}`;
}

export function formatIcsUtc(date) {
    const pad = n => String(n).padStart(2, '0');
    return `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}T` +
        `${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`;
}

export function isValidTime(value) {
    return typeof value === 'string' && /^\d{2}:\d{2}$/.test(value);
}

function localDateTime(ymd, time) {
    return `${compactDate(ymd)}T${time.replace(':', '')}00`;
}

function eventBlock({ uid, dtstamp, start, duration = null, end = null, summary, description = '', location = '', allDay = false }) {
    const lines = [
        'BEGIN:VEVENT',
        `UID:${uid}`,
        `DTSTAMP:${dtstamp}`,
    ];
    if (allDay) {
        lines.push(`DTSTART;VALUE=DATE:${compactDate(start)}`);
        lines.push(`DTEND;VALUE=DATE:${compactDate(end || nextDateYmd(start))}`);
    } else {
        lines.push(`DTSTART:${start}`);
        if (duration) lines.push(`DURATION:${duration}`);
        else if (end) lines.push(`DTEND:${end}`);
    }
    lines.push(`SUMMARY:${escapeIcsText(summary)}`);
    if (description) lines.push(`DESCRIPTION:${escapeIcsText(description)}`);
    if (location) lines.push(`LOCATION:${escapeIcsText(location)}`);
    if (allDay) lines.push('TRANSP:TRANSPARENT');
    lines.push('END:VEVENT');
    return lines;
}

// Kumpulkan deskriptor VEVENT untuk satu bulan. Dipakai oleh ekspor .ics
// maupun sinkronisasi langsung ke GNOME Calendar (ECal).
export function buildMonthEvents({
    cityName = '',
    labels = {},
    eventLabels = {},
    now = new Date(),
    days = [],
} = {}) {
    const names = {...DEFAULT_LABELS, ...labels};
    const evNames = {
        idul_fitri: 'Idul Fitri',
        idul_adha: 'Idul Adha',
        tarawih: 'Tarawih',
        ...eventLabels,
    };
    const dtstamp = formatIcsUtc(now);
    const sortedDays = [...days].filter(day => day && day.date).sort((a, b) => a.date.localeCompare(b.date));
    const events = [];

    for (const day of sortedDays) {
        const imsak = isValidTime(day.imsak) ? day.imsak : '';
        for (const key of ['subuh', 'dzuhur', 'ashar', 'maghrib', 'isya']) {
            if (!isValidTime(day[key])) continue;
            const description = key === 'subuh' && imsak
                ? `${names.imsak}: ${imsak}`
                : '';
            const summary = key === 'dzuhur' && day.dzuhurLabel
                ? day.dzuhurLabel
                : (names[key] || key);
            // Event sholat sengaja zero-duration (DTSTART tanpa DURATION/DTEND)
            // agar GNOME Calendar menampilkannya sebagai penanda waktu, bukan strip rentang.
            events.push({
                uid: `${day.date}-${key}@sholat-next`,
                dtstamp,
                start: localDateTime(day.date, day[key]),
                summary,
                description,
                location: cityName,
            });
        }

        const seen = new Set();
        for (const ev of day.events || []) {
            const type = typeof ev === 'string' ? ev : ev?.type;
            if (!type || seen.has(type)) continue;
            seen.add(type);
            const label = (typeof ev === 'object' && ev.label) || evNames[type] || type;
            events.push({
                uid: `${day.date}-event-${type}@sholat-next`,
                dtstamp,
                start: day.date,
                end: nextDateYmd(day.date),
                summary: label,
                allDay: true,
            });
        }
    }
    return events;
}

export function formatVevent(event) {
    return eventBlock(event).map(line => foldIcsLine(line)).join(CRLF);
}

export function buildMonthVevents(options = {}) {
    return buildMonthEvents(options).map(formatVevent);
}

export function buildMonthIcs({
    cityName = '',
    calendarName = '',
    timezone = '',
    days = [],
    labels = {},
    eventLabels = {},
    now = new Date(),
} = {}) {
    const events = buildMonthEvents({ cityName, labels, eventLabels, now, days });
    const lines = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//Sholat Next//Prayer Calendar//ID',
        'CALSCALE:GREGORIAN',
        'METHOD:PUBLISH',
        `X-WR-CALNAME:${escapeIcsText(calendarName || (cityName ? `Sholat Next — ${cityName}` : 'Sholat Next'))}`,
    ];
    if (timezone) lines.push(`X-WR-TIMEZONE:${escapeIcsText(timezone)}`);

    for (const event of events) {
        lines.push(...eventBlock(event));
    }

    lines.push('END:VCALENDAR');
    return lines.map(line => foldIcsLine(line)).join(CRLF) + CRLF;
}
