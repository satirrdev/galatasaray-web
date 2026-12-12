# GALATASA Design Doc

Reading this as: catalog site for English-speaking Android mod seekers, in a Dark Frutiger Aero skeuomorphic style, dial ENERGY 3 / RHYTHM 2 / MOTION 1.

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

- Stack: Eleventy, WebC, parser `node-html-parser`, test `node --test`. CSS ditulis tangan di `src/css/main.css` dengan custom properties; tanpa paket tema pihak ketiga.
- Nama tampil GALATASA; folder proyek `E:/workspace/galatasaray-web`; konteks lengkap di `E:/workspace/plan/GALATA$ARAY MODS.md`.
- Install mesin ini ke `E:/.installed` (npm cache via `.npmrc`), bukan `C:`. Tanpa install global.
- Hosting produksi Vercel dari repo GitHub; GitHub Pages tidak menjadi situs publik.
- Jadwal: GitHub Actions cron `0 */6 * * *` + manual dispatch; commit snapshot hanya bila berubah.
- Antislop mode sesi: `during` (override sesi 2026-12-12) untuk pass perbaikan UI; keputusan dan penghapusan dicatat di bagian bawah file ini.
- Node 22 (`.nvmrc`), bahasa situs Inggris.

## Pendekatan yang Dipilih

A (statis, scrape saat build, rebuild terjadwal) dipilih pemilik. B (hybrid resolver runtime) ditolak karena menambah endpoint yang harus dilindungi. C (scrape di browser via proxy publik) dicoret karena membocorkan aktivitas pengunjung ke pihak ketiga. R-37 conflict protocol untuk gloss/gradien/glass: motif aero kini hanya tersisa sebagai header sticky desktop ber-`backdrop-filter`; orb, gradien kartu, dan glow dihapus pada pass antislop 2026-12-12.

## Alasan Visual (R-31)

- Warna hitam kehijauan + aksen lime: cairan hijau di atas hitam adalah motif identitas referensi (R-01 purpose: identitas).
- Hero dipimpin konten: judul, satu kalimat, fakta snapshot nyata, satu CTA utama. Tanpa orb dan tanpa kartu gradien.
- Aksen lime hanya untuk CTA unduh utama, focus ring, dan border panel unduh. Link teks, border kartu, dan pemisah memakai netral.
- Kartu bervariasi mengikuti isi: menghindari grid identik seragam (R-14).
- Font sistem berlapis Segoe UI: font era Vista/7 yang otentik, tanpa webfont pihak ketiga (privasi dan berat).
- Motion hanya hover dan transisi kecil saja, berhenti pada `prefers-reduced-motion`: tema ini soal permukaan, bukan koreografi (R-19).

Semua teks wajib WCAG AA, target sentuh 44px, fokus terlihat, tanpa widget dekoratif yang menyamar sebagai kontrol berfungsi. Rasio kontras terhitung dicatat subagent pelaksana Task 4 di bagian bawah file ini saat implementasi.

## Risiko

- AN1 memperlambat/memblokir IP runner: mitigasi jeda, sekuensial, 6 jam sekali, last-good.
- Struktur HTML AN1 berubah: mitigasi validasi allowlist APK + retensi snapshot.
- File APK lama dihapus AN1 saat versi baru terbit: fallback `file_{id}-dw.html`.
- Hotlink gambar dibatasi AN1: gerbang Task 8; bila gagal, berhenti dan tanyakan, bukan diam-diam mengunduh.

## Entry Point Terverifikasi dari Paket Terinstall (Task 1)

- `@11ty/eleventy` 3.1.8, `@11ty/eleventy-plugin-webc` 0.11.2, `node-html-parser` 9.0.17 (dari `package.json` hasil install lokal).
- `@frutiger.js/core` 1.14.1: `main` dan `style` menunjuk `./dist/styles.css`; exports menyediakan `./styles.css` ke file yang sama, `./reset`, `./tokens`, `./components`, `./utilities`, dan tema `./dist/themes/{aero,ocean,meadow,sunset,vista,windows7}.css`. Paket adalah CSS murni tanpa runtime JS. Integrasi di Eleventy dilakukan dengan passthrough-copy `dist/styles.css` (dan tema terpilih bila dipakai) ke output, lalu `<link>` dari layout; token tema terang bila ada ditimpa variabel gelap di `src/css/main.css`, bukan diasumsikan otomatis gelap. Ketergantungan dan passthrough ini dilepas pada 2026-12-12; lihat bagian pass antislop.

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

Tema frutiger terpilih: `vista` (`node_modules/@frutiger.js/core/dist/themes/vista.css` disalin ke `vendor/frutiger-theme.css`). Dihapus pada 2026-12-12; output tidak lagi memuat `vendor/frutiger*.css`. Token tema vista terang (latar `#f1f5f9`, teks `#0f172a`), jadi token gelap di atas ditimpa di `src/css/main.css`; vista dipilih karena wallpapernya paling gelap di antara tema yang diperiksa (gradien `#0f172a` ke cyan) dan paling dekat ke Dark Aero, dibanding windows7 (biru terang) dan aero (biru terang).

## Pengecualian teks AN1 dan override UI (2026-12-11)

- Lingkup opsi 1 adalah teks dan branding saja. Semua penyebutan teks AN1 dihapus dari tampilan situs, termasuk footer, meta description default, beranda, katalog, kategori, search, panel unduh, dan halaman privacy, lalu diganti teks generik yang tetap faktual tanpa nama tersebut.
- Dua pengecualian eksplisit pemilik dipertahankan penuh. Pertama, halaman DMCA tetap menyatakan data dan link unduhan bersumber dari AN1.COM, dengan jalur takedown lewat GitHub Issues bila `githubUrl` terisi dan teks tanpa anchor mati bila belum terisi. Kedua, baris "Rating from AN1: X (Y votes on AN1)" di halaman detail tetap sebagai atribusi rating.
- Penegasan eksplisit pemilik: ikon, deskripsi, dan screenshot tetap disertakan. Ikon game tetap dirender di game-card dan di kepala detail, hotlink dari URL snapshot apa adanya, dengan width/height 96 dan alt. Screenshot tetap dirender di detail pada grid 16/9, lazy, width 640 height 360, alt, dan onerror hide. Bagian Description di detail tetap dirender dari `mod.description`. Indeks pencarian tertanam tetap memuat field `icon`.
- R-39: `src/css/main.css` sekarang memberi `cursor: pointer` untuk `a[href]`, `button`, `summary`, `select`, `label`, dan input interaktif (`button`, `submit`, `reset`, `checkbox`, `radio`, `file`), serta `cursor: not-allowed` untuk kontrol `:disabled`.
- R-06: `text-transform: uppercase` dan `letter-spacing` pada `.facts dt` dihapus, kembali sentence case.
- R-19: klaim dial di dokumen ini dikoreksi menjadi ENERGY 3 / RHYTHM 2 / MOTION 1. Kalimat motion diselaraskan: hover dan transisi kecil saja, berhenti pada `prefers-reduced-motion`. Tidak ada scroll-reveal yang ditambahkan.
- R-09: elemen `.hero__kicker` "GALATASA" di atas h1 beranda dihapus.
- R-27: beranda sekarang punya empty state "No games are present in the current snapshot yet." bila `latestMods` kosong dan "No categories are present in the current snapshot yet." bila `categoryList` kosong. Empty text katalog serta loading, no-results, dan error pada search yang sudah ada dipertahankan.
- R-14: di seksi Latest beranda saja, kartu pertama lebih menonjol lewat kelas `latest-section` pada section di `src/index.webc` dan aturan CSS kartu pertama membesar dengan span dua kolom pada layar lebar. Katalog dan kategori tetap grid seragam agar alasan pemindaian katalog yang sudah tertulis di dokumen ini tetap berlaku.
- Yang sudah lolos dipertahankan: rasio kontras tercatat di atas, `backdrop-filter` hanya header dan download-panel, glow hanya tombol unduh utama, `focus-visible` terlihat, `prefers-reduced-motion` mematikan animasi, target sentuh 44px, satu h1 per halaman, dan copy baru tanpa em dash dan tanpa buzzword atau CTA generik.

## Lingkup katalog penuh dan publikasi tenang (2026-12-12)

- Katalog memakai opsi ketat 1: hanya judul dengan APK https `.apk` di `files.an1.net`, `files.an1.co`, atau `file.an1.co`. Hasilnya 3.059 judul dari 3.955 id unik yang ditemukan. 892 judul dikeluarkan karena mirror di luar allowlist, 4 id duplikat slug tidak dihitung.
- File APK tidak pernah direhost. Tombol unduh menunjuk langsung ke URL APK AN1 dengan `referrerpolicy="no-referrer"`. Ikon dan screenshot tetap hotlink.
- Rotasi A: tiap run 6 jam me-refresh 1.000 judul dengan `capturedAt` paling tua. State karantina ada di `config/capture-state.json`: deterministik 30 hari, transien 3 percobaan lalu parkir 7 hari. Discovery fail-closed pada kegagalan listing atau penurunan lebih dari 2%.
- Publikasi tenang dipasang di tiga lapis: robots `Disallow: /`, meta `noindex, nofollow` di setiap halaman, dan header `X-Robots-Tag`. Repo publik tidak ditautkan dari situs, dan slot `githubUrl` dihapus.
- Deploy produksi memakai Vercel CLI dari GitHub Actions, bukan Git integration. Alur workflow: scrape, validasi, test, build, deploy, lalu commit snapshot dan state. Output CLI Vercel diredam agar URL deployment tidak muncul di log publik.
- Kontak DMCA memakai slot `dmcaEmail`. Panel admin VPS dan upload APK direncanakan setelah Gate 0 wake, latency, dan Range terbukti.

## Pass antislop UI (2026-12-12)

Mode `during` dengan override sesi. Fokus: hapus implementasi slop tanpa mengubah arah Dark Frutiger Aero, dial ENERGY 3 / RHYTHM 2 / MOTION 1.

- `@frutiger.js/core` dilepas dari `package.json` dan `package-lock.json`. Passthrough `vendor/frutiger*.css` dihapus dari `eleventy.config.js`; keluaran `_site` tidak lagi memuat aset vendor. Seluruh CSS berasal dari `src/css/main.css`.
- Beranda: orb dan kartu gradien dihapus. Hero berisi h1, satu kalimat, tiga fakta snapshot nyata (jumlah game, jumlah kategori, tanggal update terbaru), satu CTA `Browse the catalog`, dan link teks `Search titles`. Tidak ada statistik karangan.
- Aksen: lime hanya untuk tombol unduh utama, `:focus-visible`, dan border panel unduh. Border kartu, pemisah daftar, dan link teks memakai `--border` atau `--border-strong` netral.
- Glass: `backdrop-filter` hanya di header sticky desktop. Header mobile statis tanpa blur. Panel unduh solid `--surface-2` dengan border aksen, tanpa blur dan tanpa glow.
- Radius: kontrol 6px, kartu 10px, panel unduh 14px. Tidak ada bentuk pill.
- Variasi seksi: hero band, grid kartu `Latest updates`, dan daftar direktori kategori. Span dua kolom pada kartu pertama dihapus; katalog dan kategori tetap grid seragam.
- Kategori diurutkan jumlah game menurun lalu nama. Tanggal lewat filter `formatDate` (contoh `11 Dec 2026`); angka lewat `formatNumber` (contoh `3,059`). Nilai tidak valid menghasilkan string kosong, bukan `NaN` atau `Invalid Date`.
- Search: tidak merender 3.059 hasil saat query kosong. Query kosong menampilkan jumlah katalog; hasil dibatasi 100 dengan catatan refine. Blok `noscript` menawarkan jalur ke katalog.
- Halaman detail: panel unduh dipindah di atas screenshot, fakta di akhir, atribusi rating di kepala halaman, dan alt ikon dekoratif dikosongkan. Atribut tautan APK tetap `download-btn--primary`, `referrerpolicy="no-referrer"`, dan `rel="noopener noreferrer"`.
- Target sentuh 44px pada tombol, link navigasi, judul kartu, dan baris daftar. Fokus 3px `#bff747` dengan offset 2px. `prefers-reduced-motion` mematikan transisi dan smooth scroll.
- Verifikasi pass: 68 test lulus, 3.081 halaman dirender, 0 link internal rusak, semua halaman bertitel dan ber-`noindex`, teks AN1 hanya tersisa di halaman DMCA dan baris rating detail. Ukur layout iframe headless pada 375px (beranda, detail, search) dan 768px (beranda): tidak ada overflow horizontal; potongan tepi pada screenshot 375px adalah artefak crop headless Chrome.
