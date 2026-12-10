import { LlmError } from '../lib/errors';
import { MAX_MESSAGE_LENGTH, MAX_SUGGESTIONS } from './prompt';

function stripCodeFence(raw: string): string {
  const trimmed = raw.trim();
  const fenceMatch = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return fenceMatch?.[1] ?? trimmed;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

const HTML_ENTITY = /&(#\d+|#x[0-9a-fA-F]+|amp|quot|apos|#39|lt|gt|nbsp);/g;

/**
 * The model occasionally escapes accented characters as HTML entities
 * ("Parab&#233;ns"). Left alone, that text reaches the screen literally,
 * so we normalize it to plain characters before validating.
 */
function decodeHtmlEntities(value: string): string {
  return value.replace(HTML_ENTITY, (match, body: string) => {
    if (body === 'amp') return '&';
    if (body === 'quot') return '"';
    if (body === 'apos' || body === '#39') return "'";
    if (body === 'lt') return '<';
    if (body === 'gt') return '>';
    if (body === 'nbsp') return ' ';

    const code = body.startsWith('#x')
      ? Number.parseInt(body.slice(2), 16)
      : Number(body.slice(1));

    if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return match;

    return String.fromCodePoint(code);
  });
}

/**
 * Validates and normalizes what the model returned.
 * Anything outside the contract becomes an `invalid_output` error, which the
 * service turns into the deterministic fallback.
 */
export function parseSuggestions(raw: string): string[] {
  let parsed: unknown;

  try {
    parsed = JSON.parse(stripCodeFence(raw));
  } catch {
    throw new LlmError('invalid_output', 'Model response was not valid JSON');
  }

  const list = isRecord(parsed) && Array.isArray(parsed.suggestions) ? parsed.suggestions : null;
  if (!list) {
    throw new LlmError('invalid_output', 'Model response did not contain a suggestions array');
  }

  const seen = new Set<string>();
  const cleaned: string[] = [];

  for (const item of list) {
    if (typeof item !== 'string') continue;

    const message = decodeHtmlEntities(item).replace(/\s+/g, ' ').trim();
    if (message.length === 0 || message.length > MAX_MESSAGE_LENGTH) continue;

    const dedupeKey = message.toLocaleLowerCase('pt-BR');
    if (seen.has(dedupeKey)) continue;

    seen.add(dedupeKey);
    cleaned.push(message);
  }

  if (cleaned.length < 2) {
    throw new LlmError(
      'invalid_output',
      `Model returned ${cleaned.length} usable suggestion(s); at least 2 are required`,
    );
  }

  return cleaned.slice(0, MAX_SUGGESTIONS);
}
