# SmartLab (Node.js + MySQL)

Sistem Manajemen Laboratorium Komputer. Backend Node.js, database MySQL (8.0 atau lebih baru, MariaDB 10.5+ juga umumnya cocok).

## Syarat
- Node.js 22.9 atau lebih baru
- Server MySQL yang berjalan

## Instalasi
1. Siapkan MySQL. Pilih salah satu:
   - Pakai MySQL yang sudah ada, atau
   - `docker compose up -d` (memakai `docker-compose.yml`, password root `smartlab`).
2. Salin pengaturan: `cp .env.example .env`, lalu isi `DB_USER`, `DB_PASSWORD`, dan lainnya.
3. `npm install`
4. `npm start`, lalu buka http://localhost:3000

Saat pertama dijalankan, aplikasi membuat database dan semua tabel sendiri, lalu mengisinya dengan data contoh. Jika Anda lebih suka membuat tabel manual, pakai `schema.sql` (`mysql -u root -p < schema.sql`).

Agar bisa dibuka dari komputer lain di jaringan lab, ubah `HOST=0.0.0.0` di `.env`.

## Uji
`npm test` menjalankan 19 uji API terhadap database terpisah `smartlab_test` (bisa diubah lewat `TEST_DB_NAME`). Database ini dikosongkan dan diisi ulang setiap kali uji dijalankan, jadi jangan diarahkan ke database yang berisi data asli.

## Struktur
- `server.js`   server HTTP, REST API, aturan bisnis, penyaji file statis
- `db.js`       koneksi (pool), transaksi, penomoran ID
- `schema.js`   definisi tabel; `schema.sql` dihasilkan dari sini (`npm run schema`)
- `seed.js`     data contoh (juga dipakai tombol "Reset data contoh")
- `public/`     frontend (`index.html`, `style.css`, `app.js`)
- `test.js`     uji otomatis API

## Tabel
`labs`, `technicians`, `counters`, `devices`, `bookings`, `tickets`, `ticket_history`, `reports`, `maintenance`. Relasi memakai foreign key InnoDB; kondisi, prioritas, dan status memakai kolom ENUM.

## Konkurensi
Setiap perubahan berjalan dalam transaksi. Booking mengunci baris lab terkait, sehingga dua pemesanan di jam yang sama tidak mungkin lolos bersamaan. Nomor ID (TK-01, BK-01, dan seterusnya) diambil dari tabel `counters` dengan penguncian baris.

## Endpoint
| Metode | Path | Fungsi |
|---|---|---|
| GET | `/api/state` | Seluruh data |
| POST | `/api/devices` | Tambah perangkat (ID dibuat otomatis) |
| POST | `/api/bookings` | Booking lab (409 bila jam bentrok) |
| DELETE | `/api/bookings/:id` | Batalkan booking |
| POST | `/api/reports` | Laporan kerusakan, otomatis membuat atau menambah tiket |
| POST | `/api/tickets/:id/assign` | Tugaskan teknisi |
| POST | `/api/tickets/:id/start` | Mulai dikerjakan |
| POST | `/api/tickets/:id/finish` | Selesaikan tiket, perangkat kembali Baik |
| POST | `/api/maintenance` | Catat perawatan |
| POST | `/api/reset` | Hapus semua data dan isi ulang data contoh |

## Catatan keamanan
Belum ada login. Siapa pun yang bisa membuka alamatnya dapat mengubah data, termasuk reset. Pakai hanya di jaringan tepercaya, atau tambahkan autentikasi sebelum dipublikasikan. Jangan memakai user `root` MySQL untuk produksi; buat user khusus yang hanya punya akses ke database `smartlab`.
