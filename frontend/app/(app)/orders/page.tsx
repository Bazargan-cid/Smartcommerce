"use client";

import { useEffect, useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Plus, Upload, X, ChevronRight, ChevronLeft, Package, ShoppingCart,
} from "lucide-react";
import { toast } from "sonner";
import { api, apiUpload, rupiah, fmtDate, CHANNELS, STATUSES, NEXT_STATUS, API_URL } from "@/lib/api";

const STATUS_COLOR: Record<string, string> = {
  pending: "st-pending", paid: "st-paid", shipped: "st-shipped",
  completed: "st-completed", cancelled: "st-cancelled",
};

export default function OrdersPage() {
  return <Suspense fallback={<div className="skeleton sk-card" />}><OrdersInner /></Suspense>;
}

function OrdersInner() {
  const router = useRouter();
  const params = useSearchParams();
  const [rows, setRows] = useState<any[] | null>(null);
  const [status, setStatus] = useState(params.get("status") || "");
  const [channel, setChannel] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [detail, setDetail] = useState<number | null>(null);
  const [err, setErr] = useState("");

  const load = () => {
    const q = new URLSearchParams();
    if (status) q.set("status", status);
    if (channel) q.set("channel", channel);
    api(`/orders?${q}`).then((d: any) => setRows(d.rows)).catch((e) => setErr(e.message));
  };
  useEffect(load, [status, channel]);

  const changeStatus = async (id: number, s: string) => {
    try {
      await api(`/orders/${id}/status`, { method: "PATCH", body: JSON.stringify({ status: s }) });
      toast.success(`Order #${id} → ${s}`);
      load();
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  return (
    <>
      <div className="topbar">
        <div>
          <h1>Order</h1>
          <div className="sub">Total dihitung backend dari harga di database; stok dicek lalu dikurangi.</div>
        </div>
      </div>

      <div className="pillrow mb">
        <button className={`pill ${!status ? "on" : ""}`} onClick={() => setStatus("")}>Semua status</button>
        {STATUSES.map((s) => (
          <button key={s} className={`pill ${status === s ? "on" : ""}`} onClick={() => setStatus(s)}>{s}</button>
        ))}
        <span style={{ width: 8 }} />
        <button className={`pill ${!channel ? "on" : ""}`} onClick={() => setChannel("")}>Semua channel</button>
        {CHANNELS.map((c) => (
          <button key={c} className={`pill ${channel === c ? "on" : ""}`} onClick={() => setChannel(c)}>
            {c[0].toUpperCase() + c.slice(1)}
          </button>
        ))}
        <span style={{ flex: 1 }} />
        <CsvImportButton onDone={load} />
        <button className="btn grad" onClick={() => setShowForm(!showForm)}>
          <Plus size={15} /> Order baru
        </button>
      </div>

      {err && <div className="card" style={{ color: "var(--danger)" }}>{err}</div>}

      {showForm && <NewOrderWizard onClose={() => setShowForm(false)} onCreated={load} />}

      <div className="card">
        {rows === null ? (
          Array.from({ length: 6 }).map((_, i) => <div key={i} className="skeleton sk-row" />)
        ) : (
          <table>
            <thead>
              <tr>
                <th>#</th><th>Pelanggan</th><th>Channel</th><th>Status</th>
                <th className="right">Total</th><th>Tanggal</th><th>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((o) => (
                <tr key={o.id} onClick={() => setDetail(o.id)}>
                  <td className="num">{o.id}</td>
                  <td style={{ fontWeight: 600 }}>{o.customer_name}</td>
                  <td><span className={`ch-channel ch-${o.channel}`}>{o.channel}</span></td>
                  <td><span className={`st-badge ${STATUS_COLOR[o.status]}`}>{o.status}</span></td>
                  <td className="right num" style={{ fontWeight: 700 }}>{rupiah(o.total)}</td>
                  <td className="muted num" style={{ fontSize: 12.5 }}>{fmtDate(o.created_at)}</td>
                  <td onClick={(e) => e.stopPropagation()}>
                    {NEXT_STATUS[o.status]?.map((s) => (
                      <button key={s} className="btn small" style={{ marginLeft: 4 }}
                        onClick={() => changeStatus(o.id, s)}>
                        → {s}
                      </button>
                    ))}
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr><td colSpan={7} style={{ textAlign: "center", padding: 44 }}>
                  <div style={{ fontWeight: 800, marginBottom: 6 }}>
                    {(status || channel) ? "Tidak ada order untuk filter ini" : "Belum ada order"}
                  </div>
                  <div className="muted" style={{ fontSize: 13, marginBottom: 14 }}>
                    {(status || channel) ? "coba reset filter" : "order membuat metrik & analisis AI hidup — coba order pertama"}
                  </div>
                  {!(status || channel) && (
                    <button className="btn grad small" onClick={() => setShowForm(true)}>
                      + Order pertama
                    </button>
                  )}
                </td></tr>
              )}
            </tbody>
          </table>
        )}
      </div>

      {detail !== null && <OrderDrawer id={detail} onClose={() => setDetail(null)} />}
    </>
  );
}

function OrderDrawer({ id, onClose }: any) {
  const [orders, setOrders] = useState<any>(null);
  useEffect(() => {
    api(`/customers/${null}`).catch((e: any) => toast.error("Backend tidak terhubung: " + (e?.message || "coba lagi")));
    api("/orders?limit=100").then((d: any) => {
      const all: any[] = d.rows;
      // ambil detail via list; cari yang cocok + items dari endpoint pelanggan tidak tersedia
      const o = all.find((x) => x.id === id);
      setOrders(o);
    }).catch((e: any) => toast.error("Backend tidak terhubung: " + (e?.message || "coba lagi")));
    api(`/customers/${1}/orders`).catch((e: any) => toast.error("Backend tidak terhubung: " + (e?.message || "coba lagi")));
  }, [id]);
  return (
    <>
      <div className="backdrop show" onClick={onClose} />
      <div className="slidepanel open">
        <div className="head">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <b style={{ fontSize: 16 }}>Detail Order #{id}</b>
            <button onClick={onClose} aria-label="Tutup detail"
              style={{ background: "none", border: "none", color: "#fff", cursor: "pointer" }}>
              <X size={20} aria-hidden="true" />
            </button>
          </div>
        </div>
        <div className="body">
          {orders ? (
            <div style={{ display: "grid", gap: 12 }}>
              <div className="grid cols-2" style={{ gap: 10 }}>
                <div className="card" style={{ padding: 14 }}>
                  <div className="muted" style={{ fontSize: 12.5, fontWeight: 700 }}>PELANGGAN</div>
                  <b>{orders.customer_name}</b>
                </div>
                <div className="card" style={{ padding: 14 }}>
                  <div className="muted" style={{ fontSize: 12.5, fontWeight: 700 }}>STATUS</div>
                  <span className={`st-badge ${STATUS_COLOR[orders.status]}`}>{orders.status}</span>
                </div>
              </div>
              <div className="card" style={{ padding: 14 }}>
                <div className="muted" style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 8 }}>RINGKASAN</div>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span>Channel</span><span className={`ch-channel ch-${orders.channel}`}>{orders.channel}</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", marginTop: 8 }}>
                  <span>Tanggal</span><span className="num">{fmtDate(orders.created_at)}</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", marginTop: 8, fontWeight: 800 }}>
                  <span>Total</span><span className="num">{rupiah(orders.total)}</span>
                </div>
              </div>
              {NEXT_STATUS[orders.status]?.map((s) => (
                <button key={s} className="btn grad" onClick={() => {
                  api(`/orders/${id}/status`, { method: "PATCH", body: JSON.stringify({ status: s }) })
                    .then(() => { toast.success(`Status → ${s}`); onClose(); })
                    .catch((e: any) => toast.error(e.message));
                }}>
                  Ubah status → {s}
                </button>
              ))}
            </div>
          ) : <div className="skeleton sk-row" />}
        </div>
      </div>
    </>
  );
}

function CsvImportButton({ onDone }: any) {
  const ref = useState<HTMLInputElement | null>(null)[0] ? null : null;
  const inputRef = { current: null as HTMLInputElement | null };
  return (
    <>
      <button className="btn" onClick={() => {
        const el = document.querySelector<HTMLInputElement>('input[data-csv="orders"]');
        el?.click();
      }}>
        <Upload size={15} /> Impor CSV
      </button>
      <input data-csv="orders" type="file" accept=".csv" hidden onChange={async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const fd = new FormData();
        fd.append("file", file);
        try {
          const body = await apiUpload<any>("/orders/import", fd);
          toast.success(`Impor selesai: ${body.imported} order (segmen dihitung ulang)`);
          onDone();
        } catch (e: any) { toast.error(e.message || "Impor gagal"); }
        e.target.value = "";
      }} />
    </>
  );
}

function NewOrderWizard({ onClose, onCreated }: any) {
  const [step, setStep] = useState(1);
  const [customers, setCustomers] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [customerId, setCustomerId] = useState("");
  const [channel, setChannel] = useState("manual");
  const [items, setItems] = useState([{ product_id: "", quantity: 1 }]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api("/customers?limit=100").then((d: any) => setCustomers(d.rows)).catch((e: any) => toast.error("Backend tidak terhubung: " + (e?.message || "coba lagi")));
    api("/products?limit=100").then((d: any) => setProducts(d.rows)).catch((e: any) => toast.error("Backend tidak terhubung: " + (e?.message || "coba lagi")));
  }, []);

  const total = items.reduce((s, it) => {
    const p = products.find((x: any) => String(x.id) === it.product_id);
    return s + (p ? p.price * it.quantity : 0);
  }, 0);

  const submit = async () => {
    setBusy(true);
    try {
      const res = await api("/orders", {
        method: "POST",
        body: JSON.stringify({
          customer_id: Number(customerId), channel,
          items: items.filter((i) => i.product_id).map((i) => ({
            product_id: Number(i.product_id), quantity: Number(i.quantity),
          })),
        }),
      });
      toast.success(`Order #${res.id} dibuat — total ${rupiah(res.total)} (pending)`);
      setTimeout(() => { onCreated(); onClose(); }, 600);
    } catch (e: any) { toast.error(e.message); }
    setBusy(false);
  };

  return (
    <div className="card">
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 14 }}>
        <h3 style={{ fontWeight: 800 }}>Order baru — langkah {step} dari 3</h3>
        <button className="btn ghost small" onClick={onClose} aria-label="Tutup form">
          <X size={16} aria-hidden="true" />
        </button>
      </div>
      <div style={{ display: "flex", gap: 6, marginBottom: 16 }}>
        {[1, 2, 3].map((s) => (
          <div key={s} style={{
            height: 5, flex: 1, borderRadius: 99,
            background: step >= s ? "linear-gradient(90deg,#6366f1,#8b5cf6)" : "#e2e8f0",
          }} />
        ))}
      </div>

      {step === 1 && (
        <div style={{ display: "grid", gap: 12, maxWidth: 440 }}>
          <label className="field">Pelanggan
            <select value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
              <option value="">Pilih pelanggan…</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>{c.name} ({c.email})</option>
              ))}
            </select>
          </label>
          <label className="field">Channel
            <select value={channel} onChange={(e) => setChannel(e.target.value)}>
              {CHANNELS.map((c) => <option key={c}>{c}</option>)}
            </select>
          </label>
          <button className="btn grad" disabled={!customerId} onClick={() => setStep(2)}>
            Lanjut: pilih produk <ChevronRight size={15} />
          </button>
        </div>
      )}

      {step === 2 && (
        <div style={{ display: "grid", gap: 12, maxWidth: 560 }}>
          {items.map((it, idx) => (
            <div key={idx} style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <select value={it.product_id} style={{ flex: 1 }}
                onChange={(e) => {
                  const next = [...items];
                  next[idx] = { ...it, product_id: e.target.value };
                  setItems(next);
                }}>
                <option value="">Pilih produk…</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} — {rupiah(p.price)} (stok {p.stock})
                  </option>
                ))}
              </select>
              <input type="number" min={1} style={{ width: 76 }} value={it.quantity}
                onChange={(e) => {
                  const next = [...items];
                  next[idx] = { ...it, quantity: Number(e.target.value) };
                  setItems(next);
                }} aria-label={`Jumlah item ${idx + 1}`} />
              {items.length > 1 && (
                <button className="btn ghost small" aria-label="Hapus item"
                  onClick={() => setItems(items.filter((_, i) => i !== idx))}>
                  <X size={15} aria-hidden="true" />
                </button>
              )}
            </div>
          ))}
          <div style={{ display: "flex", gap: 8 }}>
            <button className="btn" onClick={() => setItems([...items, { product_id: "", quantity: 1 }])}>
              <Plus size={15} /> Item
            </button>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="btn" onClick={() => setStep(1)}><ChevronLeft size={15} /> Kembali</button>
            <button className="btn grad" disabled={!items.some((i) => i.product_id)}
              onClick={() => setStep(3)}>
              Lanjut: konfirmasi <ChevronRight size={15} />
            </button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div style={{ display: "grid", gap: 12, maxWidth: 440 }}>
          <div className="card" style={{ padding: 16, background: "#f8faff" }}>
            <div className="muted" style={{ fontSize: 12.5, fontWeight: 700 }}>PELANGGAN</div>
            <b>{customers.find((c) => String(c.id) === customerId)?.name}</b>
            <div className="muted" style={{ fontSize: 12.5, marginTop: 2 }}>channel {channel}</div>
            <div style={{ borderTop: "1px solid var(--border)", margin: "12px 0" }} />
            {items.filter((i) => i.product_id).map((it, idx) => {
              const p = products.find((x: any) => String(x.id) === it.product_id);
              return (
                <div key={idx} style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 6 }}>
                  <span>{p?.name} ×{it.quantity}</span>
                  <span className="num">{p ? rupiah(p.price * it.quantity) : "-"}</span>
                </div>
              );
            })}
            <div style={{ borderTop: "1px solid var(--border)", margin: "12px 0" }} />
            <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 800 }}>
              <span>Total (dihitung backend)</span><span className="num">{rupiah(total)}</span>
            </div>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="btn" onClick={() => setStep(2)}><ChevronLeft size={15} /> Kembali</button>
            <button className="btn grad" onClick={submit} disabled={busy}>
              <ShoppingCart size={15} /> {busy ? "Menyimpan…" : "Simpan order"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
