// Sholat Next — perhitungan arah kiblat, jarak ke Ka'bah, dan validasi koordinat.

export function calculateQibla(latDeg, lonDeg) {
    const KAABA_LAT = 21.422487 * Math.PI / 180;
    const KAABA_LON = 39.826206 * Math.PI / 180;
    const lat1 = latDeg * Math.PI / 180;
    const lon1 = lonDeg * Math.PI / 180;
    const dLon = KAABA_LON - lon1;
    const y = Math.sin(dLon) * Math.cos(KAABA_LAT);
    const x = Math.cos(lat1) * Math.sin(KAABA_LAT) - Math.sin(lat1) * Math.cos(KAABA_LAT) * Math.cos(dLon);
    let bearing = Math.atan2(y, x) * 180 / Math.PI;
    bearing = (bearing + 360) % 360;
    return Math.round(bearing);
}

export function calculateDistanceKm(latDeg, lonDeg) {
    const R = 6371;
    const KAABA_LAT = 21.422487 * Math.PI / 180;
    const KAABA_LON = 39.826206 * Math.PI / 180;
    const lat1 = latDeg * Math.PI / 180;
    const lon1 = lonDeg * Math.PI / 180;
    const dLat = KAABA_LAT - lat1;
    const dLon = KAABA_LON - lon1;
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(KAABA_LAT) * Math.sin(dLon / 2) ** 2;
    return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

export function getQiblaFileKey(config) {
    if ((config.LOCATION_MODE || 'city') === 'coords') {
        return `coords-${Number(config.LATITUDE).toFixed(3)}-${Number(config.LONGITUDE).toFixed(3)}`;
    }
    const safeCity = (config.CITY_NAME || 'city').replace(/[^a-zA-Z0-9_-]/g, '_');
    return `${config.COUNTRY || 'ID'}-${config.CITY_ID || '0'}-${safeCity}`;
}

export function isValidCoords(lat, lon) {
    if (typeof lat !== 'number' || typeof lon !== 'number' || isNaN(lat) || isNaN(lon)) {
        return false;
    }
    // Reject Aladhan v1 placeholder meta coordinates (8.8888888, 7.7777777)
    if (Math.abs(lat - 8.8888888) < 0.005 && Math.abs(lon - 7.7777777) < 0.005) {
        return false;
    }
    return lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180;
}
