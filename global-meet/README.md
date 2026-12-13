# Global Meet

Website sederhana berbasis GitHub Pages dengan tampilan mirip Google Meet, hanya untuk fitur **share layar (screen sharing)** dalam satu channel gabungan.

## Fitur
- Halaman masuk dengan input username (nama akan ditampilkan di meet)
- Satu channel gabungan (semua peserta berada di ruang yang sama)
- Antarmuka mirip Google Meet
- Tombol share layar menggunakan `getDisplayMedia` browser
- Daftar peserta di sidebar
- Tidak perlu link undangan terpisah untuk masuk ke channel yang sama

## File yang tersedia
| File | Keterangan |
|------|------------|
| `index.html` | Halaman utama (login + meet) |
| `style.css` | Styling antarmuka |
| `script.js` | Logika screen sharing dan peserta |
| `README.md` | Panduan ini |

## Cara upload ke GitHub Pages

1. Buat repository baru di GitHub (misalnya `global-meet`).
2. Unggah keempat file di atas ke root repository.
3. Di repository GitHub, buka **Settings > Pages**.
4. Di bagian **Build and deployment > Source**, pilih **Deploy from a branch**.
5. Pilih branch `main` (atau `master`) dan folder `/ (root)`, lalu klik **Save**.
5. Tunggu beberapa menit, lalu buka URL yang diberikan (contoh: `https://username.github.io/global-meet/`).

## Catatan penting
Karena GitHub Pages hanya menyediakan hosting **statis** (HTML/CSS/JS), fitur ini adalah prototipe:
- Capture layar hanya berlaku untuk **pengguna sendiri** (via browser API).
- Peserta lain dalam daftar adalah simulasi untuk ilustrasi satu channel gabungan.
- Untuk share layar **real-time antar pengguna berbeda**, diperlukan backend signaling server (WebSocket + WebRTC) yang tidak dapat dihosting gratis di GitHub Pages.

## Lisensi
Bebas digunakan dan dimodifikasi.