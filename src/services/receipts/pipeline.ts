/**
 * Receipt pipeline: photo → resize (max width 1200) → WebP 0.7 (re-encoding drops
 * EXIF/GPS) → SHA-256 → Paths.document/receipts/<hash>.webp → on-device OCR → parser.
 * The DB stores only path + hash, never the image.
 */
import TextRecognition from '@react-native-ml-kit/text-recognition';
import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import { parseReceipt, type ParsedReceipt } from '../ocr/parser';

export const RECEIPT_MAX_WIDTH = 1200;
export const RECEIPT_QUALITY = 0.7;

export interface ProcessedReceipt {
  /** file:// URI inside the app's private document directory. */
  uri: string;
  hash: string;
  sizeBytes: number;
  parsed: ParsedReceipt;
  /** False when OCR failed; the user then fills the form by hand. */
  ocrOk: boolean;
}

function receiptsDir(): Directory {
  const dir = new Directory(Paths.document, 'receipts');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

export async function processReceipt(
  sourceUri: string,
  sourceWidth?: number,
): Promise<ProcessedReceipt> {
  const ctx = ImageManipulator.manipulate(sourceUri);
  if (!sourceWidth || sourceWidth > RECEIPT_MAX_WIDTH) ctx.resize({ width: RECEIPT_MAX_WIDTH });
  const image = await ctx.renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.WEBP, compress: RECEIPT_QUALITY });

  const tmp = new File(saved.uri);
  const hash = await tmp.digest('SHA-256');
  // Content-addressed name: the same photo twice is stored once.
  const dest = new File(receiptsDir(), `${hash}.webp`);
  if (dest.exists) tmp.delete();
  else tmp.move(dest);

  let parsed: ParsedReceipt = { total: null, date: null, merchant: null, confidence: 0 };
  let ocrOk = false;
  try {
    const result = await TextRecognition.recognize(dest.uri);
    parsed = parseReceipt(result.text);
    ocrOk = true;
  } catch {
    // OCR unavailable (e.g. model not downloaded yet): keep the photo, manual entry.
  }

  return { uri: dest.uri, hash, sizeBytes: dest.size ?? 0, parsed, ocrOk };
}

/** Deletes a stored receipt file when no transaction uses it any more. */
export function deleteReceiptFile(uri: string): void {
  try {
    const f = new File(uri);
    if (f.exists) f.delete();
  } catch {
    // ignore
  }
}
