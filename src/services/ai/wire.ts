/**
 * The three request formats behind one interface. Pure: builds bodies, reads replies.
 * History items stay in the provider's own shape and are replayed verbatim, because
 * reasoning blocks (Claude), encrypted reasoning items (OpenAI) and thought signatures
 * (Gemini) must come back unchanged. History is append-only.
 */
import type { WireKind } from './providers';

export interface ToolSpec {
  name: string;
  description: string;
  /** JSON Schema of the arguments. */
  parameters: Record<string, unknown>;
}

export interface ToolCall {
  id: string;
  name: string;
  /** null when the model sent something that isn't a JSON object. */
  input: Record<string, unknown> | null;
}

export interface ToolOutput {
  call: ToolCall;
  output: string;
  isError: boolean;
}

export interface Reply {
  text: string;
  calls: ToolCall[];
  /** Append these to the history as they are. */
  items: unknown[];
  stop: 'end' | 'tools' | 'length' | 'refusal';
}

export interface Wire {
  path: string;
  headers: (key: string) => Record<string, string>;
  body: (a: {
    model: string;
    system: string;
    history: readonly unknown[];
    tools: readonly ToolSpec[];
  }) => Record<string, unknown>;
  parse: (json: unknown) => Reply;
  user: (text: string) => unknown;
  results: (outputs: readonly ToolOutput[]) => unknown[];
}

export class WireError extends Error {}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const objects = (v: unknown): Obj[] => (Array.isArray(v) ? v.filter(isObj) : []);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

function parseArgs(raw: unknown): Obj | null {
  if (isObj(raw)) return raw;
  if (raw === '' || raw === undefined || raw === null) return {};
  try {
    const v: unknown = JSON.parse(str(raw));
    return isObj(v) ? v : null;
  } catch {
    return null;
  }
}

const MAX_OUTPUT = 8000;

const anthropic: Wire = {
  path: '/messages',
  headers: (key) => ({ 'x-api-key': key, 'anthropic-version': '2023-06-01' }),
  body: ({ model, system, history, tools }) => ({
    model,
    max_tokens: MAX_OUTPUT,
    system,
    cache_control: { type: 'ephemeral' },
    tools: tools.map((t) => ({
      name: t.name,
      description: t.description,
      input_schema: t.parameters,
    })),
    messages: history,
  }),
  parse: (json) => {
    const r = isObj(json) ? json : {};
    if (!Array.isArray(r.content)) throw new WireError('Balasan AI tidak dikenali.');
    const blocks = objects(r.content);
    const stop =
      r.stop_reason === 'tool_use'
        ? 'tools'
        : r.stop_reason === 'refusal'
          ? 'refusal'
          : r.stop_reason === 'max_tokens'
            ? 'length'
            : 'end';
    return {
      text: blocks
        .filter((b) => b.type === 'text')
        .map((b) => str(b.text))
        .join('')
        .trim(),
      calls: blocks
        .filter((b) => b.type === 'tool_use')
        .map((b) => ({ id: str(b.id), name: str(b.name), input: parseArgs(b.input) })),
      items: [{ role: 'assistant', content: r.content }],
      stop,
    };
  },
  user: (text) => ({ role: 'user', content: text }),
  // All results in one user message.
  results: (outputs) => [
    {
      role: 'user',
      content: outputs.map((o) => ({
        type: 'tool_result',
        tool_use_id: o.call.id,
        content: o.output,
        ...(o.isError ? { is_error: true } : {}),
      })),
    },
  ],
};

const bearer = (key: string) => ({ Authorization: `Bearer ${key}` });

const openaiResponses: Wire = {
  path: '/responses',
  headers: bearer,
  body: ({ model, system, history, tools }) => ({
    model,
    instructions: system,
    input: history,
    // Nothing kept for later retrieval; reasoning travels with us, encrypted.
    store: false,
    include: ['reasoning.encrypted_content'],
    tools: tools.map((t) => ({
      type: 'function',
      name: t.name,
      description: t.description,
      parameters: t.parameters,
      strict: false,
    })),
  }),
  parse: (json) => {
    const r = isObj(json) ? json : {};
    if (!Array.isArray(r.output)) throw new WireError('Balasan AI tidak dikenali.');
    const items = objects(r.output);
    const parts = items.filter((i) => i.type === 'message').flatMap((i) => objects(i.content));
    const refused = parts.some((p) => p.type === 'refusal');
    const calls = items
      .filter((i) => i.type === 'function_call')
      .map((i) => ({ id: str(i.call_id), name: str(i.name), input: parseArgs(i.arguments) }));
    return {
      text: parts
        .filter((p) => p.type === 'output_text')
        .map((p) => str(p.text))
        .join('')
        .trim(),
      calls,
      items: r.output,
      stop: refused
        ? 'refusal'
        : r.status === 'incomplete'
          ? 'length'
          : calls.length
            ? 'tools'
            : 'end',
    };
  },
  user: (text) => ({ role: 'user', content: text }),
  results: (outputs) =>
    outputs.map((o) => ({ type: 'function_call_output', call_id: o.call.id, output: o.output })),
};

const openaiChat: Wire = {
  path: '/chat/completions',
  headers: bearer,
  body: ({ model, system, history, tools }) => ({
    model,
    messages: [{ role: 'system', content: system }, ...history],
    tools: tools.map((t) => ({
      type: 'function',
      function: { name: t.name, description: t.description, parameters: t.parameters },
    })),
  }),
  parse: (json) => {
    const choice = objects(isObj(json) ? json.choices : undefined)[0];
    const msg = choice?.message;
    if (!choice || !isObj(msg)) throw new WireError('Balasan AI tidak dikenali.');
    const calls = objects(msg.tool_calls).map((c) => {
      const f = isObj(c.function) ? c.function : {};
      return { id: str(c.id), name: str(f.name), input: parseArgs(f.arguments) };
    });
    const reason = choice.finish_reason;
    return {
      text: str(msg.content).trim(),
      calls,
      items: [msg],
      stop:
        reason === 'content_filter' || (!!msg.refusal && !calls.length)
          ? 'refusal'
          : reason === 'length'
            ? 'length'
            : calls.length
              ? 'tools'
              : 'end',
    };
  },
  user: (text) => ({ role: 'user', content: text }),
  results: (outputs) =>
    outputs.map((o) => ({ role: 'tool', tool_call_id: o.call.id, content: o.output })),
};

export const WIRES: Record<WireKind, Wire> = {
  anthropic,
  'openai-responses': openaiResponses,
  'openai-chat': openaiChat,
};
