/// <reference types="jest" />
/// <reference types="node" />
/**
 * Assistant: request formats, tool loop (fake HTTP), lookups and drafts on real SQLite.
 * @jest-environment node
 */
import type { SQLiteDatabase } from 'expo-sqlite';

import { fresh } from '@/db/__tests__/sqlite';
import {
  adjustBalance,
  createDebt,
  createTransaction,
  listAccounts,
  listBudgets,
  listTransactions,
} from '@/db/repositories';
import { ACCOUNT_IDS } from '@/db/seed';
import { hideAmountsInText, parseChatText } from '@/lib/chatText';

import { ask, startConversation } from '../ai/agent';
import { AiCancelled, describeStatus, listModels } from '../ai/client';
import { getAiConfig, getAiKey, saveAiConfig, type AiConfig } from '../ai/config';
import { matchModels, normalizeBaseUrl, parseModelIds, resolveModelId } from '../ai/providers';
import { maskNumbers, runTool, saveDraft, type ToolContext } from '../ai/tools';

jest.mock('expo-crypto', () => {
  const nodeCrypto = require('node:crypto');
  return { randomUUID: () => nodeCrypto.randomUUID() };
});
const mockStore = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: async (k: string) => mockStore.get(k) ?? null,
  setItemAsync: async (k: string, v: string) => void mockStore.set(k, v),
  deleteItemAsync: async (k: string) => void mockStore.delete(k),
}));

const NOW = Date.UTC(2026, 11, 18, 3); // Fri 18 Dec 2026, 10:00 WIB; cycle from 27 Nov
const day = (iso: string) => Date.parse(`${iso}T05:00:00Z`);
const ctxOf = (db: SQLiteDatabase): ToolContext => ({
  db,
  now: NOW,
  payday: { paydayDay: 28, autoShiftWeekend: true, overrideStarts: [] },
});

async function seeded() {
  const { db } = await fresh();
  await adjustBalance(db, ACCOUNT_IDS.dana, 1_000_000);
  const exp = (amount: number, merchant: string, at: string, category_id = 'cat_exp_food') =>
    createTransaction(db, {
      type: 'EXPENSE',
      amount,
      account_id: ACCOUNT_IDS.dana,
      category_id,
      merchant,
      note: 'RAHASIA-NOTE',
      transaction_date: day(at),
    });
  await exp(25_000, 'Kopi Tuku', '2026-12-10');
  await exp(30_000, 'Kopi Tuku', '2026-12-12');
  await exp(50_000, 'VA 8808123456789012', '2026-12-13', 'cat_exp_bills');
  await exp(99_000, 'Warung lama', '2026-11-10');
  await createTransaction(db, {
    type: 'TRANSFER',
    amount: 200_000,
    admin_fee: 2_500,
    account_id: ACCOUNT_IDS.dana,
    to_account_id: ACCOUNT_IDS.cash,
    transaction_date: day('2026-12-14'),
  });
  return db;
}

const call = async (db: SQLiteDatabase, name: string, input: Record<string, unknown> | null) => {
  const r = await runTool(ctxOf(db), { id: 'x', name, input });
  return { ...r, json: r.isError ? null : JSON.parse(r.output) };
};

describe('tools', () => {
  it('summarises cycles with fees, categories and merchants', async () => {
    const db = await seeded();
    const { json } = await call(db, 'ringkasan_siklus', { jumlah_siklus: 2 });
    const [cur, prev] = json.siklus;
    expect(cur).toMatchObject({ dari: '2026-11-27', berjalan: true, pengeluaran: 107_500 });
    expect(cur.hari_ke).toBe(22);
    expect(cur.pengeluaran_per_kategori[0]).toEqual({ kategori: 'Makan', total: 55_000 });
    expect(cur.merchant_terbesar[0]).toEqual({ merchant: 'Kopi Tuku', total: 55_000, kali: 2 });
    expect(prev).toMatchObject({ berjalan: false, pengeluaran: 99_000 });
  });

  it('searches with inclusive dates and never leaks notes or long numbers', async () => {
    const db = await seeded();
    const a = await call(db, 'cari_transaksi', { dari: '2026-12-10', sampai: '2026-12-12' });
    expect(a.json).toMatchObject({ jumlah_cocok: 2, total_pengeluaran: 55_000 });
    const all = await call(db, 'cari_transaksi', {});
    expect(all.output).not.toContain('RAHASIA');
    expect(all.output).not.toContain('8808123456789012');
    expect(all.output).toContain('****9012');
    expect((await call(db, 'cari_transaksi', { kata_kunci: 'rahasia' })).json.jumlah_cocok).toBe(0);
    expect((await call(db, 'cari_transaksi', { kategori: 'lainnya' })).isError).toBe(false);
  });

  it('keeps names of people who owe money on the phone', async () => {
    const db = await seeded();
    const debt = { principal: 500_000, due_date: null, installment_amount: null, note: null };
    await createDebt(db, { ...debt, kind: 'RECEIVABLE', party: 'Budi' });
    await createDebt(db, { ...debt, kind: 'PAYLATER', party: 'SPayLater' });
    const r = await call(db, 'posisi_keuangan', {});
    expect(r.output).not.toContain('Budi');
    expect(r.json.piutang).toEqual({ jumlah: 1, total: 500_000 });
    expect(r.json.utang[0]).toMatchObject({ kepada: 'SPayLater', sisa: 500_000 });
    const cash = (await listAccounts(db)).reduce((s, x) => s + x.balance, 0);
    expect(r.json.kekayaan_bersih).toBe(cash);
  });

  it('drafts change nothing until saved', async () => {
    const db = await seeded();
    const before = await listAccounts(db);
    const r = await call(db, 'draf_transaksi', {
      jenis: 'pengeluaran',
      nominal: 25000,
      akun: 'dana',
      kategori: 'makan',
      merchant: 'Kopi',
    });
    expect(await listAccounts(db)).toEqual(before);
    const n = (await listTransactions(db)).length;
    expect(await saveDraft(db, r.draft!)).toEqual(expect.any(String));
    expect((await listTransactions(db)).length).toBe(n + 1);
    const bal = (await listAccounts(db)).find((x) => x.id === ACCOUNT_IDS.dana)!.balance;
    expect(bal).toBe(before.find((x) => x.id === ACCOUNT_IDS.dana)!.balance - 25_000);

    const b = await call(db, 'draf_anggaran', { kategori: 'Makan', nominal: 1_500_000 });
    expect(await listBudgets(db, 0, NOW)).toHaveLength(0);
    expect(await saveDraft(db, b.draft!)).toBeNull();
    expect((await listBudgets(db, 0, NOW))[0]!.amount).toBe(1_500_000);
  });

  it.each([
    ['draf_transaksi', { jenis: 'pengeluaran', nominal: 1.5, akun: 'dana' }],
    ['draf_transaksi', { jenis: 'pengeluaran', nominal: -5, akun: 'dana' }],
    ['draf_transaksi', { jenis: 'pengeluaran', nominal: 5000, akun: 'BCA' }],
    ['draf_transaksi', { jenis: 'transfer', nominal: 5000, akun: 'dana', ke_akun: 'dana' }],
    [
      'draf_transaksi',
      { jenis: 'pengeluaran', nominal: 5000, akun: 'dana', tanggal: '2026-12-19' },
    ],
    ['cari_transaksi', { dari: '2026-02-30' }],
    ['ringkasan_siklus', { jumlah_siklus: 99 }],
    ['hapus_semua', {}],
    ['toString', {}],
    ['cari_transaksi', null],
  ])('rejects bad input: %s %j', async (name, input) => {
    const { db } = await fresh();
    const r = await call(db, name, input);
    expect(r.isError).toBe(true);
    expect(r.draft).toBeUndefined();
  });
});

type Sent = { url: string; headers: Record<string, string>; body: any };
function fakeFetch(replies: { status?: number; json: unknown }[]): Sent[] {
  const sent: Sent[] = [];
  globalThis.fetch = (async (url: string, init: any) => {
    sent.push({ url, headers: init.headers, body: init.body ? JSON.parse(init.body) : null });
    const r = replies.shift();
    if (!r) throw new Error('no reply left');
    return new Response(JSON.stringify(r.json), { status: r.status ?? 200 });
  }) as typeof fetch;
  return sent;
}

const cfg = (p: Partial<AiConfig>): AiConfig => ({
  provider: 'claude',
  baseUrl: 'https://api.anthropic.com/v1',
  model: 'm',
  apiKey: 'test-key',
  ...p,
});

const thinking = { type: 'thinking', thinking: '', signature: 'sig' };
const reasoning = { type: 'reasoning', id: 'rs_1', encrypted_content: 'enc', summary: [] };
const signed = {
  role: 'assistant',
  content: null,
  tool_calls: [
    {
      id: 'c1',
      type: 'function',
      function: { name: 'posisi_keuangan', arguments: '{}' },
      extra_content: { google: { thought_signature: 'ts' } },
    },
  ],
};

describe('conversation', () => {
  const realFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  it.each([
    [
      cfg({}),
      {
        content: [thinking, { type: 'tool_use', id: 'c1', name: 'posisi_keuangan', input: {} }],
        stop_reason: 'tool_use',
      },
      { content: [{ type: 'text', text: 'Beres' }], stop_reason: 'end_turn' },
      '/v1/messages',
      (b: any) => {
        expect(b.messages[1].content[0]).toEqual(thinking);
        expect(b.messages[2].content[0]).toMatchObject({ type: 'tool_result', tool_use_id: 'c1' });
      },
    ],
    [
      cfg({ provider: 'openai', baseUrl: 'https://api.openai.com/v1' }),
      {
        status: 'completed',
        output: [
          reasoning,
          { type: 'function_call', call_id: 'c1', name: 'posisi_keuangan', arguments: '{}' },
        ],
      },
      {
        status: 'completed',
        output: [
          { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'Beres' }] },
        ],
      },
      '/v1/responses',
      (b: any) => {
        expect(b.store).toBe(false);
        expect(b.input[1]).toEqual(reasoning);
        expect(b.input[3]).toMatchObject({ type: 'function_call_output', call_id: 'c1' });
      },
    ],
    [
      cfg({
        provider: 'gemini',
        baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
      }),
      { choices: [{ message: signed, finish_reason: 'tool_calls' }] },
      { choices: [{ message: { role: 'assistant', content: 'Beres' }, finish_reason: 'stop' }] },
      '/openai/chat/completions',
      (b: any) => {
        expect(b.messages[2]).toEqual(signed);
        expect(b.messages[3]).toMatchObject({ role: 'tool', tool_call_id: 'c1' });
      },
    ],
  ])(
    'runs the tool loop and replays the reply verbatim (%#)',
    async (c, first, last, path, check) => {
      const db = await seeded();
      const sent = fakeFetch([{ json: first }, { json: last }]);
      const conv = await startConversation(c, ctxOf(db));
      const steps: string[] = [];
      const r = await ask(conv, 'Saldo?', ctxOf(db), { onStep: (s) => steps.push(s) });
      expect(r.text).toBe('Beres');
      expect(sent).toHaveLength(2);
      expect(sent[0]!.url.endsWith(path)).toBe(true);
      check(sent[1]!.body);
      expect(steps[0]).toBe('Melihat saldo dan utang…');
      expect(JSON.stringify(sent.map((s) => s.body))).not.toContain('test-key');
    },
  );

  it('collects drafts and restores the history after a failure', async () => {
    const db = await seeded();
    const input = { jenis: 'pengeluaran', nominal: 25000, akun: 'DANA' };
    const toolUse = {
      content: [{ type: 'tool_use', id: 'a', name: 'draf_transaksi', input }],
      stop_reason: 'tool_use',
    };
    fakeFetch([
      { json: toolUse },
      { json: { content: [{ type: 'text', text: 'Tekan Simpan ya' }], stop_reason: 'end_turn' } },
      { json: toolUse },
      { status: 400, json: { error: { message: 'bad' } } },
    ]);
    const conv = await startConversation(cfg({}), ctxOf(db));
    const ok = await ask(conv, 'catat kopi 25rb', ctxOf(db));
    expect(ok.drafts).toHaveLength(1);
    const len = conv.history.length;
    await expect(ask(conv, 'lagi', ctxOf(db))).rejects.toThrow('ditolak (400)');
    expect(conv.history).toHaveLength(len);
  });

  it('retries without `include` for models that have no reasoning', async () => {
    const db = await seeded();
    const sent = fakeFetch([
      {
        status: 400,
        json: { error: { message: 'Encrypted content is not supported with this model.' } },
      },
      { json: { output: [{ type: 'message', content: [{ type: 'output_text', text: 'ok' }] }] } },
    ]);
    const c = cfg({ provider: 'openai', baseUrl: 'https://api.openai.com/v1' });
    const conv = await startConversation(c, ctxOf(db));
    expect((await ask(conv, 'hai', ctxOf(db))).text).toBe('ok');
    expect(sent[1]!.body.include).toBeUndefined();
  });

  it('stops before sending when cancelled', async () => {
    const db = await seeded();
    const sent = fakeFetch([]);
    const conv = await startConversation(cfg({}), ctxOf(db));
    const ctrl = new AbortController();
    ctrl.abort();
    await expect(ask(conv, 'hai', ctxOf(db), { signal: ctrl.signal })).rejects.toBeInstanceOf(
      AiCancelled,
    );
    expect(sent).toHaveLength(0);
    expect(conv.history).toHaveLength(0);
  });

  it('lists chat models with the key in a header only', async () => {
    const sent = fakeFetch([
      { json: { data: [{ id: 'models/gemini-x' }, { id: 'gemini-embedding-2' }] } },
    ]);
    const ids = await listModels({
      provider: 'gemini',
      baseUrl: 'https://g.test/openai',
      apiKey: 'test-key',
    });
    expect(ids).toEqual(['gemini-x']);
    expect(sent[0]!.url).toBe('https://g.test/openai/models');
    expect(sent[0]!.headers.Authorization).toBe('Bearer test-key');
  });
});

describe('config', () => {
  it('never hands a custom key to another address', async () => {
    const c = cfg({ provider: 'custom', baseUrl: 'https://a.test/v1', apiKey: 'k1' });
    await saveAiConfig(c);
    expect(await getAiConfig()).toEqual(c);
    expect(await getAiKey('custom', 'https://b.test/v1')).toBeNull();
    expect(await getAiKey('openai', 'https://a.test/v1')).toBeNull();
  });

  it('accepts https addresses only', () => {
    expect(normalizeBaseUrl(' https://openrouter.ai/api/v1/ ')).toBe(
      'https://openrouter.ai/api/v1',
    );
    expect(normalizeBaseUrl('https://a.test/v1/chat/completions')).toBe('https://a.test/v1');
    for (const bad of [
      'http://a.test/v1',
      'https://u:p@a.test',
      'https://a.test/v1?k=1',
      '',
      'a.test',
    ])
      expect(normalizeBaseUrl(bad)).toBeNull();
    expect(parseModelIds({ error: 1 })).toEqual([]);
  });

  it('turns display names into model ids', () => {
    const ids = ['gemini-4-carbon', 'gemini-4-neon', 'gemini-helium', 'gemini-3.8-flash'];
    for (const typed of [
      'gemini-4-neon',
      'Gemini Neon',
      'neon',
      'Gemini 4 Neon',
      'models/gemini-4-neon',
    ])
      expect(resolveModelId(ids, typed)).toBe('gemini-4-neon');
    expect(resolveModelId(ids, 'Gemini 3.8 Flash')).toBe('gemini-3.8-flash');
    for (const unclear of ['gemini', 'gemini 4', 'argon', '', '?'])
      expect(resolveModelId(ids, unclear)).toBeNull();
    expect(resolveModelId(['gpt-6', 'gpt-6-mini'], 'GPT 6')).toBe('gpt-6');
    expect(matchModels(ids, '')).toEqual(ids);
  });

  it('explains common failures', () => {
    expect(
      describeStatus(400, '* GenerateContentRequest.model: unexpected model name format'),
    ).toContain('Nama model tidak dikenali');
    expect(describeStatus(401, '')).toContain('API key ditolak');
    expect(describeStatus(400, 'API key not valid. Please pass a valid API key.')).toContain(
      'API key',
    );
    expect(describeStatus(400, 'Please pass a valid API key')).toContain('API key ditolak');
    expect(describeStatus(400, 'Your credit balance is too low')).toContain('Saldo');
    expect(describeStatus(429, '')).toContain('Terlalu banyak');
  });
});

describe('chat text', () => {
  it('parses bold, bullets and headings', () => {
    expect(parseChatText('## Hasil\n\n- **Makan**: Rp 55.000\n2. dua')).toEqual([
      { marker: null, spans: [{ text: 'Hasil', bold: true }] },
      {
        marker: '•',
        spans: [
          { text: 'Makan', bold: true },
          { text: ': Rp 55.000', bold: false },
        ],
      },
      { marker: '2.', spans: [{ text: 'dua', bold: false }] },
    ]);
  });

  it('hides amounts but keeps other numbers', () => {
    const t = hideAmountsInText(
      'Kamu pakai Rp 1.250.000 (25%) dari Rp1,5 juta, 3 kali, kopi 25rb.',
    );
    expect(t).toBe('Kamu pakai Rp •••••• (25%) dari Rp ••••••, 3 kali, kopi Rp ••••••.');
    expect(maskNumbers('Toko 24 jam')).toBe('Toko 24 jam');
  });
});
