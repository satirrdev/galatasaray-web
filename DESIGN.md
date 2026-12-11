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

## Keputusan Kecil Builder

- Node 22 LTS dari mesin (v22.20.0).
- Kontak DMCA lewat GitHub Issues URL repo setelah repo dibuat; tanpa email pribadi.
- Domain kanonis dari deploy Vercel, dikonfigurasi di `src/_data/site.json`.
