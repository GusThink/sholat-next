# Changelog

Semua perubahan penting pada proyek ini didokumentasikan di sini.
Format mengikuti [Keep a Changelog](https://keepachangelog.com/id/1.1.0/) dan
versi mengikuti [Semantic Versioning](https://semver.org/lang/id/).

## [1.3.2] - 2026-12-19

### Ditambahkan

- Mode panel `name-time-30`: nama sholat + jam saja, dengan badge hitung mundur
  yang baru muncul saat sisa waktu ≤30 menit. Baris hitung mundur tetap berada
  di susunan panel agar muncul/hilang tanpa membangun ulang layout, dan irama
  1 detik hanya aktif di jendela 30 menit tersebut.
- Tes regresi untuk ambang 30 menit, visibilitas baris/pill, a11y, dan irama
  timer mode ringkas.

## [1.3.1] - 2026-12-19

### Diperbaiki

- **Tampilan jadwal sholat di GNOME Calendar**: event sholat kini ditulis
  sebagai all-day satu hari dengan jam di judul (mis. `Subuh · 04:51`,
  keterangan Imsak tetap di deskripsi), karena GNOME Calendar 51 selalu
  menampilkan rentang "mulai – selesai" untuk event ber-tanggal-waktu termasuk
  zero-duration (`04:51 – 04:51`) dan dialog impor menampilkan Starts/Ends yang
  sama. Ekspor `.ics` dan sinkronisasi ECal sama-sama memakai format baru;
  sinkronisasi menimpa event `@sholat-next` lama dengan UID yang sama.

## [1.3.0] - 2026-12-19

### Ditambahkan

- Ukuran font panel `panel-font-scale` (85–130%); lingkaran progres ikut menyesuaikan.
- Opasitas isi panel `panel-opacity` (50–100%) agar widget bisa menyatu dengan latar.
- Warna aksen panel (lingkaran progres, pill, dan kilau) mengikuti
  `org.gnome.desktop.interface accent-color` pada GNOME 47+, dengan fallback biru.
- Ikon kecil tunda pengingat di dalam kartu jadwal (menggantikan baris pintasan
  di bawah kartu); status tunda ditampilkan lewat ikon dan label aksesibel.
- Sinkronisasi langsung ke GNOME Calendar lewat Evolution Data Server (ECal)
  dari *Pengaturan → Kalender & Ekspor*: pilih kalender tujuan, timpa/tambah
  jadwal bulan terpilih berdasarkan UID `@sholat-next`, bersihkan sisa jadwal lama
  bulan itu, dan hapus semua acara `@sholat-next` (termasuk hasil impor `.ics`)
  dengan dialog konfirmasi. Pilihan kalender disimpan di `calendar-source-uid`.
- Tes regresi untuk palet aksen, skala font/opasitas, snooze notifikasi,
  event `.ics` zero-duration, dan perencanaan sinkronisasi kalender.

### Notifikasi

- Pengingat sebelum adzan dapat diatur ke nonaktif, 5, 10, 15, 20, atau 30 menit
  (`notif-pre-minutes`) dan teks notifikasi menyebut jumlah menit yang dipakai.
- Durasi tunda pengingat dapat diatur 5–60 menit (`notif-snooze-minutes`);
  ikon tunda di kartu dan item tunda mode klasik memakai nilai tersebut.
- Notifikasi dan suara ditahan saat GNOME dalam mode Jangan Ganggu
  (`org.gnome.desktop.notifications show-banners`); pengingat bisa muncul setelah
  mode dimatikan bila masih dalam jendela waktu.
- Berkas suara adhan kustom dapat dipilih dari halaman Pengaturan
  (`adhan-file`) dan diuji langsung lewat tombol Tes.

### Multi-lokasi

- Simpan hingga 12 lokasi kota/koordinat di `saved-locations`; lokasi yang sama
  diperbarui tanpa diduplikasi.
- Pengelolaan dan pemilihan cepat lokasi tersimpan dilakukan di *Pengaturan →
  Lokasi Tersimpan* (bukan lagi sebagai submenu popover).
- Deteksi perubahan zona waktu: ekstensi mencocokkan zona waktu sistem dengan
  lokasi tersimpan dan beralih otomatis (`auto-switch-timezone`, dapat dimatikan)
  atau mengirim notifikasi bila tombol otomatis dimatikan.
- Panel preferensi baru untuk menyimpan, memakai, dan menghapus lokasi tersimpan.

### Ketahanan data

- Retry otomatis hingga 3 percobaan dengan jeda eksponensial (2 dtk, 4 dtk) untuk
  gangguan jaringan, HTTP 408/425/429, dan 5xx; status 4xx lain tidak diulang.
- Backoff per URL setelah gagal final (15 dtk hingga maks 5 mnt) agar permintaan
  tidak dibanjiri ulang setiap tick.
- Fallback jadwal: bila MyQuran gagal untuk kota Indonesia, ekstensi mencoba
  Aladhan (metode 20 / Kemenag) memakai koordinat cache atau nama kota, lalu
  menyimpannya ke cache harian dan Hijriah yang sama.
- Indikator **Mode offline** dan tombol **Coba Lagi** di popover saat data
  tersimpan dipakai karena jaringan gagal.
- Cuaca cache berumur 6–24 jam tetap ditampilkan dengan penanda "tersimpan" bila
  penyegaran gagal.

### Kalender lanjutan

- **Imsak** ikut tersimpan di cache harian (MyQuran/Aladhan) dan tampil di detail
  kalender serta daftar lengkap; cache lama memakai `month.json` atau fallback
  `subuh - 10 menit`.
- **Penanda hari penting**: Idul Fitri (1 Syawal), Idul Adha (10 Dzulhijjah), dan
  Tarawih sepanjang Ramadhan tampil sebagai titik warna di grid kalender, label
  pada detail tanggal, legenda baru, dan bagian dari nama aksesibel tanggal.
- **Ekspor .ics**: halaman Pengaturan → *Kalender & Ekspor* dapat mengekspor
  jadwal sholat bulanan (termasuk keterangan Imsak dan label Jumat) beserta event
  all-day Idul Fitri/Adha/Tarawih ke berkas `.ics` dengan folding 75 oktet.
  Event sholat ditulis zero-duration (`DTSTART` tanpa `DURATION`/`DTEND`) agar
  tampil sebagai penanda waktu, bukan strip rentang di GNOME Calendar.
- **Buka di GNOME Calendar**: menyimpan berkas ke
  `~/.local/share/sholat-next/exports/` lalu membukanya lewat aplikasi kalender
  default (`text/calendar`) untuk diimpor.
- **Sinkronisasi & hapus langsung** ke GNOME Calendar (ECal/EDS) untuk menimpa
  jadwal lama dengan jadwal terbaru atau menghapus semua acara `@sholat-next`
  tanpa perlu impor ulang manual.
- Tes regresi untuk parser MyQuran/Aladhan, koreksi waktu, penanda hari penting,
  pembuat iCalendar, dan perencanaan sinkronisasi.

### Diubah

- Navigasi carousel (panah dan titik) kini berada di posisi yang sama, yaitu
  atas-tengah, pada ketiga kartu melalui `_createCardNavBar`; tombol switch
  "Kalender"/"Jadwal Sholat" yang redundan dihapus dan tombol gear tetap di
  kanan atas. Footer kartu jadwal hanya memuat informasi Hijriah/fase bulan.
- Pintasan **Kalender**, **Lokasi**, dan submenu **Lokasi Tersimpan** dihapus dari
  popover (mode Nusa maupun klasik); semuanya diatur lewat halaman Pengaturan.
  Mode klasik tetap menyediakan item tunda pengingat di menu.

## [1.2.0] - 2026-12-18

### Ditambahkan

- Opsi hemat daya di panel: sembunyikan detik (`HH:MM`), matikan animasi kilau pill,
  dan pilih laju kilau 24 fps atau 30 fps.
- Mode panel atas `panel-mode`: `full`, `name-time` (nama sholat + jam), atau
  `ring-countdown` (lingkaran progres + hitung mundur).
- Pengaturan baru `panel-show-seconds`, `panel-pill-glow`, dan `panel-glow-fps`
  beserta kontrolnya di halaman preferensi.
- Tes regresi untuk format panel tanpa detik serta laju kilau dan mode nonaktifnya.
- Tes regresi untuk susunan panel `full`/`name-time`/`ring-countdown` dan irama
  timer mode ringkas.

### Aksesibilitas

- Label pembaca layar (Orca) untuk panel atas, tombol ikon kartu, titik carousel,
  sel kalender, dan tombol navigasi bulan.
- Navigasi keyboard grid kalender: panah kiri/kanan (satu hari, mengikuti arah RTL),
  panah atas/bawah (satu minggu), dan `Home` untuk kembali ke hari ini.
- Penanda fokus keyboard yang terlihat pada seluruh tombol kartu dan kalender.
- Dukungan kontras tinggi sistem (`org.gnome.desktop.a11y.interface high-contrast`):
  latar kartu hitam, teks putih penuh, border panel lebih tegas.
- Menghormati pengaturan "Aktifkan animasi": kilau pill, denyut, kompas, dan
  transisi panel/carousel berhenti saat animasi sistem dimatikan.

### Diperbaiki

- Header hari Sabtu pada grid kalender tidak lagi menampilkan singkatan Jumat.

## [1.1.0] - 2026-12-18

### Ditambahkan

- Pill hitung mundur di panel atas yang selalu tampil tipis dan redup, dengan kilau
  cahaya berjalan mengitari border sebagai penanda panel tetap hidup.
- Mode urgent 10 menit: border pill menguat dan berdenyut biru, label hitung mundur
  memakai warna/bobot khusus, dan titik lingkaran progres ikut berdenyut.
- Cuaca lokal di kartu utama: BMKG untuk wilayah Indonesia (termasuk pemilihan
  kecamatan/kelurahan ADM4) dengan fallback Open-Meteo untuk luar negeri/koordinat.
- Pengaturan baru `weather-enabled`, `bmkg-adm4`, dan `bmkg-area-label`.
- Tes regresi `tests/prayer-rollover.cjs` (pergantian hari, notifikasi, cache,
  restart timer, pill/kilau, animasi saat tidak tampil) dan `tests/modules.cjs`
  untuk modul murni.
- Skrip `scripts/check.sh` dan `scripts/build-zip.sh`, serta pipeline CI GitHub Actions.
- Dokumentasi arsitektur di `docs/ARCHITECTURE.md`.

### Diubah

- Hitung mundur panel dan kartu memakai format penuh `HH:MM:SS` agar tidak terbaca
  sebagai jam.
- Kilau pill bergerak mengitari border searah jarum jam (bukan sapuan kiri-kanan),
  dengan ekor memudar dan kepala paling terang; ~8 detik/putaran (normal) dan
  ~5,3 detik/putaran (urgent).
- Logika murni dipisahkan dari `extension.js` ke `extension/lib/` (i18n, waktu,
  kiblat, cuaca, Hijriah) agar dapat diuji terpisah.
- Deskripsi metadata menyebut dukungan cuaca lokal BMKG/Open-Meteo.

### Diperbaiki

- Timer 1 detik dari `_update()` tidak lagi tertimpa jadwal 30 detik saat startup,
  sehingga detikan panel langsung berjalan setelah login.
- Hitung mundur tidak macet bila sumber waktu tersendat: nilai tampilan tetap maju
  satu detik per tick dan kembali sinkron saat sumber pulih.
- Kebocoran resource dicegah: timer, signal, dan sesi HTTP dilepas saat destroy;
  animasi berhenti saat actor tidak `mapped` (layar terkunci/blank).

### Kinerja

- Cache konfigurasi dan jadwal harian di memori, guard pembaruan teks/gaya/visibilitas,
  pemeriksaan notifikasi hanya di jendela relevan, dan pembersihan signal allocation.
- Overhead ekstensi terukur ~3 poin persen satu core pada penggunaan normal.

## [1.0.0] - 2026-11-22

Rilis awal: jadwal sholat harian, hitung mundur panel, kalender Hijriah/Masehi dengan
penanda puasa, kompas kiblat, audio chime, multi-bahasa (ID/EN/AR), dan tema gelap/terang.
