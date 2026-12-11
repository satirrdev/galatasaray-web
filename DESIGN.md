# GALATASA Design Doc

Reading this as: catalog site for English-speaking Android mod seekers, in a Dark Frutiger Aero skeuomorphic style, dial ENERGY 3 / RHYTHM 2 / MOTION 2.

## Intent

GALATASA adalah katalog game MOD Android berbahasa Inggris yang ringan dari data AN1.COM. Pengunjung menelusuri per kategori dan mencari per judul/developer, lalu tombol unduh langsung menuju file APK yang dihosting AN1.

## Goals

- Katalog bisa ditelusuri per kategori dan dicari per judul/developer.
- Halaman detail menyelesaikan unduhan langsung ke APK `files.an1.net` lewat capture dua lompatan AN1 (detail, lalu `file_{id}-dw.html`).
- Data segar dalam batas satu siklus rebuild 6 jam.
- Privasi: tanpa akun, tanpa cookie tracking, tanpa panel admin publik, tanpa endpoint server.
- Anti DDoS/bot secara struktural: situs statis di CDN Vercel, tanpa origin server pribadi dan tanpa form yang bisa diserang.

## Non-Goals dan Anti-Goals

- Bukan mirror: tidak menghosting dan tidak mengunduh file APK. Tidak mengunduh gambar (hotlink AN1).
- Bukan runtime scraper, bukan akun/komentar/upload/analytics, bukan program Android atau news.
- Anti-goal: situs tidak boleh menjadi basi diam-diam bila struktur AN1 berubah; capture divalidasi dan kegagalan mempertahankan snapshot bagus terakhir sambil workflow terlihat gagal.

## Constraints

- Stack: Eleventy, WebC, `@frutiger.js/core`, parser `node-html-parser`, test `node --test`.
- Nama tampil GALATASA; folder proyek `E:/workspace/galatasaray-web`; konteks lengkap di `E:/workspace/plan/GALATA$ARAY MODS.md`.
- Install mesin ini ke `E:/.installed` (npm cache via `.npmrc`), bukan `C:`. Tanpa install global.
- Hosting produksi Vercel dari repo GitHub; GitHub Pages tidak menjadi situs publik.
- Jadwal: GitHub Actions cron `0 */6 * * *` + manual dispatch; commit snapshot hanya bila berubah.
- Antislop mode sesi: `after` (audit setelah proyek jadi), keputusan arah dicatat di sini.
- Node 22 (`.nvmrc`), bahasa situs Inggris.

## Pendekatan yang Dipilih

A (statis, scrape saat build, rebuild terjadwal) dipilih pemilik. B (hybrid resolver runtime) ditolak karena menambah endpoint yang harus dilindungi. C (scrape di browser via proxy publik) dicoret karena membocorkan aktivitas pengunjung ke pihak ketiga (R-37 conflict protocol dicatat untuk gloss/gradien/glass: motif aero dipertahankan terbatas di hero dan panel unduh, dibatasi 1 sampai 2 elemen fokus per layar).

## Alasan Visual (R-31)

- Warna hitam kehijauan + aksen lime: cairan hijau di atas hitam adalah motif identitas referensi (R-01 purpose: identitas).
- Orb glossy/gradien hanya hero dan panel unduh: satu titik fokus per layar.
- Tombol unduh glossy hanya untuk CTA unduh utama: satu-satunya aksi yang benar-benar terjadi.
- Kartu bervariasi mengikuti isi: menghindari grid identik seragam (R-14).
- Font sistem berlapis Segoe UI: font era Vista/7 yang otentik, tanpa webfont pihak ketiga (privasi dan berat).
- Motion hover/reveal seperlunya, berhenti pada `prefers-reduced-motion`: tema ini soal permukaan, bukan koreografi (R-19).

Semua teks wajib WCAG AA, target sentuh 44px, fokus terlihat, tanpa widget dekoratif yang menyamar sebagai kontrol berfungsi. Rasio kontras terhitung dicatat subagent pelaksana Task 4 di bagian bawah file ini saat implementasi.

## Risiko

- AN1 memperlambat/memblokir IP runner: mitigasi jeda, sekuensial, 6 jam sekali, last-good.
- Struktur HTML AN1 berubah: mitigasi validasi allowlist APK + retensi snapshot.
- File APK lama dihapus AN1 saat versi baru terbit: fallback `file_{id}-dw.html`.
- Hotlink gambar dibatasi AN1: gerbang Task 8; bila gagal, berhenti dan tanyakan, bukan diam-diam mengunduh.

## Entry Point Terverifikasi dari Paket Terinstall (Task 1)

- `@11ty/eleventy` 3.1.8, `@11ty/eleventy-plugin-webc` 0.11.2, `node-html-parser` 9.0.17 (dari `package.json` hasil install lokal).
- `@frutiger.js/core` 1.14.1: `main` dan `style` menunjuk `./dist/styles.css`; exports menyediakan `./styles.css` ke file yang sama, `./reset`, `./tokens`, `./components`, `./utilities`, dan tema `./dist/themes/{aero,ocean,meadow,sunset,vista,windows7}.css`. Paket adalah CSS murni tanpa runtime JS. Integrasi di Eleventy dilakukan dengan passthrough-copy `dist/styles.css` (dan tema terpilih bila dipakai) ke output, lalu `<link>` dari layout; token tema terang bila ada ditimpa variabel gelap di `src/css/main.css`, bukan diasumsikan otomatis gelap.

## Keputusan Kecil Builder

- Node 22 LTS dari mesin (v22.20.0).
- Kontak DMCA lewat GitHub Issues URL repo setelah repo dibuat; tanpa email pribadi.
- Domain kanonis dari deploy Vercel, dikonfigurasi di `src/_data/site.json`.

## Kontras terhitung Task 4

Palet terpilih di `src/css/main.css`: latar `#06110e`, permukaan `#0c1d17`, permukaan terangkat `#10261e`, teks utama `#ecf7f0`, teks meta `#a9cbb8`, aksen lime `#a3e635`, lime terang `#bff747`, teks di atas tombol lime `#06110e`. Rasio dihitung dari luminansi relatif WCAG (sRGB), target AA 4.5:1 untuk teks normal:

- Teks bodi `#ecf7f0` di atas latar `#06110e`: 17.48:1.
- Teks bodi `#ecf7f0` di atas permukaan `#0c1d17`: 15.89:1.
- Teks bodi `#ecf7f0` di atas permukaan terangkat `#10261e`: 14.51:1.
- Teks meta `#a9cbb8` di atas latar `#06110e`: 10.89:1.
- Teks meta `#a9cbb8` di atas permukaan `#0c1d17`: 9.90:1.
- Teks meta `#a9cbb8` di atas permukaan terangkat `#10261e`: 9.04:1.
- Teks di atas tombol lime `#06110e` di atas `#a3e635`: 12.73:1.
- Link lime terang `#bff747` di atas latar `#06110e`: 15.18:1.
- Link lime terang `#bff747` di atas permukaan `#0c1d17`: 13.80:1.

Semua pasangan utama di atas lulus AA untuk teks normal (4.5:1) dan teks besar (3:1).

Tema frutiger terpilih: `vista` (`node_modules/@frutiger.js/core/dist/themes/vista.css` disalin ke `vendor/frutiger-theme.css`). Token tema vista terang (latar `#f1f5f9`, teks `#0f172a`), jadi token gelap di atas ditimpa di `src/css/main.css`; vista dipilih karena wallpapernya paling gelap di antara tema yang diperiksa (gradien `#0f172a` ke cyan) dan paling dekat ke Dark Aero, dibanding windows7 (biru terang) dan aero (biru terang).
