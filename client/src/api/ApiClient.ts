// ApiClient — Facade over fetch: base /api, same-origin cookies, JSON or FormData bodies, and every
// failure turned into an ApiError with the server's message and per-field errors.
import type { ApiErrorBody } from '@papertrade/shared';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields: Record<string, string> = {},
  ) {
    super(message);
  }
}

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

export class ApiClient {
  /** Called when a request is refused because the session ended (Observer hook for AuthContext). */
  onLoginRequired: (() => void) | null = null;

  constructor(private readonly base = '/api') {}

  get<T>(path: string): Promise<T> { return this.request<T>('GET', path); }
  post<T>(path: string, body?: unknown): Promise<T> { return this.request<T>('POST', path, body); }
  patch<T>(path: string, body?: unknown): Promise<T> { return this.request<T>('PATCH', path, body); }
  put<T>(path: string, body?: unknown): Promise<T> { return this.request<T>('PUT', path, body); }
  delete<T>(path: string): Promise<T> { return this.request<T>('DELETE', path); }

  private async request<T>(method: Method, path: string, body?: unknown): Promise<T> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    let payload: BodyInit | undefined;
    if (body instanceof FormData) payload = body; // the browser sets the multipart boundary
    else if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }

    let res: Response;
    try {
      res = await fetch(this.base + path, { method, headers, body: payload, credentials: 'same-origin' });
    } catch {
      throw new ApiError(0, 'NETWORK', 'Could not reach the server. Check your connection and try again.');
    }

    if (res.status === 204) return undefined as T;
    const data = (await res.json().catch(() => null)) as (T & ApiErrorBody) | null;
    if (!res.ok) {
      const err = new ApiError(res.status, data?.code ?? `HTTP_${res.status}`, data?.message ?? 'Something went wrong.', data?.fields ?? {});
      if (err.code === 'LOGIN_REQUIRED') this.onLoginRequired?.();
      throw err;
    }
    return data as T;
  }
}

export const api = new ApiClient();
