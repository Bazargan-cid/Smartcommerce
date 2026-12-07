"use client";

import { useEffect, useState } from "react";
import { api, fmtDate } from "@/lib/api";

const GAP_LABEL: Record<string, string> = {
  dead_stock: "Stok mati",
  best_seller_low_stock: "Produk terlaris hampir habis",
  inactive_customers: "Pelanggan tidak aktif >90 hari",
  low_repeat_purchase: "Repeat purchase rendah",
  revenue_decline: "Revenue turun",
  high_cancellations: "Banyak order dibatalkan",
};

export default function InsightsPage() {
  const [data, setData] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const analyze = async () => {
    setBusy(true); setErr("");
    try {
      setData(await api("/insights/analyze", { method: "POST", body: "{}" }));
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };
  useEffect(() => { analyze(); }, []);

  return (
    <>
      <h1 className="page-title">Analisis Bisnis (AI)</h1>
      <p className="page-sub">
        Backend menghitung gap dengan SQL dari data nyata; AI menjelaskan dan merekomendasikan —
        AI tidak menghitung angka (konsep RAG).
      </p>

      {err && <div className="error-box">{err}</div>}

      <div className="toolbar">
        <button className="btn primary" onClick={analyze} disabled={busy}>
          {busy ? "Menganalisis…" : "Jalankan analisis"}
        </button>
        {data && <span className="muted">Terakhir: {fmtDate(data.generated_at)}</span>}
      </div>

      {data && (
        <>
          <CampaignForm prefill={data.gaps?.[0]} />
          <div className="grid">
            {data.gaps.map((g: any) => (
              <div key={g.id} className={`card gap-card ${g.priority}`}>
                <div className="type">
                  {GAP_LABEL[g.type] || g.type}
                  <span className={`badge ${g.priority === "high" ? "red" : "yellow"}`} style={{ marginLeft: 8 }}>
                    prioritas {g.priority}
                  </span>
                </div>
                <div className="data">Data pendukung: {JSON.stringify(g.supporting_data)}</div>
                <div className="ai"><strong>Penjelasan AI:</strong> {g.ai_explanation}</div>
                <div className="rec"><strong>Rekomendasi:</strong> {g.ai_recommendation}</div>
              </div>
            ))}
            {data.gaps.length === 0 && (
              <div className="card ok-box">Tidak ada gap terdeteksi — kondisi toko sehat.</div>
            )}
          </div>
        </>
      )}
    </>
  );
}

function CampaignForm({ prefill }: { prefill: any }) {
  const [open, setOpen] = useState(false);
  const [products, setProducts] = useState<any[]>([]);
  const [segments, setSegments] = useState<any[]>([]);
  const [f, setF] = useState<any>({
    name: "", goal: "", product_id: "", segment_id: "", tone: "friendly",
    channel: "whatsapp", insight_note: "", generated: "",
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [okMsg, setOkMsg] = useState("");

  useEffect(() => {
    api("/products?limit=100").then((d: any) => setProducts(d.rows)).catch(() => {});
    api("/segments").then(setSegments).catch(() => {});
  }, []);

  const generate = async () => {
    setBusy(true); setErr(""); setOkMsg("");
    try {
      const res = await api("/marketing/generate", {
        method: "POST",
        body: JSON.stringify({
          goal: f.goal || "naikkan penjualan",
          product_id: f.product_id ? Number(f.product_id) : null,
          segment_id: f.segment_id ? Number(f.segment_id) : null,
          tone: f.tone, channel: f.channel,
        }),
      });
      setF({ ...f, generated: res.generated_text });
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };

  const save = async () => {
    setErr(""); setOkMsg("");
    try {
      await api("/campaigns", {
        method: "POST",
        body: JSON.stringify({
          name: f.name, goal: f.goal,
          segment_id: f.segment_id ? Number(f.segment_id) : null,
          product_id: f.product_id ? Number(f.product_id) : null,
          channel: f.channel, tone: f.tone,
          insight_note: f.insight_note, content: f.generated,
        }),
      });
      setOkMsg("Kampanye tersimpan.");
    } catch (e: any) { setErr(e.message); }
  };

  if (!open) {
    return (
      <div className="card">
        <button
          className="btn primary"
          onClick={() => {
            setOpen(true);
            if (prefill) {
              const pid = prefill.supporting_data?.product_id;
              setF((prev: any) => ({
                ...prev,
                name: `Kampanye ${GAP_LABEL[prefill.type] || prefill.type}`,
                goal: "tutup gap " + (GAP_LABEL[prefill.type] || prefill.type),
                product_id: pid ? String(pid) : "",
                insight_note: `gap ${prefill.id}: ${JSON.stringify(prefill.supporting_data)}`,
              }));
            }
          }}
        >
          Buat kampanye untuk gap teratas
        </button>
      </div>
    );
  }

  return (
    <div className="card">
      <h3 style={{ marginBottom: 12 }}>Buat kampanye (alur RAG)</h3>
      <p className="muted" style={{ marginBottom: 10 }}>
        Backend mengambil data nyata (produk, segmen, tren) → disuntikkan ke prompt → AI menulis konten.
      </p>
      {err && <div className="error-box">{err}</div>}
      {okMsg && <div className="ok-box">{okMsg}</div>}
      <div className="grid cols-2">
        <form className="stack" onSubmit={(e) => { e.preventDefault(); generate(); }}>
          <label>Nama kampanye<input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
          <label>Tujuan<input required value={f.goal} onChange={(e) => setF({ ...f, goal: e.target.value })} /></label>
          <label>Produk
            <select value={f.product_id} onChange={(e) => setF({ ...f, product_id: e.target.value })}>
              <option value="">Semua produk</option>
              {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <label>Segmen target
            <select value={f.segment_id} onChange={(e) => setF({ ...f, segment_id: e.target.value })}>
              <option value="">Semua pelanggan</option>
              {segments.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.customers_count})</option>)}
            </select>
          </label>
          <label>Tone
            <select value={f.tone} onChange={(e) => setF({ ...f, tone: e.target.value })}>
              <option>friendly</option><option>formal</option><option>playful</option>
            </select>
          </label>
          <label>Channel
            <select value={f.channel} onChange={(e) => setF({ ...f, channel: e.target.value })}>
              <option value="whatsapp">WhatsApp</option><option value="email">Email</option>
              <option value="instagram">Instagram</option>
            </select>
          </label>
          <button className="btn primary" disabled={busy}>{busy ? "Menghasilkan…" : "Generate konten (RAG)"}</button>
        </form>
        <div>
          <label style={{ fontSize: 12, color: "var(--muted)", fontWeight: 600, display: "block", marginBottom: 4 }}>
            Konten kampanye (bisa diedit)
          </label>
          <textarea
            style={{ width: "100%", minHeight: 260, padding: 10, borderRadius: 8, border: "1px solid var(--border)" }}
            value={f.generated}
            onChange={(e) => setF({ ...f, generated: e.target.value })}
            placeholder="Klik Generate konten — hasil AI muncul di sini, edit lalu simpan."
          />
          <button className="btn primary mt" onClick={save} disabled={!f.generated}>Simpan kampanye</button>
        </div>
      </div>
    </div>
  );
}
