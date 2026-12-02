export class AdminRequestError extends Error {
  constructor(public readonly status: number, message: string) { super(message); }
}

export async function adminRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const result = await fetch(path, { ...init, cache: "no-store" });
  const body = await result.json().catch(() => null);
  if (!result.ok || !body || !("data" in body)) {
    throw new AdminRequestError(result.status, body?.error?.message ?? "后台请求失败，请重试。");
  }
  return body.data as T;
}

export function adminJson(method: string, data: unknown): RequestInit {
  return { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) };
}
