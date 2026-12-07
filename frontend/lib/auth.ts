"use client";

/**
 * Auth helpers — token di localStorage.
 * Trade-off: frontend dan backend beda domain, jadi cookie cross-site
 * butuh konfigurasi SameSite khusus. localStorage dipilih untuk kesederhanaan;
 * risiko: XSS bisa membaca token. Mitigasi: tidak menyimpan data sensitif lain,
 * token berumur pendek (JWT_EXPIRE_HOURS), dan backend memvalidasi tiap request.
 */

const KEY = "smartcommerce_token";

export function getToken(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function setToken(token: string): void {
  try {
    localStorage.setItem(KEY, token);
  } catch {
    // localStorage bisa tidak tersedia (private mode) — login tetap berjalan
    // sampai refresh, token hilang setelahnya.
  }
}

export function clearToken(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // abaikan
  }
}
