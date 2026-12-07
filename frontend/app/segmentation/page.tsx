"use client";

import { useEffect, useState } from "react";
import { api, rupiah } from "@/lib/api";

export default function SegmentationPage() {
  const [segments, setSegments] = useState<any[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [members, setMembers] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const load = () => api("/segments").then(setSegments).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);

  useEffect(() => {
    if (selected == null) { setMembers(null); return; }
    api(`/segments/${selected}/customers`).then(setMembers).catch((e) => setErr(e.message));
  }, [selected]);

  const recalc = async () => {
    setBusy(true); setErr("");
    try {
      const res = await api("/segments/recalculate", { method: "POST", body: "{}" });
      alert("Segmentasi ulang selesai: " + JSON.stringify(res.assigned));
      load();
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };

  return (
    <>
      <h1 className="page-title">Segmentasi Pelanggan</h1>
      <p className="page-sub">
        Aturan: VIP (≥4 order & belanja ≥1jt) · aktif (order ≤30 hari) · tidak aktif (&gt;90 hari) · baru (belum order).
        Segmen dipakai Member 4 untuk target kampanye.
      </p>

      {err && <div className="error-box">{err}</div>}

      <div className="toolbar">
        <button className="btn primary" onClick={recalc} disabled={busy}>
          {busy ? "Menghitung…" : "Hitung ulang segmen"}
        </button>
      </div>

      <div className="grid cols-4">
        {segments.map((s) => (
          <div
            key={s.id}
            className={`card stat ${selected === s.id ? "gap-card" : ""}`}
            style={{ cursor: "pointer" }}
            onClick={() => setSelected(selected === s.id ? null : s.id)}
          >
            <div className="label">{s.description || s.name}</div>
            <div className="value">{s.customers_count}</div>
            <div className="hint">klik untuk lihat pelanggan</div>
          </div>
        ))}
      </div>

      {members && (
        <div className="card">
          <h3 style={{ marginBottom: 10 }}>Segmen: {members.segment.name}</h3>
          <table>
            <thead>
              <tr><th>Pelanggan</th><th>Email</th><th className="right">Order</th><th className="right">Total belanja</th></tr>
            </thead>
            <tbody>
              {members.customers.map((c: any) => (
                <tr key={c.id}>
                  <td>{c.name}</td>
                  <td className="muted">{c.email}</td>
                  <td className="right">{c.orders_count}</td>
                  <td className="right">{rupiah(c.total_spent)}</td>
                </tr>
              ))}
              {members.customers.length === 0 && (
                <tr><td colSpan={4} className="muted">Belum ada pelanggan di segmen ini</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
