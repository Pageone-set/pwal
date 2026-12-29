/** HTTP for the AI providers: timeout, retry on 429/5xx, user-facing errors. Never logs. */
import type { AiConfig } from './config';
import { aiProvider, parseModelIds } from './providers';
import { WireError, WIRES, type Reply, type ToolSpec } from './wire';

const TIMEOUT_MS = 120_000;
const MAX_RETRIES = 2;

export class AiError extends Error {
  constructor(
    message: string,
    readonly status = 0,
  ) {
    super(message);
    this.name = 'AiError';
  }
}

/** The user pressed stop. */
export class AiCancelled extends Error {}

const wireOf = (cfg: AiConfig) => WIRES[aiProvider(cfg.provider)?.wire ?? 'openai-chat'];

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal?.addEventListener('abort', done);
  });
}

function providerMessage(text: string): string {
  try {
    const j = JSON.parse(text) as { error?: { message?: unknown } | string } | { error?: never }[];
    const e = (Array.isArray(j) ? j[0] : j)?.error as { message?: unknown } | string | undefined;
    const m = typeof e === 'string' ? e : e?.message;
    return typeof m === 'string' ? m.slice(0, 200) : '';
  } catch {
    return '';
  }
}

export function describeStatus(status: number, detail: string): string {
  if (
    status === 401 ||
    /(valid|incorrect) (x-)?api.?key|api.?key.*(not valid|invalid|expired)/i.test(detail)
  )
    return 'API key ditolak. Periksa lagi di Setelan AI.';
  if (
    status === 402 ||
    /credit balance|insufficient_quota|exceeded your current quota/i.test(detail)
  )
    return 'Saldo atau kuota API di penyedia AI habis.';
  if (status === 400 && /model/i.test(detail) && /name|exist|not found|invalid/i.test(detail))
    return 'Nama model tidak dikenali. Pilih model dari daftar di Setelan AI.';
  if (status === 403) return 'API key ini tidak punya akses ke model tersebut.';
  if (status === 404) return 'Model atau alamat tidak ditemukan. Pilih model lain di Setelan AI.';
  if (status === 413) return 'Percakapan terlalu panjang. Mulai percakapan baru.';
  if (status === 429) return 'Terlalu banyak permintaan. Coba lagi sebentar lagi.';
  if (status >= 500) return 'Server AI sedang sibuk. Coba lagi sebentar lagi.';
  return `Permintaan ditolak (${status})${detail ? `: ${detail}` : '.'}`;
}

async function request(
  url: string,
  init: { method: string; headers: Record<string, string>; body?: string },
  signal?: AbortSignal,
): Promise<unknown> {
  for (let attempt = 0; ; attempt++) {
    if (signal?.aborted) throw new AiCancelled();
    const ctrl = new AbortController();
    const abort = () => ctrl.abort();
    signal?.addEventListener('abort', abort);
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      ctrl.abort();
    }, TIMEOUT_MS);
    let status: number;
    let text: string;
    let retryAfter: number;
    try {
      const res = await fetch(url, { ...init, signal: ctrl.signal });
      status = res.status;
      retryAfter = Number(res.headers.get('retry-after')) || 0;
      text = await res.text();
    } catch {
      if (signal?.aborted) throw new AiCancelled();
      throw new AiError(
        timedOut
          ? 'AI terlalu lama menjawab. Coba lagi.'
          : 'Tidak bisa terhubung. Fitur ini butuh internet.',
      );
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
    }
    if (status >= 200 && status < 300) {
      try {
        return JSON.parse(text) as unknown;
      } catch {
        throw new AiError('Balasan server bukan JSON. Periksa alamat API.', status);
      }
    }
    const detail = providerMessage(text);
    const quota = /insufficient_quota|current quota/i.test(detail);
    if ((status === 429 || status >= 500) && !quota && attempt < MAX_RETRIES) {
      await sleep(Math.min(retryAfter * 1000 || 1500 * 2 ** attempt, 15_000), signal);
      continue;
    }
    throw new AiError(describeStatus(status, detail), status);
  }
}

export async function complete(
  cfg: AiConfig,
  a: { system: string; history: readonly unknown[]; tools: readonly ToolSpec[] },
  signal?: AbortSignal,
): Promise<Reply> {
  const wire = wireOf(cfg);
  const body = wire.body({ model: cfg.model, ...a });
  const send = (b: Record<string, unknown>) =>
    request(
      `${cfg.baseUrl}${wire.path}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...wire.headers(cfg.apiKey) },
        body: JSON.stringify(b),
      },
      signal,
    );
  try {
    return wire.parse(await send(body));
  } catch (e) {
    if (e instanceof WireError) throw new AiError(e.message);
    // OpenAI models without reasoning refuse the `include` field.
    if (
      e instanceof AiError &&
      e.status === 400 &&
      'include' in body &&
      /encrypted/i.test(e.message)
    ) {
      const { include: _drop, ...rest } = body;
      return wire.parse(await send(rest));
    }
    throw e;
  }
}

/** Chat models this key can use. Also serves as the key check. */
export async function listModels(cfg: Omit<AiConfig, 'model'>): Promise<string[]> {
  const wire = wireOf({ ...cfg, model: '' });
  const query = cfg.provider === 'claude' ? '?limit=100' : '';
  const json = await request(`${cfg.baseUrl}/models${query}`, {
    method: 'GET',
    headers: wire.headers(cfg.apiKey),
  });
  return parseModelIds(json);
}
