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
