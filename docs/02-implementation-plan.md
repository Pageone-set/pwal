# Implementation Plan — pwal

Prinsip: setiap fase menghasilkan APK yang bisa dipasang dan dipakai. Definition of Done (DoD) **setiap fase**:
`npx tsc --noEmit` lolos · `npx expo export --platform android` sukses · unit test logika murni lolos ·
build GitHub Actions hijau · checklist fase dicentang di `CLAUDE.md`.

## Phase 1 — Fondasi ✅ (selesai)
Expo SDK 58 + Router + NativeWind 4, schema/migrasi SQLite (WAL), helper `wal_checkpoint`,
config plugin signing, workflow APK.

## Phase 1.5 — Design System di kode (berikutnya, ±1 hari)
| # | Tugas | File |
|---|---|---|
| 1 | Rename app ke **pwal** (nama, slug, scheme, package `com.pribadi.pwal`) | `app.json` |
| 2 | Token terang + gelap sebagai CSS variables NativeWind; `tailwind.config.js` membaca variabel | `global.css`, `tailwind.config.js`, `src/theme/tokens.ts` |
| 3 | Bundle font Plus Jakarta Sans (offline) via `expo-font` config plugin | `assets/fonts/`, `app.json` |
| 4 | Ikon: `lucide-react-native` + `react-native-svg` | `src/components/ui/Icon.tsx` |
| 5 | Primitives: `Text` (varian tipografi + tabular), `Button`, `IconButton`, `Card`, `Chip`, `SegmentedControl`, `ListRow`, `AmountText`, `Toast`, `BottomSheet`, `EmptyState`, `Skeleton` | `src/components/ui/*` |
| 6 | Util uang & tanggal: `formatRupiah`, `parseRupiahInput`, `getPaydayCycle(date, day)` + unit test (jest-expo) | `src/lib/money.ts`, `src/lib/period.ts` |
| 7 | Asset logo terpilih → icon, adaptive icon, splash, monochrome | `assets/` |

## Phase 2 — CRUD & UI inti (±4–5 hari)
| # | Tugas | Catatan |
|---|---|---|
| 1 | Repositories: `accounts`, `categories`, `transactions`, `settings` | Semua SQL di sini; mutasi saldo di `withExclusiveTransactionAsync` |
| 2 | `balance.ts`: fungsi murni efek saldo per tipe + unit test | Satu sumber kebenaran rumus saldo |
| 3 | Data hooks: `useQuery`-style kecil berbasis `addDatabaseChangeListener` | Tanpa library state global dulu |
| 4 | Navigasi: tabs **Ringkasan · Akun · [+] · Analisis · Pengaturan** | FAB tengah membuka sheet Catat |
| 5 | Dashboard bento | Hero saldo (hide toggle), in/out siklus, banner inbox, 5 transaksi terakhir |
| 6 | Form transaksi | Segmented tipe, `AmountInput` keypad, akun, kategori, tanggal, catatan, admin fee (transfer) |
| 7 | Akun: daftar, detail, tambah/edit/arsip, **Sesuaikan Saldo** | Saldo awal = ADJUSTMENT |
| 8 | Daftar transaksi + filter + cari | FlashList, grup per hari |
| 9 | App lock biometrik + `FLAG_SECURE` | Lihat `05-security.md` |

## Phase 3 — Struk, OCR, Inbox Gmail (±5 hari)
| # | Tugas | Catatan |
|---|---|---|
| 0 | **Spike ML Kit** di New Architecture (build CI + device) | Gate: jika gagal → evaluasi alternatif sebelum lanjut |
| 1 | Pipeline struk: picker/kamera → resize 1200 → WebP 0.7 → SHA-256 → simpan `receipts/<hash>.webp` | `expo-image-manipulator`, `expo-crypto`, `expo-file-system` (API baru) |
| 2 | OCR + `parseReceipt(text)` murni + 20+ fixture struk Indonesia | TOTAL/JUMLAH/GRAND TOTAL, format `1.234.567` / `1,234,567`, tanggal dd/mm/yy |
| 3 | `gas-bridge/Code.gs`: query Gmail per provider, parser per bank, label `pwal/processed`, tulis inbox JSON | Trigger tiap 15 menit; idempotent via message id |
| 4 | Transport inbox (keputusan PRD §9.1) | Rekomendasi: Web App `doGet?key=` |
| 5 | Impor ke `pending_transactions` + dedup (external_id + fuzzy ±10 menit) | Unit test dedup |
| 6 | Layar Inbox: approve/tolak/edit, approve massal, pemetaan provider → akun | |

## Phase 4 — Google Drive Backup & Sync (±4 hari)
| # | Tugas | Catatan |
|---|---|---|
| 1 | Google Sign-In (scope `drive.appdata`), simpan status login | OAuth client Android dengan SHA-1 keystore release |
| 2 | Drive client tipis (`fetch`): list/upload multipart/download/delete di `appDataFolder` | Retry + backoff |
| 3 | Backup: checkpoint → `quick_check` → salin → enkripsi AES-256-GCM → upload → rotasi 7 versi | Passphrase backup (lihat security) |
| 4 | Restore: download → dekripsi → validasi skema/integritas → swap file → reopen | Salinan DB lama di `backups/local/` |
| 5 | Jadwal harian: `expo-background-task` (best-effort) + backup saat app dibuka jika > 24 jam | |
| 6 | Sync struk Wi-Fi only via NetInfo; tabel `receipt_uploads` | |

## Phase 5 — Anggaran, Dana Darurat, Tujuan, Tagihan, Utang (±5 hari)
Migrasi v2: `budgets`, `goals`, `goal_contributions`, `recurring_bills`, `debts`, `debt_payments`.
Notifikasi lokal (`expo-notifications`) untuk anggaran & tagihan.

## Phase 6 — Investasi, Kekayaan Bersih, Laporan (±4 hari)
Migrasi v3: `investments`, `investment_prices`, `net_worth_snapshots`. Ekspor CSV/PDF (`expo-print`, `expo-sharing`).

## Testing Strategy (ringkas)

| Lapisan | Alat | Cakupan |
|---|---|---|
| Logika murni (`lib/`, parser OCR, dedup, balance, period) | `jest-expo` | ≥ 90% |
| Repository | jest + SQLite in-memory (`better-sqlite3` adapter di test) | jalur saldo kritis |
| GAS parser | fixture email `.txt` + runner Node (logika parser ditulis agar bisa di-`require`) | semua provider |
| UI | Manual QA checklist per fase di device fisik | alur utama |

## Urutan & Ketergantungan

```
P1 ─▶ P1.5 ─▶ P2 ─┬─▶ P3 (spike ML Kit dulu)
                  └─▶ P4 (bisa paralel dengan P3 setelah P2)
P2 ─▶ P5 ─▶ P6
```
