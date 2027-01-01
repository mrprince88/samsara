const TIMEOUT_MS = 40_000;

export class HttpError extends Error {
  constructor(readonly status: number, readonly body: string) {
    super(`The server answered ${status}`);
  }
}

/** What a server said, and the tag it gave that. Null if nothing has changed since the tag that was sent along. */
export interface Answer {
  text: string | null;
  tag: string | null;
}

const UNCHANGED = 304;

export async function ask(url: string, init: RequestInit = {}, signal?: AbortSignal): Promise<Answer> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timer = setTimeout(abort, TIMEOUT_MS);
  signal?.addEventListener('abort', abort);
  if (signal?.aborted) abort();
  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    if (response.status === UNCHANGED) return { text: null, tag: null };
    const text = await response.text();
    if (!response.ok) throw new HttpError(response.status, text);
    return { text, tag: response.headers?.get('etag') ?? null };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

export const request = async (url: string, init?: RequestInit, signal?: AbortSignal): Promise<string> =>
  (await ask(url, init, signal)).text ?? '';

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
