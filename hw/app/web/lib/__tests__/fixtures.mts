/**
 * Test fixtures: reproduce what mock-ai answers for a file name (DESIGN.md §4 part 3, problem lines 215–217)
 * so the TEST-DATA.md rows go through the same conversion path as the web (content → answer → classify).
 */
import type { LogprobToken } from '../rules.ts';

const NAME_RE = /^n(\d+)_v(\d+)_g(\d+)_m([0-4])(?:_.*)?$/;
const DEFAULT = { net: 10000, vat: 700, gross: 10700, m: 0 };

/** cents → invoice text, e.g. 1000000 → "$ 10 000,00" · 10700 → "$ 107,00" */
export function centsToText(c: number): string {
  const int = Math.floor(c / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `$ ${int},${String(c % 100).padStart(2, '0')}`;
}

export function mockFields(fileName: string) {
  const base = fileName.replace(/\.[^.]+$/, '');
  const m = NAME_RE.exec(base);
  if (!m) return { ...DEFAULT };
  return { net: Number(m[1]), vat: Number(m[2]), gross: Number(m[3]), m: Number(m[4]) };
}

/** `choices[0].message.content` that mock-ai would return for this file. */
export function mockContent(fileName: string): string {
  const f = mockFields(fileName);
  const keys = ['invoice_no', 'invoice_date', 'seller', 'client'];
  const obj: Record<string, string | null> = {};
  keys.forEach((k, i) => (obj[k] = i < f.m ? null : 'MOCK'));
  obj.net = centsToText(f.net);
  obj.vat = centsToText(f.vat);
  obj.gross = f.gross === 0 ? null : centsToText(f.gross);
  return JSON.stringify(obj).replace(/":/g, '": ').replace(/,"/g, ', "');
}

/** Tokenise content like the mock: the gross value is split in 3 tokens whose logprobs sum to ln(0.905). */
export function mockLogprobs(content: string): LogprobToken[] {
  const m = /"gross"\s*:\s*("([^"]*)"|null)/.exec(content)!;
  const valueStart = m.index + m[0].length - m[1].length + (m[1] === 'null' ? 0 : 1);
  const valueLen = m[1] === 'null' ? 4 : m[2].length;
  const before = content.slice(0, valueStart);
  const value = content.slice(valueStart, valueStart + valueLen);
  const after = content.slice(valueStart + valueLen);
  const part = Math.ceil(value.length / 3);
  const pieces = [value.slice(0, part), value.slice(part, 2 * part), value.slice(2 * part)].filter((p) => p);
  const lp = Math.log(0.905) / pieces.length;
  return [
    { token: before, logprob: -0.0001 },
    ...pieces.map((p) => ({ token: p, logprob: lp })),
    { token: after, logprob: -0.0002 },
  ];
}
