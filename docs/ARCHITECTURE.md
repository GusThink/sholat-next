# Arsitektur Sholat Next

Dokumen singkat ini menjelaskan pembagian berkas dan alur data ekstensi agar
perubahan berikutnya tidak menambah beban pada `extension.js`.

## Struktur

```
extension/
├── extension.js        # Entry point GNOME Shell: SholatNextButton + lifecycle
├── prefs.js            # Halaman preferensi GTK4/Adwaita
├── stylesheet.css      # Gaya panel, kartu, kalender, dan pill
├── metadata.json       # Metadata ekstensi (UUID, shell-version)
├── lib/
│   ├── i18n.js         # I18N, nama bulan Hijriah/Masehi, nama hari, getLocale()
│   ├── time.js         # formatCountdownClock(), toMinutes(), adjustTime()
│   ├── schedule.js     # Sumber cache jadwal, parser MyQuran/Aladhan, koreksi waktu
│   ├── ics.js          # Pembuat iCalendar (.ics) & VEVENT jadwal sholat/hari penting
│   ├── calendar-sync.js# Perencanaan sinkronisasi/hapus UID @sholat-next
│   ├── qibla.js        # calculateQibla(), calculateDistanceKm(), validasi koordinat
│   ├── weather.js      # Pemetaan BMKG/Open-Meteo, pencocokan wilayah, ringkasan
│   ├── hijri.js        # Konversi Hijriah, penanda puasa, hari penting Islam
│   ├── keynav.js       # Perpindahan tanggal kalender (termasuk RTL)
│   ├── accent.js       # Palet aksen GNOME -> RGB/hex untuk ring dan pill
│   ├── locations.js    # Lokasi tersimpan, dedupe, patch config, zona waktu
│   └── net.js          # Status retry, jeda eksponensial, backoff per URL
├── schemas/            # Skema GSettings
└── assets/             # chime.wav
```

`extension/lib/` hanya berisi fungsi murni tanpa impor `gi://` atau GLib. Modul
tersebut bisa dijalankan di Node.js untuk pengujian. Metode di `SholatNextButton`
yang memakai fungsi-fungsi itu dipertahankan sebagai pembungkus tipis, sehingga
pemanggilan internal dan tes lama tidak berubah.

## Alur data

1. **Pengaturan** dibaca dari GSettings lalu digabung dengan berkas konfigurasi
   `~/.config/sholat/config` (kompatibilitas CLI). Hasilnya disimpan di
   `_configCache` sampai ada perubahan setting.
2. **Jadwal** diambil dari cache disk `~/.cache/sholat` (`today-*.json`,
   `month.json`, `hijri-*.json`). Cache harian di memori (`_todayScheduleCache`)
   menghindari pembacaan berkas berulang pada setiap tick.
3. **`_tick()`** dijalankan tiap 1 detik saat hitung mundur aktif, atau tiap
   10/30 detik saat menampilkan tanggal. Fungsi ini menghitung sholat berikutnya,
   memperbarui panel, kartu yang terbuka, dan notifikasi.
4. **Render panel** mengikuti `panel-mode` (`full`, `name-time`, `name-time-30`,
   `ring-countdown`) dan memakai guard: teks, kelas gaya, visibilitas, serta arah
   RTL hanya diubah bila nilainya berbeda. `name-time-30` hanya menampilkan baris
   hitung mundur saat sisa waktu ≤30 menit; barisnya tetap ada di susunan agar
   muncul tanpa membangun ulang layout.
5. **Animasi** (kilau pill, denyut, kompas, matahari) berhenti saat actor tidak
   `mapped`, misalnya ketika layar terkunci.
6. **Hemat daya** diatur lewat `panel-show-seconds`, `panel-pill-glow`, dan
   `panel-glow-fps`. Mematikan kilau menghentikan timer 24/30 fps sepenuhnya;
   menyembunyikan detik membuat teks panel berubah sekali per menit.
7. **Aksesibilitas**: nama aksesibel panel diperbarui hanya saat teks berubah dan
   memuat nama sholat + jam + sisa waktu. Tombol ikon, titik carousel, sel kalender,
   dan navigasi bulan memakai `accessible_name`. Grid kalender mendukung panah
   kiri/kanan (RTL dibalik), atas/bawah, dan `Home`; `lib/keynav.js` menyimpan
   logika tanggal murni yang diuji terpisah.
8. **Kontras tinggi** dari `org.gnome.desktop.a11y.interface high-contrast`
   menambahkan kelas `sholat-high-contrast` pada panel dan section menu; CSS
   memaksa latar hitam/teks putih dan Cairo menebalkan ring/pill. Nilai
   `enable-animations=false` mematikan kilau, denyut, kompas, dan transisi.
9. **Kustomisasi panel** memakai `panel-font-scale` (label diberi `font-size` em,
   ring di-`set_size`) dan `panel-opacity` (opacity `_box`). Nilai di-clamp ke
   batas schema dan hanya ditulis ulang saat berubah.
10. **Warna aksen** dibaca dari `org.gnome.desktop.interface accent-color` bila
    tersedia (GNOME 47+); `lib/accent.js` memetakan nama aksen ke RGB untuk ring
    dan pill. Perubahan aksen hanya memicu repaint, bukan rebuild layout.
11. **Navigasi kartu & tunda**: `_createCardNavBar` menempatkan panah/titik
    carousel di atas-tengah (dengan `CardNavLayout` khusus, karena `Clutter.BinLayout`
    selalu memusatkan anak di GNOME 51) dan tombol sisi (gear,
    Hari Ini, ikon tunda) secara konsisten pada ketiga kartu. Ikon tunda dibuat
    `_createSnoozeButton`; snooze disimpan di memori dan `_checkNotifications`
    berhenti lebih awal selama tunda aktif. Durasi tunda mengikuti
    `notif-snooze-minutes`. Pintasan kalender/lokasi dan submenu lokasi di popover
    dihapus; pengelolaannya ada di halaman preferensi. Mode klasik hanya
    menyisakan item tunda di menu.
12. **Notifikasi fleksibel**: `notif-pre-minutes` menggeser jendela pengingat dan
    key flag cache (`<tanggal>-<sholat>-<menit>min`). Mode Jangan Ganggu dibaca dari
    `org.gnome.desktop.notifications show-banners`; selama aktif notifikasi tidak
    dikirim dan flag tidak ditulis, sehingga pengingat bisa muncul setelah DND mati.
    `adhan-file` dipakai `_playChime` bila berkasnya ada, dengan fallback ke
    `assets/chime.wav`.
13. **Lokasi tersimpan** disimpan sebagai JSON di `saved-locations` dan dinormalisasi
    oleh `lib/locations.js` (dedupe id, clamp koordinat, batas 12 entri).
    `_saveCurrentLocation` memperbarui entri yang sama; `_applySavedLocation`
    menulis patch `location-mode`/kota/koordinat sekaligus dengan guard
    `_applyingLocation` agar handler GSettings tidak memicu rebuild berulang.
14. **Deteksi zona waktu** membaca symlink `/etc/localtime` (fallback
    `/etc/timezone`, lalu `Intl.DateTimeFormat().resolvedOptions().timeZone`)
    maksimal sekali per menit di `_update`. Bila ada lokasi tersimpan dengan zona
    waktu yang sama dan bukan lokasi aktif, `auto-switch-timezone` menerapkannya
    lewat `GLib.idle_add`; bila dimatikan, pengguna diberi notifikasi sekali per
    zona waktu. Auto-switch hanya dilakukan bila tepat satu kandidat cocok.
    `timezone` disimpan per lokasi saat disimpan.
15. **Ketahanan jaringan**: `lib/net.js` menyediakan klasifikasi status yang layak
    diulang (`isRetryableStatus`), jeda eksponensial (`retryDelayMs`), dan
    `Backoff` per URL (15 dtk → 30 dtk → … maks 5 mnt, maks 64 entri).
    `_httpGetJson` mengulang hingga 3 percobaan untuk gangguan jaringan/5xx/429,
    tidak mengulang 4xx lain, lalu menahan URL yang gagal final sampai cooldown
    selesai. Timer retry dilacak di `_httpRetryTimers` dan dibersihkan saat destroy.
16. **Fallback dan indikator offline**: bila MyQuran gagal untuk kota Indonesia,
    `_fetchMonthScheduleAsync` mencoba Aladhan `calendarByCity` (atau `calendar`
    dengan koordinat cache) memakai `method=20`; hasilnya memakai format cache
    harian yang sama. Kegagalan final menandai `_networkOffline`, menampilkan
    baris "Mode offline" + tombol **Coba Lagi** di popover, dan membersihkan status
    saat ada permintaan yang sukses. Cuaca cache berumur 6–24 jam tetap ditampilkan
    dengan penanda "tersimpan" selama fetch gagal.
17. **Penanda kalender**: `_getImsakTime` memakai `imsak` dari cache harian, lalu
    `month.json`, lalu fallback `subuh - 10 menit`. Imsak tampil di panel detail
    kalender dan daftar lengkap mode klasik. `getIslamicEvent` di `lib/hijri.js`
    menandai Idul Fitri (1 Syawal), Idul Adha (10 Dzulhijjah), dan Tarawih (bulan
    Ramadhan); grid kalender menggambar satu titik per penanda (puasa dan/atau
    peristiwa) dan label aksesibel ikut menyebut keduanya.
18. **Ekspor .ics**: `lib/schedule.js` menyeragamkan parser MyQuran/Aladhan dan
    `lib/ics.js` membangun VEVENT sholat (Subuh berisi keterangan Imsak, Jumat
    memakai label Jumat) sebagai event all-day satu hari dengan jam di judul
    (`Subuh · 04:35`) karena GNOME Calendar selalu menampilkan rentang
    "mulai – selesai" untuk event ber-tanggal-waktu, termasuk zero-duration
    (`04:51 – 04:51`). Event Idul Fitri/Adha/Tarawih juga all-day, dengan
    folding 75 oktet.
    `buildMonthEvents`/`buildMonthVevents` dipakai bersama oleh ekspor berkas dan
    sinkronisasi ECal. Halaman preferensi menyediakan pilihan bulan/tahun,
    ekspor via `Gtk.FileDialog`, dan tombol buka di aplikasi kalender default
    (`text/calendar`, GNOME Calendar) dari berkas di
    `~/.local/share/sholat-next/exports/`.
19. **Sinkronisasi GNOME Calendar (ECal)**: preferensi memuat `gi://ECal` dan
    `gi://EDataServer` secara dinamis, mendaftar kalender writable (kecuali
    backend `contacts`), dan menyimpan pilihan di `calendar-source-uid`.
    `lib/calendar-sync.js` (`planMonthSync`) memisahkan UID target menjadi
    create/modify/remove berdasarkan awalan bulan; `create_objects_sync`,
    `modify_objects_sync`, dan `remove_object_sync` dijalankan lewat
    `ECal.Client`. Tombol Hapus memakai `findSholatUids` untuk membersihkan semua
    acara berakhiran `@sholat-next` setelah dialog konfirmasi
    `Adw.AlertDialog`. Referensi GObject di-null-kan lalu `System.gc()` dijalankan sinkron
    agar proses preferensi keluar bersih.

## Siklus hidup

- `enable()` membuat satu `SholatNextButton` dan mendaftarkannya ke panel.
- `disable()` memanggil `destroy()`; `_onDestroy()` menghentikan semua timer,
  melepas signal, membatalkan HTTP, dan mengosongkan referensi actor.
- Setiap timer memakai token agar source lama tidak memproses tick setelah
  dijadwalkan ulang.

## Pengujian dan rilis

```bash
./scripts/check.sh      # sintaks ESM, skema, tes regresi, whitespace
./scripts/build-zip.sh  # membuat sholat-next@aazeed.github.com.shell-extension.zip
```

Tes memuat `extension.js` dan `extension/lib/*.js` ke dalam satu konteks `vm`
dengan stub GNOME (`GLib`, `Cairo`, `Clutter`, `St`, `Soup`). Tambahkan stub baru
di `tests/prayer-rollover.cjs` bila logika yang diuji menyentuh API GNOME lain.

## Aturan kontribusi

- Jangan menambah impor `gi://` ke `extension/lib/`.
- Pertahankan `git diff --check` bersih dan jalankan `./scripts/check.sh` sebelum commit.
- Perubahan pada skema GSettings harus disertai penyesuaian `prefs.js`.
- Uji di GNOME Shell Wayland dengan logout/login sebelum merilis ZIP.
