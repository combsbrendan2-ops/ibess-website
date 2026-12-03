/** fetch wrapper for client components: JSON in, JSON out, server error text on failure. */
export async function api<T = unknown>(url: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error((data as { error?: string }).error || 'The request failed. Check your connection and try again.');
  }
  return data as T;
}
