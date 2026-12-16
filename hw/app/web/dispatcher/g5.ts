/**
 * G5 — at most 3 attempts per item, then ERROR (DESIGN.md §2.4, §2.5, §3.3). No I/O.
 *
 * An attempt fails when: HTTP ≠ 200 · timeout > 60 s · connection error · body/content not JSON ·
 * no usable logprobs (assumption A-2). The model result is handed to rules.ts (R1–R4 + G7).
 */
import {
  parseModelContent,
  computeConfPct,
  classify,
  G5_MAX_ATTEMPTS,
  G5_TIMEOUT_MS,
  type Answer,
  type ClassifiedStatus,
  type LogprobToken,
} from '../lib/rules';

export const MAX_ATTEMPTS = G5_MAX_ATTEMPTS; // 3
export const AI_TIMEOUT_MS = G5_TIMEOUT_MS; // 60 000

/** Status after a failed attempt. `attempts` = attempts already made, including the one that just failed. */
export function statusAfterFailure(attempts: number): 'QUEUED' | 'ERROR' {
  return attempts >= MAX_ATTEMPTS ? 'ERROR' : 'QUEUED';
}

/** Whether one more attempt may be sent (there is never a 4th). */
export function canAttempt(attempts: number): boolean {
  return attempts < MAX_ATTEMPTS;
}

export type AttemptOutcome =
  | {
      ok: true;
      answer: Answer;
      status: ClassifiedStatus;
      m: number;
      d: number | null;
      confPct: number;
      rawText: string;
      rawLogprobs: LogprobToken[];
    }
  | { ok: false; error: string };

function snippet(s: string, n = 200): string {
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n)}…` : t;
}

/** Turn one HTTP result into a success (answer + status) or a failed attempt. */
export function interpretCompletion(httpStatus: number | null, bodyText: string | null, transportError?: string): AttemptOutcome {
  if (transportError) return { ok: false, error: transportError };
  if (httpStatus === null) return { ok: false, error: 'no response' };
  if (httpStatus !== 200) {
    const hint = httpStatus === 401 ? ' (AI_API_KEY ไม่ถูกต้องหรือไม่ได้ส่ง)' : '';
    return { ok: false, error: `HTTP ${httpStatus}${hint}${bodyText ? `: ${snippet(bodyText)}` : ''}` };
  }
  let body: unknown;
  try {
    body = JSON.parse(bodyText ?? '');
  } catch {
    return { ok: false, error: `response is not JSON: ${snippet(bodyText ?? '')}` };
  }
  const choice = (body as { choices?: Array<{ message?: { content?: unknown }; logprobs?: { content?: unknown } }> })
    ?.choices?.[0];
  const content = choice?.message?.content;
  const answer = parseModelContent(content);
  if (answer === null) {
    return { ok: false, error: `model content is not a JSON object: ${snippet(typeof content === 'string' ? content : String(content))}` };
  }
  const tokens = choice?.logprobs?.content;
  const confPct = computeConfPct(Array.isArray(tokens) ? (tokens as LogprobToken[]) : null);
  if (confPct === null) return { ok: false, error: 'missing or unusable logprobs for gross' };
  const c = classify(answer);
  return {
    ok: true,
    answer,
    status: c.status,
    m: c.m,
    d: c.d,
    confPct,
    rawText: content as string,
    rawLogprobs: tokens as LogprobToken[],
  };
}
