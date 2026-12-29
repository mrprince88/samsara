const TIMEOUT_MS = 40_000;

export class HttpError extends Error {
  constructor(readonly status: number, readonly body: string) {
    super(`The server answered ${status}`);
  }
}

export async function request(url: string, init: RequestInit = {}, signal?: AbortSignal): Promise<string> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timer = setTimeout(abort, TIMEOUT_MS);
  signal?.addEventListener('abort', abort);
  if (signal?.aborted) abort();
  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    const text = await response.text();
    if (!response.ok) throw new HttpError(response.status, text);
    return text;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

/** Reads only: archive.org drops the odd request, so a failed one is tried once more. */
export async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const attempt = async () => JSON.parse(await request(url, {}, signal)) as T;
  try {
    return await attempt();
  } catch (error) {
    const refused = error instanceof HttpError && error.status < 500;
    if (signal?.aborted || refused) throw error;
    return attempt();
  }
}

export function describeError(error: unknown): string {
  if (error instanceof HttpError) {
    return error.status >= 500
      ? 'The archive is having trouble. Try again shortly.'
      : `The request failed (${error.status}).`;
  }
  if (error instanceof SyntaxError) return 'The archive sent an unreadable answer. Try again shortly.';
  return "Can't reach the archive. Check your connection.";
}
