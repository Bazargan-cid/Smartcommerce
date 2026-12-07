const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api";

export const API_URL = API;

export async function api<T = any>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
    cache: "no-store",
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.success === false) {
    const msg = body?.detail?.error?.message || body?.error?.message || body?.detail || "Request gagal";
    throw new Error(typeof msg === "string" ? msg : JSON.stringify(msg));
  }
  return body.data as T;
}

export function rupiah(n: number | string | null | undefined): string {
  const num = Number(n || 0);
  return "Rp " + num.toLocaleString("id-ID");
}

export function fmtDate(s: string | null | undefined): string {
  if (!s) return "-";
  return new Date(s).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });
}

export const CHANNELS = ["shopee", "tokopedia", "lazada", "manual"];
export const STATUSES = ["pending", "paid", "shipped", "completed", "cancelled"];
export const NEXT_STATUS: Record<string, string[]> = {
  pending: ["paid", "cancelled"],
  paid: ["shipped", "cancelled"],
  shipped: ["completed", "cancelled"],
  completed: [],
  cancelled: [],
};
