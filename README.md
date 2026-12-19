# Sholat Next 🕌

Ekstensi GNOME Shell modern dan ringkas untuk menampilkan jadwal sholat, hitung mundur dinamis di panel atas, kalender Hijriah & Masehi terpadu, penanda puasa sunnah/wajib, serta kompas arah kiblat.

![GNOME Shell](https://img.shields.io/badge/GNOME-45%20%7C%2046%20%7C%2047%20%7C%2048%20%7C%2049%20%7C%2050%20%7C%2051-blue)
![License](https://img.shields.io/badge/license-GPLv3-green)

---

## ✨ Fitur Utama

1. **Widget Panel Atas (Top Bar):**
   * Lingkaran progres (*Circular Progress Ring*) yang terisi seiring waktu menuju sholat berikutnya.
   * Tanpa bullet pemisah: hitung mundur tampil penuh `HH:MM:SS` (selaras dengan kartu) agar tidak terbaca sebagai jam.
   * Hitung mundur selalu diberi border *pill* tipis & redup sebagai pemisah antara jam sholat dan hitung mundur, dengan kilau cahaya biru-putih yang meluncur mengitari border sebagai penanda visual panel terus hidup; saat **10 menit menjelang adzan** border *pill* menguat, kilau lebih tegas, dan berdenyut biru terang, serta titik di lingkaran progres ikut berdenyut.
   * Rotasi otomatis setiap 10 detik untuk menampilkan tanggal Masehi & Hijriah (dapat diaktifkan/nonaktifkan di Pengaturan).
2. **Kartu Utama (Nusa Card & Mode Klasik):**
   * Busur lintasan matahari/bulan beserta posisi waktu Subuh, Terbit, Dzuhur (otomatis menjadi **Jumat** di hari Jumat), Ashar, Maghrib, dan Isya, plus info waktu Dhuha.
   * Tanggal Masehi, tanggal Hijriah, dan fase bulan visual.
   * Mendukung **Tema Gelap (Dark)**, **Tema Terang (Light)**, dan **Ikuti Sistem (Auto)**.
3. **Kompas Arah Kiblat:**
   * Mini kompas interaktif di header kartu utama yang terhubung ke kartu **Kompas Arah Kiblat** lengkap dengan dial 360°, arah azimut, jarak ke Ka'bah, dan koordinat lokasi.
4. **Kalender Hijriah & Masehi 2-Kolom:**
   * Detail jadwal sholat harian (termasuk **Imsak**) untuk tanggal yang dipilih di kalender.
   * Penanda warna untuk Puasa Senin-Kamis, Ayyamul Bidh, Puasa Khusus (Ramadhan, Asyura, Arafah, dll), serta hari penting **Idul Fitri**, **Idul Adha**, dan **Tarawih**.
   * Ekspor jadwal bulanan dan hari penting ke **`.ics`** dari Pengaturan, atau **sinkronkan/hapus langsung** di GNOME Calendar tanpa impor ulang.
5. **Pengingat & Audio Chime Lembut:**
   * Notifikasi desktop sebelum (dapat diatur 5–30 menit atau nonaktif) dan tepat saat waktu sholat masuk, disertai suara pengingat yang bisa diganti dengan berkas adhan kustom.
   * Notifikasi dan suara otomatis ditahan saat GNOME dalam mode Jangan Ganggu, serta bisa ditunda sementara lewat ikon kecil di kartu jadwal (atau item tunda di mode klasik).
6. **Cuaca Lokal Otomatis:**
   * Menampilkan ringkasan suhu, kondisi cuaca, dan kelembapan daerah pengguna di kartu utama bersumber dari **BMKG** (untuk kota Indonesia) dengan fallback **Open-Meteo** (untuk luar negeri/koordinat).
7. **Multi-Negara & Multi-Bahasa:**
   * Mendukung pencarian kota Indonesia (MyQuran API), kota internasional & koordinat Latitude/Longitude (Aladhan API + OpenStreetMap Nominatim), serta pilihan mazhab Ashar (Standar & Hanafi).
   * **Lokasi tersimpan**: simpan beberapa kota/koordinat dan beralih cepat dari *Pengaturan → Lokasi Tersimpan*; ekstensi mendeteksi perubahan zona waktu dan dapat beralih otomatis ke lokasi yang cocok.
   * Tersedia dalam **Bahasa Indonesia**, **English (US)**, dan **العربية (RTL)** — direkomendasikan memasang font **Tajawal** untuk tampilan Arab terbaik.

---

## 🚀 Cara Pemasangan

### Melalui GNOME Extensions (Direkomendasikan)
Setelah terbit, cukup pasang langsung dari halaman **Sholat Next** di [extensions.gnome.org](https://extensions.gnome.org/) atau melalui aplikasi **Extension Manager** tanpa dependensi eksternal tambahan (Pure GJS + Libsoup 3 + GTK4/Adwaita).

### Pemasangan Manual dari Paket `.shell-extension.zip`
```bash
./scripts/build-zip.sh
gnome-extensions install --force sholat-next@aazeed.github.com.shell-extension.zip
```
Alternatif tanpa skrip:
```bash
cd extension
gnome-extensions pack --extra-source=assets --extra-source=lib --extra-source=LICENSE --force --out-dir=.. .
gnome-extensions install --force ../sholat-next@aazeed.github.com.shell-extension.zip
```
Lalu aktifkan melalui aplikasi **Extensions / Extension Manager** atau:
```bash
gnome-extensions enable sholat-next@aazeed.github.com
```
*(Pengguna Wayland disarankan logout lalu login kembali jika perubahan modul baru dipasang; pengguna X11 dapat menekan `Alt + F2`, ketik `r`, lalu `Enter`.)*

---

## 🛠️ Pengembangan

```bash
./scripts/check.sh      # sintaks ESM, skema GSettings, tes regresi, whitespace
./scripts/build-zip.sh  # paket rilis + checksum SHA-256
```

Struktur berkas dan alur data dijelaskan di [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md);
riwayat perubahan ada di [CHANGELOG.md](CHANGELOG.md). Pipeline CI
(`.github/workflows/ci.yml`) menjalankan pemeriksaan yang sama pada setiap push/PR.

---

## ⚙️ Pengaturan & Privasi Jaringan

Klik ikon **Gear (⚙️)** langsung di sudut kanan atas kartu jadwal sholat, kalender, atau kompas kiblat untuk mengatur lokasi, koordinat, metode hisab, mazhab, bahasa, tema, koreksi waktu, dan suara *chime*.

Untuk perangkat hemat daya, halaman Pengaturan juga menyediakan opsi menyembunyikan detik di panel (`HH:MM`), mematikan animasi kilau pill, dan memilih laju kilau 24 fps atau 30 fps. Mode panel atas dapat diringkas menjadi **nama sholat + jam**, **nama + jam dengan hitung mundur hanya pada 30 menit terakhir**, atau **lingkaran progres + hitung mundur**.

### Aksesibilitas

- **Pembaca layar (Orca):** panel atas mengumumkan nama sholat, jam, dan sisa waktu; tombol ikon (kiblat, cuaca, kalender, pengaturan) serta sel kalender memiliki label lengkap. Sel kalender menyebut nama hari, tanggal, bulan, dan tahun.
- **Keyboard:** gunakan `Tab` untuk berpindah kontrol. Di grid kalender, panah kiri/kanan berpindah satu hari (mengikuti arah bahasa), panah atas/bawah satu minggu, dan `Home` kembali ke hari ini. Fokus keyboard ditandai cincin biru yang terlihat.
- **Kontras tinggi:** bila mode kontras tinggi GNOME aktif, kartu memakai latar hitam dengan teks putih penuh dan border panel yang lebih tegas.
- **Kurangi gerak:** mematikan *Settings → Accessibility → Seeing → Enable Animations* menghentikan kilau pill, denyut, animasi kompas, dan transisi panel/carousel.

### Kustomisasi panel

- **Ukuran font** dan **opasitas** panel dapat diatur dari halaman Pengaturan; lingkaran progres ikut membesar/mengecil bersama teks.
- **Warna aksen** mengikuti warna aksen GNOME (mis. biru, ungu, hijau) untuk lingkaran progres, pill, dan kilau.
- **Navigasi kartu** (panah `‹ ›` dan titik) selalu berada di atas-tengah pada ketiga kartu; tombol gear di kanan atas membuka Pengaturan. Ikon kecil tunda pengingat ada di dalam kartu jadwal, sedangkan kalender dan lokasi diatur lewat halaman Pengaturan. Mode klasik hanya menyisakan item tunda di menu.
- **Notifikasi**: pengingat sebelum adzan bisa 5–30 menit (atau nonaktif), durasi tunda 5–60 menit, dan suara adhan kustom dapat dipilih serta diuji dari Pengaturan. Notifikasi dan suara otomatis ditahan saat mode Jangan Ganggu aktif.

### Lokasi tersimpan

- **Simpan beberapa lokasi** (kota atau koordinat) dari *Pengaturan → Lokasi Tersimpan*; daftar dibatasi 12 entri dan lokasi yang sama tidak diduplikasi.
- **Pemilih cepat** ada di *Pengaturan → Lokasi Tersimpan*: lokasi aktif ditandai `●`, dan setiap baris menyediakan tombol **Pakai** serta tombol hapus. Submenu lokasi di popover dihapus agar antarmuka kartu tetap ringkas.
- **Deteksi zona waktu**: setiap lokasi menyimpan zona waktu saat disimpan. Bila zona waktu sistem berubah (misalnya saat bepergian), ekstensi beralih otomatis ke lokasi tersimpan yang cocok. Matikan *Ikuti Perubahan Zona Waktu* bila lebih suka diberi notifikasi saja.

### Ketahanan data

- **Retry & backoff**: permintaan yang gagal karena jaringan/5xx/429 diulang hingga 3 kali dengan jeda 2 dan 4 detik; setelah gagal final URL ditahan 15 detik hingga 5 menit agar tidak spam.
- **Fallback jadwal**: bila MyQuran gagal, kota Indonesia otomatis memakai Aladhan dengan metode Kemenag (20), memakai koordinat cache atau nama kota.
- **Indikator offline**: saat memakai data tersimpan karena jaringan gagal, popover menampilkan *Mode offline — memakai data tersimpan* beserta tombol **Coba Lagi**.
- **Cuaca cache**: data cuaca berumur 6–24 jam tetap ditampilkan dengan label *tersimpan* selama penyegaran gagal.

### Kalender lanjutan

- **Imsak** tampil di detail tanggal kalender dan ringkasan harian; nilai diambil dari cache jadwal dengan fallback `subuh - 10 menit`.
- **Hari penting**: Idul Fitri, Idul Adha, dan Tarawih (sepanjang Ramadhan) ditandai titik warna terpisah di grid, badge pada detail tanggal, serta legenda.
- **Ekspor `.ics`**: buka *Pengaturan → Kalender & Ekspor*, pilih bulan dan tahun, lalu **Ekspor…** untuk menyimpan berkas, atau **Buka** untuk mengimpor lewat aplikasi kalender default (GNOME Calendar). Berkas sementara disimpan di `~/.local/share/sholat-next/exports/`. Event sholat ditulis sebagai event all-day satu hari dengan jam di judul (mis. `Subuh · 04:51`) sehingga GNOME Calendar tidak menampilkan rentang waktu ganda seperti `04:51 – 04:51`; keterangan Imsak tetap ada di deskripsi.
- **Sinkronkan ke GNOME Calendar**: pilih **Kalender Tujuan**, lalu klik **Sinkronkan** untuk menimpa/menambah jadwal bulan terpilih langsung lewat Evolution Data Server (UID stabil `@sholat-next`) dan menghapus sisa jadwal lama pada bulan itu. Tombol **Hapus…** menghapus semua acara ber-UID `@sholat-next` di kalender tujuan (termasuk hasil impor `.ics` sebelumnya) setelah konfirmasi.

Ekstensi hanya menghubungi layanan API publik berikut untuk mengambil data jadwal sholat, kalender Hijriah, koordinat kiblat, dan cuaca lokal (tanpa pelacakan atau pengumpulan data pengguna):
* `api.myquran.com`
* `api.aladhan.com`
* `nominatim.openstreetmap.org`
* `api.bmkg.go.id` & `wilayah.id`
* `api.open-meteo.com`

---

## 📄 Lisensi

Didistribusikan di bawah Lisensi [GPLv3](LICENSE).
