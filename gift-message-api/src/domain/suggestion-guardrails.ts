import { messageKey, type GiftRequest } from './gift-request.js';

export type GuardrailViolation =
  'count' | 'length' | 'placeholder' | 'url' | 'duplicate' | 'excluded';

export type GuardrailResult =
  { ok: true } | { ok: false; reason: GuardrailViolation };

const PLACEHOLDER = /\[[^\]]*\]|\{[^}]*\}|<[^<>]*>/;
const LINK = /https?:\/\/|www\.|\b[\w-]+\.(?:com|net|org|io)\b/i;

const hasBadLength = (text: string) => {
  const { length } = text.trim();
  return length < 10 || length > 200;
};

export function checkSuggestions(
  texts: readonly string[],
  request: GiftRequest,
): GuardrailResult {
  const violation = findViolation(texts, request);
  return violation ? { ok: false, reason: violation } : { ok: true };
}

function findViolation(
  texts: readonly string[],
  request: GiftRequest,
): GuardrailViolation | undefined {
  if (texts.length < 2 || texts.length > 3) return 'count';
  if (texts.some(hasBadLength)) return 'length';
  if (texts.some((text) => PLACEHOLDER.test(text))) return 'placeholder';
  if (texts.some((text) => LINK.test(text))) return 'url';
  if (new Set(texts.map(messageKey)).size < texts.length) return 'duplicate';
  if (texts.some((text) => request.excludes(text))) return 'excluded';
  return undefined;
}
