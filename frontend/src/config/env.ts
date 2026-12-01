const RAW_ENV_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';
const DEFAULT_PRODUCTION_BACKEND_URL = 'https://kamlesh-golu-api.onrender.com';

export function normalizeBaseUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return '';
  return trimmed.replace(/\/+$/, '');
}

export function isValidBackendUrl(url: string): boolean {
  const cleaned = normalizeBaseUrl(url);
  if (!cleaned) return false;
  try {
    const parsed = new URL(cleaned);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function getDefaultBackendUrl(): string {
  const envUrl = normalizeBaseUrl(RAW_ENV_URL);
  return isValidBackendUrl(envUrl) ? envUrl : DEFAULT_PRODUCTION_BACKEND_URL;
}
