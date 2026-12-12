# GALATASA Context

Konteks operasi proyek. Design doc yang disetujui ada di `DESIGN.md`. Implementation plan ada di `docs/superpowers/plans/2026-12-11-galatasa.md`. Konteks lengkap versi vault ada di `E:/workspace/plan/GALATA$ARAY MODS.md`.

## Fakta Proyek

- Nama tampil: GALATASA. Folder: `E:/workspace/galatasaray-web`. Situs statis Eleventy + WebC, bahasa Inggris, data dari AN1.COM.
- Snapshot data ada di `src/_data/mods.json`, tercommit di repo. Snapshot saat ini berisi 3.059 judul, semuanya punya `apkUrl` https `.apk` di salah satu dari tiga host file AN1: `files.an1.net`, `files.an1.co`, `file.an1.co`.
- Discovery penuh menemukan 3.955 id unik. 892 dikeluarkan oleh allowlist (870 Google Drive, 17 play-fun-games, 4 link `files.an1.net` tidak valid, 1 bit.ly), dan 4 id duplikat slug tidak dihitung. Angka ini adalah baseline `config/capture-state.json`.
- Lingkup katalog adalah opsi ketat 1: hanya judul yang APK-nya ada di tiga host allowlist. Judul yang hanya punya mirror Google Drive atau host lain tidak masuk katalog dan tidak direhost.
- Ikon dan screenshot dihotlink dari AN1 tanpa disimpan ke repo. Tombol unduh menunjuk langsung ke URL APK di host AN1. Scrape tidak pernah mengunduh atau menyimpan file APK.
- Nama dan teks AN1 dihapus dari seluruh tampilan situs kecuali dua pengecualian pemilik: halaman DMCA dan baris `Rating from AN1` di halaman detail. Ikon, deskripsi, dan screenshot tetap ditampilkan.
- Situs publik tapi tenang: repo publik tanpa tautan dari situs, tanpa promosi, tanpa search indexing. Target pemakaian hanya beberapa ratus pengguna.
- Repo GitHub: `satirrdev/galatasaray-web` (publik, branch default `master`). Repo dibuat dan semua commit lokal dipush pada 2026-12-12; remote `origin` menunjuk ke repo itu. URL repo tidak pernah tampil di situs.

## Katalog dan Seleksi

- `GAME_CATEGORIES` berisi 17 kategori game AN1. Listing memakai `/games/{category}/page/{n}/`; halaman setelah akhir mengembalikan 404.
- Allowlist APK diuji dengan `isAllowlistedApkUrl`: wajib `https:`, host persis salah satu dari tiga host, pathname berakhiran `.apk`. `parseFilePage` menolak halaman file yang hanya menawarkan mirror di luar allowlist.
- `validateEntries` menolak snapshot bila ada id atau slug duplikat, field wajib kosong, atau `apkUrl` di luar allowlist.
- Snapshot adalah sumber kebenaran build. Tidak ada fallback ke data live saat build.

## Update Terjadwal dan Rotasi A

- GitHub Actions menjalankan scrape tiap 6 jam (cron `0 */6 * * *`) dan bisa dipicu manual lewat `workflow_dispatch`.
- `npm run scrape` sekarang sama dengan `--all`. Satu run me-refresh maksimal 1.000 judul lama, dipilih dari `capturedAt` paling tua. Dengan 3.059 judul, satu putaran penuh sekitar 18 sampai 24 jam atau 3 sampai 4 run.
- Judul baru yang ditemukan tetap dicapture pada run yang sama tanpa batas `--max-new`. Judul yang ditolak allowlist akan dicoba sekali, lalu dikarantina oleh state.
- `config/capture-state.json` menyimpan baseline discovery dan karantina kegagalan:
  - Kegagalan deterministik (allowlist, field wajib, 4xx selain 429) dikarantina 30 hari.
  - Kegagalan transien (timeout, jaringan, 429, 5xx) dicoba ulang maksimal 3 kali, lalu diparkir 7 hari.
  - Judul yang sedang dikarantina dilewati dari antrean refresh dan tetap tampil dari snapshot lama.
- Discovery fail-closed. Run dibatalkan tanpa menulis snapshot bila ada kegagalan listing, kategori mengembalikan nol judul, atau jumlah discovery turun lebih dari 2% dibanding baseline di state.
- Run juga dibatalkan tanpa menulis snapshot atau state bila validasi snapshot gagal, atau bila kegagalan transien melebihi 25 dan melebihi 20% dari total percobaan. Kegagalan deterministik yang sudah dikarantina tidak dihitung sebagai kegagalan sistemik.
- Snapshot hanya ditulis setelah validasi lulus. Checkpoint hanya mencatat progres ke log, tidak menimpa `mods.json` di tengah run.
- Urutan run: scrape, validasi, test, build, deploy Vercel, lalu commit `src/_data/mods.json` dan `config/capture-state.json` bila berubah. Push snapshot bukan lagi pemicu deploy karena repo tidak dihubungkan ke Vercel.
- Kegagalan apa pun yang membatalkan run membuat workflow berhenti tanpa commit dan tanpa deploy, sehingga produksi tetap menyajikan snapshot bagus terakhir. Jeda maksimum dari perubahan AN1 sampai tampil sekitar 6 jam ditambah durasi satu run.

## Deploy dan Publikasi Tenang

- Vercel dipanggil lewat CLI dari GitHub Actions, bukan Git integration. Secrets yang dibutuhkan: `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`.
- Workflow menjalankan `vercel pull`, `vercel build --prod`, lalu `vercel deploy --prebuilt --prod`. Output CLI dialihkan ke file log dan hanya ekor log yang dicetak saat gagal, supaya URL deployment tidak muncul di log publik.
- Deploy dilakukan sebelum commit snapshot. Bila deploy gagal, snapshot tidak dicommit.
- Repo publik tapi tidak ditautkan dari situs. `src/_data/site.json` tidak lagi punya slot `githubUrl`.
- Mode tenang dipasang di tiga lapis: `src/robots.txt` berisi `Disallow: /`, setiap halaman membawa `<meta name="robots" content="noindex, nofollow">`, dan `vercel.json` mengirim `X-Robots-Tag: noindex, nofollow`.
- Kontak DMCA memakai slot `dmcaEmail` di `src/_data/site.json`. Selama slot kosong, halaman DMCA menyatakan alamat kontak belum dikonfigurasi dan tidak menautkan repo.
- Langkah pemilik yang belum selesai: buat proyek Vercel, isi tiga secrets (`VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`), isi `dmcaEmail`, isi `siteUrl` setelah domain produksi diketahui, lalu picu workflow manual sekali. Pembuatan repo GitHub dan push awal sudah selesai.

## Panel Admin dan VPS

- Panel admin akan berjalan di VPS, bukan di Vercel. Fungsinya: mengirim game baru, mengedit metadata katalog, dan mengganti file APK.
- File APK yang diunggah lewat panel disimpan di VPS di luar git (`FILES_DIR`). Panel tidak melakukan repack atau resign APK.
- Edit panel disimpan ke file data kustom plus overrides, sehingga rescrape tidak menimpa hasil edit. Simpan panel melakukan commit data dan aset lalu memicu workflow publish; build situs tetap di Vercel.
- Autentikasi panel satu admin dengan password. Upload streaming, kuota disk, dan unduhan Range/HEAD wajib.
- VPS tidak punya cron atau systemd dan tidur saat idle. GitHub Actions tetap menjadi scheduler produksi. VPS tidak boleh dijadikan penjadwal sampai wake terjadwal terbukti.
- Gate 0 wajib lulus sebelum panel penuh dibangun: buktikan VPS yang tidur bangun saat menerima request publik, ukur latency, dan verifikasi Range. Bila gagal, hosting panel ditinjau ulang. Harness dan format bukti ada di `vps/gate0/README.md`; server dan client hanya memakai builtin Node 22.
- Spesifikasi VPS: 2 vCPU EPYC, RAM berkisar 723Mi sampai 1.2Gi, zram swap 256Mi, disk 30GB dengan sekitar 25GB bebas, Node default 26, Node 22 lewat `mise exec node@22 -- ...`. Tidak ada Docker. Scraper di VPS memakai concurrency 2 dan delay 250ms.

## Batas Mesin

- Semua install di mesin ini ke `E:/.installed`, bukan `C:`. npm cache proyek diarahkan lewat `.npmrc` ke `E:/.installed/npm-cache`. Dependensi terpasang lokal di folder proyek (`node_modules/`, di-ignore git).
- Tidak ada install global, tidak ada secret di repo, tidak ada kredensial untuk scrape (halaman AN1 publik, User-Agent jujur).

## Perintah Lokal

- `npm run scrape`: jalankan discovery penuh dan refresh rotasi 1.000 judul. Setara `node scripts/scrape.mjs --all`.
- `npm run scrape -- --all --check`: validasi snapshot yang ada tanpa jaringan.
- `npm run scrape -- --all --refresh-limit=100 --max-new=0`: run kecil untuk uji rotasi tanpa judul baru.
- `npm test`: unit test parser, capture state, scrape, pencarian, dan hasil render. Butuh `_site/` hasil build untuk test render.
- `npm run build`: bangun situs ke `_site/`. Build 3.059 halaman sekitar 126 detik di mesin lokal.
- `npm run check:hotlinks`: verifikasi ikon dan screenshot hotlink masih bisa dimuat pengunjung.

## Privasi dan Keamanan

- Tanpa akun user, tanpa panel admin untuk pengunjung, tanpa cookie tracking, tanpa analytics pihak ketiga.
- Halaman GALATASA tidak mengirim query pencarian ke server mana pun.
- Pengunjung tetap terlihat oleh AN1 pada tiga hal yang disengaja: gambar hotlink, klik unduh APK, dan fallback ke halaman file AN1. Itu dicatat apa adanya di halaman Privacy.
- Permukaan anti DDoS/bot adalah situs statis di CDN Vercel: tidak ada origin server pribadi, tidak ada endpoint, tidak ada form. Header keamanan diatur di `vercel.json`.
- Panel admin VPS menambah permukaan serangan baru. Karena itu panel hanya menerima password admin, membatasi upload, memvalidasi nama file, dan tidak menyajikan direktori.
