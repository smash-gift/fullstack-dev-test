import 'server-only';

/**
 * Reads a byte stream into memory, giving up as soon as it passes `maxBytes`. Counting what is
 * actually read (not trusting Content-Length, which can lie or be absent) is what bounds memory.
 * Returns undefined when the cap was exceeded; the stream is cancelled so the peer stops sending.
 */
export async function readCapped(
  stream: ReadableStream<Uint8Array> | null,
  maxBytes: number,
): Promise<Buffer | undefined> {
  if (stream === null) return Buffer.alloc(0);
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      return undefined;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}
