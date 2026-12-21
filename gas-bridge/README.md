# pwal Gmail bridge (Google Apps Script)

Membaca email notifikasi Livin', SeaBank, ShopeePay, dan DANA di akun Google-mu sendiri, lalu
menyajikannya ke pwal lewat Web App berkunci. APK **tidak pernah** memanggil Gmail API.

## Pasang (sekali, ±10 menit, dari laptop)

1. Buka <https://script.google.com> dengan akun Gmail yang menerima email bank → **New project**,
   beri nama `pwal-bridge`.
2. Hapus isi `Code.gs` bawaan, tempel seluruh isi `gas-bridge/Code.gs` → **Save** (Ctrl+S).
3. **Project Settings** (ikon gerigi) → centang *Show "appsscript.json" manifest file in editor*.
   Kembali ke **Editor**, buka `appsscript.json`, ganti isinya dengan `gas-bridge/appsscript.json` → Save.
4. Di toolbar pilih fungsi **`cekPengirim`** → **Run**.
   - Muncul *Authorization required* → **Review permissions** → pilih akunmu →
     "Google hasn't verified this app" → **Advanced → Go to pwal-bridge (unsafe)** → **Allow**.
     Ini wajar: script ini milikmu sendiri.
   - Baca **Execution log**. Untuk tiap bank ada baris `cocok: N thread` dan `✓ pengirim | subjek`.
     Kalau `cocok: 0` tapi ada baris `kandidat:` berisi alamat bank, kirim alamat itu ke pengembang
     (atau ubah domain di `PROVIDERS`). Log hanya berisi pengirim + subjek, bukan isi email.
5. Jalankan **`tes`** → log menampilkan jumlah email 7 hari terakhir yang akan diterima pwal.
6. Jalankan **`setup`** → log menampilkan `Secret (salin ke pwal → Sync → Email bank): …`.
   Salin langsung ke pengelola sandi / HP. **Jangan di-screenshot.** Kalau sempat terlihat orang lain,
   jalankan `rotateSecret`.
7. **Deploy → New deployment** → ikon gerigi **Select type → Web app**.
   - Execute as: **Me**
   - Who has access: **Anyone**
   - **Deploy** → salin **Web app URL** (`https://script.google.com/macros/s/…/exec`).
8. Di HP: **pwal → Sync → Email bank** → tempel URL dan secret → **Simpan & ambil**.
   Email 7 hari terakhir muncul di **Inbox** untuk di-approve; berikutnya hanya yang baru.

## Masalah umum

| Gejala | Penyebab / solusi |
|---|---|
| "Respons bukan JSON" | Web App tidak diset *Anyone*, atau URL yang ditempel adalah URL editor (bukan `/exec`). |
| "Kunci rahasia ditolak" | Secret salah ketik. Jalankan `rotateSecret`, salin secret baru. |
| Opsi *Anyone* tidak ada | Akun Google Workspace kantor membatasi Web App publik. Pakai akun Gmail pribadi. |
| Ambil sukses tapi 0 item | Jalankan `cekPengirim`; domain pengirim belum cocok, email masuk tab Promosi, atau bank tidak mengirim email notifikasi (aktifkan di aplikasi bank). |
| Error izin `DriveApp` / `collect` | Versi lama script. Tempel ulang `Code.gs` + `appsscript.json` terbaru, jalankan `setup` (menghapus trigger lama). |
| Setelah mengubah `Code.gs` | **Deploy → Manage deployments → ✏️ → Version: New version → Deploy**. URL tetap sama. |

## Catatan

- Pengirim dicocokkan per **domain** (`PROVIDERS` di `Code.gs`, salinannya `emailFrom` di
  `src/services/capture/providers.ts`). Email Shopee hanya yang menyebut ShopeePay/SPayLater.
- Script hanya **membaca** Gmail saat pwal meminta (izin `gmail.readonly`); tidak ada file Drive,
  label, atau trigger. pwal menyaring duplikat berdasarkan id email.
- Secret **jangan** di-commit. Ia hanya ada di Script Properties dan secure store HP.
