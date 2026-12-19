const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const vm = require('node:vm');
const { loadExtensionSource } = require('./helpers/load-source.cjs');

function clock(iso) {
    const value = new Date(`${iso}Z`);
    return {
        get_hour: () => value.getUTCHours(),
        get_minute: () => value.getUTCMinutes(),
        get_microsecond: () => value.getUTCMilliseconds() * 1000,
        get_second: () => value.getUTCSeconds(),
        get_day_of_week: () => value.getUTCDay() || 7,
        format: () => value.toISOString().slice(0, 10),
        add_days: days => clock(new Date(+value + days * 86400000).toISOString().slice(0, -1)),
    };
}

let now = clock('2026-12-31T23:58:00');
const flags = new Set();
const notifications = [];
let fileTestCalls = 0;
const files = new Map();
const source = loadExtensionSource();
const timerSources = new Map();
let nextTimerId = 1;
const timersAdded = [];
const logErrors = [];
const soundPlays = [];
const soundPlayer = {
    play_from_file: (file, description) => soundPlays.push({
        path: file && typeof file.get_path === 'function' ? file.get_path() : String(file),
        description,
    }),
    play_from_theme: (name, description) => soundPlays.push({ theme: name, description }),
};
const soupResponses = [];
const soupRequests = [];
const {SholatNextButton: Button, Backoff, I18N} = vm.runInNewContext(
    `${source}\n({SholatNextButton, Backoff, I18N});`,
    {
        PanelMenu: { Button: class { _onDestroy() {} } },
        GObject: { registerClass() {} },
        Extension: class {},
        TextDecoder,
        global: { display: { get_sound_player: () => soundPlayer } },
        Gio: {
            File: {
                new_for_path: path => ({
                    get_path: () => path,
                    query_exists: () => files.has(path),
                }),
            },
            IOErrorEnum: { CANCELLED: 19 },
        },
        Soup: {
            Status: { OK: 200 },
            Message: {
                new: (method, url) => {
                    const response = soupResponses.shift() || { status: 500, body: '' };
                    const msg = {
                        url,
                        _response: response,
                        get_request_headers: () => ({ append() {} }),
                        get_status: () => msg._response.status,
                    };
                    soupRequests.push({ url, msg });
                    return msg;
                },
            },
        },
        Main: { notify: (title, body) => notifications.push(body) },
        Cairo: {
            LineJoin: { ROUND: 0 }, LineCap: { ROUND: 0, BUTT: 0 }, Operator: { CLEAR: 0, OVER: 1 },
            LinearGradient: class {
                constructor(x0, y0, x1, y1) { this.stops = []; }
                addColorStopRGBA(offset, r, g, b, a) { this.stops.push({ offset, r, g, b, a }); }
            },
        },
        Clutter: {
            ActorAlign: { FILL: 0, START: 1, CENTER: 2, END: 3 },
            Orientation: { HORIZONTAL: 0 },
            LayoutManager: class {},
            ActorBox: class {},
        },
        BinLayout: class {},
        GLib: {
            DateTime: { new_now_local: () => now },
            build_filenamev: parts => parts.join('/'),
            get_user_cache_dir: () => '/cache',
            ChecksumType: { SHA256: 0 },
            compute_checksum_for_string: (_, value) => createHash('sha256').update(value).digest('hex'),
            mkdir_with_parents() {},
            FileTest: { EXISTS: 1 },
            file_test: path => { fileTestCalls++; return flags.has(path) || files.has(path); },
            file_read_link: () => '/usr/share/zoneinfo/Asia/Jakarta',
            file_get_contents: path => [files.has(path), Buffer.from(files.get(path) ?? '')],
            file_set_contents: (path, value) => {
                flags.add(path);
                files.set(path, value);
            },
            get_microsecond: () => 0,
            get_monotonic_time: () => 0,
            PRIORITY_DEFAULT: 0,
            SOURCE_CONTINUE: true,
            SOURCE_REMOVE: false,
            idle_add: (prio, cb) => cb(),
            timeout_add: (prio, ms, cb) => {
                const id = nextTimerId++;
                timerSources.set(id, {
                    ms, kind: 'ms',
                    cb: () => {
                        timerSources.delete(id); // GLib: source REMOVE otomatis dilepas
                        return cb();
                    },
                });
                timersAdded.push({ id, ms });
                return id;
            },
            timeout_add_seconds: (prio, sec, cb) => {
                const id = nextTimerId++;
                timerSources.set(id, {
                    ms: sec * 1000, kind: 'sec',
                    cb: () => {
                        timerSources.delete(id); // GLib: source REMOVE otomatis dilepas
                        return cb();
                    },
                });
                timersAdded.push({ id, ms: sec * 1000 });
                return id;
            },
            Source: { remove: id => timerSources.delete(id) },
        },
        logError: (...args) => logErrors.push(args),
    },
);
const button = Object.create(Button.prototype);
button._readConfigFile = () => ({ KOREKSI_SUBUH: 1, CHIME_ENABLED: false });
button._getCacheBase = () => '/cache';
const december = { subuh: '04:35', terbit: '05:54', dzuhur: '12:08', ashar: '15:34', maghrib: '18:16', isya: '19:30' };
const january = { ...december, subuh: '04:36' };
const schedules = new Map([['2026-12-31', december]]);
const requests = [];
button._readTodaySchedule = date => schedules.get(date);
button._readScheduleForDate = date => {
    requests.push(date);
    return schedules.get(date);
};

const fallback = button._getNextPrayerInfo();
assert.equal(requests[0], '2027-01-01');
assert.equal(fallback.nextP.time, '04:36');
assert.equal(fallback.hasTomorrowSubuh, false);

schedules.set('2027-01-01', january);
const evening = button._getNextPrayerInfo();
assert.equal(evening.hasTomorrowSubuh, true);
assert.equal(evening.nextP.time, '04:37');
assert.equal(evening.prayerList[0].time, '04:36');
assert.equal(evening.diffSec, (4 * 60 + 39) * 60);
assert.equal(button._formatCardCountdown(evening), '04:39:00 lagi');
assert.equal(button._formatPanelCountdown(evening.diffSec), '04:39:00');
assert.equal(button._formatPanelCountdown(3600), '01:00:00');
assert.equal(button._formatPanelCountdown(3599), '00:59:59');
assert.equal(button._formatPanelCountdown(601), '00:10:01');
assert.equal(button._formatPanelCountdown(600), '00:10:00');
assert.equal(button._formatPanelCountdown(599), '00:09:59');
assert.equal(button._formatPanelCountdown(0), '00:00:00');
assert.equal(button._isCountdownTicking(evening.diffSec), true);
assert.equal(button._isCountdownTicking(601), true);
assert.equal(button._isCountdownTicking(600), true);
assert.equal(button._isCountdownTicking(1), true);
assert.equal(button._isCountdownTicking(0), false);

// _tick anti-macet: dua tick berturut-turut saat jam sama tidak boleh menampilkan sisa yang sama.
{
    const seen = [];
    const tickButton = Object.create(Button.prototype);
    tickButton._isDestroyed = false;
    tickButton._lastTickPrayerId = null;
    tickButton._displayDiffSec = null;
    tickButton._lastShownDiffSec = null;
    tickButton._lastRawDiffSec = null;
    tickButton._lastTickWallSec = 0;
    tickButton._currentTimerInterval = 1;
    tickButton._timeoutId = 0; // _scheduleTimer di-stub: tanpa timeout nyata
    tickButton._scheduleTimer = () => {};
    tickButton._panelShowDate = false;
    tickButton._panelUrgentPhase = 0;
    let sourceDiff = 3600;
        tickButton._getNextPrayerInfo = () => ({ ...evening, diffSec: sourceDiff, schedule: december, nextP: { ...evening.nextP } });
    tickButton._renderPanelWidget = info => { seen.push(info.diffSec); };
    tickButton._syncOpenPrayerCard = () => {};
    tickButton._checkNotifications = () => {};
    tickButton._tick(); // 3600
    tickButton._tick(); // sumber beku 3600 -> anti-macet 3599
    tickButton._tick(); // sumber beku 3600 -> anti-macet 3598
    assert.deepEqual(seen, [3600, 3599, 3598], `anti-macet harus memajukan detik: ${seen}`);
    sourceDiff = 3597; // sumber kembali bergerak
    tickButton._tick();
    assert.equal(seen[3], 3597);
    sourceDiff = 3590; // lompatan besar dari sumber diikuti apa adanya
    tickButton._tick();
    assert.equal(seen[4], 3590);
}

button.menu = { isOpen: true };
button._cardPrayerInfo = fallback;
const rebuilt = [];
button._buildMenu = info => {
    rebuilt.push(info);
    button._cardPrayerInfo = info;
};
button._syncOpenPrayerCard(evening);
assert.equal(rebuilt[0], evening);

now = clock('2027-01-01T00:00:00');
const midnight = button._getNextPrayerInfo();
assert.equal(midnight.nextP.time, evening.nextP.time);
assert.equal(midnight.diffSec, evening.diffSec - 120);
assert.equal(midnight.isTomorrowSubuh, false);
button._syncOpenPrayerCard(midnight);
assert.equal(rebuilt[1], midnight);

now = clock('2027-01-01T04:26:00');
const nearHour = button._getNextPrayerInfo();
assert.equal(nearHour.diffSec, 660);
assert.equal(button._formatCardCountdown(nearHour), '00:11:00 lagi');
assert.equal(button._formatPanelCountdown(nearHour.diffSec), '00:11:00');

now = clock('2027-01-01T04:27:00');
const urgent = button._getNextPrayerInfo();
assert.equal(urgent.diffSec, 600);
assert.equal(button._formatCardCountdown(urgent), '00:10:00 lagi');
assert.equal(button._formatPanelCountdown(urgent.diffSec), '00:10:00');
assert.equal(button._formatCardCountdown({ ...urgent, diffSec: 599 }), '00:09:59 lagi');
assert.equal(button._formatPanelCountdown(599), '00:09:59');
assert.equal(button._formatPanelCountdown(598), '00:09:58');
assert.equal(button._formatCountdownClock(599), '00:09:59');
assert.equal(button._formatCountdownClock(600), '00:10:00');
assert.equal(button._formatCountdownClock(0), '00:00:00');

// Hemat daya: panel HH:MM tanpa detik, kartu tetap HH:MM:SS.
{
    const tb = Object.create(Button.prototype);
    tb._readConfigFile = () => ({ PANEL_SHOW_SECONDS: false });
    assert.equal(tb._formatPanelCountdown(3600), '01:00');
    assert.equal(tb._formatPanelCountdown(59), '00:00');
    assert.equal(tb._formatPanelCountdown(3661), '01:01');
    tb._readConfigFile = () => ({ PANEL_SHOW_SECONDS: true });
    assert.equal(tb._formatPanelCountdown(3661), '01:01:01');
}
const english = button._getNextPrayerInfo({ LANGUAGE: 'en', KOREKSI_SUBUH: 1 });
const arabic = button._getNextPrayerInfo({ LANGUAGE: 'ar', KOREKSI_SUBUH: 1 });
assert.equal(button._formatCardCountdown(english), 'in 00:10:00');
assert.equal(button._formatCardCountdown(arabic), 'خلال 00:10:00');

// Denyut border 10 menit terakhir: pill dilukis Cairo via St.DrawingArea yang dibuat lazily
// di dalam _panelCountRow. Uji: fase denyut 0..1, visibilitas/pembersihan, dan gambar pill.
function makeAreaStub() {
    return {
        visible: true,
        _rects: [],
        destroy() {},
        get_stage: () => null,
        queue_repaint() {},
        insert_child_at_index() {},
        get_context() {
            const rects = this._rects;
            return {
                newSubPath() {}, arc() {}, closePath() {},
                fill() { rects.push(['fill']); }, stroke() { rects.push(['stroke']); },
                setLineJoin() {}, setLineCap() {}, setLineWidth() {}, setSourceRGBA() {},
                setSource(source) { rects.push(['source', source]); },
                moveTo(x, y) { rects.push(['moveTo', x, y]); },
                lineTo(x, y) { rects.push(['lineTo', x, y]); },
                save() {}, restore() {}, paint() { rects.push(['clear']); }, setOperator() {},
            };
        },
        get_surface_size: () => [100, 22],
    };
}
const urgentLabel = { style_class: 'sholat-panel-countdown-urgent', style: '', visible: true };
const urgentPill = makeAreaStub();
button._panelCountLabel = urgentLabel;
button._panelCountRow = { visible: true };
button._panelDateMode = false;
button._panelPillArea = urgentPill;
const pulses = [];
for (let i = 0; i < 6; i++) {
    button._panelUrgentPhase = i;
    button._applyPanelPill();
    assert.equal(urgentPill.visible, true, 'pill harus tampil saat urgent');
    assert.ok(/padding:\s*1px 9px/.test(urgentLabel.style), `padding pill hilang: ${urgentLabel.style}`);
    assert.ok(/color:\s*#a5d0ff/.test(urgentLabel.style), `warna teks urgent hilang: ${urgentLabel.style}`);
    pulses.push(button._panelPulseT);
}
assert.ok(Math.max(...pulses) - Math.min(...pulses) > 0.5, 'denyut harus berubah seiring tick');
assert.ok(pulses.every(v => v >= 0 && v <= 1), 'fase denyut harus 0..1');
// Lukisan pill: stroke (border) + fill (latar) terpanggil (bukan kosong).
urgentPill._rects.length = 0;
button._drawPanelPill(urgentPill, true);
assert.ok(urgentPill._rects.some(r => r[0] === 'stroke'), 'outline pill harus digambar');
assert.ok(urgentPill._rects.some(r => r[0] === 'fill'), 'latar pill harus digambar');
// Non-urgent (sisa > 10 menit): pill TETAP ada (border tipis redup sebagai pemisah), hanya
// denyut yang berhenti (fase 0). Baris terlihat -> DrawingArea dipertahankan.
{
    const plainLabel = { style_class: 'sholat-panel-countdown', style: 'padding: 1px 9px; color: #a5d0ff; font-weight: 700;', visible: true };
    let destroyed = false;
    const plainPill = makeAreaStub();
    plainPill.destroy = () => { destroyed = true; };
    button._panelCountLabel = plainLabel;
    button._panelCountRow = { visible: true };
    button._panelPillArea = plainPill;
    button._panelDateMode = false;
    button._panelUrgent = false;
    button._panelUrgentPhase = 5;
    button._applyPanelPill();
    assert.equal(destroyed, false, 'pill non-urgent tidak boleh di-destroy');
    assert.equal(button._panelPillArea, plainPill);
    assert.equal(plainPill.visible, true);
    assert.equal(button._panelPulseT, 0, 'fase denyut harus 0 saat non-urgent');
    assert.ok(/padding:\s*1px 9px/.test(plainLabel.style), 'padding tetap agar layout tidak bergeser');
    assert.ok(!/color:/.test(plainLabel.style), 'warna teks normal kembali default');
    // Gambar non-urgent: border tipis redup (stroke), latar redup (fill), tanpa glow terang.
    plainPill._rects.length = 0;
    button._drawPanelPill(plainPill, false);
    assert.ok(plainPill._rects.some(r => r[0] === 'stroke'), 'border redup harus digambar');
    assert.ok(plainPill._rects.some(r => r[0] === 'fill'), 'latar redup harus digambar');
}
// Cahaya berjalan mengitari border pill: kepala cahaya bergerak searah jarum jam,
// ekornya berupa puluhan segmen stroke (glow + inti), dan fase 0.999 kembali ke titik awal.
{
    const pathPoints = area => area._rects
        .filter(r => r[0] === 'moveTo' || r[0] === 'lineTo')
        .map(r => ({ x: r[1], y: r[2] }));
    const headOf = area => {
        const pts = pathPoints(area);
        return pts[pts.length - 1];
    };
    const lPill = makeAreaStub();
    const drawAt = (phase, urgent = false) => {
        button._panelPillLightPhase = phase;
        lPill._rects.length = 0;
        button._drawPanelPill(lPill, urgent);
    };
    drawAt(0);
    const ptsTop = pathPoints(lPill);
    assert.ok(ptsTop.length >= 120, 'jejak cahaya harus halus (32 segmen x glow + inti)');
    assert.ok(lPill._rects.filter(r => r[0] === 'stroke').length >= 20, 'glow + inti digambar per segmen');
    assert.ok(ptsTop.every(p => p.x >= 0 && p.x <= 100 && p.y >= 0 && p.y <= 22), 'jejak harus di dalam pill');
    const head0 = headOf(lPill);
    assert.ok(Math.abs(head0.y - 1) < 0.01 && head0.x > 1 && head0.x < 99, 'fase 0: kepala di sisi atas');
    drawAt(0.25);
    const headQuarter = headOf(lPill);
    assert.ok(headQuarter.x > head0.x + 20 && Math.abs(headQuarter.y - 1) < 0.01, 'fase 0.25: kepala maju di sisi atas');
    drawAt(0.5);
    const headHalf = headOf(lPill);
    assert.ok(headHalf.x > 85 && Math.abs(headHalf.y - 21) < 1.5, 'fase 0.5: kepala sampai sisi kanan-bawah');
    drawAt(0.75);
    const headThreeQuarter = headOf(lPill);
    assert.ok(headThreeQuarter.x < headHalf.x - 20 && Math.abs(headThreeQuarter.y - 21) < 0.01, 'fase 0.75: kepala melintas sisi bawah ke kiri');
    drawAt(0.999);
    const headWrap = headOf(lPill);
    assert.ok(Math.hypot(headWrap.x - head0.x, headWrap.y - head0.y) < 1.5, 'fase akhir kembali mulus ke titik awal');
    drawAt(0.25, true);
    assert.ok(lPill._rects.filter(r => r[0] === 'stroke').length >= 20, 'mode urgent tetap menggambar jejak cahaya');
    button._panelPillLightPhase = 0;
}
// Animasi cahaya: timer 33ms hanya satu, berhenti sendiri bila pill hilang, dan dihentikan
// oleh _applyPanelPill saat mode tanggal/baris tersembunyi.
{
    timerSources.clear();
    const tb = Object.create(Button.prototype);
    tb._isDestroyed = false;
    tb._panelPillLightTimer = null;
    tb._panelPillLightPhase = 0;
    tb._panelUrgent = false;
    tb._panelUrgentPhase = 0;
    const lightPill = makeAreaStub();
    const repaints = [];
    lightPill.queue_repaint = () => repaints.push(tb._panelPillLightPhase);
    tb._panelPillArea = lightPill;
    tb._startPanelPillLight();
    const lightId = tb._panelPillLightTimer;
    assert.ok(lightId && timerSources.has(lightId), 'timer cahaya harus terdaftar');
    assert.equal(timerSources.get(lightId).ms, 33);
    const tickCb = timerSources.get(lightId).cb;
    tickCb();
    assert.ok(tb._panelPillLightPhase > 0 && tb._panelPillLightPhase < 0.01, 'fase cahaya harus maju pelan');
    assert.equal(repaints.length, 1, 'repaint pill dipicu tiap langkah cahaya');
    tb._startPanelPillLight();
    assert.equal(tb._panelPillLightTimer, lightId, 'timer cahaya tidak boleh dobel');
    lightPill.visible = false;
    assert.equal(tickCb(), false, 'callback harus SOURCE_REMOVE bila pill tak terlihat');
    assert.equal(tb._panelPillLightTimer, null);

    // Saat layar terkunci/blank (actor tidak mapped), timer ikut berhenti tanpa repaint.
    lightPill.visible = true;
    lightPill.mapped = false;
    tb._startPanelPillLight();
    const lockedId = tb._panelPillLightTimer;
    assert.ok(lockedId && timerSources.has(lockedId));
    assert.equal(timerSources.get(lockedId).cb(), false, 'callback berhenti bila pill tidak mapped');
    assert.equal(tb._panelPillLightTimer, null);
    lightPill.mapped = undefined;

    // _applyPanelPill: mulai saat pill tampil, berhenti & reset saat mode tanggal.
    timerSources.clear();
    lightPill.visible = true;
    tb._panelCountLabel = { style_class: 'sholat-panel-countdown', style: '', visible: true };
    tb._panelCountRow = { visible: true };
    tb._panelDateMode = false;
    tb._applyPanelPill();
    assert.ok(tb._panelPillLightTimer && timerSources.has(tb._panelPillLightTimer));
    tb._panelDateMode = true;
    tb._applyPanelPill();
    assert.equal(tb._panelPillLightTimer, null);
    assert.equal(tb._panelPillArea, null);
    assert.equal(tb._panelPillLightPhase, 0);
}

// Hemat daya: laju kilau 24/30 fps, clamp nilai, dan mode kilau nonaktif.
{
    timerSources.clear();
    const tb = Object.create(Button.prototype);
    tb._isDestroyed = false;
    tb._panelPillLightTimer = null;
    tb._panelPillLightPhase = 0;
    tb._panelUrgent = false;
    tb._panelPillArea = makeAreaStub();
    tb._readConfigFile = () => ({ PANEL_PILL_GLOW: true, PANEL_GLOW_FPS: 24 });
    tb._startPanelPillLight();
    const id24 = tb._panelPillLightTimer;
    assert.equal(timerSources.get(id24).ms, 42, '24 fps memakai interval ~42 ms');
    timerSources.get(id24).cb();
    assert.ok(Math.abs(tb._panelPillLightPhase - 1 / (8 * 24)) < 1e-9,
        'kecepatan putaran harus sama pada 24 fps');
    tb._stopPanelPillLight();

    tb._readConfigFile = () => ({ PANEL_PILL_GLOW: true, PANEL_GLOW_FPS: 60 });
    tb._startPanelPillLight();
    assert.equal(timerSources.get(tb._panelPillLightTimer).ms, 33, 'nilai fps di atas 30 di-clamp');
    tb._stopPanelPillLight();

    tb._readConfigFile = () => ({ PANEL_PILL_GLOW: false, PANEL_GLOW_FPS: 30 });
    tb._startPanelPillLight();
    assert.equal(tb._panelPillLightTimer, null, 'kilau nonaktif tidak membuat timer');

    // Border pill tetap tampil walau animasi kilau dimatikan.
    tb._panelCountLabel = { style_class: 'sholat-panel-countdown', style: '', visible: true };
    tb._panelCountRow = { visible: true };
    tb._panelDateMode = false;
    tb._panelPillArea = makeAreaStub();
    tb._applyPanelPill();
    assert.equal(tb._panelPillLightTimer, null);
    assert.ok(tb._panelPillArea, 'border pill tetap ada tanpa kilau');
    assert.equal(tb._panelPillArea.visible, true);
}

// Gerak dikurangi (org.gnome.desktop.interface enable-animations=false).
{
    timerSources.clear();
    const tb = Object.create(Button.prototype);
    tb._isDestroyed = false;
    tb._reducedMotion = true;
    tb._panelPillLightTimer = null;
    tb._panelPillLightPhase = 0;
    tb._panelPillArea = makeAreaStub();
    tb._readConfigFile = () => ({ PANEL_PILL_GLOW: true, PANEL_GLOW_FPS: 30 });
    tb._startPanelPillLight();
    assert.equal(tb._panelPillLightTimer, null, 'gerak dikurangi menghentikan kilau');

    // Denyut urgent diganti border statis terang (pulse 0) tanpa timer tambahan.
    tb._panelUrgentPhase = 5;
    tb._panelCountLabel = { style_class: 'sholat-panel-countdown-urgent', style: '', visible: true };
    tb._panelCountRow = { visible: true };
    tb._panelDateMode = false;
    tb._applyPanelPill();
    assert.equal(tb._panelPulseT, 0, 'denyut harus berhenti saat gerak dikurangi');
    assert.ok(tb._panelCountLabel.style.includes('color: #a5d0ff'),
        'border/label urgent tetap tegas tanpa denyut');
}

// Label pembaca layar panel mengikuti isi yang tampil.
{
    const makeLabel = () => ({
        text: '', style_class: '', visible: false,
        set_text(value) { this.text = value; },
    });
    const loc = {
        loading: 'Memuat...',
        dayNames: ['Ahad', 'Senin', 'Selasa', 'Rabu', 'Kamis', "Jum'at", 'Sabtu'],
        gregorianMonths: ['', 'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
            'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'],
        a11y: {
            panel: (name, time, countdown) => `${name} ${time} ${countdown}`.trim(),
            panelDate: (gregorian, hijri) => `${gregorian} ${hijri}`.trim(),
            panelLoading: 'memuat jadwal',
        },
    };
    const makeButton = () => {
        const tb = Object.create(Button.prototype);
        tb._isDestroyed = false;
        tb._readConfigFile = () => ({ PANEL_SHOW_SECONDS: true });
        tb._syncPanelLayout = () => {};
        tb._readHijriDate = () => '';
        tb._applyPanelPill = () => {};
        tb._panelNameLabel = makeLabel();
        tb._panelTimeLabel = makeLabel();
        tb._panelCountLabel = makeLabel();
        tb._panelCountRow = { visible: false };
        tb._panelTextBox = { get_stage: () => null, opacity: 255 };
        tb._ringArea = { get_stage: () => null, queue_repaint() {} };
        tb._panelDateMode = false;
        tb._panelUrgent = false;
        tb._panelPulseT = 0;
        tb._panelUrgentPhase = 0;
        tb._lastPanelModeIsDate = null;
        tb._panelMode = 'full';
        tb._reducedMotion = false;
        tb._highContrast = false;
        return tb;
    };
    const nowStub = { get_day_of_week: () => 1, get_month: () => 12, get_day_of_month: () => 21, get_year: () => 2026 };

    const countdown = makeButton();
    countdown._renderPanelWidget({
        config: { LANGUAGE: 'id', PANEL_MODE: 'full', PANEL_DATE_ROTATION: false },
        loc, schedule: december, now: nowStub,
        nextP: { id: 'maghrib', name: 'Maghrib', time: '18:16' },
        diffSec: 600, progress: 0.5,
    });
    assert.equal(countdown.accessible_name, 'Maghrib 18:16 00:10:00');
    assert.equal(countdown._panelCountLabel.text, '00:10:00');

    // Mode nama + jam tidak menyebut hitung mundur yang disembunyikan.
    countdown._renderPanelWidget({
        config: { LANGUAGE: 'id', PANEL_MODE: 'name-time', PANEL_DATE_ROTATION: false },
        loc, schedule: december, now: nowStub,
        nextP: { id: 'maghrib', name: 'Maghrib', time: '18:16' },
        diffSec: 600, progress: 0.5,
    });
    assert.equal(countdown.accessible_name, 'Maghrib 18:16');
    assert.equal(countdown._panelCountRow.visible, false);

    // Mode nama+jam 30 menit: di atas ambang tidak menyebut/menampilkan hitung mundur.
    countdown._renderPanelWidget({
        config: { LANGUAGE: 'id', PANEL_MODE: 'name-time-30', PANEL_DATE_ROTATION: false },
        loc, schedule: december, now: nowStub,
        nextP: { id: 'maghrib', name: 'Maghrib', time: '18:16' },
        diffSec: 1801, progress: 0.5,
    });
    assert.equal(countdown.accessible_name, 'Maghrib 18:16');
    assert.equal(countdown._panelCountLabel.visible, false);
    assert.equal(countdown._panelCountRow.visible, false);

    // Di bawah ambang (≤30 menit) baris hitung mundur muncul kembali.
    countdown._renderPanelWidget({
        config: { LANGUAGE: 'id', PANEL_MODE: 'name-time-30', PANEL_DATE_ROTATION: false },
        loc, schedule: december, now: nowStub,
        nextP: { id: 'maghrib', name: 'Maghrib', time: '18:16' },
        diffSec: 600, progress: 0.5,
    });
    assert.equal(countdown.accessible_name, 'Maghrib 18:16 00:10:00');
    assert.equal(countdown._panelCountLabel.visible, true);
    assert.equal(countdown._panelCountRow.visible, true);

    // Rotasi tanggal: nama aksesibel memuat tanggal Masehi.
    const dateMode = makeButton();
    dateMode._renderPanelWidget({
        config: { LANGUAGE: 'id', PANEL_MODE: 'full', PANEL_DATE_ROTATION: true },
        loc, schedule: december, now: nowStub,
        nextP: { id: 'maghrib', name: 'Maghrib', time: '18:16' },
        diffSec: 3600, progress: 0.5,
    }, true);
    assert.ok(dateMode.accessible_name.includes('21 Des 2026'));
}

// Kustomisasi tampilan panel: skala font (ring ikut) dan opasitas isi.
{
    const tb = Object.create(Button.prototype);
    tb._panelNameLabel = { style: '' };
    tb._panelTimeLabel = { style: '' };
    tb._panelCountLabel = { style: '' };
    let ringSize = null;
    tb._ringArea = {
        set_size(w, h) { ringSize = [w, h]; },
        get_stage: () => null,
        queue_repaint() {},
    };
    tb._box = { opacity: 255 };
    tb._lastPanelFontScale = null;
    tb._lastPanelOpacity = null;

    tb._applyPanelAppearance({ PANEL_FONT_SCALE: 115, PANEL_OPACITY: 80 });
    assert.equal(tb._panelNameLabel.style, 'font-size: 1.15em;');
    assert.deepEqual(ringSize, [21, 21], 'ring ikut membesar');
    assert.equal(tb._box.opacity, 204);

    // Nilai sama: guard mencegah penulisan style berulang setiap tick.
    tb._panelNameLabel.style = 'sentinel';
    tb._applyPanelAppearance({ PANEL_FONT_SCALE: 115, PANEL_OPACITY: 80 });
    assert.equal(tb._panelNameLabel.style, 'sentinel');

    // Nilai ekstrem di-clamp ke batas schema (85..130, 50..100).
    tb._applyPanelAppearance({ PANEL_FONT_SCALE: 500, PANEL_OPACITY: 5 });
    assert.equal(tb._panelNameLabel.style, 'font-size: 1.30em;');
    assert.equal(tb._box.opacity, 128);
}

// Tunda pengingat: toggle memasang/menghapus snooze dan mengirim konfirmasi.
{
    const tb = Object.create(Button.prototype);
    tb._snoozeUntilMs = 0;
    tb._readConfigFile = () => ({ LANGUAGE: 'id' });
    notifications.length = 0;

    tb._toggleSnooze(30);
    assert.equal(tb._isSnoozed(), true);
    assert.equal(notifications.length, 1);
    assert.ok(notifications[0].includes('30'));

    tb._toggleSnooze(30);
    assert.equal(tb._isSnoozed(), false);
    assert.equal(notifications.length, 2);
    notifications.length = 0;
}

// Saat snooze aktif, pemeriksaan notifikasi berhenti sebelum menyentuh cache.
{
    const tb = Object.create(Button.prototype);
    tb._snoozeUntilMs = Date.now() + 60000;
    tb._getCacheBase = () => { throw new Error('cache tidak boleh diakses saat snooze'); };
    assert.doesNotThrow(() => tb._checkNotifications({ schedule: {} }));
}

// Mode tanggal/hijriah: baris terlihat tetapi pill tidak digambar (di-destroy).
{
    let destroyed = false;
    const dPill = makeAreaStub();
    dPill.destroy = () => { destroyed = true; };
    button._panelCountLabel = { style_class: 'sholat-panel-hijri', style: '', visible: true };
    button._panelCountRow = { visible: true };
    button._panelPillArea = dPill;
    button._panelDateMode = true;
    button._applyPanelPill();
    assert.equal(destroyed, true, 'pill harus dihapus saat mode tanggal');
    assert.equal(button._panelPillArea, null);
}
// Baris tersembunyi (loading): pill di-destroy.
{
    let destroyed = false;
    const hPill = makeAreaStub();
    hPill.destroy = () => { destroyed = true; };
    button._panelCountLabel = { style_class: 'sholat-panel-countdown', style: '', visible: false };
    button._panelCountRow = { visible: false };
    button._panelPillArea = hPill;
    button._panelDateMode = false;
    button._applyPanelPill();
    assert.equal(destroyed, true, 'pill harus dihapus saat baris tersembunyi');
}

now = clock('2027-01-01T04:37:00');
const sunrise = button._getNextPrayerInfo();
assert.equal(sunrise.nextP.id, 'terbit');
assert.equal(sunrise.prayerList[0].time, '04:37');

now = clock('2026-12-31T23:58:00');
schedules.set('2026-12-31', { ...december, subuh: '00:03' });
schedules.delete('2027-01-01');
button._checkNotifications(button._getNextPrayerInfo());
assert.equal(notifications.length, 0);
schedules.set('2027-01-01', { ...january, subuh: '00:06' });
button._checkNotifications(button._getNextPrayerInfo());
assert.equal(notifications.length, 1);
assert.match(notifications[0], /00:07/);
now = clock('2027-01-01T00:00:00');
button._checkNotifications(button._getNextPrayerInfo());
assert.equal(notifications.length, 1);

// Di luar jendela 10 menit sebelum / 20 menit sesudah sholat, tidak ada stat file notifikasi.
{
    const quietNow = clock('2026-12-31T10:00:00');
    const quietInfo = {
        config: { NOTIF_ENABLED: true, CHIME_ENABLED: false },
        loc: { notif: { preTitle: '', preBody: () => '', exactTitle: '', exactBody: () => '' } },
        schedule: december,
        now: quietNow,
        prayerList: [
            { id: 'subuh', isFardhu: true, time: '04:35', minutes: 4 * 60 + 35 },
            { id: 'dzuhur', isFardhu: true, time: '12:08', minutes: 12 * 60 + 8 },
            { id: 'ashar', isFardhu: true, time: '15:34', minutes: 15 * 60 + 34 },
            { id: 'maghrib', isFardhu: true, time: '18:16', minutes: 18 * 60 + 16 },
            { id: 'isya', isFardhu: true, time: '19:30', minutes: 19 * 60 + 30 },
        ],
        nextP: { id: 'dzuhur', name: 'Dzuhur', time: '12:08' },
        diffSec: 7680,
        hasTomorrowSubuh: false,
    };
    const before = fileTestCalls;
    button._checkNotifications(quietInfo);
    assert.equal(fileTestCalls - before, 0, 'di luar jendela notifikasi tidak boleh stat file');
}

// Pengingat sebelum adzan mengikuti NOTIF_PRE_MINUTES; 0 menonaktifkan pengingat.
{
    const tb = Object.create(Button.prototype);
    tb._getCacheBase = () => '/cache';
    tb._notifDayKey = null;
    tb._notifDone = new Set();
    tb._snoozeUntilMs = 0;
    tb._notifSettings = null;
    const at = clock('2026-11-11T04:20:00');
    const makeInfo = (date, pre) => ({
        config: { NOTIF_ENABLED: true, CHIME_ENABLED: false, NOTIF_PRE_MINUTES: pre },
        loc: { notif: {
            preTitle: 'pre', preBody: (name, time, m) => `${m} menit ${name} ${time}`,
            exactTitle: 'exact', exactBody: () => '',
        } },
        schedule: december,
        now: date,
        prayerList: [{ id: 'subuh', isFardhu: true, time: '04:35', minutes: 4 * 60 + 35 }],
        nextP: { id: 'subuh', name: 'Subuh', time: '04:35' },
        diffSec: 900,
        hasTomorrowSubuh: false,
    });

    const before = notifications.length;
    tb._checkNotifications(makeInfo(at, 10));
    assert.equal(notifications.length, before, '15 menit lagi belum masuk jendela 10 menit');
    tb._checkNotifications(makeInfo(at, 15));
    assert.equal(notifications.length, before + 1, 'jendela 15 menit memicu pengingat');
    assert.ok(notifications[notifications.length - 1].includes('15'));

    // Nonaktif: tidak ada pengingat meski berada 15 menit sebelum adzan.
    const offAt = clock('2026-11-12T04:20:00');
    tb._checkNotifications(makeInfo(offAt, 0));
    assert.equal(notifications.length, before + 1, 'pre-minutes 0 tidak mengirim pengingat');

    // Jangan Ganggu: notifikasi ditahan dan flag tidak ditulis.
    const dndAt = clock('2026-11-13T04:20:00');
    tb._notifSettings = { get_boolean: () => false };
    tb._checkNotifications(makeInfo(dndAt, 15));
    assert.equal(notifications.length, before + 1, 'DND menahan notifikasi');
    assert.equal(flags.has('/cache/notified/2026-11-13-subuh-15min'), false,
        'flag tidak ditulis saat DND agar pengingat bisa muncul setelahnya');

    // DND dimatikan: pengingat yang tertunda masih bisa muncul dalam jendela.
    tb._notifSettings = { get_boolean: () => true };
    tb._checkNotifications(makeInfo(dndAt, 15));
    assert.equal(notifications.length, before + 2, 'notifikasi muncul setelah DND mati');
    assert.equal(flags.has('/cache/notified/2026-11-13-subuh-15min'), true);

    assert.equal(tb._getNotifPreMinutes({ NOTIF_PRE_MINUTES: 99 }), 30);
    assert.equal(tb._getNotifPreMinutes({}), 10);
    assert.equal(tb._getSnoozeMinutes({ NOTIF_SNOOZE_MINUTES: 1 }), 5);
    assert.equal(tb._getSnoozeMinutes({}), 30);
    tb._notifSettings = null;
}

// Suara adhan kustom dipakai bila berkas ada; fallback ke nada tema bila tidak.
{
    const tb = Object.create(Button.prototype);
    tb._isDestroyed = false;
    tb._extension = {
        dir: { get_child: () => ({ get_child: () => ({ query_exists: () => false }) }) },
    };
    tb._cancellable = null;
    tb._readConfigFile = () => ({ ADHAN_FILE: '/sounds/adhan.ogg' });

    files.set('/sounds/adhan.ogg', 'audio');
    soundPlays.length = 0;
    tb._playChime();
    assert.equal(soundPlays.length, 1);
    assert.equal(soundPlays[0].path, '/sounds/adhan.ogg');
    assert.match(soundPlays[0].description, /Sholat Next/);

    files.delete('/sounds/adhan.ogg');
    soundPlays.length = 0;
    tb._playChime();
    assert.equal(soundPlays.length, 1);
    assert.equal(soundPlays[0].theme, 'complete');
}

// Lokasi tersimpan: simpan aktif tanpa duplikasi, terapkan patch, dan hormati batas.
{
    const writes = [];
    const tb = Object.create(Button.prototype);
    tb._settings = {
        set_string: (key, value) => writes.push({key, value}),
        set_double: (key, value) => writes.push({key, value}),
    };
    tb._isDestroyed = false;
    tb._update = () => {};
    tb._buildMenu = () => {};
    tb._applyingLocation = false;

    const config = {
        LOCATION_MODE: 'city', CITY_ID: '0606', CITY_NAME: 'KAB. SAROLANGUN',
        COUNTRY: 'ID', COUNTRY_NAME: 'Indonesia', SAVED_LOCATIONS: '[]',
    };
    const first = tb._saveCurrentLocation(config);
    assert.equal(first.updated, false);
    assert.equal(first.full, false);
    assert.equal(writes.length, 1);
    assert.equal(writes[0].key, 'saved-locations');
    const savedList = JSON.parse(writes[0].value);
    assert.equal(savedList.length, 1);
    assert.equal(savedList[0].label, 'KAB. SAROLANGUN');
    assert.ok(savedList[0].timezone.length > 0);

    // Simpan lagi: lokasi yang sama diperbarui, bukan diduplikasi.
    config.SAVED_LOCATIONS = writes[0].value;
    const second = tb._saveCurrentLocation(config);
    assert.equal(second.updated, true);
    assert.equal(JSON.parse(writes[1].value).length, 1);

    // Batas tercapai: tidak menulis daftar baru.
    const fullConfig = {
        ...config,
        SAVED_LOCATIONS: JSON.stringify(Array.from({ length: 12 }, (_, i) => ({
            id: `x${i}`, label: `X${i}`, mode: 'coords', lat: i, lon: i,
        }))),
    };
    const full = tb._saveCurrentLocation(fullConfig);
    assert.equal(full.full, true);
    assert.equal(writes.length, 2);
}

// Menerapkan lokasi tersimpan menulis semua kunci patch lalu memperbarui sekali.
{
    const writes = [];
    const tb = Object.create(Button.prototype);
    tb._settings = {
        set_string: (key, value) => writes.push([key, value]),
        set_double: (key, value) => writes.push([key, value]),
    };
    tb._isDestroyed = false;
    tb._configCache = {};
    tb.updated = 0;
    tb.built = 0;
    tb._update = () => { tb.updated++; };
    tb._buildMenu = () => { tb.built++; };

    assert.equal(tb._applySavedLocation({
        id: 'rumah', label: 'Rumah', mode: 'coords', lat: -6.2, lon: 106.8,
    }), true);
    const patch = Object.fromEntries(writes);
    assert.equal(patch['location-mode'], 'coords');
    assert.equal(patch.latitude, -6.2);
    assert.equal(patch.longitude, 106.8);
    assert.equal(tb.updated, 1);
    assert.equal(tb.built, 1);
    assert.equal(tb._configCache, null);
    assert.equal(tb._applyingLocation, false);
}

// Perubahan zona waktu: cocokkan lokasi tersimpan, beri tahu, atau beralih otomatis.
{
    const london = {
        id: 'london', label: 'London', mode: 'city', cityId: '', cityName: 'London',
        country: 'GB', countryName: 'United Kingdom', timezone: 'Europe/London',
    };
    const config = {
        LOCATION_MODE: 'city', CITY_ID: '0606', CITY_NAME: 'Jakarta',
        COUNTRY: 'ID', COUNTRY_NAME: 'Indonesia',
        SAVED_LOCATIONS: JSON.stringify([london]),
        AUTO_SWITCH_TIMEZONE: false,
    };

    const tb = Object.create(Button.prototype);
    tb._isDestroyed = false;
    tb._notifSettings = null;
    tb._lastTimezoneNotice = null;
    tb.applied = 0;
    tb._applySavedLocation = () => { tb.applied++; return true; };
    assert.equal(tb._readSystemTimezone(), 'Asia/Jakarta');

    notifications.length = 0;
    const match = tb._handleTimezoneChange('Europe/London', config);
    assert.equal(match.id, 'london');
    assert.equal(tb.applied, 0, 'auto-switch mati: lokasi tidak diganti');
    assert.equal(notifications.length, 1);
    assert.ok(notifications[0].includes('Europe/London'));

    // Peringatan yang sama tidak diulang untuk zona waktu yang sama.
    tb._handleTimezoneChange('Europe/London', config);
    assert.equal(notifications.length, 1);

    // Zona waktu baru tanpa lokasi tersimpan yang cocok: tetap beri tahu sekali.
    tb._lastTimezoneNotice = null;
    notifications.length = 0;
    assert.equal(tb._handleTimezoneChange('America/New_York', config), null);
    assert.equal(notifications.length, 1);
    assert.ok(notifications[0].includes('America/New_York'));
    tb._handleTimezoneChange('America/New_York', config);
    assert.equal(notifications.length, 1);

    // Zona waktu cocok dengan lokasi yang sedang aktif: tidak ada aksi.
    tb._lastTimezoneNotice = null;
    notifications.length = 0;
    const activeConfig = {
        ...config,
        SAVED_LOCATIONS: JSON.stringify([{
            ...london, id: 'jkt', label: 'Jakarta', cityId: '0606',
            cityName: 'Jakarta', country: 'ID', timezone: 'Asia/Jakarta',
        }]),
    };
    assert.equal(tb._handleTimezoneChange('Asia/Jakarta', activeConfig), null);
    assert.equal(notifications.length, 0);

    // Auto-switch aktif: lokasi diterapkan lewat idle dan pengguna diberi tahu.
    const auto = Object.create(Button.prototype);
    auto._isDestroyed = false;
    auto._notifSettings = null;
    auto.applied = [];
    auto._applySavedLocation = entry => { auto.applied.push(entry); return true; };
    notifications.length = 0;
    const autoMatch = auto._handleTimezoneChange('Europe/London', {
        ...config, AUTO_SWITCH_TIMEZONE: true,
    });
    assert.equal(autoMatch.id, 'london');
    assert.equal(auto.applied.length, 1);
    assert.equal(auto.applied[0].id, 'london');
    assert.equal(notifications.length, 1);

    // Dua kandidat dalam zona waktu yang sama: jangan menebak lokasi.
    auto.applied = [];
    notifications.length = 0;
    const ambiguous = {
        ...config,
        AUTO_SWITCH_TIMEZONE: true,
        SAVED_LOCATIONS: JSON.stringify([
            london,
            {...london, id: 'london2', label: 'London 2'},
        ]),
    };
    assert.equal(auto._handleTimezoneChange('Europe/London', ambiguous), null);
    assert.equal(auto.applied.length, 0);
    assert.equal(notifications.length, 0);
}

// Retry dengan backoff: 503 diulang setelah jeda, 404 tidak diulang, URL gagal ditahan.
{
    const tb = Object.create(Button.prototype);
    tb._isDestroyed = false;
    tb._httpSession = {
        send_and_read_async: (msg, prio, cancellable, cb) => {
            cb({
                send_and_read_finish: () => ({
                    get_data: () => Buffer.from(msg._response.body || ''),
                }),
            }, {});
        },
    };
    tb._cancellable = {};
    tb._httpBackoff = new Backoff();
    tb._httpRetryTimers = new Set();
    tb._networkOffline = false;
    tb._buildMenu = () => {};
    tb._update = () => {};
    timerSources.clear();
    timersAdded.length = 0;
    soupRequests.length = 0;
    soupResponses.length = 0;

    soupResponses.push({ status: 503, body: '' });
    soupResponses.push({ status: 200, body: JSON.stringify({ ok: true }) });
    let successValue = null;
    let errors = 0;
    tb._httpGetJson('https://example.test/data',
        parsed => { successValue = parsed; },
        () => { errors++; });
    assert.equal(soupRequests.length, 1);
    assert.equal(successValue, null);
    const retryTimer = timersAdded.find(t => t.ms === 2000);
    assert.ok(retryTimer, 'retry pertama dijadwalkan 2 detik');
    timerSources.get(retryTimer.id).cb();
    assert.equal(soupRequests.length, 2);
    assert.equal(successValue.ok, true);
    assert.equal(errors, 0);
    assert.equal(tb._networkOffline, false);

    // 404 tidak diulang dan menandai offline.
    soupResponses.push({ status: 404, body: '' });
    errors = 0;
    tb._httpGetJson('https://example.test/missing',
        () => { throw new Error('tidak boleh sukses'); },
        () => { errors++; });
    assert.equal(soupRequests.length, 3);
    assert.equal(errors, 1);
    assert.equal(tb._networkOffline, true);
    assert.equal(timersAdded.filter(t => t.ms === 2000).length, 1,
        '404 tidak boleh menjadwalkan retry');

    // URL yang ditahan backoff tidak menyentuh jaringan lagi.
    tb._httpGetJson('https://example.test/missing', () => {}, () => { errors++; });
    assert.equal(soupRequests.length, 3);
    assert.equal(errors, 2);

    // Sukses berikutnya membersihkan status offline.
    soupResponses.push({ status: 200, body: '{}' });
    tb._httpGetJson('https://example.test/other', () => {}, () => { throw new Error('gagal'); });
    assert.equal(tb._networkOffline, false);

    // 500 diulang hingga batas percobaan (2s lalu 4s) sebelum gagal final.
    timerSources.clear();
    timersAdded.length = 0;
    soupRequests.length = 0;
    tb._httpBackoff.clear();
    let finalErrors = 0;
    soupResponses.push({ status: 500, body: '' });
    soupResponses.push({ status: 500, body: '' });
    soupResponses.push({ status: 500, body: '' });
    tb._httpGetJson('https://example.test/down', () => {}, () => { finalErrors++; });
    assert.equal(soupRequests.length, 1);
    let t = timersAdded.find(x => x.ms === 2000);
    timerSources.get(t.id).cb();
    assert.equal(soupRequests.length, 2);
    t = timersAdded.find(x => x.ms === 4000);
    timerSources.get(t.id).cb();
    assert.equal(soupRequests.length, 3);
    assert.equal(finalErrors, 1);
    assert.equal(tb._networkOffline, true);
    soupResponses.length = 0;
}

// Status offline dan tombol coba lagi.
{
    const tb = Object.create(Button.prototype);
    tb._isDestroyed = false;
    tb._networkOffline = false;
    tb._httpBackoff = new Backoff();
    tb.built = 0;
    tb.updated = 0;
    tb._buildMenu = () => { tb.built++; };
    tb._update = () => { tb.updated++; };

    tb._markNetworkFailure(new Error('putus'));
    assert.equal(tb._networkOffline, true);
    assert.equal(tb.built, 1);
    tb._markNetworkFailure(new Error('masih putus'));
    assert.equal(tb.built, 1, 'rebuild hanya saat transisi ke offline');
    tb._markNetworkSuccess();
    assert.equal(tb._networkOffline, false);
    assert.equal(tb.updated, 1);
    assert.equal(tb.built, 2);

    tb._httpBackoff.failure('https://example.test/down', Date.now());
    tb._retryNow();
    assert.equal(tb._httpBackoff.size, 0, 'coba lagi membersihkan backoff');
    assert.equal(tb.updated, 2);
    assert.equal(tb.built, 3);
}

// Cuaca cache tetap tampil saat fetch gagal (6-24 jam) dengan penanda stale.
{
    const tb = Object.create(Button.prototype);
    tb._getCacheBase = () => '/cache';
    let fetchCalls = 0;
    tb._fetchWeatherAsync = () => { fetchCalls++; };
    const cfg = {
        LOCATION_MODE: 'city', CITY_ID: '1301', CITY_NAME: 'Bandung',
        COUNTRY: 'ID', COUNTRY_NAME: 'Indonesia', WEATHER_ENABLED: true, LANGUAGE: 'id',
    };
    const key = tb._getQiblaFileKey(cfg);
    const path = `/cache/weather-${key}.json`;
    const nowEpoch = Math.floor(Date.now() / 1000);
    const write = age => files.set(path, JSON.stringify({
        fetchedAt: nowEpoch - age, source: 'BMKG', temp: 27, humidity: 80,
        bmkgCode: 1, slotTimeStr: '10:00', adm4: '32.01.01.1001', isManual: false,
    }));
    const now = clock('2026-12-31T10:00:00');

    write(3000);
    const fresh = tb._getWeatherInfo(cfg, {}, now);
    assert.ok(fresh);
    assert.equal(fresh.stale, false);
    write(30000);
    const stale = tb._getWeatherInfo(cfg, {}, now);
    assert.ok(stale, 'cuaca cache 6-24 jam masih ditampilkan');
    assert.equal(stale.stale, true);
    assert.equal(stale.temp, 27);
    write(90000);
    assert.equal(tb._getWeatherInfo(cfg, {}, now), null, 'cache lebih dari 24 jam dibuang');
    assert.ok(fetchCalls >= 2);
    files.delete(path);
}

// Imsak: pakai data harian, lalu month.json, lalu fallback subuh - 10 menit.
{
    const tb = Object.create(Button.prototype);
    tb._getCacheBase = () => '/cache';
    const cfg = {
        LOCATION_MODE: 'city', CITY_ID: '1301', CITY_NAME: 'Jakarta',
        COUNTRY: 'ID', COUNTRY_NAME: 'Indonesia',
    };
    assert.equal(tb._getImsakTime({ imsak: '03:50', subuh: '04:05' }, cfg), '03:50');
    assert.equal(tb._getImsakTime({ subuh: '04:05' }, cfg), '03:55');
    assert.equal(tb._getImsakTime(null, cfg), '--:--');

    const ym = '2026-12';
    const monthPath = `${tb._getScheduleCacheBase(cfg)}/${ym}/month.json`;
    files.set(monthPath, JSON.stringify({
        status: true,
        data: { id: 1301, jadwal: [{ date: '2026-12-31', imsak: '03:45', subuh: '04:05' }] },
    }));
    assert.equal(tb._getImsakTime({ subuh: '04:05' }, cfg, '2026-12-31'), '03:45');
    files.delete(monthPath);

    const list = tb._buildFullDayList(
        { KOREKSI_SUBUH: 0, KOREKSI_TERBIT: 0, KOREKSI_DZUHUR: 0, KOREKSI_ASHAR: 0, KOREKSI_MAGHRIB: 0, KOREKSI_ISYA: 0, KOREKSI_DHUHA: 0 },
        december,
        I18N.id,
        clock('2026-12-31T10:00:00')
    );
    assert.equal(list[0].id, 'imsak');
    assert.equal(list[0].name, 'Imsak');
    assert.equal(list.length, 8);
    assert.equal(list[1].id, 'subuh');
}

// Cache config di memori: panggilan berulang tidak membaca GSettings; invalidasi membaca ulang.
{
    let settingReads = 0;
    const fakeSettings = {
        get_string: () => { settingReads++; return 'id'; },
        get_int: () => { settingReads++; return 0; },
        get_boolean: () => { settingReads++; return true; },
        get_double: () => { settingReads++; return 0; },
    };
    const tb = Object.create(Button.prototype);
    tb._settings = fakeSettings;
    tb._configCache = null;
    const firstCfg = tb._readConfigFile();
    const readsAfterFirst = settingReads;
    assert.ok(readsAfterFirst > 20, 'pembacaan pertama harus mengambil semua setting');
    const secondCfg = tb._readConfigFile();
    assert.equal(settingReads, readsAfterFirst, 'panggilan kedua harus dari cache');
    assert.equal(secondCfg, firstCfg);
    tb._configCache = null; // simulasi invalidasi saat setting berubah
    tb._readConfigFile();
    assert.equal(settingReads, readsAfterFirst * 2, 'setelah invalidasi harus membaca ulang');
}

// Cache jadwal hari ini: tick berulang tidak membaca file JSON lagi; cache bisa dikosongkan.
{
    const tb = Object.create(Button.prototype);
    tb._getCacheBase = () => '/cache-test';
    tb._todayScheduleCache = new Map();
    const cfg = { LOCATION_MODE: 'city', COUNTRY: 'XX', CITY_NAME: 'Test' };
    const ymd = '2026-12-31';
    const cachePath = `${tb._getScheduleCacheBase(cfg)}/2026-12/${ymd}.json`;
    files.set(cachePath, JSON.stringify({ subuh: '04:35' }));
    const first = tb._readTodaySchedule(ymd, cfg);
    assert.equal(first.subuh, '04:35');
    files.set(cachePath, JSON.stringify({ subuh: '05:00' }));
    const cached = tb._readTodaySchedule(ymd, cfg);
    assert.equal(cached.subuh, '04:35', 'panggilan kedua harus memakai cache memori');
    tb._todayScheduleCache.clear();
    const refreshed = tb._readTodaySchedule(ymd, cfg);
    assert.equal(refreshed.subuh, '05:00', 'setelah cache dibersihkan harus membaca file baru');
    files.delete(cachePath);
}

const cache = Object.create(Button.prototype);
cache._getCacheBase = () => '/cache';
const sarolangun = { CITY_ID: '0606' };
const jakarta = { CITY_ID: '1301' };
const date = '2026-12-31';
const monthResponse = (id, schedule) => ({ status: true, data: { id, jadwal: [{ ...schedule, date }] } });
files.set('/cache/2026-12/month.json', JSON.stringify(monthResponse(606, december)));
files.set(`/cache/2026-12/${date}.json`, JSON.stringify(december));
assert.equal(cache._readTodaySchedule(date, sarolangun).subuh, '04:35');
assert.equal(cache._readTodaySchedule(date, jakarta), null);

let config = sarolangun;
const downloads = [];
cache._readConfigFile = () => config;
cache._httpGetJson = (url, success, error) => downloads.push({ url, success, error });
cache._update = () => {};
cache._fetchMonthScheduleAsync(2026, 12, sarolangun);
config = jakarta;
cache._fetchMonthScheduleAsync(2026, 12, jakarta);
const jakartaResponse = monthResponse(1301, january);
const sarolangunResponse = monthResponse(606, december);
downloads[0].success(sarolangunResponse, JSON.stringify(sarolangunResponse));
cache._fetchMonthScheduleAsync(2026, 12, jakarta);
assert.equal(downloads.length, 2);
assert.equal(files.has(`${cache._getScheduleCacheBase(sarolangun)}/2026-12/month.json`), false);
downloads[1].success(jakartaResponse, JSON.stringify(jakartaResponse));
assert.equal(cache._readTodaySchedule(date, jakarta).subuh, '04:36');
assert.equal(cache._readTodaySchedule(date, sarolangun).subuh, '04:35');

const coordinates = { LOCATION_MODE: 'coords', LATITUDE: -2.3, LONGITUDE: 102.7, CALC_METHOD: 20 };
assert.notEqual(cache._getScheduleCacheBase(coordinates), cache._getScheduleCacheBase({ ...coordinates, ASR_SCHOOL: 1 }));
assert.notEqual(cache._getScheduleCacheBase(coordinates), cache._getScheduleCacheBase({ ...coordinates, CALC_METHOD: 4 }));
assert.equal(cache._getScheduleCacheBase(coordinates), cache._getScheduleCacheBase({ ...coordinates, LANGUAGE: 'id' }));

// MyQuran gagal -> fallback Aladhan (metode 20) tetap mengisi cache harian & hijri.
{
    const tb = Object.create(Button.prototype);
    tb._getCacheBase = () => '/cache';
    tb._isDestroyed = false;
    tb._fetchingMonths = new Set();
    tb._todayScheduleCache = new Map();
    tb._update = () => {};
    const indoCfg = {
        LOCATION_MODE: 'city', CITY_ID: '9999', CITY_NAME: 'KOTA BANDUNG',
        COUNTRY: 'ID', COUNTRY_NAME: 'Indonesia', CALC_METHOD: 20,
    };
    tb._readConfigFile = () => indoCfg;
    const calls = [];
    tb._httpGetJson = (url, success, error) => calls.push({ url, success, error });

    tb._fetchMonthScheduleAsync(2026, 12, indoCfg);
    assert.equal(calls.length, 1);
    assert.ok(calls[0].url.includes('api.myquran.com'));
    calls[0].error(new Error('HTTP 503'));

    assert.equal(calls.length, 2, 'MyQuran gagal harus mencoba Aladhan');
    assert.ok(calls[1].url.includes('api.aladhan.com/v1/calendarByCity/2026/12'));
    assert.ok(calls[1].url.includes('method=20'));
    assert.ok(calls[1].url.includes('country=Indonesia'));
    assert.ok(calls[1].url.includes('city=BANDUNG'));

    const aladhan = {
        code: 200,
        data: [{
            timings: {
                Fajr: '04:35', Sunrise: '05:54', Dhuhr: '12:08',
                Asr: '15:34', Maghrib: '18:16', Isha: '19:30',
            },
            date: {
                gregorian: { date: '31-12-2026' },
                hijri: { year: '1448', month: { number: 7, en: 'Rajab' }, day: '22' },
            },
            meta: { latitude: -6.9, longitude: 107.6 },
        }],
    };
    calls[1].success(aladhan, JSON.stringify(aladhan));

    const day = tb._readTodaySchedule('2026-12-31', indoCfg);
    assert.ok(day, 'jadwal fallback harus tersimpan');
    assert.equal(day.subuh, '04:35');
    assert.equal(day.maghrib, '18:16');
    const base = tb._getScheduleCacheBase(indoCfg);
    assert.ok(files.has(`${base}/hijri/2026-12-31-0.json`),
        'hijri dari Aladhan ikut tersimpan');
    assert.equal(tb._fetchingMonths.has(`${base}/2026-12`), false);

    // Non-Indonesia tidak memicu fallback MyQuran (sumbernya memang Aladhan).
    const coordsCfg = {
        LOCATION_MODE: 'coords', LATITUDE: -2.3, LONGITUDE: 102.7,
        CALC_METHOD: 20, COUNTRY: 'ID',
    };
    tb._readConfigFile = () => coordsCfg;
    const calls2 = [];
    tb._httpGetJson = (url, success, error) => calls2.push({ url, success, error });
    tb._fetchMonthScheduleAsync(2026, 12, coordsCfg);
    assert.equal(calls2.length, 1);
    assert.ok(calls2[0].url.includes('api.aladhan.com/v1/calendar/2026/12'));
    calls2[0].error(new Error('HTTP 503'));
    assert.equal(calls2.length, 1, 'kegagalan Aladhan tidak memicu fallback tambahan');

    // Bila koordinat cache tersedia, fallback memakai calendar berbasis koordinat.
    const tb2 = Object.create(Button.prototype);
    tb2._getCacheBase = () => '/cache';
    tb2._isDestroyed = false;
    tb2._fetchingMonths = new Set();
    tb2._todayScheduleCache = new Map();
    tb2._update = () => {};
    const cfg2 = {
        LOCATION_MODE: 'city', CITY_ID: '9998', CITY_NAME: 'KOTA BOGOR',
        COUNTRY: 'ID', COUNTRY_NAME: 'Indonesia', CALC_METHOD: 20,
    };
    tb2._readConfigFile = () => cfg2;
    const calls3 = [];
    tb2._httpGetJson = (url, success, error) => calls3.push({ url, success, error });
    const qkey = tb2._getQiblaFileKey(cfg2);
    files.set(`/cache/qibla-${qkey}.json`, JSON.stringify({ lat: -6.6, lon: 106.8 }));
    tb2._fetchMonthScheduleAsync(2026, 12, cfg2);
    calls3[0].error(new Error('HTTP 503'));
    assert.equal(calls3.length, 2);
    assert.ok(calls3[1].url.includes('api.aladhan.com/v1/calendar/2026/12'));
    assert.ok(calls3[1].url.includes('latitude=-6.6'));
    assert.ok(calls3[1].url.includes('method=20'));
    files.delete(`/cache/qibla-${qkey}.json`);
}

// Kompas Qibla: jarum bergoyang kanan-kiri lalu tepat kembali ke azimut Ka'bah
assert.equal(button._getQiblaWobbleOffset(0), 0);
assert.ok(button._getQiblaWobbleOffset(0.1) > 0);
assert.ok(button._getQiblaWobbleOffset(0.4) < 0);
assert.ok(button._getQiblaWobbleOffset(0.67) > 0);
assert.equal(button._getQiblaWobbleOffset(1), 0);
for (let i = 0; i <= 100; i++) {
    assert.ok(Math.abs(button._getQiblaWobbleOffset(i / 100)) < 28);
}


// Timer 1 detik: _scheduleTimer(1) self-reschedule setelah tiap tick dan tidak digandakan bila
// dipanggil ulang sebelum tick (token membatalkan source lama).
{
    const tb = Object.create(Button.prototype);
    tb._isDestroyed = false;
    tb._currentTimerInterval = 30;
    tb._timerToken = 0;
    tb._timeoutId = null;
    tb._tick = () => { tb._ticks = (tb._ticks || 0) + 1; };
    timerSources.clear();
    timersAdded.length = 0;

    tb._scheduleTimer(1);
    const firstId = tb._timeoutId;
    assert.ok(timerSources.has(firstId), 'timer 1s harus terdaftar');
    assert.equal(tb._currentTimerInterval, 1);
    // Panggil ulang sebelum tick -> source lama dibatalkan (token berubah).
    tb._scheduleTimer(1);
    const secondId = tb._timeoutId;
    assert.notEqual(secondId, firstId);
    assert.ok(!timerSources.has(firstId), 'timer lama harus dibatalkan');
    // Source aktif: _tick dipanggil lalu self-reschedule ke timer baru.
    timerSources.get(secondId).cb();
    assert.equal(tb._ticks || 0, 1, 'tick harus terpanggil sekali dari source aktif');
    const thirdId = tb._timeoutId;
    assert.ok(thirdId && thirdId !== secondId, 'timer 1s harus reschedule otomatis');
    assert.ok(timerSources.has(thirdId), 'timer baru terdaftar di GLib');
    assert.ok(!timerSources.has(secondId), 'source yang sudah jalan dilepas dari GLib');
    // Simulasi _tick melempar exception -> rantai tetap dijadwalkan ulang.
    tb._tick = () => { throw new Error('boom'); };
    timerSources.get(thirdId).cb();
    assert.equal(logErrors.length, 1, 'error _tick harus ditangkap dan dicatat');
    const fourthId = tb._timeoutId;
    assert.ok(fourthId && timerSources.has(fourthId), 'timer harus tetap berjalan setelah error');
    // Transisi ke interval 30s membatalkan timer 1s.
    tb._scheduleTimer(30);
    assert.equal(tb._currentTimerInterval, 30);
    assert.ok(!timerSources.has(fourthId), 'timer 1s lama harus dibatalkan saat ganti ke 30s');
    assert.ok(timerSources.has(tb._timeoutId));
}

// Timer non-1s (10/30 dtk) berantai sebagai one-shot: setelah _tick, callback memasang timer
// berikutnya dengan interval yang sama.
{
    const tb = Object.create(Button.prototype);
    tb._isDestroyed = false;
    tb._currentTimerInterval = 30;
    tb._timerToken = 0;
    tb._timeoutId = null;
    tb._tick = () => { tb._ticks = (tb._ticks || 0) + 1; };
    timerSources.clear();
    tb._scheduleTimer(30);
    const id1 = tb._timeoutId;
    assert.ok(timerSources.has(id1));
    timerSources.get(id1).cb();
    assert.equal(tb._ticks, 1);
    const id2 = tb._timeoutId;
    assert.ok(id2 && id2 !== id1, 'timer 30 dtk harus berantai memasang timer berikutnya');
    assert.ok(!timerSources.has(id1), 'source lama dilepas setelah callback selesai');
    assert.equal(tb._currentTimerInterval, 30);
}
// _tick saat ticking tetapi irama masih 30 dtk (mis. timer awal setelah login) -> paksa 1 dtk.
{
    const tb = Object.create(Button.prototype);
    tb._isDestroyed = false;
    tb._lastTickPrayerId = null;
    tb._lastShownDiffSec = null;
    tb._lastRawDiffSec = null;
    tb._lastTickWallSec = 0;
    tb._displayDiffSec = null;
    tb._currentTimerInterval = 30;
    tb._timerToken = 0;
    tb._timeoutId = null;
    tb._panelShowDate = false;
    tb._panelUrgentPhase = 0;
    tb._getNextPrayerInfo = () => ({ ...evening, diffSec: 3600, schedule: december, nextP: { ...evening.nextP } });
    tb._renderPanelWidget = () => {};
    tb._syncOpenPrayerCard = () => {};
    tb._checkNotifications = () => {};
    timerSources.clear();
    tb._scheduleTimer(30);
    const id30 = tb._timeoutId;
    timerSources.get(id30).cb(); // tick pertama dari timer 30 dtk
    assert.equal(tb._currentTimerInterval, 1, 'irama harus berubah ke 1 dtk saat ticking');
    assert.ok(tb._timeoutId && timerSources.has(tb._timeoutId), 'harus ada timer 1 dtk');
    assert.ok(!timerSources.has(id30), 'timer 30 dtk tidak boleh tersisa/digandakan');
    // Pastikan hanya satu timer aktif.
    assert.equal(timerSources.size, 1);
}

// Startup: _update() dengan jadwal dan sisa > 0 memasang timer 1 dtk; guard constructor
// (if (!this._timeoutId) this._scheduleTimer(30)) tidak boleh menimpa timer 1 dtk itu.
{
    const tb = Object.create(Button.prototype);
    tb._isDestroyed = false;
    tb._timeoutId = null;
    tb._currentTimerInterval = null;
    tb._timerToken = 0;
    tb._lastTickPrayerId = null;
    tb.menu = { isOpen: false };
    tb._fetchMonthScheduleAsync = () => {};
    tb._renderPanelWidget = () => {};
    tb._syncOpenPrayerCard = () => {};
    tb._checkNotifications = () => {};
    tb._buildMenu = () => {};
    const startupConfig = { PANEL_DATE_ROTATION: true };
    tb._getNextPrayerInfo = () => ({ ...evening, diffSec: 3600, schedule: december, config: startupConfig, now: { get_year: () => 2026, get_month: () => 12, get_day_of_month: () => 18 } });
    timerSources.clear();
    tb._update();
    assert.equal(tb._currentTimerInterval, 1, '_update saat sisa > 0 harus memilih irama 1 dtk');
    const startupId = tb._timeoutId;
    assert.ok(startupId && timerSources.has(startupId), 'timer 1 dtk harus terpasang dari _update');
    if (!tb._timeoutId) tb._scheduleTimer(30); // guard constructor
    assert.equal(tb._timeoutId, startupId, 'guard constructor tidak boleh menimpa timer 1 dtk');
    assert.equal(tb._currentTimerInterval, 1);

    // Tanpa jadwal (cache belum siap): _update tidak memasang timer, fallback constructor 30 dtk.
    const tb2 = Object.create(Button.prototype);
    tb2._isDestroyed = false;
    tb2._timeoutId = null;
    tb2._currentTimerInterval = null;
    tb2._timerToken = 0;
    tb2._lastTickPrayerId = null;
    tb2.menu = { isOpen: false };
    tb2._fetchMonthScheduleAsync = () => {};
    tb2._renderPanelWidget = () => {};
    tb2._syncOpenPrayerCard = () => {};
    tb2._getNextPrayerInfo = () => ({ config: startupConfig, schedule: null, now: { get_year: () => 2026, get_month: () => 12 } });
    timerSources.clear();
    tb2._update();
    assert.equal(tb2._timeoutId, null);
    if (!tb2._timeoutId) tb2._scheduleTimer(30);
    assert.equal(tb2._currentTimerInterval, 30);
    assert.ok(tb2._timeoutId && timerSources.has(tb2._timeoutId));
}

// Lifecycle: _onDestroy melepas timer, signal, Cancellable, dan sesi HTTP.
{
    const tb = Object.create(Button.prototype);
    const disconnected = [];
    let cancelled = false;
    let aborted = false;
    tb._isDestroyed = false;
    tb._stopSunAnimation = () => {};
    tb._stopQiblaCompassAnimation = () => {};
    tb._stopPanelPillLight = () => {};
    tb._panelCountRow = null;
    tb._panelPillAllocSignalId = null;
    tb._settings = { disconnect: id => disconnected.push(`settings:${id}`) };
    tb._settingsChangedId = 11;
    tb._ifaceSettings = { disconnect: id => disconnected.push(`iface:${id}`) };
    tb._ifaceSettingsChangedId = 12;
    tb.menu = { disconnect: id => disconnected.push(`menu:${id}`) };
    tb._menuOpenChangedId = 13;
    tb._cancellable = { cancel: () => { cancelled = true; } };
    tb._httpSession = { abort: () => { aborted = true; } };
    tb._scrollSnapTimer = 21;
    tb._timeoutId = 22;
    timerSources.clear();
    timerSources.set(21, { ms: 0, kind: 'ms', cb: () => false });
    timerSources.set(22, { ms: 1000, kind: 'sec', cb: () => false });

    tb._onDestroy();

    assert.equal(tb._isDestroyed, true);
    assert.equal(timerSources.size, 0, 'semua timer harus dilepas');
    assert.equal(tb._timeoutId, null);
    assert.equal(tb._scrollSnapTimer, null);
    assert.deepEqual(disconnected.sort(), ['iface:12', 'menu:13', 'settings:11']);
    assert.equal(cancelled, true, 'Cancellable harus dibatalkan');
    assert.equal(aborted, true, 'sesi HTTP harus di-abort');
    assert.equal(tb._settings, null);
    assert.equal(tb._httpSession, null);
}

// Mode panel: susunan anak mengikuti panel-mode dan arah bahasa.
{
    const makeContainer = () => ({
        children: [],
        style: new Set(),
        add_child(child) { this.children.push(child); },
        remove_all_children() { this.children = []; },
        add_style_class_name(name) { this.style.add(name); },
        remove_style_class_name(name) { this.style.delete(name); },
    });
    const build = (isRtl, mode) => {
        const tb = Object.create(Button.prototype);
        tb._panelLayoutKey = null;
        tb._panelIsRtl = null;
        tb._box = makeContainer();
        tb._box.name = 'box';
        tb._panelTextBox = makeContainer();
        tb._panelTextBox.name = 'textbox';
        tb._ringArea = { name: 'ring' };
        tb._panelNameLabel = { name: 'name' };
        tb._panelTimeLabel = { name: 'time' };
        tb._panelCountRow = { name: 'count' };
        tb._syncPanelLayout(isRtl, mode);
        return tb;
    };
    const names = container => container.children.map(child => child.name).join(',');

    const full = build(false, 'full');
    assert.equal(names(full._box), 'ring,textbox');
    assert.equal(names(full._panelTextBox), 'name,time,count');

    const fullRtl = build(true, 'full');
    assert.equal(names(fullRtl._box), 'textbox,ring');
    assert.equal(names(fullRtl._panelTextBox), 'count,time,name');
    assert.equal(fullRtl._box.style.has('sholat-font-ar'), true);

    const nameTime = build(false, 'name-time');
    assert.equal(names(nameTime._box), 'textbox', 'mode nama+jam tanpa lingkaran');
    assert.equal(names(nameTime._panelTextBox), 'name,time');

    // Baris hitung mundur tetap ada di susunan agar bisa muncul tanpa relayout
    // saat sisa waktu melewati ambang 30 menit.
    const nameTime30 = build(false, 'name-time-30');
    assert.equal(names(nameTime30._box), 'textbox', 'mode nama+jam 30 menit tanpa lingkaran');
    assert.equal(names(nameTime30._panelTextBox), 'name,time,count');

    const ringCount = build(false, 'ring-countdown');
    assert.equal(names(ringCount._box), 'ring,textbox');
    assert.equal(names(ringCount._panelTextBox), 'count');
    assert.equal(ringCount._panelMode, 'ring-countdown');

    // Guard: layout tidak dibangun ulang bila arah dan mode sama.
    const before = ringCount._box.children;
    ringCount._syncPanelLayout(false, 'ring-countdown');
    assert.equal(ringCount._box.children, before);
}

// Mode nama + jam: baris hitung mundur dan pill dilepas dari tampilan.
{
    const tb = Object.create(Button.prototype);
    tb._panelMode = 'name-time';
    tb._panelCountLabel = { style_class: 'sholat-panel-countdown', style: '', visible: true };
    tb._panelCountRow = { visible: true };
    tb._panelPillArea = makeAreaStub();
    tb._panelPillLightTimer = null;
    tb._panelPillLightPhase = 0;
    tb._panelDateMode = false;
    tb._panelUrgent = true;
    tb._panelPulseT = 0.5;
    tb._applyPanelPill();
    assert.equal(tb._panelCountRow.visible, false, 'baris hitung mundur harus disembunyikan');
    assert.equal(tb._panelCountLabel.visible, false, 'label hitung mundur harus disembunyikan');
    assert.equal(tb._panelPillArea, null, 'pill harus dilepas di mode nama+jam');
    assert.equal(tb._panelUrgent, false);
    assert.equal(tb._panelPulseT, 0);
}

// Mode nama+jam dengan hitung mundur: hanya terlihat pada 30 menit terakhir.
{
    const tb = Object.create(Button.prototype);
    assert.equal(tb._panelCountdownVisible('full', 3600), true);
    assert.equal(tb._panelCountdownVisible('ring-countdown', 3600), true);
    assert.equal(tb._panelCountdownVisible('name-time', 60), false);
    assert.equal(tb._panelCountdownVisible('name-time-30', 1801), false);
    assert.equal(tb._panelCountdownVisible('name-time-30', 1800), true);
    assert.equal(tb._panelCountdownVisible('name-time-30', 60), true);
    assert.equal(tb._panelCountdownVisible('name-time-30', 0), false);

    const pill = Object.create(Button.prototype);
    pill._panelMode = 'name-time-30';
    pill._panelCountLabel = { style_class: 'sholat-panel-countdown', style: '', visible: false };
    pill._panelCountRow = { visible: false };
    pill._panelPillArea = makeAreaStub();
    pill._panelPillLightTimer = null;
    pill._panelPillLightPhase = 0;
    pill._panelDateMode = false;
    pill._panelUrgent = false;
    pill._panelPulseT = 0.5;
    pill._applyPanelPill();
    assert.equal(pill._panelCountRow.visible, false);
    assert.equal(pill._panelCountLabel.visible, false);
    assert.equal(pill._panelPillArea, null, 'pill dilepas selama hitung mundur disembunyikan');
    assert.equal(pill._panelPulseT, 0);
}

// Irama idle: mode nama+jam tetap 10 dtk (notifikasi), mode lain mengikuti rotasi tanggal.
{
    const tb = Object.create(Button.prototype);
    assert.equal(tb._getPanelIdleInterval({ PANEL_MODE: 'full', PANEL_DATE_ROTATION: false }), 30);
    assert.equal(tb._getPanelIdleInterval({ PANEL_MODE: 'full', PANEL_DATE_ROTATION: true }), 10);
    assert.equal(tb._getPanelIdleInterval({ PANEL_MODE: 'ring-countdown', PANEL_DATE_ROTATION: false }), 30);
    assert.equal(tb._getPanelIdleInterval({ PANEL_MODE: 'name-time', PANEL_DATE_ROTATION: false }), 10);
    assert.equal(tb._getPanelIdleInterval({ PANEL_MODE: 'name-time-30', PANEL_DATE_ROTATION: false }), 10);
}

// Mode nama+jam tidak memaksa tick 1 detik; _update tetap dipanggil tiap irama idle.
{
    const tb = Object.create(Button.prototype);
    tb._isDestroyed = false;
    tb._timeoutId = 1;
    tb._currentTimerInterval = 30;
    tb._lastTickPrayerId = null;
    tb._lastRawDiffSec = null;
    tb._panelShowDate = false;
    tb.menu = { isOpen: false };
    const calls = [];
    tb._getNextPrayerInfo = () => ({
        config: { PANEL_MODE: 'name-time', PANEL_DATE_ROTATION: true },
        schedule: december,
        nextP: { id: 'maghrib' },
        diffSec: 3600,
    });
    tb._update = () => calls.push('update');
    tb._scheduleTimer = seconds => calls.push(`timer:${seconds}`);
    tb._buildMenu = () => {};
    tb._tick();
    assert.deepEqual(calls, ['update']);
    assert.equal(tb._currentTimerInterval, 30, 'mode nama+jam tidak boleh beralih ke tick 1 dtk');
}

// Mode nama+jam 30 menit: diam >30 menit, lalu berdetak 1 dtk saat masuk jendela.
{
    const runTick = diffSec => {
        const tb = Object.create(Button.prototype);
        tb._isDestroyed = false;
        tb._timeoutId = 1;
        tb._currentTimerInterval = 10;
        tb._lastTickPrayerId = null;
        tb._lastRawDiffSec = null;
        tb._displayDiffSec = null;
        tb._lastShownDiffSec = null;
        tb._panelShowDate = false;
        tb._panelUrgentPhase = 0;
        tb._reducedMotion = true;
        tb.menu = { isOpen: false };
        tb._getNextPrayerInfo = () => ({
            config: { PANEL_MODE: 'name-time-30', PANEL_DATE_ROTATION: true },
            schedule: december,
            nextP: { id: 'maghrib' },
            diffSec,
        });
        tb.calls = [];
        tb._scheduleTimer = seconds => {
            tb._currentTimerInterval = seconds;
            tb.calls.push(`timer:${seconds}`);
        };
        tb._renderPanelWidget = () => tb.calls.push('render');
        tb._syncOpenPrayerCard = () => tb.calls.push('card');
        tb._checkNotifications = () => tb.calls.push('notify');
        tb._update = () => tb.calls.push('update');
        tb._buildMenu = () => {};
        tb._tick();
        return tb;
    };

    const idle = runTick(1801);
    assert.deepEqual(idle.calls, ['update'], 'di atas 30 menit panel memakai irama idle');
    assert.equal(idle._currentTimerInterval, 10);
    assert.equal(idle._panelShowDate, false, 'tanpa rotasi tanggal pada mode ringkas');

    const ticking = runTick(1800);
    assert.ok(ticking.calls.includes('timer:1') && ticking.calls.includes('render'),
        'masuk 30 menit terakhir harus mulai hitung mundur 1 dtk');
    assert.equal(ticking._currentTimerInterval, 1);
}

// Regresi umpan balik uji live: navigasi kartu konsisten di semua kartu,
// pintasan bawah kartu & submenu lokasi di popover dihapus, dan tunda menjadi
// tombol ikon di dalam kartu.
{
    assert.ok(source.includes('_createCardNavBar(0'), 'kartu jadwal memakai baris navigasi bersama');
    assert.ok(source.includes('_createCardNavBar(1'), 'kartu kalender memakai baris navigasi bersama');
    assert.ok(source.includes('_createCardNavBar(2'), 'kartu kiblat memakai baris navigasi bersama');
    assert.ok(source.includes('_createSnoozeButton('), 'tombol tunda ikon tersedia');
    assert.ok(source.includes('_createGearButton('), 'tombol gear bersama tersedia');
    assert.ok(!source.includes('_createQuickActions('), 'baris pintasan bawah kartu sudah dihapus');
    assert.ok(!source.includes('_appendLocationSwitcher('), 'submenu lokasi popover sudah dihapus');
    assert.ok(!source.includes('quickCalendarItem'), 'pintasan kalender popover sudah dihapus');
    assert.ok(!source.includes('quickLocationItem'), 'pintasan lokasi popover sudah dihapus');
    assert.ok(!source.includes('card-quick-'), 'kelas CSS pintasan bawah kartu tidak dipakai lagi');
}

console.log('OK: pergantian tanggal, pengingat, cache lama, dan unduhan saat ganti lokasi.');
