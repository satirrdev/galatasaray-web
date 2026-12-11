# GALATASA Context

Konteks operasi proyek. Design doc yang disetujui ada di `DESIGN.md`. Implementation plan ada di `docs/superpowers/plans/2026-12-11-galatasa.md`. Konteks lengkap versi vault ada di `E:/workspace/plan/GALATA$ARAY MODS.md`.

## Fakta Proyek

- Nama tampil: GALATASA. Folder: `E:/workspace/galatasaray-web`.
- Situs statis Eleventy + WebC, bahasa Inggris, sumber data AN1.COM.
- Snapshot data hasil capture ada di `src/_data/mods.json`, tercommit di repo. Whitelist judul ada di `config/whitelist.json`.
- Capture dua lompatan per judul: halaman detail AN1, lalu halaman `file_{id}-dw.html`, lalu URL APK. Allowlist host APK persis tiga host file AN1: `files.an1.net`, `files.an1.co`, `file.an1.co` (tetap wajib https dan pathname `.apk`; keputusan pemilik 2026-12-11 setelah live membuktikan 9 APK disajikan dari dua host `.co` itu, dan judul 1739 dikeluarkan dari whitelist karena hanya punya link Google Drive). Whitelist final 23 judul.
- Gambar ikon dan screenshot dihotlink dari AN1 (tanpa download ke repo), dengan gerbang verifikasi `npm run check:hotlinks`. Run live 2026-12-11: 235 URL unik dari 23 entri lulus (status 200/206 dengan content-type gambar; respons Range yang benar memang 206 Partial Content).

## Update Terjadwal

- GitHub Actions menjalankan scrape tiap 6 jam (cron `0 */6 * * *`) dan bisa dipicu manual lewat workflow_dispatch.
- Urutan run: scrape, validasi snapshot, test, build. Commit dan push hanya terjadi bila `src/_data/mods.json` berubah. Push snapshot itulah yang memicu deploy produksi Vercel.
- Kegagalan scrape satu judul mempertahankan entri snapshot terakhir yang valid untuk judul itu. Kegagalan total (validasi/test/build) menghentikan workflow tanpa commit, sehingga situs produksi tetap menyajikan snapshot bagus terakhir.
- Jeda maksimum dari perubahan di AN1 sampai tampil di GALATASA adalah sekitar 6 jam ditambah durasi satu run.

## Batas Mesin

- Semua install di mesin ini ke `E:/.installed`, bukan `C:`. npm cache proyek diarahkan lewat `.npmrc` ke `E:/.installed/npm-cache`. Dependensi terpasang lokal di folder proyek (`node_modules/`, di-ignore git).
- Tidak ada install global, tidak ada secret di repo, tidak ada kredensial apa pun untuk scrape (halaman AN1 publik, User-Agent jujur).

## Perintah Lokal

- `npm run scrape`: capture ulang whitelist dari AN1 ke `src/_data/mods.json`.
- `npm run scrape -- --check`: validasi snapshot yang ada tanpa jaringan.
- `npm test`: unit test parser, scrape, pencarian, dan hasil render.
- `npm run build`: bangun situs ke `_site/`.
- `npm run check:hotlinks`: verifikasi ikon/screenshot hotlink masih bisa dimuat pengunjung.

## Deploy (Langkah Manual Pemilik, Task 10)

1. Buat repo GitHub dari folder proyek ini dan push.
2. Hubungkan repo ke Vercel: build command `npm run build`, output directory `_site`, branch produksi sesuai branch utama repo. Akun GitHub dan Vercel dilindungi MFA oleh pemilik.
3. GitHub Pages dibiarkan tidak aktif sebagai situs publik agar tidak ada duplikasi situs.
4. Setelah deploy pertama berhasil, isi `siteUrl` (domain produksi) dan `githubUrl` (URL repo) di `src/_data/site.json`, commit, dan push. Perubahan itu mengaktifkan URL kanonis dan kontak DMCA yang sebenarnya.
5. Picu workflow update secara manual sekali dari tab Actions untuk membuktikan jalur terjadwal sampai deploy.

## Privasi dan Keamanan

- Tanpa akun user, tanpa panel admin, tanpa cookie tracking, tanpa analytics pihak ketiga.
- Halaman GALATASA tidak mengirim query pencarian ke server mana pun.
- Pengunjung tetap terlihat oleh AN1 pada tiga hal yang disengaja: gambar hotlink, klik unduh APK, dan fallback ke halaman AN1. Itu dicatat apa adanya di halaman Privacy.
- Permukaan anti DDoS/bot adalah situs statis di CDN Vercel: tidak ada origin server pribadi, tidak ada endpoint, tidak ada form. Header keamanan diatur di `vercel.json`.
