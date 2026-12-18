// Tes unit untuk modul murni di extension/lib/.
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { loadLibSource } = require('./helpers/load-source.cjs');

function load(files, exports) {
    const list = Array.isArray(files) ? files : [files];
    const src = list.map(f => loadLibSource(f)).join('\n');
    return vm.runInNewContext(`${src}\n;({${exports.join(', ')}})`, {
        Intl, Date, Math, Number, String, Array, Object, JSON, Set, Map,
        isNaN, parseInt, RegExp, console,
    });
}

// ---------- lib/time.js ----------
{
    const { formatCountdownClock, formatCountdownShort, toMinutes, adjustTime } = load('time.js',
        ['formatCountdownClock', 'formatCountdownShort', 'toMinutes', 'adjustTime']);
    assert.equal(formatCountdownClock(0), '00:00:00');
    assert.equal(formatCountdownClock(599), '00:09:59');
    assert.equal(formatCountdownClock(3661), '01:01:01');
    assert.equal(formatCountdownClock(-5), '00:00:00');
    assert.equal(formatCountdownClock(360000), '100:00:00');

    assert.equal(formatCountdownShort(0), '00:00');
    assert.equal(formatCountdownShort(59), '00:00');
    assert.equal(formatCountdownShort(60), '00:01');
    assert.equal(formatCountdownShort(3661), '01:01');
    assert.equal(formatCountdownShort(360000), '100:00');
    assert.equal(formatCountdownShort(-5), '00:00');

    assert.equal(toMinutes('04:35'), 275);
    assert.equal(toMinutes('--:--'), 0);
    assert.equal(toMinutes('bad'), 0);

    assert.equal(adjustTime('23:50', 20), '00:10');
    assert.equal(adjustTime('04:30', -5), '04:25');
    assert.equal(adjustTime('04:30', 0), '04:30');
    assert.equal(adjustTime('04:30', 1440), '04:30');
}

// ---------- lib/qibla.js ----------
{
    const { calculateQibla, calculateDistanceKm, getQiblaFileKey, isValidCoords } =
        load('qibla.js', ['calculateQibla', 'calculateDistanceKm', 'getQiblaFileKey', 'isValidCoords']);
    // Jakarta menghadap barat-barat laut (~295°), jarak ke Ka'bah ~7.920 km.
    assert.equal(calculateQibla(-6.2088, 106.8456), 295);
    assert.equal(calculateDistanceKm(-6.2088, 106.8456), 7920);
    assert.equal(calculateQibla(21.422487, 39.826206), 0);

    assert.equal(getQiblaFileKey({ LOCATION_MODE: 'coords', LATITUDE: -6.2, LONGITUDE: 106.845 }),
        'coords--6.200-106.845');
    assert.equal(getQiblaFileKey({ CITY_NAME: 'Kota Baru!', COUNTRY: 'ID', CITY_ID: '0606' }),
        'ID-0606-Kota_Baru_');

    assert.equal(isValidCoords(-6.2, 106.8), true);
    assert.equal(isValidCoords(8.8888888, 7.7777777), false); // placeholder Aladhan
    assert.equal(isValidCoords(NaN, 106.8), false);
    assert.equal(isValidCoords('lat', 106.8), false);
    assert.equal(isValidCoords(91, 0), false);
    assert.equal(isValidCoords(0, -181), false);
}

// ---------- lib/weather.js ----------
{
    const {
        normalizeIndoRegionName, matchBestIndoRegion, getWeatherDescAndIcon,
        extractBmkgSlotTime, pickBmkgForecastSlots, formatWeatherSubline,
    } = load('weather.js', [
        'normalizeIndoRegionName', 'matchBestIndoRegion', 'getWeatherDescAndIcon',
        'extractBmkgSlotTime', 'pickBmkgForecastSlots', 'formatWeatherSubline',
    ]);

    assert.equal(normalizeIndoRegionName('Kabupaten Sarolangun'), 'sarolangun');
    assert.equal(normalizeIndoRegionName('Kota Administrasi Jakarta Selatan'), 'jakarta selatan');

    const items = [
        { name: 'Kabupaten Sarolangun', id: '1' },
        { name: 'Kota Jambi', id: '2' },
        { name: 'Kota Administrasi Jakarta Selatan', id: '3' },
        { name: 'Jakarta Pusat', id: '4' },
    ];
    assert.equal(matchBestIndoRegion(items, 'Sarolangun').id, '1');
    assert.equal(matchBestIndoRegion(items, 'Jakarta Selatan').id, '3');
    assert.equal(matchBestIndoRegion(items, 'Jakarta', 'kota').id, '3');
    assert.equal(matchBestIndoRegion([], 'Jakarta'), null);
    assert.equal(matchBestIndoRegion(null, 'Jakarta'), null);

    assert.equal(extractBmkgSlotTime({ local_datetime: '2026-12-18 13:00:00' }), '13:00');
    assert.equal(extractBmkgSlotTime({}), '');

    const now = Date.now();
    const pick = pickBmkgForecastSlots({
        data: [{ cuaca: [[{ datetime: new Date(now - 1800e3).toISOString(), tag: 'lampau' }],
            [{ datetime: new Date(now + 7200e3).toISOString(), tag: 'mendatang' }]] }],
    });
    assert.equal(pick.current.tag, 'lampau');
    assert.equal(pick.next.tag, 'mendatang');
    assert.equal(pickBmkgForecastSlots({ data: [{ cuaca: 'x' }] }), null);

    const day = { get_hour: () => 13 };
    const night = { get_hour: () => 22 };
    assert.equal(getWeatherDescAndIcon({ source: 'BMKG', bmkgCode: 0 }, 'id', day).iconName,
        'weather-clear-symbolic');
    assert.equal(getWeatherDescAndIcon({ source: 'BMKG', bmkgCode: 63, descId: 'Hujan Lebat' }, 'ar', day).desc,
        'أمطار غزيرة');
    assert.equal(getWeatherDescAndIcon({ source: 'Open-Meteo', wmoCode: 0 }, 'id', night).iconName,
        'weather-clear-night-symbolic');
    assert.equal(getWeatherDescAndIcon({ source: 'Open-Meteo', wmoCode: 95 }, 'id', day).desc,
        'Hujan Petir');

    const info = {
        areaName: 'Kota Sarolangun', slotTimeStr: '13:00',
        nextSlot: { timeStr: '15:00', desc: 'Hujan', temp: 28 },
    };
    assert.equal(formatWeatherSubline(info), 'Kota Sarolangun (13:00) → 15:00: Hujan 28°C');
    assert.equal(formatWeatherSubline(info, true), '15:00: Hujan 28°C ← Kota Sarolangun (13:00)');
    assert.equal(formatWeatherSubline({ areaName: 'Daerah Sangat Panjang Sekali Namanya', slotTimeStr: '13:00' }),
        'Daerah Sangat Pan… (13:00)');
    assert.equal(formatWeatherSubline(null), '');
}

// ---------- lib/keynav.js ----------
{
    const { shiftCalendarDate, dateKey } = load('keynav.js', ['shiftCalendarDate', 'dateKey']);
    const base = new Date(2026, 11, 31);
    assert.equal(dateKey(shiftCalendarDate(base, 'right')), '2027-01-01');
    assert.equal(dateKey(shiftCalendarDate(base, 'left')), '2026-12-30');
    assert.equal(dateKey(shiftCalendarDate(base, 'down')), '2027-01-07');
    assert.equal(dateKey(shiftCalendarDate(base, 'up')), '2026-12-24');
    // Arah RTL membalik panah horizontal.
    assert.equal(dateKey(shiftCalendarDate(base, 'left', true)), '2027-01-01');
    assert.equal(dateKey(shiftCalendarDate(base, 'right', true)), '2026-12-30');
    assert.equal(shiftCalendarDate(base, 'home'), null);
    assert.equal(base.getDate(), 31, 'tanggal masukan tidak boleh berubah');
    assert.equal(dateKey(new Date(2026, 0, 5)), '2026-01-05');
    assert.equal(dateKey(new Date(NaN)), '');
}

// ---------- lib/accent.js ----------
{
    const { accentRgb, accentHex, isAccentName, ACCENT_NAMES } =
        load('accent.js', ['accentRgb', 'accentHex', 'isAccentName', 'ACCENT_NAMES']);
    assert.equal(ACCENT_NAMES.length, 9);
    assert.equal(accentRgb('purple').join(','), '145,65,172');
    assert.equal(accentHex('green'), '#3a944a');
    assert.equal(accentRgb('tidak-ada').join(','), '53,132,228', 'nama tak dikenal kembali ke biru');
    assert.equal(isAccentName('teal'), true);
    assert.equal(isAccentName('cyan'), false);
    // Salinan: mengubah hasil tidak boleh merusak palet.
    const rgb = accentRgb('red');
    rgb[0] = 0;
    assert.equal(accentRgb('red')[0], 0xe6);
}

// ---------- lib/locations.js ----------
{
    const {
        MAX_SAVED_LOCATIONS, normalizeLocations, serializeLocations, createLocation,
        sameLocation, findLocationByTimezone, locationToConfigPatch, currentTimezone,
    } = load('locations.js', [
        'MAX_SAVED_LOCATIONS', 'normalizeLocations', 'serializeLocations', 'createLocation',
        'sameLocation', 'findLocationByTimezone', 'locationToConfigPatch', 'currentTimezone',
    ]);

    // JSON rusak atau bukan array tidak boleh melempar.
    assert.equal(normalizeLocations('bukan json').length, 0);
    assert.equal(normalizeLocations(null).length, 0);
    assert.equal(normalizeLocations({}).length, 0);

    const raw = [
        {
            id: 'a', label: 'Jakarta', mode: 'city', cityId: '0606', cityName: 'Jakarta',
            country: 'ID', countryName: 'Indonesia', timezone: 'Asia/Jakarta', lat: 'x', lon: 200,
        },
        { id: 'a', label: 'Duplikat' },
        {
            id: 'b', label: 'Rumah', mode: 'coords', lat: -6.2, lon: 106.8,
            timezone: 'Asia/Jakarta',
        },
    ];
    const list = normalizeLocations(raw);
    assert.equal(list.length, 2, 'id duplikat dibuang');
    assert.equal(list[0].lat, 0, 'lat tidak valid kembali ke 0');
    assert.equal(list[0].lon, 180, 'lon di-clamp ke batas');
    assert.equal(list[1].label, 'Rumah');
    assert.equal(list[1].mode, 'coords');

    const many = Array.from({ length: 20 }, (_, i) => ({ id: `l${i}`, label: `L${i}` }));
    assert.equal(normalizeLocations(many).length, MAX_SAVED_LOCATIONS);

    const cfg = {
        LOCATION_MODE: 'city', CITY_ID: '0606', CITY_NAME: 'KAB. SAROLANGUN',
        COUNTRY: 'ID', COUNTRY_NAME: 'Indonesia', CALC_METHOD: 20,
    };
    const entry = createLocation(cfg, '', 'x1', 'Asia/Jakarta');
    assert.equal(entry.label, 'KAB. SAROLANGUN');
    assert.equal(entry.timezone, 'Asia/Jakarta');
    assert.equal(entry.calcMethod, 20);
    assert.equal(sameLocation(entry, createLocation(cfg, '', 'x2', '')), true);
    assert.equal(sameLocation(entry, {
        mode: 'city', cityId: '0606', cityName: 'Lain', country: 'ID',
    }), false);

    const coords = createLocation({
        LOCATION_MODE: 'coords', LATITUDE: -6.2, LONGITUDE: 106.8, CITY_NAME: 'Rumah',
        CALC_METHOD: 3,
    }, '', 'x3', 'Asia/Jakarta');
    assert.equal(coords.mode, 'coords');
    const coordPatch = locationToConfigPatch(coords);
    assert.equal(coordPatch['location-mode'], 'coords');
    assert.equal(coordPatch['calc-method'], 3);
    assert.equal(coordPatch.latitude, -6.2);
    assert.equal(coordPatch.longitude, 106.8);

    const cityPatch = locationToConfigPatch(entry);
    assert.equal(cityPatch['location-mode'], 'city');
    assert.equal(cityPatch['city-id'], '0606');
    assert.equal(cityPatch['calc-method'], 20);
    assert.equal(cityPatch['country-name'], 'Indonesia');

    assert.equal(findLocationByTimezone(list, 'Asia/Jakarta').id, 'a');
    assert.equal(findLocationByTimezone(list, 'Asia/Jakarta', 'a').id, 'b');
    assert.equal(findLocationByTimezone(list, 'Asia/Jakarta', 'b').id, 'a');
    assert.equal(findLocationByTimezone(list, 'Europe/London'), null);
    assert.equal(serializeLocations(list), JSON.stringify(list));
    assert.equal(typeof currentTimezone(), 'string');
}

// ---------- lib/net.js ----------
{
    const { isRetryableStatus, retryDelayMs, Backoff, RETRY_MAX_ATTEMPTS } =
        load('net.js', ['isRetryableStatus', 'retryDelayMs', 'Backoff', 'RETRY_MAX_ATTEMPTS']);

    assert.equal(isRetryableStatus(0), true);
    assert.equal(isRetryableStatus(408), true);
    assert.equal(isRetryableStatus(425), true);
    assert.equal(isRetryableStatus(429), true);
    assert.equal(isRetryableStatus(500), true);
    assert.equal(isRetryableStatus(503), true);
    assert.equal(isRetryableStatus(400), false);
    assert.equal(isRetryableStatus(404), false);
    assert.equal(isRetryableStatus(200), false);

    assert.equal(retryDelayMs(0), 2000);
    assert.equal(retryDelayMs(1), 4000);
    assert.equal(retryDelayMs(2), 8000);
    assert.equal(retryDelayMs(10), 15000);
    assert.equal(retryDelayMs(-1), 2000);
    assert.equal(RETRY_MAX_ATTEMPTS, 3);

    const b = new Backoff({ baseMs: 15000, maxMs: 300000 });
    assert.equal(b.isBlocked('u', 1000), false);
    const first = b.failure('u', 1000);
    assert.equal(first.failures, 1);
    assert.equal(first.delayMs, 15000);
    assert.equal(b.isBlocked('u', 1000 + 14999), true);
    assert.equal(b.isBlocked('u', 1000 + 15000), false);
    assert.equal(b.remainingMs('u', 1000 + 5000), 10000);
    const second = b.failure('u', 20000);
    assert.equal(second.failures, 2);
    assert.equal(second.delayMs, 30000);
    for (let i = 0; i < 10; i++) b.failure('u', 20000);
    assert.equal(b.remainingMs('u', 20000), 300000, 'cooldown dibatasi maxMs');
    b.success('u');
    assert.equal(b.isBlocked('u', 20000), false);
    assert.equal(b.size, 0);
    b.failure('a');
    b.failure('b');
    assert.equal(b.size, 2);
    b.clear();
    assert.equal(b.size, 0);

    // Batas entri: kunci paling lama dibuang agar peta tidak tumbuh tanpa batas.
    const small = new Backoff({ maxEntries: 2 });
    small.failure('a', 1000);
    small.failure('b', 1000);
    small.failure('c', 1000);
    assert.equal(small.size, 2);
    assert.equal(small.isBlocked('a', 1001), false);
    assert.equal(small.isBlocked('b', 1001), true);
    assert.equal(small.isBlocked('c', 1001), true);
}

// ---------- lib/schedule.js ----------
{
    const {
        scheduleCacheSource, cleanScheduleTime, parseMyQuranMonth, parseAladhanMonth,
        parseMonthResponse, applyTimeCorrections, ensureImsak,
    } = load(['time.js', 'schedule.js'], [
        'scheduleCacheSource', 'cleanScheduleTime', 'parseMyQuranMonth', 'parseAladhanMonth',
        'parseMonthResponse', 'applyTimeCorrections', 'ensureImsak',
    ]);

    assert.equal(JSON.stringify(scheduleCacheSource({
        LOCATION_MODE: 'city', COUNTRY: 'ID', CITY_ID: '1301',
    })), JSON.stringify(['myquran', 1301]));
    assert.equal(scheduleCacheSource({
        LOCATION_MODE: 'coords', LATITUDE: -2.3, LONGITUDE: 102.7, CALC_METHOD: 20,
    })[0], 'coords');
    assert.equal(scheduleCacheSource({
        LOCATION_MODE: 'city', COUNTRY: 'SA', CITY_NAME: 'Makkah',
        COUNTRY_NAME: 'Saudi Arabia', CALC_METHOD: 4,
    })[0], 'city');

    assert.equal(cleanScheduleTime('03:56 (WIB)'), '03:56');
    assert.equal(cleanScheduleTime('4:06'), '04:06');
    assert.equal(cleanScheduleTime('nope'), '--:--');

    const my = parseMyQuranMonth({
        status: true,
        data: {
            id: 1301,
            jadwal: [{
                date: '2026-12-01', imsak: '03:56', subuh: '04:06', terbit: '05:25',
                dhuha: '05:54', dzuhur: '11:45', ashar: '15:10',
                maghrib: '17:58', isya: '19:13',
            }],
        },
    });
    assert.equal(my.length, 1);
    assert.equal(my[0].imsak, '03:56');
    assert.equal(my[0].maghrib, '17:58');

    const myNoImsak = parseMyQuranMonth({
        status: true,
        data: { jadwal: [{ date: '2026-12-02', subuh: '04:06', terbit: '05:25' }] },
    });
    assert.equal(myNoImsak[0].imsak, '03:56', 'imsak fallback = subuh - 10 menit');
    assert.equal(myNoImsak[0].dhuha, '05:45');

    const al = parseAladhanMonth({
        code: 200,
        data: [{
            timings: {
                Fajr: '04:35 (WIB)', Sunrise: '05:54 (WIB)', Dhuhr: '12:08 (WIB)',
                Asr: '15:34 (WIB)', Maghrib: '18:16 (WIB)', Isha: '19:30 (WIB)',
                Imsak: '04:25 (WIB)',
            },
            date: { gregorian: { date: '31-12-2026' } },
        }],
    });
    assert.equal(al.length, 1);
    assert.equal(al[0].date, '2026-12-31');
    assert.equal(al[0].subuh, '04:35');
    assert.equal(al[0].imsak, '04:25');
    assert.equal(al[0].dhuha, '06:14');
    assert.equal(al[0].isya, '19:30');
    assert.equal(parseMonthResponse({ code: 400 }).length, 0);

    const adjusted = applyTimeCorrections(
        { subuh: '04:35', isya: '19:30', terbit: '05:54' },
        { subuh: 2, isya: -5 }
    );
    assert.equal(adjusted.subuh, '04:37');
    assert.equal(adjusted.isya, '19:25');
    assert.equal(adjusted.terbit, '05:54');
    assert.equal(ensureImsak({ subuh: '04:35' }).imsak, '04:25');
    assert.equal(ensureImsak({ subuh: '04:35', imsak: '04:20' }).imsak, '04:20');
}

// ---------- lib/ics.js ----------
{
    const {
        escapeIcsText, foldIcsLine, compactDate, nextDateYmd, formatIcsUtc, buildMonthIcs,
        buildMonthEvents, buildMonthVevents, formatVevent,
    } = load('ics.js', [
        'escapeIcsText', 'foldIcsLine', 'compactDate', 'nextDateYmd', 'formatIcsUtc', 'buildMonthIcs',
        'buildMonthEvents', 'buildMonthVevents', 'formatVevent',
    ]);

    assert.equal(escapeIcsText('a,b;c\\d\ne'), 'a\\,b\\;c\\\\d\\ne');
    assert.equal(foldIcsLine('short'), 'short');

    const folded = foldIcsLine(`SUMMARY:${'x'.repeat(100)}`);
    assert.ok(folded.includes('\r\n '));
    for (const line of folded.split('\r\n')) {
        assert.ok(Buffer.byteLength(line, 'utf8') <= 75, 'baris harus <= 75 oktet');
    }
    const foldedUtf8 = foldIcsLine(`SUMMARY:${'é'.repeat(60)}`);
    for (const line of foldedUtf8.split('\r\n')) {
        assert.ok(Buffer.byteLength(line, 'utf8') <= 75, 'folding aman UTF-8');
    }

    assert.equal(compactDate('2026-12-31'), '20261231');
    assert.equal(nextDateYmd('2026-12-31'), '2027-01-01');
    assert.equal(nextDateYmd('2026-02-28'), '2026-03-01');
    assert.equal(formatIcsUtc(new Date(Date.UTC(2026, 11, 31, 23, 58, 5))), '20261231T235805Z');

    const ics = buildMonthIcs({
        cityName: 'Jakarta',
        calendarName: 'Sholat Next — Jakarta',
        timezone: 'Asia/Jakarta',
        now: new Date(Date.UTC(2026, 11, 31, 0, 0, 0)),
        days: [{
            date: '2026-12-31', imsak: '04:25', subuh: '04:35', dzuhur: '12:08',
            ashar: '15:34', maghrib: '18:16', isya: '19:30',
            dzuhurLabel: 'Jumat',
            events: [{ type: 'tarawih', label: 'Tarawih' }],
        }],
        labels: {
            subuh: 'Subuh', dzuhur: 'Dzuhur', ashar: 'Ashar',
            maghrib: 'Maghrib', isya: 'Isya', imsak: 'Imsak',
        },
    });
    assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n'));
    assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
    assert.ok(ics.includes('X-WR-TIMEZONE:Asia/Jakarta'));
    assert.ok(ics.includes('UID:2026-12-31-subuh@sholat-next'));
    assert.ok(ics.includes('SUMMARY:Subuh · 04:35'));
    assert.ok(ics.includes('SUMMARY:Jumat · 12:08'), 'Jumat memakai label Jumat');
    assert.ok(ics.includes('DESCRIPTION:Imsak: 04:25'));
    assert.ok(ics.includes('LOCATION:Jakarta'));
    assert.ok(ics.includes('UID:2026-12-31-event-tarawih@sholat-next'));
    assert.ok(ics.includes('DTSTART;VALUE=DATE:20261231'));
    assert.ok(ics.includes('DTEND;VALUE=DATE:20270101'));
    assert.ok(ics.includes('SUMMARY:Tarawih'));
    // Event sholat ditulis all-day dengan jam di judul: GNOME Calendar tetap
    // menampilkan "mulai – selesai" untuk event ber-tanggal-waktu (zero-duration
    // pun tampil "04:51 – 04:51"), jadi tidak boleh ada DTSTART ber-jam.
    assert.ok(!ics.includes('DURATION:'), 'event sholat tidak boleh punya DURATION');
    assert.ok(!/DTSTART:\d{8}T\d{6}/.test(ics), 'tidak ada event sholat ber-jam');
    const veventBlocks = ics.split('BEGIN:VEVENT').slice(1).map(block => block.split('END:VEVENT')[0]);
    assert.equal(veventBlocks.length, 6);
    for (const block of veventBlocks.slice(0, 5)) {
        assert.ok(block.includes('DTSTART;VALUE=DATE:20261231'), 'event sholat all-day satu hari');
        assert.ok(block.includes('DTEND;VALUE=DATE:20270101'), 'event sholat berakhir hari berikutnya');
        assert.ok(!block.includes('T043500') && !block.includes('T120800'), 'jam tidak di DTSTART');
    }
    assert.ok(veventBlocks[5].includes('SUMMARY:Tarawih'));
    for (const line of ics.split('\r\n')) {
        assert.ok(Buffer.byteLength(line, 'utf8') <= 75, `baris ICS terlalu panjang: ${line}`);
    }

    const eventOptions = {
        cityName: 'Jakarta',
        now: new Date(Date.UTC(2026, 11, 31, 0, 0, 0)),
        days: [{
            date: '2026-12-31', imsak: '04:25', subuh: '04:35', dzuhur: '12:08',
            ashar: '15:34', maghrib: '18:16', isya: '19:30',
            events: [{ type: 'tarawih', label: 'Tarawih' }],
        }],
        labels: {
            subuh: 'Subuh', dzuhur: 'Dzuhur', ashar: 'Ashar',
            maghrib: 'Maghrib', isya: 'Isya', imsak: 'Imsak',
        },
    };
    const events = buildMonthEvents(eventOptions);
    assert.equal(events.length, 6);
    assert.equal(events[0].uid, '2026-12-31-subuh@sholat-next');
    assert.equal(events[0].duration, undefined);
    assert.equal(events[0].allDay, true);
    assert.equal(events[0].summary, 'Subuh · 04:35');
    assert.equal(events[0].start, '2026-12-31');
    assert.equal(events[0].end, '2027-01-01');
    assert.equal(events[5].allDay, true);
    const vevents = buildMonthVevents(eventOptions);
    assert.equal(vevents.length, 6);
    assert.ok(vevents[0].startsWith('BEGIN:VEVENT\r\n'));
    assert.ok(vevents[0].endsWith('END:VEVENT'));
    assert.ok(formatVevent(events[0]).includes('UID:2026-12-31-subuh@sholat-next'));
    assert.ok(formatVevent(events[0]).includes('DTSTART;VALUE=DATE:20261231'));
    assert.ok(formatVevent(events[0]).includes('SUMMARY:Subuh · 04:35'));
    assert.ok(!formatVevent(events[0]).includes('DURATION'));

    const empty = buildMonthIcs({ days: [] });
    assert.ok(empty.includes('BEGIN:VCALENDAR') && !empty.includes('BEGIN:VEVENT'));
}

// ---------- lib/calendar-sync.js ----------
{
    const { isSholatUid, findSholatUids, planMonthSync } =
        load('calendar-sync.js', ['isSholatUid', 'findSholatUids', 'planMonthSync']);

    assert.equal(isSholatUid('2027-01-17-dzuhur@sholat-next'), true);
    assert.equal(isSholatUid('rapat@example.com'), false);
    assert.equal(isSholatUid(null), false);
    assert.deepEqual(
        Array.from(findSholatUids(['a@x', '2027-01-17-dzuhur@sholat-next', '2027-01-17-dzuhur@sholat-next', 'b@sholat-next'])),
        ['2027-01-17-dzuhur@sholat-next', 'b@sholat-next']
    );

    const plan = planMonthSync({
        existingUids: [
            'rapat@example.com',
            '2027-01-17-dzuhur@sholat-next', // akan ditimpa
            '2027-01-18-subuh@sholat-next', // lama, tidak ada di target -> dihapus
            '2027-02-01-subuh@sholat-next', // bulan lain -> dipertahankan
        ],
        targetUids: [
            '2027-01-17-dzuhur@sholat-next',
            '2027-01-17-ashar@sholat-next',
        ],
        monthPrefix: '2027-01',
    });
    assert.deepEqual(Array.from(plan.toModify), ['2027-01-17-dzuhur@sholat-next']);
    assert.deepEqual(Array.from(plan.toCreate), ['2027-01-17-ashar@sholat-next']);
    assert.deepEqual(Array.from(plan.toRemove), ['2027-01-18-subuh@sholat-next']);
}

// ---------- lib/hijri.js + lib/i18n.js ----------
{
    const { getLocale, I18N, DAY_NAMES } = load('i18n.js', ['I18N', 'DAY_NAMES', 'getLocale']);
    assert.equal(getLocale({ LANGUAGE: 'en' }).code, 'en');
    assert.equal(getLocale({ LANGUAGE: 'xx' }).code, 'id');
    assert.equal(getLocale(null).code, 'id');
    assert.equal(DAY_NAMES.length, 7);
    assert.ok(I18N.ar.code === 'ar');

    // Label aksesibilitas tersedia di semua bahasa dan memuat konteks yang dibutuhkan.
    for (const code of ['id', 'en', 'ar']) {
        const a11y = I18N[code].a11y;
        assert.ok(a11y, `a11y hilang untuk ${code}`);
        assert.equal(a11y.cards.length, 3);
        assert.ok(a11y.panel('Subuh', '04:35', '00:10:00').includes('04:35'));
        assert.ok(a11y.panel('Subuh', '04:35', '').length > 0);
        assert.ok(a11y.dateCell('Senin', '21 Desember 2026').includes('2026'));
        assert.ok(a11y.settings.length > 0);
        const locale = I18N[code];
        assert.ok(locale.quickSnooze(30).includes('30'));
        assert.ok(locale.quickCalendar.length > 0);
        assert.ok(locale.quickLocation.length > 0);
        assert.ok(locale.offlineNotice.length > 0);
        assert.ok(locale.retryNow.length > 0);
        assert.ok(locale.weatherStale.length > 0);
        assert.ok(locale.prayerNames.imsak.length > 0);
        assert.ok(locale.events.idulFitri.length > 0);
        assert.ok(locale.events.idulAdha.length > 0);
        assert.ok(locale.events.tarawih.length > 0);
        assert.ok(locale.fastingLegend.events.length > 0);
        assert.ok(locale.fastingLegend.tarawih.length > 0);
        assert.ok(locale.savedLocations.length > 0);
        assert.ok(locale.saveCurrentLocation.length > 0);
        assert.ok(locale.locationSwitchedBody('Rumah').includes('Rumah'));
        assert.ok(locale.timezoneChangedBody('Rumah', 'Asia/Jakarta').includes('Asia/Jakarta'));
        assert.ok(locale.timezoneUnknownBody('Europe/London').includes('Europe/London'));
        assert.ok(locale.notif.preBody('Subuh', '04:35', 15).includes('15'));
        assert.ok(locale.snoozeBody(30).includes('30'));
    }

    const { getHijriForDate, getFastingInfo, getHijriMonthRangeString, getIslamicEvent } =
        load(['i18n.js', 'hijri.js'], [
            'getHijriForDate', 'getFastingInfo', 'getHijriMonthRangeString', 'getIslamicEvent',
        ]);

    const h = getHijriForDate(new Date(2026, 11, 18));
    assert.equal(h.day, 9);
    assert.equal(h.month, 7);
    assert.equal(h.year, 1448);
    assert.equal(getHijriForDate(new Date(2026, 11, 18), 1).day, 10);

    // 20 Des 2026 = Ahad (dow 0), bukan hari puasa sunnah.
    assert.equal(getFastingInfo(new Date(2026, 11, 20), 18, 7, null, false), null);
    // 21 Des 2026 = Senin.
    assert.equal(getFastingInfo(new Date(2026, 11, 21), 6, 7, null, false).type, 'senin');
    assert.equal(getFastingInfo(new Date(2026, 11, 18), 10, 9, null, true).label, I18N.id.fasting.ramadan);
    assert.equal(getFastingInfo(new Date(2026, 11, 18), 13, 7, null, false).type, 'bidh');
    assert.equal(getFastingInfo(new Date(2026, 11, 18), 1, 10, null, false).type, 'haram');
    assert.equal(getFastingInfo(new Date(2026, 11, 18), 9, 1, null, false).type, 'asyura');
    assert.equal(getFastingInfo(new Date(2026, 11, 18), 9, 12, null, false).type, 'arafah');

    // Penanda hari penting Islam.
    assert.equal(getIslamicEvent(1, 10, I18N.id, false).type, 'idul_fitri');
    assert.equal(getIslamicEvent(1, 10, I18N.id, false).label, I18N.id.events.idulFitri);
    assert.equal(getIslamicEvent(10, 12, I18N.id, false).type, 'idul_adha');
    assert.equal(getIslamicEvent(10, 12, I18N.en, true).label, I18N.en.events.idulAdha);
    assert.equal(getIslamicEvent(15, 9, I18N.id, false).type, 'tarawih');
    assert.equal(getIslamicEvent(15, 9, I18N.ar, false).label, I18N.ar.events.tarawih);
    assert.equal(getIslamicEvent(2, 10, I18N.id, false), null);
    assert.equal(getIslamicEvent(11, 12, I18N.id, false), null);

    assert.equal(getHijriMonthRangeString(2026, 12), 'Jumadil Akhir - Rajab 1448 H');
    const customLoc = {
        hijriMonths: ['', 'M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7', 'M8', 'M9', 'M10', 'M11', 'M12'],
        hijriSuffix: ' AH',
    };
    assert.equal(getHijriMonthRangeString(2026, 12, 0, customLoc), 'M6 - M7 1448 AH');
}

console.log('OK: modul lib waktu, kiblat, cuaca, i18n, Hijriah, aksen, lokasi, jaringan, dan kalender.');
