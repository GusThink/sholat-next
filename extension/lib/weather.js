// Sholat Next — pemetaan cuaca BMKG/Open-Meteo, pencocokan wilayah, dan ringkasan kartu.

export function normalizeIndoRegionName(str) {
    return String(str || '')
        .toLowerCase()
        .replace(/^(kab\.?|kabupaten|kota|adm\.?|administrasi|kep\.?|kepulauan)\s+/gi, '')
        .replace(/\b(kab\.?|kabupaten|kota|adm\.?|administrasi)\b/gi, '')
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

export function matchBestIndoRegion(items, targetName, preferType = null) {
    if (!Array.isArray(items) || items.length === 0) return null;
    const normTarget = normalizeIndoRegionName(targetName);
    if (!normTarget) return items[0];

    const aliases = {
        'daerah khusus ibukota jakarta': 'dki jakarta',
        'jakarta': 'dki jakarta',
        'daerah istimewa yogyakarta': 'di yogyakarta',
        'yogyakarta': 'di yogyakarta',
        'nanggroe aceh darussalam': 'aceh',
        'bangka belitung': 'kepulauan bangka belitung',
    };
    const aliasedTarget = aliases[normTarget] || normTarget;

    let bestItem = null;
    let bestScore = -1;
    for (const item of items) {
        const rawName = String(item?.name || '');
        const lowerRaw = rawName.toLowerCase();
        const normItem = normalizeIndoRegionName(rawName);
        const aliasedItem = aliases[normItem] || normItem;

        let score = 0;
        if (normItem === normTarget || aliasedItem === aliasedTarget) {
            score += 100;
        } else if (normItem.includes(normTarget) || normTarget.includes(normItem) ||
                   aliasedItem.includes(aliasedTarget) || aliasedTarget.includes(aliasedItem)) {
            score += 40;
        } else {
            const tWords = aliasedTarget.split(' ').filter(Boolean);
            const iWords = aliasedItem.split(' ').filter(Boolean);
            const overlap = tWords.filter(w => iWords.includes(w)).length;
            score += overlap * 15;
        }

        if (preferType === 'kota' && /\bkota\b/.test(lowerRaw)) score += 20;
        if (preferType === 'kab' && /\bkabupaten\b/.test(lowerRaw)) score += 20;

        if (score > bestScore) {
            bestScore = score;
            bestItem = item;
        }
    }
    return bestScore > 0 ? bestItem : null;
}

export function getWeatherDescAndIcon(raw, lang, now) {
    const hour = now.get_hour();
    const isNight = (raw.isDay !== undefined) ? !raw.isDay : (hour < 6 || hour >= 18);

    if (raw.source === 'BMKG') {
        const code = Number(raw.bmkgCode);
        const arMap = {
            0: 'صحو',
            1: 'غائم جزئياً',
            2: 'غائم جزئياً',
            3: 'غائم',
            4: 'غائم كلياً',
            5: 'ضباب خفيف',
            10: 'ضباب دخاني',
            45: 'ضباب',
            60: 'أمطار خفيفة',
            61: 'أمطار متوسطة',
            63: 'أمطار غزيرة',
            80: 'زخات مطر',
            95: 'عاصفة رعدية',
            97: 'عاصفة رعدية شديدة',
        };
        let desc = raw.descId || 'Cerah';
        if (lang === 'en') {
            desc = raw.descEn || raw.descId || 'Clear';
        } else if (lang === 'ar') {
            desc = arMap[code] || 'غائم جزئياً';
        }

        let iconName = isNight ? 'weather-few-clouds-night-symbolic' : 'weather-few-clouds-symbolic';
        if (code === 0) {
            iconName = isNight ? 'weather-clear-night-symbolic' : 'weather-clear-symbolic';
        } else if (code === 1 || code === 2) {
            iconName = isNight ? 'weather-few-clouds-night-symbolic' : 'weather-few-clouds-symbolic';
        } else if (code === 3 || code === 4) {
            iconName = 'weather-overcast-symbolic';
        } else if (code === 5 || code === 10 || code === 45) {
            iconName = 'weather-fog-symbolic';
        } else if (code === 60 || code === 80) {
            iconName = 'weather-showers-scattered-symbolic';
        } else if (code === 61 || code === 63) {
            iconName = 'weather-showers-symbolic';
        } else if (code === 95 || code === 97) {
            iconName = 'weather-storm-symbolic';
        }
        return { desc, iconName };
    }

    // Open-Meteo WMO Weather interpretation codes
    const wmo = Number(raw.wmoCode);
    const wmoTable = {
        clear: { id: 'Cerah', en: 'Clear', ar: 'صحو', icon: isNight ? 'weather-clear-night-symbolic' : 'weather-clear-symbolic' },
        partly: { id: 'Cerah Berawan', en: 'Partly Cloudy', ar: 'غائم جزئياً', icon: isNight ? 'weather-few-clouds-night-symbolic' : 'weather-few-clouds-symbolic' },
        overcast: { id: 'Berawan', en: 'Overcast', ar: 'غائم', icon: 'weather-overcast-symbolic' },
        fog: { id: 'Berkabut', en: 'Fog', ar: 'ضباب', icon: 'weather-fog-symbolic' },
        drizzle: { id: 'Gerimis', en: 'Drizzle', ar: 'رذاذ', icon: 'weather-showers-scattered-symbolic' },
        lightRain: { id: 'Hujan Ringan', en: 'Light Rain', ar: 'أمطار خفيفة', icon: 'weather-showers-scattered-symbolic' },
        rain: { id: 'Hujan', en: 'Rain', ar: 'أمطار', icon: 'weather-showers-symbolic' },
        heavyRain: { id: 'Hujan Lebat', en: 'Heavy Rain', ar: 'أمطار غزيرة', icon: 'weather-showers-symbolic' },
        storm: { id: 'Hujan Petir', en: 'Thunderstorm', ar: 'عاصفة رعدية', icon: 'weather-storm-symbolic' },
    };

    let bucket = wmoTable.partly;
    if (wmo === 0) bucket = wmoTable.clear;
    else if (wmo === 1 || wmo === 2) bucket = wmoTable.partly;
    else if (wmo === 3) bucket = wmoTable.overcast;
    else if (wmo === 45 || wmo === 48) bucket = wmoTable.fog;
    else if (wmo >= 51 && wmo <= 57) bucket = wmoTable.drizzle;
    else if (wmo === 61 || wmo === 80) bucket = wmoTable.lightRain;
    else if (wmo === 63 || wmo === 81 || (wmo >= 71 && wmo <= 77)) bucket = wmoTable.rain;
    else if (wmo === 65 || wmo === 82) bucket = wmoTable.heavyRain;
    else if (wmo >= 95) bucket = wmoTable.storm;

    return {
        desc: bucket[lang] || bucket.id,
        iconName: bucket.icon,
    };
}

export function extractBmkgSlotTime(slot) {
    if (slot?.local_datetime) {
        const m = String(slot.local_datetime).match(/[ T](\d{2}:\d{2})/);
        if (m) return m[1];
    }
    if (slot?.datetime) {
        const ms = Date.parse(slot.datetime);
        if (!isNaN(ms)) {
            const d = new Date(ms);
            return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
        }
    }
    return '';
}

export function pickBmkgForecastSlots(parsed) {
    const cuacaNested = parsed?.data?.[0]?.cuaca;
    if (!Array.isArray(cuacaNested)) return null;
    const flat = [];
    for (const group of cuacaNested) {
        if (Array.isArray(group)) flat.push(...group);
    }
    if (flat.length === 0) return null;

    const nowMs = Date.now();
    let bestIdx = 0;
    let bestDiff = Infinity;
    for (let i = 0; i < flat.length; i++) {
        const slot = flat[i];
        let slotMs = NaN;
        if (slot.datetime) {
            slotMs = Date.parse(slot.datetime);
        } else if (slot.local_datetime) {
            slotMs = Date.parse(String(slot.local_datetime).replace(' ', 'T'));
        }
        if (!isNaN(slotMs)) {
            const diff = Math.abs(slotMs - nowMs);
            if (diff < bestDiff) {
                bestDiff = diff;
                bestIdx = i;
            }
        }
    }
    return {
        current: flat[bestIdx],
        next: (bestIdx + 1 < flat.length) ? flat[bestIdx + 1] : null,
    };
}

export function formatWeatherSubline(weatherInfo, isRtl = false) {
    if (!weatherInfo) return '';
    const area = (weatherInfo.areaName || '').trim();
    const slotTime = (weatherInfo.slotTimeStr || '').trim();
    const next = weatherInfo.nextSlot;
    const areaShort = area.length > 18 ? `${area.slice(0, 17)}…` : area;

    const head = areaShort
        ? (slotTime ? `${areaShort} (${slotTime})` : areaShort)
        : slotTime;
    const tail = (next && next.timeStr && next.desc)
        ? `${next.timeStr}: ${next.desc} ${next.temp}°C`
        : '';

    if (!head && !tail) return '';
    if (head && tail) return isRtl ? `${tail} ← ${head}` : `${head} → ${tail}`;
    return head || tail;
}
