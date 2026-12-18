/// <reference types="jest" />
import { findDate, parseReceipt } from '../ocr/parser';

/** 20+ representative Indonesian receipt texts as ML Kit returns them (line-split, noisy). */
const RECEIPTS: {
  name: string;
  text: string;
  total: number | null;
  date?: [number, number, number];
  merchant?: string;
}[] = [
  {
    name: 'minimarket with tunai/kembali',
    text: 'INDOMARET\nJL. SUDIRMAN NO 12\n18.12.26 10:15 2.0.1 ABC/01\nAQUA 600ML 1 4.000\nROTI 2 12.000\nTOTAL 16.000\nTUNAI 20.000\nKEMBALI 4.000',
    total: 16_000,
    date: [2026, 11, 18],
    merchant: 'INDOMARET',
  },
  {
    name: 'alfamart total belanja',
    text: 'ALFAMART\nTGL 17-12-2026\nTotal Item 3\nTotal Belanja 45,500\nTunai 50,000\nKembalian 4,500',
    total: 45_500,
    date: [2026, 11, 17],
    merchant: 'ALFAMART',
  },
  {
    name: 'restaurant grand total with tax',
    text: 'WARUNG MAKAN SEDERHANA\nSubtotal 85.000\nPajak 10% 8.500\nService 4.250\nGRAND TOTAL 97.750\n12/12/2026',
    total: 97_750,
    date: [2026, 11, 12],
    merchant: 'WARUNG MAKAN SEDERHANA',
  },
  {
    name: 'cafe total on next line',
    text: 'KOPI KENANGAN\nKaramel Latte 1x\n28.000\nTOTAL\n28.000\nQRIS 28.000',
    total: 28_000,
    merchant: 'KOPI KENANGAN',
  },
  {
    name: 'rupiah with decimals',
    text: 'SUPERINDO\nTOTAL BAYAR Rp 152.300,00\nDEBIT 152.300,00\n2026-12-15 19:22',
    total: 152_300,
    date: [2026, 11, 15],
  },
  {
    name: 'jumlah label',
    text: 'TOKO BANGUNAN MAJU\nSemen 2 sak 140.000\nJumlah 140.000\n05/12/26',
    total: 140_000,
    date: [2026, 11, 5],
  },
  {
    name: 'comma thousands',
    text: 'STARBUCKS\nTotal 1,250,000\n14 Des 2026',
    total: 1_250_000,
    date: [2026, 11, 14],
  },
  {
    name: 'diskon line ignored',
    text: 'MATAHARI\nKemeja 1 199.000\nDiskon 50.000\nTOTAL 149.000',
    total: 149_000,
  },
  {
    name: 'total qty ignored',
    text: 'GUARDIAN\nTotal Qty 4\nTotal 87.600',
    total: 87_600,
  },
  {
    name: 'spbu',
    text: 'SPBU 34.12345\nPERTAMAX\nVolume 10.00 L\nHarga/L 13.900\nTotal Rp 139.000\n18/12/2026 07:40',
    total: 139_000,
    date: [2026, 11, 18],
  },
  {
    name: 'parking',
    text: 'SECURE PARKING\nMasuk 09:12\nKeluar 11:40\nTarif 6.000\nTOTAL 6.000',
    total: 6_000,
  },
  {
    name: 'pharmacy with ppn',
    text: 'APOTEK K-24\nPANADOL 1 15.000\nPPN 1.650\nTotal Harga 16.650',
    total: 16_650,
  },
  {
    name: 'no label fallback to largest',
    text: 'WARUNG PADANG\nNasi rendang 25.000\nEs teh 5.000\n30.000',
    total: 30_000,
  },
  {
    name: 'amount due english',
    text: 'IKEA ALAM SUTERA\nAmount Due 2.399.000\n10-Dec-2026',
    total: 2_399_000,
    date: [2026, 11, 10],
  },
  {
    name: 'grand total beats total',
    text: 'HOKBEN\nTotal 64.000\nPB1 6.400\nGrand Total 70.400',
    total: 70_400,
  },
  {
    name: 'merchant skips address line first',
    text: '*** BAKMI GM ***\nJl. Gajah Mada 12\nTotal 58.000',
    total: 58_000,
    merchant: 'BAKMI GM',
  },
  {
    name: 'netto',
    text: 'TOKO BUAH SEGAR\nNetto 47.500',
    total: 47_500,
  },
  {
    name: 'tagihan',
    text: 'LAUNDRY BERSIH\nTagihan Rp 35.000\n3 Desember 2026',
    total: 35_000,
    date: [2026, 11, 3],
  },
  {
    name: 'time not mistaken for date',
    text: 'MIE GACOAN\n12.30.45\nTOTAL 41.000\n16/12/2026',
    total: 41_000,
    date: [2026, 11, 16],
  },
  {
    name: 'nothing usable',
    text: 'TERIMA KASIH\nSELAMAT DATANG KEMBALI',
    total: null,
  },
  {
    name: 'total line with rp prefix',
    text: 'GRAMEDIA\nTOTAL RP 215.000\nKARTU DEBIT 215.000',
    total: 215_000,
  },
];

describe('parseReceipt', () => {
  it.each(RECEIPTS)('$name', (r) => {
    const p = parseReceipt(r.text);
    expect(p.total).toBe(r.total);
    if (r.date) expect(p.date).toEqual({ year: r.date[0], month: r.date[1], day: r.date[2] });
    if (r.merchant) expect(p.merchant).toBe(r.merchant);
  });

  it('rejects impossible dates', () => {
    expect(findDate('31/02/2026')).toBeNull();
    expect(findDate('99.99.99')).toBeNull();
  });
});
