# Arsitektur — pwal

## 1. Konteks Sistem

```mermaid
flowchart LR
  subgraph HP["HP Android (sumber kebenaran)"]
    APP["pwal APK<br/>React Native + Expo"]
    DB[("SQLite WAL<br/>pwal.db")]
    FS[["receipts/*.webp"]]
    APP --- DB
    APP --- FS
  end
  subgraph Google["Akun Google milik pengguna"]
    GM["Gmail<br/>(email notifikasi bank)"]
    GAS["Apps Script<br/>gas-bridge/Code.gs"]
    DRV[("Drive<br/>appDataFolder")]
  end
  GM -->|trigger 15 mnt| GAS
  GAS -->|"inbox JSON (HTTPS + secret)"| APP
  APP -->|"backup terenkripsi + struk (Wi-Fi)"| DRV
  DRV -->|restore| APP
```

Tidak ada server pwal. Semua komunikasi keluar HP hanya ke akun Google milik pengguna sendiri.

## 2. Lapisan Aplikasi

```
src/
  app/          ROUTES (Expo Router)       — komposisi layar, tanpa SQL, tanpa logika bisnis
  features/     FITUR                      — hook + komponen layar per domain
  components/   UI KIT                     — primitives dari design system, tanpa akses data
  services/     INTEGRASI                  — google/, drive/, gas/, ocr/, receipts/, backup/, lock/
  db/           PERSISTENSI                — schema, migrations, client, maintenance, repositories/
  lib/          LOGIKA MURNI               — money, period, balance, dedup, receipt-parser (100% testable)
  theme/        TOKEN                      — tokens.ts (sumber tunggal nilai desain)
```

Aturan dependensi (ditegakkan lewat review & ESLint `import/no-restricted-paths`):

```
app ─▶ features ─▶ services ─▶ db ─▶ lib
          │            └──────────▶ lib
          └─▶ components ─▶ theme
```

- `lib/` tidak boleh import apa pun dari React Native/Expo.
- `components/` tidak boleh import `db/` atau `services/`.
- Hanya `db/repositories/` yang menulis SQL.

## 3. Struktur Fitur (contoh `features/transactions`)

```
features/transactions/
  hooks/useTransactions.ts      # baca + subscribe perubahan DB
  hooks/useSaveTransaction.ts   # validasi → repository → toast/undo
  components/TransactionForm.tsx
  components/TransactionRow.tsx
  validation.ts                 # skema validasi (zod) murni
```

## 4. Alur Data Kritis

### 4.1 Simpan transaksi (atomik)
```mermaid
sequenceDiagram
  participant UI as TransactionForm
  participant H as useSaveTransaction
  participant R as transactionsRepo
  participant DB as SQLite
  UI->>H: submit(form)
  H->>H: validate (zod) + lib/balance.effects()
  H->>R: create(tx)
  R->>DB: withExclusiveTransactionAsync
  DB-->>DB: PRAGMA foreign_keys=ON
  DB-->>DB: INSERT transactions
  DB-->>DB: UPDATE accounts SET balance = balance + Δ (per efek)
  DB-->>R: commit
  R-->>H: tx
  H-->>UI: toast "Tersimpan" (+ Undo untuk hapus)
```
`lib/balance.ts` mengembalikan daftar efek `{accountId, delta}` untuk tipe apa pun. Create/update/delete
memakai fungsi yang sama: update = balik efek lama + terapkan efek baru.

### 4.2 Inbox Gmail
```
Gmail ─▶ GAS (parse per provider, label processed) ─▶ JSON {items[], generated_at}
   ─▶ APK fetch ─▶ validasi skema (zod) ─▶ INSERT OR IGNORE pending_transactions (external_id)
   ─▶ fuzzy match vs transactions (amount sama, |Δt| ≤ 10 mnt) ─▶ status PENDING / DUPLICATE
   ─▶ user approve ─▶ transactionsRepo.create(source='GMAIL_GAS', external_id) ─▶ pending.status=APPROVED
```

### 4.3 Backup / Restore
```
Backup : wal_checkpoint(TRUNCATE) ─▶ quick_check ─▶ salin pwal.db ke cache
         ─▶ gzip ─▶ AES-256-GCM (kunci dari passphrase, PBKDF2/Argon2) ─▶ upload appDataFolder
         ─▶ simpan meta {schema_version, created_at, sha256} ─▶ rotasi (simpan 7)
Restore: download ─▶ verifikasi sha256 ─▶ dekripsi ─▶ buka sebagai DB sementara
         ─▶ cek user_version ≤ LATEST & quick_check ─▶ tutup DB aktif ─▶ salin DB lama ke backups/local
         ─▶ ganti file ─▶ hapus -wal/-shm ─▶ buka ulang + initDatabase ─▶ reload app
```

## 5. Model Data

Skema v1 (Phase 1) ada di `src/db/schema.ts`. Ringkas:

```mermaid
erDiagram
  accounts ||--o{ transactions : "account_id"
  accounts ||--o{ transactions : "to_account_id (TRANSFER)"
  categories ||--o{ transactions : "category_id"
  transactions ||--o| pending_transactions : "matched_transaction_id"
  accounts ||--o{ pending_transactions : "suggested_account_id"
  transactions }o--o| receipt_uploads : "receipt_hash"
  settings
```

Rencana v2–v3 (Phase 5–6): `budgets`, `goals`, `goal_contributions`, `recurring_bills`, `debts`,
`debt_payments`, `investments`, `investment_prices`, `net_worth_snapshots`, `provider_account_map`.

## 6. State & Re-render

- Sumber kebenaran = SQLite. Tidak ada store global yang menduplikasi data.
- Hook baca memakai `addDatabaseChangeListener` (aktifkan `enableChangeListener`) untuk invalidasi per tabel.
- State UI sementara (form, sheet) = state lokal komponen.
- Preferensi UI yang sering dibaca (tema, sembunyikan saldo) di-cache di memory dari tabel `settings`.

## 7. Theming

- `src/theme/tokens.ts` = satu-satunya tempat nilai desain (warna light/dark, radius, spacing, tipografi).
- `global.css` mendefinisikan CSS variables `:root` (light) dan `.dark` (dark). `tailwind.config.js`
  memetakan kelas (`bg-surface`, `text-ink`, ...) ke variabel. Komponen hanya memakai kelas semantik.
- Mode: `system` (default) / `light` / `dark`, disimpan di `settings.theme_mode`.

## 8. Build & Rilis

```
push main ─▶ GitHub Actions: npm ci ─▶ tsc ─▶ (test) ─▶ expo prebuild --clean
          ─▶ gradlew assembleRelease (signing dari secrets, fallback debug)
          ─▶ artifact pwal-YYYYMMDD-sha7-<release|debug>.apk
```
`versionCode` dinaikkan manual di `app.json` setiap rilis yang dipasang (atau dari `github.run_number`).

## 9. Keputusan Arsitektur (ADR ringkas)

| # | Keputusan | Alasan | Konsekuensi |
|---|---|---|---|
| ADR-1 | Local-first SQLite, tanpa backend | Privasi, offline, biaya nol | Tidak ada sync multi-device real-time |
| ADR-2 | Gmail via Apps Script, bukan Gmail API di APK | Hindari restricted scope & token 7 hari | Parser hidup di GAS; perlu deploy script manual |
| ADR-3 | Uang INTEGER rupiah, ID UUID, waktu epoch ms | Presisi, merge-safe, zona waktu jelas | Format di UI saja |
| ADR-4 | `accounts.balance` = cache yang dijaga transaksi SQL | Dashboard cepat | Wajib lewat repository; ada fungsi `recomputeBalances()` untuk perbaikan |
| ADR-5 | Expo CNG + config plugin, `android/` tidak di-commit | Upgrade SDK mudah | Kustom native harus lewat plugin |
| ADR-6 | NativeWind 4 + CSS variables untuk tema | Satu set kelas untuk light/dark | Tergantung NativeWind 4 (v5 masih RC) |
| ADR-7 | Backup terenkripsi di sisi klien | Drive tidak bisa membaca isi | Passphrase hilang = backup tak bisa dibuka |
| ADR-8 | Asisten AI memakai key milik pengguna, langsung dari HP ke penyedia | Tanpa server sendiri, bebas pilih AI | Data yang relevan keluar dari HP saat bertanya; tiga format API dirawat di `services/ai/wire.ts` |
| ADR-9 | AI hanya membaca + membuat draf | Jawaban AI atau teks merchant berbahaya tidak bisa mengubah saldo | Setiap perubahan butuh satu ketukan |
