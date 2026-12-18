// Perencanaan sinkronisasi kalender GNOME (ECal) berdasarkan UID stabil
// `*@sholat-next`. Modul murni agar mudah diuji tanpa Evolution Data Server.

export const SHOLAT_UID_SUFFIX = '@sholat-next';

export function isSholatUid(uid) {
    return typeof uid === 'string' && uid.endsWith(SHOLAT_UID_SUFFIX);
}

export function findSholatUids(uids = []) {
    return [...new Set((uids || []).filter(isSholatUid))];
}

// Tentukan operasi untuk satu bulan:
// - toCreate: event target yang belum ada di kalender
// - toModify: event target yang sudah ada (ditimpa dengan jadwal terbaru)
// - toRemove: event @sholat-next lama pada bulan itu yang tidak ada di target
export function planMonthSync({ existingUids = [], targetUids = [], monthPrefix = '' } = {}) {
    const target = [...new Set((targetUids || []).filter(uid => typeof uid === 'string' && uid))];
    const existingSholat = findSholatUids(existingUids);
    const existingSet = new Set(existingSholat);
    const targetSet = new Set(target);
    const prefix = monthPrefix ? `${monthPrefix}-` : '';
    const monthExisting = prefix
        ? existingSholat.filter(uid => uid.startsWith(prefix))
        : existingSholat;

    return {
        toCreate: target.filter(uid => !existingSet.has(uid)),
        toModify: target.filter(uid => existingSet.has(uid)),
        toRemove: monthExisting.filter(uid => !targetSet.has(uid)),
    };
}
