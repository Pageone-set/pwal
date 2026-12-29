# PRD — pwal: Personal Financial Tracker (Offline-First)

| | |
|---|---|
| Versi | 1.0 (draft) |
| Tanggal | 18 Des 2026 |
| Pemilik | Pemilik pribadi (single user) |
| Status | Phase 1 selesai (fondasi). Dokumen ini mengunci scope Phase 2–6 |
| Dokumen terkait | `00-design-critique.md`, `02-implementation-plan.md`, `03-architecture.md`, `04-rules.md`, `05-security.md`, `06-brand-guidelines.md` |

## 1. Ringkasan

pwal adalah aplikasi Android pribadi untuk mencatat, merekonsiliasi, dan memahami arus uang.
Semua data tinggal di HP (SQLite). Internet hanya dipakai untuk tiga hal opsional: menarik
transaksi dari email bank (via Google Apps Script), mencadangkan ke Google Drive, dan menyinkronkan
foto struk. Tidak ada server milik sendiri, iklan, atau pelacakan.

## 2. Masalah

1. Transaksi tersebar di banyak bank dan e-wallet. Mencatat manual itu melelahkan, jadi pencatatan berhenti.
2. Aplikasi pencatat umum butuh akun cloud dan mengirim data keuangan ke server pihak ketiga.
3. Saldo di aplikasi cepat melenceng dari saldo asli. Tanpa cara rekonsiliasi yang rapi, pengguna kehilangan kepercayaan.
4. Periode bulanan kalender tidak cocok dengan siklus gaji (gajian tanggal 28, maju ke Jumat bila jatuh di akhir pekan).

## 3. Tujuan & Non-Goal

**Tujuan**
- G1. Mencatat transaksi dalam ≤ 10 detik (manual) / ≤ 15 detik (scan struk).
- G2. ≥ 70% transaksi bank/e-wallet masuk otomatis lewat inbox Gmail (cukup di-approve).
- G3. Saldo di aplikasi bisa disamakan dengan saldo asli dalam 1 langkah, tanpa merusak statistik.
- G4. Data tidak pernah hilang: backup terenkripsi otomatis dan restore teruji.
- G5. Aplikasi 100% bisa dipakai tanpa internet.

**Non-goal (v1)**
- Multi-user / berbagi dompet, versi iOS, versi web.
- Koneksi langsung ke API bank (open banking) atau membaca SMS.
- Saran investasi. Aplikasi hanya mencatat dan menghitung.
- Sinkronisasi real-time antar-perangkat (hanya backup/restore).

## 4. Persona

**"Pengguna utama"**: karyawan bergaji bulanan, memakai 1–3 rekening bank dan 2–4 e-wallet, belanja
harian dengan QRIS/e-wallet, ingin tahu sisa uang sampai gajian berikutnya, peduli privasi, nyaman
sideload APK.

## 5. User Stories & Acceptance Criteria

### Epic A — Akun & Transaksi (Phase 2)
| ID | Story | Acceptance criteria |
|---|---|---|
| A1 | Sebagai pengguna, aku menambah akun (Bank/E-wallet/Tunai) dengan saldo awal | Saldo awal tercatat sebagai `ADJUSTMENT` "Saldo awal"; tidak masuk statistik |
| A2 | Aku mencatat pemasukan/pengeluaran | Nominal wajib > 0; akun & kategori wajib; tanggal default sekarang; saldo akun berubah atomik |
| A3 | Aku mencatat transfer antar akun dengan biaya admin | Sumber ≠ tujuan; saldo sumber −(nominal+admin), tujuan +nominal; admin masuk statistik kategori "Biaya Admin"; transfer tidak dihitung sebagai pemasukan/pengeluaran |
| A4 | Aku mengedit/menghapus transaksi | Saldo dikoreksi dalam 1 transaksi SQL; hapus memakai konfirmasi + **Undo 5 detik** |
| A5 | Aku menyesuaikan saldo akun ke saldo asli | Input "saldo sebenarnya"; app membuat `ADJUSTMENT` = selisih; statistik siklus tidak berubah |
| A6 | Aku melihat daftar transaksi dengan filter | Filter akun, kategori, tipe, rentang; cari merchant/catatan; grup per hari |

### Epic B — Dashboard (Phase 2)
| ID | Story | Acceptance criteria |
|---|---|---|
| B1 | Aku melihat total saldo bersih | Jumlah semua akun aktif; bisa disembunyikan (ikon mata) |
| B2 | Aku melihat pemasukan vs pengeluaran siklus gajian | Periode dari `payday_cycle_day` (default 28, auto-shift weekend, banner "Gaji sudah masuk" untuk override); `ADJUSTMENT` & transfer dikecualikan |
| B3 | Aku melihat badge inbox | Angka = jumlah `pending_transactions` berstatus PENDING; tap → Inbox |

### Epic C — Keamanan (Phase 2)
| ID | Story | Acceptance criteria |
|---|---|---|
| C1 | Aplikasi terkunci biometrik/PIN perangkat | Saat buka dan kembali dari background > 60 dtk; fallback ke kredensial perangkat |
| C2 | Isi aplikasi tidak bocor ke screenshot/recent apps | `FLAG_SECURE` aktif (bisa dimatikan di pengaturan) |

### Epic D — Scan Struk (Phase 3)
| ID | Story | Acceptance criteria |
|---|---|---|
| D1 | Aku memotret/memilih struk | Gambar di-resize lebar ≤ 1200px, WebP q0.7, EXIF terbuang; target ≤ 150 KB |
| D2 | Nominal, tanggal, merchant terisi otomatis | OCR offline; field hasil OCR ditandai "dari struk" dan bisa diedit; OCR gagal → form kosong, foto tetap terlampir |
| D3 | Struk yang sama tidak tersimpan dua kali | Nama file = SHA-256; hash sama → pakai file yang ada + peringatan |

### Epic E — Inbox Gmail (Phase 3)
| ID | Story | Acceptance criteria |
|---|---|---|
| E1 | Transaksi dari email bank muncul di Inbox | Parser GAS untuk BCA, Mandiri, BRI, GoPay, OVO, DANA, ShopeePay |
| E2 | Tidak ada duplikat | `external_id` unik; nominal sama ±10 menit → tandai "Kemungkinan duplikat" |
| E3 | Aku approve/tolak/edit sebelum masuk | Saldo tidak berubah sebelum approve; approve massal tersedia |
| E4 | Akun disarankan otomatis | Pemetaan provider → akun disimpan setelah approve pertama |

### Epic F — Backup & Sync (Phase 4)
| ID | Story | Acceptance criteria |
|---|---|---|
| F1 | Aku login Google sekali | Scope minimum (`drive.appdata`); token tidak kedaluwarsa mingguan |
| F2 | Backup DB manual & harian otomatis | WAL checkpoint → enkripsi → upload; simpan 7 versi; status & waktu terakhir terlihat |
| F3 | Restore dari backup | Pilih versi; validasi skema & integritas; DB lama disalin lokal dulu; app reload |
| F4 | Foto struk tersinkron hemat kuota | Hanya Wi-Fi; inkremental berdasarkan hash; bisa dimatikan |

### Epic G — Anggaran & Tujuan (Phase 5)
| ID | Story | Acceptance criteria |
|---|---|---|
| G1 | Anggaran per kategori per siklus | Progress bar; peringatan 80% & 100% (notifikasi lokal) |
| G2 | Dana darurat | Target = rata-rata pengeluaran 3 siklus × N bulan (3/6/12, bisa diubah); progress & estimasi tercapai |
| G3 | Tujuan tabungan (sinking fund) | Nama, target, tenggat, setoran per siklus yang disarankan |
| G4 | Tagihan rutin & pengingat | Listrik, BPJS, cicilan, langganan; notifikasi H-3 & H-0; tandai lunas → buat transaksi |
| G5 | Utang/piutang & paylater | Pihak, nominal, jatuh tempo, cicilan; masuk ke kekayaan bersih |

### Epic H — Investasi & Laporan (Phase 6)
| ID | Story | Acceptance criteria |
|---|---|---|
| H1 | Catat aset investasi | Reksa dana, saham, emas, deposito, SBN, kripto; unit, harga beli, harga terkini (manual) |
| H2 | Kekayaan bersih | Aset (akun + investasi + piutang) − kewajiban; grafik per siklus |
| H3 | Ekspor | CSV transaksi; ringkasan PDF per siklus; rekap harta untuk SPT tahunan |

### Epic I — Asisten AI (Phase 7)
| ID | Story | Acceptance criteria |
|---|---|---|
| I1 | Aku memakai AI pilihanku dengan API key sendiri | Claude, OpenAI, Gemini, atau alamat HTTPS yang kompatibel OpenAI; daftar model diambil dari penyedia; key di Keystore, tidak ikut backup |
| I2 | Aku bertanya soal keuanganku | Angka berasal dari alat baca lokal; catatan, struk, isi notifikasi/email, dan nama di piutang tidak dikirim |
| I3 | Aku mencatat lewat obrolan | AI hanya membuat draf transaksi/anggaran; data berubah setelah aku menekan Simpan |
| I4 | App tetap utuh tanpa AI | Fitur mati sampai diatur; tanpa internet hanya layar obrolan yang gagal, dengan pesan jelas |

## 6. Kebutuhan Non-Fungsional

| Kategori | Target |
|---|---|
| Performa | Cold start ≤ 2 dtk (perangkat menengah); daftar 10.000 transaksi scroll 60fps (FlashList); query dashboard ≤ 50 ms |
| Offline | Semua fitur Epic A–E (kecuali tarik Gmail) & G–H berfungsi tanpa jaringan |
| Ukuran | APK arm64 ≤ 45 MB; rata-rata struk ≤ 150 KB |
| Keandalan | Tidak ada kehilangan data saat crash (transaksi SQL atomik, WAL) |
| Aksesibilitas | WCAG 2.1 AA kontras; target sentuh 48dp; dukung font scaling 200% |
| Privasi | Tidak ada analytics/telemetry pihak ketiga; data keluar HP hanya ke Drive milik pengguna |
| Lokalisasi | Bahasa Indonesia; format `Rp 1.234.567`; zona Asia/Jakarta |

## 7. Metrik Keberhasilan (dicatat lokal, tidak dikirim)

- Hari aktif mencatat per minggu ≥ 5.
- % transaksi dari inbox yang di-approve tanpa edit ≥ 80% (kualitas parser).
- Selisih rekonsiliasi rata-rata per akun per siklus turun dari waktu ke waktu.
- Backup sukses terakhir ≤ 48 jam (ditampilkan sebagai health indicator).

## 8. Risiko & Mitigasi

| Risiko | Dampak | Mitigasi |
|---|---|---|
| Format email bank berubah | Inbox kosong / salah nominal | Parser modular per bank + fixture test; item gagal parse masuk "Perlu ditinjau" dengan snippet |
| ML Kit belum teruji di New Architecture | Scan gagal build/crash | Spike di awal Phase 3; fallback: input manual + foto tetap tersimpan |
| Token Google kedaluwarsa (consent "Testing") | Backup berhenti diam-diam | Consent screen "In production"; health indicator backup |
| Kehilangan HP | Data hilang | Backup harian terenkripsi + passphrase backup terpisah |
| Keystore CI hilang | Tidak bisa update APK | Simpan keystore + password di password manager; dokumentasi di `05-security.md` |

## 9. Keputusan Terbuka

1. **Transport inbox GAS**: Web App `doGet` + secret (rekomendasi) vs file Drive + scope `drive.readonly`.
2. **Tema default**: ikut sistem (rekomendasi) vs selalu gelap vs selalu terang.
3. ~~**Logo final**~~ → diputuskan: "p." versi gelap (`design/logo/final/pwal-logo.svg`).
4. **Arti nama "pwal"**: dokumen brand mengasumsikan *Personal WALlet*. Konfirmasi atau beri makna lain.
