"""Print the SHA-1 of an APK's signing certificate (v2/v3 signature block, v1 fallback).

Used by CI to show the fingerprint to register in the Google Cloud OAuth client (Android).
Usage: python3 scripts/apk-sha1.py app.apk
"""
import hashlib
import struct
import sys


def lp(buf, off):
    n = struct.unpack_from('<I', buf, off)[0]
    return buf[off + 4:off + 4 + n], off + 4 + n


def cert_from_signing_block(data):
    eocd = data.rfind(b'PK\x05\x06')
    cd_off = struct.unpack_from('<I', data, eocd + 16)[0]
    if data[cd_off - 16:cd_off] != b'APK Sig Block 42':
        return None
    size = struct.unpack_from('<Q', data, cd_off - 24)[0]
    p, end = cd_off - size - 8 + 8, cd_off - 24
    while p < end:
        ln = struct.unpack_from('<Q', data, p)[0]
        bid = struct.unpack_from('<I', data, p + 8)[0]
        val = data[p + 12:p + 8 + ln]
        p += 8 + ln
        if bid in (0x7109871A, 0xF05368C0):  # v2, v3
            signers, _ = lp(val, 0)
            signer, _ = lp(signers, 0)
            signed, _ = lp(signer, 0)
            _, o = lp(signed, 0)  # digests
            certs, _ = lp(signed, o)
            cert, _ = lp(certs, 0)
            return cert
    return None


def main(path):
    with open(path, 'rb') as f:
        cert = cert_from_signing_block(f.read())
    if cert is None:
        sys.exit('no v2/v3 signature found')
    h = hashlib.sha1(cert).hexdigest().upper()
    print(':'.join(h[i:i + 2] for i in range(0, 40, 2)))


if __name__ == '__main__':
    main(sys.argv[1])
