/**
 * AI provider choice + API key, in expo-secure-store (Android Keystore). Never in SQLite,
 * so keys don't end up in backups. Each provider has its own key slot; a custom key is
 * tied to the address it was saved with and is never sent anywhere else.
 */
import * as SecureStore from 'expo-secure-store';

import { aiProvider, normalizeBaseUrl, type AiProviderId } from './providers';

const KEY_CONFIG = 'pwal_ai_config';
const keySlot = (id: AiProviderId) => `pwal_ai_key_${id}`;

export interface AiConfig {
  provider: AiProviderId;
  baseUrl: string;
  model: string;
  apiKey: string;
}

export type AiChoice = Omit<AiConfig, 'apiKey'>;

const listeners = new Set<() => void>();
export function subscribeAiConfig(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function parseChoice(raw: string | null): AiChoice | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<AiChoice>;
    const p = aiProvider(String(v.provider));
    const baseUrl = p?.baseUrl ?? normalizeBaseUrl(String(v.baseUrl ?? ''));
    if (!p || !baseUrl || typeof v.model !== 'string' || !v.model) return null;
    return { provider: p.id, baseUrl, model: v.model };
  } catch {
    return null;
  }
}

export async function getAiConfig(): Promise<AiConfig | null> {
  const choice = parseChoice(await SecureStore.getItemAsync(KEY_CONFIG));
  if (!choice) return null;
  const apiKey = await getAiKey(choice.provider, choice.baseUrl);
  return apiKey ? { ...choice, apiKey } : null;
}

/** Saved key for this provider, only if it was saved for the same address. */
export async function getAiKey(provider: AiProviderId, baseUrl: string): Promise<string | null> {
  const raw = await SecureStore.getItemAsync(keySlot(provider));
  if (!raw) return null;
  const cut = raw.indexOf('\n');
  return cut > 0 && raw.slice(0, cut) === baseUrl ? raw.slice(cut + 1) : null;
}

export async function saveAiConfig(cfg: AiConfig): Promise<void> {
  const { apiKey, ...choice } = cfg;
  await SecureStore.setItemAsync(keySlot(cfg.provider), `${cfg.baseUrl}\n${apiKey}`);
  await SecureStore.setItemAsync(KEY_CONFIG, JSON.stringify(choice));
  listeners.forEach((l) => l());
}

/** Removes the choice and every stored key. */
export async function clearAiConfig(): Promise<void> {
  await Promise.all([
    SecureStore.deleteItemAsync(KEY_CONFIG),
    ...(['claude', 'openai', 'gemini', 'custom'] as const).map((id) =>
      SecureStore.deleteItemAsync(keySlot(id)),
    ),
  ]);
  listeners.forEach((l) => l());
}
