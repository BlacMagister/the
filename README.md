# Skybound · Kepulauan Aruna

[Mainkan di Android](https://blacmagister.github.io/the/android.html) · [Langsung ke mode Lite](https://blacmagister.github.io/the/android.html?mode=ringan)

Game penerbangan untuk browser Android. Kamu bisa bermain dalam posisi tegak atau mendatar. Ketuk ikon layar penuh di menu utama untuk menyembunyikan bilah alamat.

Menu langsung bisa digunakan sambil menunggu grafis 3D. Jika WebGL 2 tidak tersedia, tekstur gagal dimuat, atau kamu mulai terbang sebelum 3D siap, game menggunakan mode Lite. Ketuk **3D** di menu untuk beralih ke **Lite** atau ketuk **Lite** untuk mencoba 3D. Jika WebGL terputus saat terbang, kamu bisa melanjutkan permainan di Lite tanpa kehilangan progres.

- **Kejar Waktu** — Terbang melalui 22 cincin emas secara berurutan. Menabrak atau melewatkan cincin menambah 3 detik dan mengembalikan pesawat ke checkpoint terakhir.
- **Terbang Bebas** — Jelajahi pulau, lengkungan batu, dan mercusuar tanpa mengejar waktu.

Pesawat maju otomatis. Geser jempol kiri untuk naik, turun, atau berbelok. Lepaskan untuk kembali mendatar. Tahan **Boost** dengan jempol kanan untuk mempercepat. Energi terisi saat boost dilepas atau saat melewati cincin.

Waktu terbaik, pilihan grafis, dan pilihan suara tersimpan di browser perangkat. Setelah semua aset versi produksi tersimpan di cache, game bisa dibuka kembali secara offline. Jika data situs dihapus, buka lagi dengan koneksi internet.

## Pengembangan

Gunakan Node.js 22.12+ dan npm. Jalankan perintah berikut di direktori proyek.

```sh
npm ci
npm test
npm run dev
```

Buka [server pengembangan](http://localhost:3000/the/). Untuk menguji versi produksi, hentikan server pengembangan, lalu jalankan `npm run build` dan `npm run preview`. Service worker hanya aktif di versi produksi melalui HTTPS atau localhost.

GitHub Actions menguji proyek, membuat direktori `dist/` dengan Vite dan menerbitkannya ke GitHub Pages setiap kali branch `main` diperbarui. Jalur dasar situs adalah `/the/`.

## Rust dan WebAssembly

`rust/aruna.rs` menghitung jarak ke pantai, bayangan tebing, dan tekstur riak laut untuk kedua mode. Di Lite, Rust juga menggambar medan dan laut ke buffer piksel yang ditampilkan lewat Canvas 2D. Jika WebAssembly tidak tersedia, JavaScript menggambar versi sederhana lintasan yang sama.

`src/aruna.wasm` disertakan dalam repositori dan disematkan dalam HTML produksi bersama kontrol dan logika permainan. Setelah mengubah kode Rust, gunakan Rust stable dengan rustup dan jalankan perintah berikut. Sertakan hasil kompilasi dalam commit yang sama.

```sh
rustup target add wasm32-unknown-unknown
npm run wasm
npm test
npm run build
```

## Grafik dan audio

Mode 3D memakai Three.js dengan model pesawat, pulau karst, rumpun pohon, dan palem. Shader laut menggabungkan riak, buih pantai, dan pantulan dari kamera beresolusi rendah. Detail pulau mengikuti jarak pandang. Resolusi render menyesuaikan laju gambar. Efek mesin dan angin menggunakan Web Audio API.

Panorama langit dan tekstur batu serta tanah berasal dari Poly Haven dengan lisensi CC0. Lihat [kredit dan lisensi](public/credits.txt) untuk aset, Three.js, dan font.
