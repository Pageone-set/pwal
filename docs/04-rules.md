# Rules — pwal

Aturan wajib untuk siapa pun (manusia atau Claude) yang menulis kode/desain di repo ini.
**MUST** = tidak boleh dilanggar · **SHOULD** = default, boleh dilanggar dengan alasan tertulis.

## 1. Kode

- MUST `npx tsc --noEmit` lolos sebelum commit; TypeScript `strict` + `noUncheckedIndexedAccess`.
- MUST tidak ada `any` eksplisit; pakai `unknown` + narrowing. Tidak ada `// @ts-ignore` (pakai `@ts-expect-error` + alasan).
- MUST paket baru dipasang dengan `npx expo install`.
- MUST tidak mengedit `android/` / `ios/`; native lewat `app.json` atau `plugins/`.
- MUST arah dependensi sesuai `03-architecture.md §2`.
- SHOULD file ≤ 250 baris; komponen ≤ 150 baris. Pecah bila lebih.
- SHOULD nama: komponen `PascalCase.tsx`, hook `useXxx.ts`, util `camelCase.ts`, konstanta `SCREAMING_SNAKE`.
- SHOULD import absolut `@/…` untuk lintas folder; relatif hanya di dalam folder yang sama.

## 2. Data & Uang

- MUST nominal = `number` integer rupiah. Tidak boleh float, tidak boleh string di logika.
- MUST format nominal hanya lewat `formatRupiah()`; parse input hanya lewat `parseRupiahInput()`.
- MUST semua SQL di `src/db/repositories/`; parameter selalu di-bind (`?`), tidak pernah interpolasi string input.
- MUST mutasi yang menyentuh saldo memakai `withExclusiveTransactionAsync` dan `lib/balance.ts`.
- MUST `ADJUSTMENT` dan `TRANSFER` dikecualikan dari statistik pemasukan/pengeluaran (admin fee transfer masuk "Biaya Admin").
- MUST waktu disimpan epoch ms UTC; periode dihitung dengan `lib/period.ts` (Asia/Jakarta).
- MUST migrasi forward-only; migrasi yang sudah rilis tidak diubah.

## 3. Desain & UI

- MUST warna, radius, spacing, dan tipografi hanya dari token (`src/theme/tokens.ts` / kelas Tailwind semantik). Tidak ada hex di komponen.
- MUST semua nominal memakai `AmountText` (tabular numerals, tanda +/−, warna semantik).
- MUST kontras teks ≥ 4.5:1 (≥ 3:1 untuk teks ≥ 18px atau bold ≥ 14px, ikon, dan border kontrol).
- MUST target sentuh ≥ 48×48dp (pakai `hitSlop` bila visual lebih kecil).
- MUST teks minimum 11px (overline/badge uppercase bold) dan 12px untuk teks lain; font scaling tidak dimatikan.
- MUST tidak menyampaikan makna hanya lewat warna: income/expense selalu dengan tanda dan/atau ikon arah.
- MUST setiap layar data punya 4 state: loading (skeleton), kosong (EmptyState + CTA), error (pesan + coba lagi), berisi.
- MUST tombol ikon punya `accessibilityLabel`; nominal punya label yang dibaca utuh.
- MUST bahasa UI Indonesia; tanpa jargon teknis (GAS, WAL, SQLite, ML Kit, AppDataFolder).
- SHOULD satu aksi primer per layar; aksi destruktif memakai warna `danger` + konfirmasi atau undo.
- SHOULD animasi ≤ 250ms, hormati "Kurangi gerakan" (`useReducedMotion`).

### 3.1 Spacing & layout (grid 4 pt, ritme 8 pt)

Nilai ada di `layout` (`src/theme/tokens.ts`); kelas Tailwind: `px-gutter`, `pb-tab-end`, `pb-stack-end`.

| Aturan | Nilai | Kelas |
|---|---|---|
| **MUST** margin kiri-kanan layar & header | 20 (sama dengan Sheet) | `px-gutter` |
| **MUST** ruang bawah layar tab (lewati FAB) / layar stack | 128 / 48 | `pb-tab-end` / `pb-stack-end` |
| Antar-section berjudul | 24 | `mt-6` (SectionHeader) |
| Antar-kartu dalam satu section | 12 | `gap-3` / `mt-3` |
| Ikon↔teks, chip, deret tombol | 8 | `gap-2` |
| Judul↔subjudul | 4 | `gap-1` / `mt-1` |
| Padding kartu / hero | 16 / 20 | `p-4` / `p-5` |
| Label form | 20 atas, 8 bawah | `FieldLabel` |
| Tombol utama setelah field terakhir | 24 | `mt-6` |

- **MUST NOT** nilai arbitrer (`px-[18px]`) untuk spacing; tambah token kalau perlu.
- **MUST** ukuran tombol lewat prop `size` (`md` 52dp, `sm` 44dp untuk beberapa tombol sejajar),
  bukan `min-h-*`/`px-*` di `className`: kelas yang bentrok tidak dijamin menang di NativeWind.
- **MUST** label tombol satu baris. Kalau tidak muat, kurangi jumlah tombol (aksi sekunder jadi
  `ghost`), jangan biarkan teks patah.
- Kartu dengan aksi: konten → garis `border-t` → aksi rata kanan; aksi sekunder/destruktif di kiri.

## 4. Penulisan (UX copy)

| Konteks | Pola | Contoh |
|---|---|---|
| Tombol | Kata kerja, 1–2 kata | "Simpan", "Scan Struk", "Setujui Semua" |
| Toast sukses | Apa yang terjadi | "Transaksi tersimpan" |
| Error | Apa salahnya + apa yang bisa dilakukan | "Backup gagal: tidak ada internet. Coba lagi saat online." |
| Empty state | Manfaat + CTA | "Belum ada transaksi. Catat yang pertama untuk melihat ringkasan siklus." |
| Konfirmasi hapus | Objek spesifik + akibat | "Hapus transaksi Alfamart Rp 64.500? Saldo BCA akan dikembalikan." |

Sapaan netral (tanpa nama), "kamu" bukan "Anda", kalimat pendek.

## 5. Git & Rilis

- MUST tidak commit: keystore, `google-services.json`, `.env*`, secret GAS, file DB/backup.
- MUST branch fitur → PR ke `main`; `main` selalu bisa dibuild.
- SHOULD Conventional Commits: `feat(inbox): …`, `fix(db): …`, `docs: …`.
- MUST naikkan `android.versionCode` untuk setiap APK yang akan dipasang di atas versi lama.

## 6. Definition of Done (per fitur)

- [ ] tsc & export lolos; unit test logika murni ditambah/diperbarui
- [ ] 4 state UI tersedia; kontras & target sentuh dicek
- [ ] tidak ada log berisi nominal/merchant/email di build release
- [ ] dokumen terkait (`CLAUDE.md`, PRD checklist) diperbarui
