/**
 * Thin Google Drive v3 client for the hidden appDataFolder (scope drive.appdata).
 * Only this app can see these files; the user's normal Drive is untouched.
 * Retries 429/5xx with backoff and refreshes the token once on 401.
 */
import { fetch as expoFetch } from 'expo/fetch';

import { concatBytes, utf8ToBytes } from '@/lib/bytes';

import { getAccessToken } from './auth';

const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
const TIMEOUT_MS = 60_000;

export interface DriveFile {
  id: string;
  name: string;
  size: number;
  createdTime: number;
  appProperties: Record<string, string>;
}

export class DriveError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'DriveError';
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function request(
  url: string,
  init: { method?: string; headers?: Record<string, string>; body?: Uint8Array | string },
): Promise<Response> {
  let token = await getAccessToken();
  let refreshed = false;
  for (let attempt = 0; ; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    let res: Response;
    try {
      res = (await expoFetch(url, {
        method: init.method ?? 'GET',
        headers: { Authorization: `Bearer ${token}`, ...init.headers },
        body: init.body as Uint8Array<ArrayBuffer> | string | undefined,
        signal: ctrl.signal,
      })) as unknown as Response;
    } catch {
      if (attempt < 3) {
        await sleep(1000 * 2 ** attempt);
        continue;
      }
      throw new DriveError('Tidak bisa terhubung ke Google Drive. Periksa internet.', 0);
    } finally {
      clearTimeout(timer);
    }
    if (res.status === 401 && !refreshed) {
      refreshed = true;
      token = await getAccessToken(token);
      continue;
    }
    if ((res.status === 429 || res.status >= 500) && attempt < 4) {
      await sleep(1000 * 2 ** attempt + Math.random() * 500);
      continue;
    }
    if (!res.ok) {
      const msg =
        res.status === 403
          ? 'Akses Google Drive ditolak. Masuk ulang dan izinkan akses Drive.'
          : res.status === 404
            ? 'File cadangan tidak ditemukan di Drive.'
            : `Google Drive error ${res.status}.`;
      throw new DriveError(msg, res.status);
    }
    return res;
  }
}

/** Escapes a value for a Drive `q` string literal. */
const q = (v: string) => `'${v.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

export async function listAppFiles(kind: string): Promise<DriveFile[]> {
  const out: DriveFile[] = [];
  let pageToken: string | undefined;
  do {
    const params = new URLSearchParams({
      spaces: 'appDataFolder',
      q: `appProperties has { key='kind' and value=${q(kind)} } and trashed = false`,
      fields: 'nextPageToken, files(id, name, size, createdTime, appProperties)',
      orderBy: 'createdTime desc',
      pageSize: '200',
    });
    if (pageToken) params.set('pageToken', pageToken);
    const res = await request(`${API}/files?${params}`, {});
    const j = (await res.json()) as {
      nextPageToken?: string;
      files?: {
        id: string;
        name: string;
        size?: string;
        createdTime?: string;
        appProperties?: Record<string, string>;
      }[];
    };
    for (const f of j.files ?? [])
      out.push({
        id: f.id,
        name: f.name,
        size: Number(f.size ?? 0),
        createdTime: Date.parse(f.createdTime ?? '') || 0,
        appProperties: f.appProperties ?? {},
      });
    pageToken = j.nextPageToken;
  } while (pageToken);
  return out;
}

export async function uploadAppFile(
  name: string,
  data: Uint8Array,
  appProperties: Record<string, string>,
): Promise<string> {
  const boundary = `pwal-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  const meta = JSON.stringify({ name, parents: ['appDataFolder'], appProperties });
  const body = concatBytes(
    utf8ToBytes(
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n` +
        `--${boundary}\r\nContent-Type: application/octet-stream\r\n\r\n`,
    ),
    data,
    utf8ToBytes(`\r\n--${boundary}--`),
  );
  const res = await request(`${UPLOAD}/files?uploadType=multipart&fields=id`, {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
  });
  const j = (await res.json()) as { id?: string };
  if (!j.id) throw new DriveError('Upload ke Drive tidak mengembalikan id.', 0);
  return j.id;
}

export async function downloadAppFile(id: string): Promise<Uint8Array> {
  const res = await request(`${API}/files/${encodeURIComponent(id)}?alt=media`, {});
  return new Uint8Array(await res.arrayBuffer());
}

export async function deleteAppFile(id: string): Promise<void> {
  try {
    await request(`${API}/files/${encodeURIComponent(id)}`, { method: 'DELETE' });
  } catch (e) {
    if (e instanceof DriveError && e.status === 404) return;
    throw e;
  }
}
