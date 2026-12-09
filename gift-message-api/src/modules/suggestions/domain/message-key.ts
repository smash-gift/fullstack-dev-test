// Two messages are the same when they differ only in case and spacing.
export const messageKey = (text: string) =>
  text.trim().replace(/\s+/g, ' ').toLowerCase();
