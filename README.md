<div align="center">

# Dony Invoice Desktop

**Penawaran, invoice, dan kwitansi untuk freelancer, tersimpan di komputer sendiri.**

### [⬇ Unduh untuk Windows](https://github.com/donysurya007/dony-invoice-desktop/releases/latest)

Pilih file `-setup.exe`. Jika Windows SmartScreen menampilkan peringatan, klik **More info**, lalu **Run anyway**.

![Tauri 2](https://img.shields.io/badge/Tauri-2-24C8DB?logo=tauri&logoColor=white)
![Svelte 5](https://img.shields.io/badge/Svelte-5-FF3E00?logo=svelte&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-lokal-003B57?logo=sqlite&logoColor=white)

<img src="docs/screenshots/beranda.png" alt="Beranda: tagihan berulang dan invoice yang belum dibayar" width="900">

</div>

Aplikasi desktop untuk menagih klien tanpa spreadsheet dan tanpa layanan online. Data disimpan di database SQLite lokal, jadi dokumen bisa dibuat, dicetak, dan diekspor tanpa koneksi internet.

*Semua nama, rekening, dan nominal pada tangkapan layar adalah data contoh.*

## Alur dokumen

```mermaid
flowchart LR
    A["Penawaran (opsional)"] --> B["Invoice"] --> C["Kwitansi"]
```

- Klien minta invoice? Buat langsung, tanpa penawaran.
- Tahap berikutnya dibuat sekali klik, isinya tersalin dari tahap sebelumnya.
- Menyimpan kwitansi menandai invoicenya lunas.
- Salah pilih jenis? Penawaran dan invoice bisa saling diubah.

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/editor-penawaran.png" alt="Editor penawaran dengan preview di sampingnya"></td>
    <td width="50%"><img src="docs/screenshots/editor-kwitansi.png" alt="Editor kwitansi yang terhubung ke penawaran dan invoice"></td>
  </tr>
  <tr>
    <td align="center">Form dan preview berdampingan</td>
    <td align="center">Kwitansi terhubung ke invoice asalnya</td>
  </tr>
</table>

## Dua template dokumen

| Template | Cocok untuk | Isi |
| --- | --- | --- |
| **Klasik** | Pekerjaan lokal | Terbilang otomatis, rincian lingkup pekerjaan, tanda tangan, warna per jenis dokumen |
| **Profesional** | Pekerjaan per proyek, termasuk klien luar negeri | Kode dan nama proyek, IDR/AUD/USD, transfer bank dengan SWIFT atau PayPal |

<div align="center">
  <img src="docs/screenshots/template-profesional.png" alt="Template Profesional berbahasa Inggris dengan mata uang AUD dan pembayaran PayPal" width="900">
</div>

## Fitur

- **Tagihan berulang** mingguan atau bulanan untuk retainer dan maintenance. Aplikasi mengingatkan saat jatuh waktunya, dan invoice dibuat hanya setelah Anda klik.
- **Beranda** berisi invoice yang belum dibayar dan totalnya per mata uang.
- **Dokumen** dalam satu daftar, dengan pencarian, filter jenis, dan tombol salin.
- **Klien tersimpan**, lengkap dengan tombol buat invoice per klien.
- **Export PDF dan Print** ukuran A4, otomatis berlanjut ke halaman berikutnya.
- **Dua bahasa** (Indonesia dan Inggris), untuk aplikasi maupun dokumen.
- **Nomor otomatis**, misalnya `INV-001-DI-2026` (Klasik) atau `INV-DEMO-20261228-001` (Profesional).
- **Lampiran PDF** dan **catatan pembayaran** (termasuk biaya, misalnya PayPal) per invoice.
- **Impor data penjualan** dari Excel memakai contoh format yang bisa diunduh di aplikasi.
- **Ekspor CSV** daftar invoice untuk pembukuan.
- **Backup dan pulihkan** seluruh data dalam satu file.
- **Pintasan:** `Ctrl+N` invoice baru, `Ctrl+S` simpan.

## Menjalankan dari kode sumber

Bagian ini untuk pengembang. Untuk memakai aplikasinya saja, cukup [unduh installer](https://github.com/donysurya007/dony-invoice-desktop/releases/latest).

Yang dibutuhkan: [Node.js](https://nodejs.org), [Rust](https://rustup.rs), dan [prasyarat Tauri](https://tauri.app/start/prerequisites/) untuk sistem operasi Anda (di Windows: Microsoft C++ Build Tools).

```bash
git clone https://github.com/donysurya007/dony-invoice-desktop.git
cd dony-invoice-desktop
npm install
npm run tauri dev
```

> [!IMPORTANT]
> Data usaha, rekening, dan PayPal bawaan masih kosong. Isi semuanya di menu **Pengaturan** sebelum membuat dokumen pertama.

| Perintah | Fungsi |
| --- | --- |
| `npm run tauri dev` | Menjalankan aplikasi desktop mode pengembangan |
| `npm run tauri build` | Membuat installer di `src-tauri/target/release/bundle` |
| `npm run check` | Memeriksa Svelte dan TypeScript |

## Memindahkan data dari Excel

1. Buka **Pengaturan**, lalu **Unduh contoh format**.
2. Isi di sheet **Data**, satu baris per barang. Baris dengan nomor invoice sama digabung menjadi satu invoice. Sheet **Contoh** dan **Petunjuk** tidak ikut diimpor.
3. **Pilih file**, periksa ringkasan dan daftar baris bermasalah, lalu klik **Impor**.

Kolom wajib: Tanggal, Nama Klien, dan Harga Satuan. Nomor yang sudah ada dilewati, tidak ditimpa.

## Data dan backup

Data ada di `dony_invoice.db` di folder data aplikasi. Di Windows: `%APPDATA%\id.ezcode.dony-invoice\`.

Untuk backup, buka **Pengaturan**, lalu **Backup data**. File `.json` yang dihasilkan bisa dipulihkan lewat **Pulihkan data**, termasuk di komputer lain. File ini memuat data usaha dan klien, jadi simpan di tempat yang aman.

Sebelum impor dan pemulihan, aplikasi menyimpan salinan otomatis di folder `auto-backup` di folder data aplikasi.

Data dari database versi lama (`nadhi_invoice.db`) dipindahkan otomatis saat aplikasi dijalankan.

## Struktur proyek

```txt
src/
├── lib/
│   ├── components/   form, preview, daftar dokumen, pengaturan
│   ├── services/     database SQLite dan export PDF
│   └── utils/        alur dokumen, tagihan berulang, layout halaman
├── routes/           halaman utama
├── app.css           tampilan aplikasi
└── document.css      tampilan kertas dokumen
src-tauri/            shell desktop (Rust)
```

## Lisensi

[MIT](LICENSE). Bebas dipakai, diubah, dan disebarkan selama pemberitahuan hak cipta disertakan.
