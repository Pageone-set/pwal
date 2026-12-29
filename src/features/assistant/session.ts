/**
 * The open conversation, kept in memory only: leaving the screen keeps it, closing the app
 * forgets it. Nothing is written to disk.
 */
import { useSyncExternalStore } from 'react';

import { ask, startConversation, type Conversation } from '@/services/ai/agent';
import { AiCancelled, AiError } from '@/services/ai/client';
import { getAiConfig, subscribeAiConfig } from '@/services/ai/config';
import type { Draft, ToolContext } from '@/services/ai/tools';

export type DraftState = 'open' | 'saving' | 'saved' | 'dropped';

export type ChatItem =
  | { id: number; role: 'user'; text: string }
  | { id: number; role: 'assistant'; text: string }
  | { id: number; role: 'draft'; draft: Draft; state: DraftState; txId?: string | null }
  | { id: number; role: 'error'; text: string; question: string };

export interface ChatState {
  items: ChatItem[];
  /** What the assistant is doing now; null when idle. */
  step: string | null;
}

let state: ChatState = { items: [], step: null };
let conv: Conversation | null = null;
let ctrl: AbortController | null = null;
/** What happened to drafts since the last question, told to the model with the next one. */
let news: string[] = [];
let nextId = 1;
const listeners = new Set<() => void>();

function set(patch: Partial<ChatState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}
const newId = () => nextId++;

export const useChat = (): ChatState =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );

export function resetChat(): void {
  ctrl?.abort();
  ctrl = null;
  conv = null;
  news = [];
  set({ items: [], step: null });
}

// History is in one provider's format: another provider, model or key starts over.
subscribeAiConfig(resetChat);

export async function sendQuestion(question: string, ctx: ToolContext): Promise<void> {
  const text = question.trim();
  if (!text || ctrl) return;
  const mine = new AbortController();
  ctrl = mine;
  set({
    items: [...state.items.filter((i) => i.role !== 'error'), { id: newId(), role: 'user', text }],
    step: 'Berpikir…',
  });
  const told = news;
  news = [];
  try {
    if (!conv) {
      const cfg = await getAiConfig();
      if (!cfg) throw new AiError('AI belum diatur. Isi API key di Setelan AI.');
      const fresh = await startConversation(cfg, ctx);
      if (ctrl !== mine) return;
      conv = fresh;
    }
    const r = await ask(conv, [...told.map((n) => `[${n}]`), text].join('\n'), ctx, {
      signal: mine.signal,
      onStep: (step) => {
        if (ctrl === mine) set({ step });
      },
    });
    if (ctrl !== mine) return;
    const add: ChatItem[] = [];
    if (r.text) add.push({ id: newId(), role: 'assistant', text: r.text });
    for (const draft of r.drafts) add.push({ id: newId(), role: 'draft', draft, state: 'open' });
    set({ items: [...state.items, ...add] });
  } catch (e) {
    if (ctrl !== mine) return;
    news = [...told, ...news];
    const message =
      e instanceof AiCancelled
        ? 'Dihentikan.'
        : e instanceof AiError
          ? e.message
          : 'Terjadi kesalahan. Coba lagi.';
    set({ items: [...state.items, { id: newId(), role: 'error', text: message, question: text }] });
  } finally {
    if (ctrl === mine) {
      ctrl = null;
      set({ step: null });
    }
  }
}

export const stopAnswer = () => ctrl?.abort();

/** Drops the failed question so a retry doesn't show it twice. */
export function takeFailedQuestion(errorId: number): string | null {
  const i = state.items.findIndex((x) => x.id === errorId);
  const err = state.items[i];
  if (!err || err.role !== 'error') return null;
  const items = state.items.filter((_, n) => n !== i);
  let last = items.length - 1;
  while (last >= 0 && items[last]?.role !== 'user') last--;
  set({ items: items.filter((_, n) => n !== last) });
  return err.question;
}

export function setDraftState(id: number, next: DraftState, txId?: string | null): void {
  const item = state.items.find((i) => i.id === id);
  if (!item || item.role !== 'draft') return;
  set({ items: state.items.map((i) => (i.id === id ? { ...item, state: next, txId } : i)) });
  if (next === 'saving') return;
  const what =
    item.draft.kind === 'budget'
      ? `Draf anggaran ${item.draft.categoryName} Rp ${item.draft.amount}`
      : `Draf transaksi Rp ${item.draft.input.amount} di ${item.draft.accountName}`;
  if (next === 'saved') news.push(`Info aplikasi: ${what} sudah disimpan pengguna.`);
  else if (next === 'dropped') news.push(`Info aplikasi: ${what} dibatalkan pengguna.`);
  else if (item.state === 'saved') news.push(`Info aplikasi: penyimpanan ${what} diurungkan.`);
}
