"use client";

import { useEffect, useRef, useState } from "react";
import { api, rupiah, fmtDate, CHANNELS } from "@/lib/api";

export default function CustomersPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [q, setQ] = useState("");
  const [err, setErr] = useState("");
  const [editing, setEditing] = useState<any>(null);
  const [detail, setDetail] = useState<any>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = () =>
    api(`/customers?q=${encodeURIComponent(q)}`).then((d: any) => setRows(d.rows)).catch((e) => setErr(e.message));
  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [q]);

  const importCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setErr("");
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    try {
      const res = await fetch("http://localhost:8000/api/customers/import", { method: "POST", body: fd });
      const body = await res.json();
      if (body.success) {
        alert(`Import selesai: ${body.data.imported} berhasil, ${body.data.failed} gagal`);
        load();
      } else {
        alert("Import gagal: " + (body.error?.message || "tidak diketahui"));
      }
    } catch (e: any) {
      setErr(e.message);
    }
    e.target.value = "";
  };

  return (
    <>
      <h1 className="page-title">Pelanggan</h1>
      <p className="page-sub">CRUD pelanggan, pencarian, profil + riwayat pembelian, dan impor CSV.</p>

      {err && <div className="error-box">{err}</div>}

      <div className="toolbar">
        <input placeholder="Cari nama atau email…" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn primary" onClick={() => setEditing({ name: "", email: "", phone: "", address: "", channel: "manual" })}>
          + Pelanggan
        </button>
        <button className="btn" onClick={() => fileRef.current?.click()}>Impor CSV</button>
        <input ref={fileRef} type="file" accept=".csv" hidden onChange={importCsv} />
      </div>

      {editing && (
        <CustomerForm
          initial={editing}
          onCancel={() => setEditing(null)}
          onSaved={() => { setEditing(null); load(); }}
        />
      )}

      {detail && <CustomerDetail id={detail} onClose={() => setDetail(null)} />}

      <div className="card">
        <table>
          <thead>
            <tr><th>Nama</th><th>Email</th><th>Channel</th><th>Sejak</th><th>Aksi</th></tr>
          </thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c.id}>
                <td>{c.name}</td>
                <td className="muted">{c.email}</td>
                <td><span className="badge gray">{c.channel}</span></td>
                <td className="muted">{fmtDate(c.created_at)}</td>
                <td>
                  <button className="btn small" onClick={() => setDetail(c.id)}>Profil</button>{" "}
                  <button className="btn small" onClick={() => setEditing(c)}>Edit</button>{" "}
                  <button className="btn small danger" onClick={async () => {
                    if (!confirm(`Hapus pelanggan ${c.name}?`)) return;
                    try { await api(`/customers/${c.id}`, { method: "DELETE" }); load(); }
                    catch (e: any) { setErr(e.message); }
                  }}>Hapus</button>
                </td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={5} className="muted">Tidak ada hasil</td></tr>}
          </tbody>
        </table>
      </div>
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
      const body = JSON.stringify({ name: f.name, email: f.email, phone: f.phone, address: f.address, channel: f.channel });
      if (isNew) await api("/customers", { method: "POST", body });
      else await api(`/customers/${f.id}`, { method: "PATCH", body });
      onSaved();
    } catch (e: any) { setErr(e.message); }
  };

  return (
    <div className="card">
      <h3 style={{ marginBottom: 12 }}>{isNew ? "Pelanggan baru" : `Edit: ${initial.name}`}</h3>
      {err && <div className="error-box">{err}</div>}
      <form onSubmit={submit} className="stack">
        <label>Nama<input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
        <label>Email<input type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
        <label>Telepon<input value={f.phone || ""} onChange={(e) => setF({ ...f, phone: e.target.value })} /></label>
        <label>Alamat<input value={f.address || ""} onChange={(e) => setF({ ...f, address: e.target.value })} /></label>
        <label>Channel
          <select value={f.channel} onChange={(e) => setF({ ...f, channel: e.target.value })}>
            {CHANNELS.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        <div>
          <button className="btn primary">Simpan</button>{" "}
          <button type="button" className="btn" onClick={onCancel}>Batal</button>
        </div>
      </form>
    </div>
  );
}

function CustomerDetail({ id, onClose }: any) {
  const [c, setC] = useState<any>(null);
  const [orders, setOrders] = useState<any[]>([]);

  useEffect(() => {
    api(`/customers/${id}`).then(setC).catch(() => {});
    api(`/customers/${id}/orders`).then(setOrders).catch(() => {});
  }, [id]);

  if (!c) return null;
  const totalSpent = orders.filter((o) => o.status === "completed").reduce((s, o) => s + Number(o.total), 0);

  return (
    <div className="card">
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 10 }}>
        <h3>{c.name}</h3>
        <button className="btn small" onClick={onClose}>Tutup</button>
      </div>
      <p className="muted">{c.email} · {c.phone || "-"} · {c.address || "-"} · channel {c.channel}</p>
      <p className="mt">
        Segmen: {c.segments?.map((s: any) => <span key={s.id} className="badge blue">{s.name}</span>) || <span className="muted">belum ada</span>}
        {" "}· Total belanja (completed): <strong>{rupiah(totalSpent)}</strong>
      </p>
      <h4 className="mt">Riwayat pembelian</h4>
      <table>
        <thead>
          <tr><th>#</th><th>Status</th><th className="right">Total</th><th>Item</th><th>Tanggal</th></tr>
        </thead>
        <tbody>
          {orders.map((o) => (
            <tr key={o.id}>
              <td>{o.id}</td>
              <td><span className="badge gray">{o.status}</span></td>
              <td className="right">{rupiah(o.total)}</td>
              <td className="muted">{(o.items || []).map((i: any) => `${i.product_name} ×${i.quantity}`).join(", ")}</td>
              <td className="muted">{fmtDate(o.created_at)}</td>
            </tr>
          ))}
          {orders.length === 0 && <tr><td colSpan={5} className="muted">Belum pernah order</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
