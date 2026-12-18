import Adw from 'gi://Adw?version=1';
import Gtk from 'gi://Gtk?version=4.0';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';
import {
    MAX_SAVED_LOCATIONS,
    normalizeLocations,
    serializeLocations,
    createLocation,
    sameLocation,
    locationToConfigPatch,
    currentTimezone,
} from './lib/locations.js';

export default class SholatNextPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        window.set_default_size(620, 780);

        const settings = this.getSettings();
        const httpSession = new Soup.Session({ timeout: 10 });
        const cancellable = new Gio.Cancellable();
        let previewMedia = null;

        window.connect('close-request', () => {
            cancellable.cancel();
            httpSession.abort();
            if (previewMedia) {
                previewMedia.clear();
                previewMedia = null;
            }
            return false;
        });

        const page = new Adw.PreferencesPage({
            title: 'Pengaturan',
            icon_name: 'preferences-other-symbolic',
        });
        window.add(page);

        // ==========================================
        // 1. GRUP BAHASA (LANGUAGE)
        // ==========================================
        const langGroup = new Adw.PreferencesGroup({
            title: 'Bahasa Antarmuka (Language)',
            description: 'Pilih bahasa tampilan untuk waktu sholat, kalender, dan nama hari/bulan.',
        });
        page.add(langGroup);

        const langMap = ['id', 'en', 'ar'];
        let initialLangIdx = langMap.indexOf(settings.get_string('language'));
        if (initialLangIdx === -1) initialLangIdx = 0;

        const langRow = new Adw.ComboRow({
            title: 'Bahasa Tampilan',
            model: new Gtk.StringList({
                strings: [
                    '🇮🇩 Bahasa Indonesia',
                    '🇺🇸 English (US)',
                    '🇸🇦 العربية (Saudi Arabia)',
                ],
            }),
            selected: initialLangIdx,
        });
        langRow.connect('notify::selected', () => {
            settings.set_string('language', langMap[langRow.selected] || 'id');
        });
        langGroup.add(langRow);

        // ==========================================
        // 2. GRUP GAYA TAMPILAN (POPOVER STYLE)
        // ==========================================
        const styleGroup = new Adw.PreferencesGroup({
            title: 'Gaya Tampilan Popover',
            description: 'Pilih model visual tampilan popup saat widget di panel atas diklik.',
        });
        page.add(styleGroup);

        const styleRow = new Adw.ComboRow({
            title: 'Model Tampilan',
            model: new Gtk.StringList({
                strings: [
                    'Mode Nusa Card (Visual Busur Parabola & Kalender)',
                    'Mode Klasik (Daftar Teks Bersih Minimalis)',
                ],
            }),
            selected: settings.get_string('display-mode') === 'classic' ? 1 : 0,
        });
        styleRow.connect('notify::selected', () => {
            settings.set_string('display-mode', styleRow.selected === 1 ? 'classic' : 'nusa');
        });
        styleGroup.add(styleRow);

        const themeMap = ['dark', 'light', 'auto'];
        let initThemeIdx = themeMap.indexOf(settings.get_string('theme-mode'));
        if (initThemeIdx === -1) initThemeIdx = 0;

        const themeRow = new Adw.ComboRow({
            title: 'Tema Kartu',
            subtitle: 'Pilih tema gelap, terang, atau ikuti otomatis gaya sistem GNOME.',
            model: new Gtk.StringList({
                strings: [
                    'Mode Gelap (Dark Glass)',
                    'Mode Terang (Light Frosted)',
                    'Otomatis (Ikuti Sistem GNOME)',
                ],
            }),
            selected: initThemeIdx,
        });
        themeRow.connect('notify::selected', () => {
            settings.set_string('theme-mode', themeMap[themeRow.selected] || 'dark');
        });
        styleGroup.add(themeRow);

        const panelDateRow = new Adw.SwitchRow({
            title: 'Rotasi Tanggal di Panel Atas (10 Detik)',
            subtitle: 'Tampilkan tanggal Masehi & Hijriah bergantian setiap 10 detik pada widget panel.',
            active: settings.get_boolean('panel-date-rotation'),
        });

        const panelModeValues = ['full', 'name-time', 'ring-countdown'];
        const panelModeRow = new Adw.ComboRow({
            title: 'Mode Panel Atas',
            subtitle: 'Pilih isi widget panel: lengkap, nama sholat + jam, atau lingkaran + hitung mundur.',
            model: new Gtk.StringList({
                strings: [
                    'Lengkap (lingkaran + nama + jam + hitung mundur)',
                    'Ringkas: nama sholat + jam',
                    'Ringkas: lingkaran + hitung mundur',
                ],
            }),
            selected: Math.max(0, panelModeValues.indexOf(settings.get_string('panel-mode'))),
        });
        panelModeRow.connect('notify::selected', () => {
            settings.set_string('panel-mode', panelModeValues[panelModeRow.selected] || 'full');
        });
        styleGroup.add(panelModeRow);

        settings.bind('panel-date-rotation', panelDateRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        styleGroup.add(panelDateRow);

        const panelSecondsRow = new Adw.SwitchRow({
            title: 'Tampilkan Detik di Panel',
            subtitle: 'Matikan untuk format HH:MM; teks panel hanya diperbarui sekali per menit (lebih hemat daya).',
            active: settings.get_boolean('panel-show-seconds'),
        });
        settings.bind('panel-show-seconds', panelSecondsRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        styleGroup.add(panelSecondsRow);

        const pillGlowRow = new Adw.SwitchRow({
            title: 'Animasi Kilau Pill',
            subtitle: 'Kilau cahaya berjalan mengitari border hitung mundur. Matikan untuk menghemat CPU.',
            active: settings.get_boolean('panel-pill-glow'),
        });
        settings.bind('panel-pill-glow', pillGlowRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        styleGroup.add(pillGlowRow);

        const glowFpsValues = [24, 30];
        const glowFpsRow = new Adw.ComboRow({
            title: 'Frame Rate Kilau',
            subtitle: '24 fps lebih hemat daya; 30 fps lebih halus. Berlaku saat animasi kilau aktif.',
            model: new Gtk.StringList({
                strings: [
                    '24 fps (hemat daya)',
                    '30 fps (halus)',
                ],
            }),
            selected: settings.get_int('panel-glow-fps') === 24 ? 0 : 1,
        });
        glowFpsRow.connect('notify::selected', () => {
            settings.set_int('panel-glow-fps', glowFpsValues[glowFpsRow.selected] || 30);
        });
        styleGroup.add(glowFpsRow);

        const fontScaleValues = [85, 100, 115, 130];
        let initFontScaleIdx = fontScaleValues.indexOf(settings.get_int('panel-font-scale'));
        if (initFontScaleIdx === -1) initFontScaleIdx = 1;
        const fontScaleRow = new Adw.ComboRow({
            title: 'Ukuran Font Panel',
            subtitle: 'Perbesar teks panel atas; lingkaran progres ikut menyesuaikan ukuran.',
            model: new Gtk.StringList({
                strings: [
                    'Kecil (85%)',
                    'Normal (100%)',
                    'Besar (115%)',
                    'Sangat besar (130%)',
                ],
            }),
            selected: initFontScaleIdx,
        });
        fontScaleRow.connect('notify::selected', () => {
            settings.set_int('panel-font-scale', fontScaleValues[fontScaleRow.selected] || 100);
        });
        styleGroup.add(fontScaleRow);

        const opacityValues = [100, 90, 80, 70, 60, 50];
        let initOpacityIdx = opacityValues.indexOf(settings.get_int('panel-opacity'));
        if (initOpacityIdx === -1) initOpacityIdx = 0;
        const opacityRow = new Adw.ComboRow({
            title: 'Opasitas Isi Panel',
            subtitle: 'Turunkan agar widget menyatu dengan latar panel; 100% paling tegas.',
            model: new Gtk.StringList({
                strings: [
                    '100% (pekat)',
                    '90%',
                    '80%',
                    '70%',
                    '60%',
                    '50% (redup)',
                ],
            }),
            selected: initOpacityIdx,
        });
        opacityRow.connect('notify::selected', () => {
            settings.set_int('panel-opacity', opacityValues[opacityRow.selected] ?? 100);
        });
        styleGroup.add(opacityRow);

        const weatherRow = new Adw.SwitchRow({
            title: 'Info Cuaca Lokal',
            subtitle: 'Tampilkan suhu & kondisi cuaca terkini di kartu utama (sumber: BMKG / Open-Meteo).',
            active: settings.get_boolean('weather-enabled'),
        });
        settings.bind('weather-enabled', weatherRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        styleGroup.add(weatherRow);

        // ==========================================
        // 3. GRUP NEGARA, METODE HISAB, & MAZHAB ASHAR
        // ==========================================
        const countryGroup = new Adw.PreferencesGroup({
            title: 'Metode Hisab, Negara, & Mazhab',
            description: 'Pilih mode pencarian kota atau koordinat GPS serta metode perhitungan waktu sholat.',
        });
        page.add(countryGroup);

        const locationModeMap = ['city', 'coords'];
        let initLocModeIdx = locationModeMap.indexOf(settings.get_string('location-mode'));
        if (initLocModeIdx === -1) initLocModeIdx = 0;

        const locationModeRow = new Adw.ComboRow({
            title: 'Metode Penentuan Lokasi',
            model: new Gtk.StringList({
                strings: [
                    'Pilih Berdasarkan Negara & Kota',
                    'Input Koordinat Manual (Latitude / Longitude)',
                ],
            }),
            selected: initLocModeIdx,
        });
        countryGroup.add(locationModeRow);

        const countryPresets = [
            { code: 'ID', name: 'Indonesia', label: '🇮🇩 Indonesia (Kemenag RI - MyQuran)', method: 20 },
            { code: 'SA', name: 'Saudi Arabia', label: '🇸🇦 Arab Saudi (Umm Al-Qura, Makkah - Aladhan)', method: 4 },
            { code: 'US', name: 'United States', label: '🇺🇸 Amerika Serikat (ISNA - Aladhan)', method: 2 },
            { code: 'GB', name: 'United Kingdom', label: '🇬🇧 Inggris & Eropa (MWL - Aladhan)', method: 3 },
            { code: 'MY', name: 'Malaysia', label: '🇲🇾 Malaysia (JAKIM - Aladhan)', method: 11 },
            { code: 'EG', name: 'Egypt', label: '🇪🇬 Mesir (Egyptian Survey Authority - Aladhan)', method: 5 },
            { code: 'OTHER', name: 'Other', label: '🌐 Negara Lainnya (Kustom / Aladhan)', method: 4 },
        ];

        let selectedCountryIdx = countryPresets.findIndex(c => c.code === settings.get_string('country'));
        if (selectedCountryIdx === -1) selectedCountryIdx = 0;

        const countryRow = new Adw.ComboRow({
            title: 'Negara (Country)',
            model: new Gtk.StringList({
                strings: countryPresets.map(c => c.label),
            }),
            selected: selectedCountryIdx,
        });
        countryGroup.add(countryRow);
        let suppressCountrySignal = false;

        const calcMethods = [
            { id: 20, label: 'Kemenag RI (Indonesia)' },
            { id: 4, label: 'Umm Al-Qura University, Makkah' },
            { id: 3, label: 'Muslim World League (MWL)' },
            { id: 2, label: 'ISNA (North America)' },
            { id: 5, label: 'Egyptian General Authority' },
            { id: 11, label: 'MUIS / JAKIM (Singapura & Malaysia)' },
            { id: 1, label: 'University of Islamic Sciences, Karachi' },
            { id: 13, label: 'Diyanet İşleri Başkanlığı (Turki)' },
        ];
        let initMethodIdx = calcMethods.findIndex(m => m.id === settings.get_int('calc-method'));
        if (initMethodIdx === -1) initMethodIdx = 1;

        const calcMethodRow = new Adw.ComboRow({
            title: 'Metode Hisab (Aladhan)',
            model: new Gtk.StringList({
                strings: calcMethods.map(m => m.label),
            }),
            selected: initMethodIdx,
        });
        let suppressMethodSignal = false;
        calcMethodRow.connect('notify::selected', () => {
            if (suppressMethodSignal) return;
            const m = calcMethods[calcMethodRow.selected];
            if (m) {
                settings.set_int('calc-method', m.id);
            }
        });
        countryGroup.add(calcMethodRow);
        const schoolRow = new Adw.ComboRow({
            title: 'Mazhab Waktu Ashar',
            subtitle: 'Berlaku untuk jadwal Aladhan (Internasional / Mode Koordinat).',
            model: new Gtk.StringList({
                strings: [
                    "Standar (Syafi'i, Maliki, Hanbali)",
                    'Hanafi (Bayangan 2x tinggi benda)',
                ],
            }),
            selected: settings.get_int('asr-school') === 1 ? 1 : 0,
        });
        schoolRow.connect('notify::selected', () => {
            settings.set_int('asr-school', schoolRow.selected === 1 ? 1 : 0);
        });
        countryGroup.add(schoolRow);

        // ==========================================
        // 4. GRUP LOKASI & KOTA / KOORDINAT
        // ==========================================
        const locationGroup = new Adw.PreferencesGroup({
            title: 'Lokasi & Koordinat',
            description: 'Atur kota atau koordinat geografis untuk jadwal sholat dan arah kiblat.',
        });
        page.add(locationGroup);

        const formatLocationSubtitle = () => {
            const locMode = settings.get_string('location-mode');
            const city = settings.get_string('city-name');
            if (locMode === 'coords') {
                const lat = settings.get_double('latitude').toFixed(4);
                const lon = settings.get_double('longitude').toFixed(4);
                return `${city || 'Koordinat Kustom'} (${lat}, ${lon})`;
            }
            const cCode = settings.get_string('country');
            const cName = settings.get_string('country-name') || 'Indonesia';
            const id = settings.get_string('city-id');
            return `${city} (${cName}${cCode === 'ID' && id ? ` - ID: ${id}` : ''})`;
        };

        const currentCityRow = new Adw.ActionRow({
            title: 'Lokasi Saat Ini',
            subtitle: formatLocationSubtitle(),
        });
        locationGroup.add(currentCityRow);

        // --- Indonesia Search (MyQuran API via Soup 3.0) ---
        const indoSearchRow = new Adw.EntryRow({
            title: 'Cari Kota di Indonesia',
            show_apply_button: true,
        });
        locationGroup.add(indoSearchRow);

        const searchResultsGroup = new Adw.PreferencesGroup({
            title: 'Hasil Pencarian Kota (Indonesia)',
        });
        searchResultsGroup.set_visible(false);
        page.add(searchResultsGroup);

        let searchResultRows = [];
        const clearSearchResults = () => {
            for (const row of searchResultRows) {
                searchResultsGroup.remove(row);
            }
            searchResultRows = [];
        };

        // --- Saudi Arabia Presets ---
        const saudiCities = [
            { name: 'Makkah', label: 'مكة المكرمة (Makkah)' },
            { name: 'Madinah', label: 'المدينة المنورة (Madinah)' },
            { name: 'Riyadh', label: 'الرياض (Riyadh)' },
            { name: 'Jeddah', label: 'جدة (Jeddah)' },
            { name: 'Dammam', label: 'الدمام (Dammam)' },
            { name: 'Taif', label: 'الطائف (Taif)' },
        ];
        const curCityLower = (settings.get_string('city-name') || '').toLowerCase();
        let saudiSelectedIdx = saudiCities.findIndex(c => c.name.toLowerCase() === curCityLower);
        if (saudiSelectedIdx === -1) saudiSelectedIdx = 0;

        const saudiCityRow = new Adw.ComboRow({
            title: 'Kota Arab Saudi',
            model: new Gtk.StringList({
                strings: saudiCities.map(c => c.label),
            }),
            selected: saudiSelectedIdx,
        });

        let suppressSaudiSignal = false;
        saudiCityRow.connect('notify::selected', () => {
            if (suppressSaudiSignal) return;
            const sc = saudiCities[saudiCityRow.selected];
            if (sc) {
                settings.set_string('country', 'SA');
                settings.set_string('country-name', 'Saudi Arabia');
                settings.set_int('calc-method', 4);
                settings.set_string('city-name', sc.name);
                currentCityRow.set_subtitle(formatLocationSubtitle());
            }
        });
        locationGroup.add(saudiCityRow);

        // --- Custom International Inputs ---
        const customCityRow = new Adw.EntryRow({
            title: 'Nama Kota / Label Lokasi',
            show_apply_button: true,
        });
        locationGroup.add(customCityRow);

        const customCountryRow = new Adw.EntryRow({
            title: 'Nama Negara (Country Name in English)',
            show_apply_button: true,
        });
        locationGroup.add(customCountryRow);

        // --- Manual Coordinate Inputs ---
        const latRow = new Adw.EntryRow({
            title: 'Latitude (Contoh: -6.2088)',
            text: String(settings.get_double('latitude') || ''),
            show_apply_button: true,
        });
        locationGroup.add(latRow);

        const lonRow = new Adw.EntryRow({
            title: 'Longitude (Contoh: 106.8456)',
            text: String(settings.get_double('longitude') || ''),
            show_apply_button: true,
        });
        locationGroup.add(lonRow);

        const applyCoordBtnRow = new Adw.ActionRow({
            title: 'Simpan Koordinat & Label',
            subtitle: 'Gunakan koordinat di atas untuk perhitungan jadwal Aladhan & arah kiblat.',
        });
        const applyCoordBtn = new Gtk.Button({
            label: 'Terapkan',
            valign: Gtk.Align.CENTER,
            css_classes: ['suggested-action'],
        });
        applyCoordBtnRow.add_suffix(applyCoordBtn);
        locationGroup.add(applyCoordBtnRow);

        let syncBmkgSection = () => {};
        const updateVisibility = () => {
            const isCoords = (locationModeRow.selected === 1);
            const currentPreset = countryPresets[countryRow.selected] || countryPresets[0];
            const isIndoCity = (!isCoords && currentPreset.code === 'ID');
            const isSaudi = (!isCoords && currentPreset.code === 'SA');
            const isOtherCity = (!isCoords && !isIndoCity && !isSaudi);

            countryRow.set_visible(!isCoords);
            calcMethodRow.set_visible(isCoords || !isIndoCity);
            schoolRow.set_visible(isCoords || !isIndoCity);

            indoSearchRow.set_visible(isIndoCity);
            if (!isIndoCity) searchResultsGroup.set_visible(false);
            syncBmkgSection(isIndoCity);

            saudiCityRow.set_visible(isSaudi);
            customCityRow.set_visible(isCoords || isOtherCity || isSaudi);
            customCountryRow.set_visible(!isCoords && currentPreset.code === 'OTHER');

            latRow.set_visible(isCoords);
            lonRow.set_visible(isCoords);
            applyCoordBtnRow.set_visible(isCoords);
        };

        locationModeRow.connect('notify::selected', () => {
            const newMode = locationModeMap[locationModeRow.selected] || 'city';
            settings.set_string('location-mode', newMode);
            if (newMode === 'coords') {
                const lat = settings.get_double('latitude');
                const lon = settings.get_double('longitude');
                if (lat === 0 && lon === 0) {
                    settings.set_double('latitude', -6.2088);
                    settings.set_double('longitude', 106.8456);
                    latRow.set_text('-6.2088');
                    lonRow.set_text('106.8456');
                }
            }
            currentCityRow.set_subtitle(formatLocationSubtitle());
            updateVisibility();
        });

        countryRow.connect('notify::selected', () => {
            if (suppressCountrySignal) return;
            const selected = countryPresets[countryRow.selected];

            settings.set_string('country', selected.code);
            if (selected.code !== 'OTHER') {
                settings.set_string('country-name', selected.name);
            }
            settings.set_int('calc-method', selected.method);
            const mIdx = calcMethods.findIndex(m => m.id === selected.method);
            if (mIdx !== -1) {
                suppressMethodSignal = true;
                calcMethodRow.set_selected(mIdx);
                suppressMethodSignal = false;
            }

            if (selected.code === 'SA') {
                suppressSaudiSignal = true;
                saudiCityRow.set_selected(0);
                suppressSaudiSignal = false;
                settings.set_string('city-name', 'Makkah');
            } else if (selected.code === 'US') {
                settings.set_string('city-name', 'New York');
            } else if (selected.code === 'GB') {
                settings.set_string('city-name', 'London');
            } else if (selected.code === 'MY') {
                settings.set_string('city-name', 'Kuala Lumpur');
            } else if (selected.code === 'EG') {
                settings.set_string('city-name', 'Cairo');
            }

            currentCityRow.set_subtitle(formatLocationSubtitle());
            updateVisibility();
        });

        const applyCoordinates = () => {
            const latVal = parseFloat(latRow.get_text().trim().replace(',', '.'));
            const lonVal = parseFloat(lonRow.get_text().trim().replace(',', '.'));
            const city = customCityRow.get_text().trim();
            if (isNaN(latVal) || isNaN(lonVal) || latVal < -90 || latVal > 90 || lonVal < -180 || lonVal > 180) {
                currentCityRow.set_subtitle('Koordinat tidak valid (Lat: -90..90, Lon: -180..180)');
                return;
            }
            settings.set_double('latitude', latVal);
            settings.set_double('longitude', lonVal);
            if (city) {
                settings.set_string('city-name', city);
            } else if (!settings.get_string('city-name')) {
                settings.set_string('city-name', `${latVal.toFixed(2)}, ${lonVal.toFixed(2)}`);
            }
            currentCityRow.set_subtitle(formatLocationSubtitle());
        };
        applyCoordBtn.connect('clicked', applyCoordinates);
        latRow.connect('apply', applyCoordinates);
        latRow.connect('entry-activated', applyCoordinates);
        lonRow.connect('apply', applyCoordinates);
        lonRow.connect('entry-activated', applyCoordinates);

        const applyCustomLocation = () => {
            if (locationModeRow.selected === 1) {
                applyCoordinates();
                return;
            }
            const city = customCityRow.get_text().trim();
            const country = customCountryRow.get_text().trim();
            if (!city && !country) return;
            if (country) settings.set_string('country-name', country);
            if (city) settings.set_string('city-name', city);
            currentCityRow.set_subtitle(formatLocationSubtitle());
        };
        customCityRow.connect('apply', applyCustomLocation);
        customCityRow.connect('entry-activated', applyCustomLocation);
        customCountryRow.connect('apply', applyCustomLocation);
        customCountryRow.connect('entry-activated', applyCustomLocation);

        updateVisibility();

        // ==========================================
        // 4b. GRUP LOKASI TERSIMPAN
        // ==========================================
        const savedGroup = new Adw.PreferencesGroup({
            title: 'Lokasi Tersimpan',
            description: 'Simpan beberapa kota atau koordinat, lalu beralih cepat dari panel.',
        });
        page.add(savedGroup);

        const readSaved = () => normalizeLocations(settings.get_string('saved-locations'));
        const writeSaved = list => settings.set_string('saved-locations', serializeLocations(list));
        const readLocationConfig = () => ({
            LOCATION_MODE: settings.get_string('location-mode'),
            LATITUDE: settings.get_double('latitude'),
            LONGITUDE: settings.get_double('longitude'),
            CITY_ID: settings.get_string('city-id'),
            CITY_NAME: settings.get_string('city-name'),
            COUNTRY: settings.get_string('country'),
            COUNTRY_NAME: settings.get_string('country-name'),
            BMKG_ADM4: settings.get_string('bmkg-adm4'),
            BMKG_AREA_LABEL: settings.get_string('bmkg-area-label'),
            CALC_METHOD: settings.get_int('calc-method'),
        });

        const autoTzRow = new Adw.SwitchRow({
            title: 'Ikuti Perubahan Zona Waktu',
            subtitle: 'Beralih otomatis ke lokasi tersimpan yang cocok saat zona waktu sistem berubah.',
            active: settings.get_boolean('auto-switch-timezone'),
        });
        settings.bind('auto-switch-timezone', autoTzRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        savedGroup.add(autoTzRow);

        const saveCurrentRow = new Adw.ActionRow({
            title: 'Simpan Lokasi Saat Ini',
            subtitle: formatLocationSubtitle(),
        });
        const saveCurrentBtn = new Gtk.Button({
            label: 'Simpan',
            valign: Gtk.Align.CENTER,
            css_classes: ['suggested-action'],
        });
        saveCurrentRow.add_suffix(saveCurrentBtn);
        savedGroup.add(saveCurrentRow);

        const applySavedEntry = (entry) => {
            const patch = locationToConfigPatch(entry);
            for (const [key, value] of Object.entries(patch)) {
                if (typeof value === 'number') settings.set_double(key, value);
                else settings.set_string(key, value);
            }

            // Sinkronkan kontrol tanpa memicu handler negara (yang bisa menimpa kota).
            const methodIdx = calcMethods.findIndex(m => m.id === entry.calcMethod);
            if (methodIdx !== -1 && methodIdx !== calcMethodRow.selected) {
                suppressMethodSignal = true;
                calcMethodRow.set_selected(methodIdx);
                suppressMethodSignal = false;
            }
            if (entry.mode === 'city') {
                const idx = countryPresets.findIndex(c => c.code === entry.country);
                if (idx !== -1 && idx !== countryRow.selected) {
                    suppressCountrySignal = true;
                    countryRow.set_selected(idx);
                    suppressCountrySignal = false;
                }
            }
            const modeIdx = entry.mode === 'coords' ? 1 : 0;
            if (locationModeRow.selected !== modeIdx) {
                locationModeRow.set_selected(modeIdx);
            }
            if (entry.mode === 'coords') {
                latRow.set_text(String(entry.lat));
                lonRow.set_text(String(entry.lon));
            }
            customCityRow.set_text(entry.label);
            currentCityRow.set_subtitle(formatLocationSubtitle());
            updateVisibility();
            renderSaved();
        };

        let savedRows = [];
        const renderSaved = () => {
            for (const row of savedRows) savedGroup.remove(row);
            savedRows = [];
            const list = readSaved();
            if (!list.length) {
                const empty = new Adw.ActionRow({
                    title: 'Belum ada lokasi tersimpan',
                    subtitle: 'Simpan lokasi aktif untuk mulai mengumpulkan daftar.',
                });
                savedGroup.add(empty);
                savedRows.push(empty);
                return;
            }

            const currentEntry = createLocation(readLocationConfig(), '', 'current', '');
            for (const entry of list) {
                const isCurrent = currentEntry ? sameLocation(entry, currentEntry) : false;
                const detail = entry.mode === 'coords'
                    ? `${entry.lat.toFixed(4)}, ${entry.lon.toFixed(4)}`
                    : [entry.cityName, entry.countryName].filter(Boolean).join(', ');
                const subtitle = [detail, entry.timezone].filter(Boolean).join(' • ');
                const row = new Adw.ActionRow({
                    title: `${isCurrent ? '● ' : ''}${entry.label}`,
                    subtitle: subtitle || 'Lokasi tersimpan',
                });

                const useBtn = new Gtk.Button({
                    label: isCurrent ? 'Aktif' : 'Pakai',
                    valign: Gtk.Align.CENTER,
                });
                useBtn.set_sensitive(!isCurrent);
                useBtn.connect('clicked', () => applySavedEntry(entry));

                const deleteBtn = new Gtk.Button({
                    icon_name: 'user-trash-symbolic',
                    valign: Gtk.Align.CENTER,
                    css_classes: ['flat'],
                });
                deleteBtn.connect('clicked', () => {
                    writeSaved(readSaved().filter(item => item.id !== entry.id));
                    renderSaved();
                });

                const actions = new Gtk.Box({
                    orientation: Gtk.Orientation.HORIZONTAL,
                    spacing: 6,
                    valign: Gtk.Align.CENTER,
                });
                actions.append(useBtn);
                actions.append(deleteBtn);
                row.add_suffix(actions);
                savedGroup.add(row);
                savedRows.push(row);
            }
        };

        saveCurrentBtn.connect('clicked', () => {
            const list = readSaved();
            const timezone = currentTimezone();
            const candidate = createLocation(
                readLocationConfig(),
                '',
                `loc-${Date.now().toString(36)}`,
                timezone
            );
            if (!candidate) return;

            const existingIdx = list.findIndex(item => sameLocation(item, candidate));
            if (existingIdx !== -1) {
                list[existingIdx] = {...candidate, id: list[existingIdx].id, timezone};
            } else if (list.length >= MAX_SAVED_LOCATIONS) {
                saveCurrentRow.set_subtitle('Batas lokasi tersimpan tercapai. Hapus salah satu dahulu.');
                return;
            } else {
                list.push(candidate);
            }
            writeSaved(list);
            saveCurrentRow.set_subtitle('Lokasi tersimpan. Pilih cepat dari panel.');
            renderSaved();
        });

        renderSaved();

        // MyQuran city search using Soup 3.0
        const performSearch = () => {
            const query = indoSearchRow.get_text().trim();
            if (!query) return;

            indoSearchRow.set_sensitive(false);
            clearSearchResults();

            const url = `https://api.myquran.com/v2/sholat/kota/cari/${encodeURIComponent(query)}`;
            try {
                const msg = Soup.Message.new('GET', url);
                httpSession.send_and_read_async(msg, GLib.PRIORITY_DEFAULT, cancellable, (session, res) => {
                    indoSearchRow.set_sensitive(true);
                    try {
                        const bytes = session.send_and_read_finish(res);
                        if (msg.get_status() !== Soup.Status.OK) {
                            throw new Error(`HTTP ${msg.get_status()}`);
                        }
                        const stdout = new TextDecoder().decode(bytes.get_data());
                        const data = JSON.parse(stdout);
                        const cities = data?.data || [];

                        searchResultsGroup.set_visible(true);

                        if (cities.length === 0) {
                            const emptyRow = new Adw.ActionRow({
                                title: 'Kota tidak ditemukan',
                                subtitle: 'Coba kata kunci lain (misal: Sleman, Bandung, Jakarta)',
                            });
                            searchResultRows.push(emptyRow);
                            searchResultsGroup.add(emptyRow);
                            return;
                        }

                        cities.slice(0, 10).forEach(c => {
                            const cityRow = new Adw.ActionRow({
                                title: c.lokasi,
                                subtitle: `ID: ${c.id}`,
                            });
                            const selectBtn = new Gtk.Button({
                                label: 'Pilih',
                                valign: Gtk.Align.CENTER,
                                css_classes: ['suggested-action'],
                            });
                            selectBtn.connect('clicked', () => {
                                settings.set_string('country', 'ID');
                                settings.set_string('country-name', 'Indonesia');
                                settings.set_string('city-id', String(c.id));
                                settings.set_string('city-name', c.lokasi);
                                settings.set_string('bmkg-adm4', '');
                                settings.set_string('bmkg-area-label', '');

                                currentCityRow.set_subtitle(formatLocationSubtitle());
                                searchResultsGroup.set_visible(false);
                                clearSearchResults();
                                indoSearchRow.set_text('');
                                syncBmkgSection(true, true);
                            });
                            cityRow.add_suffix(selectBtn);
                            searchResultRows.push(cityRow);
                            searchResultsGroup.add(cityRow);
                        });
                    } catch (err) {
                        if (err.matches && err.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED)) return;
                        searchResultsGroup.set_visible(true);
                        const errRow = new Adw.ActionRow({
                            title: 'Gagal mengambil data kota',
                            subtitle: err.message,
                        });
                        searchResultRows.push(errRow);
                        searchResultsGroup.add(errRow);
                    }
                });
            } catch (err) {
                indoSearchRow.set_sensitive(true);
            }
        };

        indoSearchRow.connect('apply', performSearch);
        indoSearchRow.connect('entry-activated', performSearch);

        // ==========================================
        // 4B. WILAYAH PRAKIRAAN CUACA BMKG (ADM4)
        // ==========================================
        const bmkgWeatherGroup = new Adw.PreferencesGroup({
            title: 'Wilayah Prakiraan Cuaca BMKG',
            description: 'Pilih kecamatan & kelurahan/desa spesifik agar prakiraan cuaca BMKG sesuai lokasi Anda.',
        });
        page.add(bmkgWeatherGroup);

        const formatBmkgStatus = () => {
            const adm4 = (settings.get_string('bmkg-adm4') || '').trim();
            const label = (settings.get_string('bmkg-area-label') || '').trim();
            if (adm4) {
                return label ? `${label} (${adm4})` : `Kode BMKG: ${adm4}`;
            }
            return 'Otomatis (mengikuti pusat kota/kabupaten)';
        };

        const clearWeatherCache = () => {
            try {
                const cachePath = GLib.build_filenamev([GLib.get_user_cache_dir(), 'sholat-next']);
                const dir = Gio.File.new_for_path(cachePath);
                if (!dir.query_exists(null)) return;
                const enumerator = dir.enumerate_children('standard::name,standard::type', Gio.FileQueryInfoFlags.NONE, null);
                let info;
                while ((info = enumerator.next_file(null)) !== null) {
                    const name = info.get_name();
                    if (/^weather-(?!adm4-).*\.json$/.test(name)) {
                        enumerator.get_child(info).delete(null);
                    }
                }
            } catch (e) {}
        };

        const bmkgStatusRow = new Adw.ActionRow({
            title: 'Wilayah BMKG Aktif',
            subtitle: formatBmkgStatus(),
        });
        const bmkgAutoBtn = new Gtk.Button({
            label: 'Otomatis',
            valign: Gtk.Align.CENTER,
            sensitive: Boolean((settings.get_string('bmkg-adm4') || '').trim()),
        });
        bmkgStatusRow.add_suffix(bmkgAutoBtn);
        bmkgWeatherGroup.add(bmkgStatusRow);

        let bmkgDistricts = [];
        let bmkgVillages = [];
        let suppressDistrictSignal = false;
        let loadedCityName = '';
        let bmkgReqGen = 0;

        const bmkgDistrictRow = new Adw.ComboRow({
            title: 'Kecamatan',
            model: new Gtk.StringList({ strings: ['Memuat daftar kecamatan...'] }),
            sensitive: false,
        });
        bmkgWeatherGroup.add(bmkgDistrictRow);

        const bmkgVillageRow = new Adw.ComboRow({
            title: 'Kelurahan / Desa',
            model: new Gtk.StringList({ strings: ['Pilih kecamatan terlebih dahulu'] }),
            sensitive: false,
        });
        bmkgWeatherGroup.add(bmkgVillageRow);

        const bmkgActionRow = new Adw.ActionRow({
            title: 'Kelurahan Terpilih',
            subtitle: 'Tekan Terapkan untuk memakai wilayah pilihan ini',
        });
        const bmkgReloadBtn = new Gtk.Button({
            label: 'Muat Ulang',
            valign: Gtk.Align.CENTER,
        });
        const bmkgApplyBtn = new Gtk.Button({
            label: 'Terapkan',
            valign: Gtk.Align.CENTER,
            css_classes: ['suggested-action'],
            sensitive: false,
        });
        bmkgActionRow.add_suffix(bmkgReloadBtn);
        bmkgActionRow.add_suffix(bmkgApplyBtn);
        bmkgWeatherGroup.add(bmkgActionRow);

        const fetchJson = (url, headers = null) => new Promise((resolve, reject) => {
            try {
                const msg = Soup.Message.new('GET', url);
                if (headers) {
                    for (const [k, v] of Object.entries(headers)) {
                        msg.request_headers.append(k, v);
                    }
                }
                httpSession.send_and_read_async(msg, GLib.PRIORITY_DEFAULT, cancellable, (session, res) => {
                    try {
                        const bytes = session.send_and_read_finish(res);
                        if (msg.get_status() !== Soup.Status.OK) {
                            reject(new Error(`HTTP ${msg.get_status()}`));
                            return;
                        }
                        const txt = new TextDecoder().decode(bytes.get_data());
                        resolve(JSON.parse(txt));
                    } catch (err) {
                        reject(err);
                    }
                });
            } catch (err) {
                reject(err);
            }
        });

        const normalizeRegion = (str) => (str || '')
            .toLowerCase()
            .replace(/^(kabupaten|kab\.|kota)\s+/i, '')
            .replace(/[^a-z0-9]/g, '');

        const matchBestRegion = (items, targetName, preferType = null) => {
            if (!Array.isArray(items) || items.length === 0) return null;
            const normTarget = normalizeRegion(targetName);
            let best = null;
            let bestScore = -1;
            for (const item of items) {
                const rawName = (item.name || '').toLowerCase();
                const normItem = normalizeRegion(item.name);
                if (!normItem) continue;
                let score = 0;
                if (normItem === normTarget) score = 100;
                else if (normItem.includes(normTarget) || normTarget.includes(normItem)) score = 60;
                if (score > 0 && preferType) {
                    const isKota = /^kota\b/.test(rawName);
                    const isKab = /^(kabupaten|kab\.?)\b/.test(rawName);
                    if ((preferType === 'kota' && isKota) || (preferType === 'kab' && isKab)) score += 20;
                }
                if (score > bestScore) {
                    bestScore = score;
                    best = item;
                }
            }
            return bestScore > 0 ? best : items[0];
        };

        const updateBmkgStatusUi = () => {
            bmkgStatusRow.set_subtitle(formatBmkgStatus());
            bmkgAutoBtn.set_sensitive(Boolean((settings.get_string('bmkg-adm4') || '').trim()));
        };

        const loadBmkgVillages = async (distCode, gen) => {
            bmkgVillages = [];
            bmkgVillageRow.set_sensitive(false);
            bmkgApplyBtn.set_sensitive(false);
            bmkgVillageRow.set_model(new Gtk.StringList({ strings: ['Memuat kelurahan/desa...'] }));
            try {
                const vilParsed = await fetchJson(`https://wilayah.id/api/villages/${distCode}.json`);
                if (cancellable.is_cancelled() || gen !== bmkgReqGen) return;
                const list = Array.isArray(vilParsed?.data) ? vilParsed.data : [];
                if (list.length === 0) {
                    bmkgVillageRow.set_model(new Gtk.StringList({ strings: ['Data kelurahan kosong'] }));
                    return;
                }
                bmkgVillages = list;
                bmkgVillageRow.set_model(new Gtk.StringList({ strings: list.map(v => v.name) }));
                const savedAdm4 = (settings.get_string('bmkg-adm4') || '').trim();
                const savedIdx = savedAdm4 ? list.findIndex(v => v.code === savedAdm4) : -1;
                bmkgVillageRow.set_selected(savedIdx >= 0 ? savedIdx : 0);
                bmkgVillageRow.set_sensitive(true);
                bmkgApplyBtn.set_sensitive(true);
            } catch (err) {
                if (err.matches && err.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED)) return;
                bmkgVillageRow.set_model(new Gtk.StringList({ strings: ['Gagal memuat kelurahan'] }));
            }
        };

        const loadBmkgDistricts = async () => {
            const rawCity = (settings.get_string('city-name') || '').trim();
            const cityClean = rawCity.replace(/^(KAB\.|KOTA)\s+/i, '').trim();
            if (!cityClean) return;

            const gen = ++bmkgReqGen;
            loadedCityName = rawCity;
            bmkgDistricts = [];
            bmkgVillages = [];
            bmkgDistrictRow.set_sensitive(false);
            bmkgVillageRow.set_sensitive(false);
            bmkgApplyBtn.set_sensitive(false);
            bmkgReloadBtn.set_sensitive(false);
            bmkgDistrictRow.set_model(new Gtk.StringList({ strings: ['Memuat kecamatan...'] }));
            bmkgVillageRow.set_model(new Gtk.StringList({ strings: ['Menunggu daftar kecamatan...'] }));

            try {
                const nomUrl = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(`${cityClean}, Indonesia`)}&format=json&addressdetails=1&accept-language=id&limit=1`;
                const nomParsed = await fetchJson(nomUrl, {
                    'User-Agent': 'SholatNextGnomeExtension/2.0 (https://github.com/GusThink/sholat-next)',
                });
                if (cancellable.is_cancelled() || gen !== bmkgReqGen) return;

                const first = Array.isArray(nomParsed) ? nomParsed[0] : null;
                const stateName = first?.address?.state || first?.address?.region || '';
                if (!stateName) throw new Error('Provinsi tidak ditemukan');

                const provParsed = await fetchJson('https://wilayah.id/api/provinces.json');
                if (cancellable.is_cancelled() || gen !== bmkgReqGen) return;
                const prov = matchBestRegion(provParsed?.data, stateName);
                if (!prov?.code) throw new Error('Provinsi tidak cocok');

                const preferType = /^KOTA\b/i.test(rawCity) ? 'kota' : (/^KAB\./i.test(rawCity) ? 'kab' : null);
                const regParsed = await fetchJson(`https://wilayah.id/api/regencies/${prov.code}.json`);
                if (cancellable.is_cancelled() || gen !== bmkgReqGen) return;
                const reg = matchBestRegion(regParsed?.data, rawCity, preferType);
                if (!reg?.code) throw new Error('Kabupaten/Kota tidak cocok');

                const distParsed = await fetchJson(`https://wilayah.id/api/districts/${reg.code}.json`);
                if (cancellable.is_cancelled() || gen !== bmkgReqGen) return;
                const list = Array.isArray(distParsed?.data) ? distParsed.data : [];
                if (list.length === 0) throw new Error('Kecamatan kosong');

                bmkgDistricts = list;
                suppressDistrictSignal = true;
                bmkgDistrictRow.set_model(new Gtk.StringList({ strings: list.map(d => d.name) }));

                const savedAdm4 = (settings.get_string('bmkg-adm4') || '').trim();
                const savedDistCode = savedAdm4 ? savedAdm4.split('.').slice(0, 3).join('.') : '';
                let initIdx = savedDistCode ? list.findIndex(d => d.code === savedDistCode) : -1;
                if (initIdx < 0) {
                    const guessed = matchBestRegion(list, cityClean);
                    initIdx = guessed ? list.findIndex(d => d.code === guessed.code) : 0;
                }
                if (initIdx < 0) initIdx = 0;
                bmkgDistrictRow.set_selected(initIdx);
                suppressDistrictSignal = false;
                bmkgDistrictRow.set_sensitive(true);
                bmkgReloadBtn.set_sensitive(true);

                await loadBmkgVillages(list[initIdx].code, gen);
            } catch (err) {
                if (err.matches && err.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED)) return;
                bmkgReloadBtn.set_sensitive(true);
                bmkgDistrictRow.set_model(new Gtk.StringList({ strings: ['Gagal memuat kecamatan'] }));
                bmkgVillageRow.set_model(new Gtk.StringList({ strings: ['Klik Muat Ulang untuk mencoba lagi'] }));
            }
        };

        bmkgDistrictRow.connect('notify::selected', () => {
            if (suppressDistrictSignal) return;
            const dist = bmkgDistricts[bmkgDistrictRow.selected];
            if (dist?.code) {
                loadBmkgVillages(dist.code, ++bmkgReqGen);
            }
        });

        bmkgReloadBtn.connect('clicked', () => {
            loadBmkgDistricts();
        });

        bmkgApplyBtn.connect('clicked', () => {
            const vil = bmkgVillages[bmkgVillageRow.selected];
            const dist = bmkgDistricts[bmkgDistrictRow.selected];
            if (!vil?.code) return;
            const areaLabel = dist?.name ? `${vil.name}, Kec. ${dist.name}` : vil.name;
            clearWeatherCache();
            settings.set_string('bmkg-adm4', vil.code);
            settings.set_string('bmkg-area-label', areaLabel);
            updateBmkgStatusUi();
        });

        bmkgAutoBtn.connect('clicked', () => {
            clearWeatherCache();
            settings.set_string('bmkg-adm4', '');
            settings.set_string('bmkg-area-label', '');
            updateBmkgStatusUi();
        });

        syncBmkgSection = (visible, forceReload = false) => {
            bmkgWeatherGroup.set_visible(visible);
            updateBmkgStatusUi();
            if (!visible) return;
            const curCity = (settings.get_string('city-name') || '').trim();
            if (forceReload || (curCity && loadedCityName !== curCity)) {
                loadBmkgDistricts();
            }
        };

        syncBmkgSection(
            locationModeRow.selected === 0 && (countryPresets[countryRow.selected]?.code === 'ID')
        );

        // ==========================================
        // 5. GRUP KOREKSI WAKTU SHOLAT (MENIT)
        // ==========================================
        const prayerCorrectionGroup = new Adw.PreferencesGroup({
            title: 'Koreksi Selisih Waktu Sholat (Menit)',
            description: 'Tambahkan atau kurangi menit jadwal sholat (misal: +2 menit untuk pengaman/ihtiyat).',
        });
        page.add(prayerCorrectionGroup);

        const prayers = [
            { key: 'koreksi-subuh', name: 'Subuh' },
            { key: 'koreksi-terbit', name: 'Terbit' },
            { key: 'koreksi-dhuha', name: 'Dhuha' },
            { key: 'koreksi-dzuhur', name: 'Dzuhur' },
            { key: 'koreksi-ashar', name: 'Ashar' },
            { key: 'koreksi-maghrib', name: 'Maghrib' },
            { key: 'koreksi-isya', name: 'Isya' },
        ];

        prayers.forEach(p => {
            const spinRow = new Adw.SpinRow({
                title: `Koreksi ${p.name}`,
                subtitle: 'Menit (negatif = maju, positif = mundur)',
                adjustment: new Gtk.Adjustment({
                    lower: -15,
                    upper: 15,
                    step_increment: 1,
                    page_increment: 2,
                    value: settings.get_int(p.key),
                }),
            });
            spinRow.connect('notify::value', () => {
                settings.set_int(p.key, spinRow.get_value());
            });
            prayerCorrectionGroup.add(spinRow);
        });

        // ==========================================
        // 6. GRUP KOREKSI KALENDER HIJRIAH
        // ==========================================
        const hijriGroup = new Adw.PreferencesGroup({
            title: 'Koreksi Kalender Hijriah (Hari)',
            description: 'Sesuaikan bila terjadi perbedaan hasil rukyatul hilal dengan kalender Ummul Qura.',
        });
        page.add(hijriGroup);

        const hijriSpinRow = new Adw.SpinRow({
            title: 'Selisih Hari Hijriah',
            subtitle: 'Contoh: -1 hari atau +1 hari dari kalender standar',
            adjustment: new Gtk.Adjustment({
                lower: -2,
                upper: 2,
                step_increment: 1,
                page_increment: 1,
                value: settings.get_int('koreksi-hijri'),
            }),
        });
        hijriSpinRow.connect('notify::value', () => {
            settings.set_int('koreksi-hijri', hijriSpinRow.get_value());
        });
        hijriGroup.add(hijriSpinRow);

        // ==========================================
        // 7. GRUP NOTIFIKASI
        // ==========================================
        const notifGroup = new Adw.PreferencesGroup({
            title: 'Notifikasi Desktop',
            description: 'Notifikasi dan suara otomatis ditahan saat GNOME berada dalam mode Jangan Ganggu (Do Not Disturb).',
        });
        page.add(notifGroup);

        const notifSwitchRow = new Adw.SwitchRow({
            title: 'Pemberitahuan Waktu Sholat',
            subtitle: 'Tampilkan notifikasi desktop sebelum dan tepat saat adzan tiba.',
            active: settings.get_boolean('notif-enabled'),
        });
        settings.bind('notif-enabled', notifSwitchRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        notifGroup.add(notifSwitchRow);

        const preMinutesValues = [0, 5, 10, 15, 20, 30];
        let initPreMinutesIdx = preMinutesValues.indexOf(settings.get_int('notif-pre-minutes'));
        if (initPreMinutesIdx === -1) initPreMinutesIdx = 2;
        const preMinutesRow = new Adw.ComboRow({
            title: 'Pengingat Sebelum Adzan',
            subtitle: 'Berapa menit sebelum waktu sholat notifikasi pertama muncul.',
            model: new Gtk.StringList({
                strings: [
                    'Nonaktif',
                    '5 menit sebelum',
                    '10 menit sebelum',
                    '15 menit sebelum',
                    '20 menit sebelum',
                    '30 menit sebelum',
                ],
            }),
            selected: initPreMinutesIdx,
        });
        preMinutesRow.connect('notify::selected', () => {
            settings.set_int('notif-pre-minutes', preMinutesValues[preMinutesRow.selected] ?? 10);
        });
        notifGroup.add(preMinutesRow);

        const snoozeValues = [5, 10, 15, 30, 45, 60];
        let initSnoozeIdx = snoozeValues.indexOf(settings.get_int('notif-snooze-minutes'));
        if (initSnoozeIdx === -1) initSnoozeIdx = 3;
        const snoozeRow = new Adw.ComboRow({
            title: 'Durasi Tunda Pengingat',
            subtitle: 'Lama pengingat dijeda saat tombol Tunda di menu cepat ditekan.',
            model: new Gtk.StringList({
                strings: [
                    '5 menit',
                    '10 menit',
                    '15 menit',
                    '30 menit',
                    '45 menit',
                    '60 menit',
                ],
            }),
            selected: initSnoozeIdx,
        });
        snoozeRow.connect('notify::selected', () => {
            settings.set_int('notif-snooze-minutes', snoozeValues[snoozeRow.selected] ?? 30);
        });
        notifGroup.add(snoozeRow);

        const chimeSwitchRow = new Adw.SwitchRow({
            title: 'Bunyi Pengingat',
            subtitle: 'Putar suara bersamaan dengan notifikasi waktu sholat.',
            active: settings.get_boolean('chime-enabled'),
        });
        settings.bind('chime-enabled', chimeSwitchRow, 'active', Gio.SettingsBindFlags.DEFAULT);

        const testChimeBtn = new Gtk.Button({
            label: 'Tes',
            valign: Gtk.Align.CENTER,
        });
        testChimeBtn.connect('clicked', () => {
            try {
                if (previewMedia) {
                    previewMedia.clear();
                    previewMedia = null;
                }
                const customPath = settings.get_string('adhan-file').trim();
                const soundFile = customPath && GLib.file_test(customPath, GLib.FileTest.EXISTS)
                    ? Gio.File.new_for_path(customPath)
                    : this.dir.get_child('assets').get_child('chime.wav');
                if (soundFile.query_exists(null)) {
                    previewMedia = Gtk.MediaFile.new_for_file(soundFile);
                    previewMedia.play();
                }
            } catch (e) {
                // Ignore preview errors gracefully
            }
        });
        chimeSwitchRow.add_suffix(testChimeBtn);
        notifGroup.add(chimeSwitchRow);

        const adhanRow = new Adw.ActionRow({
            title: 'Suara Adhan Kustom',
            subtitle: settings.get_string('adhan-file') || 'Memakai chime bawaan ekstensi',
        });
        const adhanSuffix = new Gtk.Box({
            orientation: Gtk.Orientation.HORIZONTAL,
            spacing: 6,
            valign: Gtk.Align.CENTER,
        });

        const pickAdhanBtn = new Gtk.Button({
            label: 'Pilih…',
            valign: Gtk.Align.CENTER,
        });
        pickAdhanBtn.connect('clicked', () => {
            const dialog = new Gtk.FileDialog({
                title: 'Pilih berkas suara adhan',
                accept_label: 'Pilih',
                modal: true,
            });
            dialog.open(window, cancellable, (dlg, res) => {
                try {
                    const file = dlg.open_finish(res);
                    const path = file ? file.get_path() : null;
                    if (path) {
                        settings.set_string('adhan-file', path);
                        adhanRow.subtitle = path;
                    }
                } catch (e) {
                    // Dialog dibatalkan atau berkas tidak bisa dibaca.
                }
            });
        });

        const clearAdhanBtn = new Gtk.Button({
            label: 'Hapus',
            valign: Gtk.Align.CENTER,
        });
        clearAdhanBtn.connect('clicked', () => {
            settings.set_string('adhan-file', '');
            adhanRow.subtitle = 'Memakai chime bawaan ekstensi';
        });

        adhanSuffix.append(pickAdhanBtn);
        adhanSuffix.append(clearAdhanBtn);
        adhanRow.add_suffix(adhanSuffix);
        notifGroup.add(adhanRow);
    }
}
