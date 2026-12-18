// Ketahanan jaringan: klasifikasi status HTTP yang layak diulang, jeda retry
// eksponensial, dan pelacak backoff per URL. Modul murni tanpa dependensi GNOME.

export const RETRY_BASE_MS = 2000;
export const RETRY_MAX_MS = 15000;
export const RETRY_MAX_ATTEMPTS = 3;

// Status yang biasanya sementara: jaringan putus (0), timeout, rate limit,
// atau gangguan di sisi server. 4xx lain (mis. 404/400) tidak diulang.
export function isRetryableStatus(status) {
    const code = Number(status);
    if (!Number.isFinite(code)) return true;
    return code === 0 || code === 408 || code === 425 || code === 429 || code >= 500;
}

// attempt = 0 untuk kegagalan percobaan pertama, 1 untuk percobaan kedua, dst.
export function retryDelayMs(attempt, baseMs = RETRY_BASE_MS, maxMs = RETRY_MAX_MS) {
    const n = Math.max(0, Math.floor(Number(attempt) || 0));
    return Math.min(maxMs, baseMs * Math.pow(2, n));
}

// Backoff per kunci (biasanya URL): setelah gagal final, permintaan berikutnya
// ditahan sampai cooldown habis agar API tidak dibanjiri tiap tick.
export class Backoff {
    constructor({ baseMs = 15000, maxMs = 300000, maxEntries = 64 } = {}) {
        this._baseMs = baseMs;
        this._maxMs = maxMs;
        this._maxEntries = maxEntries;
        this._entries = new Map();
    }

    isBlocked(key, nowMs = Date.now()) {
        const entry = this._entries.get(key);
        return Boolean(entry && nowMs < entry.nextAtMs);
    }

    remainingMs(key, nowMs = Date.now()) {
        const entry = this._entries.get(key);
        return entry ? Math.max(0, entry.nextAtMs - nowMs) : 0;
    }

    failure(key, nowMs = Date.now()) {
        const prev = this._entries.get(key);
        if (!prev && this._entries.size >= this._maxEntries) {
            const oldest = this._entries.keys().next().value;
            this._entries.delete(oldest);
        }
        const failures = (prev ? prev.failures : 0) + 1;
        const delayMs = Math.min(this._maxMs, this._baseMs * Math.pow(2, failures - 1));
        const nextAtMs = nowMs + delayMs;
        this._entries.set(key, { failures, nextAtMs, delayMs });
        return { failures, delayMs, nextAtMs };
    }

    success(key) {
        this._entries.delete(key);
    }

    clear() {
        this._entries.clear();
    }

    get size() {
        return this._entries.size;
    }
}
