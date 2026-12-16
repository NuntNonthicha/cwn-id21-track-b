/**
 * One HTTP call Dispatcher → NGINX (DESIGN.md §2 API contract, OpenAI-compatible).
 * POST {AI_BASE_URL}/v1/chat/completions · Authorization: Bearer AI_API_KEY · timeout 60 s (AbortController,
 * covering headers and body) · X-Upstream / X-Request-Id are read from the response, never generated here.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { AI_TIMEOUT_MS } from './g5';

export const SYSTEM_PROMPT =
  'You read one invoice image. Reply with exactly one JSON object and nothing else, keys in this order: ' +
  '{"invoice_no": "...", "invoice_date": "...", "seller": "...", "client": "...", "net": "...", "vat": "...", "gross": "..."}. ' +
  'Copy amounts exactly as printed. Use null for any field you cannot read.';
export const USER_PROMPT = 'Extract the invoice header and summary totals as JSON.';

export interface AiConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  timeoutMs: number;
  /** Directory used to resolve relative file_path values. */
  uploadDir?: string;
  fetchImpl?: typeof fetch;
}

export function aiConfigFromEnv(env: NodeJS.ProcessEnv = process.env): AiConfig {
  return {
    baseUrl: env.AI_BASE_URL || 'http://nginx:8080',
    apiKey: env.AI_API_KEY || '',
    model: env.AI_MODEL || 'invoiceflow-vlm',
    timeoutMs: Number(env.AI_TIMEOUT_MS) > 0 ? Number(env.AI_TIMEOUT_MS) : AI_TIMEOUT_MS,
    uploadDir: env.UPLOAD_DIR || undefined,
  };
}

export interface AiCallInput {
  itemId: string;
  fileName: string;
  filePath: string;
  /** 1, 2 or 3 → X-Item-Attempt */
  attempt: number;
}

export interface AiCallResult {
  httpStatus: number | null;
  /** Raw X-Upstream header (may hold several addresses after failover). */
  upstream: string | null;
  requestId: string | null;
  bodyText: string | null;
  /** Set when no HTTP response was obtained (timeout, connection refused, unreadable image). */
  transportError?: string;
  durationMs: number;
}

export function completionsUrl(baseUrl: string): string {
  const b = baseUrl.replace(/\/+$/, '');
  return /\/v1$/.test(b) ? `${b}/chat/completions` : `${b}/v1/chat/completions`;
}

function mimeOf(buf: Uint8Array): string {
  return buf.length >= 4 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 ? 'image/png' : 'image/jpeg';
}

/** HTTP header values must be Latin-1; percent-encode names with other characters (Thai, emoji…). */
export function headerSafe(v: string): string {
  return /^[\x20-\x7e]*$/.test(v) ? v : encodeURIComponent(v);
}

export function buildRequestBody(model: string, dataUrl: string) {
  return {
    model,
    temperature: 0,
    max_tokens: 256,
    stream: false,
    logprobs: true,
    top_logprobs: 1,
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      {
        role: 'user',
        content: [
          { type: 'image_url', image_url: { url: dataUrl } },
          { type: 'text', text: USER_PROMPT },
        ],
      },
    ],
  };
}

export async function callAi(input: AiCallInput, cfg: AiConfig): Promise<AiCallResult> {
  const started = Date.now();
  const done = (r: Omit<AiCallResult, 'durationMs'>): AiCallResult => ({ ...r, durationMs: Date.now() - started });

  let image: Buffer;
  try {
    const p = path.isAbsolute(input.filePath) ? input.filePath : path.resolve(cfg.uploadDir ?? process.cwd(), input.filePath);
    image = await readFile(p);
  } catch (e) {
    return done({ httpStatus: null, upstream: null, requestId: null, bodyText: null, transportError: `cannot read image: ${(e as Error).message}` });
  }
  const body = JSON.stringify(buildRequestBody(cfg.model, `data:${mimeOf(image)};base64,${image.toString('base64')}`));

  const ctrl = new AbortController();
  // G5: only a reply slower than timeoutMs ("เกิน 60 วินาที") fails, so abort 1 ms after the limit.
  const timer = setTimeout(() => ctrl.abort(), cfg.timeoutMs + 1);
  try {
    const res = await (cfg.fetchImpl ?? fetch)(completionsUrl(cfg.baseUrl), {
      method: 'POST',
      signal: ctrl.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey}`,
        'X-Item-Id': input.itemId,
        'X-Item-Filename': headerSafe(input.fileName),
        'X-Item-Attempt': String(input.attempt),
      },
      body,
    });
    const upstream = res.headers.get('x-upstream');
    const requestId = res.headers.get('x-request-id');
    let text: string | null = null;
    try {
      text = await res.text();
    } catch (e) {
      const msg = ctrl.signal.aborted ? `timeout > ${cfg.timeoutMs / 1000} s` : `body read failed: ${(e as Error).message}`;
      return done({ httpStatus: res.status, upstream, requestId, bodyText: null, transportError: msg });
    }
    return done({ httpStatus: res.status, upstream, requestId, bodyText: text });
  } catch (e) {
    const err = e as Error & { cause?: { code?: string; message?: string } };
    const msg = ctrl.signal.aborted
      ? `timeout > ${cfg.timeoutMs / 1000} s`
      : `connection failed: ${err.cause?.code ?? err.cause?.message ?? err.message}`;
    return done({ httpStatus: null, upstream: null, requestId: null, bodyText: null, transportError: msg });
  } finally {
    clearTimeout(timer);
  }
}
