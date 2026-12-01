import { isValidBackendUrl, normalizeBaseUrl } from '../config/env';

export class ApiError extends Error {
  status: number;
  isNetworkError: boolean;

  constructor(message: string, status = 0, isNetworkError = false) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.isNetworkError = isNetworkError;
  }
}

interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

class GoluApiClient {
  private baseUrl = '';
  private accessToken: string | null = null;
  private refreshToken: string | null = null;
  private onTokensUpdated?: (tokens: TokenPair | null) => void;
  private refreshPromise: Promise<string | null> | null = null;

  configure(options: {
    baseUrl: string;
    accessToken?: string | null;
    refreshToken?: string | null;
    onTokensUpdated?: (tokens: TokenPair | null) => void;
  }): void {
    this.baseUrl = normalizeBaseUrl(options.baseUrl);
    if (options.accessToken !== undefined) {
      this.accessToken = options.accessToken;
    }
    if (options.refreshToken !== undefined) {
      this.refreshToken = options.refreshToken;
    }
    if (options.onTokensUpdated) {
      this.onTokensUpdated = options.onTokensUpdated;
    }
  }

  getBaseUrl(): string {
    return this.baseUrl;
  }

  isConfigured(): boolean {
    return isValidBackendUrl(this.baseUrl);
  }

  async request<T>(
    path: string,
    init: RequestInit & { skipAuth?: boolean; timeoutMs?: number } = {}
  ): Promise<T> {
    if (!this.isConfigured()) {
      throw new ApiError(
        'Backend HTTPS URL is not configured. Open Settings to configure your FastAPI endpoint.',
        0,
        true
      );
    }

    const { skipAuth = false, timeoutMs = 18000, ...fetchInit } = init;
    const response = await this.performFetch(path, fetchInit, skipAuth, timeoutMs);

    if (response.status === 401 && !skipAuth && this.refreshToken) {
      const nextAccessToken = await this.tryRefreshAccessToken();
      if (nextAccessToken) {
        const retried = await this.performFetch(path, fetchInit, false, timeoutMs);
        return this.parseResponse<T>(retried);
      }
      this.accessToken = null;
      this.refreshToken = null;
      this.onTokensUpdated?.(null);
    }

    return this.parseResponse<T>(response);
  }

  private async performFetch(
    path: string,
    fetchInit: RequestInit,
    skipAuth: boolean,
    timeoutMs: number
  ): Promise<Response> {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    const headers = new Headers(fetchInit.headers);
    if (!headers.has('Accept')) {
      headers.set('Accept', 'application/json');
    }
    if (fetchInit.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    if (!skipAuth && this.accessToken) {
      headers.set('Authorization', `Bearer ${this.accessToken}`);
    }

    const cleanPath = path.startsWith('/') ? path : `/${path}`;
    try {
      return await fetch(`${this.baseUrl}${cleanPath}`, {
        ...fetchInit,
        headers,
        signal: controller.signal,
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        throw new ApiError('Request timed out. Check your connection and retry.', 408, true);
      }
      throw new ApiError(
        'Cannot reach GOLU backend. Offline features remain active.',
        0,
        true
      );
    } finally {
      window.clearTimeout(timer);
    }
  }

  private async tryRefreshAccessToken(): Promise<string | null> {
    if (!this.refreshToken || !this.isConfigured()) return null;
    if (this.refreshPromise) return this.refreshPromise;

    this.refreshPromise = (async () => {
      try {
        const resp = await this.performFetch(
          '/api/v1/auth/refresh',
          {
            method: 'POST',
            body: JSON.stringify({ refresh_token: this.refreshToken }),
          },
          true,
          10000
        );
        if (!resp.ok) return null;
        const data = (await resp.json()) as {
          access_token: string;
          refresh_token: string;
        };
        this.accessToken = data.access_token;
        this.refreshToken = data.refresh_token;
        this.onTokensUpdated?.({
          accessToken: data.access_token,
          refreshToken: data.refresh_token,
        });
        return data.access_token;
      } catch {
        return null;
      } finally {
        this.refreshPromise = null;
      }
    })();

    return this.refreshPromise;
  }

  private async parseResponse<T>(response: Response): Promise<T> {
    const text = await response.text();
    let parsed: unknown = null;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = null;
      }
    }

    if (!response.ok) {
      throw new ApiError(extractErrorMessage(parsed, response.status), response.status, false);
    }

    return (parsed as T) ?? ({} as T);
  }
}

function extractErrorMessage(parsed: unknown, status: number): string {
  if (parsed && typeof parsed === 'object') {
    const record = parsed as Record<string, unknown>;
    if (typeof record.detail === 'string' && record.detail.trim()) {
      return record.detail;
    }
    if (typeof record.message === 'string' && record.message.trim()) {
      return record.message;
    }
  }
  return `Request failed with status ${status}`;
}

export const apiClient = new GoluApiClient();
