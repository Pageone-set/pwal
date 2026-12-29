# pwal — Personal Financial Tracker (Offline-First)

Aplikasi Android pribadi untuk mencatat keuangan: input manual, scan struk (OCR on-device),
tangkapan otomatis dari notifikasi bank/e-wallet dan email (via Google Apps Script), backup ke
Google Drive. **Local-first:** SQLite di HP adalah sumber kebenaran; jaringan hanya untuk
sinkronisasi opsional. Nama selalu huruf kecil: **pwal**. Package Android `com.pribadi.pwal`.

## Pengguna & logika bisnis

- **Persona (Setya):** network engineer + freelance graphic designer. Hampir semua transaksi
  cashless (QRIS harian) dan malas mencatat manual, jadi tangkapan otomatis + approve 1-klik
  lebih penting daripada form yang lengkap.
- **Akun seed** (`src/db/seed.ts`, id stabil `acc_*`, saldo awal 0 → isi lewat Sesuaikan Saldo):

  | Akun | type | role | provider |
  |---|---|---|---|
  | Livin' by Mandiri | BANK | PAYROLL (gaji + freelance) | MANDIRI |
  | SeaBank | BANK | HUB (transfer/top-up gratis) | SEABANK |
  | ShopeePay | EWALLET | DAILY (QRIS) | SHOPEEPAY |
  | DANA | EWALLET | DAILY (QRIS mikro) | DANA |
  | Tunai | CASH | SECONDARY | – |

- **Multi-hop transfer:** alur rutin `Livin' → SeaBank → ShopeePay/DANA`. Parser (Phase 3) WAJIB
  mendeteksi perpindahan antar akun sendiri sebagai `TRANSFER` (bukan `EXPENSE`), `admin_fee = 0`
  untuk jalur SeaBank, agar pengeluaran tidak terhitung ganda. Kalau dua tangkapan mewakili dua
  sisi transfer yang sama (keluar dari A, masuk ke B, nominal sama, ±10 menit), gabungkan jadi satu
  `TRANSFER`.

Dokumen wajib baca sebelum mengerjakan fitur/UI:

| Dokumen | Isi |
|---|---|
| `docs/00-design-critique.md` | Kritik UI Kit v1 + tabel kontras |
| `docs/01-PRD.md` | Scope, user stories, acceptance criteria |
| `docs/02-implementation-plan.md` | Fase 1.5–6, DoD |
| `docs/03-architecture.md` | Lapisan, alur data, ADR |
| `docs/04-rules.md` | Aturan kode, data, desain, copy (MUST/SHOULD) |
| `docs/05-security.md` | Threat model & kontrol |
| `docs/06-brand-guidelines.md` | Logo, warna, tipografi, suara |
| `docs/07-panduan-menjalankan-apk.md` | GitHub → CI → APK → instal, setelan pertama, Google Cloud, daftar uji |
| `src/theme/tokens.ts` | Satu-satunya sumber nilai desain (light + dark) |
| Kanvas "pwal UI Kit & Wireframe" | https://claude.ai/artifact/LoCThcFJoEiaGymQx9z8pp — komponen, nav bar, wireframe, 5 layar, pohon layer |

## Design system (ringkas — detail di `tokens.ts` & `06-brand-guidelines.md`)

Komponen hanya memakai kelas semantik (`bg-surface`, `text-ink-2`, `text-income`, ...) dari
`tailwind.config.js` → CSS variables yang diset `ThemeProvider`. Tidak ada hex di komponen.

- **Palet v2 "Paper & Coral"** (dipilih pemilik, menggantikan navy di brief awal). Light-first,
  dark mengikuti sistem.

  | Token | Light | Peran |
  |---|---|---|
  | `canvas` / `surface` | `#F6F4F1` / `#FFFFFF` | latar / kartu |
  | `subtle` / `line` | `#E4DED2` | Stone: track, chip, border |
  | `ink` / `ink-2` / `ink-3` | `#2C2C2C` / `#5E5850` / `#736D64` | teks |
  | `primary` / `hero` | `#141414` | tombol utama, hero card saldo |
  | `accent` | `#F95C4B` | Coral: FAB, Scan, titik logo. ≤5% layar. **Label di atasnya hitam**, bukan putih |
  | `link` | `#B8321F` | coral-ink untuk teks |

- **Semantik** = hue dari brief, digelapkan agar teks lolos WCAG AA (hex brief gagal sebagai teks):

  | Token | Light (bg) | Dark | Brief |
  |---|---|---|---|
  | `income` | `#047857` (`#ECFDF5`) | `#34D399` | Emerald `#10B981` (2.5:1 ✗) |
  | `expense` | `#BE123C` (`#FFF1F2`) | `#FB7185` | Rose `#EF4444` (3.8:1 ✗) |
  | `transfer` | `#B45309` (`#FFFBEB`) | `#FBBF24` | Amber `#F59E0B` (2.1:1 ✗) |
  | `pending` | `#4338CA` (`#EEF2FF`) | `#A5B4FC` | Indigo `#6366F1` |

  Warna tidak boleh jadi satu-satunya penanda: selalu sertakan `+`/`−`/panah atau label.
- **Tipografi:** Plus Jakarta Sans (Regular/Medium/SemiBold/Bold; ExtraBold hanya wordmark).
  **Semua nominal Rupiah WAJIB `fontVariant: ['tabular-nums']`** (komponen `AmountText`).
- **Layout:** Dashboard = Hero card (`hero`) berisi saldo bersih, label siklus (`28 Des – 27 Jan`),
  3 quick action (Transfer, Scan Struk, Inbox Pending + badge) → 2 kartu metrik (Pemasukan vs
  Pengeluaran siklus ini) → saldo per akun → transaksi terakhir. Bottom nav 4 tab (Dashboard,
  Inbox, Akun, Sync/Setting) + FAB tengah (`accent`, ikon hitam) untuk tambah/scan.
- **Logo final:** "p." versi gelap (`design/logo/final/`). Aset app di `assets/*.png` di-render
  dari SVG di folder itu.

## Perintah

```bash
npm ci                         # install sesuai lockfile
npx expo install <pkg>         # SELALU pakai ini untuk menambah paket (versi cocok SDK)
npx tsc --noEmit               # WAJIB lolos sebelum fase/tugas dianggap selesai
npm test                       # jest-expo: lib, parser, dedup, format backup + repositori vs SQLite asli (node:sqlite)
npx expo export --platform android --output-dir <tmp>   # cek bundling Metro/Babel/NativeWind
npx expo-doctor                # diagnosa config & versi
npm run prebuild               # expo prebuild --platform android --clean (generate android/)
npm run android                # expo run:android (butuh Android SDK + device/emulator)
```

Tidak bisa pakai Expo Go (ada native module: ML Kit, Google Sign-In). Gunakan development build
atau APK dari GitHub Actions.

## Stack (versi terpasang)

| Area | Paket |
|---|---|
| Runtime | Expo SDK **58** (`expo ~58.1.4`), React Native 0.88, React 19.3, TypeScript 6 |
| Navigasi | `expo-router` (routes di `src/app/`), typed routes aktif |
| Styling | NativeWind **4.2.7** + Tailwind 3 (v5 masih RC — jangan upgrade tanpa alasan) |
| DB | `expo-sqlite` (WAL, `SQLiteProvider` + `useSQLiteContext`) |
| Keamanan | `expo-local-authentication`, `expo-crypto` (UUID, SHA-256) |
| Struk | `expo-camera`, `expo-image-picker`, `expo-image-manipulator`, `expo-file-system` |
| OCR | `@react-native-ml-kit/text-recognition` (offline) |
| Google | `@react-native-google-signin/google-signin` + Drive REST v3 via `fetch` |
| Jaringan | `@react-native-community/netinfo` |

## Aturan Expo (CNG)

- **Jangan pernah edit `android/` atau `ios/` manual.** Folder itu di-generate oleh prebuild dan
  di-gitignore. Ubah native lewat `app.json` atau config plugin di `plugins/`.
- `plugins/withReleaseSigning.js` menyisipkan signing release dari env var ke `app/build.gradle`
  (fallback ke debug keystore). Jika template Gradle Expo berubah dan plugin melempar error,
  perbaiki regex-nya — jangan menonaktifkan plugin.
- API Expo berubah tiap SDK. Sebelum memakai API Expo, cek docs versi 58:
  `https://docs.expo.dev/versions/v58.0.0/` atau tipe di `node_modules/<pkg>/build/*.d.ts`.
- `expo-file-system`: pakai API baru `File` / `Directory` / `Paths`. API lama hanya lewat
  `expo-file-system/legacy` — hindari.
- Splash screen dikonfigurasi lewat plugin `expo-splash-screen`, bukan key `splash` (ditolak skema SDK 58).

## Struktur folder

```
src/
  app/            # HANYA route Expo Router (screen + _layout). Tanpa logika bisnis.
  components/     # UI reusable (BentoCard, AmountText, ...)            [Phase 2]
  features/       # per fitur: transactions/, accounts/, inbox/, receipts/, backup/
                  #   tiap fitur: hooks + screen components + logic murni   [Phase 2+]
  db/
    schema.ts     # tipe row, enum, DDL
    seed.ts       # 5 akun, kategori, settings default (id stabil)
    migrations.ts # migrasi via PRAGMA user_version
    client.ts     # nama DB, PRAGMA koneksi, initDatabase (onInit SQLiteProvider)
    maintenance.ts# wal_checkpoint(TRUNCATE) + prepareDatabaseForBackup
    repositories/ # SATU-SATUNYA tempat SQL ditulis                     [Phase 2]
  services/       # google/ (auth, drive), ocr/, receipts/, gas/         [Phase 3+]
  lib/            # util murni: paydayCycle.ts (ada), money, hash        [Phase 2]
  types/          # deklarasi global (css.d.ts)
plugins/          # Expo config plugins lokal
modules/          # native module lokal Kotlin: pwal-notifications [P3], pwal-crypto (PBKDF2) [P4]
gas-bridge/       # Code.gs (Google Apps Script), tidak ikut bundle/tsc     [Phase 3]
.github/workflows/build-android-apk.yml
```

Arah dependensi: `app → features → services/repositories → db/lib`. Screen tidak boleh
menulis SQL langsung.

## Aturan data (wajib)

- **Uang = INTEGER rupiah** (unit terkecil). Tidak ada REAL/float untuk nominal. Format di UI saja.
- **ID = TEXT UUID** (`Crypto.randomUUID()`), aman untuk backup/restore/merge.
- **Waktu = INTEGER epoch ms (UTC)**. Konversi ke zona Asia/Jakarta hanya saat tampilan/periode.
- `accounts.balance` adalah **cache**. Setiap insert/update/delete transaksi HARUS memperbarui
  saldo di dalam **satu transaksi SQL** yang sama (`withExclusiveTransactionAsync`, pakai `txn`).
- Efek saldo per tipe:
  - `INCOME`: `account += amount`
  - `EXPENSE`: `account -= amount + admin_fee`
  - `TRANSFER`: `account -= amount + admin_fee`, `to_account += amount`. Bukan pemasukan/pengeluaran;
    `admin_fee` dihitung sebagai pengeluaran kategori `cat_exp_fee` di statistik.
  - `ADJUSTMENT` ("Sesuaikan Saldo"): `amount` bertanda (+/−), `account += amount`.
    **Dikecualikan dari semua statistik** pemasukan/pengeluaran.
- Statistik periode memakai **Smart Payday Cycle** (`src/lib/paydayCycle.ts`, fungsi murni):
  - Default tgl **28 → 27** (`settings.payday_cycle_day = 28`). Hari > jumlah hari bulan → hari terakhir.
  - **Auto-shift weekend** (`auto_shift_weekend = 1`): awal di Sabtu → Jumat (−1), Minggu → Jumat (−2).
  - **Banner manual:** INCOME kategori `Gaji` (`cat_inc_salary`) bertanggal 24–28 yang masuk sebelum
    siklus baru dimulai → tampilkan "Gaji sudah masuk! Mulai siklus bulan baru hari ini?"
    (`shouldOfferNewCycle`). Jika diterima, tulis baris `payday_cycles` dengan
    `is_manual_override = 1`; override menggantikan awal siklus terhitung terdekat (±10 hari),
    sehingga siklus sebelumnya otomatis berakhir sehari sebelumnya. Tanpa API hari libur.
  - Kalender dihitung di Asia/Jakarta (UTC+7 tetap, tanpa DST).
- `withExclusiveTransactionAsync` membuka koneksi baru: `PRAGMA foreign_keys` di koneksi utama
  tidak berlaku di sana — set ulang di awal task jika butuh FK enforcement.
- Migrasi: forward-only, jangan ubah migrasi yang sudah rilis; tambah versi baru di `MIGRATIONS`.

## Auto-capture & inbox (pending_transactions)

Semua tangkapan otomatis masuk ke `pending_transactions` (staging). Impor **tidak pernah mengubah
saldo**; saldo baru berubah saat user Approve (membuat baris `transactions` dengan `source` dan
`external_id` yang sama). Status: `PENDING` | `APPROVED` | `IGNORED` | `DUPLICATE`.
Kolom `raw_text` (teks notifikasi/email) dan `confidence_score` (0..1) untuk review.

1. **Notification Listener (utama, real-time & offline)** — Phase 3. `NotificationListenerService`
   Android lewat native module lokal (Expo Modules API, Kotlin) + config plugin yang menambah
   `<service>` dengan permission `BIND_NOTIFICATION_LISTENER_SERVICE`. Hanya membaca notifikasi
   dari allowlist package (Livin', SeaBank, ShopeePay, DANA; nama package diverifikasi di HP,
   disimpan di satu konstanta). User harus mengaktifkan akses notifikasi secara manual di
   Setelan Android; app wajib menjelaskan alasannya dulu. `external_id` = SHA-256 dari
   package + waktu post + teks. Notifikasi lain tidak pernah disimpan.
2. **Gmail GAS Bridge (pelengkap & validasi)** — `gas-bridge/Code.gs` membaca email notifikasi
   dan menghasilkan `transactions_inbox.json` (lihat keputusan terbuka di bagian Drive).
   Jangan pernah memanggil Gmail API langsung dari APK.
- Dedup berlapis:
  1. Idempotency: `external_id` UNIQUE di `pending_transactions` dan `transactions` → `INSERT OR IGNORE`.
  2. Fuzzy: nominal sama & `|Δwaktu| ≤ 10 menit` (`DUPLICATE_WINDOW_MS`) terhadap `transactions`
     → status `DUPLICATE` + `matched_transaction_id`, user tetap bisa override.

## Struk & OCR

- Pipeline: kamera/galeri → `manipulateAsync` resize lebar maks 1200px → WebP kualitas 0.7
  (otomatis membuang EXIF/GPS) → OCR ML Kit → parser regex (TOTAL, tanggal, merchant) →
  prefill form → simpan file di `Paths.document/receipts/<sha256>.webp`.
- Nama file = hash SHA-256 isi file → dedup alami dan dasar sync inkremental.
- DB hanya menyimpan path + hash, **tidak pernah BLOB**.
- Parser OCR = fungsi murni di `src/services/ocr/parser.ts`, tanpa dependensi native (mudah dites).

## Backup & Sync Google Drive

- Scope: `https://www.googleapis.com/auth/drive.appdata` (folder tersembunyi khusus aplikasi).
- Backup DB: `prepareDatabaseForBackup(db)` (WAJIB: `PRAGMA wal_checkpoint(TRUNCATE)` + `quick_check`)
  → salin file `db.databasePath` → upload ke appDataFolder. Simpan N versi terakhir.
- Restore: unduh → validasi (`PRAGMA user_version` ≤ `LATEST_SCHEMA_VERSION`, `quick_check`)
  → tutup koneksi → ganti file → buka ulang + `initDatabase`. Selalu buat salinan lokal DB lama dulu.
- Foto struk: sync terpisah, inkremental berdasarkan `receipt_uploads.receipt_hash`, **hanya saat
  Wi-Fi** (NetInfo `type === 'wifi'`).
- Hindari token kedaluwarsa 7 hari: set OAuth consent screen ke **In production** (tidak perlu
  verifikasi untuk pemakaian pribadi; akan muncul layar "unverified app").
- **Diputuskan (Phase 3):** inbox email disajikan GAS sebagai **Web App (`doGet?key=`)**; APK tidak
  butuh scope Drive/Gmail. URL + secret disimpan di `expo-secure-store`; klien hanya mau mengirim
  secret ke URL `https://script.google.com/macros/s/…/exec` (`GAS_URL_RE`). GAS menyimpan inbox di
  file buatannya sendiri (scope `drive.file`). Panduan: `gas-bridge/README.md`.

## Keamanan

- Lock biometrik/PIN perangkat saat app dibuka dan saat kembali dari background (> 60 detik).
- `android.allowBackup = false`: data hanya keluar lewat backup kita sendiri.
- Jangan log nominal/merchant/isi email/isi notifikasi ke console di build release.
- Notification Listener hanya untuk package di allowlist; teks notifikasi lain dibuang di sisi native.
- Keystore & `google-services.json` tidak boleh di-commit (sudah di `.gitignore`).

## CI/CD

`.github/workflows/build-android-apk.yml` (push ke `main` / manual):
Node LTS → Java 17 Temurin → `npm ci` → `tsc --noEmit` → `expo prebuild --clean` →
`./gradlew assembleRelease` → artifact `pwal-<YYYYMMDD>-<sha7>.apk` (mode signing tercatat di job summary).

- Secrets: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`.
  Jika kosong → otomatis debug signing (ada warning di log).
- Default hanya ABI `arm64-v8a` (lebih cepat); universal via input `workflow_dispatch`.
- APK debug-signed dan release-signed **tidak bisa saling update** (signature beda) — uninstall dulu.
- Google Sign-In Android butuh SHA-1 keystore yang dipakai didaftarkan di Google Cloud (OAuth client Android).

## Catatan setup (jebakan yang sudah ditemui)

- `babel-preset-expo` harus ada di devDependencies (dipakai `babel.config.js` NativeWind), kalau tidak Metro gagal.
- `react-dom` dipin `19.3.0` agar cocok dengan `react` 19.3.0 (peer optional dari expo-router).
- `@react-native-ml-kit/text-recognition` belum teruji di New Architecture (warning expo-doctor).
  Berjalan lewat interop layer; jika build/runtime bermasalah di Phase 3, evaluasi alternatif.
- Plugin google-signin tanpa Firebase mewajibkan `iosUrlScheme`; nilai di `app.json` hanya placeholder (iOS tidak dipakai).
- SDK 58: `Tabs` + `BottomTabBarProps` diimpor dari `expo-router/js-tabs` (ekspor dari `expo-router` deprecated);
  tab bar kustom memakai `navigateToTab(route.key)`.
- Refresh data UI memakai bus `notifyDataChanged()` di `src/db/repositories/events.ts`, **bukan**
  `addDatabaseChangeListener`: update hook SQLite per koneksi, sedangkan mutasi saldo berjalan di koneksi
  `withExclusiveTransactionAsync`. Setiap fungsi repositori yang menulis WAJIB memanggil `notifyDataChanged`.
- Di koneksi exclusive `foreign_keys` mati, jadi repositori memvalidasi sendiri (akun via jumlah baris
  `UPDATE`, kategori via `SELECT`) dan menghapus referensi `matched_transaction_id` secara manual.
- **Auto-capture (Phase 3):**
  - Allowlist package + alias + alamat email pengirim ada di SATU tempat:
    `src/services/capture/providers.ts` (Code.gs punya salinan `PROVIDERS` email). Nama package
    `id.bmri.livin`, `id.co.bankbkemobile.digitalbank`, `com.shopee.id`, `id.dana` **belum
    diverifikasi di HP**.
  - Modul native lokal `modules/pwal-notifications` (Expo Modules, Kotlin). `<service>` listener
    dideklarasikan di AndroidManifest modul (di-merge Gradle), bukan config plugin. Native hanya
    menyimpan notifikasi dari allowlist (dikirim JS lewat `setAllowedPackages`) ke antrean
    `filesDir/pwal_captures.jsonl`; JS menguras antrean saat start/resume/event (`useCaptureSync`).
  - Android 13+ untuk APK sideload: user harus "Izinkan setelan terbatas" di Info aplikasi dulu.
  - Parser murni `src/services/capture/parser.ts`; keputusan dedup/gabung murni
    `src/lib/captureMatching.ts`: idempotensi `external_id` → gema lintas saluran (notif vs email,
    tipe+nominal sama, ±10 mnt → satu item) → gabung dua sisi transfer → duplikat transaksi → baru.
    Baris yang digabung disimpan `IGNORED` agar `external_id`-nya tidak diimpor lagi.
  - Fixture notifikasi/struk di `src/services/__tests__` adalah contoh representatif, bukan teks asli.
    Tambahkan sampel asli (anonim) begitu tersedia.
- **Backup (Phase 4):** `src/services/backup/`.
  - Format `pwal-backup-v1` (`format.ts`, murni + dites): magic + header JSON (jadi AAD GCM) + AES-256-GCM
    (`expo-crypto` native). Header berisi salt PBKDF2, jadi HP baru cukup passphrase.
  - Kunci: PBKDF2-SHA256 310k → disimpan di `expo-secure-store` (`keys.ts`); passphrase tidak pernah disimpan.
    Salt acak **per passphrase** (bukan per file) supaya backup otomatis jalan; IV acak per file.
    PBKDF2 via modul native lokal `modules/pwal-crypto` (Kotlin `PBKDF2WithHmacSHA256`); fallback
    `@noble/hashes` (hasil identik, tapi puluhan detik di Hermes). Jest butuh `@noble` di `transformIgnorePatterns`.
  - Snapshot = `db.serializeAsync()` setelah `prepareDatabaseForBackup`; byte header 18/19 diubah ke rollback
    (`toRollbackHeader`) karena DB in-memory tidak bisa WAL.
  - Restore **tanpa tukar file**: `deserializeDatabaseAsync` → `validateSnapshot` → salinan lokal DB lama di
    `Paths.document/backups/local/` (3 terakhir) → `backupDatabaseAsync` ke koneksi live → `initDatabase`
    → `notifyDataChanged` semua topik.
  - Drive: `src/services/google/drive.ts` (`expo/fetch`, multipart, retry 429/5xx, refresh token saat 401).
    File dibedakan lewat `appProperties.kind` (`db` | `receipt`); simpan 7 versi DB.
  - Foto struk dienkripsi sama, nama `receipt-<hash>.pwbk`, hanya Wi-Fi; setelah restore yang hilang diunduh
    ulang dan `receipt_path` diperbarui (`setReceiptPath`).
  - Google Sign-In: tanpa `webClientId` (cukup access token). Wajib OAuth client **Android** di Google Cloud
    dengan package `com.pribadi.pwal` + SHA-1 keystore yang menandatangani APK (debug dan release beda).
- **Rencana (Phase 5–6):** logika murni `src/lib/plans.ts` + `src/lib/reports.ts` (dites); SQL di
  `repositories/plans.ts` & `investments.ts`; layar di `src/features/plans/` (hub `/rencana`, `/anggaran`,
  `/tujuan`, `/tagihan`, `/utang`, `/investasi`, `/kekayaan`, `/laporan`). Masuk dari Dashboard (kartu
  Rencana), Akun (kartu kekayaan bersih), Sync (Rencana & laporan).
  - Topik bus baru `'plans'`. `PlanScheduler` (root) menjadwal ulang pengingat tagihan, cek alert anggaran
    (`budget_alerts`, sekali per level per siklus), dan menyimpan `net_worth_snapshots` siklus berjalan.
  - Tujuan = alokasi virtual (tidak memindah uang); jika `account_id` diisi, progres = saldo akun itu.
  - Tagihan menyimpan `next_due`; "lunas" = EXPENSE (opsional) + `next_due` maju, satu transaksi SQL.
  - Pembayaran utang dengan akun membuat EXPENSE `cat_exp_installment` / INCOME `cat_inc_other` untuk piutang;
    `deleteTransaction` mengosongkan `debt_payments.transaction_id` manual (FK mati di koneksi exclusive).
  - Investasi: `units` REAL (kuantitas, bukan uang), harga `price_e4` = rupiah ×10⁴ INTEGER, nilai INTEGER.
  - Kekayaan bersih di masa lalu (`computeNetWorth(db, at)`): saldo sekarang dikurangi efek transaksi setelah
    `at` (`balancesAt`), harga investasi terakhir ≤ at, pembayaran utang ≤ at.
  - Isi notifikasi tanpa nominal (tampil di lock screen). Ekspor CSV menetralkan formula injection.
- **Asisten AI (Phase 7):** `src/services/ai/` + `src/features/assistant/` (route `/tanya`, setelan di Sync).
  - Key milik pengguna (secure-store, tidak ikut backup). Preset `providers.ts`: Claude, OpenAI, Gemini, Lainnya
    (kompatibel OpenAI, HTTPS). ID model diambil dari `GET /models`, jangan di-hardcode (kecuali bawaan Claude).
  - Tiga format di `wire.ts`: Messages (Claude), **Responses** (OpenAI; model barunya menolak tools di Chat Completions),
    Chat Completions (Gemini/lainnya). Balasan diputar ulang apa adanya (thinking, reasoning terenkripsi, thought
    signature), jadi riwayat append-only dan system prompt tetap selama satu percakapan.
  - Alat di `tools.ts` hanya membaca; `draf_*` tidak menulis. Simpan hanya dari ketukan pengguna (`saveDraft`). Jangan
    menambah alat yang menulis langsung. Jangan kirim `note`, `raw_text`, struk, atau nama pihak piutang.
  - Percakapan hanya di memori (`session.ts`). Belum streaming: jawaban muncul utuh, langkahnya ditampilkan.
- **Motion:** semua animasi lewat `src/components/motion.tsx` (RN `Animated`, native driver kecuali width/height;
  satu value = satu driver). Animasi ditaruh di `Animated.View` yang hanya punya `style`, kelas NativeWind di View
  dalamnya. FAB + menu ada di `features/shared/FabMenu.tsx` (overlay di atas tab bar; Android mengabaikan sentuhan di
  luar batas parent). Inbox: `SwipeCard` menganimasikan keluar dulu (`leaving`), baru data diubah. Saldo Dashboard
  menghitung saat layar fokus lagi (`active={useIsFocused()}`).
- Navigasi mengikuti kanvas (Dashboard · Inbox · [FAB] · Akun · Sync), bukan daftar tab lama di
  `docs/02-implementation-plan.md` (Ringkasan · Akun · [+] · Analisis · Pengaturan).

## Status fase

- [x] **Phase 1** — fondasi: config Expo/NativeWind + token pwal, layer DB (schema, seed 5 akun,
  payday_cycles, migrasi, WAL checkpoint), `lib/paydayCycle.ts`, workflow CI.
- [x] **Phase 2** — font + komponen dasar, repositories + CRUD, bottom tabs + FAB, Dashboard,
  input INCOME/EXPENSE/TRANSFER, akun + Sesuaikan Saldo, banner siklus gaji, biometric lock.
  Belum diuji di HP/emulator (hanya tsc, jest, `expo export`).
- [x] **Phase 3** — Notification Listener, parser + deteksi transfer multi-hop, scan struk + OCR,
  `gas-bridge/Code.gs`, inbox + dedup. Belum diuji di HP: build Kotlin (tidak ada JDK/Android SDK
  lokal, cek di CI), spike ML Kit di New Architecture, nama package & teks notifikasi asli.
- [x] **Phase 4** — Google Sign-In, backup/restore DB terenkripsi, sync foto struk via Wi-Fi.
  Belum diuji di HP: OAuth client Android + SHA-1, build Kotlin `pwal-crypto`, upload/restore nyata.
  Backup otomatis hanya saat app dibuka (>24 jam); `expo-background-task` belum dipakai.
- [x] **Phase 5** — anggaran per kategori per siklus (+ notifikasi 80/100%), dana darurat & tujuan,
  tagihan rutin (H-3/H-0, tandai lunas → transaksi), utang/paylater/piutang. Migrasi v2.
- [x] **Phase 6** — investasi (harga manual), kekayaan bersih + grafik per siklus, laporan siklus,
  ekspor CSV/PDF, rekap harta SPT per 31 Des. Migrasi v3. SQLCipher & backup latar belakang belum.
  Phase 5–6 belum diuji di HP.
- [x] **Phase 7** — asisten AI dengan API key sendiri (tanya jawab + draf transaksi/anggaran). Teruji di HP dengan
  Gemini (`gemini-4-neon`); Claude, OpenAI, dan penyedia lain belum diuji dengan key asli.

Setiap fase selesai hanya jika `npx tsc --noEmit` lolos (dan bundling `expo export` berhasil).
