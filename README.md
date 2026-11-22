# Sholat Next 🕌

Ekstensi GNOME Shell modern dan ringkas untuk menampilkan jadwal sholat, hitung mundur dinamis di panel atas, kalender Hijriah & Masehi terpadu, penanda puasa sunnah/wajib, serta kompas arah kiblat.

![GNOME Shell](https://img.shields.io/badge/GNOME-45%20%7C%2046%20%7C%2047%20%7C%2048%20%7C%2049%20%7C%2050%20%7C%2051-blue)
![License](https://img.shields.io/badge/license-GPLv3-green)

---

## ✨ Fitur Utama

1. **Widget Panel Atas (Top Bar):**
   * Lingkaran progres (*Circular Progress Ring*) yang terisi seiring waktu menuju sholat berikutnya.
   * Penekanan visual otomatis (*highlight pill*) dan hitung mundur detik real-time saat **10 menit menjelang adzan**.
   * Rotasi otomatis setiap 10 detik untuk menampilkan tanggal Masehi & Hijriah (dapat diaktifkan/nonaktifkan di Pengaturan).
2. **Kartu Utama (Nusa Card & Mode Klasik):**
   * Busur lintasan matahari/bulan beserta posisi waktu Subuh, Terbit, Dzuhur (otomatis menjadi **Jumat** di hari Jumat), Ashar, Maghrib, dan Isya, plus info waktu Dhuha.
   * Tanggal Masehi, tanggal Hijriah, dan fase bulan visual.
   * Mendukung **Tema Gelap (Dark)**, **Tema Terang (Light)**, dan **Ikuti Sistem (Auto)**.
3. **Kompas Arah Kiblat:**
   * Mini kompas interaktif di header kartu utama yang terhubung ke kartu **Kompas Arah Kiblat** lengkap dengan dial 360°, arah azimut, jarak ke Ka'bah, dan koordinat lokasi.
4. **Kalender Hijriah & Masehi 2-Kolom:**
   * Detail jadwal sholat harian untuk tanggal yang dipilih di kalender.
   * Penanda warna untuk Puasa Senin-Kamis, Ayyamul Bidh, dan Puasa Khusus (Ramadhan, Asyura, Arafah, dll).
5. **Pengingat & Audio Chime Lembut:**
   * Notifikasi desktop 10 menit sebelum dan tepat saat waktu sholat masuk disertai nada *chime* lembut bawaan (`assets/chime.wav`).
6. **Multi-Negara & Multi-Bahasa:**
   * Mendukung pencarian kota Indonesia (MyQuran API), kota internasional & koordinat Latitude/Longitude (Aladhan API + OpenStreetMap Nominatim), serta pilihan mazhab Ashar (Standar & Hanafi).
   * Tersedia dalam **Bahasa Indonesia**, **English (US)**, dan **العربية (RTL)** — direkomendasikan memasang font **Tajawal** untuk tampilan Arab terbaik.

---

## 🚀 Cara Pemasangan

### Melalui GNOME Extensions (Direkomendasikan)
Setelah terbit, cukup pasang langsung dari halaman **Sholat Next** di [extensions.gnome.org](https://extensions.gnome.org/) atau melalui aplikasi **Extension Manager** tanpa dependensi eksternal tambahan (Pure GJS + Libsoup 3 + GTK4/Adwaita).

### Pemasangan Manual dari Paket `.shell-extension.zip`
```bash
cd extension
gnome-extensions pack --extra-source=assets --extra-source=LICENSE --force --out-dir=.. .
gnome-extensions install --force ../sholat-next@aazeed.github.com.shell-extension.zip
```
Lalu aktifkan melalui aplikasi **Extensions / Extension Manager** atau:
```bash
gnome-extensions enable sholat-next@aazeed.github.com
```
*(Pengguna Wayland disarankan logout lalu login kembali jika perubahan modul baru dipasang; pengguna X11 dapat menekan `Alt + F2`, ketik `r`, lalu `Enter`.)*

---

## ⚙️ Pengaturan & Privasi Jaringan

Klik ikon **Gear (⚙️)** langsung di sudut kanan atas kartu jadwal sholat, kalender, atau kompas kiblat untuk mengatur lokasi, koordinat, metode hisab, mazhab, bahasa, tema, koreksi waktu, dan suara *chime*.

Ekstensi hanya menghubungi layanan API publik berikut untuk mengambil data jadwal sholat, kalender Hijriah, dan koordinat kiblat secara lokal (tanpa pelacakan atau pengumpulan data pengguna):
* `api.myquran.com`
* `api.aladhan.com`
* `nominatim.openstreetmap.org`

---

## 📄 Lisensi

Didistribusikan di bawah Lisensi [GPLv3](LICENSE).
