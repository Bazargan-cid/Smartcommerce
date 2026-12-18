"use client";

import { useEffect, useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Plus, Upload, X, ChevronRight, ChevronLeft, Package, ShoppingCart,
} from "lucide-react";
import { toast } from "sonner";
import { api, apiUpload, rupiah, fmtDate, CHANNELS, STATUSES, NEXT_STATUS, API_URL } from "@/lib/api";
import { getToken } from "@/lib/auth";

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
          <div className="sub">Totals are computed by the backend from database prices; stock is checked then reduced.</div>
        </div>
      </div>

      <div className="pillrow mb">
        <button className={`pill ${!status ? "on" : ""}`} onClick={() => setStatus("")}>All statuses</button>
        {STATUSES.map((s) => (
          <button key={s} className={`pill ${status === s ? "on" : ""}`} onClick={() => setStatus(s)}>{s}</button>
        ))}
        <span style={{ width: 8 }} />
        <button className={`pill ${!channel ? "on" : ""}`} onClick={() => setChannel("")}>All channels</button>
        {CHANNELS.map((c) => (
          <button key={c} className={`pill ${channel === c ? "on" : ""}`} onClick={() => setChannel(c)}>
            {c[0].toUpperCase() + c.slice(1)}
          </button>
        ))}
        <span style={{ flex: 1 }} />
        <CsvImportButton onDone={load} />
        <button className="btn grad" onClick={() => setShowForm(!showForm)}>
          <Plus size={15} /> New order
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
                <th>#</th><th>Customer</th><th>Channel</th><th>Status</th>
                <th className="right">Total</th><th>Date</th><th>Aksi</th>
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
                    {(status || channel) ? "No orders for this filter" : "No orders yet"}
                  </div>
                  <div className="muted" style={{ fontSize: 13, marginBottom: 14 }}>
                    {(status || channel) ? "try resetting filters" : "orders bring metrics & AI analysis to life — try the first one"}
                  </div>
                  {!(status || channel) && (
                    <button className="btn grad small" onClick={() => setShowForm(true)}>
                      + First order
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
    api("/orders?limit=200").then((d: any) => {
      const o = (d.rows as any[]).find((x) => x.id === id);
      setOrders(o ?? null);
    }).catch((e: any) => toast.error(e?.message || "Failed to load order"));
  }, [id]);
  return (
    <>
      <div className="backdrop show" onClick={onClose} />
      <div className="slidepanel open">
        <div className="head">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <b style={{ fontSize: 16 }}>Order #{id} details</b>
            <button onClick={onClose} aria-label="Close details"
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
                  <div className="muted" style={{ fontSize: 12.5, fontWeight: 700 }}>CUSTOMER</div>
                  <b>{orders.customer_name}</b>
                </div>
                <div className="card" style={{ padding: 14 }}>
                  <div className="muted" style={{ fontSize: 12.5, fontWeight: 700 }}>STATUS</div>
                  <span className={`st-badge ${STATUS_COLOR[orders.status]}`}>{orders.status}</span>
                </div>
              </div>
              <div className="card" style={{ padding: 14 }}>
                <div className="muted" style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 8 }}>SUMMARY</div>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span>Channel</span><span className={`ch-channel ch-${orders.channel}`}>{orders.channel}</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", marginTop: 8 }}>
                  <span>Date</span><span className="num">{fmtDate(orders.created_at)}</span>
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
                  Set status → {s}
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
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="btn" onClick={() => setOpen(true)}>
        <Upload size={15} /> Import CSV
      </button>
      {open && (
        <MarketplaceImportWizard
          onClose={() => setOpen(false)}
          onDone={() => { setOpen(false); onDone(); }}
        />
      )}
    </>
  );
}

/* 3-step marketplace import wizard: preview -> dry-run -> confirm */
function MarketplaceImportWizard({ onClose, onDone }: any) {
  const [step, setStep] = useState(1);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  // step 1 data
  const [headers, setHeaders] = useState<string[]>([]);
  const [channel, setChannel] = useState("shopee");
  const [mapping, setMapping] = useState<any>({});
  const [sampleRows, setSampleRows] = useState<any[]>([]);
  const [savedMapping, setSavedMapping] = useState(false);
  // step 2 data
  const [summary, setSummary] = useState<any>(null);

  const FIELDS = [
    ["order_id", "Order ID *"], ["order_date", "Order date *"],
    ["status", "Status *"], ["quantity", "Quantity *"],
    ["product_name", "Product name *"],
    ["sku", "SKU"], ["unit_price", "Unit price"],
    ["customer_name", "Customer name"], ["customer_email", "Customer email"],
    ["customer_phone", "Customer phone"],
  ];
  const CHANNELS = ["shopee", "tokopedia", "lazada", "generic"];

  const postForm = async (path: string, extra?: Record<string, string>) => {
    const fd = new FormData();
    fd.append("file", file as File);
    if (extra) for (const [k, v] of Object.entries(extra)) fd.append(k, v);
    const res = await fetch(`${API_URL}${path}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${getToken()}` },
      body: fd,
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || body.success === false) {
      throw new Error(body?.detail?.error?.message || body?.error?.message || "Request failed");
    }
    return body.data;
  };

  const runPreview = async (f: File) => {
    setFile(f);
    setBusy(true);
    setErr("");
    try {
      const d = await postForm("/imports/preview");
      setHeaders(d.headers);
      setMapping(d.mapping || {});
      setChannel(d.channel_guess || "generic");
      setSampleRows(d.sample_rows || []);
      setSavedMapping(!!d.mapping_saved);
      setStep(2);
    } catch (e: any) {
      setErr(e.message);
    }
    setBusy(false);
  };

  const runDryRun = async () => {
    setBusy(true);
    setErr("");
    try {
      const d = await postForm("/imports/dry-run", {
        body: JSON.stringify({ channel, mapping }),
      });
      setSummary(d);
      setStep(3);
    } catch (e: any) {
      setErr(e.message);
    }
    setBusy(false);
  };

  const runConfirm = async () => {
    setBusy(true);
    setErr("");
    try {
      const d = await postForm("/imports/confirm", {
        body: JSON.stringify({ channel, mapping }),
      });
      toast.success(`Imported ${d.committed} orders — segments recalculated`);
      onDone();
    } catch (e: any) {
      toast.error(e.message);
      onClose();
    }
  };

  const downloadErrors = (token: string) => {
    window.open(`${API_URL}/imports/errors.csv?token=${token}`, "_blank");
  };

  return (
    <div className="card">
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 12 }}>
        <h3 style={{ fontWeight: 800 }}>
          Import marketplace report — step {step} of 3
        </h3>
        <button className="btn ghost small" onClick={onClose} aria-label="Close import">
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
      {err && (
        <div role="alert" style={{
          background: "var(--danger-soft)", color: "var(--danger)",
          border: "1px solid #fecaca", borderRadius: 11, padding: "10px 13px",
          fontSize: 13, fontWeight: 600, marginBottom: 12,
        }}>{err}</div>
      )}

      {step === 1 && (
        <div style={{ display: "grid", gap: 12 }}>
          <div className="muted" style={{ fontSize: 13 }}>
            Upload an order report CSV exported from Shopee / Tokopedia / Lazada
            seller center. We auto-detect the format — you can fix the column
            mapping on the next step.
          </div>
          <div
            onClick={() => document.querySelector<HTMLInputElement>('input[data-imp]')?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files?.[0];
              if (f) runPreview(f);
            }}
            style={{
              border: "2px dashed var(--border)", borderRadius: 12,
              background: "#fafbff", textAlign: "center",
              padding: "28px 16px", cursor: "pointer",
            }}
          >
            <Upload size={22} style={{ color: "var(--grad-1)", marginBottom: 6 }} aria-hidden="true" />
            <div style={{ fontWeight: 700 }}>Drop the CSV here, or click to browse</div>
            <div className="muted" style={{ fontSize: 12 }}>max 5 MB / 20,000 rows • CSV only</div>
          </div>
          <input data-imp type="file" accept=".csv" hidden onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) runPreview(f);
            e.target.value = "";
          }} />
          {busy && <div className="muted">Analyzing file…</div>}
        </div>
      )}

      {step === 2 && (
        <div style={{ display: "grid", gap: 12 }}>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <span className="muted" style={{ fontSize: 12, fontWeight: 700 }}>CHANNEL</span>
            {CHANNELS.map((c) => (
              <button key={c} className={`pill ${channel === c ? "on" : ""}`}
                onClick={() => setChannel(c)}>{c}</button>
            ))}
            {savedMapping && (
              <span className="chip" style={{ background: "#ecfdf5", color: "#047857" }}>
                saved mapping applied
              </span>
            )}
          </div>

          <div style={{ fontSize: 12, color: "var(--muted)", fontWeight: 700 }}>
            COLUMN MAPPING — fields marked * are required
          </div>
          <div className="grid cols-2" style={{ gap: 10 }}>
            {FIELDS.map(([field, label]) => (
              <label className="field" key={field}>{label}
                <select
                  value={mapping[field] ?? ""}
                  onChange={(e) => setMapping({
                    ...mapping, [field]: e.target.value === "" ? undefined : Number(e.target.value),
                  })}
                >
                  <option value="">— not mapped —</option>
                  {headers.map((h, i) => (
                    <option key={i} value={i}>{h}</option>
                  ))}
                </select>
              </label>
            ))}
          </div>

          <div style={{ fontSize: 12, color: "var(--muted)", fontWeight: 700 }}>
            PREVIEW — first 5 rows
          </div>
          <div style={{ overflowX: "auto" }}>
            <table style={{ fontSize: 12 }}>
              <thead>
                <tr>{headers.slice(0, 8).map((h, i) => <th key={i}>{h}</th>)}</tr>
              </thead>
              <tbody>
                {sampleRows.map((r, i) => (
                  <tr key={i}>
                    {headers.slice(0, 8).map((_, j) => (
                      <td key={j} className="muted">{String(r[j] ?? "")}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div style={{ display: "flex", gap: 8 }}>
            <button className="btn" onClick={() => setStep(1)}>Back</button>
            <button className="btn grad" onClick={runDryRun} disabled={busy}>
              {busy ? "Validating…" : "Validate (dry-run)"}
            </button>
          </div>
        </div>
      )}

      {step === 3 && summary && (
        <div style={{ display: "grid", gap: 12 }}>
          <div className="grid cols-4" style={{ gap: 10 }}>
            <div className="card" style={{ padding: 14 }}>
              <div className="muted" style={{ fontSize: 11, fontWeight: 700 }}>VALID ORDERS</div>
              <div className="num" style={{ fontWeight: 800, fontSize: 20 }}>{summary.valid}</div>
            </div>
            <div className="card" style={{ padding: 14 }}>
              <div className="muted" style={{ fontSize: 11, fontWeight: 700 }}>ALREADY IMPORTED</div>
              <div className="num" style={{ fontWeight: 800, fontSize: 20 }}>{summary.skipped_duplicate}</div>
            </div>
            <div className="card" style={{ padding: 14 }}>
              <div className="muted" style={{ fontSize: 11, fontWeight: 700 }}>NEW PRODUCTS</div>
              <div className="num" style={{ fontWeight: 800, fontSize: 20 }}>{summary.new_products}</div>
            </div>
            <div className="card" style={{ padding: 14 }}>
              <div className="muted" style={{ fontSize: 11, fontWeight: 700 }}>NEW CUSTOMERS</div>
              <div className="num" style={{ fontWeight: 800, fontSize: 20 }}>{summary.new_customers}</div>
            </div>
          </div>

          {summary.errors?.length > 0 && (
            <div className="card" style={{ padding: 14, background: "var(--danger-soft)",
              border: "1px solid #fecaca" }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
                <b style={{ color: "var(--danger)" }}>
                  {summary.errors.length} rows with errors (they will be skipped)
                </b>
                {summary.errors_token && (
                  <button className="btn small" onClick={() => downloadErrors(summary.errors_token)}>
                    Download errors.csv
                  </button>
                )}
              </div>
              {summary.errors.slice(0, 5).map((e: any, i: number) => (
                <div key={i} className="muted" style={{ fontSize: 12.5 }}>
                  Row {e.row}: {e.reason}
                </div>
              ))}
            </div>
          )}

          <div className="muted" style={{ fontSize: 12.5, lineHeight: 1.5 }}>
            Importing historical orders does <b>not</b> reduce stock. Products and
            customers that don&apos;t exist yet will be created. Re-importing the
            same file adds no duplicates (matched by order id).
          </div>

          <div style={{ display: "flex", gap: 8 }}>
            <button className="btn" onClick={() => setStep(2)} disabled={busy}>Back</button>
            <button className="btn grad" onClick={runConfirm} disabled={busy}>
              {busy ? "Importing…" : `Import ${summary.valid} orders`}
            </button>
          </div>
        </div>
      )}
    </div>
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
    api("/customers?limit=100").then((d: any) => setCustomers(d.rows)).catch((e: any) => toast.error("Backend unreachable: " + (e?.message || "try again")));
    api("/products?limit=100").then((d: any) => setProducts(d.rows)).catch((e: any) => toast.error("Backend unreachable: " + (e?.message || "try again")));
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
        <h3 style={{ fontWeight: 800 }}>New order — langkah {step} dari 3</h3>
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
          <label className="field">Customer
            <select value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
              <option value="">Pick a customer…</option>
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
            Next: pick products <ChevronRight size={15} />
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
                <option value="">Pick a product…</option>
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
            <button className="btn" onClick={() => setStep(1)}><ChevronLeft size={15} /> Back</button>
            <button className="btn grad" disabled={!items.some((i) => i.product_id)}
              onClick={() => setStep(3)}>
              Next: confirm <ChevronRight size={15} />
            </button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div style={{ display: "grid", gap: 12, maxWidth: 440 }}>
          <div className="card" style={{ padding: 16, background: "#f8faff" }}>
            <div className="muted" style={{ fontSize: 12.5, fontWeight: 700 }}>CUSTOMER</div>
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
              <span>Total (backend-computed)</span><span className="num">{rupiah(total)}</span>
            </div>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="btn" onClick={() => setStep(2)}><ChevronLeft size={15} /> Back</button>
            <button className="btn grad" onClick={submit} disabled={busy}>
              <ShoppingCart size={15} /> {busy ? "Saving…" : "Save order"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
