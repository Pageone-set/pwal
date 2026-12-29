/** Assistant answers: a tiny Markdown subset (bold, bullets) for display. Pure. */

export interface ChatSpan {
  text: string;
  bold: boolean;
}
export interface ChatLine {
  /** '•', '1.' … or null for a paragraph. */
  marker: string | null;
  spans: ChatSpan[];
}

function spans(line: string): ChatSpan[] {
  return line
    .split(/(\*\*[^*]+\*\*)/)
    .filter(Boolean)
    .map((p) =>
      p.length > 4 && p.startsWith('**') && p.endsWith('**')
        ? { text: p.slice(2, -2), bold: true }
        : { text: p.replace(/`/g, ''), bold: false },
    );
}

/** Blank lines are dropped (spacing comes from layout); headings become bold lines. */
export function parseChatText(text: string): ChatLine[] {
  const out: ChatLine[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const h = /^#{1,6}\s+(.*)$/.exec(line);
    const b = /^([-*•]|\d{1,2}[.)])\s+(.*)$/.exec(line);
    if (h)
      out.push({ marker: null, spans: [{ text: (h[1] ?? '').replace(/\*\*/g, ''), bold: true }] });
    else if (b)
      out.push({ marker: /\d/.test(b[1] ?? '') ? (b[1] ?? '') : '•', spans: spans(b[2] ?? '') });
    else out.push({ marker: null, spans: spans(line) });
  }
  return out;
}

/** "Sembunyikan nominal": replaces rupiah amounts in free text. */
export function hideAmountsInText(text: string): string {
  return text.replace(
    /[-−+]?\s?\bRp\.?\s?\d[\d.,]*(?:\s?(?:ribu|rb|juta|jt|miliar|k)\b)?|\b\d[\d.,]*\s?(?:ribu|rb|juta|jt|miliar)\b|\b\d{1,3}(?:\.\d{3})+\b/gi,
    (m) => `${/^\s/.test(m) ? ' ' : ''}Rp ••••••`,
  );
}
