import 'server-only';

// One JSON line per entry, so `docker compose logs` can be filtered by field.
export function logError(message: string, fields: Record<string, unknown>) {
  process.stderr.write(
    `${JSON.stringify({ severity: 'ERROR', message, ...fields })}\n`,
  );
}
