"use client";

import { useEffect, useState } from "react";
import { api, rupiah, fmtDate, CHANNELS, STATUSES, NEXT_STATUS } from "@/lib/api";

const STATUS_COLOR: Record<string, string> = {
  pending: "yellow", paid: "blue", shipped: "blue", completed: "green", cancelled: "red",
};

export default function OrdersPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [filterStatus, setFilterStatus] = useState("");
  const [filterChannel, setFilterChannel] = useState("");
  const [err, setErr] = useState("");
  const [showForm, setShowForm] = useState(false);

  const load = () => {
    const q = new URLSearchParams();
    if (filterStatus) q.set("status", filterStatus);
    if (filterChannel) q.set("channel", filterChannel);
    api(`/orders?${q}`).then((d: any) => setRows(d.rows)).catch((e) => setErr(e.message));
  };
  useEffect(load, [filterStatus, filterChannel]);

  const changeStatus = async (id: number, status: string) => {
    setErr("");
    try {
      await api(`/orders/${id}/status`, { method: "PATCH", body: JSON.stringify({ status }) });
      load();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  return (
    <>
      <h1 className="page-title">Order</h1>
      <p className="page-sub">
        Total dihitung backend dari harga di database; stok dicek lalu dikurangi saat order dibuat.
      </p>

      {err && <div className="error-box">{err}</div>}

      <div className="toolbar">
        <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
          <option value="">Semua status</option>
          {STATUSES.map((s) => <option key={s}>{s}</option>)}
        </select>
        <select value={filterChannel} onChange={(e) => setFilterChannel(e.target.value)}>
          <option value="">Semua channel</option>
          {CHANNELS.map((c) => <option key={c}>{c}</option>)}
        </select>
        <button className="btn primary" onClick={() => setShowForm(!showForm)}>
          {showForm ? "Tutup form" : "+ Order baru"}
        </button>
      </div>

      {showForm && <NewOrderForm onCreated={() => { setShowForm(false); load(); }} />}

      <div className="card">
        <table>
          <thead>
            <tr>
              <th>#</th><th>Pelanggan</th><th>Channel</th><th>Status</th>
              <th className="right">Total</th><th>Tanggal</th><th>Aksi</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((o) => (
              <tr key={o.id}>
                <td>{o.id}</td>
                <td>{o.customer_name}</td>
                <td><span className="badge gray">{o.channel}</span></td>
                <td><span className={`badge ${STATUS_COLOR[o.status]}`}>{o.status}</span></td>
                <td className="right">{rupiah(o.total)}</td>
                <td className="muted">{fmtDate(o.created_at)}</td>
                <td>
                  {NEXT_STATUS[o.status]?.map((s) => (
                    <button key={s} className="btn small" onClick={() => changeStatus(o.id, s)}>
                      → {s}
                    </button>
                  ))}
                </td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={7} className="muted">Belum ada order</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

function NewOrderForm({ onCreated }: { onCreated: () => void }) {
  const [customers, setCustomers] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [customerId, setCustomerId] = useState("");
  const [channel, setChannel] = useState("manual");
  const [items, setItems] = useState([{ product_id: "", quantity: 1 }]);
  const [err, setErr] = useState("");
  const [okMsg, setOkMsg] = useState("");

  useEffect(() => {
    api("/customers?limit=100").then((d: any) => setCustomers(d.rows)).catch(() => {});
    api("/products?limit=100").then((d: any) => setProducts(d.rows)).catch(() => {});
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(""); setOkMsg("");
    try {
      const body = {
        customer_id: Number(customerId),
        channel,
        items: items
          .filter((i) => i.product_id && i.quantity > 0)
          .map((i) => ({ product_id: Number(i.product_id), quantity: Number(i.quantity) })),
      };
      const res = await api("/orders", { method: "POST", body: JSON.stringify(body) });
      setOkMsg(`Order #${res.id} dibuat — total ${rupiah(res.total)} (status pending).`);
      setTimeout(onCreated, 800);
    } catch (e: any) {
      setErr(e.message);
    }
  };

  return (
    <div className="card">
      <h3 style={{ marginBottom: 12 }}>Order baru</h3>
      {err && <div className="error-box">{err}</div>}
      {okMsg && <div className="ok-box">{okMsg}</div>}
      <form onSubmit={submit} className="stack">
        <label>
          Pelanggan
          <select value={customerId} onChange={(e) => setCustomerId(e.target.value)} required>
            <option value="">Pilih pelanggan…</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>{c.name} ({c.email})</option>
            ))}
          </select>
        </label>
        <label>
          Channel
          <select value={channel} onChange={(e) => setChannel(e.target.value)}>
            {CHANNELS.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        {items.map((it, idx) => (
          <div key={idx} style={{ display: "flex", gap: 8 }}>
            <select
              value={it.product_id}
              onChange={(e) => {
                const next = [...items];
                next[idx] = { ...it, product_id: e.target.value };
                setItems(next);
              }}
              style={{ flex: 1, padding: "8px 12px", border: "1px solid var(--border)", borderRadius: 8 }}
            >
              <option value="">Pilih produk…</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} — {rupiah(p.price)} (stok {p.stock})
                </option>
              ))}
            </select>
            <input
              type="number" min={1} value={it.quantity}
              onChange={(e) => {
                const next = [...items];
                next[idx] = { ...it, quantity: Number(e.target.value) };
                setItems(next);
              }}
              style={{ width: 70, padding: "8px 12px", border: "1px solid var(--border)", borderRadius: 8 }}
            />
            {items.length > 1 && (
              <button type="button" className="btn small danger"
                onClick={() => setItems(items.filter((_, i) => i !== idx))}>×</button>
            )}
          </div>
        ))}
        <div>
          <button type="button" className="btn"
            onClick={() => setItems([...items, { product_id: "", quantity: 1 }])}>
            + Item
          </button>{" "}
          <button className="btn primary">Simpan order</button>
        </div>
      </form>
    </div>
  );
}
