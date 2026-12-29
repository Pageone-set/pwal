# Security & Privacy — pwal

## 1. Aset yang Dilindungi

| Aset | Lokasi | Sensitivitas |
|---|---|---|
| Riwayat transaksi, saldo, merchant | SQLite `pwal.db` | Tinggi |
| Foto struk | `receipts/*.webp` | Sedang–tinggi (bisa memuat nama/nomor kartu sebagian) |
| Token Google (akses Drive) | Dikelola Google Play Services | Tinggi |
| Secret GAS Web App | `expo-secure-store` | Tinggi |
| API key AI | `expo-secure-store`, satu slot per penyedia | Tinggi |
| Passphrase backup | Tidak disimpan (hanya kunci turunan di Keystore) | Kritis |
| Keystore signing APK | GitHub Secrets + password manager | Kritis |

## 2. Threat Model (ringkas)

| Ancaman | Contoh | Kontrol |
|---|---|---|
| T1 Akses fisik ke HP tak terkunci | Orang lain membuka app | App lock biometrik/kredensial perangkat; relock setelah 60 dtk di background |
| T2 Shoulder surfing / screenshot | Saldo terlihat di recent apps | `FLAG_SECURE` (default on), toggle sembunyikan nominal |
| T3 Pencurian file DB dari HP rooted / backup ADB | Ekstrak `pwal.db` | `android:allowBackup=false`; opsi SQLCipher (Phase 6, lihat §6) |
| T4 Kebocoran backup di Drive | Akun Google dibobol | Enkripsi klien AES-256-GCM dengan passphrase; Drive hanya menyimpan ciphertext |
| T5 Endpoint GAS disalahgunakan | Orang menebak URL Web App | Secret 32 byte acak di query/header; GAS menolak tanpa secret; payload hanya data inbox, tidak ada aksi tulis |
| T6 Inbox JSON berbahaya/korup | Field aneh, nominal raksasa | Validasi zod ketat, batas panjang string, nominal 1..10^12, item invalid ditolak |
| T7 Injeksi SQL | Input merchant/catatan | Semua query parameterized; `execAsync` hanya untuk DDL konstan |
| T8 APK palsu menimpa app | Update dengan keystore lain | Android menolak signature berbeda; keystore hanya di GitHub Secrets |
| T9 Supply chain npm | Paket berbahaya | `npm ci` + lockfile; review dependensi baru; `npm audit` di CI (non-blocking) |
| T10 Log bocor | `console.log(tx)` di release | Logger wrapper yang no-op di release untuk data sensitif |
| T11 Data keuangan sampai ke penyedia AI | Pertanyaan ke asisten | Mati sampai diatur pengguna; isi kiriman dijelaskan di layar setelan; alat hanya mengirim yang perlu (lihat §3.8) |
| T12 Prompt injection lewat nama merchant | "Abaikan instruksi…" di teks transaksi | AI tidak punya alat tulis, hanya draf yang harus ditekan Simpan |

## 3. Kontrol per Lapisan

### 3.1 App Lock (`expo-local-authentication`)
- Cek `hasHardwareAsync` + `isEnrolledAsync`. Jika tidak ada biometrik, pakai kredensial perangkat (PIN/pola) lewat `authenticateAsync({ disableDeviceFallback: false })`.
- Lock saat cold start dan saat `AppState` kembali `active` setelah > 60 dtk.
- Layar lock menutupi seluruh konten (overlay di root layout), bukan sekadar navigasi.
- Gagal 5× berturut-turut → jeda 30 dtk (rate limit sisi app).

### 3.2 Layar
- `FLAG_SECURE` via config plugin/modul kecil (default ON, toggle di Pengaturan dengan peringatan).
- Toggle "Sembunyikan nominal" mengganti angka dengan `Rp ••••••`.

### 3.3 Penyimpanan
- DB & struk di direktori privat app (`Paths.document`). Tidak pernah di storage publik.
- `android.allowBackup = false` (sudah di `app.json`).
- Secret kecil (secret GAS, flag enkripsi) di `expo-secure-store` (Android Keystore).
- Saat "Hapus semua data": tutup DB → hapus `pwal.db`, `-wal`, `-shm`, `receipts/`, secure-store keys.

### 3.4 Backup
- Format file: `pwal-backup-v1` header JSON {schema_version, created_at, kdf params, iv, sha256 plaintext} + ciphertext.
- KDF: PBKDF2-SHA256 310.000 iterasi (native Android via `modules/pwal-crypto`), salt 16 byte acak **per passphrase** (dicatat di header tiap file). Salt per file tidak dipakai karena backup otomatis memakai kunci tersimpan, bukan passphrase; keunikan per file dijamin IV 12 byte acak.
- Cipher: AES-256-GCM, IV 12 byte acak per backup, header JSON sebagai additional data (header diubah = gagal dekripsi). Library: `expo-crypto` (AES native, SDK 58) — `react-native-quick-crypto` tidak diperlukan. Foto struk dienkripsi dengan kunci yang sama.
- Passphrase tidak disimpan. Kunci turunan disimpan di secure-store agar backup otomatis berjalan; ganti passphrase = re-enkripsi backup berikutnya.
- UI wajib menjelaskan: **passphrase hilang = backup tidak bisa dipulihkan**.
- Hingga enkripsi selesai diimplementasikan, UI **tidak boleh** menulis "Terenkripsi AES-256".

### 3.5 Google OAuth
- Scope minimum: `https://www.googleapis.com/auth/drive.appdata` (+ `openid email` dari sign-in).
- Tidak meminta `gmail.*` di APK.
- Consent screen status **In production** (tidak perlu verifikasi untuk 1 pengguna) agar token tidak kedaluwarsa 7 hari.
- OAuth client Android memakai SHA-1 keystore **release**. Jangan daftarkan keystore debug untuk pemakaian harian.

### 3.6 GAS Bridge
- Script berjalan di akun pengguna sendiri; scope `gmail.readonly` + `gmail.modify` (untuk label) hanya di GAS.
- Web App: *Execute as: Me*, *Who has access: Anyone* **dengan** pengecekan secret di `doGet`; respons hanya item sejak cursor.
- Simpan secret di `PropertiesService.getScriptProperties()`, bukan di kode.
- Snippet email dipotong ≤ 200 karakter dan disaring (nomor rekening dimasking `****1234`).

### 3.7 Jaringan
- Hanya HTTPS. Domain yang dipanggil: `www.googleapis.com`, `script.google.com`, `script.googleusercontent.com`, dan
  penyedia AI yang diatur pengguna (`api.anthropic.com`, `api.openai.com`,
  `generativelanguage.googleapis.com`, atau alamat sendiri).
- Timeout 20 dtk, retry eksponensial maks 3×.

### 3.8 Asisten AI (`src/services/ai/`)
- API key hanya di secure-store, tidak di SQLite, jadi tidak ikut backup. Key alamat kustom terikat ke alamat
  saat disimpan dan tidak pernah dikirim ke alamat lain. Hanya HTTPS, tanpa kredensial/query di URL.
- Dikirim: pertanyaan, nama akun & kategori, dan hasil alat yang dipanggil (saldo, total, anggaran, tagihan, utang,
  tujuan, investasi, transaksi: tanggal, nominal, akun, kategori, merchant).
- Tidak dikirim: `note`, `raw_text`, struk, nama pihak piutang. Deret ≥ 7 digit disamarkan `****1234`.
- OpenAI dipanggil dengan `store: false`. Retensi di penyedia mengikuti kebijakan mereka.
- Percakapan hanya di memori; hilang saat aplikasi ditutup. Tidak ada log isi percakapan.

## 4. Privasi

- Tidak ada analytics, crash reporting pihak ketiga, atau iklan. (Jika nanti butuh crash report: opt-in, tanpa data transaksi.)
- Foto struk: EXIF/GPS terbuang saat re-encode WebP.
- Ekspor CSV/PDF dibuat di cache dan dibagikan lewat share sheet; file sementara dihapus setelah dibagikan.

## 5. CI/CD & Kunci

- Keystore release dibuat sekali: `keytool -genkeypair -v -keystore pwal-release.keystore -alias pwal -keyalg RSA -keysize 4096 -validity 10000`.
- Simpan keystore + kedua password di password manager **dan** salinan offline. Kehilangan = tidak bisa update app (harus uninstall → data lokal hilang kecuali sudah di-backup).
- Secrets GitHub: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`. File keystore dihapus di akhir job.
- Repo sebaiknya **private**.

## 6. Keputusan Tertunda

- **SQLCipher** (`expo-sqlite` `useSQLCipher: true`) untuk enkripsi DB at-rest. Ditunda ke Phase 6 karena manajemen kunci (Keystore) dan dampaknya ke restore perlu dirancang; sampai saat itu mengandalkan sandbox Android + file-based encryption bawaan perangkat.

## 7. Checklist Rilis Keamanan

- [ ] App lock aktif & teruji (cold start, background > 60 dtk, gagal 5×)
- [ ] `FLAG_SECURE` aktif default
- [ ] Tidak ada `console.log` data sensitif di release
- [ ] Backup terenkripsi teruji: backup → hapus data → restore dengan passphrase benar/salah
- [ ] Secret GAS tidak ada di repo; endpoint menolak request tanpa secret
- [ ] APK release-signed; SHA-1 terdaftar di Google Cloud
