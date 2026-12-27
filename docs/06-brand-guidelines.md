# Brand Guidelines — pwal (v2 "Paper & Coral")

> v2 menggantikan identitas navy v1. Sumber palet: dua referensi dari pemilik
> (Paper `#F6F4F1` · Stone `#E4DED2` · Coral `#F95C4B` · Black, dan gaya industrial
> `#2C2C2C` · `#B5B5B5` · `#F6F6F6` · `#EC5748`). Aset v1 diarsipkan di `design/logo/v1-navy/`.

## 1. Esensi Brand

| | |
|---|---|
| Nama | **pwal**, selalu huruf kecil. *(Asumsi makna: **P**ersonal **WAL**let. Konfirmasi.)* |
| Janji | "Uangmu tercatat rapi, datamu tetap milikmu." |
| Pilar | **Stabil** (tenang, tidak menghakimi) · **Privat** (offline, tanpa server) · **Praktis** (cepat, otomatis) |
| Rasa visual | Kertas buku catatan yang hangat, tinta hitam tegas, satu titik coral untuk hal penting. Bergaya editorial dan industrial, bukan "bank". |
| Bukan | Biru korporat, gradien, neon, gamifikasi, merah yang menakut-nakuti |

## 2. Logo

### 2.1 Konsep inti: **Titik** (the dot)

Titik coral adalah aset brand terpenting. Di dalam kalimat, titik berarti *selesai*: transaksi sudah
**tercatat**. Titik muncul di logo, di wordmark (`pwal.`), dan sebagai indikator "butuh perhatian" di UI.

### 2.2 Opsi (file di `design/logo/v2/`)

| Opsi | Konsep | Penilaian |
|---|---|---|
| **D — p. (Titik)** ✅ **FINAL** (versi gelap, dipilih 18 Des 2026) | Huruf **p** geometris + titik coral di garis dasar. Membentuk "p." seperti singkatan yang sudah selesai ditulis | Paling sederhana dan *ownable*. Satu konsep dipakai di icon dan wordmark. Terbaca di 24px dan di launcher terang maupun gelap |
| A — Koin-p v2 | p dengan koin coral di dalam mangkuknya, di atas kotak hitam | Kuat dan dekat dengan v1 (kontinuitas). Titik "terkurung" sehingga tidak bisa jadi elemen wordmark |
| B — Tumpuk | Tiga kartu bertumpuk miring: Paper, Stone, Coral (gaya referensimu) | Sangat cocok dengan referensi, tetapi terbaca sebagai ikon "layers/menu". **Dipakai sebagai motif grafis** (onboarding, cover), bukan logo |
| C — Struk | Struk kertas dengan baris total hitam di atas latar coral | Paling literal (scan struk), tetapi mengecilkan aplikasi menjadi sekadar "pemindai struk" |

### 2.3 Set final (opsi D, versi gelap)

Logo utama = **`design/logo/final/pwal-logo.svg`** (p. Paper di atas hitam, titik coral). Aset aplikasi
di-render dari `design/logo/final/*.svg` ke `assets/*.png` (1024px):

| Aset app | Sumber |
|---|---|
| `assets/icon.png` | `final/icon.svg` (full-bleed hitam, launcher yang memotong sudut) |
| `assets/android-icon-foreground.png` | `final/adaptive-foreground.svg` (glyph di safe zone 66/108) |
| `assets/android-icon-background.png` | `final/adaptive-background.svg` (hitam `#141414`) |
| `assets/android-icon-monochrome.png` | `final/adaptive-monochrome.svg` (themed icon Android 13) |
| `assets/splash-icon.png` | `final/splash.svg` (di atas latar splash hitam) |
| `assets/favicon.png` | `final/icon.svg` 48px |

Varian lain:

| Varian | File | Pemakaian |
|---|---|---|
| **Logo utama** | `d-p-titik-dark.svg` = `final/pwal-logo.svg` | App icon, splash, avatar, semua pemakaian default |
| Versi terang | `d-p-titik.svg` | Hanya bila latar harus terang (mis. dokumen cetak putih) |
| Monochrome | `d-p-titik-monochrome.svg` | Android 13 themed icon, notification small icon, watermark |
| Wordmark | `pwal-wordmark.svg` | `pwal.`: ExtraBold, tracking −4%, titik selalu coral |
| Lockup horizontal | `pwal-lockup-horizontal.svg` | Header dokumen, ekspor PDF, README |

### 2.4 Aturan

- Clear space minimal sebesar diameter **dua titik** di semua sisi. Ukuran minimum: icon 24px, wordmark 64px lebar.
- Titik **selalu** coral `#F95C4B` (kecuali versi monochrome). Jangan diganti warna lain, jangan dipindah ke atas huruf.
- Adaptive icon: foreground = glyph "p." di safe zone 66dp, background = hitam `#141414` (atau Paper untuk varian terang).
- Jangan: memutar logo (kemiringan hanya untuk motif Tumpuk), memberi bayangan/gradien/outline, menulis "Pwal" atau "PWAL".
- Wordmark di SVG masih berupa teks hidup. Untuk cetak, ubah ke outline dari Plus Jakarta Sans ExtraBold.

## 3. Warna

### 3.1 Inti brand
| Nama | Hex | Peran |
|---|---|---|
| Paper | `#F6F4F1` | Kanvas (light), teks di atas hitam |
| Stone | `#E4DED2` | Track segmented, chip, tile pengeluaran, garis |
| Coral | `#F95C4B` | **Aksen tunggal**: FAB, tombol scan, titik logo, highlight chart, fokus. Teks di atasnya **hitam** |
| Black | `#141414` | Tombol primer (light), hero card, logo |
| Charcoal | `#2C2C2C` | Teks utama |
| Concrete | `#B5B5B5` | Teks sekunder di dark mode, garis dekoratif. Bukan untuk teks di atas Paper (1.9:1) |

Proporsi: 70% Paper/putih · 20% hitam/charcoal · 5% Stone · **≤ 5% coral**. Coral harus terasa langka agar tetap berarti.

### 3.2 Aturan kontras coral (penting)
| Pasangan | Rasio | Boleh? |
|---|---|---|
| Teks hitam di atas coral | 6.7 | ✅ label tombol/FAB coral |
| Teks putih di atas coral | 3.2 | ❌ |
| Coral sebagai teks di atas Paper | 2.9 | ❌ pakai **coral-ink `#B8321F`** (5.4) |
| Coral di atas hitam (dark/hero) | 5.5 | ✅ angka/ikon aksen di hero |

### 3.3 Semantik keuangan
Hue mengikuti brief pwal (Emerald / Rose / Amber / Indigo), digelapkan agar teks lolos WCAG AA.
Hex mentah brief (`#10B981` 2.5:1, `#EF4444` 3.8:1, `#F59E0B` 2.1:1 di atas putih) gagal sebagai teks.

| Makna | Light teks / latar | Dark teks / latar | Aturan |
|---|---|---|---|
| Pemasukan | `#047857` / `#ECFDF5` | `#34D399` / `#0F2A20` | Dengan "+" atau panah masuk |
| Pengeluaran | `#BE123C` / `#FFF1F2` | `#FB7185` / `#3A1520` | Dengan "−" (U+2212) |
| Transfer | `#B45309` / `#FFFBEB` | `#FBBF24` / `#3A2A0E` | Dengan ikon ⇄; bukan pemasukan/pengeluaran |
| Pending / inbox | `#4338CA` / `#EEF2FF` | `#A5B4FC` / `#232445` | Tangkapan otomatis yang belum disetujui |
| Bahaya | `#A8201A` | `#FF6B6B` | Lebih anggaran, hapus, error. Selalu bersama ikon dan teks |

Warna tidak pernah jadi satu-satunya penanda: selalu ada tanda, ikon, atau label.

Token lengkap: `src/theme/tokens.ts`.

## 4. Tipografi

- **Plus Jakarta Sans** (Tokotype, Jakarta; OFL), di-bundle di APK. Gaya industrial: judul ExtraBold dengan tracking rapat (−3% s/d −4%).
- Semua nominal memakai tabular numerals.
- Skala: Display 32 · Title 22 · Metric 20 · Heading 16 · Body 14 · Caption 12 · Overline 11 (UPPERCASE).
- Uang: `Rp 1.234.567`; negatif `−Rp 64.500` (minus U+2212); singkatan `Rp 1,2 jt`, `Rp 120 rb`.

## 5. Ikonografi

- Lucide, stroke 2, ukuran 16 / 20 / 24, warna ink. Coral hanya untuk ikon aksi utama (scan, tambah).
- Tile ikon: 40 × 40, radius 12, ikon 20, warna semantik di atas latar `-bg`-nya (pemasukan emerald, pengeluaran rose, transfer amber, pending indigo). Ikon akun dan setelan memakai tile Stone.
- Satu-satunya ikon di atas coral (FAB): hitam, stroke 2.25.

## 6. Bentuk, Elevasi, Motif

- Radius: 8 chip · 12 tombol/input/tile · 16 kartu · 24 hero/sheet. Bentuk pill penuh untuk motif Tumpuk.
- Bayangan minimal. Hero hitam cukup kontras tanpa bayangan. FAB coral memakai bayangan coral 35%.
- **Motif Tumpuk:** kartu-kartu pill bertumpuk dengan kemiringan ±5° (Paper → Stone → Coral → Black), seperti referensimu. Dipakai di onboarding, empty state besar, dan cover. Tidak dipakai di layar data.

## 6b. UI kit & wireframe

Kanvas **pwal UI Kit & Wireframe** (claude.ai artifact) berisi: sampul, hirarki tipografi, ikonografi (32 ikon),
komponen dan state-nya, navigation bar (`BottomNav` 4 tab + FAB), wireframe 24 layar (20 alur + 4 varian gelap), 5 layar high-fidelity
yang bisa diklik (Dashboard, Inbox, Tambah, Akun, Sync), serta urutan layer (z0–z8) dan pohon layer per layar.
Nama di pohon layer = nama komponen React Native untuk Phase 2.

## 6c. Motion & micro-interaction

Gerak hanya untuk menjelaskan perubahan pada uang, bukan dekorasi. Detail + demo: halaman "06 Micro-interaction" di kanvas UI kit.

| Token | Nilai | Dipakai untuk |
|---|---|---|
| `fast` | 100ms | Tekan tombol/key (skala 0,96 + redup 0,8) |
| `base` | 180ms | Warna, fade, blur nominal, segmented |
| `slow` | 280ms | Bottom sheet, kartu inbox menutup, toast |
| `emphasis` | 600ms | Count-up saldo hero |
| `standard` | `cubic-bezier(.2,0,0,1)` | Default |
| `decelerate` | `cubic-bezier(0,0,0,1)` | Elemen masuk |
| `accelerate` | `cubic-bezier(.3,0,1,1)` | Elemen keluar |
| `spring` | `cubic-bezier(.34,1.56,.64,1)` | Knob switch, aksi FAB |

- Respons sentuh < 100 ms. Maksimal satu animasi menonjol per momen.
- Nominal selalu `tabular-nums` agar lebar tidak bergoyang saat berubah.
- Haptic (`src/features/shared/haptics.ts`): `selectionAsync` untuk switch/chip/mata, `impactAsync(Light)` untuk keypad/FAB,
  `notificationAsync(Success)` untuk simpan/setujui/backup selesai, `Warning` untuk input ditolak.
- Reduced motion (setelan Android "Hapus animasi"): semua gerak jadi fade/ganti instan, informasi tetap sama.

- Implementasi: semua gerak lewat `src/components/motion.tsx` (`move`, `Appear`, `useShake`, `useGrow`, `settle`);
  jangan memanggil `Animated.timing` langsung supaya durasi, easing, dan reduced motion konsisten.
- Penyimpangan sengaja dari kanvas: nominal tersembunyi diganti `Rp ••••••` + fade, bukan blur (blur RN hanya jalan
  di Android 12+, di bawah itu nominal tetap terbaca); progres backup per langkah, bukan per byte (upload Drive tidak
  melaporkan byte); tekan tombol memakai redup, bukan ripple; pull-to-refresh memakai indikator bawaan Android.

## 7. Suara & Nada

| Lakukan | Hindari |
|---|---|
| "Kamu sudah memakai 82% anggaran makan siklus ini." | "AWAS! Kamu BOROS!" |
| "3 transaksi dari Gmail menunggu konfirmasi." | "3 pending GAS bridge items." |
| "Tercatat." (toast setelah simpan, selaras dengan titik) | "Data berhasil disimpan ke database." |

## 8. Contoh Penerapan

- **Splash:** latar hitam, icon `d-p-titik-dark` 96dp di tengah.
- **Hero card:** hitam, saldo Display warna Paper, label 70%. Delta siklus memakai coral bila negatif, hijau muda bila positif.
- **Bottom nav:** putih, tab aktif hitam + garis atas; FAB coral dengan ikon "+" hitam.
- **Ekspor PDF:** lockup horizontal di header, watermark monochrome 6%.
