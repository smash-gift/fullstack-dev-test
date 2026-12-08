export const FIELD_NAMES = ["occasion", "relationship"] as const;
export type FieldName = (typeof FIELD_NAMES)[number];
export type FieldErrors = Partial<Record<FieldName, string>>;
