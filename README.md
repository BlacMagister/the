# Skybound · Kepulauan Aruna

[Mainkan di Android](https://blacmagister.github.io/the/android.html)

Game penerbangan untuk browser Android. Kamu bisa bermain dalam posisi tegak atau mendatar. Ketuk ikon layar penuh di menu utama untuk menyembunyikan bilah alamat.

Skybound memerlukan **WebGL 2** dan **WebAssembly**. Kamu bisa memilih penerbangan saat dunia 3D masih dimuat. Hitung mundur dimulai setelah grafis siap. Jika WebGL terputus saat terbang, game akan dijeda. Setelah grafis pulih, ketuk **Lanjutkan** untuk meneruskan penerbangan. Memuat ulang halaman akan mengakhiri penerbangan yang sedang berlangsung.

- **Kejar Waktu** — Terbang melalui 44 cincin emas secara berurutan di rute sepanjang 8,65 km. Menabrak atau melewatkan cincin menambah 3 detik dan mengembalikan pesawat ke checkpoint terakhir.
- **Terbang Bebas** — Jelajahi delapan kawasan seluas 15,2 km², dari atol hingga kawah gunung. Ketuk peta kecil untuk menjeda permainan dan melihat peta penuh. Bagian atas peta menghadap utara.

Pesawat maju otomatis. Geser jempol kiri untuk naik, turun, atau berbelok. Lepaskan untuk kembali mendatar. Tahan **Boost** dengan jempol kanan untuk mempercepat. Energi terisi saat boost dilepas atau saat melewati cincin.

Waktu terbaik dan pilihan suara tersimpan di browser perangkat. Rekor lintasan 44 cincin disimpan terpisah dari rekor lama 22 cincin. Untuk bermain offline, buka game saat terhubung dengan internet dan tunggu sampai semua aset 3D tersimpan di cache. Jika data situs dihapus, buka lagi dengan koneksi internet.

## Pengembangan

Gunakan Node.js 22.12+ dan npm. Jalankan perintah berikut di direktori proyek.

```sh
npm ci
npm test
npm run dev
```

Buka [server pengembangan](http://localhost:3000/the/). Untuk menguji versi produksi, hentikan server pengembangan, lalu jalankan `npm run build` dan `npm run preview`. Service worker hanya aktif di versi produksi melalui HTTPS atau localhost.

GitHub Actions menguji proyek, membuat direktori `dist/` dengan Vite dan menerbitkannya ke GitHub Pages setiap kali branch `main` diperbarui. Jalur dasar situs adalah `/the/`.

## Geometri prosedural

`src/karst.js` membentuk gugusan pilar kapur di sepanjang lintasan. Setiap gugusan punya arah, tinggi, dan pola erosi yang ditentukan oleh seed tetap. Setiap pilar baru berjarak minimal 43 meter dari garis tengah lintasan, termasuk di tikungan. Data ketinggian pilar juga digunakan untuk tabrakan, peta, dan buih pantai.

Gerbang batu di cincin 4, 16, 28, dan 37 dibentuk dari rangkaian penampang. Deteksi tabrakan mengikuti segitiga pada permukaan gerbang sehingga pesawat bisa melintas di bawah lengkungan atau terbang di atasnya. Saat gerbang masih jauh, game menggambar separuh penampang dengan separuh jumlah titik pada tiap penampang.

## Rust dan WebAssembly

`rust/aruna.rs` menghitung jarak ke pantai, bayangan tebing, dan tekstur riak laut. Peta dan shader laut menggunakan data garis pantai yang sama.

`src/aruna.wasm` disertakan dalam repositori dan disematkan dalam HTML produksi bersama kontrol dan logika permainan. Setelah mengubah kode Rust, gunakan Rust stable dengan rustup dan jalankan perintah berikut. Sertakan hasil kompilasi dalam commit yang sama.

```sh
rustup target add wasm32-unknown-unknown
npm run wasm
npm test
npm run build
```

## Pesawat Blender

Badan pesawat Aruna 07, kanopi, sayap, permukaan kemudi, dan baling-baling dibuat dengan Blender 4.3.2. Jalankan dari direktori proyek untuk mengekspor ulang model `public/aruna07.glb` dan menyimpan sumber Blender berisi animasi serta tekstur di direktori induk.

```sh
blender -b --factory-startup --python-exit-code 1 --python scripts/airframe.py -- ../Aruna-07.blend
npm test
npm run build
```

Peta warna, normal, serta kanal oklusi, kekasaran dan metalik pada `public/racer*.webp` dipakai bersama oleh Blender dan Three.js. Animasi di browser mengikuti kemudi dan tenaga mesin secara langsung.

## Grafik dan audio

Mode 3D memakai Three.js dengan model pesawat, pulau karst, rumpun pohon, dan palem. Shader laut menggabungkan riak, buih pantai, dan pantulan dari kamera beresolusi rendah. Tebing menggunakan tekstur warna, normal, dan kekasaran. Kabut bertambah berdasarkan jarak pandang dan ketinggian. Partikel percikan air muncul saat terbang rendah. Saat laju gambar turun, game mengurangi detail jarak jauh dan frekuensi pantulan lebih dahulu sebelum menyesuaikan resolusi. Efek mesin dan angin menggunakan Web Audio API.

Panorama langit dan tekstur batu serta tanah berasal dari Poly Haven dengan lisensi CC0. Lihat [kredit dan lisensi](public/credits.txt) untuk aset, Three.js, dan font.
