# pwal Gmail bridge (Google Apps Script)

Membaca email notifikasi Livin', SeaBank, ShopeePay, dan DANA di akun Google-mu sendiri, lalu
menyajikannya ke pwal lewat Web App berkunci. APK **tidak pernah** memanggil Gmail API.

## Pasang (sekali)

1. Buka <https://script.google.com> → **New project**, beri nama `pwal-bridge`.
2. Salin isi `Code.gs` ke editor. Di **Project Settings** centang *Show "appsscript.json"*, lalu
   salin isi `appsscript.json` dari folder ini.
3. Pilih fungsi `setup` → **Run**. Izinkan akses (Gmail baca/ubah label, file Drive buatan
   script ini, trigger). Muncul layar "Google hasn't verified this app": **Advanced → Go to
   pwal-bridge**. Ini wajar untuk script pribadi.
4. Buka **Executions / Logs** dan salin baris `Secret (...)`. Hanya muncul sekali; simpan di
   pengelola sandi.
5. **Deploy → New deployment → Web app**. Execute as: *Me*. Who has access: *Anyone*.
   Salin URL `https://script.google.com/macros/s/…/exec`.
6. Di pwal: **Sync → Email bank** → tempel URL dan secret → **Simpan & ambil**.

## Catatan

- Alamat pengirim email ada di `PROVIDERS` (`Code.gs`) dan `src/services/capture/providers.ts`.
  Cocokkan dengan email asli di Gmail-mu (cari "Livin" / "SeaBank" dsb.) dan samakan keduanya.
- Email yang sudah dibaca diberi label `pwal/processed`. Hapus label itu untuk membaca ulang.
- Inbox disimpan di file `pwal_transactions_inbox.json` di Drive (30 hari terakhir, maks 400).
- Ganti secret: jalankan `rotateSecret`, lalu perbarui di aplikasi.
- Secret **jangan** di-commit. Ia hanya ada di Script Properties dan secure store HP.
