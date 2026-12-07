import { JournalError } from "./journal-access";
/** Bound the stream before decoding JSON, including requests with no Content-Length. */
export async function readJournalJson(
  request: Request,
  maximum: number,
): Promise<Record<string, unknown>> {
  const reader = request.body?.getReader();
  if (!reader) throw new JournalError("A request body is required.");
  let total = 0;
  const chunks: Uint8Array[] = [];
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > maximum) {
      await reader.cancel();
      throw new JournalError("The request is too large.", 413);
    }
    chunks.push(value);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (!value || typeof value !== "object" || Array.isArray(value))
      throw new Error();
    return value;
  } catch {
    throw new JournalError("Check the request fields.");
  }
}
