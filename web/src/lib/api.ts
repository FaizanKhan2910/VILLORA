import {
  normalizePool,
  type Household,
  type PlaceOrderInput,
  type PlaceOrderResponse,
  type Pool,
} from '../types/api';

export class ApiError extends Error {
  readonly status: number;
  readonly detail?: string;

  constructor(message: string, status: number, detail?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
  }
}

export interface ApiRequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
}

function getAuthToken(): string | null {
  try {
    return (
      window.localStorage.getItem('villora_token') ??
      window.localStorage.getItem('auth_token') ??
      window.localStorage.getItem('token')
    );
  } catch {
    return null;
  }
}

const DEFAULT_PROD_API_BASE = 'https://villora.onrender.com';

function resolveUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) {
    return path;
  }
  const envBase = (import.meta.env.VITE_API_BASE as string | undefined)?.trim().replace(/\/+$/, '');
  const base = envBase || (import.meta.env.PROD ? DEFAULT_PROD_API_BASE : '');
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${base}${normalizedPath}`;
}

function extractErrorDetail(payload: unknown): string | undefined {
  if (!payload) return undefined;
  if (typeof payload === 'string') return payload.trim() || undefined;
  if (typeof payload === 'object') {
    const record = payload as Record<string, unknown>;
    if (typeof record.detail === 'string') {
      return record.detail;
    }
    if (record.detail && typeof record.detail === 'object' && !Array.isArray(record.detail)) {
      const dObj = record.detail as Record<string, unknown>;
      if (typeof dObj.message === 'string') {
        return dObj.message;
      }
    }
    if (Array.isArray(record.detail) && record.detail.length > 0) {
      const first = record.detail[0] as Record<string, unknown> | undefined;
      if (first && typeof first.msg === 'string') {
        return first.msg;
      }
    }
    if (typeof record.message === 'string') {
      return record.message;
    }
  }
  return undefined;
}

export async function api<T = unknown>(
  path: string,
  options: ApiRequestOptions = {}
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json');
  }

  const token = getAuthToken();
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', token.startsWith('Bearer ') ? token : `Bearer ${token}`);
  }

  let body: BodyInit | undefined;
  if (options.body !== undefined && options.body !== null) {
    if (
      typeof options.body === 'string' ||
      options.body instanceof FormData ||
      options.body instanceof URLSearchParams ||
      options.body instanceof Blob
    ) {
      body = options.body;
    } else {
      if (!headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
      body = JSON.stringify(options.body);
    }
  }

  let response: Response;
  try {
    response = await fetch(resolveUrl(path), {
      ...options,
      headers,
      body,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new ApiError(
      'Cannot reach Halli Santhe server. Ensure the backend is running on port 8000.',
      0
    );
  }

  const contentType = response.headers.get('content-type') ?? '';
  let parsed: unknown = null;
  if (contentType.includes('application/json')) {
    try {
      parsed = await response.json();
    } catch {
      parsed = null;
    }
  } else {
    try {
      const text = await response.text();
      parsed = text || null;
    } catch {
      parsed = null;
    }
  }

  if (!response.ok) {
    const detail = extractErrorDetail(parsed);
    const fallback = `Request failed (${response.status})`;
    throw new ApiError(detail ?? fallback, response.status, detail);
  }

  return parsed as T;
}

export async function fetchPool(poolId: number, signal?: AbortSignal): Promise<Pool> {
  const data = await api<Pool>(`/api/pools/${poolId}`, { signal });
  return normalizePool(data);
}

export async function submitPoolOrder(
  poolId: number,
  input: PlaceOrderInput
): Promise<PlaceOrderResponse> {
  const data = await api<PlaceOrderResponse>(`/api/pools/${poolId}/orders`, {
    method: 'POST',
    body: input,
  });
  return normalizePool(data);
}

export async function fetchHouseholds(
  village?: string,
  signal?: AbortSignal
): Promise<Household[]> {
  const query = village ? `?village=${encodeURIComponent(village)}` : '';
  return api<Household[]>(`/api/households${query}`, { signal });
}

export async function resetDemoPool(): Promise<{ ok: boolean }> {
  return api<{ ok: boolean }>('/api/dev/reset', { method: 'POST' });
}
