const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api";

export const API_URL = API;

/** Upload FormData (impor CSV) dengan header auth — TANPA Content-Type JSON
 *  (browser yang menyetel multipart boundary). */
export async function apiUpload<T = any>(path: string, form: FormData): Promise<T> {
  const token = typeof window !== "undefined" ? getToken() : null;
  const res = await fetch(`${API}${path}`, {
    method: "POST",
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    body: form,
    cache: "no-store",
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.success === false) {
    const msg = body?.detail?.error?.message || body?.error?.message || body?.detail || "Upload failed";
    throw new Error(typeof msg === "string" ? msg : JSON.stringify(msg));
  }
  return body.data as T;
}

export async function api<T = any>(path: string, init?: RequestInit): Promise<T> {
  const token = typeof window !== "undefined" ? getToken() : null;
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers || {}),
    },
    cache: "no-store",
  });
  const body = await res.json().catch(() => ({}));
  if (res.status === 401) {
    // sesi berakhir / token invalid — bersihkan dan kirim ke login
    clearToken();
    if (typeof window !== "undefined" && !window.location.pathname.startsWith("/login")) {
      window.location.href = "/login";
    }
    throw new Error("Session expired — please sign in again");
  }
  if (!res.ok || body.success === false) {
    const msg = body?.detail?.error?.message || body?.error?.message || body?.detail || "Request failed";
    throw new Error(typeof msg === "string" ? msg : JSON.stringify(msg));
  }
  return body.data as T;
}

// import di akhir untuk menghindari circular import (auth.ts tidak memakai api.ts)
import { getToken, clearToken } from "./auth";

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
