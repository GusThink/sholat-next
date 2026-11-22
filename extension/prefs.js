import Adw from 'gi://Adw?version=1';
import Gtk from 'gi://Gtk?version=4.0';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

function deleteRecursive(file) {
    try {
        const type = file.query_file_type(Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, null);
        if (type === Gio.FileType.DIRECTORY) {
            const enumerator = file.enumerate_children(
                'standard::name,standard::type',
                Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS,
                null
            );
            let info;
            while ((info = enumerator.next_file(null)) !== null) {
                deleteRecursive(file.get_child(info.get_name()));
            }
            enumerator.close(null);
        }
        file.delete(null);
    } catch (e) {
        // Ignore missing files
    }
}

function clearScheduleCache() {
    const cachePath = GLib.build_filenamev([GLib.get_user_cache_dir(), 'sholat']);
    const dir = Gio.File.new_for_path(cachePath);
    if (!dir.query_exists(null)) return;

    try {
        const enumerator = dir.enumerate_children(
            'standard::name,standard::type',
            Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS,
            null
        );
        let info;
        while ((info = enumerator.next_file(null)) !== null) {
            const name = info.get_name();
            if (name === 'notified') continue;
            deleteRecursive(dir.get_child(name));
        }
        enumerator.close(null);
    } catch (e) {
        // Ignore cleanup errors
    }
}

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
        settings.bind('panel-date-rotation', panelDateRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        styleGroup.add(panelDateRow);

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
                clearScheduleCache();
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
            clearScheduleCache();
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
                clearScheduleCache();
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

            saudiCityRow.set_visible(isSaudi);
            customCityRow.set_visible(isCoords || isOtherCity || isSaudi);
            customCountryRow.set_visible(!isCoords && currentPreset.code === 'OTHER');

            latRow.set_visible(isCoords);
            lonRow.set_visible(isCoords);
            applyCoordBtnRow.set_visible(isCoords);
        };

        locationModeRow.connect('notify::selected', () => {
            const newMode = locationModeMap[locationModeRow.selected] || 'city';
            clearScheduleCache();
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
            const selected = countryPresets[countryRow.selected];
            clearScheduleCache();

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
            clearScheduleCache();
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
            clearScheduleCache();
            if (country) settings.set_string('country-name', country);
            if (city) settings.set_string('city-name', city);
            currentCityRow.set_subtitle(formatLocationSubtitle());
        };
        customCityRow.connect('apply', applyCustomLocation);
        customCityRow.connect('entry-activated', applyCustomLocation);
        customCountryRow.connect('apply', applyCustomLocation);
        customCountryRow.connect('entry-activated', applyCustomLocation);

        updateVisibility();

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
                                clearScheduleCache();
                                settings.set_string('country', 'ID');
                                settings.set_string('country-name', 'Indonesia');
                                settings.set_string('city-id', String(c.id));
                                settings.set_string('city-name', c.lokasi);

                                currentCityRow.set_subtitle(formatLocationSubtitle());
                                searchResultsGroup.set_visible(false);
                                clearSearchResults();
                                indoSearchRow.set_text('');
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
        });
        page.add(notifGroup);

        const notifSwitchRow = new Adw.SwitchRow({
            title: 'Pemberitahuan Waktu Sholat',
            subtitle: 'Tampilkan notifikasi desktop 10 menit sebelum dan tepat saat adzan tiba.',
            active: settings.get_boolean('notif-enabled'),
        });
        settings.bind('notif-enabled', notifSwitchRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        notifGroup.add(notifSwitchRow);

        const chimeSwitchRow = new Adw.SwitchRow({
            title: 'Bunyi Chime Lembut',
            subtitle: 'Putar nada chime lembut bersamaan dengan notifikasi waktu sholat.',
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
                const chimeFile = this.dir.get_child('assets').get_child('chime.wav');
                if (chimeFile.query_exists(null)) {
                    previewMedia = Gtk.MediaFile.new_for_file(chimeFile);
                    previewMedia.play();
                }
            } catch (e) {
                // Ignore preview errors gracefully
            }
        });
        chimeSwitchRow.add_suffix(testChimeBtn);
        notifGroup.add(chimeSwitchRow);
    }
}
