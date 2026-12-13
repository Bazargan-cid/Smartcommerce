"use client";

import { useEffect, useRef, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import {
  Plus, Upload, LayoutGrid, List, Pencil, Trash2, X, AlertTriangle,
} from "lucide-react";
import { toast } from "sonner";
import { api, apiUpload, rupiah, API_URL } from "@/lib/api";

const LOW_STOCK = 5;

export default function ProductsPage() {
  return <Suspense fallback={<div className="skeleton sk-card" />}><ProductsInner /></Suspense>;
}

function ProductsInner() {
  const params = useSearchParams();
  const [rows, setRows] = useState<any[] | null>(null);
  const [cats, setCats] = useState<any[]>([]);
  const [q, setQ] = useState("");
  const [catFilter, setCatFilter] = useState("");
  const [lowOnly, setLowOnly] = useState(params.get("low_stock") === "1");
  const [view, setView] = useState<"grid" | "list">("grid");
  const [editing, setEditing] = useState<any>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = () =>
    api(`/products?q=${encodeURIComponent(q)}${catFilter ? `&category_id=${catFilter}` : ""}`)
      .then((d: any) => setRows(d.rows))
      .catch((e) => toast.error(e.message));
  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [q, catFilter]);
  useEffect(() => { api("/categories").then(setCats).catch((e: any) => toast.error("Failed to load categories: " + (e?.message || ""))); }, []);

  const visible = (rows || []).filter((p) => (lowOnly ? p.stock <= LOW_STOCK : true));

  const doImport = async (file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    try {
      const body = await apiUpload<any>("/products/import", fd);
      toast.success(`${body.imported} products imported`);
      load();
    } catch { toast.error("Import failed — check the backend connection"); }
  };

  return (
    <>
      <div className="topbar">
        <div>
          <h1>Product &amp; Stock</h1>
          <div className="sub">Catalog, prices, and stock with low-stock alerts.</div>
        </div>
      </div>

      <div className="pillrow mb">
        <input placeholder="Search name or SKU…" value={q} onChange={(e) => setQ(e.target.value)}
          style={{ minWidth: 220 }} aria-label="Cari produk" />
        <button className={`pill ${!catFilter ? "on" : ""}`} onClick={() => setCatFilter("")}>All</button>
        {cats.map((c) => (
          <button key={c.id} className={`pill ${catFilter === String(c.id) ? "on" : ""}`}
            onClick={() => setCatFilter(String(c.id))}>{c.name}</button>
        ))}
        <span style={{ width: 8 }} />
        <button className={`pill ${lowOnly ? "on" : ""}`} onClick={() => setLowOnly(!lowOnly)}
          aria-pressed={lowOnly}>
          <AlertTriangle size={13} /> Low stock
        </button>
        <span style={{ flex: 1 }} />
        <div className="pillrow">
          <button className={`pill ${view === "grid" ? "on" : ""}`} onClick={() => setView("grid")}
            aria-label="Grid view" aria-pressed={view === "grid"}>
            <LayoutGrid size={14} />
          </button>
          <button className={`pill ${view === "list" ? "on" : ""}`} onClick={() => setView("list")}
            aria-label="List view" aria-pressed={view === "list"}>
            <List size={14} />
          </button>
        </div>
        <button className="btn" onClick={() => fileRef.current?.click()}>
          <Upload size={15} /> Import CSV
        </button>
        <input ref={fileRef} type="file" accept=".csv" hidden
          onChange={(e) => { const f = e.target.files?.[0]; if (f) doImport(f); e.target.value = ""; }} />
        <button className="btn grad" onClick={() =>
          setEditing({ name: "", sku: "", category_id: "", description: "", price: 0, stock: 0, is_active: true })}>
          <Plus size={15} /> Product
        </button>
      </div>

      {editing && (
        <ProductForm initial={editing} cats={cats} onCancel={() => setEditing(null)}
          onSaved={() => { setEditing(null); load(); }} />
      )}

      {view === "grid" ? (
        <div className="grid cols-4">
          {rows === null ? Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="skeleton sk-card" />
          )) : visible.map((p) => {
            const low = p.stock <= LOW_STOCK;
            const pct = Math.min(100, (p.stock / 40) * 100);
            return (
              <div key={p.id} className="card lift" style={{ padding: 16 }}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
                  <span className="chip" style={{ fontSize: 12 }}>{p.category_name || "—"}</span>
                  {low && (
                    <span className="st-badge st-cancelled pulse" style={{ fontSize: 12 }}>Low stock</span>
                  )}
                </div>
                <div style={{ fontWeight: 800, fontSize: 14.5, minHeight: 40 }}>{p.name}</div>
                <div className="muted num" style={{ fontSize: 12.5 }}>{p.sku}</div>
                <div className="num" style={{ fontWeight: 800, fontSize: 16, margin: "8px 0" }}>
                  {rupiah(p.price)}
                </div>
                <div style={{ height: 7, borderRadius: 99, background: "#f1f5f9", marginBottom: 4 }}>
                  <div style={{
                    height: "100%", borderRadius: 99, width: `${Math.max(pct, 4)}%`,
                    background: low ? "var(--danger)" : p.stock <= LOW_STOCK * 3
                      ? "var(--warn)" : "linear-gradient(90deg,#6366f1,#8b5cf6)",
                  }} />
                </div>
                <div className="muted num" style={{ fontSize: 12.5, marginBottom: 10 }}>
                  {p.stock} in stock
                </div>
                <div style={{ display: "flex", gap: 6 }}>
                  <button className="btn small" aria-label={`Edit ${p.name}`} onClick={() => setEditing(p)}>
                    <Pencil size={13} aria-hidden="true" /> Edit
                  </button>
                  <button className="btn small danger" aria-label={`Hapus ${p.name}`}
                    onClick={async () => {
                      if (!confirm(`Hapus produk ${p.name}?`)) return;
                      try { await api(`/products/${p.id}`, { method: "DELETE" }); load(); }
                      catch (e: any) { toast.error(e.message); }
                    }}>
                    <Trash2 size={13} aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}
          {rows !== null && visible.length === 0 && (
            <div className="card" style={{ gridColumn: "1 / -1", textAlign: "center", padding: 44 }}>
              <div style={{ fontWeight: 800, marginBottom: 6 }}>
                {(q || catFilter || lowOnly) ? "No products for this filter" : "No products yet"}
              </div>
              <div className="muted" style={{ fontSize: 13, marginBottom: 14 }}>
                {(q || catFilter || lowOnly) ? "try resetting filters" : "products are required before recording orders — their prices are the source of truth"}
              </div>
              {!(q || catFilter || lowOnly) && (
                <button className="btn grad small" onClick={() =>
                  setEditing({ name: "", sku: "", category_id: "", description: "", price: 0, stock: 0, is_active: true })}>
                  + Add your first product
                </button>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="card">
          {rows === null ? Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="skeleton sk-row" />
          )) : (
            <table>
              <thead>
                <tr><th>SKU</th><th>Nama</th><th>Category</th>
                  <th className="right">Price</th><th className="right">Stock</th><th>Aksi</th></tr>
              </thead>
              <tbody>
                {visible.map((p) => (
                  <tr key={p.id}>
                    <td className="muted num" style={{ fontSize: 12 }}>{p.sku}</td>
                    <td style={{ fontWeight: 600 }}>{p.name}</td>
                    <td className="muted">{p.category_name || "—"}</td>
                    <td className="right num" style={{ fontWeight: 700 }}>{rupiah(p.price)}</td>
                    <td className="right">
                      <span className={`st-badge ${p.stock <= LOW_STOCK ? "st-cancelled" : "st-completed"}`}>
                        {p.stock}
                      </span>
                    </td>
                    <td>
                      <button className="btn small" aria-label={`Edit ${p.name}`} onClick={() => setEditing(p)}>
                        <Pencil size={13} aria-hidden="true" />
                      </button>{" "}
                      <button className="btn small danger" aria-label={`Hapus ${p.name}`}
                        onClick={async () => {
                          if (!confirm(`Hapus produk ${p.name}?`)) return;
                          try { await api(`/products/${p.id}`, { method: "DELETE" }); load(); }
                          catch (e: any) { toast.error(e.message); }
                        }}>
                        <Trash2 size={13} aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
                {visible.length === 0 && (
                  <tr><td colSpan={6} style={{ textAlign: "center", padding: 44 }}>
                    <div style={{ fontWeight: 800, marginBottom: 6 }}>No products yet</div>
                    <div className="muted" style={{ fontSize: 13, marginBottom: 14 }}>
                      produk dibutuhkan sebelum mencatat order</div>
                    <button className="btn grad small" onClick={() =>
                      setEditing({ name: "", sku: "", category_id: "", description: "", price: 0, stock: 0, is_active: true })}>
                      + Add your first product
                    </button>
                  </td></tr>
                )}
              </tbody>
            </table>
          )}
        </div>
      )}

      <div className="card mt">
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
      name: f.name, sku: f.sku || null,
      category_id: f.category_id ? Number(f.category_id) : null,
      description: f.description, price: Number(f.price),
      stock: Number(f.stock), is_active: !!f.is_active,
    };
    try {
      const body = JSON.stringify(payload);
      if (isNew) await api("/products", { method: "POST", body });
      else await api(`/products/${f.id}`, { method: "PATCH", body });
      toast.success(isNew ? "Product added" : "Product updated");
      onSaved();
    } catch (e: any) { setErr(e.message); }
  };

  return (
    <div className="card">
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 12 }}>
        <h3 style={{ fontWeight: 800 }}>{isNew ? "Product baru" : `Edit: ${initial.name}`}</h3>
        <button className="btn ghost small" onClick={onCancel} aria-label="Tutup form">
          <X size={16} aria-hidden="true" />
        </button>
      </div>
      {err && <div className="card" style={{ background: "var(--danger-soft)",
        color: "var(--danger)", padding: 12, marginBottom: 12 }}>{err}</div>}
      <form onSubmit={submit} style={{ display: "grid", gap: 12, maxWidth: 440 }}>
        <label className="field">Nama
          <input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </label>
        <label className="field">SKU (optional)
          <input value={f.sku || ""} onChange={(e) => setF({ ...f, sku: e.target.value })} />
        </label>
        <label className="field">Category
          <select value={f.category_id || ""} onChange={(e) => setF({ ...f, category_id: e.target.value })}>
            <option value="">No category</option>
            {cats.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label className="field">Description
          <textarea value={f.description || ""} onChange={(e) => setF({ ...f, description: e.target.value })} />
        </label>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <label className="field">Price
            <input type="number" min={0} required value={f.price}
              onChange={(e) => setF({ ...f, price: e.target.value })} />
          </label>
          <label className="field">Stock
            <input type="number" min={0} required value={f.stock}
              onChange={(e) => setF({ ...f, stock: e.target.value })} />
          </label>
        </div>
        <label style={{ display: "flex", gap: 8, alignItems: "center", flexDirection: "row",
          fontSize: 13, fontWeight: 600 }}>
          <input type="checkbox" checked={!!f.is_active} style={{ width: "auto" }}
            onChange={(e) => setF({ ...f, is_active: e.target.checked })} />
          Product active
        </label>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="btn grad">Simpan</button>
          <button type="button" className="btn" onClick={onCancel}>Batal</button>
        </div>
      </form>
    </div>
  );
}

function Categories({ cats, onChanged }: any) {
  const [name, setName] = useState("");
  return (
    <>
      <h3 style={{ fontWeight: 800, marginBottom: 12 }}>Category</h3>
      <div className="pillrow mb">
        {cats.map((c: any) => (
          <span key={c.id} className="chip" style={{ padding: "6px 12px" }}>
            {c.name} · {c.products_count}
            <button aria-label={`Hapus kategori ${c.name}`} onClick={async () => {
              if (!confirm(`Hapus kategori ${c.name}?`)) return;
              try { await api(`/categories/${c.id}`, { method: "DELETE" }); onChanged(); }
              catch (e: any) { toast.error(e.message); }
            }} style={{ background: "none", border: "none", cursor: "pointer",
              color: "inherit", display: "inline-flex", marginLeft: 4 }}>
              <X size={12} aria-hidden="true" />
            </button>
          </span>
        ))}
      </div>
      <form className="pillrow" onSubmit={async (e) => {
        e.preventDefault();
        try {
          await api("/categories", { method: "POST", body: JSON.stringify({ name }) });
          setName(""); onChanged();
          toast.success("Category ditambahkan");
        } catch (e: any) { toast.error(e.message); }
      }}>
        <input placeholder="Category baru…" value={name} onChange={(e) => setName(e.target.value)}
          required aria-label="Nama kategori baru" />
        <button className="btn"><Plus size={14} /> Add</button>
      </form>
    </>
  );
}
