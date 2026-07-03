/**
 * Thin typed fetch wrapper for the backend REST API. Centralizes:
 *   - attaching the access token
 *   - transparently refreshing an expired access token once, then
 *     retrying the original request (so components never have to think
 *     about token expiry themselves)
 *   - throwing a normalized ApiError with the backend's error code/message
 *     (matching the shape of AppError.toJSON() from the backend)
 */

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

let accessToken: string | null = null;
let refreshToken: string | null = null;

export function setTokens(tokens: { accessToken: string; refreshToken: string } | null): void {
  accessToken = tokens?.accessToken ?? null;
  refreshToken = tokens?.refreshToken ?? null;
  if (typeof window !== "undefined") {
    if (tokens) {
      window.localStorage.setItem("job-scheduler:tokens", JSON.stringify(tokens));
    } else {
      window.localStorage.removeItem("job-scheduler:tokens");
    }
  }
}

export function loadPersistedTokens(): { accessToken: string; refreshToken: string } | null {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem("job-scheduler:tokens");
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { accessToken: string; refreshToken: string };
    accessToken = parsed.accessToken;
    refreshToken = parsed.refreshToken;
    return parsed;
  } catch {
    return null;
  }
}

async function refreshAccessToken(): Promise<boolean> {
  if (!refreshToken) return false;
  const res = await fetch(`${API_BASE_URL}/api/auth/refresh`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refreshToken }),
  });
  if (!res.ok) return false;
  const data = (await res.json()) as { accessToken: string; refreshToken: string };
  setTokens(data);
  return true;
}

export async function apiFetch<T>(
  path: string,
  options: { method?: string; body?: unknown; skipAuthRetry?: boolean } = {},
): Promise<T> {
  const { method = "GET", body, skipAuthRetry = false } = options;

  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

  const res = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (res.status === 401 && !skipAuthRetry) {
    const refreshed = await refreshAccessToken();
    if (refreshed) {
      return apiFetch<T>(path, { ...options, skipAuthRetry: true });
    }
    setTokens(null);
  }

  if (!res.ok) {
    const errorBody = (await res.json().catch(() => null)) as {
      error?: { message?: string; code?: string };
    } | null;
    throw new ApiError(
      errorBody?.error?.message ?? `Request failed with status ${res.status}`,
      res.status,
      errorBody?.error?.code ?? "UNKNOWN_ERROR",
    );
  }

  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}
