# Panduan menjalankan APK pwal

APK dibangun di **GitHub Actions**, jadi laptop tidak perlu Android Studio atau Java. Alurnya:

```
kode di laptop ─push─▶ GitHub (repo private) ─Actions─▶ APK (artifact) ─▶ HP Android
```

Waktu yang dibutuhkan pertama kali ±45 menit: repo 10 mnt, build ±20 mnt, instal + setelan 15 mnt.
Build berikutnya cukup `git push`, lalu tunggu ±15 menit.

---

## 1. Sekali saja: taruh kode di GitHub (repo **private**)

Folder proyek belum menjadi repo git. Jalankan di PowerShell, di folder `D:\apk-finasial- pribadi`:

```powershell
git init -b main
```

```powershell
git add .
```

Sebelum commit, pastikan tidak ada file rahasia yang ikut. Perintah ini harus **kosong**:

```powershell
git status --porcelain | Select-String -Pattern "keystore|google-services|\.env|\.db$|secret"
```

```powershell
git commit -m "pwal: fase 1-6"
```

Buat repo baru di <https://github.com/new>, pilih **Private**, dan jangan centang README. Lalu:

```powershell
git remote add origin https://github.com/<username>/pwal.git
```

```powershell
git push -u origin main
```

Push ke `main` otomatis memulai build.

## 2. Disarankan: kunci tanda tangan (keystore) release

Tanpa keystore, CI menandatangani APK dengan **kunci debug**. APK tetap bisa dipasang, tapi:

- APK debug dan release **tidak bisa saling update**. Pindah dari debug ke release berarti uninstall,
  dan data di HP hilang kecuali sudah dibackup.
- Untuk Google Sign-In, SHA-1 yang didaftarkan harus sesuai dengan kunci yang dipakai.

Sebaiknya buat keystore release **sebelum** mulai memakai app sungguhan. Ada skrip yang mengerjakan
semuanya tanpa JDK (memakai `openssl` dari Git for Windows) dan mengisi 4 secret GitHub lewat `gh`:

```powershell
powershell -ExecutionPolicy Bypass -File "D:\apk-finasial- pribadi\scripts\setup-release-keystore.ps1"
```

Skrip meminta password dua kali (tidak tampil di layar), membuat `C:\Users\<kamu>\pwal-release.keystore`
(PKCS12, alias `pwal`), mengisi `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`,
`ANDROID_KEY_PASSWORD` di repo, lalu menampilkan SHA-1. Butuh `gh auth login` sekali. Skrip menolak jalan
kalau keystore sudah ada, jadi kunci lama tidak tertimpa.

> **Simpan `pwal-release.keystore` dan password-nya di password manager dan satu salinan offline.**
> Kalau hilang, kamu tidak bisa memperbarui app lagi: harus uninstall, lalu pulihkan dari backup Drive.

## 3. Build APK

1. Buka repo di GitHub → tab **Actions** → **Build Android APK**.
2. Build jalan otomatis setelah push. Untuk build manual: **Run workflow** → `main` → Run.
   Isi `arm64-v8a,armeabi-v7a` kalau HP-nya tua (32-bit).
3. Tunggu sampai centang hijau (±15–25 menit). Urutannya: typecheck → tes → prebuild → Gradle.
4. Di halaman run, bagian **Summary** menampilkan:
   - nama APK dan mode tanda tangan (`release` / `debug`)
   - **Signing certificate SHA-1**, catat untuk langkah 6
5. Unduh artifact `pwal-YYYYMMDD-xxxxxxx` di bagian bawah. Hasilnya file zip; ekstrak untuk mendapatkan `.apk`.

Kalau build merah, buka langkah yang gagal dan salin log error-nya ke Claude. Bagian yang belum pernah
dikompilasi adalah modul Kotlin `modules/pwal-notifications` dan `modules/pwal-crypto`.

## 4. Pasang di HP

1. Pindahkan `.apk` ke HP. Cara termudah: buka halaman run GitHub dari browser HP dan unduh artifact-nya,
   atau kirim lewat Drive atau kabel USB.
2. Buka file `.apk` dari aplikasi **Files**. Android akan meminta izin **Instal aplikasi tidak dikenal**
   untuk aplikasi itu. Izinkan, lalu kembali dan tekan **Instal**.
3. Kalau Play Protect memperingatkan "aplikasi tidak dikenal", pilih **Detail lainnya → Tetap instal**.
   Ini wajar untuk app pribadi yang tidak lewat Play Store.
   Kalau yang muncul **"Aplikasi diblokir untuk melindungi perangkat Anda"** (tanpa tombol Tetap instal):
   itu perlindungan penipuan Play Protect untuk APK yang meminta akses notifikasi. Matikan sementara
   **Play Store → foto profil → Play Protect → ⚙ → Pindai aplikasi dengan Play Protect**, pasang APK,
   lalu nyalakan lagi. Alternatif tanpa mematikan: `adb install` dari laptop lewat USB debugging.
4. Update berikutnya: pasang APK baru di atas yang lama. Data tetap ada, **asal kuncinya sama**.

## 5. Setelan pertama di dalam app

| # | Di mana | Apa |
|---|---|---|
| 1 | Tab **Akun** → tiap akun → **Sesuaikan saldo** | Isi saldo asli Livin', SeaBank, ShopeePay, DANA, Tunai |
| 2 | **Sync → Keamanan → Kunci aplikasi** | Aktifkan sidik jari/PIN |
| 3 | **Sync → Notifikasi bank & e-wallet** | Lihat langkah 5a |
| 4 | **Sync → Rencana & laporan → Pengingat** | Izinkan notifikasi (tagihan & anggaran) |
| 5 | **Sync → Siklus gaji** | Cek tanggal gajian (default 28) |
| 6 | **Sync → Cadangan Google Drive** | Setelah langkah 6 |
| 7 | **Sync → Email bank** (opsional) | Ikuti `gas-bridge/README.md` |

### 5a. Akses notifikasi (Android 13 ke atas)

APK yang dipasang di luar Play Store diblokir dari "akses notifikasi" sampai kamu mengizinkannya:

1. Di app: **Sync → Notifikasi bank & e-wallet → Info aplikasi**.
2. Ketuk menu **⋮** di pojok kanan atas → **Izinkan setelan terbatas**, lalu konfirmasi dengan PIN.
3. Kembali ke app → **Buka setelan akses notifikasi** → pilih **pwal** → izinkan.

**Cocokkan nama package aplikasi bank** di `src/services/capture/providers.ts` (`id.bmri.livin`,
`id.co.bankbkemobile.digitalbank`, `com.shopee.id`, `id.dana`). Nama itu belum diverifikasi.
Cara cek: buka app tersebut di Play Store → **Bagikan** → salin link. Bagian `id=...` di link itulah nama package-nya.
Kirim yang berbeda ke Claude, beserta 2–3 contoh teks notifikasi asli yang nominal dan namanya sudah disamarkan.

## 6. Google Drive backup (Google Cloud, sekali saja)

1. Buka <https://console.cloud.google.com/> → buat project baru, misalnya `pwal`.
2. **APIs & Services → Library** → cari **Google Drive API** → **Enable**.
3. **APIs & Services → OAuth consent screen**:
   - User type **External**, nama app `pwal`, isi email dukungan dengan email-mu.
   - Scopes: tambahkan `.../auth/drive.appdata`.
   - Test users: tambahkan email Google-mu.
   - **Branding** wajib lengkap sebelum bisa publish: App name, User support email, Developer contact,
     Application home page `https://pageone-set.github.io/pwal-site/`, privacy policy
     `https://pageone-set.github.io/pwal-site/privacy.html` (sumber di `site/`, repo publik `pwal-site`),
     dan Authorized domain `pageone-set.github.io`. Jangan unggah logo (memicu verifikasi).
   - Setelah tersimpan, tekan **Publish app → In production**. Ini perlu supaya izinnya tidak kedaluwarsa
     setelah 7 hari. Verifikasi Google tidak diperlukan untuk pemakaian sendiri; saat login akan muncul
     layar "Google hasn't verified this app" → **Advanced → Go to pwal**.
4. **APIs & Services → Credentials → Create credentials → OAuth client ID**:
   - Application type **Android**
   - Package name `com.pribadi.pwal`
   - SHA-1: dari Summary build di langkah 3
5. Di app: **Sync → Masuk dengan Google** → buat **passphrase** (minimal 10 karakter, simpan di password manager)
   → **Cadangkan sekarang**.

Kalau keystore ganti (misalnya dari debug ke release), tambahkan OAuth client Android kedua dengan SHA-1 yang baru.

## 6b. Asisten AI (opsional)

1. Buat API key di penyedia pilihanmu: Claude (`platform.claude.com`), OpenAI (`platform.openai.com`), atau Gemini
   (`aistudio.google.com`). Penyedia lain bisa dipakai kalau kompatibel dengan OpenAI. Pasang batas belanja di sana.
2. Di pwal: **Sync → Asisten AI**, pilih penyedia, tempel key, ketuk **Cek key & ambil daftar model**, pilih model, lalu
   **Simpan & aktifkan**.
3. Buka **Tanya pwal** dari Dashboard. Coba "Pengeluaran terbesarku apa?" lalu "Catat kopi 25 ribu dari DANA".

Key disimpan hanya di HP. Setelah pindah HP atau instal ulang, tempel lagi.

## 7. Daftar uji di HP

- [ ] App terbuka, font Plus Jakarta Sans tampil, kunci sidik jari jalan setelah 1 menit di latar belakang.
- [ ] Tambah pengeluaran, pemasukan, dan transfer; saldo akun dan Dashboard berubah benar.
- [ ] Bayar QRIS kecil pakai ShopeePay → muncul di **Inbox** dalam beberapa detik → **Setujui**.
- [ ] Transfer Livin' → SeaBank → muncul sebagai **satu** transfer, bukan pengeluaran.
- [ ] **Scan struk** dari kamera → total, tanggal, dan nama toko terisi. Kalau teks tidak terbaca, ini spike
      ML Kit yang perlu dilaporkan.
- [ ] Buat anggaran kecil → lewati 80% → notifikasi muncul.
- [ ] Buat tagihan jatuh tempo besok → notifikasi H-0 jam 08.00 → **Tandai lunas**.
- [ ] **Cadangkan sekarang** → hapus data app (Setelan → Aplikasi → pwal → Penyimpanan → Hapus data)
      → masuk Google → **Pulihkan** dengan passphrase **salah** (harus ditolak), lalu yang **benar**.
- [ ] **Laporan → Ringkasan siklus (PDF)** dan **CSV** terbuka di aplikasi lain.

## 8. Kalau ada masalah

| Gejala | Penyebab / solusi |
|---|---|
| "Aplikasi tidak terinstal" saat update | Kunci tanda tangan beda (debug vs release). Backup dulu, uninstall, pasang lagi, pulihkan. |
| Tombol akses notifikasi abu-abu | Belum "Izinkan setelan terbatas" (langkah 5a). |
| Inbox kosong padahal ada notifikasi | Nama package beda (langkah 5a) atau format teks belum dikenali parser. Kirim contoh ke Claude. |
| "Konfigurasi Google belum cocok (SHA-1…)" | SHA-1 atau package di OAuth client Android salah, atau APK ditandatangani kunci lain. |
| "Akses Google Drive ditolak" | Drive API belum di-enable, atau scope `drive.appdata` belum ditambahkan. |
| Login Google minta ulang tiap minggu | Consent screen masih "Testing". Ubah ke **In production**. |
| Scan struk selalu "teks belum terbaca" | Model ML Kit belum siap atau bermasalah di New Architecture. Laporkan log-nya. |
| "Aplikasi diblokir untuk melindungi perangkat Anda" | Play Protect memblokir APK luar yang meminta akses notifikasi. Lihat langkah 4.3. |
| Pengingat tidak muncul | Izin notifikasi ditolak, atau baterai "dioptimalkan" untuk pwal. Setel ke **Tidak dibatasi**. |

## 9. Alternatif: build di laptop sendiri (untuk debugging)

Butuh Android Studio (SDK + emulator) dan JDK 17. Setelah terpasang:

```powershell
npm ci
```

```powershell
npm run android
```

Perintah itu menjalankan `expo run:android`: prebuild, pasang development build ke emulator/HP lewat USB,
lalu memulai Metro. Expo Go **tidak bisa** dipakai karena app memakai modul native.
