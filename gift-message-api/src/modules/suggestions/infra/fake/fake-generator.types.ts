export const FAKE_MODES = [
  'ok',
  'timeout',
  'rate_limited',
  'server_error',
  'invalid_output',
  'unauthorized',
] as const;
export type FakeMode = (typeof FAKE_MODES)[number];
