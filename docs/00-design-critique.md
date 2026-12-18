# Design Critique: pwal UI Kit v1.0

> **Update 18 Des 2026:** palet navy v1 diganti dengan palet v2 "Paper & Coral" berdasarkan referensi
> dari pemilik. Kritik usability, konsistensi, ukuran, dan logo di bawah tetap berlaku. Tabel kontras
> di bawah adalah warna v1; kontras v2 ada di `06-brand-guidelines.md §3.2` dan `src/theme/tokens.ts`.

> Sumber: `design/reference/pwal_ui_kit_v1.html` (salinan dari file yang kamu berikan).
> Metode: skill *design-critique* (first impression → usability → hierarchy → consistency → accessibility),
> kontras dihitung dengan rumus WCAG 2.1. Tahap desain: **refinement** (sudah ada token & prototipe).
> Catatan: pratinjau di browser tidak memuat Tailwind CDN (offline), jadi kritik visual dibaca dari kode.

## Overall Impression

Fondasinya kuat: palet navy "stabilitas keuangan", angka tabular, hero card + bento yang jelas, dan
alur unik aplikasi (inbox Gmail, OCR, rekonsiliasi) sudah punya tempat di UI. Peluang terbesar:
**aksesibilitas warna & ukuran** (banyak teks gagal WCAG AA dan terlalu kecil untuk Android),
**semantik warna yang bertabrakan** (biru = brand = link = transfer = OCR), dan **jargon teknis**
(GAS, WAL, SQLite, ML Kit) yang bocor ke pengguna.

## Usability

| # | Temuan | Severity | Rekomendasi |
|---|---|---|---|
| U1 | Tiga jalan ke "Scan": tombol hero *Scan Struk*, FAB tengah *scan-line*, dan tombol *Scan OCR* di form. FAB tidak bisa dipakai untuk catat manual/transfer. | 🔴 | FAB = **"+" Catat** → bottom sheet: *Scan Struk* (utama), *Manual*, *Transfer*. Hero action bar tetap sebagai shortcut. |
| U2 | Inbox Gmail tampil sebagai ikon **lonceng** + banner. Lonceng menjanjikan "notifikasi umum", padahal isinya transaksi yang butuh keputusan. | 🟡 | Ganti ikon jadi `inbox` dengan badge angka. Banner hanya muncul saat count > 0. |
| U3 | Tombol *Batal* (charcoal penuh) sama beratnya dengan *Simpan*. Risiko salah ketuk dan kehilangan input. | 🟡 | Batal = **secondary/ghost**, Simpan = primary. Batal dengan data terisi → konfirmasi "Buang perubahan?". |
| U4 | Saldo besar selalu terlihat. Aplikasi keuangan sering dibuka di tempat umum. | 🟡 | Toggle **sembunyikan nominal** (ikon mata) di hero; tersimpan di settings. |
| U5 | "+4.2% ▲" dan "+5% siklus ini" tanpa pembanding jelas. | 🟢 | Tulis "vs siklus lalu"; tap → detail. |
| U6 | Form transaksi di prototipe berupa baris read-only. Belum ada keypad nominal, pemilih tanggal, validasi, state error. | 🟡 | Komponen `AmountInput` (keypad numerik, format ribuan live), `Select`, `DateField`, pesan error inline. |
| U7 | Tidak ada empty state, loading, offline/sync error, konfirmasi hapus, undo. | 🟡 | Tambah ke component library (lihat design system → States). |
| U8 | "Sesuaikan Saldo" ada di hero total semua akun, padahal penyesuaian selalu per akun. | 🟡 | Pindah ke detail akun; hero Accounts cukup total. |

## Visual Hierarchy

- **Yang pertama menarik mata:** hero navy dengan saldo bersih. ✅ Benar untuk dashboard.
- **Alur baca:** sapaan → hero → bento in/out → banner inbox → aktivitas. Alurnya baik, tapi strip biru
  "Siklus" di atas hero bersaing dengan saldo. Kecilkan jadi label di dalam hero (teks putih 70%).
- **Penekanan:** semua pengeluaran berwarna merah. Pengeluaran harian itu normal; merah di mana-mana
  menimbulkan "alarm fatigue". Nominal pengeluaran di list pakai **ink** dengan tanda "−"; merah
  khusus untuk over-budget/error.
- Ornamen lingkaran tipis di hero cukup halus, pertahankan sebagai *signature* brand.

## Consistency

| Elemen | Masalah | Rekomendasi |
|---|---|---|
| Bahasa | Tab "Summary/Accounts/Analytics/Settings", "Offline Ready", "Pending GAS" bercampur dengan Bahasa Indonesia | Seluruh UI Bahasa Indonesia: **Ringkasan, Akun, Analisis, Pengaturan** |
| Jargon | "GAS Bridge", "SQLite WAL", "AppDataFolder", "ML Kit" tampil ke pengguna | Bahasa pengguna: "Dari Gmail", "Cadangan", "Google Drive", "Dibaca dari struk" |
| Warna biru | `#1783C1` dipakai untuk brand accent, link, chart, **transfer**, dan badge **OCR** | Transfer pakai warna sendiri (**indigo**); badge sumber (OCR/Gmail) netral |
| Badge sumber | GMAIL memakai warna *pending* (amber), padahal transaksi sudah disetujui | Amber khusus status "perlu konfirmasi"; badge sumber = abu + ikon |
| Radius | Campuran `rounded-xl/2xl/3xl/[22px]/[34px]` | 4 token radius saja: `sm 8, md 12, lg 16, xl 24` |
| Ukuran ikon | 3, 3.5, 4, 5, 6 (12–24px) | 3 ukuran: 16 / 20 / 24 |
| Tema | Kit **terang**, sedangkan spesifikasi & Phase 1 **dark-first** | Dua tema dari token yang sama; default ikut sistem (lihat design system) |

## Accessibility

**Kontras (WCAG 2.1 AA: teks normal ≥ 4.5, teks besar/ikon ≥ 3.0):**

| Pasangan | Rasio | Status | Pengganti |
|---|---|---|---|
| muted `#94A3B8` di putih | 2.56 | ❌ (dipakai untuk label 10–11px) | `#64748B` (4.76) untuk teks; `#94A3B8` hanya placeholder/disabled |
| muted `#94A3B8` di canvas | 2.37 | ❌ | idem |
| income `#0F9D58` di putih | 3.51 | ❌ teks kecil | `#0B7A43` (5.41) |
| income di incomeBg | 3.17 | ❌ | `#0B7A43` (4.89) |
| expense `#D93025` di expenseBg | 4.18 | ❌ | `#B42318` (5.76) |
| pending `#D97706` di putih | 3.19 | ❌ | `#B45309` (5.02) |
| pending di pendingBg | 2.86 | ❌ | `#B45309` (4.51) |
| blue `#1783C1` teks 11px ("Lihat semua") | 4.16 | ❌ | link `#136A9F` (5.85) |
| putih di strip biru 11px | 4.16 | ❌ | latar `#136A9F` (5.85) atau teks ≥ 14px bold |
| putih di navy | 11.14 | ✅ | — |
| charcoal di putih | 12.63 | ✅ | — |

- **Ukuran teks:** banyak 9–10px (badge, label nav, subtitle). Android merekomendasikan minimum
  **12sp**. Lantai baru: caption 12, overline/badge 11 (uppercase bold), tidak ada yang di bawah 11.
  Semua teks harus ikut *font scaling* sistem (jangan `allowFontScaling={false}`).
- **Touch target:** ikon tombol 36px (bell, `+ Akun`, segmented ~36px). Android minimum **48dp**:
  pakai `hitSlop` atau tinggi kontrol 48.
- **Status hanya dengan warna:** income/expense dibedakan warna saja di beberapa tempat. Selalu
  sertakan tanda (+/−) dan ikon arah.
- **Pembaca layar:** butuh `accessibilityLabel` untuk ikon tombol dan nominal dibaca utuh
  ("minus dua puluh delapan ribu rupiah").

## Logo (ringkas; detail di `docs/06-brand-guidelines.md`)

- Bentuk dompet + garis tren **generik**: terbaca sebagai ikon "analytics/chart" umum.
- Titik biru di pojok kanan atas **mirip notification dot** Android. Di launcher akan dikira ada notifikasi.
  Kontras titik biru di navy hanya 2.68.
- Stroke 2.2/40 menipis di 24px (status bar, notifikasi).
- Wordmark "pwal" = Plus Jakarta ExtraBold apa adanya: belum ada kustomisasi yang membuatnya *ownable*.

## What Works Well

- Palet navy + putih terasa tenang, serius, dan "aman": cocok untuk keuangan pribadi.
- **Tabular numerals** di semua nominal: kolom angka rapi. Pertahankan sebagai aturan wajib.
- Hero split (aksi Catat / Struk / Transfer di dalam kartu) mempercepat tugas utama.
- Staging banner Gmail dan pill "Struk terkompresi 84 KB" menjelaskan proses tanpa mengganggu.
- Payday cycle ditampilkan eksplisit ("25 Nov – 24 Des"). Ini diferensiator yang bagus.

## Priority Recommendations

1. **Perbaiki token warna & ukuran teks** — Ini dampak terbesar dengan biaya terkecil karena semua
   komponen mengambil dari token. Gunakan palet AA di tabel di atas, lantai teks 11/12px, target 48dp.
2. **Satukan entry point "Catat"** — FAB "+" membuka sheet (Scan/Manual/Transfer). Menghilangkan
   tiga tombol scan yang berbeda perilaku.
3. **Pisahkan semantik warna** — Transfer = indigo, brand blue = aksi/link, amber = hanya "butuh tindakan",
   merah = hanya negatif/over-budget. Badge sumber netral.
4. **Bahasa pengguna, bukan jargon** — Hapus GAS/WAL/SQLite/ML Kit dari UI; satu bahasa (Indonesia).
5. **Redesain logo** — Hilangkan notification-dot, pertebal stroke, buat bentuk yang unik di 24px.
