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

const HIJRI_MONTH_NAMES = [
    '', "Muharram", "Safar", "Rabi'ul Awwal", "Rabi'ul Akhir",
    "Jumadil Ula", "Jumadil Akhir", "Rajab", "Sya'ban",
    "Ramadhan", "Syawwal", "Dzulqa'dah", "Dzulhijjah"
];

const GREGORIAN_MONTH_NAMES = [
    '', 'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

const DAY_NAMES = ['Ahad', 'Senin', 'Selasa', 'Rabu', 'Kamis', "Jum'at", 'Sabtu'];

const I18N = {
    id: {
        code: 'id',
        prayerNames: {
            subuh: 'Subuh',
            terbit: 'Terbit',
            dhuha: 'Dhuha',
            dzuhur: 'Dzuhur',
            jumat: 'Jumat',
            ashar: 'Ashar',
            maghrib: 'Maghrib',
            isya: 'Isya',
        },
        cardTitle: 'Prayer',
        calendarTitle: 'Kalender',
        next: 'Next',
        inPrefix: 'in',
        hours: 'h',
        minutes: 'min',
        unitHours: 'jam',
        unitMinutes: 'menit',
        loading: 'Memuat...',
        upcomingBadge: '● berikutnya  ',
        refreshSchedule: 'Segarkan Jadwal',
        showTodaySummary: 'Ringkasan Jadwal Hari Ini',
        switchToNusa: 'Ganti ke Mode Nusa Card',
        noCityConfig: 'Lokasi belum dikonfigurasi — klik untuk Pengaturan',
        scheduleFetching: 'Mengambil jadwal sholat...',
        calendarBtn: 'Kalender ›',
        prayerBtn: '‹ Jadwal Sholat',
        todayBtn: 'Hari Ini',
        moonPhasePrefix: 'Fase:',
        qiblaPrefix: 'Kiblat',
        compassDirs: ['U', 'TL', 'T', 'TG', 'S', 'BD', 'B', 'BL'],
        qiblaTitle: 'Kompas Arah Kiblat',
        qiblaCardinals: ['U', 'T', 'S', 'B'],
        qiblaDirsFull: ['Utara', 'Timur Laut', 'Timur', 'Tenggara', 'Selatan', 'Barat Daya', 'Barat', 'Barat Laut'],
        qiblaBearingLabel: 'Sudut Azimut',
        qiblaDistanceLabel: "Jarak ke Ka'bah",
        qiblaCoordsLabel: 'Koordinat',
        qiblaNorthNote: 'Utara sejati (0°) berada di bagian atas kompas',
        qiblaNoCoords: 'Koordinat lokasi belum tersedia',
        hijriSuffix: ' H',
        notif: {
            preTitle: 'Pengingat Waktu Sholat',
            preBody: (name, time) => `10 menit lagi menuju waktu sholat ${name} (${time})`,
            exactTitle: 'Waktu Sholat',
            exactBody: (name, time) => `Saatnya sholat ${name} (${time})`,
            summaryTitle: (city) => `Jadwal Sholat — ${city}`,
        },
        gregorianMonths: GREGORIAN_MONTH_NAMES,
        hijriMonths: HIJRI_MONTH_NAMES,
        dayNames: DAY_NAMES,
        dayHeaders: ['A', 'S', 'S', 'R', 'K', 'J', 'S'],
        fasting: {
            monday: 'Puasa Sunnah Senin',
            thursday: 'Puasa Sunnah Kamis',
            ayyamulBidh: 'Puasa Ayyamul Bidh',
            ashura: 'Puasa Asyura (10 Muharram)',
            tasua: "Puasa Tasu'a (9 Muharram)",
            arafah: 'Puasa Arafah (9 Dzulhijjah)',
            tarwiyah: 'Puasa Tarwiyah (8 Dzulhijjah)',
            ramadan: 'Puasa Wajib Ramadhan',
            syawwal: 'Puasa Sunnah Syawwal',
            prohibited: 'Diharamkan Puasa',
        },
        fastingLegend: {
            monThu: 'Senin & Kamis',
            ayyamulBidh: 'Ayyamul Bidh',
            special: 'Puasa Khusus',
        },
        moonPhases: {
            newMoon: 'Hilal / Bulan Baru (New Moon)',
            waxingCrescent: 'Bulan Sabit Awal (Waxing)',
            firstQuarter: 'Bulan Separuh Awal (Kuartil 1)',
            waxingGibbous: 'Bulan Cembung Awal (Gibbous)',
            fullMoon: 'Bulan Purnama (Badr)',
            waningGibbous: 'Bulan Cembung Akhir',
            lastQuarter: 'Bulan Separuh Akhir (Kuartil 3)',
            waningCrescent: 'Bulan Sabit Akhir (Waning)',
        },
        settings: 'Pengaturan Ekstensi',
    },
    en: {
        code: 'en',
        prayerNames: {
            subuh: 'Fajr',
            terbit: 'Sunrise',
            dhuha: 'Duha',
            dzuhur: 'Dhuhr',
            jumat: "Jumu'ah",
            ashar: 'Asr',
            maghrib: 'Maghrib',
            isya: 'Isha',
        },
        cardTitle: 'Prayer',
        calendarTitle: 'Calendar',
        next: 'Next',
        inPrefix: 'in',
        hours: 'h',
        minutes: 'min',
        unitHours: 'h',
        unitMinutes: 'min',
        loading: 'Loading...',
        upcomingBadge: '● next  ',
        refreshSchedule: 'Refresh Schedule',
        showTodaySummary: 'Today Schedule Summary',
        switchToNusa: 'Switch to Nusa Card Mode',
        noCityConfig: 'Location not configured — click for Settings',
        scheduleFetching: 'Fetching prayer schedule...',
        calendarBtn: 'Calendar ›',
        prayerBtn: '‹ Prayer Times',
        todayBtn: 'Today',
        moonPhasePrefix: 'Phase:',
        qiblaPrefix: 'Qibla',
        compassDirs: ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'],
        qiblaTitle: 'Qibla Compass',
        qiblaCardinals: ['N', 'E', 'S', 'W'],
        qiblaDirsFull: ['North', 'Northeast', 'East', 'Southeast', 'South', 'Southwest', 'West', 'Northwest'],
        qiblaBearingLabel: 'Bearing',
        qiblaDistanceLabel: 'Distance to Kaaba',
        qiblaCoordsLabel: 'Coordinates',
        qiblaNorthNote: 'True North (0°) is at the top of the compass',
        qiblaNoCoords: 'Location coordinates not yet available',
        hijriSuffix: ' AH',
        notif: {
            preTitle: 'Prayer Time Reminder',
            preBody: (name, time) => `10 minutes until ${name} prayer (${time})`,
            exactTitle: 'Prayer Time',
            exactBody: (name, time) => `It is time for ${name} prayer (${time})`,
            summaryTitle: (city) => `Prayer Times — ${city}`,
        },
        gregorianMonths: [
            '', 'January', 'February', 'March', 'April', 'May', 'June',
            'July', 'August', 'September', 'October', 'November', 'December'
        ],
        hijriMonths: [
            '', 'Muharram', 'Safar', "Rabi' al-Awwal", "Rabi' al-Thani",
            'Jumada al-Ula', 'Jumada al-Akhirah', 'Rajab', "Sha'ban",
            'Ramadan', 'Shawwal', "Dhu al-Qi'dah", 'Dhu al-Hijjah'
        ],
        dayNames: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
        dayHeaders: ['S', 'M', 'T', 'W', 'T', 'F', 'S'],
        fasting: {
            monday: 'Monday Sunnah Fast',
            thursday: 'Thursday Sunnah Fast',
            ayyamulBidh: 'Ayyamul Bidh Fast',
            ashura: 'Ashura Fast (10 Muharram)',
            tasua: "Tasu'a Fast (9 Muharram)",
            arafah: 'Arafah Fast (9 Dhu al-Hijjah)',
            tarwiyah: 'Tarwiyah Fast (8 Dhu al-Hijjah)',
            ramadan: 'Ramadan Obligatory Fast',
            syawwal: 'Shawwal Sunnah Fast',
            prohibited: 'Fasting Prohibited',
        },
        fastingLegend: {
            monThu: 'Mon & Thu',
            ayyamulBidh: 'Ayyamul Bidh',
            special: 'Special Fast',
        },
        moonPhases: {
            newMoon: 'New Moon',
            waxingCrescent: 'Waxing Crescent',
            firstQuarter: 'First Quarter',
            waxingGibbous: 'Waxing Gibbous',
            fullMoon: 'Full Moon',
            waningGibbous: 'Waning Gibbous',
            lastQuarter: 'Last Quarter',
            waningCrescent: 'Waning Crescent',
        },
        settings: 'Extension Settings',
    },
    ar: {
        code: 'ar',
        prayerNames: {
            subuh: 'الفجر',
            terbit: 'الشروق',
            dhuha: 'الضحى',
            dzuhur: 'الظهر',
            jumat: 'الجمعة',
            ashar: 'العصر',
            maghrib: 'المغرب',
            isya: 'العشاء',
        },
        cardTitle: 'مواقيت الصلاة',
        calendarTitle: 'التقويم',
        next: 'القادمة',
        inPrefix: 'خلال',
        hours: 'س',
        minutes: 'د',
        unitHours: 'س',
        unitMinutes: 'د',
        loading: 'جارٍ التحميل...',
        upcomingBadge: '● القادمة  ',
        refreshSchedule: 'تحديث الجدول',
        showTodaySummary: 'ملخص مواقيت اليوم',
        switchToNusa: 'التبديل إلى نمط البطاقة',
        noCityConfig: 'لم يتم ضبط الموقع — انقر للإعدادات',
        scheduleFetching: 'جارٍ جلب مواقيت الصلاة...',
        calendarBtn: '‹ التقويم',
        prayerBtn: 'مواقيت الصلاة ›',
        todayBtn: 'اليوم',
        moonPhasePrefix: 'الطور:',
        qiblaPrefix: 'القبلة',
        compassDirs: ['ش', 'ش.ق', 'ق', 'ج.ق', 'ج', 'ج.غ', 'غ', 'ش.غ'],
        qiblaTitle: 'بوصلة القبلة',
        qiblaCardinals: ['ش', 'ق', 'ج', 'غ'],
        qiblaDirsFull: ['الشمال', 'الشمال الشرقي', 'الشرق', 'الجنوب الشرقي', 'الجنوب', 'الجنوب الغربي', 'الغرب', 'الشمال الغربي'],
        qiblaBearingLabel: 'زاوية الاتجاه',
        qiblaDistanceLabel: 'المسافة إلى الكعبة',
        qiblaCoordsLabel: 'الإحداثيات',
        qiblaNorthNote: 'الشمال الحقيقي (0°) في أعلى البوصلة',
        qiblaNoCoords: 'إحداثيات الموقع غير متوفرة بعد',
        hijriSuffix: ' هـ',
        notif: {
            preTitle: 'تذكير بوقت الصلاة',
            preBody: (name, time) => `تبقى ١٠ دقائق على صلاة ${name} (${time})`,
            exactTitle: 'حان وقت الصلاة',
            exactBody: (name, time) => `حان الآن موعد صلاة ${name} (${time})`,
            summaryTitle: (city) => `مواقيت الصلاة — ${city}`,
        },
        gregorianMonths: [
            '', 'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
            'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'
        ],
        hijriMonths: [
            '', 'محرم', 'صفر', 'ربيع الأول', 'ربيع الآخر',
            'جمادى الأولى', 'جمادى الآخرة', 'رجب', 'شعبان',
            'رمضان', 'شوال', 'ذو القعدة', 'ذو الحجة'
        ],
        dayNames: ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'],
        dayHeaders: ['أ', 'ث', 'ث', 'ر', 'خ', 'ج', 'س'],
        fasting: {
            monday: 'صيام سنة الإثنين',
            thursday: 'صيام سنة الخميس',
            ayyamulBidh: 'صيام الأيام البيض',
            ashura: 'صيام عاشوراء (١٠ محرم)',
            tasua: 'صيام تاسوعاء (٩ محرم)',
            arafah: 'صيام يوم عرفة (٩ ذو الحجة)',
            tarwiyah: 'صيام يوم التروية (٨ ذو الحجة)',
            ramadan: 'صيام شهر رمضان المبارك',
            syawwal: 'صيام ستة من شوال',
            prohibited: 'يحرم الصيام',
        },
        fastingLegend: {
            monThu: 'الإثنين والخميس',
            ayyamulBidh: 'الأيام البيض',
            special: 'صيام خاص',
        },
        moonPhases: {
            newMoon: 'محاق',
            waxingCrescent: 'هلال متزايد',
            firstQuarter: 'تربيع أول',
            waxingGibbous: 'أحدب متزايد',
            fullMoon: 'بدر',
            waningGibbous: 'أحدب متناقص',
            lastQuarter: 'تربيع أخير',
            waningCrescent: 'هلال متناقص',
        },
        settings: 'إعدادات الإضافة',
    },
};

function getLocale(config) {
    const lang = config ? (config.LANGUAGE || 'id') : 'id';
    return I18N[lang] || I18N.id;
}

class SholatNextButton extends PanelMenu.Button {
    static {
        GObject.registerClass(this);
    }

    constructor(extension, settings) {
        super(0.5, 'Sholat Next');
        this._extension = extension;
        this._settings = settings;
        this._isDestroyed = false;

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
        this._panelUrgent = false;
        this._panelShowDate = false;
        this._lastPanelModeIsDate = null;
        this._panelIsRtl = null;

        this._ringArea = new St.DrawingArea({
            width: 16,
            height: 16,
            y_align: Clutter.ActorAlign.CENTER,
            reactive: false,
        });
        this._ringArea.connect('repaint', (area) => {
            const cr = area.get_context();
            const [w, h] = area.get_surface_size();
            const cx = w / 2;
            const cy = h / 2;
            const r = Math.min(w, h) / 2 - 2.0;

            let fgR = 1.0;
            let fgG = 1.0;
            let fgB = 1.0;
            try {
                if (this._panelNameLabel) {
                    const fg = this._panelNameLabel.get_theme_node().get_foreground_color();
                    fgR = fg.red / 255.0;
                    fgG = fg.green / 255.0;
                    fgB = fg.blue / 255.0;
                }
            } catch (e) {}

            // Background circular track
            cr.setLineWidth(2.0);
            cr.setSourceRGBA(fgR, fgG, fgB, 0.22);
            cr.arc(cx, cy, r, 0, 2 * Math.PI);
            cr.stroke();

            // Active progress arc starting from 12 o'clock
            const prog = Math.max(0.02, Math.min(1.0, this._panelProgress || 0));
            const startAngle = -Math.PI / 2;
            const endAngle = startAngle + prog * 2 * Math.PI;
            cr.setLineCap(Cairo.LineCap.ROUND);
            cr.setLineWidth(2.2);
            if (this._panelUrgent) {
                cr.setSourceRGBA(0.38, 0.68, 1.0, 1.0);
            } else {
                cr.setSourceRGBA(fgR * 0.45 + 0.38 * 0.55, fgG * 0.45 + 0.68 * 0.55, fgB * 0.45 + 1.0 * 0.55, 0.95);
            }
            cr.arc(cx, cy, r, startAngle, endAngle);
            cr.stroke();

            if (this._panelUrgent) {
                cr.setSourceRGBA(0.38, 0.68, 1.0, 0.95);
                cr.arc(cx, cy, 2.2, 0, 2 * Math.PI);
                cr.fill();
            }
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
        this._panelSepLabel = new St.Label({
            text: '•',
            y_align: Clutter.ActorAlign.CENTER,
            style_class: 'sholat-panel-sep',
            reactive: false,
            visible: false,
        });
        this._panelCountLabel = new St.Label({
            text: '',
            y_align: Clutter.ActorAlign.CENTER,
            style_class: 'sholat-panel-countdown',
            reactive: false,
            visible: false,
        });

        this._syncPanelLayoutDirection(initConfig.LANGUAGE === 'ar');
        this.add_child(this._box);

        // Section container for dynamic menu items
        this._section = new PopupMenu.PopupMenuSection();
        this.menu.addMenuItem(this._section);

        this._optionsExpanded = false;
        this._activeCardIndex = 0;
        this._lastCarouselScrollUs = 0;
        this._calYear = null;
        this._calMonth = null;
        this._selectedCalDate = null;
        this._prayerCard = null;
        this._calendarCard = null;
        this._qiblaCard = null;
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
        this._cardHeaderDateLabel = null;
        this._countdownLabel = null;
        this._fetchingMonths = new Set();
        this._fetchingHijri = new Set();
        this._fetchingQibla = new Set();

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
            }
        } catch (e) {}

        // Build menu immediately so menu is NEVER empty and opens on click
        this._buildMenu();

        // Listen for GSettings changes for instant reactive UI updates
        this._settingsChangedId = this._settings.connect('changed', (_s, key) => {
            if (this._isDestroyed) return;
            const locKeys = ['city-id', 'city-name', 'country', 'country-name', 'calc-method', 'location-mode', 'latitude', 'longitude', 'asr-school'];
            if (locKeys.includes(key)) {
                this._fetchingMonths?.clear();
                this._fetchingHijri?.clear();
                this._fetchingQibla?.clear();
            }
            if (key === 'panel-date-rotation' || key === 'language') {
                this._panelShowDate = false;
                this._lastPanelModeIsDate = null;
            }
            this._update();
            this._buildMenu();
        });

        // Listen for open state to refresh data and start entrance glide animation
        this._menuOpenChangedId = this.menu.connect('open-state-changed', (menu, isOpen) => {
            if (isOpen) {
                this._update();
                this._buildMenu();
                if (this._activeCardIndex === 0) {
                    this._startSunAnimation();
                }
            } else {
                this._stopSunAnimation();
                this._cardHeaderDateLabel = null;
                this._countdownLabel = null;
            }
        });

        // Run initial update and schedule periodic ticker
        this._update();
        this._scheduleTimer(30);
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

    _onDestroy() {
        this._isDestroyed = true;
        this._stopSunAnimation();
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
        this._ifaceSettings = null;
        if (this.menu && this._menuOpenChangedId) {
            this.menu.disconnect(this._menuOpenChangedId);
            this._menuOpenChangedId = null;
        }
        if (this._cancellable) {
            this._cancellable.cancel();
            this._cancellable = null;
        }
        if (this._httpSession) {
            this._httpSession.abort();
            this._httpSession = null;
        }
        this._settings = null;
        this._extension = null;
        this._ringArea = null;
        this._panelTextBox = null;
        this._panelNameLabel = null;
        this._panelTimeLabel = null;
        this._panelSepLabel = null;
        this._panelCountLabel = null;
        this._cardHeaderDateLabel = null;
        this._countdownLabel = null;
        this._fetchingMonths = null;
        this._fetchingHijri = null;
        this._fetchingQibla = null;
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
        super._onDestroy();
    }

    _scheduleTimer(intervalSeconds = 30) {
        if (this._timeoutId) {
            GLib.Source.remove(this._timeoutId);
            this._timeoutId = null;
        }
        this._currentTimerInterval = intervalSeconds;
        this._timeoutId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, intervalSeconds, () => {
            if (this._isDestroyed) return GLib.SOURCE_REMOVE;
            this._tick();
            return GLib.SOURCE_CONTINUE;
        });
    }

    _getCacheBase() {
        return GLib.build_filenamev([GLib.get_user_cache_dir(), 'sholat']);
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
            const monthPath = GLib.build_filenamev([this._getCacheBase(), ym, 'month.json']);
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

    _syncPanelLayoutDirection(isRtl) {
        if (!this._box || !this._panelTextBox) return;

        if (isRtl) {
            this._box.add_style_class_name('sholat-font-ar');
        } else {
            this._box.remove_style_class_name('sholat-font-ar');
        }

        if (this._panelIsRtl === isRtl) return;
        this._panelIsRtl = isRtl;

        this._box.remove_all_children();
        this._panelTextBox.remove_all_children();

        if (isRtl) {
            this._panelTextBox.add_child(this._panelCountLabel);
            this._panelTextBox.add_child(this._panelSepLabel);
            this._panelTextBox.add_child(this._panelTimeLabel);
            this._panelTextBox.add_child(this._panelNameLabel);
            this._box.add_child(this._panelTextBox);
            this._box.add_child(this._ringArea);
        } else {
            this._panelTextBox.add_child(this._panelNameLabel);
            this._panelTextBox.add_child(this._panelTimeLabel);
            this._panelTextBox.add_child(this._panelSepLabel);
            this._panelTextBox.add_child(this._panelCountLabel);
            this._box.add_child(this._ringArea);
            this._box.add_child(this._panelTextBox);
        }
    }

    _getNextPrayerInfo(config = null) {
        const cfg = config || this._readConfigFile();
        const schedule = this._readTodaySchedule();
        const now = GLib.DateTime.new_now_local();
        const loc = getLocale(cfg);
        const prayerList = this._buildPrayerList(cfg, schedule, loc, now);

        const nowSecInDay = now.get_hour() * 3600 + now.get_minute() * 60 + now.get_second();
        let nextIdx = prayerList.findIndex(p => p.minutes * 60 > nowSecInDay);
        let isTomorrowSubuh = false;
        let nextP = null;
        let diffSec = 0;

        if (nextIdx === -1) {
            nextIdx = 0;
            isTomorrowSubuh = true;
            const tomorrow = now.add_days(1);
            const tomorrowYMD = tomorrow ? tomorrow.format('%Y-%m-%d') : null;
            const tomorrowSched = tomorrowYMD ? this._readScheduleForDate(tomorrowYMD, cfg) : null;
            const subuhRaw = (tomorrowSched && tomorrowSched.subuh) ? tomorrowSched.subuh : (schedule ? schedule.subuh : null);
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

        return { config: cfg, loc, schedule, now, prayerList, nextP, nextIdx, diffSec, isTomorrowSubuh, progress };
    }

    _renderPanelWidget(info, showDate = false) {
        if (this._isDestroyed || !this._panelTextBox) return;

        const { config, loc, schedule, now, nextP, diffSec, progress } = info;
        const isUrgent = !!(schedule && diffSec <= 600 && diffSec > 0 && nextP.id !== 'terbit');
        const actuallyShowDate = Boolean(schedule && !isUrgent && config.PANEL_DATE_ROTATION && showDate);

        this._panelProgress = schedule ? progress : 0;
        this._panelUrgent = isUrgent;
        if (this._ringArea && this._ringArea.get_stage()) {
            this._ringArea.queue_repaint();
        }

        const applyText = () => {
            if (this._isDestroyed || !this._panelNameLabel) return;
            const isAr = (config.LANGUAGE === 'ar');
            this._syncPanelLayoutDirection(isAr);

            if (!schedule) {
                this._panelNameLabel.set_text(loc.loading);
                this._panelNameLabel.style_class = 'sholat-panel-name';
                this._panelNameLabel.visible = true;
                this._panelTimeLabel.visible = false;
                this._panelSepLabel.visible = false;
                this._panelCountLabel.visible = false;
                return;
            }

            if (actuallyShowDate) {
                const dayName = loc.dayNames[now.get_day_of_week() % 7];
                const mName = isAr ? loc.gregorianMonths[now.get_month()] : loc.gregorianMonths[now.get_month()].substring(0, 3);
                const masehiStr = `${dayName}, ${now.get_day_of_month()} ${mName} ${now.get_year()}`;
                const hijriStr = this._readHijriDate(config.KOREKSI_HIJRI, config) || '';

                this._panelNameLabel.set_text(masehiStr);
                this._panelNameLabel.style_class = 'sholat-panel-name';
                this._panelNameLabel.visible = true;

                this._panelTimeLabel.visible = false;
                this._panelSepLabel.visible = Boolean(hijriStr);

                this._panelCountLabel.set_text(hijriStr);
                this._panelCountLabel.style_class = 'sholat-panel-hijri';
                this._panelCountLabel.visible = Boolean(hijriStr);
            } else {
                this._panelNameLabel.set_text(nextP.name);
                this._panelNameLabel.style_class = 'sholat-panel-name';
                this._panelNameLabel.visible = true;

                this._panelTimeLabel.set_text(nextP.time);
                this._panelTimeLabel.style_class = 'sholat-panel-time';
                this._panelTimeLabel.visible = true;

                this._panelSepLabel.visible = true;

                if (isUrgent) {
                    const m = Math.floor(diffSec / 60);
                    const s = diffSec % 60;
                    this._panelCountLabel.set_text(`${m}m ${String(s).padStart(2, '0')}s`);
                    this._panelCountLabel.style_class = 'sholat-panel-countdown-urgent';
                } else {
                    const jam = Math.floor(diffSec / 3600);
                    const menit = Math.floor((diffSec % 3600) / 60);
                    const cStr = jam > 0
                        ? `${jam} ${loc.unitHours} ${menit} ${loc.unitMinutes}`
                        : `${menit} ${loc.unitMinutes}`;
                    this._panelCountLabel.set_text(cStr);
                    this._panelCountLabel.style_class = 'sholat-panel-countdown';
                }
                this._panelCountLabel.visible = true;
            }
        };

        const modeChanged = (this._lastPanelModeIsDate !== null && this._lastPanelModeIsDate !== actuallyShowDate);
        this._lastPanelModeIsDate = actuallyShowDate;

        if (modeChanged && this._panelTextBox.get_stage()) {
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
            applyText();
        }
    }

    _tick() {
        const info = this._getNextPrayerInfo();
        const { config, loc, schedule, nextP, diffSec, now } = info;
        const isUrgent = !!(schedule && diffSec <= 600 && diffSec > 0 && nextP.id !== 'terbit');

        if (isUrgent) {
            // Within 10-minute window: Switch to 1-second dynamic countdown (pause date rotation)
            this._panelShowDate = false;
            if (this._currentTimerInterval !== 1) {
                this._scheduleTimer(1);
                return;
            }

            const m = Math.floor(diffSec / 60);
            const s = diffSec % 60;
            const sPad = String(s).padStart(2, '0');

            // 1. Update top bar panel widget (1s countdown + urgent highlight pill + ring)
            this._renderPanelWidget(info, false);

            // 2. Update countdown label inside card if open
            if (this._countdownLabel) {
                this._countdownLabel.set_text(`${loc.inPrefix} ${m}m ${sPad}s`);
            }

            // 3. Update header date/time label if open
            if (this._cardHeaderDateLabel) {
                const dayName = loc.dayNames[now.get_day_of_week() % 7];
                const mName = (config.LANGUAGE === 'ar') ? loc.gregorianMonths[now.get_month()] : loc.gregorianMonths[now.get_month()].substring(0, 3);
                const masehiStr = `${dayName} ${now.get_day_of_month()} ${mName} ${now.get_year()}`;
                const timeStr = now.format('%H:%M');
                this._cardHeaderDateLabel.set_text(`${masehiStr}  ${timeStr}`);
            }

            // 4. Trigger 10-minute pre-notification
            this._checkNotifications(info);
        } else if (diffSec <= 0 || diffSec > 86350) {
            // Exact prayer time reached or passed
            this._notified10Min = {};
            this._panelShowDate = false;
            const targetInterval = config.PANEL_DATE_ROTATION ? 10 : 30;
            if (this._currentTimerInterval !== targetInterval) {
                this._scheduleTimer(targetInterval);
                return;
            }
            this._update();
        } else {
            // Normal interval: 10s if rotating date, else 30s
            if (config.PANEL_DATE_ROTATION) {
                this._panelShowDate = !this._panelShowDate;
                if (this._currentTimerInterval !== 10) {
                    this._scheduleTimer(10);
                    return;
                }
            } else {
                this._panelShowDate = false;
                if (this._currentTimerInterval !== 30) {
                    this._scheduleTimer(30);
                    return;
                }
            }
            this._update();
        }
    }

    _toMinutes(timeStr) {
        if (!timeStr || timeStr === '--:--') return 0;
        const [h, m] = timeStr.split(':').map(Number);
        return (isNaN(h) || isNaN(m)) ? 0 : h * 60 + m;
    }

    _adjustTime(timeStr, minutes) {
        if (!timeStr || !minutes) return timeStr;
        const [h, m] = timeStr.split(':').map(Number);
        if (isNaN(h) || isNaN(m)) return timeStr;
        let total = h * 60 + m + minutes;
        total = (total + 1440) % 1440;
        const nh = String(Math.floor(total / 60)).padStart(2, '0');
        const nm = String(total % 60).padStart(2, '0');
        return `${nh}:${nm}`;
    }

    _playChime() {
        if (this._isDestroyed || !this._extension) return;
        try {
            const player = global.display.get_sound_player();
            if (!player) return;
            const chimeFile = this._extension.dir.get_child('assets').get_child('chime.wav');
            if (chimeFile.query_exists(null)) {
                player.play_from_file(chimeFile, 'Sholat Next Prayer Chime', this._cancellable || null);
            } else {
                player.play_from_theme('complete', 'Sholat Next Prayer Chime', this._cancellable || null);
            }
        } catch (e) {
            // Ignore audio playback errors gracefully
        }
    }

    _checkNotifications(info) {
        const { config, loc, schedule, now, prayerList, nextP, diffSec, isTomorrowSubuh } = info;
        if (!schedule) return;

        const cacheBase = this._getCacheBase();
        const notifDir = GLib.build_filenamev([cacheBase, 'notified']);
        GLib.mkdir_with_parents(notifDir, 0o755);

        const todayYMD = now.format('%Y-%m-%d');
        const nowSecInDay = now.get_hour() * 3600 + now.get_minute() * 60 + now.get_second();
        const enabled = config.NOTIF_ENABLED !== false;
        const chimeEnabled = config.CHIME_ENABLED !== false;
        let shouldPlayChime = false;

        // 1. Check today's 5 fardhu prayers
        for (const p of prayerList) {
            if (!p.isFardhu || !p.time || p.time === '--:--') continue;
            const pSec = p.minutes * 60;
            const diffToPrayer = pSec - nowSecInDay;
            const elapsedSincePrayer = nowSecInDay - pSec;

            const flagPre = GLib.build_filenamev([notifDir, `${todayYMD}-${p.id}-10min`]);
            const flagExact = GLib.build_filenamev([notifDir, `${todayYMD}-${p.id}`]);

            if (diffToPrayer <= 600 && diffToPrayer > 0 && !GLib.file_test(flagPre, GLib.FileTest.EXISTS)) {
                if (enabled) {
                    Main.notify(loc.notif.preTitle, loc.notif.preBody(p.name, p.time));
                    if (chimeEnabled) shouldPlayChime = true;
                }
                GLib.file_set_contents(flagPre, '1');
            }

            if (elapsedSincePrayer >= 0 && !GLib.file_test(flagExact, GLib.FileTest.EXISTS)) {
                if (enabled && elapsedSincePrayer <= 1200) {
                    Main.notify(loc.notif.exactTitle, loc.notif.exactBody(p.name, p.time));
                    if (chimeEnabled) shouldPlayChime = true;
                }
                GLib.file_set_contents(flagExact, '1');
            }
        }

        // 2. Check tomorrow's Subuh 10-min pre-notification (near midnight)
        if (isTomorrowSubuh && diffSec <= 600 && diffSec > 0) {
            const tomorrow = now.add_days(1);
            const tomorrowYMD = tomorrow ? tomorrow.format('%Y-%m-%d') : null;
            if (tomorrowYMD) {
                const flagTomorrowPre = GLib.build_filenamev([notifDir, `${tomorrowYMD}-subuh-10min`]);
                if (!GLib.file_test(flagTomorrowPre, GLib.FileTest.EXISTS)) {
                    if (enabled) {
                        Main.notify(loc.notif.preTitle, loc.notif.preBody(nextP.name, nextP.time));
                        if (chimeEnabled) shouldPlayChime = true;
                    }
                    GLib.file_set_contents(flagTomorrowPre, '1');
                }
            }
        }

        if (shouldPlayChime) {
            this._playChime();
        }
    }

    _httpGetJson(url, onSuccess, onError, headers = null) {
        if (this._isDestroyed || !this._httpSession || !this._cancellable) return;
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
                        if (msg.get_status() !== Soup.Status.OK) {
                            if (onError) onError(new Error(`HTTP ${msg.get_status()}`));
                            return;
                        }
                        const text = new TextDecoder().decode(bytes.get_data());
                        const parsed = JSON.parse(text);
                        onSuccess(parsed, text);
                    } catch (e) {
                        if (onError && !(e.matches && e.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))) {
                            onError(e);
                        }
                    }
                }
            );
        } catch (e) {
            if (onError) onError(e);
        }
    }

    _update() {
        if (this._isDestroyed) return;

        const info = this._getNextPrayerInfo();
        const { config, loc, schedule, now, nextP, diffSec } = info;
        const year = now.get_year();
        const month = now.get_month();
        const ymd = now.format('%Y-%m-%d');

        // 1. Ensure current month schedule is cached (fetch via Soup if missing)
        if (!schedule) {
            this._fetchMonthScheduleAsync(year, month, config);
            this._renderPanelWidget(info, false);
            return;
        }

        // Prefetch next month near end of month so tomorrow's Subuh is seamless
        if (now.get_day_of_month() >= 25) {
            const nextMonthDate = now.add_days(7);
            if (nextMonthDate) {
                const nmYear = nextMonthDate.get_year();
                const nmMonth = nextMonthDate.get_month();
                const nmYM = `${nmYear}-${String(nmMonth).padStart(2, '0')}`;
                const nmMonthFile = GLib.build_filenamev([this._getCacheBase(), nmYM, 'month.json']);
                if (!GLib.file_test(nmMonthFile, GLib.FileTest.EXISTS)) {
                    this._fetchMonthScheduleAsync(nmYear, nmMonth, config);
                }
            }
        }

        // 2. Ensure Hijri cache for Indonesia
        if ((config.COUNTRY || 'ID') === 'ID') {
            const offset = config.KOREKSI_HIJRI || 0;
            const hijriCache = GLib.build_filenamev([this._getCacheBase(), 'hijri', `${ymd}-${offset}.json`]);
            if (!GLib.file_test(hijriCache, GLib.FileTest.EXISTS)) {
                this._fetchTodayHijriAsync(ymd, offset);
            }
        }

        // 3. Evaluate desktop notifications
        this._checkNotifications(info);

        // 4. Sync timer cadence & update top panel widget
        const isUrgent = !!(diffSec <= 600 && diffSec > 0 && nextP.id !== 'terbit');
        const desiredInterval = isUrgent ? 1 : (config.PANEL_DATE_ROTATION ? 10 : 30);
        if (this._currentTimerInterval !== desiredInterval) {
            this._scheduleTimer(desiredInterval);
        }
        this._renderPanelWidget(info, this._panelShowDate);

        if (!this.menu.isOpen) {
            this._buildMenu();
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
                LOCATION_MODE: 'city',
                LATITUDE: 0.0,
                LONGITUDE: 0.0,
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
            };
        }
        return {
            CITY_ID: s.get_string('city-id'),
            CITY_NAME: s.get_string('city-name'),
            COUNTRY: s.get_string('country'),
            COUNTRY_NAME: s.get_string('country-name'),
            CALC_METHOD: s.get_int('calc-method'),
            LANGUAGE: s.get_string('language'),
            DISPLAY_MODE: s.get_string('display-mode'),
            THEME_MODE: s.get_string('theme-mode'),
            PANEL_DATE_ROTATION: s.get_boolean('panel-date-rotation'),
            LOCATION_MODE: s.get_string('location-mode'),
            LATITUDE: s.get_double('latitude'),
            LONGITUDE: s.get_double('longitude'),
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
        };
    }

    _saveDisplayMode(newMode) {
        if (this._settings) {
            this._settings.set_string('display-mode', newMode);
        }
    }

    _readTodaySchedule() {
        const now = GLib.DateTime.new_now_local();
        const ym = now.format('%Y-%m');
        const ymd = now.format('%Y-%m-%d');
        const cachePath = GLib.build_filenamev([this._getCacheBase(), ym, `${ymd}.json`]);

        if (GLib.file_test(cachePath, GLib.FileTest.EXISTS)) {
            const [ok, bytes] = GLib.file_get_contents(cachePath);
            if (ok) {
                try {
                    const str = new TextDecoder().decode(bytes);
                    return JSON.parse(str);
                } catch (e) {
                    return null;
                }
            }
        }
        return null;
    }

    _readHijriDate(offsetDays = 0, config = null) {
        const cfg = config || this._readConfigFile();
        const loc = getLocale(cfg);
        const now = GLib.DateTime.new_now_local();
        const ymd = now.format('%Y-%m-%d');
        const cacheBase = this._getCacheBase();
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

    _calculateDistanceKm(latDeg, lonDeg) {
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

    _getQiblaFileKey(config) {
        if ((config.LOCATION_MODE || 'city') === 'coords') {
            return `coords-${Number(config.LATITUDE).toFixed(3)}-${Number(config.LONGITUDE).toFixed(3)}`;
        }
        const safeCity = (config.CITY_NAME || 'city').replace(/[^a-zA-Z0-9_-]/g, '_');
        return `${config.COUNTRY || 'ID'}-${config.CITY_ID || '0'}-${safeCity}`;
    }

    _isValidCoords(lat, lon) {
        if (typeof lat !== 'number' || typeof lon !== 'number' || isNaN(lat) || isNaN(lon)) {
            return false;
        }
        // Reject Aladhan v1 placeholder meta coordinates (8.8888888, 7.7777777)
        if (Math.abs(lat - 8.8888888) < 0.005 && Math.abs(lon - 7.7777777) < 0.005) {
            return false;
        }
        return lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180;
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
                const monthPath = GLib.build_filenamev([this._getCacheBase(), ym, 'month.json']);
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
    // NUSA CARD BUILDER
    // ========================================================
    _getCardContainerStyleClass(isLight, isRtl) {
        const classes = ['nusa-card-container'];
        if (isLight) classes.push('nusa-card-light');
        if (isRtl) classes.push('nusa-card-ar', 'sholat-font-ar');
        return classes.join(' ');
    }

    _createNusaCard(config, schedule, hijri, now) {
        const isLight = this._isLightTheme(config);
        const isRtl = (config.LANGUAGE === 'ar');

        const cardBox = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: this._getCardContainerStyleClass(isLight, isRtl),
            x_expand: true,
        });

        const loc = getLocale(config);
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

        if (isRtl) {
            headerBtnRow.add_child(gearBtn);
            headerBtnRow.add_child(calSwitchBtn);
            rightHeaderBox.add_child(headerBtnRow);
            rightHeaderBox.add_child(dateLabel);
            headerRow.add_child(rightHeaderBox);
            headerRow.add_child(titleBox);
        } else {
            headerBtnRow.add_child(calSwitchBtn);
            headerBtnRow.add_child(gearBtn);
            rightHeaderBox.add_child(headerBtnRow);
            rightHeaderBox.add_child(dateLabel);
            headerRow.add_child(titleBox);
            headerRow.add_child(rightHeaderBox);
        }

        cardBox.add_child(headerRow);

        // Prayer data list: 6 prayer markers (Subuh, Terbit, Dzuhur/Jumat, Ashar, Maghrib, Isya)
        const prayerList = this._buildPrayerList(config, schedule, loc, now);

        const nowSecInDay = now.get_hour() * 3600 + now.get_minute() * 60 + now.get_second();

        let nextIdx = prayerList.findIndex(p => p.minutes * 60 > nowSecInDay);
        if (nextIdx === -1) nextIdx = 0;
        const prevIdx = (nextIdx - 1 + prayerList.length) % prayerList.length;

        const nextP = prayerList[nextIdx];
        const prevP = prayerList[prevIdx];

        const targetSecInDay = nextP.minutes * 60;
        const prevSecInDay = prevP.minutes * 60;

        let totalSpanSec = (targetSecInDay - prevSecInDay + 86400) % 86400;
        let elapsedSec = (nowSecInDay - prevSecInDay + 86400) % 86400;
        let progress = totalSpanSec > 0 ? (elapsedSec / totalSpanSec) : 0;
        progress = Math.max(0, Math.min(1, progress));

        let diffSec = (targetSecInDay - nowSecInDay + 86400) % 86400;
        let countdownStr;
        if (diffSec <= 600 && diffSec > 0 && nextP.id !== 'terbit') {
            const m = Math.floor(diffSec / 60);
            const s = diffSec % 60;
            const sPad = String(s).padStart(2, '0');
            countdownStr = `${loc.inPrefix} ${m}m ${sPad}s`;
        } else {
            const diffH = Math.floor(diffSec / 3600);
            const diffM = Math.floor((diffSec % 3600) / 60);
            countdownStr = diffH > 0 ? `${loc.inPrefix} ${diffH} ${loc.hours} ${diffM} ${loc.minutes}` : `${loc.inPrefix} ${diffM} ${loc.minutes}`;
        }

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
            text: nextP.name,
            style_class: 'nusa-next-name',
            x_align: isRtl ? Clutter.ActorAlign.END : Clutter.ActorAlign.START,
        });
        leftCol.add_child(nextName);

        const timeCountBox = new St.BoxLayout({
            orientation: Clutter.Orientation.HORIZONTAL,
            x_align: isRtl ? Clutter.ActorAlign.END : Clutter.ActorAlign.START,
        });
        const timeLab = new St.Label({
            text: isRtl ? ` ${nextP.time}` : `${nextP.time} `,
            style_class: 'nusa-next-time',
        });
        const countLab = new St.Label({
            text: countdownStr,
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
            const animP = (this._animProgress !== undefined ? this._animProgress : 1.0);
            const curProg = progress * animP;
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
                text: p.time,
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

        // 3. Footer: Hijri Date & Moon Phase Icon + Name
        if (hijri) {
            const footerRow = new St.BoxLayout({
                orientation: Clutter.Orientation.HORIZONTAL,
                style: 'margin-top: 12px;',
                y_align: Clutter.ActorAlign.CENTER,
            });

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

            const dotsBox = this._createCarouselDots(0, isRtl);
            dotsBox.x_align = isRtl ? Clutter.ActorAlign.START : Clutter.ActorAlign.END;
            dotsBox.x_expand = true;
            if (isRtl) {
                footerRow.add_child(dotsBox);
                footerRow.add_child(hBox);
                footerRow.add_child(moonIconArea);
            } else {
                footerRow.add_child(moonIconArea);
                footerRow.add_child(hBox);
                footerRow.add_child(dotsBox);
            }

            cardBox.add_child(footerRow);
        }

        return cardBox;
    }

    // ========================================================
    // CAROUSEL, COMPASS & CALENDAR METHODS
    // ========================================================
    _createCarouselDots(activeIdx, isRtl) {
        const dotsBox = new St.BoxLayout({
            orientation: Clutter.Orientation.HORIZONTAL,
            y_align: Clutter.ActorAlign.CENTER,
            style_class: 'card-nav-dots',
        });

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
            dotsBox.add_child(btn);
        }
        return dotsBox;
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

    _drawFullQiblaCompass(cr, w, h, deg, isLight) {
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

        // 8. Main sleek compass needle
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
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

        const cardBox = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: this._getCardContainerStyleClass(isLight, isRtl),
            x_expand: true,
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
            this._drawFullQiblaCompass(cr, w, h, qiblaInfo.deg, isLight);
        });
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

    _createCardCarousel(config, schedule, hijri, now) {
        const carouselBox = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
            reactive: true,
        });

        this._prayerCard = this._createNusaCard(config, schedule, hijri, now);
        this._calendarCard = this._createCalendarCard(config, now);
        this._qiblaCard = this._createQiblaCard(config);

        if (this._activeCardIndex === undefined || this._activeCardIndex < 0 || this._activeCardIndex > 2) {
            this._activeCardIndex = 0;
        }

        const cards = [this._prayerCard, this._calendarCard, this._qiblaCard];
        cards.forEach((card, i) => {
            card.visible = (i === this._activeCardIndex);
            carouselBox.add_child(card);
        });

        // Mouse scroll on card to step between cards with debounce
        carouselBox.connect('scroll-event', (actor, event) => {
            const nowUs = GLib.get_monotonic_time();
            if (nowUs - (this._lastCarouselScrollUs || 0) < 220000) {
                return Clutter.EVENT_STOP;
            }
            const direction = event.get_scroll_direction();
            if (direction === Clutter.ScrollDirection.DOWN || direction === Clutter.ScrollDirection.RIGHT) {
                this._lastCarouselScrollUs = nowUs;
                this._setCardIndex(Math.min(2, this._activeCardIndex + 1));
                return Clutter.EVENT_STOP;
            } else if (direction === Clutter.ScrollDirection.UP || direction === Clutter.ScrollDirection.LEFT) {
                this._lastCarouselScrollUs = nowUs;
                this._setCardIndex(Math.max(0, this._activeCardIndex - 1));
                return Clutter.EVENT_STOP;
            }
            return Clutter.EVENT_PROPAGATE;
        });

        return carouselBox;
    }

    _setCardIndex(idx) {
        if (idx < 0 || idx > 2 || this._activeCardIndex === idx) return;
        this._activeCardIndex = idx;

        const cards = [this._prayerCard, this._calendarCard, this._qiblaCard];
        cards.forEach((card, i) => {
            if (!card) return;
            if (i === idx) {
                card.visible = true;
                card.opacity = 0;
                card.ease({
                    opacity: 255,
                    duration: 180,
                    mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                });
            } else {
                card.visible = false;
            }
        });

        if (idx === 0) {
            this._startSunAnimation();
        } else {
            this._stopSunAnimation();
        }
    }

    _getHijriForDate(date, offsetDays = 0) {
        try {
            const target = new Date(date);
            if (offsetDays !== 0) {
                target.setDate(target.getDate() + offsetDays);
            }
            const fmt = new Intl.DateTimeFormat('id-ID-u-ca-islamic-umalqura', {
                day: 'numeric',
                month: 'numeric',
                year: 'numeric',
            });
            const parts = fmt.formatToParts(target);
            const day = parseInt(parts.find(p => p.type === 'day')?.value || '1', 10);
            const month = parseInt(parts.find(p => p.type === 'month')?.value || '1', 10);
            const year = parseInt(parts.find(p => p.type === 'year')?.value || '1448', 10);
            return { day, month, year };
        } catch (e) {
            return { day: date.getDate(), month: 1, year: 1448 };
        }
    }

    _getFastingInfo(gregDate, hDay, hMonth, loc = null, isLight = false) {
        const dow = gregDate.getDay(); // 0 Sun, 1 Mon, ... 4 Thu, 5 Fri, 6 Sat
        const f = loc ? loc.fasting : I18N.id.fasting;
        if (hMonth === 9) {
            return { type: 'ramadhan', label: f.ramadan, color: isLight ? '#c64600' : '#ffb300' };
        }
        if ((hMonth === 10 && hDay === 1) || (hMonth === 12 && (hDay >= 10 && hDay <= 13))) {
            return { type: 'haram', label: f.prohibited, color: isLight ? '#c01c28' : '#e05252' };
        }
        if (hDay === 13 || hDay === 14 || hDay === 15) {
            return { type: 'bidh', label: f.ayyamulBidh, color: isLight ? '#b58300' : '#f6d32d' };
        }
        if (hMonth === 1 && (hDay === 9 || hDay === 10)) {
            return { type: 'asyura', label: hDay === 9 ? f.tasua : f.ashura, color: isLight ? '#1c71d8' : '#62a0ea' };
        }
        if (hMonth === 12 && hDay === 9) {
            return { type: 'arafah', label: f.arafah, color: isLight ? '#1c71d8' : '#62a0ea' };
        }
        if (dow === 1) {
            return { type: 'senin', label: f.monday, color: isLight ? '#26a269' : '#57e389' };
        }
        if (dow === 4) {
            return { type: 'kamis', label: f.thursday, color: isLight ? '#26a269' : '#57e389' };
        }
        return null;
    }

    _getHijriMonthRangeString(year, month, offsetDays = 0, loc = null) {
        const d1 = new Date(year, month - 1, 1);
        const d2 = new Date(year, month, 0);
        const h1 = this._getHijriForDate(d1, offsetDays);
        const h2 = this._getHijriForDate(d2, offsetDays);
        const hMonths = loc ? loc.hijriMonths : HIJRI_MONTH_NAMES;
        const suffix = loc ? loc.hijriSuffix : ' H';
        const m1Name = hMonths[h1.month] || '';
        const m2Name = hMonths[h2.month] || '';
        if (m1Name === m2Name) {
            return `${m1Name} ${h1.year}${suffix}`;
        }
        return `${m1Name} - ${m2Name} ${h2.year}${suffix}`;
    }

    _readScheduleForDate(dateStr, config) {
        if (!dateStr) return null;
        const cacheBase = this._getCacheBase();
        const ym = dateStr.substring(0, 7);
        const dayPath = GLib.build_filenamev([cacheBase, ym, `${dateStr}.json`]);

        if (GLib.file_test(dayPath, GLib.FileTest.EXISTS)) {
            const [ok, bytes] = GLib.file_get_contents(dayPath);
            if (ok) {
                try {
                    return JSON.parse(new TextDecoder().decode(bytes));
                } catch (e) {}
            }
        }

        const monthPath = GLib.build_filenamev([cacheBase, ym, 'month.json']);
        if (GLib.file_test(monthPath, GLib.FileTest.EXISTS)) {
            const [ok, bytes] = GLib.file_get_contents(monthPath);
            if (ok) {
                try {
                    const data = JSON.parse(new TextDecoder().decode(bytes));
                    const list = data?.data?.jadwal || [];
                    const found = list.find(item => item.date === dateStr);
                    if (found) return found;
                } catch (e) {}
            }
        }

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
        if (this._fetchingMonths.has(key)) return;
        this._fetchingMonths.add(key);

        const cacheBase = this._getCacheBase();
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

        this._httpGetJson(
            url,
            (parsed, rawText) => {
                try {
                    if (this._isDestroyed) return;
                    const cacheDir = GLib.build_filenamev([cacheBase, key]);
                    GLib.mkdir_with_parents(cacheDir, 0o755);

                    let saved = false;
                    if (isIndo && parsed && parsed.status && parsed.data && parsed.data.jadwal) {
                        const monthFile = GLib.build_filenamev([cacheDir, 'month.json']);
                        GLib.file_set_contents(monthFile, rawText);

                        for (const item of parsed.data.jadwal) {
                            if (item.date) {
                                const dayFile = GLib.build_filenamev([cacheDir, `${item.date}.json`]);
                                const dailyData = JSON.stringify({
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
                    } else if (!isIndo && parsed && parsed.code === 200 && Array.isArray(parsed.data)) {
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
                                const dailyData = JSON.stringify({
                                    subuh: cleanTime(item.timings.Fajr),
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
                        if (this._selectedCalDate) {
                            const selYM = `${this._selectedCalDate.getFullYear()}-${String(this._selectedCalDate.getMonth() + 1).padStart(2, '0')}`;
                            if (selYM === key) {
                                this._updateCalendarDetail(this._selectedCalDate, config);
                            }
                        }
                        const nowYM = GLib.DateTime.new_now_local().format('%Y-%m');
                        if (nowYM === key) {
                            this._update();
                        }
                    }
                } finally {
                    this._fetchingMonths?.delete(key);
                }
            },
            () => {
                this._fetchingMonths?.delete(key);
            }
        );
    }

    _createCalendarCard(config, now) {
        const isLight = this._isLightTheme(config);
        const isRtl = (config.LANGUAGE === 'ar');

        const cardBox = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: this._getCardContainerStyleClass(isLight, isRtl),
            x_expand: true,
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
            width: 184,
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
        leftPane.add_child(this._calDetailBadge);

        // Vertical Prayer Box
        const vPrayerBox = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'calendar-split-prayer-box',
        });

        this._calPrayerLabels = {};
        this._calPrayerNameLabels = {};
        const pNames = [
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
        legendBox.add_child(legRow1);
        legendBox.add_child(legRow2);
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

        const year = this._calYear;
        const month = this._calMonth;

        // Auto-fetch this month from API asynchronously if not yet cached
        const ym = `${year}-${String(month).padStart(2, '0')}`;
        const monthPath = GLib.build_filenamev([this._getCacheBase(), ym, 'month.json']);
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
        const todayYMD = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
        const selectedYMD = this._selectedCalDate
            ? `${this._selectedCalDate.getFullYear()}-${String(this._selectedCalDate.getMonth() + 1).padStart(2, '0')}-${String(this._selectedCalDate.getDate()).padStart(2, '0')}`
            : todayYMD;

        const loc = getLocale(config);
        const isLight = this._isLightTheme(config);
        const isRtl = (config.LANGUAGE === 'ar');
        const dayHeaders = [
            { text: loc.dayHeaders[0], cls: 'calendar-day-header calendar-day-header-sun' },
            { text: loc.dayHeaders[1], cls: 'calendar-day-header' },
            { text: loc.dayHeaders[2], cls: 'calendar-day-header' },
            { text: loc.dayHeaders[3], cls: 'calendar-day-header' },
            { text: loc.dayHeaders[4], cls: 'calendar-day-header' },
            { text: loc.dayHeaders[5], cls: 'calendar-day-header calendar-day-header-fri' },
            { text: loc.dayHeaders[6], cls: 'calendar-day-header' },
        ];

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
                text: dayHeaders[c].text,
                style_class: dayHeaders[c].cls,
                x_align: Clutter.ActorAlign.CENTER,
                y_align: Clutter.ActorAlign.CENTER,
            });
            headerBox.add_child(headerLbl);
            colBox.add_child(headerBox);

            // 2. The 6 Date cells for this column (rows 0 to 5)
            for (let r = 0; r < 6; r++) {
                const cell = cells[r * 7 + c];
                const cellYMD = `${cell.date.getFullYear()}-${String(cell.date.getMonth() + 1).padStart(2, '0')}-${String(cell.date.getDate()).padStart(2, '0')}`;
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

                cellBox.add_child(btn);

                // Fasting indicator dot placed cleanly underneath the circle button
                const hInfo = this._getHijriForDate(cell.date, config.KOREKSI_HIJRI);
                const fasting = this._getFastingInfo(cell.date, hInfo.day, hInfo.month, loc, isLight);

                if (fasting) {
                    const dot = new St.Widget({
                        style_class: 'calendar-fasting-dot',
                        style: `background-color: ${fasting.color};`,
                        x_align: Clutter.ActorAlign.CENTER,
                        reactive: true,
                    });
                    dot.connect('button-press-event', () => {
                        onDateClicked();
                        return Clutter.EVENT_STOP;
                    });
                    cellBox.add_child(dot);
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
        const fasting = this._getFastingInfo(date, hInfo.day, hInfo.month, loc, isLight);

        this._calDetailDateLabel.set_text(`${dayName}, ${date.getDate()} ${mStr} ${date.getFullYear()}`);
        if (this._calDetailHijriLabel) {
            this._calDetailHijriLabel.set_text(hijriStr);
        }

        if (fasting) {
            this._calDetailBadge.set_text(fasting.label);
            this._calDetailBadge.style = `color: ${fasting.color}; margin-top: 3px; margin-bottom: 5px; text-align: ${isRtl ? 'right' : 'left'};`;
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
        return [base[0], base[1], dhuhaEntry, base[2], base[3], base[4], base[5]];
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
    _buildMenu() {
        this._section.removeAll();

        const config = this._readConfigFile();
        const loc = getLocale(config);
        if (config.LANGUAGE === 'ar') {
            this._section.actor.add_style_class_name('sholat-font-ar');
        } else {
            this._section.actor.remove_style_class_name('sholat-font-ar');
        }
        const schedule = this._readTodaySchedule();
        const hijri = this._readHijriDate(config.KOREKSI_HIJRI, config);
        const now = GLib.DateTime.new_now_local();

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
            const carouselContainer = this._createCardCarousel(config, schedule, hijri, now);
            cardItem.add_child(carouselContainer);
            this._section.addMenuItem(cardItem);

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

            // 4. Tombol Aksi (Pure GJS)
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
