// Seed-specific config, kept out of the app config: the running API never needs this password.
export class SeedConfigError extends Error {
  constructor(readonly invalidKeys: readonly string[]) {
    super(
      `Invalid seed configuration. Check these variables: ${invalidKeys.join(', ')}. ` +
        'See .env.example for the expected keys.',
    );
    this.name = 'SeedConfigError';
  }
}

export interface SeedConfig {
  readonly demoPassword: string;
}

// Error names the key only: the value is a secret and must never reach logs.
export const loadSeedConfig = (env: NodeJS.ProcessEnv = process.env): SeedConfig => {
  const password = env.SEED_DEMO_PASSWORD;
  // Whitespace is rejected rather than trimmed: silently altering a password would make the
  // value typed at login differ from the one stored. 6 is the Firebase Auth minimum.
  if (!password || password.length < 6 || password !== password.trim()) {
    throw new SeedConfigError(['SEED_DEMO_PASSWORD']);
  }
  return { demoPassword: password };
};

// The seed creates users with a KNOWN password, emailVerified and a tenant claim: against a real
// project that is a backdoor. loadConfig alone is not enough (outside production it accepts a
// real project id without emulator hosts), so the seed insists on all three conditions before any
// client exists. Keys only in the error.
export const assertEmulatorOnly = (env: NodeJS.ProcessEnv = process.env): void => {
  const invalid: string[] = [];
  if (!env.FIREBASE_PROJECT_ID?.startsWith('demo-')) invalid.push('FIREBASE_PROJECT_ID');
  if (!env.FIRESTORE_EMULATOR_HOST?.trim()) invalid.push('FIRESTORE_EMULATOR_HOST');
  if (!env.FIREBASE_AUTH_EMULATOR_HOST?.trim()) invalid.push('FIREBASE_AUTH_EMULATOR_HOST');
  if (env.NODE_ENV === 'production') invalid.push('NODE_ENV');
  if (invalid.length > 0) throw new SeedConfigError(invalid);
};
