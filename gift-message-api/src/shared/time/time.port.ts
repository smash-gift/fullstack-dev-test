export interface Clock {
  now(): number;
}

export type Sleep = (ms: number) => Promise<void>;
