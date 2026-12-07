"use client";

import { useEffect, useState } from "react";
import { api, rupiah } from "@/lib/api";

export default function DashboardPage() {
  const [summary, setSummary] = useState<any>(null);
  const [top, setTop] = useState<any[]>([]);
  const [byChannel, setByChannel] = useState<any[]>([]);
  const [err, setErr] = useState("");

  useEffect(() => {
    api("/analytics/summary").then(setSummary).catch((e) => setErr(String(e.message)));
    api("/analytics/top-products?limit=5&days=30").then(setTop).catch(() => {});
    api("/orders?limit=200").then((d: any) => {
      const m: Record<string, number> = {};
      for (const o of d.rows) {
        if (o.status !== "completed") continue;
        m[o.channel] = (m[o.channel] || 0) + Number(o.total);
      }
      setByChannel(Object.entries(m).map(([channel, revenue]) => ({ channel, revenue })));
    }).catch(() => {});
  }, []);

  if (err) return <div className="error-box">{err}</div>;
  if (!summary) return <p className="muted">Memuat…</p>;

  return (
    <>
      <h1 className="page-title">Dashboard</h1>
      <p className="page-sub">Ringkasan kondisi toko — hanya order completed dihitung sebagai revenue.</p>

      <div className="grid cols-4">
        <div className="card stat">
          <div className="label">Revenue (completed)</div>
          <div className="value">{rupiah(summary.revenue)}</div>
          <div className="hint">{summary.period.from} — {summary.period.to}</div>
        </div>
        <div className="card stat">
          <div className="label">Order selesai</div>
          <div className="value">{summary.orders_count}</div>
          <div className="hint">dari total order di database</div>
        </div>
        <div className="card stat">
          <div className="label">Pelanggan</div>
          <div className="value">{summary.customers_count}</div>
        </div>
        <div className="card stat">
          <div className="label">Produk</div>
          <div className="value">{summary.products_count}</div>
        </div>
      </div>

      <div className="grid cols-2">
        <div className="card">
          <h3 style={{ marginBottom: 10 }}>Produk terlaris (30 hari)</h3>
          <table>
            <thead>
              <tr><th>Produk</th><th className="right">Terjual</th><th className="right">Revenue</th></tr>
            </thead>
            <tbody>
              {top.map((t) => (
                <tr key={t.product_id}>
                  <td>{t.product_name}</td>
                  <td className="right">{t.sold}</td>
                  <td className="right">{rupiah(t.revenue)}</td>
                </tr>
              ))}
              {top.length === 0 && <tr><td colSpan={3} className="muted">Belum ada data</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="card">
          <h3 style={{ marginBottom: 10 }}>Revenue per channel</h3>
          <table>
            <thead>
              <tr><th>Channel</th><th className="right">Revenue</th></tr>
            </thead>
            <tbody>
              {byChannel.map((c) => (
                <tr key={c.channel}>
                  <td><span className="badge blue">{c.channel}</span></td>
                  <td className="right">{rupiah(c.revenue)}</td>
                </tr>
              ))}
              {byChannel.length === 0 && <tr><td colSpan={2} className="muted">Belum ada data</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
