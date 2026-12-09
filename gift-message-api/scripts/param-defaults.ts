interface ParamLike {
  name: string;
  options: { default?: unknown };
}

// Only the Firebase CLI applies the params' defaults; outside it an unset or
// empty variable takes the same default as in the emulator.
export function applyParamDefaults(
  env: NodeJS.ProcessEnv,
  params: Iterable<ParamLike>,
): void {
  for (const { name, options } of params) {
    if (env[name]) continue;
    const fallback = options.default;
    env[name] =
      typeof fallback === 'string' || typeof fallback === 'number'
        ? String(fallback)
        : '';
  }
}
