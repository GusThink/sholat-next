import Cairo from 'cairo';
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import Soup from 'gi://Soup?version=3.0';
import St from 'gi://St';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import {I18N, HIJRI_MONTH_NAMES, GREGORIAN_MONTH_NAMES, DAY_NAMES, getLocale} from './lib/i18n.js';
import {formatCountdownClock, formatCountdownShort, toMinutes, adjustTime} from './lib/time.js';
import {calculateQibla, calculateDistanceKm, getQiblaFileKey, isValidCoords} from './lib/qibla.js';
import {
    getWeatherDescAndIcon,
    normalizeIndoRegionName,
    matchBestIndoRegion,
    extractBmkgSlotTime,
    pickBmkgForecastSlots,
    formatWeatherSubline,
} from './lib/weather.js';
import {getHijriForDate, getFastingInfo, getHijriMonthRangeString, getIslamicEvent} from './lib/hijri.js';
import {shiftCalendarDate, dateKey} from './lib/keynav.js';
import {accentRgb} from './lib/accent.js';
import {scheduleCacheSource} from './lib/schedule.js';
import {
    MAX_SAVED_LOCATIONS,
    normalizeLocations,
    serializeLocations,
    createLocation,
    sameLocation,
    locationToConfigPatch,
    currentTimezone,
} from './lib/locations.js';
import {Backoff, isRetryableStatus, retryDelayMs, RETRY_MAX_ATTEMPTS} from './lib/net.js';

const CairoCtx = (typeof globalThis !== 'undefined' && globalThis.__sholatCairo) || Cairo;

class SholatNextButton extends PanelMenu.Button {
    static {
        GObject.registerClass(this);
    }

    constructor(extension, settings) {
        super(0.5, 'Sholat Next');
        this._extension = extension;
        this._settings = settings;
        this._isDestroyed = false;
        this._configCache = null;
        this._todayScheduleCache = new Map();
        this._notifDayKey = null;
        this._notifDone = new Set();

        this._httpSession = new Soup.Session({ timeout: 10 });
        this._cancellable = new Gio.Cancellable();

        // One-time import from legacy ~/.config/sholat/config into GSettings
        this._migrateLegacyConfigIfNeeded();

        const initConfig = this._readConfigFile();
        const initLoc = getLocale(initConfig);

        this._box = new St.BoxLayout({
            style_class: 'panel-status-menu-box sholat-next-box',
            y_align: Clutter.ActorAlign.CENTER,
            reactive: false,
        });

        this._panelProgress = 0;
        this._panelShowDate = false;
        this._lastPanelModeIsDate = null;
        this._panelIsRtl = null;
        this._panelMode = 'full';
        this._panelLayoutKey = null;
        this._panelUrgent = false;
        this._panelPulseT = 0;
        this._panelUrgentPhase = 0;
        this._panelPillLightPhase = 0;
        this._panelPillLightTimer = null;
        this._panelDateMode = false;
        this._lastShownDiffSec = null;
        this._lastRawDiffSec = null;
        this._lastTickWallSec = 0;
        this._displayDiffSec = null;
        this._lastPanelRgb = null;
        this._lastRingForegroundKey = null;
        this._highContrast = false;
        this._reducedMotion = false;
        this._a11ySettings = null;
        this._a11yChangedId = null;
        this._ifaceAnimChangedId = null;
        this._notifSettings = null;
        this._accentName = null;
        this._accentRgb = null;
        this._accentChangedId = null;
        this._lastPanelFontScale = null;
        this._lastPanelOpacity = null;
        this._snoozeUntilMs = 0;
        this._applyingLocation = false;
        this._lastTimezone = this._readSystemTimezone();
        this._lastTimezoneNotice = null;
        this._lastTimezoneCheckUs = 0;
        this._httpBackoff = new Backoff();
        this._httpRetryTimers = new Set();
        this._networkOffline = false;
        this._lastNetworkErrorAt = 0;
        this._lastNetworkError = '';

        // Lingkaran progres di kiri panel (penanda kemajuan menuju sholat berikutnya).
        // Tanpa bullet: hitung mundur tampil sebagai jam penuh HH:MM:SS agar tidak terbaca sebagai jam.
        this._ringArea = new St.DrawingArea({
            width: 18,
            height: 18,
            y_align: Clutter.ActorAlign.CENTER,
            reactive: false,
        });
        this._ringArea.connect('repaint', (area) => {
            this._drawPanelRing(area);
        });

        this._panelTextBox = new St.BoxLayout({
            orientation: Clutter.Orientation.HORIZONTAL,
            y_align: Clutter.ActorAlign.CENTER,
            style_class: 'sholat-panel-text-box',
            reactive: false,
        });

        this._panelNameLabel = new St.Label({
            text: initLoc.loading,
            y_align: Clutter.ActorAlign.CENTER,
            style_class: 'sholat-panel-name',
            reactive: false,
        });
        this._panelTimeLabel = new St.Label({
            text: '',
            y_align: Clutter.ActorAlign.CENTER,
            style_class: 'sholat-panel-time',
            reactive: false,
            visible: false,
        });
        // Hitung mundur + pill border. Label dibungkus _panelCountRow (BinLayout) yang berisi
        // St.DrawingArea (border/latar/glow pill) tepat di belakang teks. Border selalu ada
        // (tipis & redup) sebagai pemisah jam sholat vs hitung mundur; saat urgent (<= 10 menit)
        // border/glow berdenyut biru terang. Dilukis Cairo karena CSS border/box-shadow pada
        // St.Label di top bar panel tidak andal dirender tema.
        this._panelCountLabel = new St.Label({
            text: '',
            y_align: Clutter.ActorAlign.CENTER,
            style_class: 'sholat-panel-countdown',
            reactive: false,
            visible: false,
        });
        this._panelCountRow = new St.Widget({
            layout_manager: new Clutter.BinLayout(),
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER,
            reactive: false,
            visible: false,
        });
        this._panelCountRow.add_child(this._panelCountLabel);
        this._panelPillArea = null;
        this._panelPillAllocSignalId = null;
        this._calCellButtons = null;

        this._syncPanelLayout(initConfig.LANGUAGE === 'ar', initConfig.PANEL_MODE || 'full');
        this.add_child(this._box);

        // Section container for dynamic menu items
        this._section = new PopupMenu.PopupMenuSection();
        this.menu.addMenuItem(this._section);

        this._optionsExpanded = false;
        this._activeCardIndex = 0;
        this._lastCarouselNavUs = 0;
        this._carouselIsRtl = false;
        this._carouselViewport = null;
        this._orderedPages = [];
        this._trackX = 0;
        this._carouselAnimToken = 0;
        this._scrollSnapTimer = null;
        this._lastTickPrayerId = null;
        this._calYear = null;
        this._calMonth = null;
        this._selectedCalDate = null;
        this._prayerCard = null;
        this._calendarCard = null;
        this._qiblaCard = null;
        this._qiblaCompassArea = null;
        this._qiblaCompassWobbleDeg = 0;
        this._qiblaCompassStartUs = 0;
        this._qiblaCompassTimer = null;
        this._calGridBox = null;
        this._calDetailBox = null;
        this._calDetailDateLabel = null;
        this._calDetailHijriLabel = null;
        this._calDetailBadge = null;
        this._calPrayerLabels = {};
        this._calMonthTitleLabel = null;
        this._calHijriSubtitleLabel = null;

        this._pulseAngle = 0;
        this._animProgress = 0;
        this._animStartTime = 0;
        this._animTimer = null;
        this._arcArea = null;
        this._pBar = null;
        this._notified10Min = {};
        this._currentTimerInterval = 30;
        this._timerToken = 0;
        this._cardPrayerInfo = null;
        this._cardHeaderDateLabel = null;
        this._countdownLabel = null;
        this._fetchingMonths = new Set();
        this._fetchingHijri = new Set();
        this._fetchingQibla = new Set();
        this._fetchingWeather = new Set();
        this._fetchingAdm4 = new Set();
        this._lastWeatherClickUs = 0;

        // Watch GNOME system color-scheme for 'auto' Light/Dark theme
        this._ifaceSettings = null;
        this._ifaceSettingsChangedId = null;
        try {
            const schemaSource = Gio.SettingsSchemaSource.get_default();
            if (schemaSource && schemaSource.lookup('org.gnome.desktop.interface', true)) {
                this._ifaceSettings = new Gio.Settings({ schema_id: 'org.gnome.desktop.interface' });
                this._ifaceSettingsChangedId = this._ifaceSettings.connect('changed::color-scheme', () => {
                    if (this._isDestroyed) return;
                    if (this._settings && this._settings.get_string('theme-mode') === 'auto') {
                        this._buildMenu();
                    }
                });
                this._ifaceAnimChangedId = this._ifaceSettings.connect('changed::enable-animations', () => {
                    if (!this._isDestroyed) this._syncA11yState();
                });
                // Warna aksen hanya ada di GNOME 47+. Pada versi lama key tidak ditemukan
                // dan panel tetap memakai aksen biru bawaan.
                try {
                    if (this._ifaceSettings.settings_schema.has_key('accent-color')) {
                        this._accentName = this._ifaceSettings.get_string('accent-color');
                        this._accentChangedId = this._ifaceSettings.connect('changed::accent-color', () => {
                            if (this._isDestroyed) return;
                            this._accentName = null;
                            this._accentRgb = null;
                            this._syncAccent();
                        });
                    }
                } catch (e) {}
            }
        } catch (e) {}

        // Preferensi aksesibilitas sistem: mode kontras tinggi memakai palet panel/kartu
        // yang lebih tegas; mematikan animasi menghentikan kilau, denyut, dan transisi.
        try {
            const schemaSource = Gio.SettingsSchemaSource.get_default();
            if (schemaSource && schemaSource.lookup('org.gnome.desktop.a11y.interface', true)) {
                this._a11ySettings = new Gio.Settings({ schema_id: 'org.gnome.desktop.a11y.interface' });
                this._a11yChangedId = this._a11ySettings.connect('changed::high-contrast', () => {
                    if (!this._isDestroyed) this._syncA11yState();
                });
            }
        } catch (e) {}
        this._syncA11yState();

        // Mode Jangan Ganggu GNOME: show-banners=false menahan notifikasi & suara.
        try {
            const schemaSource = Gio.SettingsSchemaSource.get_default();
            if (schemaSource && schemaSource.lookup('org.gnome.desktop.notifications', true)) {
                this._notifSettings = new Gio.Settings({ schema_id: 'org.gnome.desktop.notifications' });
            }
        } catch (e) {}

        // Build menu immediately so menu is NEVER empty and opens on click
        this._buildMenu();

        // Listen for GSettings changes for instant reactive UI updates
        this._settingsChangedId = this._settings.connect('changed', (_s, key) => {
            if (this._isDestroyed) return;
            // Setting berubah: buang cache config & jadwal agar tick berikutnya membaca nilai baru.
            this._configCache = null;
            this._todayScheduleCache?.clear();
            if (key === 'theme-mode' || key === 'language') {
                this._lastPanelRgb = null;
                this._lastRingForegroundKey = null;
            }
            const locKeys = ['city-id', 'city-name', 'country', 'country-name', 'calc-method', 'location-mode', 'latitude', 'longitude', 'asr-school', 'bmkg-adm4', 'bmkg-area-label'];
            if (locKeys.includes(key)) {
                this._fetchingHijri?.clear();
                this._fetchingQibla?.clear();
                this._fetchingWeather?.clear();
                this._fetchingAdm4?.clear();
                if (key === 'bmkg-adm4') {
                    try {
                        const cfg = this._readConfigFile();
                        const wFile = GLib.build_filenamev([this._getCacheBase(), `weather-${this._getQiblaFileKey(cfg)}.json`]);
                        if (GLib.file_test(wFile, GLib.FileTest.EXISTS)) {
                            Gio.File.new_for_path(wFile).delete(null);
                        }
                    } catch (e) {}
                }
            }
            if (key === 'panel-date-rotation' || key === 'language') {
                this._panelShowDate = false;
                this._lastPanelModeIsDate = null;
            }
            if (key === 'panel-mode') {
                // Susunan anak panel berubah: paksa rebuild saat render berikutnya.
                this._panelLayoutKey = null;
                this._panelIsRtl = null;
                this._lastPanelModeIsDate = null;
                this._panelShowDate = false;
                this._stopPanelPillLight();
            }
            if (key === 'panel-pill-glow' || key === 'panel-glow-fps') {
                // Laju/interval timer berubah: hentikan dulu agar _applyPanelPill memulai ulang.
                this._stopPanelPillLight();
            }
            // Pergantian lokasi tersimpan menulis beberapa kunci sekaligus; tunda
            // pembaruan sampai semuanya selesai agar tidak memicu rebuild berulang.
            if (this._applyingLocation) return;
            this._update();
            this._buildMenu();
        });

        // Listen for open state to refresh data and start entrance glide animation
        this._menuOpenChangedId = this.menu.connect('open-state-changed', (menu, isOpen) => {
            if (isOpen) {
                const info = this._getNextPrayerInfo();
                this._buildMenu(info);
                this._update(info);
                if (this._activeCardIndex === 0) {
                    this._startSunAnimation();
                } else if (this._activeCardIndex === 2) {
                    this._startQiblaCompassAnimation();
                }
            } else {
                this._stopSunAnimation();
                this._stopQiblaCompassAnimation();
                this._cancelScrollSnapTimer();
                this._cardPrayerInfo = null;
                this._cardHeaderDateLabel = null;
                this._countdownLabel = null;
            }
        });

        // Run initial update; _update() sudah menjadwalkan irama yang tepat (1 detik bila
        // hitung mundur aktif, 10/30 detik bila belum ada jadwal). Jangan menimpa timer itu
        // dengan 30 detik — itulah penyebab detik macet sesaat setelah login/boot. Fallback 30
        // detik hanya dipasang bila belum ada timer sama sekali (mis. jadwal belum ada).
        this._update();
        if (!this._timeoutId) this._scheduleTimer(30);
    }

    _syncA11yState() {
        const highContrast = this._a11ySettings
            ? this._a11ySettings.get_boolean('high-contrast')
            : false;
        const reducedMotion = this._ifaceSettings
            ? !this._ifaceSettings.get_boolean('enable-animations')
            : false;
        this._highContrast = highContrast;
        this._reducedMotion = reducedMotion;

        for (const actor of [this._box, this._section ? this._section.actor : null]) {
            if (!actor) continue;
            if (highContrast) {
                actor.add_style_class_name('sholat-high-contrast');
            } else {
                actor.remove_style_class_name('sholat-high-contrast');
            }
        }

        if (reducedMotion) {
            this._panelPulseT = 0;
            this._panelUrgentPhase = 0;
            this._animProgress = 1.0;
            this._stopPanelPillLight();
            this._stopSunAnimation();
            this._stopQiblaCompassAnimation();
        } else if (this.menu && this.menu.isOpen) {
            if (this._activeCardIndex === 0) {
                this._startSunAnimation();
            } else if (this._activeCardIndex === 2) {
                this._startQiblaCompassAnimation();
            }
        }

        if (this._ringArea && this._ringArea.get_stage()) this._ringArea.queue_repaint();
        if (this._panelPillArea && this._panelPillArea.get_stage()) this._panelPillArea.queue_repaint();
        // Pada konstruktor _update belum berjalan (_timeoutId masih null); panggil hanya
        // saat perubahan setting agar panel langsung memakai gaya kontras/gerak baru.
        if (this._timeoutId) {
            this._update();
            this._buildMenu();
        }
    }

    // Warna aksen sistem dinormalisasi ke 0..1 untuk Cairo. Cache direset saat
    // org.gnome.desktop.interface accent-color berubah.
    _getAccentRgb() {
        if (this._accentRgb) return this._accentRgb;
        if (!this._accentName && this._ifaceSettings) {
            try {
                this._accentName = this._ifaceSettings.get_string('accent-color');
            } catch (e) {}
        }
        const [r, g, b] = accentRgb(this._accentName);
        this._accentRgb = { r: r / 255, g: g / 255, b: b / 255 };
        return this._accentRgb;
    }

    _syncAccent() {
        this._accentRgb = null;
        if (this._ringArea && this._ringArea.get_stage()) this._ringArea.queue_repaint();
        if (this._panelPillArea && this._panelPillArea.get_stage()) this._panelPillArea.queue_repaint();
    }

    // Nama aksesibel hanya ditulis bila berubah agar Orca tidak menerima notifikasi
    // berulang pada setiap tick.
    _setA11yName(actor, name) {
        if (!actor || !name) return;
        if (actor.accessible_name !== name) actor.accessible_name = name;
    }

    _getPanelForegroundRgb() {
        if (this._lastPanelRgb) return this._lastPanelRgb;
        let r = 0.96, g = 0.96, b = 0.98;
        try {
            // Kunci warna teks panel berganti saat tema sistem/menu berubah (bar panel bisa transparan
            // di atas wallpaper terang), jadi cache divalidasi per paint, bukan hanya saat ganti setting.
            const label = this._panelNameLabel || this._panelTimeLabel;
            if (label) {
                const fg = label.get_theme_node().get_foreground_color();
                const key = `${fg.red},${fg.green},${fg.blue}`;
                if (this._lastRingForegroundKey !== key) {
                    this._lastRingForegroundKey = key;
                    this._lastPanelRgb = {
                        r: fg.red / 255.0,
                        g: fg.green / 255.0,
                        b: fg.blue / 255.0,
                    };
                }
            }
        } catch (e) {}
        if (this._lastPanelRgb) return this._lastPanelRgb;
        this._lastPanelRgb = { r, g, b };
        return this._lastPanelRgb;
    }

    _drawPanelRing(area) {
        if (!area) return;
        const cr = area.get_context();
        const [w, h] = area.get_surface_size();
        const cx = w / 2;
        const cy = h / 2;
        const r = Math.min(w, h) / 2 - 2.0;
        const fg = this._getPanelForegroundRgb();
        const prog = Math.max(0.006, Math.min(1.0, this._panelProgress || 0));
        const startAngle = -Math.PI / 2;
        const endAngle = startAngle + prog * 2 * Math.PI;

        // Lingkaran latar (jalur penuh, redup)
        const hc = this._highContrast;
        cr.setLineWidth(hc ? 2.6 : 2.0);
        cr.setSourceRGBA(fg.r, fg.g, fg.b, hc ? 0.55 : 0.22);
        cr.arc(cx, cy, r, 0, 2 * Math.PI);
        cr.stroke();

        // Busur progres yang terisi seiring waktu menuju sholat berikutnya
        const accent = this._getAccentRgb();
        cr.setLineCap(Cairo.LineCap.ROUND);
        cr.setLineWidth(hc ? 2.8 : 2.2);
        cr.setSourceRGBA(
            fg.r * 0.45 + accent.r * 0.55,
            fg.g * 0.45 + accent.g * 0.55,
            fg.b * 0.45 + accent.b * 0.55,
            0.95
        );
        cr.arc(cx, cy, r, startAngle, endAngle);
        cr.stroke();

        // 10 menit terakhir: titik berdenyut di pusat lingkaran (selaras dengan border berdenyut)
        if (this._panelUrgent) {
            const t = this._panelPulseT || 0;
            cr.setSourceRGBA(accent.r, accent.g, accent.b, 0.45 + 0.55 * t);
            cr.arc(cx, cy, 2.0 + 0.6 * t, 0, 2 * Math.PI);
            cr.fill();
        }
    }

    // Pill hitung mundur: outline + latar + glow dilukis dengan Cairo pada St.DrawingArea
    // (_panelPillArea) yang menempati seluruh box label, tepat di bawah teks.
    // Mode normal (k = 0): border tipis & redup sebagai pemisah jam vs hitung mundur.
    // Mode urgent (k 0..1, denyut): latar, glow, dan border menguat dan berdenyut terang.
    _drawPanelPill(area, urgent = false) {
        if (!area) return;
        const cr = area.get_context();
        const [w, h] = area.get_surface_size();
        if (w < 2 || h < 2) return;
        const k = urgent ? Math.max(0, Math.min(1, this._panelPulseT || 0)) : 0;
        const hc = this._highContrast;
        const accent = this._getAccentRgb();
        const tint = (t) => [
            accent.r + (1 - accent.r) * t,
            accent.g + (1 - accent.g) * t,
            accent.b + (1 - accent.b) * t,
        ];
        const inset = 1.0;
        const rw = w - inset * 2;
        const rh = h - inset * 2;
        const trace = () => {
            const r = Math.max(0, Math.min(rw, rh) / 2);
            cr.newSubPath();
            cr.arc(inset + rw - r, inset + r, r, -Math.PI / 2, Math.PI / 2);
            cr.arc(inset + r, inset + r, r, Math.PI / 2, 3 * Math.PI / 2);
            cr.closePath();
        };
        cr.setLineJoin(CairoCtx.LineJoin.ROUND);
        // 1. Latar pill: redup saat normal, menguat saat denyut.
        cr.setSourceRGBA(accent.r, accent.g, accent.b, urgent ? 0.18 + 0.24 * k : (hc ? 0.22 : 0.06));
        trace();
        cr.fill();
        // 2. Glow luar: tidak ada saat normal, mengembang saat denyut.
        if (urgent) {
            cr.setLineWidth(2.0 + 1.6 * k);
            cr.setSourceRGBA(accent.r, accent.g, accent.b, 0.14 + 0.30 * k);
            trace();
            cr.stroke();
        }
        // 3. Garis border: tipis & redup saat normal, tebal & terang berdenyut saat urgent.
        if (urgent) {
            const [br, bg, bb] = tint(0.45);
            cr.setLineWidth(1.3 + 0.9 * k);
            cr.setSourceRGBA(br, bg, bb, 0.65 + 0.35 * k);
        } else {
            cr.setLineWidth(hc ? 1.7 : 1.1);
            cr.setSourceRGBA(0.55, 0.65, 0.80, hc ? 0.90 : 0.30);
        }
        trace();
        cr.stroke();

        // 4. Cahaya berjalan mengitari border pill searah jarum jam: garis atas -> busur
        // kanan -> garis bawah -> busur kiri -> kembali ke atas. Ekor cahaya memudar dan
        // mengecil, kepalanya paling terang. Bila panel macet, kilau ini ikut berhenti.
        const phase = ((this._panelPillLightPhase || 0) % 1 + 1) % 1;
        const pr = Math.max(0, Math.min(rw, rh) / 2);
        const straight = Math.max(0, rw - 2 * pr);
        const arcLen = Math.PI * pr;
        const perimeter = 2 * straight + 2 * arcLen || 1;
        const pointAt = (dist) => {
            let s = ((dist % perimeter) + perimeter) % perimeter;
            if (s <= straight) {
                return [inset + pr + s, inset];
            }
            s -= straight;
            if (s <= arcLen) {
                const ang = -Math.PI / 2 + (pr ? s / pr : 0);
                return [inset + rw - pr + pr * Math.cos(ang), inset + pr + pr * Math.sin(ang)];
            }
            s -= arcLen;
            if (s <= straight) {
                return [inset + rw - pr - s, inset + rh];
            }
            s -= straight;
            const ang = Math.PI / 2 + (pr ? Math.min(s, arcLen) / pr : 0);
            return [inset + pr + pr * Math.cos(ang), inset + pr + pr * Math.sin(ang)];
        };
        const head = phase * perimeter;
        const trail = Math.min(perimeter * 0.30, 46);
        const steps = 32;
        const points = [];
        for (let i = 0; i <= steps; i++) {
            const u = i / steps;
            const [x, y] = pointAt(head - trail * (1 - u));
            points.push([x, y, u]);
        }
        cr.setLineCap(CairoCtx.LineCap.ROUND);
        // Glow lebar di belakang inti terang.
        for (let i = 1; i < points.length; i++) {
            const [x0, y0] = points[i - 1];
            const [x1, y1, u] = points[i];
            cr.setSourceRGBA(accent.r, accent.g, accent.b, (urgent ? 0.42 : (hc ? 0.52 : 0.28)) * Math.pow(u, 1.6));
            cr.setLineWidth((urgent ? 4.6 : 3.8) * (0.45 + 0.55 * u));
            cr.newSubPath();
            cr.moveTo(x0, y0);
            cr.lineTo(x1, y1);
            cr.stroke();
        }
        // Inti cahaya yang meluncur di tengah border.
        const [cr_, cg_, cb_] = tint(0.70);
        for (let i = 1; i < points.length; i++) {
            const [x0, y0] = points[i - 1];
            const [x1, y1, u] = points[i];
            cr.setSourceRGBA(cr_, cg_, cb_, (urgent ? 0.95 : 0.74) * Math.pow(u, 1.9));
            cr.setLineWidth((urgent ? 2.0 : 1.5) * (0.5 + 0.5 * u));
            cr.newSubPath();
            cr.moveTo(x0, y0);
            cr.lineTo(x1, y1);
            cr.stroke();
        }
    }

    _getPillGlowConfig() {
        const config = this._readConfigFile();
        const rawFps = Number(config.PANEL_GLOW_FPS);
        const fps = Number.isFinite(rawFps) ? Math.min(30, Math.max(24, Math.round(rawFps))) : 30;
        return {
            enabled: config.PANEL_PILL_GLOW !== false && !this._reducedMotion,
            fps,
            intervalMs: Math.round(1000 / fps),
        };
    }

    // Animasi cahaya berjalan pada border pill. Hanya aktif selama pill tampil; timer
    // berhenti otomatis bila pill dihapus/tab panel tidak terlihat/tombol dihancurkan.
    _startPanelPillLight() {
        if (this._panelPillLightTimer || this._isDestroyed) return;
        const { enabled, fps, intervalMs } = this._getPillGlowConfig();
        if (!enabled) return;
        this._panelPillLightTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, intervalMs, () => {
            // Berhenti saat pill disembunyikan/tidak terpetakan (mis. layar terkunci/blank);
            // tick berikutnya akan menyalakan lagi setelah panel kembali tampil.
            if (this._isDestroyed || !this._panelPillArea || !this._panelPillArea.visible
                || this._panelPillArea.mapped === false) {
                this._panelPillLightTimer = null;
                return GLib.SOURCE_REMOVE;
            }
            // ~8,0 detik per putaran penuh saat normal, ~5,3 detik saat urgent. Laju per frame
            // dibagi fps agar kecepatan putaran tetap sama pada 24 maupun 30 fps.
            const turnsPerSecond = this._panelUrgent ? 1 / 5.3 : 1 / 8.0;
            this._panelPillLightPhase = (this._panelPillLightPhase + turnsPerSecond / fps) % 1;
            this._panelPillArea.queue_repaint();
            return GLib.SOURCE_CONTINUE;
        });
    }

    _stopPanelPillLight() {
        if (this._panelPillLightTimer) {
            GLib.Source.remove(this._panelPillLightTimer);
            this._panelPillLightTimer = null;
        }
        this._panelPillLightPhase = 0;
    }

    // Denyut lembut sekali per tick tanpa timer tambahan: jam dihitung sejak awal
    // jendela 10 menit sehingga ulangannya konstan (~0,6 Hz dengan tick 1 detik).
    _urgentPulseValue() {
        const sec = (this._panelUrgentPhase || 0);
        return 0.5 - 0.5 * Math.cos(2 * Math.PI * sec * 0.6);
    }

    _applyPanelPill() {
        const label = this._panelCountLabel;
        const row = this._panelCountRow;
        if (!label || !row) return;
        // Mode nama + jam tidak menampilkan hitung mundur: pastikan pill benar-benar dilepas.
        if (this._panelMode === 'name-time') {
            this._panelPulseT = 0;
            this._panelUrgent = false;
            this._panelDateMode = false;
            if (row.visible) row.visible = false;
            if (label.visible) label.visible = false;
            this._stopPanelPillLight();
            if (this._panelPillArea) {
                this._panelPillArea.destroy();
                this._panelPillArea = null;
            }
            return;
        }
        const urgent = label.style_class === 'sholat-panel-countdown-urgent';
        // Border selalu tampil (tipis & redup) selama baris hitung mundur terlihat (bukan mode
        // tanggal/hijriah). Ruang sela kiri-kanan sama untuk kedua mode agar teks tidak bergeser.
        const showPill = row.visible && !this._panelDateMode;
        // Saat mode tanggal/hijriah label memakai style_class 'sholat-panel-hijri'; gaya teks
        // hitung mundur (padding + warna urgent) hanya diterapkan pada label hitung mundur.
        const isCountdownLabel = label.style_class === 'sholat-panel-countdown'
            || label.style_class === 'sholat-panel-countdown-urgent';
        let nextStyle;
        if (urgent) {
            this._panelPulseT = this._reducedMotion ? 0 : this._urgentPulseValue();
            // Warna & bobot teks inline agar tidak kalah oleh selector top bar tema.
            nextStyle = isCountdownLabel ? 'padding: 1px 9px; color: #a5d0ff; font-weight: 700;' : '';
        } else {
            this._panelPulseT = 0;
            nextStyle = isCountdownLabel ? 'padding: 1px 9px;' : '';
        }
        // Hanya tulis ulang inline style bila berubah agar St tidak mem-parse ulang CSS tiap tick.
        if (label.style !== nextStyle) label.style = nextStyle;
        if (showPill) {
            this._ensurePanelPillArea();
            if (this._getPillGlowConfig().enabled) {
                this._startPanelPillLight();
            } else {
                this._stopPanelPillLight();
            }
        } else {
            this._stopPanelPillLight();
            if (this._panelPillArea) {
                this._panelPillArea.destroy();
                this._panelPillArea = null;
            }
        }
        if (this._panelPillArea) {
            this._panelPillArea.visible = true;
            this._panelPillArea.queue_repaint();
        }
    }

    _ensurePanelPillArea() {
        if (this._panelPillArea) return;
        const row = this._panelCountRow;
        if (!row) return;
        const area = new St.DrawingArea({
            x_align: Clutter.ActorAlign.FILL,
            y_align: Clutter.ActorAlign.FILL,
            x_expand: true,
            y_expand: true,
            reactive: false,
        });
        area.connect('repaint', (a) => this._drawPanelPill(a, Boolean(this._panelUrgent)));
        // Saat ukuran alokasi row berubah (teks hitung mundur ganti lebar, bahasa ganti, dll),
        // geometri pill ikut disesuaikan dan digambar ulang.
        if (!this._panelPillAllocSignalId) {
            this._panelPillAllocSignalId = row.connect('notify::allocation', () => {
                if (this._panelPillArea) this._panelPillArea.queue_repaint();
            });
        }
        // Diletakkan paling belakang (di bawah teks). Child dibuat saat row sudah terlihat; bila
        // belum, Clutter akan menandainya tidak terpetakan sampai row tampil.
        row.insert_child_at_index(area, 0);
        area.visible = true;
        this._panelPillArea = area;
    }

    _getMoonPhaseInfo(hijriDay, loc = null) {
        const d = Math.max(1, Math.min(30, hijriDay || 1));
        const phase = ((d - 1) % 30) / 29.53;
        const cosVal = Math.cos(2 * Math.PI * phase);
        const illumPct = Math.round(((1.0 - cosVal) / 2.0) * 100);
        const p = loc ? loc.moonPhases : I18N.id.moonPhases;

        if (d === 1 || d >= 29) {
            return { name: p.newMoon, illum: `${Math.max(1, illumPct)}%` };
        } else if (d >= 2 && d <= 6) {
            return { name: p.waxingCrescent, illum: `${illumPct}%` };
        } else if (d >= 7 && d <= 9) {
            return { name: p.firstQuarter, illum: `${illumPct}%` };
        } else if (d >= 10 && d <= 12) {
            return { name: p.waxingGibbous, illum: `${illumPct}%` };
        } else if (d >= 13 && d <= 16) {
            return { name: p.fullMoon, illum: '100%' };
        } else if (d >= 17 && d <= 20) {
            return { name: p.waningGibbous, illum: `${illumPct}%` };
        } else if (d >= 21 && d <= 23) {
            return { name: p.lastQuarter, illum: `${illumPct}%` };
        } else {
            return { name: p.waningCrescent, illum: `${Math.max(2, illumPct)}%` };
        }
    }

    _drawMoonPhase(cr, cx, cy, r, day, haloRadius = 0, alpha = 1.0, isLight = false) {
        if (alpha <= 0.001) return;

        if (haloRadius > r) {
            const pulse = 0.5 + 0.5 * Math.sin(this._pulseAngle || 0);
            const moonHalo = new Cairo.RadialGradient(cx, cy, r * 0.5, cx, cy, haloRadius);
            if (isLight) {
                moonHalo.addColorStopRGBA(0.0, 0.25, 0.50, 0.90, (0.35 + 0.15 * pulse) * alpha);
                moonHalo.addColorStopRGBA(0.5, 0.20, 0.45, 0.85, (0.15 + 0.10 * pulse) * alpha);
                moonHalo.addColorStopRGBA(1.0, 0.15, 0.35, 0.75, 0.00);
            } else {
                moonHalo.addColorStopRGBA(0.0, 0.78, 0.90, 1.0, (0.45 + 0.20 * pulse) * alpha);
                moonHalo.addColorStopRGBA(0.5, 0.55, 0.75, 1.0, (0.18 + 0.15 * pulse) * alpha);
                moonHalo.addColorStopRGBA(1.0, 0.35, 0.55, 0.90, 0.00);
            }
            cr.setSource(moonHalo);
            cr.arc(cx, cy, haloRadius, 0, 2 * Math.PI);
            cr.fill();
        }

        // Dark moon disk background
        if (isLight) {
            cr.setSourceRGBA(0.24, 0.30, 0.42, 0.90 * alpha);
        } else {
            cr.setSourceRGBA(0.14, 0.18, 0.26, 0.95 * alpha);
        }
        cr.arc(cx, cy, r, 0, 2 * Math.PI);
        cr.fill();

        const phase = ((day - 1) % 30) / 29.53;
        cr.setSourceRGBA(isLight ? 0.96 : 0.92, isLight ? 0.98 : 0.96, 1.0, 0.98 * alpha);

        if (day >= 13 && day <= 16) {
            // Full Moon (Purnama)
            cr.arc(cx, cy, r, 0, 2 * Math.PI);
            cr.fill();
        } else if (day > 1 && day < 13) {
            // Waxing: right side lit (Sabit Awal -> Kuartil 1 -> Cembung Awal)
            cr.arc(cx, cy, r, -Math.PI / 2, Math.PI / 2);
            const cosVal = Math.cos(2 * Math.PI * phase);
            for (let t = 25; t >= -25; t--) {
                const yRel = (t / 25.0) * r;
                const xRel = cosVal * Math.sqrt(Math.max(0, r * r - yRel * yRel));
                cr.lineTo(cx + xRel, cy + yRel);
            }
            cr.closePath();
            cr.fill();
        } else if (day > 16 && day < 29) {
            // Waning: left side lit (Cembung Akhir -> Kuartil 3 -> Sabit Akhir)
            cr.arc(cx, cy, r, Math.PI / 2, 3 * Math.PI / 2);
            const cosVal = Math.cos(2 * Math.PI * phase);
            for (let t = -25; t <= 25; t++) {
                const yRel = (t / 25.0) * r;
                const xRel = -cosVal * Math.sqrt(Math.max(0, r * r - yRel * yRel));
                cr.lineTo(cx + xRel, cy + yRel);
            }
            cr.closePath();
            cr.fill();
        }

        // Outer subtle silver/slate border
        cr.setLineWidth(1.2);
        if (isLight) {
            cr.setSourceRGBA(0.18, 0.25, 0.38, 0.45 * alpha);
        } else {
            cr.setSourceRGBA(1.0, 1.0, 1.0, 0.55 * alpha);
        }
        cr.arc(cx, cy, r, 0, 2 * Math.PI);
        cr.stroke();
    }

    _startSunAnimation() {
        this._stopSunAnimation();
        this._pulseAngle = 0;
        // Mode gerak dikurangi: tampilkan posisi akhir tanpa timer 60 fps.
        if (this._reducedMotion) {
            this._animProgress = 1.0;
            if (this._arcArea && this._arcArea.get_stage()) this._arcArea.queue_repaint();
            if (this._pBar && this._pBar.get_stage()) this._pBar.queue_repaint();
            return;
        }
        this._animProgress = 0;
        this._animStartTime = GLib.get_monotonic_time();
        const durationUs = 2400 * 1000; // 2400ms (2.4s) serene and majestic glide duration

        // Phase 1: High-framerate glide animation (60 FPS) with calm natural deceleration
        this._animTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 16, () => {
            if (!this.menu.isOpen) {
                this._animTimer = null;
                return GLib.SOURCE_REMOVE;
            }

            const nowUs = GLib.get_monotonic_time();
            const elapsedUs = nowUs - this._animStartTime;
            const rawP = Math.min(1.0, elapsedUs / durationUs);

            // Sine Ease-Out: smooth, calm glide across the sky
            this._animProgress = Math.sin((rawP * Math.PI) / 2);

            this._pulseAngle = (this._pulseAngle + 0.04) % (2 * Math.PI);

            if (this._arcArea && this._arcArea.get_stage()) {
                this._arcArea.queue_repaint();
            }
            if (this._pBar && this._pBar.get_stage()) {
                this._pBar.queue_repaint();
            }

            // Once glide reaches target, transition to Phase 2 (gentle breathing pulse)
            if (rawP >= 1.0) {
                this._animProgress = 1.0;
                this._stopSunAnimation();
                this._startBreathingPulse();
                return GLib.SOURCE_REMOVE;
            }

            return GLib.SOURCE_CONTINUE;
        });
    }

    _startBreathingPulse() {
        this._stopSunAnimation();
        this._animTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 50, () => {
            if (!this.menu.isOpen) {
                this._animTimer = null;
                return GLib.SOURCE_REMOVE;
            }
            this._pulseAngle = (this._pulseAngle + 0.08) % (2 * Math.PI);
            if (this._arcArea && this._arcArea.get_stage()) {
                this._arcArea.queue_repaint();
            }
            return GLib.SOURCE_CONTINUE;
        });
    }

    _stopSunAnimation() {
        if (this._animTimer) {
            GLib.Source.remove(this._animTimer);
            this._animTimer = null;
        }
    }

    _getQiblaWobbleOffset(progress) {
        const p = Math.max(0, Math.min(1, progress));
        if (p <= 0 || p >= 1) return 0;
        // Damped swing: right, left, right, then settle exactly on the Qibla bearing.
        return 28 * Math.exp(-3.4 * p) * Math.sin(2 * Math.PI * 1.85 * p);
    }

    _startQiblaCompassAnimation() {
        this._stopQiblaCompassAnimation();
        if (!this._qiblaCompassArea || !this.menu.isOpen || this._reducedMotion) return;
        this._qiblaCompassStartUs = GLib.get_monotonic_time();
        const durationUs = 2600 * 1000;
        this._qiblaCompassWobbleDeg = 0;
        this._qiblaCompassArea.queue_repaint();

        this._qiblaCompassTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 16, () => {
            if (!this.menu.isOpen || this._activeCardIndex !== 2) {
                this._qiblaCompassTimer = null;
                return GLib.SOURCE_REMOVE;
            }
            const elapsedUs = GLib.get_monotonic_time() - this._qiblaCompassStartUs;
            const progress = Math.min(1, elapsedUs / durationUs);
            this._qiblaCompassWobbleDeg = this._getQiblaWobbleOffset(progress);
            if (this._qiblaCompassArea && this._qiblaCompassArea.get_stage()) {
                this._qiblaCompassArea.queue_repaint();
            }
            if (progress >= 1) {
                this._qiblaCompassWobbleDeg = 0;
                this._qiblaCompassTimer = null;
                return GLib.SOURCE_REMOVE;
            }
            return GLib.SOURCE_CONTINUE;
        });
    }

    _stopQiblaCompassAnimation() {
        if (this._qiblaCompassTimer) {
            GLib.Source.remove(this._qiblaCompassTimer);
            this._qiblaCompassTimer = null;
        }
        this._qiblaCompassWobbleDeg = 0;
    }

    _onDestroy() {
        this._isDestroyed = true;
        this._stopSunAnimation();
        this._stopQiblaCompassAnimation();
        this._stopPanelPillLight();
        if (this._panelCountRow && this._panelPillAllocSignalId) {
            try {
                this._panelCountRow.disconnect(this._panelPillAllocSignalId);
            } catch (e) {}
        }
        this._panelPillAllocSignalId = null;
        this._configCache = null;
        this._todayScheduleCache?.clear();
        this._notifDone?.clear();
        if (this._scrollSnapTimer) {
            GLib.Source.remove(this._scrollSnapTimer);
            this._scrollSnapTimer = null;
        }
        if (this._timeoutId) {
            GLib.Source.remove(this._timeoutId);
            this._timeoutId = null;
        }
        if (this._settings && this._settingsChangedId) {
            this._settings.disconnect(this._settingsChangedId);
            this._settingsChangedId = null;
        }
        if (this._ifaceSettings && this._ifaceSettingsChangedId) {
            this._ifaceSettings.disconnect(this._ifaceSettingsChangedId);
            this._ifaceSettingsChangedId = null;
        }
        if (this._ifaceSettings && this._ifaceAnimChangedId) {
            this._ifaceSettings.disconnect(this._ifaceAnimChangedId);
            this._ifaceAnimChangedId = null;
        }
        if (this._ifaceSettings && this._accentChangedId) {
            this._ifaceSettings.disconnect(this._accentChangedId);
            this._accentChangedId = null;
        }
        this._ifaceSettings = null;
        if (this._a11ySettings && this._a11yChangedId) {
            this._a11ySettings.disconnect(this._a11yChangedId);
            this._a11yChangedId = null;
        }
        this._a11ySettings = null;
        this._notifSettings = null;
        if (this.menu && this._menuOpenChangedId) {
            this.menu.disconnect(this._menuOpenChangedId);
            this._menuOpenChangedId = null;
        }
        if (this._cancellable) {
            this._cancellable.cancel();
            this._cancellable = null;
        }
        if (this._httpRetryTimers) {
            for (const id of this._httpRetryTimers) {
                try {
                    GLib.Source.remove(id);
                } catch (e) {}
            }
            this._httpRetryTimers.clear();
        }
        this._httpBackoff?.clear();
        if (this._httpSession) {
            this._httpSession.abort();
            this._httpSession = null;
        }
        this._settings = null;
        this._extension = null;
        this._ringArea = null;
        this._panelCountRow = null;
        this._panelPillLightTimer = null;
        this._panelPillArea = null;
        this._panelTextBox = null;
        this._panelNameLabel = null;
        this._panelTimeLabel = null;
        this._panelCountLabel = null;
        this._calCellButtons = null;
        this._lastPanelRgb = null;
        this._lastRingForegroundKey = null;
        this._cardPrayerInfo = null;
        this._cardHeaderDateLabel = null;
        this._countdownLabel = null;
        this._fetchingMonths = null;
        this._fetchingHijri = null;
        this._fetchingQibla = null;
        this._fetchingWeather = null;
        this._fetchingAdm4 = null;
        this._todayScheduleCache = null;
        this._notifDone = null;
        this._prayerCard = null;
        this._calendarCard = null;
        this._qiblaCard = null;
        this._calGridBox = null;
        this._calDetailBox = null;
        this._calDetailDateLabel = null;
        this._calDetailHijriLabel = null;
        this._calDetailBadge = null;
        this._calPrayerLabels = {};
        this._calPrayerNameLabels = {};
        this._calMonthTitleLabel = null;
        this._calHijriSubtitleLabel = null;
        this._carouselViewport = null;
        this._orderedPages = [];
        this._qiblaCompassArea = null;
        this._qiblaCompassTimer = null;
        this._qiblaCompassWobbleDeg = 0;
        super._onDestroy();
    }

    _getPanelIdleInterval(config) {
        const mode = config ? (config.PANEL_MODE || 'full') : 'full';
        // Mode nama + jam tetap memakai 10 detik agar pemeriksaan notifikasi tidak terlambat.
        if (mode === 'name-time') return 10;
        return config && config.PANEL_DATE_ROTATION ? 10 : 30;
    }

    _scheduleTimer(intervalSeconds = 30) {
        if (this._timeoutId) {
            GLib.Source.remove(this._timeoutId);
            this._timeoutId = null;
        }
        this._currentTimerInterval = intervalSeconds;
        if (intervalSeconds === 1) {
            // Align 1s ticks right past wall-clock second boundary so 00m 01s -> 00m 00s never lags
            const nowMs = Math.floor(GLib.DateTime.new_now_local().get_microsecond() / 1000);
            const delayMs = Math.max(50, 1025 - nowMs);
            const token = ++this._timerToken;
            this._timeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, delayMs, () => {
                // Hanya source aktif yang boleh memproses tick; bila timer sudah diganti
                // (_timerToken berubah), source tua diabaikan.
                if (token !== this._timerToken) return GLib.SOURCE_REMOVE;
                this._timeoutId = null;
                if (this._isDestroyed) return GLib.SOURCE_REMOVE;
                try {
                    this._tick();
                } catch (e) {
                    logError(e, 'sholat-next: _tick gagal');
                }
                if (!this._isDestroyed && this._currentTimerInterval === 1 && token === this._timerToken && !this._timeoutId) {
                    this._scheduleTimer(1);
                }
                return GLib.SOURCE_REMOVE;
            });
        } else {
            const token = ++this._timerToken;
            this._timeoutId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, intervalSeconds, () => {
                if (token !== this._timerToken || this._isDestroyed) return GLib.SOURCE_REMOVE;
                this._timeoutId = null;
                try {
                    this._tick();
                } catch (e) {
                    logError(e, 'sholat-next: _tick gagal');
                }
                // Bila _tick tidak memasang timer baru (irama 10/30 detik berlanjut), sambung
                // rantai. Bila _tick sudah menjadwalkan (mis. 1 detik), token berubah -> lewati.
                if (!this._isDestroyed && token === this._timerToken && !this._timeoutId) {
                    this._scheduleTimer(this._currentTimerInterval || intervalSeconds);
                }
                return GLib.SOURCE_REMOVE;
            });
        }
    }

    _getCacheBase() {
        return GLib.build_filenamev([GLib.get_user_cache_dir(), 'sholat']);
    }

    _getScheduleCacheBase(config) {
        const source = scheduleCacheSource(config);
        const key = GLib.compute_checksum_for_string(GLib.ChecksumType.SHA256, JSON.stringify(source), -1);
        return GLib.build_filenamev([this._getCacheBase(), 'schedules', key]);
    }

    _getHijriCacheBase(config) {
        return config.LOCATION_MODE !== 'coords' && (config.COUNTRY || 'ID') === 'ID'
            ? this._getCacheBase()
            : this._getScheduleCacheBase(config);
    }

    _isFridayDate(dateObj = null) {
        if (dateObj instanceof Date) {
            return dateObj.getDay() === 5;
        }
        if (dateObj && typeof dateObj.get_day_of_week === 'function') {
            return dateObj.get_day_of_week() === 5;
        }
        return GLib.DateTime.new_now_local().get_day_of_week() === 5;
    }

    _getDhuhaTime(sched, config, dateStr = null) {
        if (!sched) return '--:--';
        let rawDhuha = sched.dhuha || null;

        // If daily cache predates dhuha field, check month.json (MyQuran includes dhuha)
        if (!rawDhuha && dateStr) {
            const ym = dateStr.substring(0, 7);
            const monthPath = GLib.build_filenamev([this._getScheduleCacheBase(config), ym, 'month.json']);
            if (GLib.file_test(monthPath, GLib.FileTest.EXISTS)) {
                const [ok, bytes] = GLib.file_get_contents(monthPath);
                if (ok) {
                    try {
                        const data = JSON.parse(new TextDecoder().decode(bytes));
                        const found = (data?.data?.jadwal || []).find(item => item.date === dateStr);
                        if (found && found.dhuha) {
                            rawDhuha = found.dhuha;
                        }
                    } catch (e) {}
                }
            }
        }

        // Universal fallback (Aladhan / international): ~20 min after Terbit
        if (!rawDhuha && sched.terbit && sched.terbit !== '--:--') {
            rawDhuha = this._adjustTime(sched.terbit, 20);
        }

        if (!rawDhuha) return '--:--';
        return this._adjustTime(rawDhuha, config.KOREKSI_DHUHA || 0);
    }

    _getImsakTime(sched, config, dateStr = null) {
        if (!sched) return '--:--';
        let rawImsak = sched.imsak || null;

        // Cache harian lama belum punya imsak: coba month.json lalu subuh - 10 menit.
        if (!rawImsak && dateStr) {
            const ym = dateStr.substring(0, 7);
            const monthPath = GLib.build_filenamev([this._getScheduleCacheBase(config), ym, 'month.json']);
            if (GLib.file_test(monthPath, GLib.FileTest.EXISTS)) {
                const [ok, bytes] = GLib.file_get_contents(monthPath);
                if (ok) {
                    try {
                        const data = JSON.parse(new TextDecoder().decode(bytes));
                        const found = (data?.data?.jadwal || []).find(item => item.date === dateStr);
                        if (found && found.imsak) rawImsak = found.imsak;
                    } catch (e) {}
                }
            }
        }
        if (!rawImsak && sched.subuh && sched.subuh !== '--:--') {
            rawImsak = this._adjustTime(sched.subuh, -10);
        }
        return rawImsak || '--:--';
    }

    _buildPrayerList(config, schedule, loc, targetDate = null) {
        const isFriday = this._isFridayDate(targetDate);
        const dzuhurLabel = isFriday ? loc.prayerNames.jumat : loc.prayerNames.dzuhur;
        const prayerList = [
            { id: 'subuh', name: loc.prayerNames.subuh, adj: config.KOREKSI_SUBUH || 0, normX: 0.04, isFardhu: true },
            { id: 'terbit', name: loc.prayerNames.terbit, adj: config.KOREKSI_TERBIT || 0, normX: 0.22, isFardhu: false },
            { id: 'dzuhur', name: dzuhurLabel, adj: config.KOREKSI_DZUHUR || 0, normX: 0.50, isFardhu: true },
            { id: 'ashar', name: loc.prayerNames.ashar, adj: config.KOREKSI_ASHAR || 0, normX: 0.72, isFardhu: true },
            { id: 'maghrib', name: loc.prayerNames.maghrib, adj: config.KOREKSI_MAGHRIB || 0, normX: 0.88, isFardhu: true },
            { id: 'isya', name: loc.prayerNames.isya, adj: config.KOREKSI_ISYA || 0, normX: 0.96, isFardhu: true },
        ];
        prayerList.forEach(p => {
            const raw = schedule ? (schedule[p.id] || '00:00') : '00:00';
            p.time = this._adjustTime(raw, p.adj);
            p.minutes = this._toMinutes(p.time);
        });
        return prayerList;
    }

    _syncPanelLayout(isRtl, mode = 'full') {
        if (!this._box || !this._panelTextBox) return;
        // Kelas font & susunan anak hanya perlu diubah saat arah bahasa atau mode panel berubah.
        const layoutKey = `${isRtl}:${mode}`;
        if (this._panelLayoutKey === layoutKey) return;
        this._panelLayoutKey = layoutKey;
        this._panelIsRtl = isRtl;
        this._panelMode = mode;

        if (isRtl) {
            this._box.add_style_class_name('sholat-font-ar');
        } else {
            this._box.remove_style_class_name('sholat-font-ar');
        }

        this._box.remove_all_children();
        this._panelTextBox.remove_all_children();

        // Mode panel: full = ring + nama + jam + hitung mundur; name-time = nama + jam;
        // ring-countdown = ring + hitung mundur.
        const showRing = mode !== 'name-time';
        const showName = mode !== 'ring-countdown';
        const showTime = mode !== 'ring-countdown';
        const showCount = mode !== 'name-time';

        // Susunan logical: [ring] [nama][jam][baris hitung mundur]; pada RTL urutan dibalik.
        // Baris hitung mundur (_panelCountRow) berisi label + (saat urgent) St.DrawingArea pill),
        // karena CSS border/box-shadow pada St.Label di top bar tidak andal dirender.
        const textChildren = [];
        if (showName) textChildren.push(this._panelNameLabel);
        if (showTime) textChildren.push(this._panelTimeLabel);
        if (showCount) textChildren.push(this._panelCountRow);
        if (isRtl) textChildren.reverse();
        for (const child of textChildren) {
            this._panelTextBox.add_child(child);
        }

        const boxChildren = isRtl
            ? [this._panelTextBox, this._ringArea]
            : [this._ringArea, this._panelTextBox];
        for (const child of boxChildren) {
            if (child === this._ringArea && !showRing) continue;
            this._box.add_child(child);
        }
    }

    _getNextPrayerInfo(config = null) {
        const cfg = config || this._readConfigFile();
        const now = GLib.DateTime.new_now_local();
        const date = now.format('%Y-%m-%d');
        const schedule = this._readTodaySchedule(date, cfg);
        const loc = getLocale(cfg);
        const prayerList = this._buildPrayerList(cfg, schedule, loc, now);

        const nowSecInDay = now.get_hour() * 3600 + now.get_minute() * 60 + now.get_second();
        let nextIdx = prayerList.findIndex(p => p.minutes * 60 > nowSecInDay);
        let isTomorrowSubuh = false;
        let hasTomorrowSubuh = false;
        let nextP = null;
        let diffSec = 0;

        if (nextIdx === -1) {
            nextIdx = 0;
            isTomorrowSubuh = true;
            const tomorrow = now.add_days(1);
            const tomorrowYMD = tomorrow ? tomorrow.format('%Y-%m-%d') : null;
            const tomorrowSched = tomorrowYMD ? this._readScheduleForDate(tomorrowYMD, cfg) : null;
            hasTomorrowSubuh = /^\d{2}:\d{2}$/.test(tomorrowSched?.subuh ?? '');
            const subuhRaw = hasTomorrowSubuh ? tomorrowSched.subuh : schedule?.subuh;
            const subuhTime = subuhRaw ? this._adjustTime(subuhRaw, cfg.KOREKSI_SUBUH || 0) : prayerList[0].time;
            const subuhMin = this._toMinutes(subuhTime);
            nextP = { ...prayerList[0], time: subuhTime, minutes: subuhMin };
            diffSec = (86400 - nowSecInDay) + (subuhMin * 60);
        } else {
            nextP = prayerList[nextIdx];
            diffSec = (nextP.minutes * 60) - nowSecInDay;
        }

        const prevIdx = (nextIdx - 1 + prayerList.length) % prayerList.length;
        const prevSecInDay = prayerList[prevIdx].minutes * 60;
        const targetSecInDay = nextP.minutes * 60;
        const totalSpanSec = (targetSecInDay - prevSecInDay + 86400) % 86400;
        const elapsedSec = (nowSecInDay - prevSecInDay + 86400) % 86400;
        const progress = totalSpanSec > 0 ? Math.max(0, Math.min(1, elapsedSec / totalSpanSec)) : 0;

        return { config: cfg, loc, schedule, now, date, prayerList, nextP, nextIdx, diffSec, isTomorrowSubuh, hasTomorrowSubuh, progress };
    }

    _formatCountdownClock(diffSec) {
        return formatCountdownClock(diffSec);
    }

    _formatPanelCountdown(diffSec) {
        // Panel memakai HH:MM:SS; mode hemat daya memakai HH:MM tanpa mengubah kartu.
        const config = this._readConfigFile();
        if (config.PANEL_SHOW_SECONDS === false) {
            return formatCountdownShort(diffSec);
        }
        return this._formatCountdownClock(diffSec);
    }

    _formatCardCountdown({ schedule, loc, diffSec }) {
        if (!schedule) return '';
        const clock = this._formatCountdownClock(diffSec);
        return loc.code === 'id' ? `${clock} lagi` : `${loc.inPrefix} ${clock}`;
    }

    _isCountdownTicking(diffSec) {
        return diffSec > 0;
    }

    _refreshOpenCardCountdown(info, updateHeader = true) {
        if (!this.menu.isOpen || !this._cardPrayerInfo) return false;
        const previous = this._cardPrayerInfo;
        if (previous.date !== info.date || Boolean(previous.schedule) !== Boolean(info.schedule) ||
            previous.nextP.id !== info.nextP.id || previous.nextP.time !== info.nextP.time) {
            this._buildMenu(info);
            return true;
        }
        this._cardPrayerInfo = info;
        this._countdownLabel.set_text(this._formatCardCountdown(info));
        this._pBar.queue_repaint();
        if (updateHeader) {
            const { config, loc, now } = info;
            const dayName = loc.dayNames[now.get_day_of_week() % 7];
            const monthName = loc.gregorianMonths[now.get_month()];
            const month = config.LANGUAGE === 'ar' ? monthName : monthName.substring(0, 3);
            this._cardHeaderDateLabel.set_text(`${dayName} ${now.get_day_of_month()} ${month} ${now.get_year()}  ${now.format('%H:%M')}`);
        }
        return false;
    }

    _syncOpenPrayerCard(info) {
        this._refreshOpenCardCountdown(info);
    }

    // Kustomisasi tampilan panel: ukuran font (ring ikut menyesuaikan) dan opasitas isi.
    // Nilai di-clamp agar setelan lama/rusak tidak membuat panel terlalu besar atau tak terlihat.
    _applyPanelAppearance(config) {
        const rawScale = Number(config.PANEL_FONT_SCALE);
        const scale = Number.isFinite(rawScale)
            ? Math.min(130, Math.max(85, Math.round(rawScale)))
            : 100;
        const rawOpacity = Number(config.PANEL_OPACITY);
        const opacity = Number.isFinite(rawOpacity)
            ? Math.min(100, Math.max(50, Math.round(rawOpacity)))
            : 100;

        if (this._lastPanelFontScale !== scale) {
            this._lastPanelFontScale = scale;
            const fontSize = scale === 100 ? '' : `font-size: ${(scale / 100).toFixed(2)}em;`;
            for (const label of [this._panelNameLabel, this._panelTimeLabel, this._panelCountLabel]) {
                if (label) label.style = fontSize;
            }
            if (this._ringArea && typeof this._ringArea.set_size === 'function') {
                const ringSize = Math.round(18 * scale / 100);
                this._ringArea.set_size(ringSize, ringSize);
                if (this._ringArea.get_stage()) this._ringArea.queue_repaint();
            }
        }

        if (this._lastPanelOpacity !== opacity) {
            this._lastPanelOpacity = opacity;
            if (this._box) this._box.opacity = Math.round(255 * opacity / 100);
        }
    }

    _renderPanelWidget(info, showDate = false) {
        if (this._isDestroyed || !this._panelTextBox) return;

        const { config, loc, schedule, now, nextP, diffSec, progress } = info;
        this._applyPanelAppearance(config);
        const panelMode = config.PANEL_MODE || 'full';
        const isUrgent = !!(schedule && diffSec <= 600 && diffSec > 0 && nextP.id !== 'terbit');
        const actuallyShowDate = Boolean(panelMode !== 'name-time' && schedule && !isUrgent
            && config.PANEL_DATE_ROTATION && showDate);

        this._panelProgress = schedule ? progress : 0;
        this._panelUrgent = isUrgent;
        if (this._ringArea && this._ringArea.get_stage()) {
            this._ringArea.queue_repaint();
        }

        const applyText = () => {
            if (this._isDestroyed || !this._panelNameLabel) return;
            const isAr = (config.LANGUAGE === 'ar');
            this._syncPanelLayout(isAr, panelMode);
            // Guard text/style: hindari relayout & parse ulang tema untuk nilai yang tidak berubah.
            const setText = (label, text) => {
                if (label.text !== text) label.set_text(text);
            };
            const setStyleClass = (label, cls) => {
                if (label.style_class !== cls) label.style_class = cls;
            };

            let a11yName = '';
            if (!schedule) {
                setText(this._panelNameLabel, loc.loading);
                setStyleClass(this._panelNameLabel, 'sholat-panel-name');
                if (!this._panelNameLabel.visible) this._panelNameLabel.visible = true;
                if (this._panelTimeLabel.visible) this._panelTimeLabel.visible = false;
                if (this._panelCountRow.visible) this._panelCountRow.visible = false;
                if (this._panelCountLabel.visible) this._panelCountLabel.visible = false;
                this._panelDateMode = false;
                this._panelUrgent = false;
                this._setA11yName(this, loc.a11y.panelLoading);
                this._applyPanelPill();
                return;
            }

            if (actuallyShowDate) {
                const dayName = loc.dayNames[now.get_day_of_week() % 7];
                const mName = isAr ? loc.gregorianMonths[now.get_month()] : loc.gregorianMonths[now.get_month()].substring(0, 3);
                const masehiStr = `${dayName}, ${now.get_day_of_month()} ${mName} ${now.get_year()}`;
                const hijriStr = this._readHijriDate(config.KOREKSI_HIJRI, config) || '';
                a11yName = loc.a11y.panelDate(masehiStr, hijriStr);

                setText(this._panelNameLabel, masehiStr);
                setStyleClass(this._panelNameLabel, 'sholat-panel-name');
                if (!this._panelNameLabel.visible) this._panelNameLabel.visible = true;

                if (this._panelTimeLabel.visible) this._panelTimeLabel.visible = false;

                setText(this._panelCountLabel, hijriStr);
                setStyleClass(this._panelCountLabel, 'sholat-panel-hijri');
                const showHijri = Boolean(hijriStr);
                if (this._panelCountLabel.visible !== showHijri) this._panelCountLabel.visible = showHijri;
                if (this._panelCountRow.visible !== showHijri) this._panelCountRow.visible = showHijri;
                // Mode tanggal: hijriah di label hitung mundur, tanpa pill/latar.
                this._panelDateMode = true;
                this._panelUrgent = false;
            } else {
                setText(this._panelNameLabel, nextP.name);
                setStyleClass(this._panelNameLabel, 'sholat-panel-name');
                if (!this._panelNameLabel.visible) this._panelNameLabel.visible = true;

                setText(this._panelTimeLabel, nextP.time);
                setStyleClass(this._panelTimeLabel, 'sholat-panel-time');
                if (!this._panelTimeLabel.visible) this._panelTimeLabel.visible = true;

                const countdownText = this._formatPanelCountdown(diffSec);
                setText(this._panelCountLabel, countdownText);
                setStyleClass(
                    this._panelCountLabel,
                    isUrgent ? 'sholat-panel-countdown-urgent' : 'sholat-panel-countdown'
                );
                if (!this._panelCountLabel.visible) this._panelCountLabel.visible = true;
                if (!this._panelCountRow.visible) this._panelCountRow.visible = true;
                this._panelDateMode = false;
                // Jangan reset fase denyut di sini: _tick sudah memajukannya; hanya reset bila keluar jendela.
                if (!isUrgent) this._panelUrgentPhase = 0;
                this._panelUrgent = isUrgent;
                a11yName = loc.a11y.panel(
                    nextP.name,
                    nextP.time,
                    panelMode === 'name-time' ? '' : countdownText
                );
            }
            this._setA11yName(this, a11yName);
            this._applyPanelPill();
        };

        const modeChanged = (this._lastPanelModeIsDate !== null && this._lastPanelModeIsDate !== actuallyShowDate);
        this._lastPanelModeIsDate = actuallyShowDate;

        if (modeChanged && this._panelTextBox.get_stage() && !this._reducedMotion) {
            this._panelTextBox.remove_all_transitions();
            this._panelTextBox.ease({
                opacity: 0,
                duration: 120,
                mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                onComplete: () => {
                    if (this._isDestroyed) return;
                    applyText();
                    this._panelTextBox.ease({
                        opacity: 255,
                        duration: 160,
                        mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                    });
                },
            });
        } else {
            if (modeChanged) this._panelTextBox.opacity = 255;
            applyText();
        }
    }

    _tick() {
        const info = this._getNextPrayerInfo();
        const { config, schedule, nextP } = info;
        const prayerChanged = Boolean(this._lastTickPrayerId && nextP && this._lastTickPrayerId !== nextP.id);
        this._lastTickPrayerId = nextP ? nextP.id : null;

        // Jaminan anti-"macet": bila sumber sisa tersendat (nilai mentahnya sama dengan tick
        // sebelumnya), sisa yang ditampilkan tetap maju 1 detik per tick. Begitu sumber maju lagi
        // layar langsung kembali sinkron, dan pengetatan tetap di sini saja agar _tick berikutnya
        // tetap terpanggil tiap 1 detik.
        const wallSec = Math.floor(Date.now() / 1000);
        const rawDiff = info.diffSec;
        let diffSec = rawDiff;
        const sourceFrozen = this._lastRawDiffSec !== null && rawDiff === this._lastRawDiffSec && rawDiff > 1;
        if (sourceFrozen) {
            const prev = this._displayDiffSec ?? this._lastShownDiffSec ?? rawDiff;
            this._displayDiffSec = Math.max(1, prev - 1);
            diffSec = this._displayDiffSec;
        } else {
            this._displayDiffSec = rawDiff;
        }
        this._lastTickWallSec = wallSec;
        this._lastRawDiffSec = rawDiff;
        if (diffSec !== rawDiff) info.diffSec = diffSec;
        this._lastShownDiffSec = diffSec;

        const isTicking = !!(schedule && (config.PANEL_MODE || 'full') !== 'name-time'
            && this._isCountdownTicking(diffSec));

        if (isTicking) {
            // Sisa > 0: hitung mundur HH:MM:SS berdetak per detik; rotasi tanggal dijeda.
            // Bila irama masih 10/30 detik (mis. timer bawaan setelah boot), langsung ganti 1 dtk.
            if (this._currentTimerInterval !== 1) {
                this._scheduleTimer(1);
            }
            this._panelShowDate = false;
            // Fase denyut hanya maju di jendela 10 menit agar denyutan tidak melompat saat masuk.
            const inUrgentWindow = diffSec <= 600 && nextP && nextP.id !== 'terbit';
            if (inUrgentWindow && !this._reducedMotion) {
                this._panelUrgentPhase = (this._panelUrgentPhase || 0) + 1;
            } else {
                this._panelUrgentPhase = 0;
            }
            try {
                this._renderPanelWidget(info, false);
                this._syncOpenPrayerCard(info);
                this._checkNotifications(info);
            } catch (e) {
                logError(e, 'sholat-next: render hitung mundur gagal');
            }
        } else {
            // Tepat adzan (sisa 0): kembali ke irama 10/30 detik dan rotasi tanggal.
            if (this._currentTimerInterval === 1) {
                this._scheduleTimer(this._getPanelIdleInterval(config));
            }
            // Exact prayer rollover or normal 10s/30s cadence: ALWAYS update immediately (no early return)
            if (prayerChanged || !config.PANEL_DATE_ROTATION || (config.PANEL_MODE || 'full') === 'name-time') {
                this._panelShowDate = false;
            } else {
                this._panelShowDate = !this._panelShowDate;
            }
            if (prayerChanged) {
                this._notified10Min = {};
            }

            this._update(info);

            if (prayerChanged && this.menu.isOpen && !this._cardPrayerInfo) {
                this._buildMenu(info);
            }
        }
    }

    _toMinutes(timeStr) {
        return toMinutes(timeStr);
    }

    _adjustTime(timeStr, minutes) {
        return adjustTime(timeStr, minutes);
    }

    _playChime() {
        if (this._isDestroyed || !this._extension) return;
        try {
            const player = global.display.get_sound_player();
            if (!player) return;
            const description = 'Sholat Next Prayer Sound';
            const customPath = (this._readConfigFile().ADHAN_FILE || '').trim();
            if (customPath && GLib.file_test(customPath, GLib.FileTest.EXISTS)) {
                player.play_from_file(
                    Gio.File.new_for_path(customPath),
                    description,
                    this._cancellable || null
                );
                return;
            }
            const chimeFile = this._extension.dir.get_child('assets').get_child('chime.wav');
            if (chimeFile.query_exists(null)) {
                player.play_from_file(chimeFile, description, this._cancellable || null);
            } else {
                player.play_from_theme('complete', description, this._cancellable || null);
            }
        } catch (e) {
            // Ignore audio playback errors gracefully
        }
    }

    _getNotifPreMinutes(config) {
        const raw = Number(config.NOTIF_PRE_MINUTES);
        return Number.isFinite(raw) ? Math.min(30, Math.max(0, Math.round(raw))) : 10;
    }

    _getSnoozeMinutes(config) {
        const raw = Number(config.NOTIF_SNOOZE_MINUTES);
        return Number.isFinite(raw) ? Math.min(120, Math.max(5, Math.round(raw))) : 30;
    }

    // GNOME "Do Not Disturb" memetakan show-banners=false.
    _isDndActive() {
        if (!this._notifSettings) return false;
        try {
            return !this._notifSettings.get_boolean('show-banners');
        } catch (e) {
            return false;
        }
    }

    _checkNotifications(info) {
        const { config, loc, schedule, now, prayerList, nextP, diffSec, hasTomorrowSubuh } = info;
        if (!schedule) return;
        // Snooze dari menu cepat: tidak ada notifikasi/chime sampai waktu tunda habis.
        if (this._snoozeUntilMs && Date.now() < this._snoozeUntilMs) return;

        const cacheBase = this._getCacheBase();
        const notifDir = GLib.build_filenamev([cacheBase, 'notified']);
        const todayYMD = now.format('%Y-%m-%d');

        // Reset cache memori saat ganti hari agar ukurannya tetap kecil sepanjang uptime.
        if (this._notifDayKey !== todayYMD) {
            this._notifDayKey = todayYMD;
            this._notifDone = new Set();
        }
        if (!this._notifDone) this._notifDone = new Set();
        const done = this._notifDone;
        let dirReady = false;

        const checkFlag = (key) => {
            if (done.has(key)) return true;
            if (GLib.file_test(GLib.build_filenamev([notifDir, key]), GLib.FileTest.EXISTS)) {
                done.add(key);
                return true;
            }
            return false;
        };
        const writeFlag = (key) => {
            if (!dirReady) {
                GLib.mkdir_with_parents(notifDir, 0o755);
                dirReady = true;
            }
            GLib.file_set_contents(GLib.build_filenamev([notifDir, key]), '1');
            done.add(key);
        };

        const nowSecInDay = now.get_hour() * 3600 + now.get_minute() * 60 + now.get_second();
        const enabled = config.NOTIF_ENABLED !== false;
        const chimeEnabled = config.CHIME_ENABLED !== false;
        const preMin = this._getNotifPreMinutes(config);
        const preWindowSec = preMin * 60;
        const dnd = this._isDndActive();
        let shouldPlayChime = false;

        // 1. Pengingat sebelum & tepat saat 5 sholat fardhu.
        // Pemeriksaan flag (stat file) hanya dilakukan di jendela waktu yang relevan
        // (preMin sebelum / 20 menit sesudah), dan hasilnya di-cache di Set memori.
        // Saat Jangan Ganggu aktif, flag tidak ditulis agar pengingat bisa muncul
        // kembali setelah mode tersebut dimatikan (bila masih dalam jendela).
        for (const p of prayerList) {
            if (!p.isFardhu || !p.time || p.time === '--:--') continue;
            const pSec = p.minutes * 60;
            const diffToPrayer = pSec - nowSecInDay;
            const elapsedSincePrayer = nowSecInDay - pSec;

            if (preMin > 0 && diffToPrayer <= preWindowSec && diffToPrayer > 0) {
                const key = `${todayYMD}-${p.id}-${preMin}min`;
                if (!checkFlag(key)) {
                    if (!enabled) {
                        writeFlag(key);
                    } else if (!dnd) {
                        Main.notify(loc.notif.preTitle, loc.notif.preBody(p.name, p.time, preMin));
                        if (chimeEnabled) shouldPlayChime = true;
                        writeFlag(key);
                    }
                }
            }

            if (elapsedSincePrayer >= 0 && elapsedSincePrayer <= 1200) {
                const key = `${todayYMD}-${p.id}`;
                if (!checkFlag(key)) {
                    if (!enabled) {
                        writeFlag(key);
                    } else if (!dnd) {
                        Main.notify(loc.notif.exactTitle, loc.notif.exactBody(p.name, p.time));
                        if (chimeEnabled) shouldPlayChime = true;
                        writeFlag(key);
                    }
                }
            }
        }

        // 2. Pengingat sebelum Subuh keesokan hari (dekat tengah malam).
        if (preMin > 0 && hasTomorrowSubuh && diffSec <= preWindowSec && diffSec > 0) {
            const tomorrow = now.add_days(1);
            const tomorrowYMD = tomorrow ? tomorrow.format('%Y-%m-%d') : null;
            if (tomorrowYMD) {
                const key = `${tomorrowYMD}-subuh-${preMin}min`;
                if (!checkFlag(key)) {
                    if (!enabled) {
                        writeFlag(key);
                    } else if (!dnd) {
                        Main.notify(loc.notif.preTitle, loc.notif.preBody(nextP.name, nextP.time, preMin));
                        if (chimeEnabled) shouldPlayChime = true;
                        writeFlag(key);
                    }
                }
            }
        }

        if (shouldPlayChime) {
            this._playChime();
        }
    }

    _markNetworkFailure(error) {
        const wasOffline = this._networkOffline;
        this._networkOffline = true;
        this._lastNetworkErrorAt = Date.now();
        this._lastNetworkError = error ? String(error.message || error) : '';
        if (!wasOffline) {
            GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
                if (!this._isDestroyed) this._buildMenu();
                return GLib.SOURCE_REMOVE;
            });
        }
    }

    _markNetworkSuccess() {
        if (!this._networkOffline) return;
        this._networkOffline = false;
        this._lastNetworkErrorAt = 0;
        this._lastNetworkError = '';
        GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
            if (this._isDestroyed) return GLib.SOURCE_REMOVE;
            this._update();
            this._buildMenu();
            return GLib.SOURCE_REMOVE;
        });
    }

    // Coba ulang semua permintaan yang sedang ditahan backoff.
    _retryNow() {
        this._httpBackoff?.clear();
        this._networkOffline = false;
        this._lastNetworkErrorAt = 0;
        this._lastNetworkError = '';
        this._update();
        this._buildMenu();
    }

    // Baris status offline + tombol coba lagi di popover.
    _appendOfflineNotice(loc) {
        if (!this._networkOffline) return null;
        const item = new PopupMenu.PopupMenuItem(loc.offlineNotice, {
            reactive: false,
            can_focus: false,
        });
        item.label.style = 'font-size: 0.85em; opacity: 0.9;';
        this._section.addMenuItem(item);

        const retryItem = new PopupMenu.PopupMenuItem(loc.retryNow);
        retryItem.connect('activate', () => this._retryNow());
        this._section.addMenuItem(retryItem);
        this._section.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        return item;
    }

    _httpGetJson(url, onSuccess, onError, headers = null, options = null) {
        if (this._isDestroyed || !this._httpSession || !this._cancellable) return;
        const opts = options || {};
        const attempt = opts._attempt || 1;
        const maxAttempts = opts._maxAttempts || RETRY_MAX_ATTEMPTS;

        // URL yang baru gagal final ditahan sampai cooldown backoff selesai.
        if (this._httpBackoff && this._httpBackoff.isBlocked(url, Date.now())) {
            GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
                if (!this._isDestroyed && onError) onError(new Error('backoff'));
                return GLib.SOURCE_REMOVE;
            });
            return;
        }

        const fail = (error, retryable = true) => {
            if (this._isDestroyed) return;
            if (retryable && attempt < maxAttempts) {
                const delayMs = retryDelayMs(attempt - 1);
                const id = GLib.timeout_add(GLib.PRIORITY_DEFAULT, delayMs, () => {
                    this._httpRetryTimers?.delete(id);
                    if (!this._isDestroyed) {
                        this._httpGetJson(url, onSuccess, onError, headers, {
                            ...opts,
                            _attempt: attempt + 1,
                        });
                    }
                    return GLib.SOURCE_REMOVE;
                });
                this._httpRetryTimers?.add(id);
                return;
            }
            this._httpBackoff?.failure(url, Date.now());
            this._markNetworkFailure(error);
            if (onError) onError(error);
        };

        try {
            const msg = Soup.Message.new('GET', url);
            if (headers) {
                const reqHeaders = msg.get_request_headers();
                for (const [k, v] of Object.entries(headers)) {
                    reqHeaders.append(k, v);
                }
            }
            this._httpSession.send_and_read_async(
                msg,
                GLib.PRIORITY_DEFAULT,
                this._cancellable,
                (session, res) => {
                    if (this._isDestroyed) return;
                    try {
                        const bytes = session.send_and_read_finish(res);
                        const status = msg.get_status();
                        if (status !== Soup.Status.OK) {
                            fail(new Error(`HTTP ${status}`), isRetryableStatus(status));
                            return;
                        }
                        const text = new TextDecoder().decode(bytes.get_data());
                        let parsed;
                        try {
                            parsed = JSON.parse(text);
                        } catch (parseErr) {
                            fail(parseErr, true);
                            return;
                        }
                        this._httpBackoff?.success(url);
                        this._markNetworkSuccess();
                        onSuccess(parsed, text);
                    } catch (e) {
                        if (e && e.matches && e.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED)) {
                            if (onError) onError(e);
                            return;
                        }
                        fail(e, true);
                    }
                }
            );
        } catch (e) {
            fail(e, true);
        }
    }

    _update(info = null) {
        if (this._isDestroyed) return;

        info ??= this._getNextPrayerInfo();
        const { config, loc, schedule, now, nextP, diffSec } = info;
        if (!this._lastTickPrayerId && nextP) {
            this._lastTickPrayerId = nextP.id;
        }
        const year = now.get_year();
        const month = now.get_month();
        const ymd = info.date;

        // 1. Ensure current month schedule is cached (fetch via Soup if missing)
        if (!schedule) {
            this._fetchMonthScheduleAsync(year, month, config);
            this._renderPanelWidget(info, false);
            this._syncOpenPrayerCard(info);
            return;
        }

        // Prefetch next month near end of month so tomorrow's Subuh is seamless
        if (now.get_day_of_month() >= 25) {
            const nextMonthDate = now.add_days(7);
            if (nextMonthDate) {
                const nmYear = nextMonthDate.get_year();
                const nmMonth = nextMonthDate.get_month();
                const nmYM = `${nmYear}-${String(nmMonth).padStart(2, '0')}`;
                const nmMonthFile = GLib.build_filenamev([this._getScheduleCacheBase(config), nmYM, 'month.json']);
                if (!GLib.file_test(nmMonthFile, GLib.FileTest.EXISTS)) {
                    this._fetchMonthScheduleAsync(nmYear, nmMonth, config);
                }
            }
        }

        // 2. Deteksi perubahan zona waktu (bepergian) dan tawarkan lokasi tersimpan.
        this._checkTimezoneChange(config);

        // 3. Ensure Hijri cache for Indonesia
        if (config.LOCATION_MODE !== 'coords' && (config.COUNTRY || 'ID') === 'ID') {
            const offset = config.KOREKSI_HIJRI || 0;
            const hijriCache = GLib.build_filenamev([this._getCacheBase(), 'hijri', `${ymd}-${offset}.json`]);
            if (!GLib.file_test(hijriCache, GLib.FileTest.EXISTS)) {
                this._fetchTodayHijriAsync(ymd, offset);
            }
        }

        // 4. Evaluate desktop notifications
        this._checkNotifications(info);

        // 5. Sync timer cadence & update top panel widget
        // Sisa > 0 dan hitung mundur tampil -> debung 1 detik; selebihnya irama idle 10/30.
        const panelShowsCountdown = (config.PANEL_MODE || 'full') !== 'name-time';
        const desiredInterval = (diffSec > 0 && panelShowsCountdown)
            ? 1
            : this._getPanelIdleInterval(config);
        if (this._currentTimerInterval !== desiredInterval || !this._timeoutId) {
            this._scheduleTimer(desiredInterval);
        }
        this._renderPanelWidget(info, this._panelShowDate);

        if (this.menu.isOpen) {
            this._syncOpenPrayerCard(info);
        } else {
            this._buildMenu(info);
        }
    }

    _openSettings() {
        try {
            if (this._extension && typeof this._extension.openPreferences === 'function') {
                this._extension.openPreferences();
            }
        } catch (e) {
            console.error(`[SholatNext] Failed to open preferences: ${e}`);
        }
    }

    _migrateLegacyConfigIfNeeded() {
        if (!this._settings || this._settings.get_boolean('migrated-legacy')) return;

        const cfgPath = GLib.build_filenamev([GLib.get_user_config_dir(), 'sholat', 'config']);
        if (GLib.file_test(cfgPath, GLib.FileTest.EXISTS)) {
            const [ok, bytes] = GLib.file_get_contents(cfgPath);
            if (ok) {
                const str = new TextDecoder().decode(bytes);
                for (const line of str.split('\n')) {
                    const match = line.match(/^([A-Z_]+)=["']?(.*?)["']?$/);
                    if (!match) continue;
                    const [, key, val] = match;
                    switch (key) {
                        case 'CITY_ID': this._settings.set_string('city-id', val); break;
                        case 'CITY_NAME': this._settings.set_string('city-name', val); break;
                        case 'COUNTRY': this._settings.set_string('country', val); break;
                        case 'COUNTRY_NAME': this._settings.set_string('country-name', val); break;
                        case 'CALC_METHOD': this._settings.set_int('calc-method', parseInt(val, 10) || 4); break;
                        case 'LANGUAGE': this._settings.set_string('language', val); break;
                        case 'DISPLAY_MODE': this._settings.set_string('display-mode', val); break;
                        case 'KOREKSI_HIJRI': this._settings.set_int('koreksi-hijri', parseInt(val, 10) || 0); break;
                        case 'KOREKSI_SUBUH': this._settings.set_int('koreksi-subuh', parseInt(val, 10) || 0); break;
                        case 'KOREKSI_TERBIT': this._settings.set_int('koreksi-terbit', parseInt(val, 10) || 0); break;
                        case 'KOREKSI_DZUHUR': this._settings.set_int('koreksi-dzuhur', parseInt(val, 10) || 0); break;
                        case 'KOREKSI_ASHAR': this._settings.set_int('koreksi-ashar', parseInt(val, 10) || 0); break;
                        case 'KOREKSI_MAGHRIB': this._settings.set_int('koreksi-maghrib', parseInt(val, 10) || 0); break;
                        case 'KOREKSI_ISYA': this._settings.set_int('koreksi-isya', parseInt(val, 10) || 0); break;
                        case 'NOTIF_ENABLED': this._settings.set_boolean('notif-enabled', val !== 'false'); break;
                    }
                }
            }
        }
        this._settings.set_boolean('migrated-legacy', true);
    }

    _readConfigFile() {
        const s = this._settings;
        if (!s) {
            return {
                CITY_ID: '0606',
                CITY_NAME: 'KAB. SAROLANGUN',
                COUNTRY: 'ID',
                COUNTRY_NAME: 'Indonesia',
                CALC_METHOD: 4,
                LANGUAGE: 'id',
                DISPLAY_MODE: 'nusa',
                THEME_MODE: 'dark',
                PANEL_DATE_ROTATION: true,
                PANEL_MODE: 'full',
                PANEL_SHOW_SECONDS: true,
                PANEL_PILL_GLOW: true,
                PANEL_GLOW_FPS: 30,
                PANEL_FONT_SCALE: 100,
                PANEL_OPACITY: 100,
                WEATHER_ENABLED: true,
                BMKG_ADM4: '',
                BMKG_AREA_LABEL: '',
                LOCATION_MODE: 'city',
                LATITUDE: 0.0,
                LONGITUDE: 0.0,
                SAVED_LOCATIONS: '[]',
                AUTO_SWITCH_TIMEZONE: true,
                ASR_SCHOOL: 0,
                KOREKSI_HIJRI: 0,
                KOREKSI_SUBUH: 0,
                KOREKSI_TERBIT: 0,
                KOREKSI_DHUHA: 0,
                KOREKSI_DZUHUR: 0,
                KOREKSI_ASHAR: 0,
                KOREKSI_MAGHRIB: 0,
                KOREKSI_ISYA: 0,
                NOTIF_ENABLED: true,
                CHIME_ENABLED: true,
                NOTIF_PRE_MINUTES: 10,
                NOTIF_SNOOZE_MINUTES: 30,
                ADHAN_FILE: '',
            };
        }
        if (this._configCache) return this._configCache;
        const cfg = {
            CITY_ID: s.get_string('city-id'),
            CITY_NAME: s.get_string('city-name'),
            COUNTRY: s.get_string('country'),
            COUNTRY_NAME: s.get_string('country-name'),
            CALC_METHOD: s.get_int('calc-method'),
            LANGUAGE: s.get_string('language'),
            DISPLAY_MODE: s.get_string('display-mode'),
            THEME_MODE: s.get_string('theme-mode'),
            PANEL_DATE_ROTATION: s.get_boolean('panel-date-rotation'),
            PANEL_MODE: s.get_string('panel-mode'),
            PANEL_SHOW_SECONDS: s.get_boolean('panel-show-seconds'),
            PANEL_PILL_GLOW: s.get_boolean('panel-pill-glow'),
            PANEL_GLOW_FPS: s.get_int('panel-glow-fps'),
            PANEL_FONT_SCALE: s.get_int('panel-font-scale'),
            PANEL_OPACITY: s.get_int('panel-opacity'),
            WEATHER_ENABLED: s.get_boolean('weather-enabled'),
            BMKG_ADM4: s.get_string('bmkg-adm4'),
            BMKG_AREA_LABEL: s.get_string('bmkg-area-label'),
            LOCATION_MODE: s.get_string('location-mode'),
            LATITUDE: s.get_double('latitude'),
            LONGITUDE: s.get_double('longitude'),
            SAVED_LOCATIONS: s.get_string('saved-locations'),
            AUTO_SWITCH_TIMEZONE: s.get_boolean('auto-switch-timezone'),
            ASR_SCHOOL: s.get_int('asr-school'),
            KOREKSI_HIJRI: s.get_int('koreksi-hijri'),
            KOREKSI_SUBUH: s.get_int('koreksi-subuh'),
            KOREKSI_TERBIT: s.get_int('koreksi-terbit'),
            KOREKSI_DHUHA: s.get_int('koreksi-dhuha'),
            KOREKSI_DZUHUR: s.get_int('koreksi-dzuhur'),
            KOREKSI_ASHAR: s.get_int('koreksi-ashar'),
            KOREKSI_MAGHRIB: s.get_int('koreksi-maghrib'),
            KOREKSI_ISYA: s.get_int('koreksi-isya'),
            NOTIF_ENABLED: s.get_boolean('notif-enabled'),
            CHIME_ENABLED: s.get_boolean('chime-enabled'),
            NOTIF_PRE_MINUTES: s.get_int('notif-pre-minutes'),
            NOTIF_SNOOZE_MINUTES: s.get_int('notif-snooze-minutes'),
            ADHAN_FILE: s.get_string('adhan-file'),
        };
        this._configCache = cfg;
        return cfg;
    }

    _saveDisplayMode(newMode) {
        if (this._settings) {
            this._settings.set_string('display-mode', newMode);
        }
    }

    _readTodaySchedule(ymd, config) {
        if (!ymd) return null;
        const cacheBase = this._getScheduleCacheBase(config);
        const cacheKey = `${cacheBase}|${ymd}`;
        if (!this._todayScheduleCache) this._todayScheduleCache = new Map();
        if (this._todayScheduleCache.has(cacheKey)) {
            return this._todayScheduleCache.get(cacheKey);
        }

        let result = null;
        const ym = ymd.slice(0, 7);
        const cachePath = GLib.build_filenamev([cacheBase, ym, `${ymd}.json`]);

        if (GLib.file_test(cachePath, GLib.FileTest.EXISTS)) {
            const [ok, bytes] = GLib.file_get_contents(cachePath);
            if (ok) {
                try {
                    const str = new TextDecoder().decode(bytes);
                    result = JSON.parse(str);
                } catch (e) {
                }
            }
        }
        // Legacy month files identify MyQuran cities; standalone day files do not.
        if (result === null && config.LOCATION_MODE !== 'coords' && (config.COUNTRY || 'ID') === 'ID') {
            const monthPath = GLib.build_filenamev([this._getCacheBase(), ym, 'month.json']);
            if (GLib.file_test(monthPath, GLib.FileTest.EXISTS)) {
                const [ok, bytes] = GLib.file_get_contents(monthPath);
                if (ok) {
                    try {
                        const data = JSON.parse(new TextDecoder().decode(bytes))?.data;
                        if (Number(data?.id) === Number(config.CITY_ID || '0606')) {
                            result = data.jadwal?.find(item => item.date === ymd) ?? null;
                        }
                    } catch (e) {}
                }
            }
        }
        this._todayScheduleCache.set(cacheKey, result);
        return result;
    }

    _readHijriDate(offsetDays = 0, config = null) {
        const cfg = config || this._readConfigFile();
        const loc = getLocale(cfg);
        const now = GLib.DateTime.new_now_local();
        const ymd = now.format('%Y-%m-%d');
        const cacheBase = this._getHijriCacheBase(cfg);
        const offsetPath = GLib.build_filenamev([cacheBase, 'hijri', `${ymd}-${offsetDays}.json`]);
        const defaultPath = GLib.build_filenamev([cacheBase, 'hijri', `${ymd}.json`]);
        const targetPath = GLib.file_test(offsetPath, GLib.FileTest.EXISTS) ? offsetPath : defaultPath;

        if (GLib.file_test(targetPath, GLib.FileTest.EXISTS)) {
            const [ok, bytes] = GLib.file_get_contents(targetPath);
            if (ok) {
                try {
                    const str = new TextDecoder().decode(bytes);
                    const data = JSON.parse(str);
                    // MyQuran format when Indonesian language is selected
                    if (cfg.LANGUAGE === 'id' && data?.data?.hijr?.today) {
                        const raw = data.data.hijr.today;
                        const idx = raw.indexOf(',');
                        return idx !== -1 ? raw.substring(idx + 1).trim() : raw;
                    }
                    // Normalized Aladhan / numeric date array ["YYYY-MM-DD", day, monthEn, year]
                    if (Array.isArray(data?.data?.date) && data.data.date[0]) {
                        const parts = String(data.data.date[0]).split('-');
                        const hYear = parseInt(parts[0], 10);
                        const hMonth = parseInt(parts[1], 10);
                        const hDay = parseInt(parts[2], 10);
                        if (hMonth >= 1 && hMonth <= 12) {
                            return `${hDay} ${loc.hijriMonths[hMonth]} ${hYear}${loc.hijriSuffix}`;
                        }
                    }
                } catch (e) {
                    // Fallback to algorithmic calculation
                }
            }
        }

        // Algorithmic Umm al-Qura formatted in selected language
        const hInfo = this._getHijriForDate(new Date(), offsetDays);
        if (hInfo && hInfo.month >= 1 && hInfo.month <= 12) {
            return `${hInfo.day} ${loc.hijriMonths[hInfo.month]} ${hInfo.year}${loc.hijriSuffix}`;
        }
        return null;
    }

    _fetchTodayHijriAsync(todayYMD, offsetDays = 0) {
        if (!this._fetchingHijri) this._fetchingHijri = new Set();
        const key = `${todayYMD}-${offsetDays}`;
        if (this._fetchingHijri.has(key)) return;
        this._fetchingHijri.add(key);

        let targetYMD = todayYMD;
        if (offsetDays !== 0) {
            const d = new Date(`${todayYMD}T12:00:00`);
            d.setDate(d.getDate() + offsetDays);
            targetYMD = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        }

        const url = `https://api.myquran.com/v3/cal/hijr/${targetYMD}?method=islamic-umalqura`;
        this._httpGetJson(
            url,
            (parsed, rawText) => {
                this._fetchingHijri?.delete(key);
                if (parsed && parsed.status === true) {
                    const dir = GLib.build_filenamev([this._getCacheBase(), 'hijri']);
                    GLib.mkdir_with_parents(dir, 0o755);
                    const file = GLib.build_filenamev([dir, `${key}.json`]);
                    GLib.file_set_contents(file, rawText);
                    if (!this.menu.isOpen) {
                        this._buildMenu();
                    }
                }
            },
            () => {
                this._fetchingHijri?.delete(key);
            }
        );
    }

    _isLightTheme(config) {
        // Kontras tinggi selalu memakai palet gelap: latar hitam + teks putih.
        if (this._highContrast) return false;
        const mode = config ? (config.THEME_MODE || 'dark') : 'dark';
        if (mode === 'light') return true;
        if (mode === 'dark') return false;
        try {
            if (this._ifaceSettings) {
                return this._ifaceSettings.get_string('color-scheme') !== 'prefer-dark';
            }
        } catch (e) {}
        return false;
    }

    _calculateQibla(latDeg, lonDeg) {
        return calculateQibla(latDeg, lonDeg);
    }

    _calculateDistanceKm(latDeg, lonDeg) {
        return calculateDistanceKm(latDeg, lonDeg);
    }

    _getQiblaFileKey(config) {
        return getQiblaFileKey(config);
    }

    _isValidCoords(lat, lon) {
        return isValidCoords(lat, lon);
    }

    _saveQiblaCoords(config, lat, lon) {
        if (!this._isValidCoords(lat, lon)) return;
        const cacheBase = this._getCacheBase();
        GLib.mkdir_with_parents(cacheBase, 0o755);
        const qFile = GLib.build_filenamev([cacheBase, `qibla-${this._getQiblaFileKey(config)}.json`]);
        GLib.file_set_contents(qFile, JSON.stringify({ lat, lon }));
    }

    _getQiblaInfo(config, loc) {
        let lat = null;
        let lon = null;

        if ((config.LOCATION_MODE || 'city') === 'coords') {
            lat = config.LATITUDE;
            lon = config.LONGITUDE;
        } else {
            const qFile = GLib.build_filenamev([this._getCacheBase(), `qibla-${this._getQiblaFileKey(config)}.json`]);
            if (GLib.file_test(qFile, GLib.FileTest.EXISTS)) {
                const [ok, bytes] = GLib.file_get_contents(qFile);
                if (ok) {
                    try {
                        const parsed = JSON.parse(new TextDecoder().decode(bytes));
                        if (this._isValidCoords(parsed.lat, parsed.lon)) {
                            lat = parsed.lat;
                            lon = parsed.lon;
                        }
                    } catch (e) {}
                }
            }

            // Fallback: check current month.json if Aladhan already cached valid meta coordinates
            if (lat === null || lon === null) {
                const ym = GLib.DateTime.new_now_local().format('%Y-%m');
                const monthPath = GLib.build_filenamev([this._getScheduleCacheBase(config), ym, 'month.json']);
                if (GLib.file_test(monthPath, GLib.FileTest.EXISTS)) {
                    const [ok, bytes] = GLib.file_get_contents(monthPath);
                    if (ok) {
                        try {
                            const mData = JSON.parse(new TextDecoder().decode(bytes));
                            const meta = Array.isArray(mData?.data) ? mData.data[0]?.meta : null;
                            if (meta && this._isValidCoords(meta.latitude, meta.longitude)) {
                                lat = meta.latitude;
                                lon = meta.longitude;
                                this._saveQiblaCoords(config, lat, lon);
                            }
                        } catch (e) {}
                    }
                }
            }

            if (lat === null || lon === null) {
                this._fetchQiblaCoordsAsync(config);
                return null;
            }
        }

        if (!this._isValidCoords(lat, lon)) return null;
        const deg = this._calculateQibla(lat, lon);
        const dirs = loc.compassDirs || ['U', 'TL', 'T', 'TG', 'S', 'BD', 'B', 'BL'];
        const dirsFull = loc.qiblaDirsFull || dirs;
        const dirIdx = Math.round(deg / 45) % 8;
        const dirShort = dirs[dirIdx];
        const dirFull = dirsFull[dirIdx];
        const distanceKm = this._calculateDistanceKm(lat, lon);
        return {
            lat,
            lon,
            deg,
            dirIdx,
            dirShort,
            dirFull,
            distanceKm,
            text: `${loc.qiblaPrefix} ${deg}° ${dirShort}`,
        };
    }

    _getQiblaText(config, loc) {
        const info = this._getQiblaInfo(config, loc);
        return info ? info.text : null;
    }

    _fetchQiblaCoordsAsync(config) {
        if (this._isDestroyed) return;
        if (!this._fetchingQibla) this._fetchingQibla = new Set();
        const key = this._getQiblaFileKey(config);
        if (this._fetchingQibla.has(key)) return;
        this._fetchingQibla.add(key);

        let cityClean = (config.CITY_NAME || '').replace(/^(KAB\.|KOTA)\s+/i, '').trim();
        if (!cityClean) {
            this._fetchingQibla.delete(key);
            return;
        }
        const countryName = config.COUNTRY_NAME || 'Indonesia';
        const query = encodeURIComponent(`${cityClean}, ${countryName}`);
        const url = `https://nominatim.openstreetmap.org/search?q=${query}&format=json&limit=1`;

        this._httpGetJson(
            url,
            (parsed) => {
                this._fetchingQibla?.delete(key);
                const first = Array.isArray(parsed) ? parsed[0] : null;
                if (first && first.lat !== undefined && first.lon !== undefined) {
                    const lat = parseFloat(first.lat);
                    const lon = parseFloat(first.lon);
                    if (this._isValidCoords(lat, lon)) {
                        this._saveQiblaCoords(config, lat, lon);
                        if (!this.menu.isOpen) {
                            this._buildMenu();
                        }
                    }
                }
            },
            () => {
                this._fetchingQibla?.delete(key);
            },
            { 'User-Agent': 'SholatNextGnomeExtension/2.0 (https://github.com/GusThink/sholat-next)' }
        );
    }

    // ========================================================
    // WEATHER MODULE (BMKG OFFICIAL + OPEN-METEO FALLBACK)
    // ========================================================
    _normalizeIndoRegionName(str) {
        return normalizeIndoRegionName(str);
    }

    _matchBestIndoRegion(items, targetName, preferType = null) {
        return matchBestIndoRegion(items, targetName, preferType);
    }

    _getWeatherDescAndIcon(raw, lang, now) {
        return getWeatherDescAndIcon(raw, lang, now);
    }

    _extractBmkgSlotTime(slot) {
        return extractBmkgSlotTime(slot);
    }

    _pickBmkgForecastSlots(parsed) {
        return pickBmkgForecastSlots(parsed);
    }

    _formatWeatherSubline(weatherInfo, isRtl = false) {
        return formatWeatherSubline(weatherInfo, isRtl);
    }

    _saveWeatherData(key, payload) {
        const cacheBase = this._getCacheBase();
        GLib.mkdir_with_parents(cacheBase, 0o755);
        const wFile = GLib.build_filenamev([cacheBase, `weather-${key}.json`]);
        GLib.file_set_contents(wFile, JSON.stringify(payload));
        if (!this.menu.isOpen || this._activeCardIndex === 0) {
            this._buildMenu();
        }
    }

    _fetchOpenMeteoWeatherAsync(config, key, lat, lon) {
        if (this._isDestroyed || !this._isValidCoords(lat, lon)) {
            this._fetchingWeather?.delete(key);
            return;
        }
        const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m,is_day&timezone=auto`;
        this._httpGetJson(
            url,
            (parsed) => {
                this._fetchingWeather?.delete(key);
                const cur = parsed?.current;
                if (cur && typeof cur.temperature_2m === 'number') {
                    this._saveWeatherData(key, {
                        fetchedAt: Math.floor(Date.now() / 1000),
                        source: 'Open-Meteo',
                        temp: Math.round(cur.temperature_2m),
                        humidity: typeof cur.relative_humidity_2m === 'number' ? Math.round(cur.relative_humidity_2m) : null,
                        windKmh: typeof cur.wind_speed_10m === 'number' ? Math.round(cur.wind_speed_10m) : null,
                        wmoCode: cur.weather_code ?? 0,
                        isDay: cur.is_day !== 0,
                    });
                }
            },
            () => {
                this._fetchingWeather?.delete(key);
            }
        );
    }

    _fetchBmkgWeatherByAdm4(adm4, config, key) {
        const url = `https://api.bmkg.go.id/publik/prakiraan-cuaca?adm4=${encodeURIComponent(adm4)}`;
        this._httpGetJson(
            url,
            (parsed) => {
                this._fetchingWeather?.delete(key);
                const picked = this._pickBmkgForecastSlots(parsed);
                const slot = picked?.current;
                const next = picked?.next;
                if (slot && slot.t !== undefined) {
                    const lokasi = parsed?.data?.[0]?.lokasi || parsed?.lokasi || {};
                    const areaName = lokasi.desa || config.BMKG_AREA_LABEL || '';
                    this._saveWeatherData(key, {
                        fetchedAt: Math.floor(Date.now() / 1000),
                        source: 'BMKG',
                        adm4,
                        isManual: Boolean((config.BMKG_ADM4 || '').trim()),
                        areaName,
                        slotTimeStr: this._extractBmkgSlotTime(slot),
                        temp: Math.round(Number(slot.t)),
                        humidity: slot.hu !== undefined ? Math.round(Number(slot.hu)) : null,
                        windKmh: slot.ws !== undefined ? Math.round(Number(slot.ws)) : null,
                        bmkgCode: Number(slot.weather ?? 1),
                        descId: slot.weather_desc || '',
                        descEn: slot.weather_desc_en || '',
                        nextSlot: (next && next.t !== undefined) ? {
                            source: 'BMKG',
                            timeStr: this._extractBmkgSlotTime(next),
                            temp: Math.round(Number(next.t)),
                            bmkgCode: Number(next.weather ?? 1),
                            descId: next.weather_desc || '',
                            descEn: next.weather_desc_en || '',
                        } : null,
                    });
                } else {
                    this._fallbackWeatherToOpenMeteo(config, key);
                }
            },
            () => {
                this._fetchingWeather?.delete(key);
                this._fallbackWeatherToOpenMeteo(config, key);
            }
        );
    }

    _fallbackWeatherToOpenMeteo(config, key) {
        const qInfo = this._getQiblaInfo(config, getLocale(config));
        if (qInfo && this._isValidCoords(qInfo.lat, qInfo.lon)) {
            this._fetchOpenMeteoWeatherAsync(config, key, qInfo.lat, qInfo.lon);
        }
    }

    _resolveIndonesiaAdm4Async(config, key) {
        if (this._isDestroyed) return;
        if (!this._fetchingAdm4) this._fetchingAdm4 = new Set();
        if (this._fetchingAdm4.has(key)) return;
        this._fetchingAdm4.add(key);

        const finishFail = () => {
            this._fetchingAdm4?.delete(key);
            this._fetchingWeather?.delete(key);
            this._fallbackWeatherToOpenMeteo(config, key);
        };

        const rawCity = config.CITY_NAME || '';
        const cityClean = rawCity.replace(/^(KAB\.|KOTA)\s+/i, '').trim();
        if (!cityClean) {
            finishFail();
            return;
        }
        const preferType = /^KOTA\b/i.test(rawCity) ? 'kota' : (/^KAB\./i.test(rawCity) ? 'kab' : null);
        const nomUrl = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(`${cityClean}, Indonesia`)}&format=json&addressdetails=1&accept-language=id&limit=1`;

        this._httpGetJson(
            nomUrl,
            (nomParsed) => {
                const first = Array.isArray(nomParsed) ? nomParsed[0] : null;
                const stateName = first?.address?.state || first?.address?.region || '';
                if (first && first.lat !== undefined && first.lon !== undefined) {
                    const lat = parseFloat(first.lat);
                    const lon = parseFloat(first.lon);
                    if (this._isValidCoords(lat, lon)) {
                        this._saveQiblaCoords(config, lat, lon);
                    }
                }
                if (!stateName) {
                    finishFail();
                    return;
                }

                this._httpGetJson(
                    'https://wilayah.id/api/provinces.json',
                    (provParsed) => {
                        const prov = this._matchBestIndoRegion(provParsed?.data, stateName);
                        if (!prov?.code) {
                            finishFail();
                            return;
                        }
                        this._httpGetJson(
                            `https://wilayah.id/api/regencies/${prov.code}.json`,
                            (regParsed) => {
                                const reg = this._matchBestIndoRegion(regParsed?.data, rawCity, preferType);
                                if (!reg?.code) {
                                    finishFail();
                                    return;
                                }
                                this._httpGetJson(
                                    `https://wilayah.id/api/districts/${reg.code}.json`,
                                    (distParsed) => {
                                        const districts = distParsed?.data;
                                        if (!Array.isArray(districts) || districts.length === 0) {
                                            finishFail();
                                            return;
                                        }
                                        const dist = this._matchBestIndoRegion(districts, cityClean) || districts[0];
                                        this._httpGetJson(
                                            `https://wilayah.id/api/villages/${dist.code}.json`,
                                            (vilParsed) => {
                                                this._fetchingAdm4?.delete(key);
                                                const village = Array.isArray(vilParsed?.data) ? vilParsed.data[0] : null;
                                                if (!village?.code) {
                                                    finishFail();
                                                    return;
                                                }
                                                const cacheBase = this._getCacheBase();
                                                GLib.mkdir_with_parents(cacheBase, 0o755);
                                                const admFile = GLib.build_filenamev([cacheBase, `weather-adm4-${key}.json`]);
                                                GLib.file_set_contents(admFile, JSON.stringify({
                                                    adm4: village.code,
                                                    regency: reg.name,
                                                    district: dist.name,
                                                    village: village.name,
                                                }));
                                                this._fetchBmkgWeatherByAdm4(village.code, config, key);
                                            },
                                            finishFail
                                        );
                                    },
                                    finishFail
                                );
                            },
                            finishFail
                        );
                    },
                    finishFail
                );
            },
            finishFail,
            { 'User-Agent': 'SholatNextGnomeExtension/2.0 (https://github.com/GusThink/sholat-next)' }
        );
    }

    _fetchWeatherAsync(config, force = false) {
        if (this._isDestroyed || config.WEATHER_ENABLED === false) return;
        if (!this._fetchingWeather) this._fetchingWeather = new Set();
        const key = this._getQiblaFileKey(config);
        if (!force && this._fetchingWeather.has(key)) return;
        this._fetchingWeather.add(key);

        const isCoords = ((config.LOCATION_MODE || 'city') === 'coords');
        const isIndoCity = (!isCoords && (config.COUNTRY || 'ID') === 'ID');

        if (isIndoCity) {
            const manualAdm4 = (config.BMKG_ADM4 || '').trim();
            if (manualAdm4) {
                this._fetchBmkgWeatherByAdm4(manualAdm4, config, key);
                return;
            }
            const admFile = GLib.build_filenamev([this._getCacheBase(), `weather-adm4-${key}.json`]);
            if (GLib.file_test(admFile, GLib.FileTest.EXISTS)) {
                const [ok, bytes] = GLib.file_get_contents(admFile);
                if (ok) {
                    try {
                        const parsed = JSON.parse(new TextDecoder().decode(bytes));
                        if (parsed && parsed.adm4) {
                            this._fetchBmkgWeatherByAdm4(parsed.adm4, config, key);
                            return;
                        }
                    } catch (e) {}
                }
            }
            this._resolveIndonesiaAdm4Async(config, key);
            return;
        }

        // International cities or Coordinates mode -> Open-Meteo
        if (isCoords) {
            this._fetchOpenMeteoWeatherAsync(config, key, config.LATITUDE, config.LONGITUDE);
        } else {
            const qInfo = this._getQiblaInfo(config, getLocale(config));
            if (qInfo && this._isValidCoords(qInfo.lat, qInfo.lon)) {
                this._fetchOpenMeteoWeatherAsync(config, key, qInfo.lat, qInfo.lon);
            } else {
                this._fetchingWeather?.delete(key);
            }
        }
    }

    _getWeatherInfo(config, loc, now) {
        if (config.WEATHER_ENABLED === false) return null;
        const key = this._getQiblaFileKey(config);
        const wFile = GLib.build_filenamev([this._getCacheBase(), `weather-${key}.json`]);
        const nowEpoch = Math.floor(Date.now() / 1000);

        if (GLib.file_test(wFile, GLib.FileTest.EXISTS)) {
            const [ok, bytes] = GLib.file_get_contents(wFile);
            if (ok) {
                try {
                    const raw = JSON.parse(new TextDecoder().decode(bytes));
                    const expectedAdm4 = (config.BMKG_ADM4 || '').trim();
                    const adm4Mismatch = Boolean(expectedAdm4 ? (raw.adm4 !== expectedAdm4) : raw.isManual);
                    const missingMeta = (raw.source === 'BMKG' && !raw.slotTimeStr);
                    const ageSec = nowEpoch - (raw.fetchedAt || 0);
                    if (adm4Mismatch || missingMeta || ageSec >= 2700) {
                        this._fetchWeatherAsync(config, adm4Mismatch);
                    }
                    if (!adm4Mismatch && ageSec < 86400 && raw.temp !== undefined) {
                        const lang = config.LANGUAGE || 'id';
                        const { desc, iconName } = this._getWeatherDescAndIcon(raw, lang, now);
                        const nextDesc = raw.nextSlot
                            ? this._getWeatherDescAndIcon(raw.nextSlot, lang, now).desc
                            : '';
                        return {
                            temp: raw.temp,
                            humidity: raw.humidity,
                            windKmh: raw.windKmh,
                            desc,
                            iconName,
                            source: raw.source || 'BMKG',
                            stale: ageSec >= 21600,
                            areaName: raw.areaName || (config.BMKG_AREA_LABEL || '').split(',')[0].trim() || '',
                            slotTimeStr: raw.slotTimeStr || '',
                            nextSlot: raw.nextSlot ? {
                                timeStr: raw.nextSlot.timeStr || '',
                                temp: raw.nextSlot.temp,
                                desc: nextDesc,
                            } : null,
                        };
                    }
                } catch (e) {}
            }
        }

        this._fetchWeatherAsync(config);
        return null;
    }

    // ========================================================
    // NUSA CARD BUILDER
    // ========================================================
    _getCardContainerStyleClass(isLight, isRtl) {
        const classes = ['nusa-card-container'];
        if (isLight) classes.push('nusa-card-light');
        if (isRtl) classes.push('nusa-card-ar', 'sholat-font-ar');
        return classes.join(' ');
    }

    _createNusaCard(info, hijri) {
        const { config, loc, schedule, now, prayerList, nextP } = info;
        const nextIdx = info.isTomorrowSubuh || !schedule ? -1 : info.nextIdx;
        this._cardPrayerInfo = info;
        const isLight = this._isLightTheme(config);
        const isRtl = (config.LANGUAGE === 'ar');

        const cardBox = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'nusa-card-page',
            width: 458,
            y_align: Clutter.ActorAlign.CENTER,
        });

        const dayName = loc.dayNames[now.get_day_of_week() % 7];
        const mName = isRtl ? loc.gregorianMonths[now.get_month()] : loc.gregorianMonths[now.get_month()].substring(0, 3);
        const masehiStr = `${dayName} ${now.get_day_of_month()} ${mName} ${now.get_year()}`;
        const timeStr = now.format('%H:%M');
        const nowMinutes = now.get_hour() * 60 + now.get_minute();

        // 1. Header Row
        const headerRow = new St.BoxLayout({
            orientation: Clutter.Orientation.HORIZONTAL,
            x_expand: true,
            y_align: Clutter.ActorAlign.START,
        });

        // Title and City + Qibla
        const titleBox = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
            style: isRtl ? 'margin-left: 10px;' : 'margin-right: 10px;',
        });

        const titleLabel = new St.Label({
            text: loc.cardTitle,
            style_class: 'nusa-header-title',
            x_expand: true,
            style: isRtl ? 'text-align: right;' : 'text-align: left;',
        });
        titleBox.add_child(titleLabel);

        const cityLabel = new St.Label({
            text: config.CITY_NAME,
            style_class: 'nusa-header-city',
            x_expand: true,
            style: isRtl ? 'text-align: right;' : 'text-align: left;',
        });
        titleBox.add_child(cityLabel);

        const qiblaInfo = this._getQiblaInfo(config, loc);
        if (qiblaInfo) {
            const qiblaBtn = new St.Button({
                style_class: 'nusa-qibla-btn',
                x_align: isRtl ? Clutter.ActorAlign.END : Clutter.ActorAlign.START,
                can_focus: true,
                reactive: true,
                track_hover: true,
            });
            qiblaBtn.connect('clicked', () => {
                this._setCardIndex(2);
            });
            this._setA11yName(qiblaBtn, loc.a11y.qibla);

            const qiblaInner = new St.BoxLayout({
                orientation: Clutter.Orientation.HORIZONTAL,
                y_align: Clutter.ActorAlign.CENTER,
            });

            const miniCompass = new St.DrawingArea({
                width: 18,
                height: 18,
                y_align: Clutter.ActorAlign.CENTER,
                style: isRtl ? 'margin-left: 5px;' : 'margin-right: 5px;',
            });
            miniCompass.connect('repaint', (area) => {
                const cr = area.get_context();
                const [w, h] = area.get_surface_size();
                this._drawMiniQiblaCompass(cr, w, h, qiblaInfo.deg, isLight);
            });

            const qiblaLabel = new St.Label({
                text: qiblaInfo.text,
                style_class: 'nusa-header-qibla',
                y_align: Clutter.ActorAlign.CENTER,
            });

            const qiblaHint = new St.Label({
                text: isRtl ? '‹' : '›',
                style_class: 'nusa-qibla-btn-hint',
                y_align: Clutter.ActorAlign.CENTER,
            });

            if (isRtl) {
                qiblaInner.add_child(qiblaHint);
                qiblaInner.add_child(qiblaLabel);
                qiblaInner.add_child(miniCompass);
            } else {
                qiblaInner.add_child(miniCompass);
                qiblaInner.add_child(qiblaLabel);
                qiblaInner.add_child(qiblaHint);
            }
            qiblaBtn.set_child(qiblaInner);
            titleBox.add_child(qiblaBtn);
        }

        // Date & Time stacked under Navigation Buttons so city name has plenty of width
        const rightHeaderBox = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            y_align: Clutter.ActorAlign.START,
            x_align: isRtl ? Clutter.ActorAlign.START : Clutter.ActorAlign.END,
        });

        const headerBtnRow = new St.BoxLayout({
            orientation: Clutter.Orientation.HORIZONTAL,
            y_align: Clutter.ActorAlign.CENTER,
            x_align: isRtl ? Clutter.ActorAlign.START : Clutter.ActorAlign.END,
        });

        const dateLabel = new St.Label({
            text: `${masehiStr}  ${timeStr}`,
            style_class: 'nusa-header-date',
            x_align: isRtl ? Clutter.ActorAlign.START : Clutter.ActorAlign.END,
            style: 'margin-top: 4px;',
        });
        this._cardHeaderDateLabel = dateLabel;

        const weatherInfo = this._getWeatherInfo(config, loc, now);
        let weatherBtn = null;
        if (weatherInfo) {
            weatherBtn = new St.Button({
                style_class: 'nusa-weather-btn',
                x_align: isRtl ? Clutter.ActorAlign.START : Clutter.ActorAlign.END,
                can_focus: true,
                reactive: true,
                track_hover: true,
            });
            weatherBtn.connect('clicked', () => {
                const nowUs = GLib.get_monotonic_time();
                if (nowUs - (this._lastWeatherClickUs || 0) >= 15000000) {
                    this._lastWeatherClickUs = nowUs;
                    this._fetchWeatherAsync(config, true);
                }
            });

            const weatherInner = new St.BoxLayout({
                orientation: Clutter.Orientation.HORIZONTAL,
                y_align: Clutter.ActorAlign.CENTER,
            });
            const wIcon = new St.Icon({
                icon_name: weatherInfo.iconName,
                icon_size: 13,
                style_class: 'nusa-weather-icon',
                style: isRtl ? 'margin-left: 5px;' : 'margin-right: 5px;',
            });
            const humPart = (weatherInfo.humidity !== null && weatherInfo.humidity !== undefined)
                ? ` · ${weatherInfo.humidity}%`
                : '';
            const wText = new St.Label({
                text: `${weatherInfo.temp}°C · ${weatherInfo.desc}${humPart}`,
                style_class: 'nusa-weather-text',
                y_align: Clutter.ActorAlign.CENTER,
            });
            const wSrc = new St.Label({
                text: weatherInfo.stale
                    ? `${weatherInfo.source} · ${loc.weatherStale}`
                    : weatherInfo.source,
                style_class: 'nusa-weather-src',
                y_align: Clutter.ActorAlign.CENTER,
                style: isRtl ? 'margin-left: 0; margin-right: 5px;' : 'margin-left: 5px; margin-right: 0;',
            });

            if (isRtl) {
                weatherInner.add_child(wSrc);
                weatherInner.add_child(wText);
                weatherInner.add_child(wIcon);
            } else {
                weatherInner.add_child(wIcon);
                weatherInner.add_child(wText);
                weatherInner.add_child(wSrc);
            }
            weatherBtn.set_child(weatherInner);
            this._setA11yName(weatherBtn, loc.a11y.weather(
                `${weatherInfo.temp}°C, ${weatherInfo.desc}${weatherInfo.stale ? `, ${loc.weatherStale}` : ''}`
            ));
        }

        const weatherSubText = this._formatWeatherSubline(weatherInfo, isRtl);
        const weatherSubLabel = weatherSubText ? new St.Label({
            text: weatherSubText,
            style_class: 'nusa-weather-sub',
            x_align: isRtl ? Clutter.ActorAlign.START : Clutter.ActorAlign.END,
        }) : null;

        const calSwitchBtn = new St.Button({
            label: loc.calendarBtn,
            style_class: 'card-nav-btn',
            y_align: Clutter.ActorAlign.CENTER,
            can_focus: true,
            reactive: true,
            track_hover: true,
        });
        calSwitchBtn.connect('clicked', () => {
            this._setCardIndex(1);
        });
        this._setA11yName(calSwitchBtn, loc.a11y.calendar);

        const gearBtn = new St.Button({
            style_class: 'card-nav-btn card-gear-btn',
            y_align: Clutter.ActorAlign.CENTER,
            can_focus: true,
            reactive: true,
            track_hover: true,
            style: isRtl ? 'margin-right: 6px;' : 'margin-left: 6px;',
        });
        gearBtn.set_child(new St.Icon({
            icon_name: 'emblem-system-symbolic',
            icon_size: 14,
            style_class: 'card-gear-icon',
        }));
        gearBtn.connect('clicked', () => {
            this.menu.close();
            this._openSettings();
        });
        this._setA11yName(gearBtn, loc.a11y.settings);

        if (isRtl) {
            headerBtnRow.add_child(gearBtn);
            headerBtnRow.add_child(calSwitchBtn);
            rightHeaderBox.add_child(headerBtnRow);
            rightHeaderBox.add_child(dateLabel);
            if (weatherBtn) rightHeaderBox.add_child(weatherBtn);
            if (weatherSubLabel) rightHeaderBox.add_child(weatherSubLabel);
            headerRow.add_child(rightHeaderBox);
            headerRow.add_child(titleBox);
        } else {
            headerBtnRow.add_child(calSwitchBtn);
            headerBtnRow.add_child(gearBtn);
            rightHeaderBox.add_child(headerBtnRow);
            rightHeaderBox.add_child(dateLabel);
            if (weatherBtn) rightHeaderBox.add_child(weatherBtn);
            if (weatherSubLabel) rightHeaderBox.add_child(weatherSubLabel);
            headerRow.add_child(titleBox);
            headerRow.add_child(rightHeaderBox);
        }

        cardBox.add_child(headerRow);

        // 2. Middle Row: Left Col | Divider | Right Col
        const middleRow = new St.BoxLayout({
            orientation: Clutter.Orientation.HORIZONTAL,
            x_expand: true,
            style: 'margin-top: 12px;',
        });

        // --- Left Col (Next prayer info + progress + Dhuha) ---
        const leftCol = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            width: 175,
            y_align: Clutter.ActorAlign.CENTER,
            x_align: isRtl ? Clutter.ActorAlign.END : Clutter.ActorAlign.START,
        });

        const nextSub = new St.Label({
            text: loc.next,
            style_class: 'nusa-next-sub',
            x_align: isRtl ? Clutter.ActorAlign.END : Clutter.ActorAlign.START,
        });
        leftCol.add_child(nextSub);

        const nextName = new St.Label({
            text: schedule ? nextP.name : loc.loading,
            style_class: 'nusa-next-name',
            x_align: isRtl ? Clutter.ActorAlign.END : Clutter.ActorAlign.START,
        });
        leftCol.add_child(nextName);

        const stackCountdown = loc.code === 'id';
        let timeText = schedule ? nextP.time : '';
        if (timeText && !stackCountdown) {
            timeText = isRtl ? ` ${timeText}` : `${timeText} `;
        }
        const timeCountBox = new St.BoxLayout({
            orientation: stackCountdown ? Clutter.Orientation.VERTICAL : Clutter.Orientation.HORIZONTAL,
            x_align: isRtl ? Clutter.ActorAlign.END : Clutter.ActorAlign.START,
        });
        const timeLab = new St.Label({
            text: timeText,
            style_class: 'nusa-next-time',
        });
        const countLab = new St.Label({
            text: this._formatCardCountdown(info),
            style_class: 'nusa-next-countdown',
        });
        this._countdownLabel = countLab;
        if (isRtl) {
            timeCountBox.add_child(countLab);
            timeCountBox.add_child(timeLab);
        } else {
            timeCountBox.add_child(timeLab);
            timeCountBox.add_child(countLab);
        }
        leftCol.add_child(timeCountBox);

        // Progress bar
        const pBar = new St.DrawingArea({
            width: 165,
            height: 6,
            style: 'margin-top: 8px;',
        });
        pBar.connect('repaint', (area) => {
            const cr = area.get_context();
            const [w, h] = area.get_surface_size();
            const radius = h / 2;

            // Track
            if (isLight) {
                cr.setSourceRGBA(0.0, 0.0, 0.0, 0.10);
            } else {
                cr.setSourceRGBA(1.0, 1.0, 1.0, 0.15);
            }
            cr.arc(radius, radius, radius, Math.PI / 2, 3 * Math.PI / 2);
            cr.arc(w - radius, radius, radius, -Math.PI / 2, Math.PI / 2);
            cr.closePath();
            cr.fill();

            // Progress Fill with smooth entrance glide
            if (!schedule) return;
            const animP = (this._animProgress !== undefined ? this._animProgress : 1.0);
            const curProg = (this._cardPrayerInfo?.progress ?? 0) * animP;
            const fillW = Math.max(radius * 2, w * curProg);
            const pGrad = isRtl ? new Cairo.LinearGradient(w, 0, 0, 0) : new Cairo.LinearGradient(0, 0, w, 0);
            pGrad.addColorStopRGBA(0.0, 0.40, 0.78, 1.0, 1.0);
            pGrad.addColorStopRGBA(1.0, 0.11, 0.44, 0.85, 1.0);
            cr.setSource(pGrad);
            if (isRtl) {
                cr.arc(w - fillW + radius, radius, radius, Math.PI / 2, 3 * Math.PI / 2);
                cr.arc(w - radius, radius, radius, -Math.PI / 2, Math.PI / 2);
            } else {
                cr.arc(radius, radius, radius, Math.PI / 2, 3 * Math.PI / 2);
                cr.arc(fillW - radius, radius, radius, -Math.PI / 2, Math.PI / 2);
            }
            cr.closePath();
            cr.fill();
        });
        this._pBar = pBar;
        leftCol.add_child(pBar);

        // Dhuha time subtle indicator below progress bar
        const dhuhaTime = this._getDhuhaTime(schedule, config, now.format('%Y-%m-%d'));
        if (dhuhaTime && dhuhaTime !== '--:--') {
            const dhuhaRow = new St.BoxLayout({
                orientation: Clutter.Orientation.HORIZONTAL,
                style_class: 'nusa-dhuha-row',
                y_align: Clutter.ActorAlign.CENTER,
                x_align: isRtl ? Clutter.ActorAlign.END : Clutter.ActorAlign.START,
            });
            const dhuhaNameLab = new St.Label({
                text: isRtl ? ` ${loc.prayerNames.dhuha}` : `${loc.prayerNames.dhuha} `,
                style_class: 'nusa-dhuha-name',
                y_align: Clutter.ActorAlign.CENTER,
            });
            const dhuhaTimeLab = new St.Label({
                text: dhuhaTime,
                style_class: 'nusa-dhuha-time',
                y_align: Clutter.ActorAlign.CENTER,
            });
            if (isRtl) {
                dhuhaRow.add_child(dhuhaTimeLab);
                dhuhaRow.add_child(dhuhaNameLab);
            } else {
                dhuhaRow.add_child(dhuhaNameLab);
                dhuhaRow.add_child(dhuhaTimeLab);
            }
            leftCol.add_child(dhuhaRow);
        }

        // --- Divider ---
        const vDivider = new St.Widget({
            style: `width: 1px; background-color: ${isLight ? 'rgba(0, 0, 0, 0.10)' : 'rgba(255, 255, 255, 0.12)'}; margin-left: 12px; margin-right: 12px;`,
        });

        // --- Right Col (Sun Arc) ---
        const rightCol = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
        });

        const arcWidth = 270;
        const arcHeight = 70;
        const arcArea = new St.DrawingArea({
            width: arcWidth,
            height: arcHeight,
            x_expand: true,
            opacity: schedule ? 255 : 0,
        });

        const sX = 0.04;
        const eX = 0.96;
        const pX = 0.50; // Peak of the arc at Dzuhur (50% of trajectory, symmetrical arch)

        const curMinutes = now.get_hour() * 60 + now.get_minute() + now.get_second() / 60;
        const m0 = prayerList[0].minutes;
        const m1 = prayerList[1].minutes;
        const m2 = prayerList[2].minutes;
        const m3 = prayerList[3].minutes;
        const m4 = prayerList[4].minutes;
        const m5 = prayerList[5].minutes;

        let sunNormX = prayerList[0].normX;
        if (curMinutes >= m5 || curMinutes < m0) {
            // Nighttime (Isya until Subuh next morning)
            const nightTotalMin = (m0 + 1440) - m5;
            const nightElapsedMin = (curMinutes - m5 + 1440) % 1440;
            const f = Math.min(1.0, Math.max(0.0, nightElapsedMin / nightTotalMin));
            sunNormX = prayerList[5].normX + f * (eX - prayerList[5].normX);
        } else if (curMinutes < m1) {
            // Subuh -> Terbit
            const f = (curMinutes - m0) / (m1 - m0);
            sunNormX = prayerList[0].normX + f * (prayerList[1].normX - prayerList[0].normX);
        } else if (curMinutes < m2) {
            // Terbit -> Dzuhur (rising to peak at 50%)
            const f = (curMinutes - m1) / (m2 - m1);
            sunNormX = prayerList[1].normX + f * (prayerList[2].normX - prayerList[1].normX);
        } else if (curMinutes < m3) {
            // Dzuhur -> Ashar (descending)
            const f = (curMinutes - m2) / (m3 - m2);
            sunNormX = prayerList[2].normX + f * (prayerList[3].normX - prayerList[2].normX);
        } else if (curMinutes < m4) {
            // Ashar -> Maghrib (descending towards horizon)
            const f = (curMinutes - m3) / (m4 - m3);
            sunNormX = prayerList[3].normX + f * (prayerList[4].normX - prayerList[3].normX);
        } else {
            // Maghrib -> Isya (twilight to nightfall)
            const f = (curMinutes - m4) / (m5 - m4);
            sunNormX = prayerList[4].normX + f * (prayerList[5].normX - prayerList[4].normX);
        }

        const dayMatch = hijri ? hijri.match(/\d+/) : null;
        const hDay = dayMatch ? parseInt(dayMatch[0], 10) : this._getHijriForDate(new Date(), config.KOREKSI_HIJRI).day;
        const phaseInfo = this._getMoonPhaseInfo(hDay, loc);
        const mSubuh = prayerList[0].minutes;
        const mMaghrib = prayerList[4].minutes;
        const isNight = (nowMinutes >= mMaghrib || nowMinutes < mSubuh);

        arcArea.connect('repaint', (area) => {
            const cr = area.get_context();
            const [w, h] = area.get_surface_size();

            const startX = 14;
            const endX = w - 14;
            const baseY = h - 14;
            const peakH = 38;

            // Mirror X coordinate automatically in RTL so sun rises on the right (East) and sets on the left (West)
            const getX = (nx) => isRtl ? (endX - nx * (endX - startX)) : (startX + nx * (endX - startX));
            // Natural celestial sine arc ("garis ufuk pada umumnya")
            const getY = (nx) => {
                if (nx <= sX || nx >= eX) return baseY;
                const u = (nx - sX) / (eX - sX);
                return baseY - peakH * Math.sin(u * Math.PI);
            };

            // Animated celestial position
            const animP = (this._animProgress !== undefined ? this._animProgress : 1.0);
            const currentSunNormX = sX + animP * (sunNormX - sX);
            const curT = Math.min(eX, Math.max(sX, currentSunNormX));

            let moonWeight = 0.0;
            if (curT <= 0.80) {
                moonWeight = 0.0;
            } else if (curT >= 0.92) {
                moonWeight = 1.0;
            } else {
                const u = (curT - 0.80) / (0.92 - 0.80);
                moonWeight = u * u * (3 - 2 * u);
            }
            const sunWeight = 1.0 - moonWeight;

            // 0. Soft atmospheric blue haze under the horizon dome
            cr.save();
            cr.moveTo(getX(sX), baseY);
            for (let t = sX; t <= eX; t += 0.01) {
                cr.lineTo(getX(t), getY(t));
            }
            cr.lineTo(getX(eX), baseY);
            cr.closePath();

            const peakY = baseY - peakH;
            const domeGrad = new Cairo.LinearGradient(0, peakY, 0, baseY);
            const dW = 1.0 - moonWeight;
            if (isLight) {
                domeGrad.addColorStopRGBA(0.0, 0.15 * dW + 0.18 * moonWeight, 0.45 * dW + 0.28 * moonWeight, 0.90 * dW + 0.72 * moonWeight, 0.20 * dW + 0.15 * moonWeight);
                domeGrad.addColorStopRGBA(0.5, 0.15 * dW + 0.12 * moonWeight, 0.40 * dW + 0.22 * moonWeight, 0.85 * dW + 0.60 * moonWeight, 0.09 * dW + 0.07 * moonWeight);
                domeGrad.addColorStopRGBA(1.0, 0.15, 0.40, 0.85, 0.00);
            } else {
                domeGrad.addColorStopRGBA(0.0, 0.18 * dW + 0.10 * moonWeight, 0.42 * dW + 0.20 * moonWeight, 0.90 * dW + 0.65 * moonWeight, 0.28 * dW + 0.20 * moonWeight);
                domeGrad.addColorStopRGBA(0.5, 0.10 * dW + 0.06 * moonWeight, 0.24 * dW + 0.12 * moonWeight, 0.60 * dW + 0.45 * moonWeight, 0.12 * dW + 0.10 * moonWeight);
                domeGrad.addColorStopRGBA(1.0, 0.04, 0.08, 0.25, 0.00);
            }
            cr.setSource(domeGrad);
            cr.fill();
            cr.restore();

            // 0b. Ambient celestial radiance following the sun/moon
            const sunX = getX(curT);
            const sunY = getY(curT);
            cr.save();
            cr.moveTo(getX(sX), baseY);
            for (let t = sX; t <= eX; t += 0.01) {
                cr.lineTo(getX(t), getY(t));
            }
            cr.lineTo(getX(eX), baseY);
            cr.closePath();
            cr.clip();

            const ambRadius = 45.0;
            const sunAmb = new Cairo.RadialGradient(sunX, sunY, 0, sunX, sunY, ambRadius);
            sunAmb.addColorStopRGBA(0.0, 0.25 * dW + 0.15 * moonWeight, 0.55 * dW + 0.30 * moonWeight, 0.95 * dW + 0.80 * moonWeight, 0.28 * dW + 0.18 * moonWeight);
            sunAmb.addColorStopRGBA(0.5, 0.15 * dW + 0.08 * moonWeight, 0.35 * dW + 0.18 * moonWeight, 0.80 * dW + 0.55 * moonWeight, 0.11 * dW + 0.07 * moonWeight);
            sunAmb.addColorStopRGBA(1.0, 0.10, 0.20, 0.50, 0.00);
            cr.setSource(sunAmb);
            cr.paint();
            cr.restore();

            // Subtle horizon baseline
            cr.setLineWidth(1.0);
            if (isLight) {
                cr.setSourceRGBA(0.0, 0.0, 0.0, 0.12);
            } else {
                cr.setSourceRGBA(1.0, 1.0, 1.0, 0.10);
            }
            cr.moveTo(startX, baseY);
            cr.lineTo(endX, baseY);
            cr.stroke();

            // 1. Base gradient line for entire trajectory
            const baseGrad = new Cairo.LinearGradient(getX(0), 0, getX(1), 0);
            baseGrad.addColorStopRGBA(0.0, 0.30, 0.65, 1.0, isLight ? 0.32 : 0.25);
            baseGrad.addColorStopRGBA(0.5, 0.20, 0.45, 0.88, isLight ? 0.30 : 0.25);
            baseGrad.addColorStopRGBA(1.0, 0.08, 0.18, 0.55, isLight ? 0.28 : 0.25);

            cr.setLineWidth(2.5);
            cr.setSource(baseGrad);
            for (let t = sX; t <= eX; t += 0.01) {
                const x = getX(t);
                const y = getY(t);
                if (t === sX) cr.moveTo(x, y);
                else cr.lineTo(x, y);
            }
            cr.stroke();

            // 2. Active gradient line
            const activeGrad = new Cairo.LinearGradient(getX(0), 0, getX(1), 0);
            activeGrad.addColorStopRGBA(0.0, 0.35, 0.75, 1.0, 1.0);
            activeGrad.addColorStopRGBA(0.50, 0.18, 0.52, 0.95, 1.0);
            activeGrad.addColorStopRGBA(0.75, 0.14, 0.42, 0.88, 1.0);
            activeGrad.addColorStopRGBA(1.0, 0.08, 0.20, 0.60, 1.0);

            cr.setLineWidth(3.0);
            cr.setSource(activeGrad);
            for (let t = sX; t <= curT; t += 0.01) {
                const x = getX(t);
                const y = getY(t);
                if (t === sX) cr.moveTo(x, y);
                else cr.lineTo(x, y);
            }
            cr.lineTo(sunX, sunY);
            cr.stroke();

            // 3. Draw Prayer Nodes along the trajectory
            prayerList.forEach((p, idx) => {
                const px = getX(p.normX);
                const py = getY(p.normX);

                const isPassed = (p.normX <= curT - 0.01);
                const isNext = (idx === nextIdx);

                if (isNext) {
                    cr.setSourceRGBA(0.11, 0.44, 0.85, isLight ? 0.32 : 0.38);
                    cr.arc(px, py, 6.5, 0, 2 * Math.PI);
                    cr.fill();

                    if (isLight) {
                        cr.setSourceRGBA(0.11, 0.44, 0.85, 1.0);
                        cr.arc(px, py, 3.6, 0, 2 * Math.PI);
                        cr.fill();
                        cr.setSourceRGBA(1.0, 1.0, 1.0, 1.0);
                        cr.arc(px, py, 1.7, 0, 2 * Math.PI);
                        cr.fill();
                    } else {
                        cr.setSourceRGBA(1.0, 1.0, 1.0, 1.0);
                        cr.arc(px, py, 3.5, 0, 2 * Math.PI);
                        cr.fill();
                    }
                } else if (isPassed) {
                    cr.setSourceRGBA(isLight ? 0.15 : 0.5, isLight ? 0.48 : 0.78, 1.0, 0.85);
                    cr.arc(px, py, 2.8, 0, 2 * Math.PI);
                    cr.fill();
                } else {
                    cr.setSourceRGBA(0.50, 0.55, 0.65, isLight ? 0.45 : 0.55);
                    cr.arc(px, py, 2.5, 0, 2 * Math.PI);
                    cr.fill();
                }
            });

            // 4. Draw Celestial Body (Morphing from Sun to Moon across Maghrib sunset)
            const pulse = 0.5 + 0.5 * Math.sin(this._pulseAngle || 0);
            const glowRadius = 8.5 + 4.5 * pulse;

            if (sunWeight > 0.001) {
                const coronaRadius = 11.5 + 3.5 * pulse;
                const sunCorona = new Cairo.RadialGradient(sunX, sunY, 1.5, sunX, sunY, coronaRadius);
                if (isLight) {
                    sunCorona.addColorStopRGBA(0.0, 1.0, 0.72, 0.10, (0.75 + 0.20 * pulse) * sunWeight);
                    sunCorona.addColorStopRGBA(0.4, 1.0, 0.62, 0.05, (0.38 + 0.12 * pulse) * sunWeight);
                    sunCorona.addColorStopRGBA(1.0, 1.0, 0.50, 0.00, 0.00);
                } else {
                    sunCorona.addColorStopRGBA(0.0, 1.0, 0.95, 0.55, (0.70 + 0.25 * pulse) * sunWeight);
                    sunCorona.addColorStopRGBA(0.35, 1.0, 0.82, 0.25, (0.38 + 0.15 * pulse) * sunWeight);
                    sunCorona.addColorStopRGBA(0.70, 1.0, 0.65, 0.10, (0.12 + 0.08 * pulse) * sunWeight);
                    sunCorona.addColorStopRGBA(1.0, 1.0, 0.50, 0.00, 0.00);
                }
                cr.setSource(sunCorona);
                cr.arc(sunX, sunY, coronaRadius, 0, 2 * Math.PI);
                cr.fill();

                const innerRadius = 5.8 + 0.6 * pulse;
                const innerGlow = new Cairo.RadialGradient(sunX, sunY, 0, sunX, sunY, innerRadius);
                innerGlow.addColorStopRGBA(0.0, 1.0, isLight ? 0.88 : 1.0, isLight ? 0.35 : 1.0, 1.0 * sunWeight);
                innerGlow.addColorStopRGBA(0.6, 1.0, isLight ? 0.78 : 0.98, isLight ? 0.25 : 0.85, 0.95 * sunWeight);
                innerGlow.addColorStopRGBA(1.0, 1.0, 0.70, 0.20, 0.00);
                cr.setSource(innerGlow);
                cr.arc(sunX, sunY, innerRadius, 0, 2 * Math.PI);
                cr.fill();

                cr.setSourceRGBA(1.0, isLight ? 0.82 : 1.0, isLight ? 0.28 : 0.96, 1.0 * sunWeight);
                cr.arc(sunX, sunY, 4.0, 0, 2 * Math.PI);
                cr.fill();
            }

            if (moonWeight > 0.001) {
                this._drawMoonPhase(cr, sunX, sunY, 5.0, hDay, glowRadius, moonWeight, isLight);
            }
        });
        this._arcArea = arcArea;
        rightCol.add_child(arcArea);

        // 6-column times row below the arc (mirrored in RTL so columns align with arc nodes)
        const timesGrid = new St.BoxLayout({
            orientation: Clutter.Orientation.HORIZONTAL,
            x_expand: true,
            style: 'margin-top: 4px;',
        });

        const gridItems = prayerList.map((p, idx) => ({ p, isNext: idx === nextIdx }));
        if (isRtl) gridItems.reverse();

        gridItems.forEach(({ p, isNext }) => {
            const col = new St.BoxLayout({
                orientation: Clutter.Orientation.VERTICAL,
                x_expand: true,
                x_align: Clutter.ActorAlign.CENTER,
            });

            const nLab = new St.Label({
                text: p.name,
                style_class: isNext ? 'nusa-prayer-col-active' : 'nusa-prayer-col-name',
            });
            const tLab = new St.Label({
                text: schedule ? p.time : '--:--',
                style_class: isNext ? 'nusa-prayer-col-active-time' : 'nusa-prayer-col-time',
            });
            col.add_child(nLab);
            col.add_child(tLab);
            timesGrid.add_child(col);
        });

        rightCol.add_child(timesGrid);
        if (isRtl) {
            middleRow.add_child(rightCol);
            middleRow.add_child(vDivider);
            middleRow.add_child(leftCol);
        } else {
            middleRow.add_child(leftCol);
            middleRow.add_child(vDivider);
            middleRow.add_child(rightCol);
        }

        cardBox.add_child(middleRow);

        // 3. Footer: Hijri Date & Moon Phase Icon + Carousel Navigation
        const footerRow = new St.BoxLayout({
            orientation: Clutter.Orientation.HORIZONTAL,
            style: 'margin-top: 12px;',
            y_align: Clutter.ActorAlign.CENTER,
        });

        const dotsBox = this._createCarouselDots(0, isRtl);
        dotsBox.x_align = isRtl ? Clutter.ActorAlign.START : Clutter.ActorAlign.END;
        dotsBox.x_expand = true;

        if (hijri) {
            // Miniature Moon Phase Drawing (22x22)
            const moonIconArea = new St.DrawingArea({
                width: 22,
                height: 22,
                y_align: Clutter.ActorAlign.CENTER,
                style: isRtl ? 'margin-left: 8px;' : 'margin-right: 8px;',
            });
            moonIconArea.connect('repaint', (area) => {
                const mcr = area.get_context();
                const [w, h] = area.get_surface_size();
                this._drawMoonPhase(mcr, w / 2, h / 2, 8.0, hDay, 0, 1.0, isLight);
            });

            const hBox = new St.BoxLayout({
                orientation: Clutter.Orientation.VERTICAL,
                y_align: Clutter.ActorAlign.CENTER,
                x_align: isRtl ? Clutter.ActorAlign.END : Clutter.ActorAlign.START,
            });
            const hLab = new St.Label({
                text: hijri,
                style: `font-size: 0.84em; font-weight: bold; color: ${isLight ? 'rgba(30, 32, 36, 0.90)' : 'rgba(255, 255, 255, 0.85)'};`,
                x_align: isRtl ? Clutter.ActorAlign.END : Clutter.ActorAlign.START,
            });
            const phaseLab = new St.Label({
                text: `${loc.moonPhasePrefix} ${phaseInfo.name} (${phaseInfo.illum})`,
                style: `font-size: 0.74em; color: ${isLight ? 'rgba(28, 113, 216, 0.85)' : 'rgba(180, 215, 255, 0.65)'}; margin-top: 1px;`,
                x_align: isRtl ? Clutter.ActorAlign.END : Clutter.ActorAlign.START,
            });
            hBox.add_child(hLab);
            hBox.add_child(phaseLab);

            if (isRtl) {
                footerRow.add_child(dotsBox);
                footerRow.add_child(hBox);
                footerRow.add_child(moonIconArea);
            } else {
                footerRow.add_child(moonIconArea);
                footerRow.add_child(hBox);
                footerRow.add_child(dotsBox);
            }
        } else {
            footerRow.add_child(dotsBox);
        }

        cardBox.add_child(footerRow);

        return cardBox;
    }

    // ========================================================
    // CAROUSEL, COMPASS & CALENDAR METHODS
    // ========================================================
    _createCarouselDots(activeIdx, isRtl) {
        const loc = getLocale(this._readConfigFile());
        const navBox = new St.BoxLayout({
            orientation: Clutter.Orientation.HORIZONTAL,
            y_align: Clutter.ActorAlign.CENTER,
            style_class: 'card-nav-dots',
        });

        const leftBtn = new St.Button({
            label: '‹',
            style_class: 'card-arrow-btn',
            y_align: Clutter.ActorAlign.CENTER,
            can_focus: true,
            reactive: true,
            track_hover: true,
        });
        leftBtn.connect('clicked', () => {
            const target = isRtl ? (activeIdx + 1) % 3 : (activeIdx + 2) % 3;
            this._setCardIndex(target, -1);
        });
        this._setA11yName(leftBtn, loc.a11y.prevCard);
        navBox.add_child(leftBtn);

        const indices = isRtl ? [2, 1, 0] : [0, 1, 2];
        for (const i of indices) {
            const btn = new St.Button({
                style_class: 'card-dot-btn',
                y_align: Clutter.ActorAlign.CENTER,
                can_focus: true,
                reactive: true,
                track_hover: true,
            });
            btn.set_child(new St.Widget({
                style_class: i === activeIdx ? 'card-dot-active' : 'card-dot',
            }));
            btn.connect('clicked', () => {
                this._setCardIndex(i);
            });
            this._setA11yName(btn, loc.a11y.cards[i] || loc.a11y.cards[0]);
            navBox.add_child(btn);
        }

        const rightBtn = new St.Button({
            label: '›',
            style_class: 'card-arrow-btn',
            y_align: Clutter.ActorAlign.CENTER,
            can_focus: true,
            reactive: true,
            track_hover: true,
        });
        rightBtn.connect('clicked', () => {
            const target = isRtl ? (activeIdx + 2) % 3 : (activeIdx + 1) % 3;
            this._setCardIndex(target, 1);
        });
        this._setA11yName(rightBtn, loc.a11y.nextCard);
        navBox.add_child(rightBtn);

        return navBox;
    }

    _drawMiniQiblaCompass(cr, w, h, deg, isLight) {
        const cx = w / 2;
        const cy = h / 2;
        const r = Math.min(w, h) / 2 - 1.5;

        // Subtle circular dial ring
        cr.setLineWidth(1.1);
        cr.setSourceRGBA(
            isLight ? 0.11 : 0.65,
            isLight ? 0.44 : 0.82,
            isLight ? 0.85 : 1.0,
            isLight ? 0.45 : 0.42
        );
        cr.arc(cx, cy, r, 0, 2 * Math.PI);
        cr.stroke();

        // Tiny North indicator dot at top (12 o'clock)
        cr.setSourceRGBA(1.0, isLight ? 0.38 : 0.47, 0.0, 0.90);
        cr.arc(cx, cy - r, 1.3, 0, 2 * Math.PI);
        cr.fill();

        // Directional Qibla needle rotated by deg clockwise from North
        const rad = (deg - 90) * Math.PI / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        const px = -sin;
        const py = cos;

        const tip = r - 1.8;
        const tail = 3.2;
        const halfBase = 2.1;

        // Forward arrowhead (Kaaba direction)
        cr.moveTo(cx + cos * tip, cy + sin * tip);
        cr.lineTo(cx + px * halfBase, cy + py * halfBase);
        cr.lineTo(cx - px * halfBase, cy - py * halfBase);
        cr.closePath();
        cr.setSourceRGBA(isLight ? 0.11 : 0.38, isLight ? 0.44 : 0.72, isLight ? 0.85 : 1.0, 1.0);
        cr.fill();

        // Subtle tail
        cr.moveTo(cx - cos * tail, cy - sin * tail);
        cr.lineTo(cx + px * (halfBase * 0.75), cy + py * (halfBase * 0.75));
        cr.lineTo(cx - px * (halfBase * 0.75), cy - py * (halfBase * 0.75));
        cr.closePath();
        cr.setSourceRGBA(isLight ? 0.25 : 0.70, isLight ? 0.28 : 0.75, isLight ? 0.35 : 0.85, 0.40);
        cr.fill();

        // Center pivot
        cr.setSourceRGBA(isLight ? 1.0 : 0.95, isLight ? 1.0 : 0.98, 1.0, 0.95);
        cr.arc(cx, cy, 1.1, 0, 2 * Math.PI);
        cr.fill();
    }

    _drawFullQiblaCompass(cr, w, h, deg, isLight, needleOffsetDeg = 0) {
        const cx = w / 2;
        const cy = h / 2;
        const outerR = Math.min(w, h) / 2 - 8;
        const rad = (deg - 90) * Math.PI / 180;

        // 1. Soft radial compass disk background
        const bgGrad = new Cairo.RadialGradient(cx, cy, 8, cx, cy, outerR);
        if (isLight) {
            bgGrad.addColorStopRGBA(0.0, 0.11, 0.44, 0.85, 0.07);
            bgGrad.addColorStopRGBA(0.75, 0.11, 0.44, 0.85, 0.03);
            bgGrad.addColorStopRGBA(1.0, 0.0, 0.0, 0.0, 0.02);
        } else {
            bgGrad.addColorStopRGBA(0.0, 0.21, 0.52, 0.90, 0.14);
            bgGrad.addColorStopRGBA(0.70, 0.12, 0.28, 0.55, 0.06);
            bgGrad.addColorStopRGBA(1.0, 1.0, 1.0, 1.0, 0.02);
        }
        cr.setSource(bgGrad);
        cr.arc(cx, cy, outerR, 0, 2 * Math.PI);
        cr.fill();

        // 2. Outer bezel ring
        cr.setLineWidth(1.5);
        cr.setSourceRGBA(
            isLight ? 0.0 : 1.0,
            isLight ? 0.0 : 1.0,
            isLight ? 0.0 : 1.0,
            isLight ? 0.14 : 0.16
        );
        cr.arc(cx, cy, outerR, 0, 2 * Math.PI);
        cr.stroke();

        // 3. Inner hairline circle
        cr.setLineWidth(1.0);
        cr.setSourceRGBA(
            isLight ? 0.0 : 1.0,
            isLight ? 0.0 : 1.0,
            isLight ? 0.0 : 1.0,
            isLight ? 0.07 : 0.08
        );
        cr.arc(cx, cy, outerR * 0.56, 0, 2 * Math.PI);
        cr.stroke();

        // 4. Degree tick marks (10 deg minor, 30 deg medium, 90 deg major)
        for (let d = 0; d < 360; d += 10) {
            const a = (d - 90) * Math.PI / 180;
            const isMajor = (d % 90 === 0);
            const isMid = (d % 30 === 0);
            const tickLen = isMajor ? 7.0 : (isMid ? 4.5 : 2.5);
            const r1 = outerR - 2.0;
            const r2 = r1 - tickLen;

            cr.setLineWidth(isMajor ? 1.8 : (isMid ? 1.2 : 0.8));
            if (d === 0) {
                cr.setSourceRGBA(1.0, isLight ? 0.38 : 0.47, 0.0, 0.95);
            } else if (isMajor) {
                cr.setSourceRGBA(isLight ? 0.12 : 1.0, isLight ? 0.15 : 1.0, isLight ? 0.20 : 1.0, 0.55);
            } else if (isMid) {
                cr.setSourceRGBA(isLight ? 0.12 : 1.0, isLight ? 0.15 : 1.0, isLight ? 0.20 : 1.0, 0.28);
            } else {
                cr.setSourceRGBA(isLight ? 0.12 : 1.0, isLight ? 0.15 : 1.0, isLight ? 0.20 : 1.0, 0.14);
            }
            cr.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
            cr.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
            cr.stroke();
        }

        // 5. Subtle glowing Qibla sector wedge (+-14 deg)
        const sectorSpan = 14 * Math.PI / 180;
        const sectorR = outerR * 0.56;
        const secGrad = new Cairo.RadialGradient(cx, cy, 4, cx, cy, sectorR);
        secGrad.addColorStopRGBA(0.0, 0.21, 0.52, 0.90, isLight ? 0.26 : 0.34);
        secGrad.addColorStopRGBA(1.0, 0.21, 0.52, 0.90, 0.02);
        cr.moveTo(cx, cy);
        cr.arc(cx, cy, sectorR, rad - sectorSpan, rad + sectorSpan);
        cr.closePath();
        cr.setSource(secGrad);
        cr.fill();

        // 6. Qibla azimuth guide ray to dial edge + highlight arc marker
        const rayEndR = outerR - 4.0;
        cr.save();
        cr.setDash([3.0, 3.0], 0);
        cr.setLineWidth(1.2);
        cr.setSourceRGBA(isLight ? 0.11 : 0.45, isLight ? 0.44 : 0.78, isLight ? 0.85 : 1.0, 0.75);
        cr.moveTo(cx, cy);
        cr.lineTo(cx + Math.cos(rad) * rayEndR, cy + Math.sin(rad) * rayEndR);
        cr.stroke();
        cr.restore();

        // Glowing dot on the outer bezel at exact Qibla degree
        const markerX = cx + Math.cos(rad) * (outerR - 2.0);
        const markerY = cy + Math.sin(rad) * (outerR - 2.0);
        cr.setSourceRGBA(0.21, 0.52, 0.90, 0.35);
        cr.arc(markerX, markerY, 5.5, 0, 2 * Math.PI);
        cr.fill();
        cr.setSourceRGBA(isLight ? 0.11 : 0.45, isLight ? 0.44 : 0.80, 1.0, 1.0);
        cr.arc(markerX, markerY, 2.8, 0, 2 * Math.PI);
        cr.fill();

        // 7. Kaaba icon motif along the Qibla bearing ray (r = outerR * 0.70)
        const kaabaDist = outerR * 0.69;
        const kx = cx + Math.cos(rad) * kaabaDist;
        const ky = cy + Math.sin(rad) * kaabaDist;
        const ks = 9.0;
        // Soft aura behind Kaaba
        cr.setSourceRGBA(1.0, 0.80, 0.25, isLight ? 0.22 : 0.20);
        cr.arc(kx, ky, 8.5, 0, 2 * Math.PI);
        cr.fill();
        // Dark obsidian Kaaba square (upright for legibility)
        cr.setSourceRGBA(0.08, 0.09, 0.12, 1.0);
        cr.rectangle(kx - ks / 2, ky - ks / 2, ks, ks);
        cr.fill();
        cr.setLineWidth(0.9);
        cr.setSourceRGBA(0.95, 0.78, 0.25, 0.90);
        cr.rectangle(kx - ks / 2, ky - ks / 2, ks, ks);
        cr.stroke();
        // Gold Kiswah band near top edge
        cr.setSourceRGBA(0.98, 0.80, 0.24, 0.95);
        cr.rectangle(kx - ks / 2 + 0.5, ky - ks / 2 + 2.0, ks - 1.0, 1.6);
        cr.fill();

        // 8. Main sleek compass needle (animated wobble around the true bearing)
        const needleRad = rad + (needleOffsetDeg * Math.PI / 180);
        const cos = Math.cos(needleRad);
        const sin = Math.sin(needleRad);
        const px = -sin;
        const py = cos;
        const tipLen = outerR * 0.50;
        const tailLen = outerR * 0.26;
        const baseW = 5.5;

        // Needle forward spearhead (gradient)
        const nGrad = new Cairo.LinearGradient(
            cx, cy,
            cx + cos * tipLen, cy + sin * tipLen
        );
        nGrad.addColorStopRGBA(0.0, 0.11, 0.44, 0.85, 1.0);
        nGrad.addColorStopRGBA(1.0, 0.42, 0.78, 1.0, 1.0);
        cr.moveTo(cx + cos * tipLen, cy + sin * tipLen);
        cr.lineTo(cx + px * baseW, cy + py * baseW);
        cr.lineTo(cx - px * baseW, cy - py * baseW);
        cr.closePath();
        cr.setSource(nGrad);
        cr.fill();

        // Needle counter-tail
        cr.moveTo(cx - cos * tailLen, cy - sin * tailLen);
        cr.lineTo(cx + px * (baseW * 0.72), cy + py * (baseW * 0.72));
        cr.lineTo(cx - px * (baseW * 0.72), cy - py * (baseW * 0.72));
        cr.closePath();
        cr.setSourceRGBA(isLight ? 0.30 : 0.65, isLight ? 0.34 : 0.70, isLight ? 0.42 : 0.80, 0.36);
        cr.fill();

        // 9. Center pivot jewel
        cr.setSourceRGBA(isLight ? 0.98 : 0.14, isLight ? 0.99 : 0.16, isLight ? 1.0 : 0.22, 1.0);
        cr.arc(cx, cy, 4.6, 0, 2 * Math.PI);
        cr.fill();
        cr.setLineWidth(1.5);
        cr.setSourceRGBA(0.38, 0.72, 1.0, 0.95);
        cr.arc(cx, cy, 4.6, 0, 2 * Math.PI);
        cr.stroke();
        cr.setSourceRGBA(1.0, 0.82, 0.30, 0.95);
        cr.arc(cx, cy, 1.8, 0, 2 * Math.PI);
        cr.fill();
    }

    _createQiblaCard(config) {
        const isLight = this._isLightTheme(config);
        const isRtl = (config.LANGUAGE === 'ar');
        const loc = getLocale(config);
        const qiblaInfo = this._getQiblaInfo(config, loc);
        this._qiblaCompassArea = null;

        const cardBox = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'nusa-card-page',
            width: 458,
            y_align: Clutter.ActorAlign.CENTER,
        });

        // 1. Top Carousel Navigation Row
        const topNavRow = new St.BoxLayout({
            orientation: Clutter.Orientation.HORIZONTAL,
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
            style: 'margin-bottom: 10px;',
        });

        const prayerSwitchBtn = new St.Button({
            label: loc.prayerBtn,
            style_class: 'card-nav-btn',
            y_align: Clutter.ActorAlign.CENTER,
            can_focus: true,
            reactive: true,
            track_hover: true,
        });
        prayerSwitchBtn.connect('clicked', () => {
            this._setCardIndex(0);
        });
        this._setA11yName(prayerSwitchBtn, loc.a11y.prayerCard);

        const dotsBox = this._createCarouselDots(2, isRtl);
        dotsBox.x_expand = true;
        dotsBox.x_align = Clutter.ActorAlign.CENTER;

        const rightNavBox = new St.BoxLayout({
            orientation: Clutter.Orientation.HORIZONTAL,
            y_align: Clutter.ActorAlign.CENTER,
        });

        const calSwitchBtn = new St.Button({
            label: loc.calendarBtn,
            style_class: 'card-nav-btn',
            y_align: Clutter.ActorAlign.CENTER,
            can_focus: true,
            reactive: true,
            track_hover: true,
        });
        calSwitchBtn.connect('clicked', () => {
            this._setCardIndex(1);
        });
        this._setA11yName(calSwitchBtn, loc.a11y.calendar);

        const qiblaGearBtn = new St.Button({
            style_class: 'card-nav-btn card-gear-btn',
            y_align: Clutter.ActorAlign.CENTER,
            can_focus: true,
            reactive: true,
            track_hover: true,
            style: isRtl ? 'margin-right: 6px;' : 'margin-left: 6px;',
        });
        qiblaGearBtn.set_child(new St.Icon({
            icon_name: 'emblem-system-symbolic',
            icon_size: 14,
            style_class: 'card-gear-icon',
        }));
        qiblaGearBtn.connect('clicked', () => {
            this.menu.close();
            this._openSettings();
        });
        this._setA11yName(qiblaGearBtn, loc.a11y.settings);

        if (isRtl) {
            rightNavBox.add_child(qiblaGearBtn);
            rightNavBox.add_child(calSwitchBtn);
            topNavRow.add_child(rightNavBox);
            topNavRow.add_child(dotsBox);
            topNavRow.add_child(prayerSwitchBtn);
        } else {
            rightNavBox.add_child(calSwitchBtn);
            rightNavBox.add_child(qiblaGearBtn);
            topNavRow.add_child(prayerSwitchBtn);
            topNavRow.add_child(dotsBox);
            topNavRow.add_child(rightNavBox);
        }
        cardBox.add_child(topNavRow);

        // 2. Main Split Body: Compass Dial | Details & Stats
        const bodyRow = new St.BoxLayout({
            orientation: Clutter.Orientation.HORIZONTAL,
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
            style: 'margin-top: 4px; margin-bottom: 6px;',
        });

        if (!qiblaInfo) {
            const emptyLab = new St.Label({
                text: loc.qiblaNoCoords,
                style_class: 'qibla-detail-note',
                x_expand: true,
                x_align: Clutter.ActorAlign.CENTER,
                style: 'padding: 40px 0;',
            });
            cardBox.add_child(emptyLab);
            return cardBox;
        }

        const dialSize = 172;
        const cardinals = loc.qiblaCardinals || ['U', 'T', 'S', 'B'];
        const dialStack = new St.Widget({
            width: dialSize,
            height: dialSize,
            layout_manager: new Clutter.BinLayout(),
        });

        const compassArea = new St.DrawingArea({
            width: dialSize,
            height: dialSize,
        });
        compassArea.connect('repaint', (area) => {
            const cr = area.get_context();
            const [w, h] = area.get_surface_size();
            this._drawFullQiblaCompass(cr, w, h, qiblaInfo.deg, isLight, this._qiblaCompassWobbleDeg);
        });
        this._qiblaCompassArea = compassArea;
        dialStack.add_child(compassArea);

        // North / South labels overlay
        const nsOverlay = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            width: dialSize,
            height: dialSize,
            style: 'padding: 21px 0;',
        });
        nsOverlay.add_child(new St.Label({
            text: cardinals[0],
            style_class: 'qibla-compass-cardinal-north',
            x_align: Clutter.ActorAlign.CENTER,
        }));
        nsOverlay.add_child(new St.Widget({ y_expand: true }));
        nsOverlay.add_child(new St.Label({
            text: cardinals[2],
            style_class: 'qibla-compass-cardinal',
            x_align: Clutter.ActorAlign.CENTER,
        }));
        dialStack.add_child(nsOverlay);

        // West / East labels overlay (always physical West on left, East on right)
        const ewOverlay = new St.BoxLayout({
            orientation: Clutter.Orientation.HORIZONTAL,
            width: dialSize,
            height: dialSize,
            style: 'padding: 0 21px;',
        });
        ewOverlay.add_child(new St.Label({
            text: cardinals[3],
            style_class: 'qibla-compass-cardinal',
            y_align: Clutter.ActorAlign.CENTER,
        }));
        ewOverlay.add_child(new St.Widget({ x_expand: true }));
        ewOverlay.add_child(new St.Label({
            text: cardinals[1],
            style_class: 'qibla-compass-cardinal',
            y_align: Clutter.ActorAlign.CENTER,
        }));
        dialStack.add_child(ewOverlay);

        // Vertical subtle divider
        const vDivider = new St.Widget({
            style: `width: 1px; background-color: ${isLight ? 'rgba(0, 0, 0, 0.10)' : 'rgba(255, 255, 255, 0.12)'}; margin-left: 14px; margin-right: 14px;`,
            y_expand: true,
        });

        // Right Details Column
        const infoCol = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        });

        infoCol.add_child(new St.Label({
            text: loc.qiblaTitle,
            style_class: 'qibla-detail-title',
            x_expand: true,
            style: isRtl ? 'text-align: right;' : 'text-align: left;',
        }));

        infoCol.add_child(new St.Label({
            text: config.CITY_NAME || '',
            style_class: 'qibla-detail-city',
            x_expand: true,
            style: isRtl ? 'text-align: right;' : 'text-align: left;',
        }));

        const statsBox = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'calendar-split-prayer-box',
            x_expand: true,
            style: 'margin-top: 10px;',
        });

        const distFormatted = Number(qiblaInfo.distanceKm).toLocaleString(
            config.LANGUAGE === 'en' ? 'en-US' : 'id-ID'
        );
        const rows = [
            { label: loc.qiblaBearingLabel, value: `${qiblaInfo.deg}° (${qiblaInfo.dirFull})` },
            { label: loc.qiblaDistanceLabel, value: `${distFormatted} km` },
            { label: loc.qiblaCoordsLabel, value: `${Number(qiblaInfo.lat).toFixed(2)}°, ${Number(qiblaInfo.lon).toFixed(2)}°` },
        ];

        rows.forEach((r, idx) => {
            const rowBox = new St.BoxLayout({
                orientation: Clutter.Orientation.HORIZONTAL,
                style_class: 'calendar-split-prayer-row',
                x_expand: true,
                style: idx === rows.length - 1 ? 'padding: 5px 0; border-bottom-width: 0;' : 'padding: 5px 0;',
            });
            const kLab = new St.Label({
                text: r.label,
                style_class: 'calendar-split-prayer-name',
                x_expand: true,
                x_align: isRtl ? Clutter.ActorAlign.END : Clutter.ActorAlign.START,
                y_align: Clutter.ActorAlign.CENTER,
            });
            const vLab = new St.Label({
                text: r.value,
                style_class: 'calendar-split-prayer-time',
                style: isRtl ? 'font-family: inherit; text-align: left;' : 'font-family: inherit; text-align: right;',
                y_align: Clutter.ActorAlign.CENTER,
            });
            if (isRtl) {
                rowBox.add_child(vLab);
                rowBox.add_child(kLab);
            } else {
                rowBox.add_child(kLab);
                rowBox.add_child(vLab);
            }
            statsBox.add_child(rowBox);
        });
        infoCol.add_child(statsBox);

        const noteLab = new St.Label({
            text: loc.qiblaNorthNote,
            style_class: 'qibla-detail-note',
            x_align: isRtl ? Clutter.ActorAlign.END : Clutter.ActorAlign.START,
        });
        infoCol.add_child(noteLab);

        if (isRtl) {
            bodyRow.add_child(infoCol);
            bodyRow.add_child(vDivider);
            bodyRow.add_child(dialStack);
        } else {
            bodyRow.add_child(dialStack);
            bodyRow.add_child(vDivider);
            bodyRow.add_child(infoCol);
        }
        cardBox.add_child(bodyRow);

        return cardBox;
    }

    _getPageWidth() {
        const w = this._carouselViewport ? this._carouselViewport.get_width() : 0;
        return (w > 120 && w <= 470) ? w : 458;
    }

    _getPageStride() {
        return this._getPageWidth() + 32;
    }

    _getVisualIndex(cardIdx) {
        return this._carouselIsRtl ? (2 - cardIdx) : cardIdx;
    }

    _getCardFromVisual(visIdx) {
        return this._carouselIsRtl ? (2 - visIdx) : visIdx;
    }

    _cancelScrollSnapTimer() {
        if (this._scrollSnapTimer) {
            GLib.Source.remove(this._scrollSnapTimer);
            this._scrollSnapTimer = null;
        }
    }

    _getCurrentTrackX() {
        if (this._orderedPages && this._orderedPages[0]) {
            return this._orderedPages[0].translation_x;
        }
        return this._trackX || 0;
    }

    _stopTrackTransitions() {
        if (!this._orderedPages) return;
        this._orderedPages.forEach(page => {
            if (page) page.remove_all_transitions();
        });
    }

    _setTrackX(trackX) {
        this._trackX = trackX;
        if (!this._orderedPages) return;
        const w = this._getPageWidth();
        const stride = this._getPageStride();
        this._orderedPages.forEach((page, visIdx) => {
            if (!page) return;
            page.remove_all_transitions();
            const px = trackX + visIdx * stride;
            page.translation_x = px;
            // Show only pages intersecting the visible viewport
            page.opacity = (px < w && (px + w) > 0) ? 255 : 0;
        });
    }

    _applyTrackDragOffset(dragStartX, dx) {
        if (!this._orderedPages || this._orderedPages.length === 0) return;
        const stride = this._getPageStride();
        const minX = -2 * stride;
        let nextX = dragStartX + dx;
        if (nextX > 0) {
            nextX *= 0.25;
        } else if (nextX < minX) {
            nextX = minX + (nextX - minX) * 0.25;
        }
        this._setTrackX(nextX);
    }

    _snapTrackToVisualIndex(targetVis, durationMs = 280) {
        if (!this._orderedPages || this._orderedPages.length === 0) return;
        const clampedVis = Math.max(0, Math.min(2, targetVis));
        const targetIdx = this._getCardFromVisual(clampedVis);
        const w = this._getPageWidth();
        const stride = this._getPageStride();
        const targetX = -clampedVis * stride;
        const token = ++this._carouselAnimToken;

        this._activeCardIndex = targetIdx;
        this._trackX = targetX;

        if (this._reducedMotion) {
            this._setTrackX(targetX);
        } else {
            this._orderedPages.forEach((page, visIdx) => {
                if (!page) return;
                const startPx = page.translation_x;
                const endPx = targetX + visIdx * stride;
                const isMovingThroughView = (startPx < w && (startPx + w) > 0) || (endPx < w && (endPx + w) > 0);
                page.remove_all_transitions();
                page.opacity = isMovingThroughView ? 255 : 0;
                page.ease({
                    translation_x: endPx,
                    duration: durationMs,
                    mode: Clutter.AnimationMode.EASE_OUT_CUBIC,
                    onComplete: () => {
                        if (this._carouselAnimToken === token) {
                            page.opacity = (visIdx === clampedVis) ? 255 : 0;
                        }
                    },
                });
            });
        }

        if (targetIdx === 0) {
            this._startSunAnimation();
        } else {
            this._stopSunAnimation();
        }
        if (targetIdx === 2) {
            this._startQiblaCompassAnimation();
        } else {
            this._stopQiblaCompassAnimation();
        }
    }

    _finishTrackDrag(startCardIdx, dx, vxPxPerMs = 0) {
        if (!this._orderedPages || this._orderedPages.length === 0) return;
        const stride = this._getPageStride();
        const startVis = this._getVisualIndex(startCardIdx);
        const curPos = Math.max(0, Math.min(2, -this._getCurrentTrackX() / stride));

        const isFlick = Math.abs(dx) >= 48 && Math.abs(vxPxPerMs) >= 0.45 && ((dx < 0) === (vxPxPerMs < 0));
        let targetVis;
        if (isFlick) {
            targetVis = Math.max(0, Math.min(2, startVis + (dx < 0 ? 1 : -1)));
        } else {
            targetVis = Math.max(0, Math.min(2, Math.round(curPos)));
        }

        this._snapTrackToVisualIndex(targetVis, 280);
    }

    _stepCarousel(step) {
        const nowUs = GLib.get_monotonic_time();
        if (nowUs - (this._lastCarouselNavUs || 0) < 220000) {
            return false;
        }
        this._lastCarouselNavUs = nowUs;
        const nextIdx = (this._activeCardIndex + step + 3) % 3;
        this._setCardIndex(nextIdx);
        return true;
    }

    // Menu cepat di bawah carousel: tunda pengingat, buka kalender, atau ganti lokasi.
    // Tombol teks (bukan ikon) agar langsung terbaca pembaca layar dan tetap jelas
    // pada mode kontras tinggi.
    _createQuickActions(info) {
        const { config } = info;
        const loc = getLocale(config);
        const isRtl = (config.LANGUAGE === 'ar');
        const snoozeMinutes = this._getSnoozeMinutes(config);
        const row = new St.BoxLayout({
            orientation: Clutter.Orientation.HORIZONTAL,
            x_align: Clutter.ActorAlign.CENTER,
            style_class: 'card-quick-row',
        });

        const snoozeBtn = new St.Button({
            label: this._isSnoozed() ? loc.quickUnsnooze : loc.quickSnooze(snoozeMinutes),
            style_class: 'card-quick-btn',
            can_focus: true,
            reactive: true,
            track_hover: true,
        });
        snoozeBtn.connect('clicked', () => {
            this._toggleSnooze(snoozeMinutes);
            snoozeBtn.label = this._isSnoozed() ? loc.quickUnsnooze : loc.quickSnooze(snoozeMinutes);
            this._setA11yName(snoozeBtn, snoozeBtn.label);
        });

        const calendarBtn = new St.Button({
            label: loc.quickCalendar,
            style_class: 'card-quick-btn',
            can_focus: true,
            reactive: true,
            track_hover: true,
        });
        calendarBtn.connect('clicked', () => this._setCardIndex(1));

        const locationBtn = new St.Button({
            label: loc.quickLocation,
            style_class: 'card-quick-btn',
            can_focus: true,
            reactive: true,
            track_hover: true,
        });
        locationBtn.connect('clicked', () => {
            this.menu.close();
            this._openSettings();
        });

        const children = [snoozeBtn, calendarBtn, locationBtn];
        if (isRtl) children.reverse();
        for (const btn of children) {
            this._setA11yName(btn, btn.label);
            row.add_child(btn);
        }
        return row;
    }

    _isSnoozed() {
        return this._snoozeUntilMs > Date.now();
    }

    // ---- Lokasi tersimpan ----
    _getSavedLocations(config = this._readConfigFile()) {
        return normalizeLocations(config?.SAVED_LOCATIONS);
    }

    // Simpan lokasi aktif. Lokasi yang sama diperbarui (bukan diduplikasi) dan
    // zona waktu ikut disegarkan agar deteksi perjalanan tetap akurat.
    _saveCurrentLocation(config = this._readConfigFile()) {
        if (!this._settings) return null;
        const list = this._getSavedLocations(config);
        const timezone = currentTimezone();
        const candidate = createLocation(config, '', `loc-${Date.now().toString(36)}`, timezone);
        if (!candidate) return null;

        const existingIdx = list.findIndex(entry => sameLocation(entry, candidate));
        let entry = null;
        let updated = false;
        if (existingIdx !== -1) {
            entry = {...candidate, id: list[existingIdx].id, timezone: timezone || list[existingIdx].timezone};
            list[existingIdx] = entry;
            updated = true;
        } else if (list.length >= MAX_SAVED_LOCATIONS) {
            return {entry: null, updated: false, full: true};
        } else {
            entry = candidate;
            list.push(entry);
        }
        this._settings.set_string('saved-locations', serializeLocations(list));
        return {entry, updated, full: false};
    }

    _applySavedLocation(location) {
        if (!location || !this._settings) return false;
        const patch = locationToConfigPatch(location);
        this._applyingLocation = true;
        try {
            for (const [key, value] of Object.entries(patch)) {
                if (typeof value === 'number') this._settings.set_double(key, value);
                else this._settings.set_string(key, value);
            }
        } finally {
            this._applyingLocation = false;
        }
        this._configCache = null;
        this._lastPanelRgb = null;
        this._lastRingForegroundKey = null;
        this._panelLayoutKey = null;
        this._update();
        this._buildMenu();
        return true;
    }

    _notifyLocation(title, body) {
        if (this._isDndActive()) return;
        Main.notify(title, body);
    }

    _switchSavedLocation(entry) {
        const config = this._readConfigFile();
        if (!this._applySavedLocation(entry)) return;
        const loc = getLocale(config);
        this._notifyLocation(loc.locationSwitchedTitle, loc.locationSwitchedBody(entry.label));
        if (this.menu?.isOpen) this.menu.close();
    }

    _saveCurrentLocationAndNotify(config = this._readConfigFile()) {
        const loc = getLocale(config);
        const result = this._saveCurrentLocation(config);
        if (!result) return null;
        if (result.full) {
            this._notifyLocation(loc.savedLocations, loc.locationFullBody);
        } else if (result.entry) {
            this._notifyLocation(
                loc.locationSavedTitle,
                result.updated
                    ? loc.locationUpdatedBody(result.entry.label)
                    : loc.locationSavedBody(result.entry.label)
            );
        }
        this._buildMenu();
        return result;
    }

    // Zona waktu sistem dibaca dari /etc/localtime (symlink) atau /etc/timezone
    // agar perubahan saat sesi berjalan terdeteksi; Intl bisa menyimpan cache.
    _readSystemTimezone() {
        try {
            // GJS mengembalikan target symlink sebagai string (bukan [ok, target]).
            const target = GLib.file_read_link('/etc/localtime');
            if (typeof target === 'string' && target) {
                const marker = 'zoneinfo/';
                const idx = target.indexOf(marker);
                if (idx !== -1) return target.slice(idx + marker.length);
            }
        } catch (e) {}
        try {
            const [ok, bytes] = GLib.file_get_contents('/etc/timezone');
            if (ok) {
                const text = new TextDecoder().decode(bytes).trim().split('\n')[0];
                if (text) return text;
            }
        } catch (e) {}
        return currentTimezone();
    }

    // Deteksi perjalanan: zona waktu sistem berubah dan ada lokasi tersimpan yang
    // cocok. Pemeriksaan dibatasi sekali per menit agar tidak membebani tiap tick.
    _checkTimezoneChange(config = this._readConfigFile()) {
        const nowUs = GLib.get_monotonic_time();
        if (nowUs - (this._lastTimezoneCheckUs || 0) < 60 * 1000000) return null;
        this._lastTimezoneCheckUs = nowUs;

        const timezone = this._readSystemTimezone();
        if (!timezone) return null;
        if (!this._lastTimezone) {
            this._lastTimezone = timezone;
            return null;
        }
        if (timezone === this._lastTimezone) return null;
        this._lastTimezone = timezone;
        return this._handleTimezoneChange(timezone, config);
    }

    _handleTimezoneChange(timezone, config) {
        const loc = getLocale(config);
        const list = this._getSavedLocations(config);
        const matches = list.filter(entry => entry.timezone === timezone);
        const currentEntry = createLocation(config, '', 'current', timezone);
        const candidates = currentEntry
            ? matches.filter(entry => !sameLocation(entry, currentEntry))
            : matches;

        // Tidak ada kandidat: beri tahu perubahan zona waktu sekali per zona.
        // Lebih dari satu kandidat: jangan menebak, biarkan pengguna memilih.
        if (candidates.length !== 1) {
            if (matches.length === 0 && this._lastTimezoneNotice !== timezone) {
                this._lastTimezoneNotice = timezone;
                this._notifyLocation(loc.timezoneChangedTitle, loc.timezoneUnknownBody(timezone));
            }
            return null;
        }

        const match = candidates[0];
        if (config.AUTO_SWITCH_TIMEZONE) {
            // Ditunda ke idle: pergantian lokasi memicu rebuild yang tidak boleh
            // bersarang di dalam _update yang sedang berjalan.
            GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
                if (!this._isDestroyed) {
                    this._applySavedLocation(match);
                    this._notifyLocation(loc.locationSwitchedTitle, loc.locationSwitchedBody(match.label));
                }
                return GLib.SOURCE_REMOVE;
            });
        } else if (this._lastTimezoneNotice !== timezone) {
            this._lastTimezoneNotice = timezone;
            this._notifyLocation(loc.timezoneChangedTitle, loc.timezoneChangedBody(match.label, timezone));
        }
        return match;
    }

    // Submenu lokasi tersimpan: pilih cepat, simpan lokasi aktif, atau buka pengaturan.
    _appendLocationSwitcher(config, loc, force = false) {
        const saved = this._getSavedLocations(config);
        if (!saved.length && !force) return null;

        const submenu = new PopupMenu.PopupSubMenuMenuItem(loc.savedLocations);
        this._setA11yName(submenu, loc.savedLocations);

        const currentEntry = createLocation(config, '', 'current', '');
        for (const entry of saved) {
            const isCurrent = currentEntry ? sameLocation(entry, currentEntry) : false;
            const item = new PopupMenu.PopupMenuItem(`${isCurrent ? '● ' : ''}${entry.label}`);
            if (isCurrent) item.setSensitive(false);
            item.connect('activate', () => this._switchSavedLocation(entry));
            submenu.menu.addMenuItem(item);
        }

        if (saved.length) submenu.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        const saveItem = new PopupMenu.PopupMenuItem(loc.saveCurrentLocation);
        saveItem.connect('activate', () => this._saveCurrentLocationAndNotify(config));
        submenu.menu.addMenuItem(saveItem);

        const manageItem = new PopupMenu.PopupMenuItem(loc.manageLocations);
        manageItem.connect('activate', () => {
            this.menu.close();
            this._openSettings();
        });
        submenu.menu.addMenuItem(manageItem);

        this._section.addMenuItem(submenu);
        return submenu;
    }

    // Tunda/aktifkan kembali pengingat. Disimpan di memori; setelah GNOME Shell
    // dimulai ulang pengingat otomatis aktif kembali (default aman).
    _toggleSnooze(minutes = 30) {
        const loc = getLocale(this._readConfigFile());
        const dnd = this._isDndActive();
        if (this._isSnoozed()) {
            this._snoozeUntilMs = 0;
            if (!dnd) Main.notify(loc.snoozeCancelTitle, loc.snoozeCancelBody);
        } else {
            this._snoozeUntilMs = Date.now() + minutes * 60000;
            if (!dnd) Main.notify(loc.snoozeTitle, loc.snoozeBody(minutes));
        }
    }

    _createCardCarousel(info, hijri) {
        const { config, now } = info;
        const isLight = this._isLightTheme(config);
        const isRtl = (config.LANGUAGE === 'ar');
        this._carouselIsRtl = isRtl;

        // Static outer card keeps border-radius and box-shadow completely smooth and unclipped
        const carouselShell = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: this._getCardContainerStyleClass(isLight, isRtl),
            reactive: true,
        });

        const CARD_PAGE_WIDTH = 458;
        const CARD_STRIDE = CARD_PAGE_WIDTH + 32;
        const viewportClip = new St.Widget({
            layout_manager: new Clutter.BinLayout(),
            style_class: 'nusa-card-viewport',
            clip_to_allocation: true,
            width: CARD_PAGE_WIDTH,
        });
        viewportClip.connect('notify::allocation', () => {
            const box = viewportClip.get_allocation_box();
            const allocW = box ? box.get_width() : 0;
            const allocH = box ? box.get_height() : 0;
            if (allocW > 0 && allocH > 0) {
                viewportClip.set_clip(0, 0, allocW, allocH);
            }
        });
        this._carouselViewport = viewportClip;

        this._prayerCard = this._createNusaCard(info, hijri);
        this._calendarCard = this._createCalendarCard(config, now);
        this._qiblaCard = this._createQiblaCard(config);

        if (this._activeCardIndex === undefined || this._activeCardIndex < 0 || this._activeCardIndex > 2) {
            this._activeCardIndex = 0;
        }

        const orderedPages = isRtl
            ? [this._qiblaCard, this._calendarCard, this._prayerCard]
            : [this._prayerCard, this._calendarCard, this._qiblaCard];
        this._orderedPages = orderedPages;

        const initVis = this._getVisualIndex(this._activeCardIndex);
        const initX = -initVis * CARD_STRIDE;
        this._trackX = initX;
        orderedPages.forEach((page, visIdx) => {
            page.translation_x = initX + visIdx * CARD_STRIDE;
            page.opacity = (visIdx === initVis) ? 255 : 0;
            viewportClip.add_child(page);
        });
        carouselShell.add_child(viewportClip);
        carouselShell.add_child(this._createQuickActions(info));

        // 1. PanGesture (GNOME 49-51): handles BOTH touchscreen swipe and mouse drag 1:1
        if (typeof Clutter.PanGesture === 'function' && Clutter.PanAxis) {
            const panGesture = new Clutter.PanGesture({
                pan_axis: Clutter.PanAxis.X,
                begin_threshold: 8,
            });
            let dragStartX = 0;
            let dragStartCardIdx = this._activeCardIndex;
            let lastDx = 0;
            let prevDx = 0;
            let lastUs = 0;
            let prevUs = 0;
            let vx = 0;

            panGesture.connect('recognize', () => {
                this._cancelScrollSnapTimer();
                dragStartX = this._getCurrentTrackX();
                this._stopTrackTransitions();
                dragStartCardIdx = this._activeCardIndex;
                lastDx = 0;
                prevDx = 0;
                lastUs = GLib.get_monotonic_time();
                prevUs = lastUs;
                vx = 0;
            });

            panGesture.connect('pan-update', () => {
                const nowUs = GLib.get_monotonic_time();
                const delta = panGesture.get_accumulated_delta();
                const dx = delta ? delta.get_x() : 0;
                const dtMs = (nowUs - prevUs) / 1000;
                if (dtMs >= 2) {
                    vx = (dx - prevDx) / dtMs;
                    prevDx = lastDx;
                    prevUs = lastUs;
                }
                lastDx = dx;
                lastUs = nowUs;
                this._applyTrackDragOffset(dragStartX, dx);
            });

            panGesture.connect('end', () => {
                const nowUs = GLib.get_monotonic_time();
                const effVx = (nowUs - lastUs > 120000) ? 0 : vx;
                this._finishTrackDrag(dragStartCardIdx, lastDx, effVx);
            });

            panGesture.connect('cancel', () => {
                this._snapTrackToVisualIndex(this._getVisualIndex(dragStartCardIdx), 240);
            });

            carouselShell.add_action(panGesture);
        } else {
            // GNOME 45-48 fallback: touchscreen capture 1:1 drag
            let touchDrag = null;
            carouselShell.connect('captured-event', (actor, event) => {
                const type = event.type();
                if (type === Clutter.EventType.TOUCH_BEGIN) {
                    const [sx, sy] = event.get_coords();
                    touchDrag = {
                        seq: event.get_event_sequence(),
                        startX: sx,
                        startY: sy,
                        dragStartX: this._getCurrentTrackX(),
                        dragStartCardIdx: this._activeCardIndex,
                        lastDx: 0,
                        prevDx: 0,
                        lastUs: GLib.get_monotonic_time(),
                        prevUs: GLib.get_monotonic_time(),
                        vx: 0,
                        dragging: false,
                    };
                    return Clutter.EVENT_PROPAGATE;
                }
                if (!touchDrag || event.get_event_sequence() !== touchDrag.seq) {
                    return Clutter.EVENT_PROPAGATE;
                }
                if (type === Clutter.EventType.TOUCH_UPDATE) {
                    const [cx, cy] = event.get_coords();
                    const dx = cx - touchDrag.startX;
                    const dy = cy - touchDrag.startY;
                    const nowUs = GLib.get_monotonic_time();

                    if (!touchDrag.dragging) {
                        if (Math.abs(dx) >= 10 && Math.abs(dx) > Math.abs(dy) * 1.15) {
                            touchDrag.dragging = true;
                            this._cancelScrollSnapTimer();
                            touchDrag.dragStartX = this._getCurrentTrackX();
                            this._stopTrackTransitions();
                            touchDrag.dragStartCardIdx = this._activeCardIndex;
                        } else {
                            return Clutter.EVENT_PROPAGATE;
                        }
                    }

                    const dtMs = (nowUs - touchDrag.prevUs) / 1000;
                    if (dtMs >= 2) {
                        touchDrag.vx = (dx - touchDrag.prevDx) / dtMs;
                        touchDrag.prevDx = touchDrag.lastDx;
                        touchDrag.prevUs = touchDrag.lastUs;
                    }
                    touchDrag.lastDx = dx;
                    touchDrag.lastUs = nowUs;
                    this._applyTrackDragOffset(touchDrag.dragStartX, dx);
                    return Clutter.EVENT_STOP;
                }
                if (type === Clutter.EventType.TOUCH_END || type === Clutter.EventType.TOUCH_CANCEL) {
                    const drag = touchDrag;
                    touchDrag = null;
                    if (drag.dragging) {
                        if (type === Clutter.EventType.TOUCH_CANCEL) {
                            this._snapTrackToVisualIndex(this._getVisualIndex(drag.dragStartCardIdx), 240);
                        } else {
                            const effVx = (GLib.get_monotonic_time() - drag.lastUs > 120000) ? 0 : drag.vx;
                            this._finishTrackDrag(drag.dragStartCardIdx, drag.lastDx, effVx);
                        }
                        return Clutter.EVENT_STOP;
                    }
                    return Clutter.EVENT_PROPAGATE;
                }
                return Clutter.EVENT_PROPAGATE;
            });
        }

        // 2. Smooth 2-finger touchpad scroll + mouse wheel
        carouselShell.connect('scroll-event', (actor, event) => {
            const direction = event.get_scroll_direction();
            if (direction === Clutter.ScrollDirection.SMOOTH) {
                const [dx, dy] = event.get_scroll_delta();
                const finishFlags = event.get_scroll_finish_flags ? event.get_scroll_finish_flags() : 0;

                if (Math.abs(dx) >= Math.abs(dy) && Math.abs(dx) > 0.001) {
                    this._cancelScrollSnapTimer();
                    const curX = this._getCurrentTrackX();
                    this._applyTrackDragOffset(curX, -dx * 28);

                    const finishedH = Clutter.ScrollFinishFlags && (finishFlags & Clutter.ScrollFinishFlags.HORIZONTAL);
                    if (finishedH) {
                        const curPos = -this._getCurrentTrackX() / this._getPageStride();
                        this._snapTrackToVisualIndex(Math.round(curPos), 260);
                    } else {
                        this._scrollSnapTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 110, () => {
                            this._scrollSnapTimer = null;
                            if (!this._isDestroyed && this._orderedPages && this._orderedPages.length > 0) {
                                const curPos = -this._getCurrentTrackX() / this._getPageStride();
                                this._snapTrackToVisualIndex(Math.round(curPos), 260);
                            }
                            return GLib.SOURCE_REMOVE;
                        });
                    }
                    return Clutter.EVENT_STOP;
                }

                if (Math.abs(dy) >= 0.45) {
                    this._stepCarousel(dy > 0 ? 1 : -1);
                    return Clutter.EVENT_STOP;
                }
                return Clutter.EVENT_PROPAGATE;
            }

            if (direction === Clutter.ScrollDirection.DOWN || (direction === Clutter.ScrollDirection.RIGHT && !isRtl) || (direction === Clutter.ScrollDirection.LEFT && isRtl)) {
                this._stepCarousel(1);
                return Clutter.EVENT_STOP;
            } else if (direction === Clutter.ScrollDirection.UP || (direction === Clutter.ScrollDirection.LEFT && !isRtl) || (direction === Clutter.ScrollDirection.RIGHT && isRtl)) {
                this._stepCarousel(-1);
                return Clutter.EVENT_STOP;
            }
            return Clutter.EVENT_PROPAGATE;
        });

        return carouselShell;
    }

    _setCardIndex(idx) {
        if (idx < 0 || idx > 2 || this._activeCardIndex === idx) return;
        this._cancelScrollSnapTimer();
        const targetVis = this._getVisualIndex(idx);
        const stride = this._getPageStride();
        const distPages = Math.abs(this._getCurrentTrackX() - (-targetVis * stride)) / stride;
        const duration = Math.round(240 + 70 * Math.min(2, distPages));
        this._snapTrackToVisualIndex(targetVis, duration);
    }

    _getHijriForDate(date, offsetDays = 0) {
        return getHijriForDate(date, offsetDays);
    }

    _getFastingInfo(gregDate, hDay, hMonth, loc = null, isLight = false) {
        return getFastingInfo(gregDate, hDay, hMonth, loc, isLight);
    }

    _getHijriMonthRangeString(year, month, offsetDays = 0, loc = null) {
        return getHijriMonthRangeString(year, month, offsetDays, loc);
    }

    _readScheduleForDate(dateStr, config) {
        if (!dateStr) return null;
        const schedule = this._readTodaySchedule(dateStr, config);
        if (schedule) return schedule;

        // Cache miss: trigger async month fetch for dateStr so times appear automatically
        const y = parseInt(dateStr.substring(0, 4), 10);
        const m = parseInt(dateStr.substring(5, 7), 10);
        if (!isNaN(y) && !isNaN(m)) {
            this._fetchMonthScheduleAsync(y, m, config);
        }

        return null;
    }

    _fetchMonthScheduleAsync(year, month, config) {
        if (this._isDestroyed) return;
        if (!this._fetchingMonths) this._fetchingMonths = new Set();
        const monthStr = String(month).padStart(2, '0');
        const key = `${year}-${monthStr}`;
        const cacheBase = this._getScheduleCacheBase(config);
        const cacheDir = GLib.build_filenamev([cacheBase, key]);
        if (this._fetchingMonths.has(cacheDir)) return;
        this._fetchingMonths.add(cacheDir);

        const isCoords = ((config.LOCATION_MODE || 'city') === 'coords');
        const country = config.COUNTRY || 'ID';
        const isIndo = (!isCoords && country === 'ID');
        const school = config.ASR_SCHOOL || 0;

        let url = '';
        if (isIndo) {
            const cityId = config.CITY_ID || '0606';
            url = `https://api.myquran.com/v2/sholat/jadwal/${cityId}/${year}/${monthStr}`;
        } else if (isCoords) {
            const lat = config.LATITUDE || 0;
            const lon = config.LONGITUDE || 0;
            const method = config.CALC_METHOD || 20;
            url = `https://api.aladhan.com/v1/calendar/${year}/${month}?latitude=${lat}&longitude=${lon}&method=${method}&school=${school}`;
        } else {
            const city = encodeURIComponent(config.CITY_NAME || 'Makkah');
            const countryName = encodeURIComponent(config.COUNTRY_NAME || 'Saudi Arabia');
            const method = config.CALC_METHOD || 4;
            url = `https://api.aladhan.com/v1/calendarByCity/${year}/${month}?city=${city}&country=${countryName}&method=${method}&school=${school}`;
        }

        let triedFallback = false;
        const handleSuccess = (parsed, rawText) => {
            let saved = false;
            try {
                if (this._isDestroyed) return;
                const activeConfig = this._readConfigFile();
                if (this._getScheduleCacheBase(activeConfig) !== cacheBase) return;
                GLib.mkdir_with_parents(cacheDir, 0o755);

                if (parsed?.status && Array.isArray(parsed.data?.jadwal) &&
                    Number(parsed.data.id) === Number(config.CITY_ID || '0606')) {
                    const monthFile = GLib.build_filenamev([cacheDir, 'month.json']);
                    GLib.file_set_contents(monthFile, rawText);

                    for (const item of parsed.data.jadwal) {
                        if (item.date) {
                            const dayFile = GLib.build_filenamev([cacheDir, `${item.date}.json`]);
                            const dailyData = JSON.stringify({
                                imsak: item.imsak || this._adjustTime(item.subuh, -10),
                                subuh: item.subuh,
                                terbit: item.terbit,
                                dhuha: item.dhuha || this._adjustTime(item.terbit, 20),
                                dzuhur: item.dzuhur,
                                ashar: item.ashar,
                                maghrib: item.maghrib,
                                isya: item.isya,
                            });
                            GLib.file_set_contents(dayFile, dailyData);
                        }
                    }
                    saved = true;
                } else if (parsed?.code === 200 && Array.isArray(parsed.data)) {
                    const monthFile = GLib.build_filenamev([cacheDir, 'month.json']);
                    GLib.file_set_contents(monthFile, rawText);

                    const cleanTime = (t) => t ? t.split(' ')[0].substring(0, 5) : '--:--';

                    const firstMeta = parsed.data[0]?.meta;
                    if (firstMeta && this._isValidCoords(firstMeta.latitude, firstMeta.longitude)) {
                        this._saveQiblaCoords(config, firstMeta.latitude, firstMeta.longitude);
                    }

                    for (const item of parsed.data) {
                        if (item.date && item.date.gregorian && item.date.gregorian.date) {
                            const parts = item.date.gregorian.date.split('-');
                            const ymd = `${parts[2]}-${parts[1]}-${parts[0]}`;
                            const dayFile = GLib.build_filenamev([cacheDir, `${ymd}.json`]);
                            const terbitStr = cleanTime(item.timings.Sunrise);
                            const fajrStr = cleanTime(item.timings.Fajr);
                            const imsakStr = cleanTime(item.timings.Imsak);
                            const dailyData = JSON.stringify({
                                imsak: imsakStr !== '--:--' ? imsakStr : this._adjustTime(fajrStr, -10),
                                subuh: fajrStr,
                                terbit: terbitStr,
                                dhuha: this._adjustTime(terbitStr, 20),
                                dzuhur: cleanTime(item.timings.Dhuhr),
                                ashar: cleanTime(item.timings.Asr),
                                maghrib: cleanTime(item.timings.Maghrib),
                                isya: cleanTime(item.timings.Isha),
                            });
                            GLib.file_set_contents(dayFile, dailyData);

                            if (item.date.hijri) {
                                const hijriCacheDir = GLib.build_filenamev([cacheBase, 'hijri']);
                                GLib.mkdir_with_parents(hijriCacheDir, 0o755);
                                const hijriFile = GLib.build_filenamev([hijriCacheDir, `${ymd}-0.json`]);
                                const hData = {
                                    status: true,
                                    data: {
                                        date: [
                                            `${item.date.hijri.year}-${String(item.date.hijri.month.number).padStart(2, '0')}-${String(item.date.hijri.day).padStart(2, '0')}`,
                                            String(parseInt(item.date.hijri.day, 10)),
                                            item.date.hijri.month.en || '',
                                            String(item.date.hijri.year),
                                        ],
                                    },
                                };
                                GLib.file_set_contents(hijriFile, JSON.stringify(hData));
                            }
                        }
                    }
                    saved = true;
                }

                if (saved) {
                    this._todayScheduleCache?.clear();
                    if (this._selectedCalDate) {
                        const selYM = `${this._selectedCalDate.getFullYear()}-${String(this._selectedCalDate.getMonth() + 1).padStart(2, '0')}`;
                        if (selYM === key) {
                            this._updateCalendarDetail(this._selectedCalDate, activeConfig);
                        }
                    }
                    const now = GLib.DateTime.new_now_local();
                    if (now.format('%Y-%m') === key || now.add_days(1)?.format('%Y-%m') === key) {
                        this._update();
                    }
                }
            } finally {
                this._fetchingMonths?.delete(cacheDir);
            }

            if (!saved && !triedFallback && !this._isDestroyed) {
                const activeConfig = this._readConfigFile();
                if (this._getScheduleCacheBase(activeConfig) === cacheBase) {
                    handleFailure();
                }
            }
        };

        const readCachedCoords = () => {
            try {
                const qFile = GLib.build_filenamev([this._getCacheBase(), `qibla-${this._getQiblaFileKey(config)}.json`]);
                if (GLib.file_test(qFile, GLib.FileTest.EXISTS)) {
                    const [ok, bytes] = GLib.file_get_contents(qFile);
                    if (ok) {
                        const parsed = JSON.parse(new TextDecoder().decode(bytes));
                        if (this._isValidCoords(parsed.lat, parsed.lon)) {
                            return {lat: parsed.lat, lon: parsed.lon};
                        }
                    }
                }
            } catch (e) {}
            return null;
        };

        const handleFailure = () => {
            if (isIndo && !triedFallback) {
                // MyQuran gagal: coba Aladhan (metode 20 = Kemenag) memakai koordinat
                // cache bila ada, atau nama kota + Indonesia.
                triedFallback = true;
                this._fetchingMonths?.add(cacheDir);
                const coords = readCachedCoords();
                let fallbackUrl;
                if (coords) {
                    fallbackUrl = `https://api.aladhan.com/v1/calendar/${year}/${month}?latitude=${coords.lat}&longitude=${coords.lon}&method=20&school=${school}`;
                } else {
                    const city = encodeURIComponent((config.CITY_NAME || '').replace(/^(KAB\.|KOTA)\s+/i, '').trim() || 'Jakarta');
                    fallbackUrl = `https://api.aladhan.com/v1/calendarByCity/${year}/${month}?city=${city}&country=Indonesia&method=20&school=${school}`;
                }
                this._httpGetJson(
                    fallbackUrl,
                    handleSuccess,
                    () => {
                        this._fetchingMonths?.delete(cacheDir);
                    }
                );
                return;
            }
            this._fetchingMonths?.delete(cacheDir);
        };

        this._httpGetJson(url, handleSuccess, handleFailure);
    }

    _createCalendarCard(config, now) {
        const isLight = this._isLightTheme(config);
        const isRtl = (config.LANGUAGE === 'ar');

        const cardBox = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'nusa-card-page',
            width: 458,
            y_align: Clutter.ActorAlign.CENTER,
        });

        const loc = getLocale(config);

        if (!this._calYear) this._calYear = now.get_year();
        if (!this._calMonth) this._calMonth = now.get_month();
        if (!this._selectedCalDate) this._selectedCalDate = new Date();

        // 1. Top Carousel Navigation Row
        const topNavRow = new St.BoxLayout({
            orientation: Clutter.Orientation.HORIZONTAL,
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
            style: 'margin-bottom: 6px;',
        });

        const prayerSwitchBtn = new St.Button({
            label: loc.prayerBtn,
            style_class: 'card-nav-btn',
            y_align: Clutter.ActorAlign.CENTER,
            can_focus: true,
            reactive: true,
            track_hover: true,
        });
        prayerSwitchBtn.connect('clicked', () => {
            this._setCardIndex(0);
        });
        this._setA11yName(prayerSwitchBtn, loc.a11y.prayerCard);

        // Center dots
        const dotsBox = this._createCarouselDots(1, isRtl);
        dotsBox.x_expand = true;
        dotsBox.x_align = Clutter.ActorAlign.CENTER;

        // Right/Left "Hari Ini" button + Gear button
        const rightNavBox = new St.BoxLayout({
            orientation: Clutter.Orientation.HORIZONTAL,
            y_align: Clutter.ActorAlign.CENTER,
        });

        const todayBtn = new St.Button({
            label: loc.todayBtn,
            style_class: 'card-nav-btn',
            y_align: Clutter.ActorAlign.CENTER,
            can_focus: true,
            reactive: true,
            track_hover: true,
        });
        todayBtn.connect('clicked', () => {
            const today = new Date();
            this._calYear = today.getFullYear();
            this._calMonth = today.getMonth() + 1;
            this._selectedCalDate = today;
            this._refreshCalendarCard();
        });
        this._setA11yName(todayBtn, loc.a11y.today);

        const calGearBtn = new St.Button({
            style_class: 'card-nav-btn card-gear-btn',
            y_align: Clutter.ActorAlign.CENTER,
            can_focus: true,
            reactive: true,
            track_hover: true,
            style: isRtl ? 'margin-right: 6px;' : 'margin-left: 6px;',
        });
        calGearBtn.set_child(new St.Icon({
            icon_name: 'emblem-system-symbolic',
            icon_size: 14,
            style_class: 'card-gear-icon',
        }));
        calGearBtn.connect('clicked', () => {
            this.menu.close();
            this._openSettings();
        });
        this._setA11yName(calGearBtn, loc.a11y.settings);

        if (isRtl) {
            rightNavBox.add_child(calGearBtn);
            rightNavBox.add_child(todayBtn);
            topNavRow.add_child(rightNavBox);
            topNavRow.add_child(dotsBox);
            topNavRow.add_child(prayerSwitchBtn);
        } else {
            rightNavBox.add_child(todayBtn);
            rightNavBox.add_child(calGearBtn);
            topNavRow.add_child(prayerSwitchBtn);
            topNavRow.add_child(dotsBox);
            topNavRow.add_child(rightNavBox);
        }

        cardBox.add_child(topNavRow);

        // 2. Main 2-Column Split Body (Detail & Prayer Times | Calendar)
        const mainSplitRow = new St.BoxLayout({
            orientation: Clutter.Orientation.HORIZONTAL,
            x_expand: true,
            y_expand: true,
        });

        // ==========================================
        // DETAIL PANE: Selected Date & Vertical Prayer Schedule
        // ==========================================
        const leftPane = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            width: 180,
            y_align: Clutter.ActorAlign.START,
            x_align: isRtl ? Clutter.ActorAlign.END : Clutter.ActorAlign.START,
        });

        // Date Headers
        this._calDetailDateLabel = new St.Label({
            text: '',
            style_class: 'calendar-split-date-title',
            x_align: isRtl ? Clutter.ActorAlign.END : Clutter.ActorAlign.START,
        });
        this._calDetailHijriLabel = new St.Label({
            text: '',
            style_class: 'calendar-split-hijri-sub',
            x_align: isRtl ? Clutter.ActorAlign.END : Clutter.ActorAlign.START,
        });
        leftPane.add_child(this._calDetailDateLabel);
        leftPane.add_child(this._calDetailHijriLabel);

        // Fasting Note (always visible placeholder to keep layout rock-solid)
        this._calDetailBadge = new St.Label({
            text: '\u00A0',
            style_class: 'calendar-detail-badge',
            x_align: isRtl ? Clutter.ActorAlign.END : Clutter.ActorAlign.START,
            y_align: Clutter.ActorAlign.CENTER,
            style: `color: transparent; margin-top: 3px; margin-bottom: 5px; text-align: ${isRtl ? 'right' : 'left'};`,
            visible: true,
        });
        this._calDetailBadge.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        leftPane.add_child(this._calDetailBadge);

        // Vertical Prayer Box
        const vPrayerBox = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'calendar-split-prayer-box',
        });

        this._calPrayerLabels = {};
        this._calPrayerNameLabels = {};
        const pNames = [
            { id: 'imsak', name: loc.prayerNames.imsak },
            { id: 'subuh', name: loc.prayerNames.subuh },
            { id: 'terbit', name: loc.prayerNames.terbit },
            { id: 'dhuha', name: loc.prayerNames.dhuha },
            { id: 'dzuhur', name: loc.prayerNames.dzuhur },
            { id: 'ashar', name: loc.prayerNames.ashar },
            { id: 'maghrib', name: loc.prayerNames.maghrib },
            { id: 'isya', name: loc.prayerNames.isya },
        ];

        pNames.forEach(p => {
            const row = new St.BoxLayout({
                orientation: Clutter.Orientation.HORIZONTAL,
                x_expand: true,
                y_align: Clutter.ActorAlign.CENTER,
                style_class: 'calendar-split-prayer-row',
            });

            const nameLab = new St.Label({
                text: p.name,
                style_class: 'calendar-split-prayer-name',
                x_expand: true,
                x_align: isRtl ? Clutter.ActorAlign.END : Clutter.ActorAlign.START,
                y_align: Clutter.ActorAlign.CENTER,
            });
            const timeLab = new St.Label({
                text: '--:--',
                style_class: 'calendar-split-prayer-time',
                x_align: isRtl ? Clutter.ActorAlign.START : Clutter.ActorAlign.END,
                y_align: Clutter.ActorAlign.CENTER,
                style: isRtl ? 'text-align: left;' : '',
            });

            if (isRtl) {
                row.add_child(timeLab);
                row.add_child(nameLab);
            } else {
                row.add_child(nameLab);
                row.add_child(timeLab);
            }
            this._calPrayerNameLabels[p.id] = nameLab;
            this._calPrayerLabels[p.id] = timeLab;
            vPrayerBox.add_child(row);
        });

        leftPane.add_child(vPrayerBox);

        // Compact Fasting Legend
        const legendColor = isLight ? 'rgba(30, 32, 36, 0.65)' : 'rgba(255, 255, 255, 0.50)';
        const legendBox = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'calendar-split-legend',
            x_align: isRtl ? Clutter.ActorAlign.END : Clutter.ActorAlign.START,
        });
        const legRow1 = new St.BoxLayout({ orientation: Clutter.Orientation.HORIZONTAL });
        legRow1.add_child(new St.Label({ text: `🟢 ${loc.fastingLegend.monThu}`, style: `color: ${legendColor}; font-size: 0.68em; margin-right: 8px;` }));
        legRow1.add_child(new St.Label({ text: `🟡 ${loc.fastingLegend.ayyamulBidh}`, style: `color: ${legendColor}; font-size: 0.68em;` }));
        const legRow2 = new St.BoxLayout({ orientation: Clutter.Orientation.HORIZONTAL, style: 'margin-top: 2px;' });
        legRow2.add_child(new St.Label({ text: `🔵 ${loc.fastingLegend.special}`, style: `color: ${legendColor}; font-size: 0.68em;` }));
        const legRow3 = new St.BoxLayout({ orientation: Clutter.Orientation.HORIZONTAL, style: 'margin-top: 2px;' });
        legRow3.add_child(new St.Label({ text: `🟣 ${loc.fastingLegend.events}`, style: `color: ${legendColor}; font-size: 0.68em; margin-right: 8px;` }));
        legRow3.add_child(new St.Label({ text: `🔷 ${loc.fastingLegend.tarawih}`, style: `color: ${legendColor}; font-size: 0.68em;` }));
        legendBox.add_child(legRow1);
        legendBox.add_child(legRow2);
        legendBox.add_child(legRow3);
        leftPane.add_child(legendBox);

        // Vertical Divider between Detail and Calendar Panes
        const vDivider = new St.Widget({
            style: `width: 1px; background-color: ${isLight ? 'rgba(0, 0, 0, 0.10)' : 'rgba(255, 255, 255, 0.10)'}; margin-left: ${isRtl ? 11 : 8}px; margin-right: ${isRtl ? 8 : 11}px;`,
        });

        // ==========================================
        // CALENDAR PANE: Compact Calendar
        // ==========================================
        const rightPane = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            width: 256,
            x_expand: true,
            y_align: Clutter.ActorAlign.START,
        });

        // Month Nav Row
        const monthNavRow = new St.BoxLayout({
            orientation: Clutter.Orientation.HORIZONTAL,
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER,
            style: 'width: 256px; margin-bottom: 6px;',
        });

        const prevMonthBtn = new St.Button({
            label: isRtl ? '›' : '‹',
            style_class: 'calendar-nav-arrow-btn',
            can_focus: true,
            reactive: true,
            x_align: isRtl ? Clutter.ActorAlign.END : Clutter.ActorAlign.START,
            y_align: Clutter.ActorAlign.CENTER,
        });
        prevMonthBtn.connect('clicked', () => {
            if (this._calMonth === 1) {
                this._calMonth = 12;
                this._calYear -= 1;
            } else {
                this._calMonth -= 1;
            }
            this._refreshCalendarCard();
        });
        this._setA11yName(prevMonthBtn, loc.a11y.prevMonth);

        const monthTitleBox = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER,
        });

        this._calMonthTitleLabel = new St.Label({
            text: `${loc.gregorianMonths[this._calMonth]} ${this._calYear}`,
            style_class: 'calendar-header-title',
            x_align: Clutter.ActorAlign.CENTER,
        });
        this._calHijriSubtitleLabel = new St.Label({
            text: this._getHijriMonthRangeString(this._calYear, this._calMonth, config.KOREKSI_HIJRI, loc),
            style_class: 'calendar-header-sub',
            x_align: Clutter.ActorAlign.CENTER,
        });
        this._calHijriSubtitleLabel.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
        monthTitleBox.add_child(this._calMonthTitleLabel);
        monthTitleBox.add_child(this._calHijriSubtitleLabel);

        const nextMonthBtn = new St.Button({
            label: isRtl ? '‹' : '›',
            style_class: 'calendar-nav-arrow-btn',
            can_focus: true,
            reactive: true,
            x_align: isRtl ? Clutter.ActorAlign.START : Clutter.ActorAlign.END,
            y_align: Clutter.ActorAlign.CENTER,
        });
        nextMonthBtn.connect('clicked', () => {
            if (this._calMonth === 12) {
                this._calMonth = 1;
                this._calYear += 1;
            } else {
                this._calMonth += 1;
            }
            this._refreshCalendarCard();
        });
        this._setA11yName(nextMonthBtn, loc.a11y.nextMonth);

        if (isRtl) {
            monthNavRow.add_child(nextMonthBtn);
            monthNavRow.add_child(monthTitleBox);
            monthNavRow.add_child(prevMonthBtn);
        } else {
            monthNavRow.add_child(prevMonthBtn);
            monthNavRow.add_child(monthTitleBox);
            monthNavRow.add_child(nextMonthBtn);
        }

        rightPane.add_child(monthNavRow);

        // Compact Calendar Grid Container (7 columns x 32px = 224px)
        this._calGridBox = new St.BoxLayout({
            orientation: Clutter.Orientation.HORIZONTAL,
            x_align: Clutter.ActorAlign.CENTER,
            style: 'width: 224px;',
        });
        rightPane.add_child(this._calGridBox);

        if (isRtl) {
            mainSplitRow.add_child(rightPane);
            mainSplitRow.add_child(vDivider);
            mainSplitRow.add_child(leftPane);
        } else {
            mainSplitRow.add_child(leftPane);
            mainSplitRow.add_child(vDivider);
            mainSplitRow.add_child(rightPane);
        }

        this._calDetailBox = leftPane;
        cardBox.add_child(mainSplitRow);

        // Populate initial grid & detail
        this._populateCalendarGrid(config);
        this._updateCalendarDetail(this._selectedCalDate, config);

        return cardBox;
    }

    _populateCalendarGrid(config) {
        if (!this._calGridBox) return;
        this._calGridBox.destroy_all_children();
        this._calCellButtons = new Map();

        const year = this._calYear;
        const month = this._calMonth;

        // Auto-fetch this month from API asynchronously if not yet cached
        const ym = `${year}-${String(month).padStart(2, '0')}`;
        const monthPath = GLib.build_filenamev([this._getScheduleCacheBase(config), ym, 'month.json']);
        if (!GLib.file_test(monthPath, GLib.FileTest.EXISTS)) {
            this._fetchMonthScheduleAsync(year, month, config);
        }

        const firstDay = new Date(year, month - 1, 1);
        const lastDay = new Date(year, month, 0);
        const prevMonthLastDay = new Date(year, month - 1, 0);

        const startCol = firstDay.getDay(); // 0 is Sunday
        const totalDays = lastDay.getDate();
        const prevTotalDays = prevMonthLastDay.getDate();

        const cells = [];
        // 1. Previous month days
        for (let i = startCol - 1; i >= 0; i--) {
            const dNum = prevTotalDays - i;
            cells.push({
                date: new Date(year, month - 2, dNum),
                dayNum: dNum,
                isCurrentMonth: false,
            });
        }
        // 2. Current month days
        for (let d = 1; d <= totalDays; d++) {
            cells.push({
                date: new Date(year, month - 1, d),
                dayNum: d,
                isCurrentMonth: true,
            });
        }
        // 3. Next month days: ALWAYS 42 cells (6 rows x 7 days) so height never shifts!
        const targetCells = 42;
        let nextD = 1;
        while (cells.length < targetCells) {
            cells.push({
                date: new Date(year, month, nextD),
                dayNum: nextD,
                isCurrentMonth: false,
            });
            nextD++;
        }

        const today = new Date();
        const todayYMD = dateKey(today);
        const selectedYMD = this._selectedCalDate ? dateKey(this._selectedCalDate) : todayYMD;

        const loc = getLocale(config);
        const isLight = this._isLightTheme(config);
        const isRtl = (config.LANGUAGE === 'ar');
        const dayHeaderClass = (col) => {
            if (col === 0) return 'calendar-day-header calendar-day-header-sun';
            if (col === 5) return 'calendar-day-header calendar-day-header-fri';
            return 'calendar-day-header';
        };

        for (let i = 0; i < 7; i++) {
            const c = isRtl ? (6 - i) : i;
            const colBox = new St.BoxLayout({
                orientation: Clutter.Orientation.VERTICAL,
                x_align: Clutter.ActorAlign.CENTER,
                style: 'width: 32px;',
            });

            // 1. Header cell for day of week (mathematically stacked right above its dates)
            const headerBox = new St.BoxLayout({
                orientation: Clutter.Orientation.HORIZONTAL,
                x_align: Clutter.ActorAlign.CENTER,
                y_align: Clutter.ActorAlign.CENTER,
                style: 'width: 32px; height: 20px; margin-bottom: 2px;',
            });
            const headerLbl = new St.Label({
                text: loc.dayHeaders[c],
                style_class: dayHeaderClass(c),
                x_align: Clutter.ActorAlign.CENTER,
                y_align: Clutter.ActorAlign.CENTER,
            });
            headerBox.add_child(headerLbl);
            colBox.add_child(headerBox);

            // 2. The 6 Date cells for this column (rows 0 to 5)
            for (let r = 0; r < 6; r++) {
                const cell = cells[r * 7 + c];
                const cellYMD = dateKey(cell.date);
                const isToday = (cellYMD === todayYMD);
                const isSelected = (cellYMD === selectedYMD);

                let cellClass = 'calendar-date-cell';
                if (!cell.isCurrentMonth) {
                    cellClass += ' calendar-date-cell-dim';
                }
                if (isToday) {
                    cellClass += ' calendar-today-badge';
                } else if (isSelected) {
                    cellClass += ' calendar-selected-badge';
                }

                const dStr = String(cell.dayNum).padStart(2, '0');

                // Dedicated Cell Container for this day slot
                const cellBox = new St.BoxLayout({
                    orientation: Clutter.Orientation.VERTICAL,
                    x_align: Clutter.ActorAlign.CENTER,
                    y_align: Clutter.ActorAlign.CENTER,
                    style: 'width: 32px;',
                });

                // Native St.Button with label: St.Button centers the label text in the dead-center of the circle!
                const btn = new St.Button({
                    label: dStr,
                    style_class: cellClass,
                    can_focus: true,
                    reactive: true,
                    x_align: Clutter.ActorAlign.CENTER,
                    y_align: Clutter.ActorAlign.CENTER,
                });

                const onDateClicked = () => {
                    this._selectedCalDate = cell.date;
                    if (!cell.isCurrentMonth) {
                        this._calYear = cell.date.getFullYear();
                        this._calMonth = cell.date.getMonth() + 1;
                        this._refreshCalendarCard();
                    } else {
                        this._populateCalendarGrid(config);
                        this._updateCalendarDetail(cell.date, config);
                    }
                };
                btn.connect('clicked', onDateClicked);

                // Label pembaca layar: nomor hari saja tidak cukup, sertakan nama hari,
                // bulan, tahun, serta status hari ini/dipilih.
                const dayName = loc.dayNames[cell.date.getDay()];
                const monthName = loc.gregorianMonths[cell.date.getMonth() + 1];
                let a11yDate = loc.a11y.dateCell(dayName, `${cell.dayNum} ${monthName} ${cell.date.getFullYear()}`);
                if (isToday) a11yDate += `, ${loc.a11y.today}`;
                if (isSelected) a11yDate += `, ${loc.a11y.selected}`;
                this._setA11yName(btn, a11yDate);
                btn.connect('key-press-event', (actor, event) =>
                    this._onCalendarKeyPress(event, cell.date, config, isRtl));
                this._calCellButtons.set(cellYMD, btn);

                cellBox.add_child(btn);

                // Penanda puasa & hari penting Islam di bawah tombol tanggal.
                const hInfo = this._getHijriForDate(cell.date, config.KOREKSI_HIJRI);
                const event = getIslamicEvent(hInfo.day, hInfo.month, loc, isLight);
                let fasting = this._getFastingInfo(cell.date, hInfo.day, hInfo.month, loc, isLight);
                // Hari raya menggantikan penanda "haram puasa" agar tidak dobel.
                if (event && fasting && fasting.type === 'haram') fasting = null;
                const markers = [event, fasting].filter(Boolean);
                if (markers.length) {
                    a11yDate += `, ${markers.map(m => m.label).join(', ')}`;
                    this._setA11yName(btn, a11yDate);
                }

                if (markers.length) {
                    const dotsBox = new St.BoxLayout({
                        orientation: Clutter.Orientation.HORIZONTAL,
                        style_class: 'calendar-marker-dots',
                        x_align: Clutter.ActorAlign.CENTER,
                    });
                    for (const marker of markers) {
                        const dot = new St.Widget({
                            style_class: 'calendar-fasting-dot',
                            style: `background-color: ${marker.color}; margin-top: 0;`,
                            reactive: true,
                        });
                        dot.connect('button-press-event', () => {
                            onDateClicked();
                            return Clutter.EVENT_STOP;
                        });
                        dotsBox.add_child(dot);
                    }
                    cellBox.add_child(dotsBox);
                } else {
                    const spacer = new St.Widget({
                        style: 'width: 3px; height: 3px; margin-top: 1px;',
                    });
                    cellBox.add_child(spacer);
                }

                colBox.add_child(cellBox);
            }

            this._calGridBox.add_child(colBox);
        }
    }

    // Navigasi keyboard grid kalender: panah = hari/minggu, Home = hari ini.
    // Fokus dipindahkan ke tombol tanggal tujuan agar pengguna keyboard tidak kehilangan posisi.
    _onCalendarKeyPress(event, date, config, isRtl) {
        const sym = event.get_key_symbol();
        let key = null;
        if (sym === Clutter.KEY_Left) key = 'left';
        else if (sym === Clutter.KEY_Right) key = 'right';
        else if (sym === Clutter.KEY_Up) key = 'up';
        else if (sym === Clutter.KEY_Down) key = 'down';
        else if (sym === Clutter.KEY_Home) key = 'home';
        else return Clutter.EVENT_PROPAGATE;

        if (key === 'home') {
            const today = new Date();
            this._selectedCalDate = today;
            this._calYear = today.getFullYear();
            this._calMonth = today.getMonth() + 1;
            this._refreshCalendarCard();
            this._focusCalendarDate(today);
            return Clutter.EVENT_STOP;
        }

        const target = shiftCalendarDate(date, key, isRtl);
        if (!target) return Clutter.EVENT_PROPAGATE;
        this._selectedCalDate = target;
        const monthChanged = target.getFullYear() !== this._calYear
            || (target.getMonth() + 1) !== this._calMonth;
        if (monthChanged) {
            this._calYear = target.getFullYear();
            this._calMonth = target.getMonth() + 1;
            this._refreshCalendarCard();
        } else {
            this._populateCalendarGrid(config);
            this._updateCalendarDetail(target, config);
        }
        this._focusCalendarDate(target);
        return Clutter.EVENT_STOP;
    }

    _focusCalendarDate(date) {
        const actor = this._calCellButtons ? this._calCellButtons.get(dateKey(date)) : null;
        if (actor) actor.grab_key_focus();
    }

    _updateCalendarDetail(date, config) {
        if (!this._calDetailBox || !this._calDetailDateLabel) return;

        const loc = getLocale(config);
        const isLight = this._isLightTheme(config);
        const isRtl = (config.LANGUAGE === 'ar');
        const ymd = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
        const dayName = loc.dayNames[date.getDay()];
        const mName = loc.gregorianMonths[date.getMonth() + 1];
        const mStr = isRtl ? mName : mName.substring(0, 3);
        const hInfo = this._getHijriForDate(date, config.KOREKSI_HIJRI);
        const hMonthName = loc.hijriMonths[hInfo.month] || '';
        const hijriStr = `${hInfo.day} ${hMonthName} ${hInfo.year}${loc.hijriSuffix || ' H'}`;
        const event = getIslamicEvent(hInfo.day, hInfo.month, loc, isLight);
        const fasting = this._getFastingInfo(date, hInfo.day, hInfo.month, loc, isLight);

        this._calDetailDateLabel.set_text(`${dayName}, ${date.getDate()} ${mStr} ${date.getFullYear()}`);
        if (this._calDetailHijriLabel) {
            this._calDetailHijriLabel.set_text(hijriStr);
        }

        let badge = null;
        if (event && fasting && fasting.type === 'haram') {
            badge = { label: event.label, color: event.color, combined: false };
        } else if (event && fasting) {
            badge = { label: `${event.label} · ${fasting.label}`, color: event.color, combined: true };
        } else if (event) {
            badge = { label: event.label, color: event.color, combined: false };
        } else if (fasting) {
            badge = { label: fasting.label, color: fasting.color, combined: false };
        }

        if (badge) {
            this._calDetailBadge.set_text(badge.label);
            this._calDetailBadge.style = `color: ${badge.color};${badge.combined ? ' font-size: 0.66em;' : ''} margin-top: 3px; margin-bottom: 5px; text-align: ${isRtl ? 'right' : 'left'};`;
        } else {
            this._calDetailBadge.set_text('\u00A0');
            this._calDetailBadge.style = `color: transparent; margin-top: 3px; margin-bottom: 5px; text-align: ${isRtl ? 'right' : 'left'};`;
        }
        this._calDetailBadge.visible = true;

        const sched = this._readScheduleForDate(ymd, config);
        const isFriday = (date.getDay() === 5);

        if (this._calPrayerNameLabels && this._calPrayerNameLabels.dzuhur) {
            this._calPrayerNameLabels.dzuhur.set_text(isFriday ? loc.prayerNames.jumat : loc.prayerNames.dzuhur);
            this._calPrayerNameLabels.dzuhur.style = isFriday ? `color: ${isLight ? '#26a269' : '#57e389'}; font-weight: 700;` : '';
        }

        const prayers = [
            { id: 'subuh', adj: config.KOREKSI_SUBUH },
            { id: 'terbit', adj: config.KOREKSI_TERBIT || 0 },
            { id: 'dzuhur', adj: config.KOREKSI_DZUHUR },
            { id: 'ashar', adj: config.KOREKSI_ASHAR },
            { id: 'maghrib', adj: config.KOREKSI_MAGHRIB },
            { id: 'isya', adj: config.KOREKSI_ISYA },
        ];

        prayers.forEach(p => {
            const raw = sched ? (sched[p.id] || '--:--') : '--:--';
            const finalTime = raw !== '--:--' ? this._adjustTime(raw, p.adj) : '--:--';
            if (this._calPrayerLabels && this._calPrayerLabels[p.id]) {
                this._calPrayerLabels[p.id].set_text(finalTime);
            }
        });

        if (this._calPrayerLabels && this._calPrayerLabels.dhuha) {
            this._calPrayerLabels.dhuha.set_text(this._getDhuhaTime(sched, config, ymd));
        }
        if (this._calPrayerLabels && this._calPrayerLabels.imsak) {
            this._calPrayerLabels.imsak.set_text(this._getImsakTime(sched, config, ymd));
        }
    }

    _refreshCalendarCard() {
        if (!this._calMonthTitleLabel || !this._calGridBox) return;
        const config = this._readConfigFile();
        const loc = getLocale(config);
        this._calMonthTitleLabel.set_text(`${loc.gregorianMonths[this._calMonth]} ${this._calYear}`);
        this._calHijriSubtitleLabel.set_text(this._getHijriMonthRangeString(this._calYear, this._calMonth, config.KOREKSI_HIJRI, loc));
        this._populateCalendarGrid(config);
        if (this._selectedCalDate) {
            this._updateCalendarDetail(this._selectedCalDate, config);
        }
    }

    _buildFullDayList(config, schedule, loc, now) {
        const base = this._buildPrayerList(config, schedule, loc, now);
        const dhuhaTime = this._getDhuhaTime(schedule, config, now.format('%Y-%m-%d'));
        const dhuhaEntry = { id: 'dhuha', name: loc.prayerNames.dhuha, time: dhuhaTime };
        const imsakTime = this._getImsakTime(schedule, config, now.format('%Y-%m-%d'));
        const imsakEntry = { id: 'imsak', name: loc.prayerNames.imsak, time: imsakTime };
        return [imsakEntry, base[0], base[1], dhuhaEntry, base[2], base[3], base[4], base[5]];
    }

    _showTodaySummaryNotification(config, schedule, hijri, now) {
        const loc = getLocale(config);
        const dayName = loc.dayNames[now.get_day_of_week() % 7];
        const mName = loc.gregorianMonths[now.get_month()];
        const masehiStr = `${dayName}, ${now.get_day_of_month()} ${mName} ${now.get_year()}`;

        const list = this._buildFullDayList(config, schedule, loc, now);
        const lines = [masehiStr];
        if (hijri) lines.push(hijri);
        lines.push('');
        for (const p of list) {
            lines.push(`${p.name}: ${schedule ? p.time : '--:--'}`);
        }
        Main.notify(loc.notif.summaryTitle(config.CITY_NAME), lines.join('\n'));
    }

    // ========================================================
    // MENU BUILDER (NUSA VS CLASSIC)
    // ========================================================
    _buildMenu(info = this._getNextPrayerInfo()) {
        this._cardPrayerInfo = null;
        this._stopQiblaCompassAnimation();
        this._qiblaCompassArea = null;
        this._section.removeAll();

        const { config, loc, schedule, now } = info;
        if (config.LANGUAGE === 'ar') {
            this._section.actor.add_style_class_name('sholat-font-ar');
        } else {
            this._section.actor.remove_style_class_name('sholat-font-ar');
        }
        const hijri = this._readHijriDate(config.KOREKSI_HIJRI, config);

        if (!config.CITY_NAME) {
            const item = new PopupMenu.PopupMenuItem(loc.noCityConfig);
            item.connect('activate', () => {
                this.menu.close();
                this._openSettings();
            });
            this._section.addMenuItem(item);
            return;
        }

        const isNusaMode = (config.DISPLAY_MODE !== 'classic');

        if (isNusaMode) {
            // =====================================
            // MODE NUSA CARD (VISUAL PARABOLA & CALENDAR CAROUSEL)
            // =====================================
            const cardItem = new PopupMenu.PopupBaseMenuItem({
                reactive: false,
                can_focus: false,
            });
            const carouselContainer = this._createCardCarousel(info, hijri);
            cardItem.add_child(carouselContainer);
            this._section.addMenuItem(cardItem);

            // Status offline (bila ada) lalu pemilih lokasi cepat di bawah kartu.
            this._appendOfflineNotice(loc);
            this._appendLocationSwitcher(config, loc);

            // Submenu "Opsi Lainnya" removed completely:
            // Settings is now accessible directly via the Gear icon in the cards!

        } else {
            // =====================================
            // MODE KLASIK (MURNI TEKS BERSIH)
            // Hanya emoji lokasi 📍 yang dipakai
            // =====================================

            // 1. Header (Kota dengan 📍)
            const headerItem = new PopupMenu.PopupMenuItem(`📍 ${config.CITY_NAME}`, {
                reactive: false,
                can_focus: false,
            });
            headerItem.label.style = 'font-weight: bold; font-size: 1.1em;';
            this._section.addMenuItem(headerItem);

            // 2. Subheader (Murni teks tanpa emoji kalender / bulan)
            const dayName = loc.dayNames[now.get_day_of_week() % 7];
            const mName = loc.gregorianMonths[now.get_month()];
            const masehiStr = `${dayName}, ${now.get_day_of_month()} ${mName} ${now.get_year()}`;
            const dateSubtext = hijri ? `${masehiStr} • ${hijri}` : masehiStr;
            const subheaderItem = new PopupMenu.PopupMenuItem(dateSubtext, {
                reactive: false,
                can_focus: false,
            });
            subheaderItem.label.style = 'font-size: 0.85em; opacity: 0.85;';
            this._section.addMenuItem(subheaderItem);

            const classicWeather = this._getWeatherInfo(config, loc, now);
            if (classicWeather) {
                const humTxt = (classicWeather.humidity !== null && classicWeather.humidity !== undefined)
                    ? ` • ${classicWeather.humidity}%`
                    : '';
                const weatherSource = classicWeather.stale
                    ? `${classicWeather.source} · ${loc.weatherStale}`
                    : classicWeather.source;
                const weatherItem = new PopupMenu.PopupMenuItem(
                    `${classicWeather.temp}°C • ${classicWeather.desc}${humTxt} (${weatherSource})`,
                    { reactive: false, can_focus: false }
                );
                weatherItem.label.style = 'font-size: 0.82em; opacity: 0.80;';
                this._section.addMenuItem(weatherItem);

                const subTxt = this._formatWeatherSubline(classicWeather, config.LANGUAGE === 'ar');
                if (subTxt) {
                    const subItem = new PopupMenu.PopupMenuItem(subTxt, { reactive: false, can_focus: false });
                    subItem.label.style = 'font-size: 0.74em; opacity: 0.62;';
                    this._section.addMenuItem(subItem);
                }
            }

            this._section.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

            // 3. Daftar Sholat (Murni teks tanpa emoji)
            if (schedule) {
                const prayerList = this._buildFullDayList(config, schedule, loc, now);
                const currentHourMin = now.format('%H:%M');
                let nextFound = false;

                for (const p of prayerList) {
                    const isUpcoming = !nextFound && p.time > currentHourMin;
                    if (isUpcoming) {
                        nextFound = true;
                    }

                    const item = new PopupMenu.PopupMenuItem(p.name, {
                        reactive: false,
                        can_focus: false,
                        style_class: 'sholat-classic-row',
                    });
                    item.label.x_expand = true;

                    if (isUpcoming) {
                        item.label.style = 'color: #3584e4; font-weight: bold;';
                        const badge = new St.Label({
                            text: loc.upcomingBadge,
                            style: 'color: #3584e4; font-size: 0.8em;',
                            y_align: Clutter.ActorAlign.CENTER,
                        });
                        item.add_child(badge);
                    }

                    const timeLabel = new St.Label({
                        text: p.time,
                        y_align: Clutter.ActorAlign.CENTER,
                        style: isUpcoming
                            ? 'color: #3584e4; font-weight: bold; font-size: 1.05em;'
                            : 'font-weight: bold; font-size: 1.05em;',
                    });
                    item.add_child(timeLabel);

                    this._section.addMenuItem(item);
                }
            } else {
                const nodata = new PopupMenu.PopupMenuItem(loc.scheduleFetching);
                nodata.connect('activate', () => this._update());
                this._section.addMenuItem(nodata);
            }

            this._section.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

            // Status offline (bila ada), lalu menu cepat: tunda, kalender, lokasi.
            this._appendOfflineNotice(loc);

            // 4. Menu cepat: tunda pengingat, buka kalender, ganti lokasi.
            const quickSnoozeItem = new PopupMenu.PopupMenuItem(
                this._isSnoozed() ? loc.quickUnsnooze : loc.quickSnooze(this._getSnoozeMinutes(config))
            );
            quickSnoozeItem.connect('activate', () => {
                this._toggleSnooze(this._getSnoozeMinutes(config));
                this._buildMenu();
            });
            this._section.addMenuItem(quickSnoozeItem);

            const quickCalendarItem = new PopupMenu.PopupMenuItem(loc.quickCalendar);
            quickCalendarItem.connect('activate', () => {
                this._activeCardIndex = 1;
                this._saveDisplayMode('nusa');
            });
            this._section.addMenuItem(quickCalendarItem);

            this._appendLocationSwitcher(config, loc, true);

            this._section.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

            // 5. Tombol Aksi (Pure GJS)
            const refreshItem = new PopupMenu.PopupMenuItem(loc.refreshSchedule);
            refreshItem.connect('activate', () => {
                this._update();
            });
            this._section.addMenuItem(refreshItem);

            const todayNotifItem = new PopupMenu.PopupMenuItem(loc.showTodaySummary);
            todayNotifItem.connect('activate', () => {
                this._showTodaySummaryNotification(config, schedule, hijri, now);
            });
            this._section.addMenuItem(todayNotifItem);

            const switchModeItem = new PopupMenu.PopupMenuItem(loc.switchToNusa);
            switchModeItem.connect('activate', () => {
                this._saveDisplayMode('nusa');
            });
            this._section.addMenuItem(switchModeItem);

            const prefsItem = new PopupMenu.PopupMenuItem(loc.settings);
            prefsItem.connect('activate', () => {
                this.menu.close();
                this._openSettings();
            });
            this._section.addMenuItem(prefsItem);
        }
    }
}

export default class SholatNextExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._indicator = new SholatNextButton(this, this._settings);
        Main.panel.addToStatusArea(this.uuid, this._indicator);
    }

    disable() {
        if (this._indicator) {
            this._indicator.destroy();
            this._indicator = null;
        }
        this._settings = null;
    }
}
