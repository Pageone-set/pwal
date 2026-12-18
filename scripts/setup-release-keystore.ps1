# pwal — buat keystore release + isi GitHub Secrets (jalankan sekali, di PowerShell).
# Password diketik sendiri (tidak tampil, tidak disimpan di file), hanya dikirim ke GitHub Secrets lewat gh.
$ErrorActionPreference = 'Stop'
$Repo = 'Pageone-set/pwal'
$Alias = 'pwal'
$Keystore = Join-Path $HOME 'pwal-release.keystore'

if (Test-Path $Keystore) {
  Write-Host "Keystore sudah ada: $Keystore" -ForegroundColor Yellow
  Write-Host 'Tidak dibuat ulang (kunci lama tetap dipakai). Hapus manual kalau memang mau ganti.'
  exit 1
}

# 1. openssl (ikut Git for Windows) — tidak perlu JDK
$openssl = 'C:\Program Files\Git\usr\bin\openssl.exe'
if (-not (Test-Path $openssl)) { $openssl = (Get-Command openssl -ErrorAction SilentlyContinue).Source }
if (-not $openssl) { throw 'openssl tidak ditemukan (biasanya ada di C:\Program Files\Git\usr\bin).' }
Write-Host "openssl: $openssl"

# 2. password (min 8 karakter, diketik 2x)
function Read-Plain([string]$prompt) {
  $s = Read-Host -AsSecureString $prompt
  [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))
}
do {
  $pw = Read-Plain 'Password keystore baru (min 8 karakter)'
  $pw2 = Read-Plain 'Ulangi password'
  if ($pw -ne $pw2) { Write-Host 'Tidak sama, ulangi.' -ForegroundColor Red; continue }
  if ($pw.Length -lt 8) { Write-Host 'Terlalu pendek.' -ForegroundColor Red; continue }
  break
} while ($true)

try {
  # 3. buat keystore PKCS12 (alias = $Alias, password key = password store), 2048-bit RSA, ~27 tahun
  $env:PWAL_KS_PASS = $pw
  $tmp = Join-Path $env:TEMP ("pwal-ks-" + [guid]::NewGuid())
  New-Item -ItemType Directory $tmp | Out-Null
  # PowerShell 5.1 menganggap output stderr program (progres openssl) sebagai error fatal saat 'Stop';
  # keberhasilan dicek lewat $LASTEXITCODE saja.
  $ErrorActionPreference = 'Continue'
  try {
    & $openssl req -x509 -newkey rsa:2048 -sha256 -days 10000 -subj '/CN=pwal/O=Pribadi/C=ID' `
      -keyout "$tmp\key.pem" -out "$tmp\cert.pem" -passout env:PWAL_KS_PASS 2>&1 | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'openssl gagal membuat kunci.' }
    & $openssl pkcs12 -export -name $Alias -inkey "$tmp\key.pem" -in "$tmp\cert.pem" `
      -passin env:PWAL_KS_PASS -passout env:PWAL_KS_PASS -out $Keystore 2>&1 | Out-Null
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path $Keystore)) { throw 'openssl gagal membuat keystore.' }
    $fp = & $openssl x509 -in "$tmp\cert.pem" -noout -fingerprint -sha1 2>$null
    $sha1 = ($fp -replace '^.*=', '').Trim()
  } finally {
    Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
  }

  # 4. GitHub Secrets (nilai lewat stdin, bukan argumen)
  Write-Host 'Mengisi GitHub Secrets...' -ForegroundColor Cyan
  $secrets = [ordered]@{
    ANDROID_KEYSTORE_BASE64   = [Convert]::ToBase64String([IO.File]::ReadAllBytes($Keystore))
    ANDROID_KEYSTORE_PASSWORD = $pw
    ANDROID_KEY_ALIAS         = $Alias
    ANDROID_KEY_PASSWORD      = $pw
  }
  foreach ($name in $secrets.Keys) {
    $secrets[$name] | gh secret set $name -R $Repo 2>&1 | Out-Null
    if ($LASTEXITCODE -ne 0) {
      Remove-Item $Keystore -Force -ErrorAction SilentlyContinue
      throw "Gagal mengisi secret $name (cek 'gh auth status' / koneksi). Keystore dibatalkan; jalankan skrip lagi."
    }
    Write-Host "  OK $name"
  }
  $secrets = $null
} finally {
  Remove-Item Env:PWAL_KS_PASS -ErrorAction SilentlyContinue
  $pw = $null; $pw2 = $null
}

Write-Host ''
Write-Host 'SELESAI.' -ForegroundColor Green
Write-Host "Keystore : $Keystore"
Write-Host "Alias    : $Alias"
Write-Host "SHA-1    : $sha1   (daftarkan di OAuth client Android Google Cloud)"
Write-Host ''
Write-Host 'PENTING: simpan file keystore + password di password manager DAN satu salinan offline.' -ForegroundColor Yellow
Write-Host 'Kalau hilang, pwal tidak bisa di-update lagi (harus uninstall lalu restore dari backup Drive).' -ForegroundColor Yellow
