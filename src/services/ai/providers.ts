/**
 * AI providers the user can plug their own key into. Pure data + URL checks.
 * Model ids are never hard-coded (except Claude's default): the app asks the provider for
 * its current list with the user's key, so new models show up without an app update.
 */

/** Request/response format. OpenAI's newest models only take tools through Responses. */
export type WireKind = 'anthropic' | 'openai-responses' | 'openai-chat';

export type AiProviderId = 'claude' | 'openai' | 'gemini' | 'custom';

export interface AiProvider {
  id: AiProviderId;
  label: string;
  wire: WireKind;
  /** null = typed by the user. */
  baseUrl: string | null;
  defaultModel: string | null;
  /** Where the user creates the key (shown as text, not opened automatically). */
  keyPage: string;
}

export const AI_PROVIDERS: readonly AiProvider[] = [
  {
    id: 'claude',
    label: 'Claude',
    wire: 'anthropic',
    baseUrl: 'https://api.anthropic.com/v1',
    defaultModel: 'claude-opus-5-6',
    keyPage: 'platform.claude.com',
  },
  {
    id: 'openai',
    label: 'OpenAI',
    wire: 'openai-responses',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: null,
    keyPage: 'platform.openai.com',
  },
  {
    id: 'gemini',
    label: 'Gemini',
    wire: 'openai-chat',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    defaultModel: null,
    keyPage: 'aistudio.google.com',
  },
  {
    id: 'custom',
    label: 'Lainnya',
    wire: 'openai-chat',
    baseUrl: null,
    defaultModel: null,
    keyPage: 'situs penyedianya',
  },
];

export const aiProvider = (id: string): AiProvider | undefined =>
  AI_PROVIDERS.find((p) => p.id === id);

/** HTTPS only, no credentials/query; returns the URL without a trailing slash, or null. */
export function normalizeBaseUrl(raw: string): string | null {
  const url = raw
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/chat\/completions$/, '');
  return /^https:\/\/[a-z0-9.-]+(:\d{1,5})?(\/[A-Za-z0-9._~/-]*)?$/i.test(url) ? url : null;
}

const NOT_CHAT =
  /embed|tts|whisper|audio|image|dall-e|moderation|realtime|transcribe|veo|imagen|lyria|sora|aqa|davinci|babbage|instruct|-live/i;

/** Ids from a `GET /models` response, chat models only, without Gemini's "models/" prefix. */
export function parseModelIds(json: unknown): string[] {
  const data = (json as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) return [];
  const ids = data
    .map((m) => (m as { id?: unknown } | null)?.id)
    .filter((id): id is string => typeof id === 'string' && id.length > 0 && id.length <= 200)
    .map((id) => id.replace(/^models\//, ''))
    .filter((id) => !NOT_CHAT.test(id));
  return [...new Set(ids)];
}

const words = (s: string) => s.toLowerCase().match(/[a-z]+|\d+/g) ?? [];

/** Ids containing every word of `query` in any order: "Gemini Neon" finds "gemini-4-neon". */
export function matchModels(ids: readonly string[], query: string): string[] {
  const q = words(query);
  return ids.filter((id) => {
    const have = id.toLowerCase();
    return q.every((w) => have.includes(w));
  });
}

/**
 * What the user typed → the id the API expects. People paste display names ("Gemini Neon"),
 * which every provider rejects. null = no single match; let them pick from the list.
 */
export function resolveModelId(ids: readonly string[], typed: string): string | null {
  const name = typed.trim().replace(/^models\//, '');
  if (ids.includes(name)) return name;
  const same = ids.filter((id) => words(id).join('-') === words(name).join('-'));
  if (same.length === 1) return same[0] ?? null;
  const hits = words(name).length ? matchModels(ids, name) : [];
  return hits.length === 1 ? (hits[0] ?? null) : null;
}
