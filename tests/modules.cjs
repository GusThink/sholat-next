// Tes unit untuk modul murni di extension/lib/.
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { loadLibSource } = require('./helpers/load-source.cjs');

function load(files, exports) {
    const list = Array.isArray(files) ? files : [files];
    const src = list.map(f => loadLibSource(f)).join('\n');
    return vm.runInNewContext(`${src}\n;({${exports.join(', ')}})`, {
        Intl, Date, Math, Number, String, Array, Object, JSON,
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
        assert.ok(locale.notif.preBody('Subuh', '04:35', 15).includes('15'));
        assert.ok(locale.snoozeBody(30).includes('30'));
    }

    const { getHijriForDate, getFastingInfo, getHijriMonthRangeString } =
        load(['i18n.js', 'hijri.js'], ['getHijriForDate', 'getFastingInfo', 'getHijriMonthRangeString']);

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

    assert.equal(getHijriMonthRangeString(2026, 12), 'Jumadil Akhir - Rajab 1448 H');
    const customLoc = {
        hijriMonths: ['', 'M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7', 'M8', 'M9', 'M10', 'M11', 'M12'],
        hijriSuffix: ' AH',
    };
    assert.equal(getHijriMonthRangeString(2026, 12, 0, customLoc), 'M6 - M7 1448 AH');
}

console.log('OK: modul lib waktu, kiblat, cuaca, i18n, dan Hijriah.');
