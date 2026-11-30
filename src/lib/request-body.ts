// Reads a JSON request body, giving up once it's larger than a route takes,
// so a huge upload isn't held in memory.

export type JsonBody =
  { ok: true; value: unknown } | { ok: false; status: 400 | 413 };

export async function readJsonBody(
  request: Request,
  maxBytes: number,
  reviver?: (key: string, value: unknown) => unknown,
): Promise<JsonBody> {
  if (Number(request.headers.get("content-length")) > maxBytes) {
    return { ok: false, status: 413 };
  }
  if (!request.body) return { ok: false, status: 400 };

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > maxBytes) {
      await reader.cancel();
      return { ok: false, status: 413 };
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  try {
    return {
      ok: true,
      value: JSON.parse(new TextDecoder().decode(bytes), reviver),
    };
  } catch {
    return { ok: false, status: 400 };
  }
}
