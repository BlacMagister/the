# Skybound · Kepulauan Aruna

[Mainkan di GitHub Pages](https://blacmagister.github.io/the/)

Game penerbangan 3D untuk browser Android. Buka di Chrome dengan WebGL 2 aktif. Kamu bisa bermain dalam posisi tegak atau mendatar. Ketuk ikon layar penuh di menu utama untuk menyembunyikan bilah alamat.

- **Kejar Waktu** — Terbang melalui 22 cincin emas secara berurutan. Menabrak atau melewatkan cincin menambah 3 detik dan mengembalikan pesawat ke checkpoint terakhir.
- **Terbang Bebas** — Jelajahi pulau, lengkungan batu, dan mercusuar tanpa mengejar waktu.

Pesawat maju otomatis. Geser jempol kiri untuk naik, turun, atau berbelok. Lepaskan untuk kembali mendatar. Tahan **Boost** dengan jempol kanan untuk mempercepat. Energi terisi saat boost dilepas atau saat melewati cincin.

Waktu terbaik dan pilihan suara tersimpan di browser perangkat. Setelah semua aset versi produksi tersimpan di cache, game bisa dibuka kembali secara offline. Jika data situs dihapus, buka lagi dengan koneksi internet.

## Pengembangan

Gunakan Node.js 22.12+ dan npm. Jalankan perintah berikut di direktori proyek.

```sh
npm ci
npm test
npm run dev
```

Buka [server pengembangan](http://localhost:3000/the/). Untuk menguji versi produksi, hentikan server pengembangan, lalu jalankan `npm run build` dan `npm run preview`. Service worker hanya aktif di versi produksi melalui HTTPS atau localhost.

GitHub Actions menguji proyek, membuat direktori `dist/` dengan Vite dan menerbitkannya ke GitHub Pages setiap kali branch `main` diperbarui. Jalur dasar situs adalah `/the/`.

## Grafik dan audio

Model pesawat, bentuk kepulauan, pepohonan, dan lintasan dibuat lewat kode Three.js. Permukaan laut memakai shader GLSL dan kamera pantul. Detail render menyesuaikan frame rate. Efek mesin dan angin menggunakan Web Audio API.

Panorama langit dan tekstur batu serta tanah berasal dari Poly Haven dengan lisensi CC0. Lihat [kredit dan lisensi](public/credits.txt) untuk aset, Three.js, dan font.
