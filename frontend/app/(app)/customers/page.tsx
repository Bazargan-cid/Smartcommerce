"use client";

import { useEffect, useRef, useState } from "react";
import {
  Plus, Upload, X, Crown, RefreshCw, Trash2, Pencil,
} from "lucide-react";
import { toast } from "sonner";
import { api, apiUpload, rupiah, fmtDate, CHANNELS, API_URL } from "@/lib/api";

const AVATAR_COLORS = ["#6366f1", "#ec4899", "#14b8a6", "#f59e0b", "#8b5cf6",
  "#ef4444", "#06b6d4", "#84cc16", "#f97316", "#a855f7"];

export default function CustomersPage() {
  const [rows, setRows] = useState<any[] | null>(null);
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<any>(null);
  const [detail, setDetail] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [importResult, setImportResult] = useState<any>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = () =>
    api(`/customers?q=${encodeURIComponent(q)}`)
      .then((d: any) => setRows(d.rows))
      .catch((e) => toast.error(e.message));
  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [q]);

  const doImport = async (file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    try {
      const body = await apiUpload<any>("/customers/import", fd);
      setImportResult(body);
      toast.success(`${body.imported} customers imported`);
      load();
    } catch { toast.error("Import failed — check the backend connection"); }
  };

  return (
    <>
      <div className="topbar">
        <div>
          <h1>Customer</h1>
          <div className="sub">CRUD, segments, total spend, and CSV import (drag &amp; drop).</div>
        </div>
      </div>

      <div className="pillrow mb">
        <input placeholder="Search name or email…" value={q} onChange={(e) => setQ(e.target.value)}
          style={{ minWidth: 240 }} aria-label="Search customers" />
        <button className="btn grad" onClick={() =>
          setEditing({ name: "", email: "", phone: "", address: "", channel: "manual" })}>
          <Plus size={15} /> Customer
        </button>
      </div>

      {editing && (
        <CustomerForm initial={editing} onCancel={() => setEditing(null)}
          onSaved={() => { setEditing(null); load(); }} />
      )}

      <div
        className={`card mb ${dragOver ? "" : ""}`}
        style={{
          border: dragOver ? "2px dashed var(--grad-1)" : "1.5px dashed var(--border)",
          background: dragOver ? "#f5f3ff" : "#fafbff",
          textAlign: "center", padding: "18px 16px", cursor: "pointer",
        }}
        onClick={() => fileRef.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          const f = e.dataTransfer.files?.[0];
          if (f) doImport(f);
        }}
      >
        <Upload size={20} style={{ color: "var(--grad-1)", marginBottom: 6 }} aria-hidden="true" />
        <div style={{ fontWeight: 700 }}>
          Drop a customer CSV here, or click to browse
        </div>
        <div className="muted" style={{ fontSize: 12 }}>columns: name, email, phone, address, channel</div>
        <input ref={fileRef} type="file" accept=".csv" hidden
          onChange={(e) => { const f = e.target.files?.[0]; if (f) doImport(f); e.target.value = ""; }} />
      </div>

      {importResult && (
        <div className="card mb" style={{ padding: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <b>Import result: {importResult.imported} succeeded, {importResult.failed} failed</b>
            <button className="btn ghost small" aria-label="Close import summary"
              onClick={() => setImportResult(null)}>
              <X size={15} aria-hidden="true" />
            </button>
          </div>
          {(importResult.errors || []).slice(0, 5).map((er: any, i: number) => (
            <div key={i} className="muted" style={{ fontSize: 12.5, marginTop: 4 }}>
              Row {er.row}: {er.message}
            </div>
          ))}
        </div>
      )}

      <div className="card">
        {rows === null ? (
          Array.from({ length: 6 }).map((_, i) => <div key={i} className="skeleton sk-row" />)
        ) : (
          <table>
            <thead>
              <tr><th>Customer</th><th>Segmen</th><th>Channel</th>
                <th className="right">Order</th><th className="right">Belanja</th><th>Aksi</th></tr>
            </thead>
            <tbody>
              {rows.map((c) => {
                const initials = c.name.split(" ").map((w: string) => w[0]).slice(0, 2).join("");
                const color = AVATAR_COLORS[c.id % AVATAR_COLORS.length];
                return (
                  <tr key={c.id} onClick={() => setDetail(c.id)}>
                    <td>
                      <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                        <div style={{
                          width: 36, height: 36, borderRadius: 999, background: color,
                          color: "#fff", display: "grid", placeItems: "center",
                          fontWeight: 700, fontSize: 13, flexShrink: 0,
                        }}>{initials}</div>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 700, fontSize: 13.5 }}>{c.name}</div>
                          <div className="muted" style={{ fontSize: 12.5, overflow: "hidden",
                            textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.email}</div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <div style={{ display: "flex", gap: 4 }}>
                        {(c.segments || []).map((s: string) => (
                          <span key={s} className={`seg-badge seg-${s}`}>
                            {s === "VIP" ? <><Crown size={11} aria-hidden="true" /> </> : null}
                            {s}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td><span className={`ch-channel ch-${c.channel}`}>{c.channel}</span></td>
                    <td className="right num">{c.orders_count}</td>
                    <td className="right num" style={{ fontWeight: 700 }}>{rupiah(c.total_spent)}</td>
                    <td onClick={(e) => e.stopPropagation()}>
                      <button className="btn small" aria-label={`Edit ${c.name}`} onClick={() => setEditing(c)}>
                        <Pencil size={13} aria-hidden="true" />
                      </button>{" "}
                      <button className="btn small danger" aria-label={`Delete ${c.name}`}
                        onClick={async () => {
                          if (!confirm(`Delete customer ${c.name}?`)) return;
                          try { await api(`/customers/${c.id}`, { method: "DELETE" }); load(); }
                          catch (e: any) { toast.error(e.message); }
                        }}>
                        <Trash2 size={13} aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                );
              })}
              {rows.length === 0 && (
                <tr><td colSpan={6} style={{ textAlign: "center", padding: 44 }}>
                  <div style={{ fontWeight: 800, marginBottom: 6 }}>
                    {q ? "No results for this search" : "No customers yet"}
                  </div>
                  <div className="muted" style={{ fontSize: 13, marginBottom: 14 }}>
                    {q ? "try another keyword" : "customers are needed so AI can build segments & campaign targets"}
                  </div>
                  {!q && (
                    <button className="btn grad small" onClick={() =>
                      setEditing({ name: "", email: "", phone: "", address: "", channel: "manual" })}>
                      + Add your first customer
                    </button>
                  )}
                </td></tr>
              )}
            </tbody>
          </table>
        )}
      </div>

      {detail !== null && <ProfileeeDrawer id={detail} onClose={() => setDetail(null)} />}
    </>
  );
}

function CustomerForm({ initial, onCancel, onSaved }: any) {
  const [f, setF] = useState(initial);
  const [err, setErr] = useState("");
  const isNew = !initial.id;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    try {
      const body = JSON.stringify(f);
      if (isNew) await api("/customers", { method: "POST", body });
      else await api(`/customers/${f.id}`, { method: "PATCH", body });
      toast.success(isNew ? "Customer added" : "Customer updated");
      onSaved();
    } catch (e: any) { setErr(e.message); }
  };

  return (
    <div className="card">
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 12 }}>
        <h3 style={{ fontWeight: 800 }}>{isNew ? "New customer" : `Edit: ${initial.name}`}</h3>
        <button className="btn ghost small" onClick={onCancel} aria-label="Close form">
          <X size={16} aria-hidden="true" />
        </button>
      </div>
      {err && <div className="card" style={{ background: "var(--danger-soft)",
        color: "var(--danger)", padding: 12, marginBottom: 12 }}>{err}</div>}
      <form onSubmit={submit} style={{ display: "grid", gap: 12, maxWidth: 440 }}>
        <label className="field">Name
          <input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </label>
        <label className="field">Email
          <input type="email" required spellCheck={false} value={f.email}
            onChange={(e) => setF({ ...f, email: e.target.value })} />
        </label>
        <label className="field">Phone
          <input type="tel" value={f.phone || ""} onChange={(e) => setF({ ...f, phone: e.target.value })} />
        </label>
        <label className="field">Address
          <input value={f.address || ""} onChange={(e) => setF({ ...f, address: e.target.value })} />
        </label>
        <label className="field">Channel
          <select value={f.channel} onChange={(e) => setF({ ...f, channel: e.target.value })}>
            {CHANNELS.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="btn grad">Save</button>
          <button type="button" className="btn" onClick={onCancel}>Cancel</button>
        </div>
      </form>
    </div>
  );
}

function ProfileeeDrawer({ id, onClose }: any) {
  const [c, setC] = useState<any>(null);
  const [orders, setOrders] = useState<any[] | null>(null);

  useEffect(() => {
    api(`/customers/${id}`).then(setC).catch((e: any) => toast.error("Backend unreachable: " + (e?.message || "try again")));
    api(`/customers/${id}/orders`).then(setOrders).catch((e: any) => toast.error("Backend unreachable: " + (e?.message || "try again")));
  }, [id]);

  const totalSpent = (orders || [])
    .filter((o) => o.status === "completed")
    .reduce((s, o) => s + Number(o.total), 0);

  return (
    <>
      <div className="backdrop show" onClick={onClose} />
      <div className="slidepanel open">
        <div className="head">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <b style={{ fontSize: 16 }}>Customer Profile</b>
            <button onClick={onClose} aria-label="Close profile"
              style={{ background: "none", border: "none", color: "#fff", cursor: "pointer" }}>
              <X size={20} aria-hidden="true" />
            </button>
          </div>
        </div>
        <div className="body">
          {c && orders ? (
            <div style={{ display: "grid", gap: 14 }}>
              <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                <div style={{
                  width: 52, height: 52, borderRadius: 999,
                  background: AVATAR_COLORS[c.id % AVATAR_COLORS.length],
                  color: "#fff", display: "grid", placeItems: "center",
                  fontWeight: 800, fontSize: 18,
                }}>
                  {c.name.split(" ").map((w: string) => w[0]).slice(0, 2).join("")}
                </div>
                <div>
                  <b style={{ fontSize: 16 }}>{c.name}</b>
                  <div className="muted" style={{ fontSize: 12.5 }}>{c.email}</div>
                </div>
              </div>

              <div className="pillrow">
                {c.segments?.map((s: any) => (
                  <span key={s.id} className={`seg-badge seg-${s.name}`}>
                    {s.name === "VIP" ? <><Crown size={11} aria-hidden="true" /> </> : null}{s.name}
                  </span>
                ))}
                <span className={`ch-channel ch-${c.channel}`}>{c.channel}</span>
              </div>

              <div className="grid cols-2" style={{ gap: 10 }}>
                <div className="card" style={{ padding: 14 }}>
                  <div className="muted" style={{ fontSize: 11, fontWeight: 700 }}>TOTAL SPEND</div>
                  <div className="num" style={{ fontWeight: 800, fontSize: 18 }}>{rupiah(totalSpent)}</div>
                </div>
                <div className="card" style={{ padding: 14 }}>
                  <div className="muted" style={{ fontSize: 11, fontWeight: 700 }}>TOTAL ORDERS</div>
                  <div className="num" style={{ fontWeight: 800, fontSize: 18 }}>{orders.length}</div>
                </div>
              </div>

              <div className="muted" style={{ fontSize: 12 }}>
                {c.phone || "—"} · {c.address || "—"}
              </div>

              <b style={{ fontSize: 14 }}>Order history timeline</b>
              <div style={{ display: "grid", gap: 0 }}>
                {orders.map((o) => (
                  <div key={o.id} style={{ display: "flex", gap: 12, padding: "10px 0",
                    borderTop: "1px solid #f1f5f9" }}>
                    <div style={{
                      width: 10, height: 10, borderRadius: 99, marginTop: 5, flexShrink: 0,
                      background: o.status === "completed" ? "var(--st-completed)"
                        : o.status === "cancelled" ? "var(--st-cancelled)" : "var(--st-paid)",
                    }} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: "flex", justifyContent: "space-between" }}>
                        <b className="num">#{o.id} <span className={`st-badge st-${o.status}`}
                          style={{ marginLeft: 6 }}>{o.status}</span></b>
                        <b className="num">{rupiah(o.total)}</b>
                      </div>
                      <div className="muted" style={{ fontSize: 12.5, marginTop: 2 }}>
                        {fmtDate(o.created_at)} · {(o.items || []).map((i: any) => `${i.product_name} ×${i.quantity}`).join(", ")}
                      </div>
                    </div>
                  </div>
                ))}
                {orders.length === 0 && (
                  <div className="muted" style={{ padding: 14, textAlign: "center" }}>
                    No orders yet.
                  </div>
                )}
              </div>
            </div>
          ) : <div className="skeleton sk-card" />}
        </div>
      </div>
    </>
  );
}
