"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Store, ShoppingCart, Globe, Code2, Upload, KeyRound, Trash2, Copy,
  RefreshCw, CheckCircle2, AlertTriangle, Clock, FileText,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";

const PLATFORM_ICONS: Record<string, any> = {
  woocommerce: Store, shopify: ShoppingCart, shopee: Store,
  lazada: Store, tiktok: Store, "developer-api": Code2, "file-import": Upload,
};

const MATURITY_STYLE: Record<string, { bg: string; color: string; label: string }> = {
  live: { bg: "#ecfdf5", color: "#047857", label: "Live" },
  beta: { bg: "#fff7ed", color: "#b45309", label: "Beta" },
  planned: { bg: "#f1f5f9", color: "#475569", label: "Coming soon" },
};

export default function ChannelsPage() {
  const [catalog, setCatalog] = useState<any[] | null>(null);
  const [keys, setKeys] = useState<any[] | null>(null);
  const [settings, setSettings] = useState<any>(null);
  const [newKeyName, setNewKeyName] = useState("");
  const [createdKey, setCreatedKey] = useState<string | null>(null);
  const [currency, setCurrency] = useState("IDR");
  const [timezone, setTimezone] = useState("Asia/Jakarta");
  const [busy, setBusy] = useState(false);

  const load = () => {
    api("/channels").then(setCatalog).catch((e: any) => toast.error(e.message));
    api("/keys").then(setKeys).catch((e: any) => toast.error(e.message));
    api("/settings").then((s: any) => {
      setSettings(s);
      setCurrency(s.currency || "IDR");
      setTimezone(s.timezone || "Asia/Jakarta");
    }).catch((e: any) => toast.error(e.message));
  };
  useEffect(load, []);

  const createKey = async () => {
    if (!newKeyName.trim()) return;
    setBusy(true);
    try {
      const res = await api("/keys", {
        method: "POST", body: JSON.stringify({ name: newKeyName.trim() }),
      });
      setCreatedKey(res.api_key);
      setNewKeyName("");
      toast.success("API key created — copy it now, shown only once");
      load();
    } catch (e: any) { toast.error(e.message); }
    setBusy(false);
  };

  const revokeKey = async (id: number) => {
    if (!confirm("Revoke this API key? Systems using it will stop working.")) return;
    try {
      await api(`/keys/${id}`, { method: "DELETE" });
      toast.success("Key revoked");
      load();
    } catch (e: any) { toast.error(e.message); }
  };

  const saveSettings = async () => {
    setBusy(true);
    try {
      await api("/settings", {
        method: "PUT", body: JSON.stringify({ currency, timezone }),
      });
      toast.success("Settings saved");
    } catch (e: any) { toast.error(e.message); }
    setBusy(false);
  };

  const copy = (text: string) => {
    navigator.clipboard.writeText(text);
    toast.success("Copied to clipboard");
  };

  const curlExample = createdKey
    ? `curl -X POST ${window.location.origin.replace(/:\d+$/, ":8000")}/api/v1/ingest/orders \\
  -H "X-Api-Key: ${createdKey}" \\
  -H "Content-Type: application/json" \\
  -d '{"orders":[{"external_order_id":"ORD-1","channel":"manual","status":"paid","items":[{"name":"Serum","quantity":1,"unit_price":89000}]}]}'`
    : `curl -X POST <backend-url>/api/v1/ingest/orders \\
  -H "X-Api-Key: scai_YOUR_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"orders":[{"external_order_id":"ORD-1","channel":"manual","status":"paid","items":[{"name":"Serum","quantity":1,"unit_price":89000}]}]}'`;

  return (
    <>
      <div className="topbar">
        <div>
          <h1>Channels</h1>
          <div className="sub">
            Connect your store&apos;s data sources — marketplaces, your own
            system via API, or file imports.
          </div>
        </div>
      </div>

      {/* Connector catalog */}
      <div className="grid cols-2 stagger">
        {(catalog || []).map((c: any) => {
          const Icon = PLATFORM_ICONS[c.platform] || Globe;
          const m = MATURITY_STYLE[c.maturity] || MATURITY_STYLE.planned;
          return (
            <div key={c.platform} className="card lift">
              <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
                <div style={{
                  width: 44, height: 44, borderRadius: 13,
                  background: "#f1f5f9", display: "grid", placeItems: "center",
                  color: "#334155", flexShrink: 0,
                }}>
                  <Icon size={21} aria-hidden="true" />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 4 }}>
                    <b style={{ fontSize: 15.5 }}>{c.display_name}</b>
                    <span className="chip" style={{ background: m.bg, color: m.color }}>
                      {m.label}
                    </span>
                  </div>
                  <div className="muted" style={{ fontSize: 13, lineHeight: 1.5, marginBottom: 8 }}>
                    {c.description}
                  </div>
                  {c.maturity !== "live" && c.setup_hint && (
                    <div className="chip" style={{ background: "#f8fafc", color: "#64748b", fontSize: 11.5 }}>
                      <Clock size={11} aria-hidden="true" /> {c.setup_hint}
                    </div>
                  )}
                  {c.platform === "file-import" && (
                    <Link href="/orders" className="btn small mt" style={{ textDecoration: "none" }}>
                      <Upload size={13} aria-hidden="true" /> Open import wizard
                    </Link>
                  )}
                  {c.platform === "developer-api" && (
                    <div className="muted" style={{ fontSize: 12 }}>
                      Create a key below to start pushing orders.
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}
        {catalog === null && (
          <div className="card" style={{ gridColumn: "1 / -1" }}>
            <div className="skeleton sk-row" />
            <div className="skeleton sk-row" />
          </div>
        )}
      </div>

      {/* Developer API keys */}
      <div className="card mt">
        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 12, alignItems: "center" }}>
          <h3 style={{ fontWeight: 800, display: "flex", gap: 8, alignItems: "center" }}>
            <KeyRound size={17} aria-hidden="true" /> Developer API keys
          </h3>
        </div>
        <div className="muted" style={{ fontSize: 13, marginBottom: 14, lineHeight: 1.5 }}>
          Push orders from ANY system (Zapier, Make, n8n, your own script) via
          <code style={{ background: "#f1f5f9", padding: "2px 6px", borderRadius: 6, fontSize: 12 }}>
            POST /api/v1/ingest/orders
          </code>
          . Re-posting with a changed status updates the order. Keys are shown
          only once and stored as hashes.
        </div>

        {createdKey && (
          <div className="ok-box" style={{ marginBottom: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center" }}>
              <div>
                <b>Save your key now:</b>
                <div style={{ fontFamily: "monospace", fontSize: 13, marginTop: 4, wordBreak: "break-all" }}>
                  {createdKey}
                </div>
              </div>
              <button className="btn small" onClick={() => copy(createdKey)}>
                <Copy size={13} aria-hidden="true" /> Copy
              </button>
            </div>
          </div>
        )}

        <div className="pillrow mb">
          <input
            placeholder="Key name (e.g. Zapier production)…"
            value={newKeyName}
            onChange={(e) => setNewKeyName(e.target.value)}
            style={{ minWidth: 220 }}
            aria-label="New API key name"
          />
          <button className="btn grad" onClick={createKey} disabled={busy || !newKeyName.trim()}>
            <KeyRound size={14} aria-hidden="true" /> Create key
          </button>
        </div>

        {keys !== null && keys.length > 0 && (
          <table>
            <thead>
              <tr><th>Name</th><th>Prefix</th><th>Last used</th><th>Status</th><th></th></tr>
            </thead>
            <tbody>
              {keys.map((k: any) => (
                <tr key={k.id}>
                  <td style={{ fontWeight: 600 }}>{k.name}</td>
                  <td className="muted" style={{ fontFamily: "monospace", fontSize: 12 }}>
                    {k.prefix}…
                  </td>
                  <td className="muted" style={{ fontSize: 12.5 }}>
                    {k.last_used_at ? new Date(k.last_used_at).toLocaleString() : "never"}
                  </td>
                  <td>
                    {k.revoked_at
                      ? <span className="st-badge st-cancelled">revoked</span>
                      : <span className="st-badge st-completed">active</span>}
                  </td>
                  <td>
                    {!k.revoked_at && (
                      <button className="btn small danger" aria-label={`Revoke ${k.name}`}
                        onClick={() => revokeKey(k.id)}>
                        <Trash2 size={13} aria-hidden="true" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <div className="mt">
          <div style={{ fontSize: 12, color: "var(--muted)", fontWeight: 700, marginBottom: 6 }}>
            EXAMPLE — PUSH AN ORDER
          </div>
          <pre style={{
            background: "#0f172a", color: "#e2e8f0", borderRadius: 12,
            padding: 14, fontSize: 12, overflowX: "auto", lineHeight: 1.6,
          }}>
{curlExample}
          </pre>
          <button className="btn small mt" onClick={() => copy(curlExample)}>
            <Copy size={13} aria-hidden="true" /> Copy example
          </button>
        </div>
      </div>

      {/* Store settings */}
      <div className="card">
        <h3 style={{ fontWeight: 800, marginBottom: 12, display: "flex", gap: 8, alignItems: "center" }}>
          <Globe size={17} aria-hidden="true" /> Store settings
        </h3>
        <div className="muted" style={{ fontSize: 13, marginBottom: 14 }}>
          Currency and timezone used across your dashboards. Orders in a
          different currency get a warning (no auto-conversion).
        </div>
        <div className="grid cols-2">
          <label className="field">Currency
            <select value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {["IDR", "MYR", "SGD", "USD", "EUR", "GBP", "THB", "PHP", "VND"].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label className="field">Timezone
            <select value={timezone} onChange={(e) => setTimezone(e.target.value)}>
              {["Asia/Jakarta", "Asia/Kuala_Lumpur", "Asia/Singapore", "UTC",
                "Australia/Sydney", "Europe/London", "America/New_York"].map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
        </div>
        <button className="btn grad mt" onClick={saveSettings} disabled={busy}>
          <RefreshCw size={14} aria-hidden="true" /> Save settings
        </button>
      </div>
    </>
  );
}
