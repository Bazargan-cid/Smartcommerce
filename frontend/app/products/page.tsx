"use client";

import { useEffect, useRef, useState } from "react";
import { api, rupiah, CHANNELS } from "@/lib/api";

const LOW_STOCK = 5;

export default function ProductsPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [cats, setCats] = useState<any[]>([]);
  const [q, setQ] = useState("");
  const [catFilter, setCatFilter] = useState("");
  const [err, setErr] = useState("");
  const [editing, setEditing] = useState<any>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = () =>
    api(`/products?q=${encodeURIComponent(q)}${catFilter ? `&category_id=${catFilter}` : ""}`)
      .then((d: any) => setRows(d.rows)).catch((e) => setErr(e.message));
  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [q, catFilter]);
  useEffect(() => {
    api("/categories").then(setCats).catch(() => {});
  }, []);

  const importCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    try {
      const res = await fetch("http://localhost:8000/api/products/import", { method: "POST", body: fd });
      const body = await res.json();
      if (body.success) {
        alert(`Import selesai: ${body.data.imported} berhasil, ${body.data.failed} gagal`);
        load();
      } else alert("Import gagal: " + (body.error?.message || "tidak diketahui"));
    } catch (e: any) { setErr(e.message); }
    e.target.value = "";
  };

  return (
    <>
      <h1 className="page-title">Produk & Stok</h1>
      <p className="page-sub">Katalog, harga, stok dengan tanda stok rendah, dan impor CSV.</p>

      {err && <div className="error-box">{err}</div>}

      <div className="toolbar">
        <input placeholder="Cari nama atau SKU…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={catFilter} onChange={(e) => setCatFilter(e.target.value)}>
          <option value="">Semua kategori</option>
          {cats.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <button className="btn primary" onClick={() =>
          setEditing({ name: "", sku: "", category_id: "", description: "", price: 0, stock: 0, is_active: true })}>
          + Produk
        </button>
        <button className="btn" onClick={() => fileRef.current?.click()}>Impor CSV</button>
        <input ref={fileRef} type="file" accept=".csv" hidden onChange={importCsv} />
      </div>

      {editing && (
        <ProductForm
          initial={editing}
          cats={cats}
          onCancel={() => setEditing(null)}
          onSaved={() => { setEditing(null); load(); }}
        />
      )}

      <div className="card">
        <table>
          <thead>
            <tr>
              <th>SKU</th><th>Nama</th><th>Kategori</th>
              <th className="right">Harga</th><th className="right">Stok</th><th>Status</th><th>Aksi</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id}>
                <td className="muted">{p.sku}</td>
                <td>{p.name}</td>
                <td className="muted">{p.category_name || "-"}</td>
                <td className="right">{rupiah(p.price)}</td>
                <td className="right">
                  <span className={`badge ${p.stock <= LOW_STOCK ? "red" : p.stock <= LOW_STOCK * 3 ? "yellow" : "gray"}`}>
                    {p.stock}
                  </span>
                </td>
                <td>{p.is_active ? <span className="badge green">aktif</span> : <span className="badge gray">nonaktif</span>}</td>
                <td>
                  <button className="btn small" onClick={() => setEditing(p)}>Edit</button>{" "}
                  <button className="btn small danger" onClick={async () => {
                    if (!confirm(`Hapus produk ${p.name}?`)) return;
                    try { await api(`/products/${p.id}`, { method: "DELETE" }); load(); }
                    catch (e: any) { setErr(e.message); }
                  }}>Hapus</button>
                </td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={7} className="muted">Tidak ada hasil</td></tr>}
          </tbody>
        </table>
      </div>

      <div className="card">
        <h3 style={{ marginBottom: 10 }}>Kategori</h3>
        <Categories cats={cats} onChanged={() => api("/categories").then(setCats)} />
      </div>
    </>
  );
}

function ProductForm({ initial, cats, onCancel, onSaved }: any) {
  const [f, setF] = useState(initial);
  const [err, setErr] = useState("");
  const isNew = !initial.id;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    const payload = {
      name: f.name,
      sku: f.sku || null,
      category_id: f.category_id ? Number(f.category_id) : null,
      description: f.description,
      price: Number(f.price),
      stock: Number(f.stock),
      is_active: !!f.is_active,
    };
    try {
      const body = JSON.stringify(payload);
      if (isNew) await api("/products", { method: "POST", body });
      else await api(`/products/${f.id}`, { method: "PATCH", body });
      onSaved();
    } catch (e: any) { setErr(e.message); }
  };

  return (
    <div className="card">
      <h3 style={{ marginBottom: 12 }}>{isNew ? "Produk baru" : `Edit: ${initial.name}`}</h3>
      {err && <div className="error-box">{err}</div>}
      <form onSubmit={submit} className="stack">
        <label>Nama<input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
        <label>SKU (opsional)<input value={f.sku || ""} onChange={(e) => setF({ ...f, sku: e.target.value })} /></label>
        <label>Kategori
          <select value={f.category_id || ""} onChange={(e) => setF({ ...f, category_id: e.target.value })}>
            <option value="">Tanpa kategori</option>
            {cats.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label>Deskripsi<textarea value={f.description || ""} onChange={(e) => setF({ ...f, description: e.target.value })} /></label>
        <label>Harga<input type="number" min={0} required value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} /></label>
        <label>Stok<input type="number" min={0} required value={f.stock} onChange={(e) => setF({ ...f, stock: e.target.value })} /></label>
        <label style={{ display: "flex", gap: 8, alignItems: "center", flexDirection: "row" }}>
          <input type="checkbox" checked={!!f.is_active} onChange={(e) => setF({ ...f, is_active: e.target.checked })} style={{ width: "auto" }} />
          Produk aktif
        </label>
        <div>
          <button className="btn primary">Simpan</button>{" "}
          <button type="button" className="btn" onClick={onCancel}>Batal</button>
        </div>
      </form>
    </div>
  );
}

function Categories({ cats, onChanged }: any) {
  const [name, setName] = useState("");
  const [err, setErr] = useState("");

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    try {
      await api("/categories", { method: "POST", body: JSON.stringify({ name }) });
      setName("");
      onChanged();
    } catch (e: any) { setErr(e.message); }
  };

  return (
    <>
      {err && <div className="error-box">{err}</div>}
      <table>
        <thead><tr><th>Kategori</th><th className="right">Produk</th><th>Aksi</th></tr></thead>
        <tbody>
          {cats.map((c: any) => (
            <tr key={c.id}>
              <td>{c.name}</td>
              <td className="right">{c.products_count}</td>
              <td>
                <button className="btn small danger" onClick={async () => {
                  if (!confirm(`Hapus kategori ${c.name}?`)) return;
                  try { await api(`/categories/${c.id}`, { method: "DELETE" }); onChanged(); }
                  catch (e: any) { setErr(e.message); }
                }}>Hapus</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <form onSubmit={add} className="toolbar mt">
        <input placeholder="Kategori baru…" value={name} onChange={(e) => setName(e.target.value)} required />
        <button className="btn">Tambah</button>
      </form>
    </>
  );
}
