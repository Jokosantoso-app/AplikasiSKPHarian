# SKP Harian

Aplikasi laporan kinerja harian. Tampilan di **GitHub Pages** (tanpa banner "This application was created by a Google Apps Script user", bisa **dipasang seperti aplikasi**). Data tetap di **Google Sheets dan Drive** Anda lewat Apps Script sebagai API.

```
Browser / aplikasi terpasang  ->  GitHub Pages (HTML, CSS, JS)
                                      |  fetch + kode akses
                                      v
                              Apps Script (apps-script/Code.gs)  ->  Google Sheets + Drive
```

## Langkah pasang

### 1. Perbarui Apps Script (pakai proyek yang sama agar data lama aman)
1. Buka proyek Apps Script SKP Harian Anda yang sudah ada.
2. Ganti isi `Code.gs` dengan `apps-script/Code.gs`.
3. Buka **Project Settings**, centang **Show "appsscript.json"**, lalu ganti isinya dengan `apps-script/appsscript.json`.
4. Hapus berkas HTML lama (`Dashboard`, `Database`, `SKP_Harian`, `Report`, `Style`). Tidak dipakai lagi.
5. Jalankan fungsi **`buatKodeAkses`** sekali. Setujui izin, lalu buka **Execution log** dan salin kode akses yang tampil.
6. **Deploy > New deployment > Web app**: *Execute as* **Me**, *Who has access* **Anyone**. Salin URL yang berakhiran `/exec`.

> Setiap mengubah `Code.gs`, buat **New version** pada deployment agar perubahan berlaku.

### 2. Unggah ke GitHub
1. Buat repositori baru di GitHub, lalu unggah seluruh isi folder ini.
2. **Settings > Pages > Build and deployment**: *Deploy from a branch*, branch `main`, folder `/ (root)`.
3. Tunggu satu menit, lalu buka `https://NAMA-ANDA.github.io/NAMA-REPO/`.

### 3. Pertama kali dibuka
1. Isi **URL Apps Script** (`/exec`) dan **kode akses**, lalu **Masuk**. Keduanya disimpan di browser perangkat itu.
   Agar URL tidak perlu diisi lagi di tiap perangkat, tulis di `config.js`: `API_URL: 'https://script.google.com/macros/s/.../exec'`.
2. Buka **Database > Profil Pegawai > Tanda tangan** dan unggah ulang tanda tangan Anda. Tanda tangan disimpan di Google Drive Anda, bukan di repositori.

## Memasang sebagai aplikasi
- **Android / Chrome / Edge (laptop)**: tombol **Pasang aplikasi** muncul di bagian atas, atau menu browser > *Install app*.
- **iPhone / iPad (Safari)**: ketuk **Bagikan > Tambah ke Layar Utama**.

## Keamanan
- Repositori GitHub Pages bersifat **publik**. Jangan menaruh data pribadi, kode akses, atau tanda tangan di dalamnya. Semua itu tidak ada di repo ini.
- API dilindungi **kode akses** dan hanya fungsi dalam daftar putih yang bisa dipanggil. Anggap kode ini seperti kata sandi: jangan dibagikan. Untuk mengganti, hapus properti `API_TOKEN` di Project Settings > Script properties, lalu jalankan `buatKodeAkses` lagi.
- Pengaman yang lebih kuat (opsional): verifikasi Google Sign-In di `doPost`, sehingga hanya akun Google Anda yang diterima.

## Mencoba di komputer sendiri (tanpa Google)
```
npm run dev      # http://localhost:8080, kode akses: dev-token-123
```
Memakai tiruan layanan Google di `dev/gas-mock.js` yang menjalankan `Code.gs` asli dengan data contoh.

## Isi repositori
| Berkas | Fungsi |
|---|---|
| `index.html`, `input.html`, `rhk.html`, `report.html`, `database.html` | Halaman aplikasi (Dashboard, SKP Harian, Rekap RHK, Laporan, Database) |
| `assets/` | CSS, logika bersama (`app.js`), logo, ikon |
| `manifest.webmanifest`, `sw.js` | Agar bisa dipasang dan terbuka cepat |
| `config.js` | URL Apps Script (opsional) |
| `apps-script/` | Backend yang ditempel ke Apps Script |
| `dev/` | Server uji lokal |
