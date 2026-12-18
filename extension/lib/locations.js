// Lokasi tersimpan: normalisasi JSON GSettings, pembuatan entri dari konfigurasi
// aktif, pencocokan lokasi, dan patch konfigurasi untuk beralih lokasi.
// Modul murni tanpa dependensi GNOME agar mudah diuji.

export const MAX_SAVED_LOCATIONS = 12;

function cleanString(value) {
    return typeof value === 'string' ? value.trim() : '';
}

function cleanNumber(value, min, max, fallback = 0) {
    const num = Number(value);
    if (!Number.isFinite(num)) return fallback;
    return Math.min(max, Math.max(min, num));
}

function normalizeEntry(item) {
    if (!item || typeof item !== 'object') return null;
    const id = cleanString(item.id);
    if (!id) return null;

    const mode = item.mode === 'coords' ? 'coords' : 'city';
    const cityName = cleanString(item.cityName);
    const cityId = cleanString(item.cityId);
    const label = cleanString(item.label) || cityName || id;

    return {
        id,
        label,
        mode,
        cityId,
        cityName,
        country: cleanString(item.country),
        countryName: cleanString(item.countryName),
        bmkgAdm4: cleanString(item.bmkgAdm4),
        bmkgAreaLabel: cleanString(item.bmkgAreaLabel),
        lat: cleanNumber(item.lat, -90, 90),
        lon: cleanNumber(item.lon, -180, 180),
        calcMethod: cleanNumber(item.calcMethod, 0, 99),
        timezone: cleanString(item.timezone),
    };
}

export function normalizeLocations(raw) {
    let list = raw;
    if (typeof raw === 'string') {
        try {
            list = JSON.parse(raw);
        } catch (e) {
            list = [];
        }
    }
    if (!Array.isArray(list)) return [];

    const out = [];
    const seen = new Set();
    for (const item of list) {
        const entry = normalizeEntry(item);
        if (!entry || seen.has(entry.id)) continue;
        seen.add(entry.id);
        out.push(entry);
        if (out.length >= MAX_SAVED_LOCATIONS) break;
    }
    return out;
}

export function serializeLocations(list) {
    return JSON.stringify(normalizeLocations(list));
}

export function createLocation(config, label, id, timezone = '') {
    if (!config || !cleanString(id)) return null;
    return normalizeEntry({
        id,
        label: cleanString(label) || cleanString(config.CITY_NAME) || cleanString(id),
        mode: config.LOCATION_MODE === 'coords' ? 'coords' : 'city',
        cityId: config.CITY_ID,
        cityName: config.CITY_NAME,
        country: config.COUNTRY,
        countryName: config.COUNTRY_NAME,
        bmkgAdm4: config.BMKG_ADM4,
        bmkgAreaLabel: config.BMKG_AREA_LABEL,
        lat: config.LATITUDE,
        lon: config.LONGITUDE,
        calcMethod: config.CALC_METHOD,
        timezone,
    });
}

export function sameLocation(a, b) {
    if (!a || !b) return false;
    if (a.mode !== b.mode) return false;
    if (a.mode === 'coords') {
        return Math.abs(a.lat - b.lat) < 1e-6 && Math.abs(a.lon - b.lon) < 1e-6;
    }
    return a.cityId === b.cityId
        && a.cityName === b.cityName
        && a.country === b.country;
}

export function findLocationById(list, id) {
    const wanted = cleanString(id);
    if (!wanted) return null;
    return normalizeLocations(list).find(loc => loc.id === wanted) || null;
}

export function findLocationByTimezone(list, timezone, excludeId = '') {
    const wanted = cleanString(timezone);
    if (!wanted) return null;
    return normalizeLocations(list).find(
        loc => loc.timezone === wanted && loc.id !== excludeId
    ) || null;
}

export function locationToConfigPatch(loc) {
    const entry = normalizeEntry(loc);
    if (!entry) return {};
    const patch = entry.calcMethod > 0 ? {'calc-method': entry.calcMethod} : {};
    if (entry.mode === 'coords') {
        return {
            ...patch,
            'location-mode': 'coords',
            latitude: entry.lat,
            longitude: entry.lon,
        };
    }
    return {
        ...patch,
        'location-mode': 'city',
        'city-id': entry.cityId || '0606',
        'city-name': entry.cityName,
        country: entry.country || 'ID',
        'country-name': entry.countryName || 'Indonesia',
        'bmkg-adm4': entry.bmkgAdm4,
        'bmkg-area-label': entry.bmkgAreaLabel,
    };
}

export function currentTimezone() {
    try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    } catch (e) {
        return '';
    }
}
