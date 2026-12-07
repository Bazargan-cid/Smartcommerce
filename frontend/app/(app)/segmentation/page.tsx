"use client";

import { useEffect, useState } from "react";
import { PieChart as RePie, Pie, Cell, ResponsiveContainer } from "recharts";
import { Crown, Activity, UserX, Baby, RefreshCw, X } from "lucide-react";
import { toast } from "sonner";
import { api, rupiah } from "@/lib/api";

const SEGMENTS = [
  { key: "VIP", icon: Crown, grad: "linear-gradient(135deg,#b45309,#c2610c)", soft: "#fffbeb" },
  { key: "aktif", icon: Activity, grad: "linear-gradient(135deg,#047857,#059669)", soft: "#ecfdf5" },
  { key: "tidak_aktif", icon: UserX, grad: "linear-gradient(135deg,#475569,#334155)", soft: "#f1f5f9" },
  { key: "baru", icon: Baby, grad: "linear-gradient(135deg,#1d4ed8,#1e40af)", soft: "#eff6ff" },
];

const SEG_LABEL: Record<string, string> = {
  VIP: "VIP", aktif: "active", tidak_aktif: "inactive", baru: "new",
};

const SEG_COLORS: Record<string, string> = {
  VIP: "#b45309", aktif: "#047857", tidak_aktif: "#475569", baru: "#1d4ed8",
};

export default function SegmentationPage() {
  const [segments, setSegments] = useState<any[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [members, setMembers] = useState<any>(null);
  const [busy, setBusy] = useState(false);

  const load = () => api("/segments").then(setSegments).catch((e) => toast.error(e.message));
  useEffect(() => { load(); }, []);

  useEffect(() => {
    if (!selected) { setMembers(null); return; }
    const id = segments?.find((s) => s.name === selected)?.id;
    if (id) {
      api(`/segments/${id}/customers`).then(setMembers).catch((e) => toast.error(e.message));
    }
  }, [selected, segments]);

  const recalc = async () => {
    setBusy(true);
    try {
      const res = await api("/segments/recalculate", { method: "POST", body: "{}" });
      toast.success("Segments recalculated: " +
        Object.entries(res.assigned).map(([k, v]) => `${k} ${v}`).join(", "));
      load();
    } catch (e: any) { toast.error(e.message); }
    setBusy(false);
  };

  const total = (segments || []).reduce((s, x) => s + x.customers_count, 0);
  const donut = (segments || []).map((s) => ({ name: s.name, value: s.customers_count }));

  return (
    <>
      <div className="topbar">
        <div>
          <h1>Customer Segmentation</h1>
          <div className="sub">
            VIP: ≥4 orders &amp; spend ≥1M · active: ordered ≤30 days · inactive: &gt;90 days · new: never ordered.
          </div>
        </div>
        <button className="btn grad" onClick={recalc} disabled={busy}>
          <RefreshCw size={15} className={busy ? "pulse" : ""} />
          {busy ? "Computing…" : "Recalculate segments"}
        </button>
      </div>

      {segments === null ? (
        <div className="grid cols-4">
          {Array.from({ length: 4 }).map((_, i) => <div key={i} className="skeleton sk-card" />)}
        </div>
      ) : (
        <div className="grid cols-8-4 stagger">
          <div className="grid cols-2">
            {SEGMENTS.map((meta) => {
              const seg = segments.find((s) => s.name === meta.key);
              const Icon = meta.icon;
              const count = seg?.customers_count ?? 0;
              const on = selected === meta.key;
              return (
                <button key={meta.key} className="card lift" onClick={() => setSelected(on ? null : meta.key)}
                  style={{
                    background: on ? meta.grad : "#fff",
                    color: on ? "#fff" : "var(--text)",
                    border: "none", textAlign: "left", cursor: "pointer",
                    display: "flex", gap: 14, alignItems: "center",
                  }}>
                  <div style={{
                    width: 46, height: 46, borderRadius: 14,
                    background: on ? "rgba(255,255,255,.2)" : meta.soft,
                    display: "grid", placeItems: "center", flexShrink: 0,
                  }}>
                    <Icon size={22} aria-hidden="true" />
                  </div>
                  <div>
                    <div className="num" style={{ fontWeight: 800, fontSize: 24 }}>{count}</div>
                    <div style={{ fontWeight: 700, fontSize: 13, opacity: on ? 0.9 : 0.65 }}>
                      customers {SEG_LABEL[meta.key] || meta.key.replace("_", " ")}
                    </div>
                    <div style={{ fontSize: 12.5, opacity: on ? 0.8 : 0.5, marginTop: 2 }}>
                      {seg?.description || ""}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="card lift" style={{ display: "grid", placeItems: "center" }}>
            <div style={{ fontWeight: 800, marginBottom: 4 }}>Segment mix</div>
            <div style={{ position: "relative", width: "100%", height: 180 }}>
              <ResponsiveContainer width="100%" height="100%">
                <RePie>
                  <Pie data={donut} dataKey="value" nameKey="name"
                    innerRadius={55} outerRadius={80} paddingAngle={3} strokeWidth={0}>
                    {donut.map((d) => <Cell key={d.name} fill={SEG_COLORS[d.name]} />)}
                  </Pie>
                </RePie>
              </ResponsiveContainer>
              <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center",
                pointerEvents: "none" }}>
                <div style={{ textAlign: "center" }}>
                  <div className="num" style={{ fontWeight: 800, fontSize: 20 }}>{total}</div>
                  <div className="muted" style={{ fontSize: 12 }}>customers</div>
                </div>
              </div>
            </div>
            <div className="pillrow" style={{ justifyContent: "center" }}>
              {donut.map((d) => (
                <span key={d.name} className="seg-badge seg-vip" style={{
                  background: SEG_COLORS[d.name] + "22", color: SEG_COLORS[d.name] }}>
                  {d.name} {d.value}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      {members && (
        <div className="card mt">
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 12 }}>
            <h3 style={{ fontWeight: 800 }}>
              Segment: {members.segment.name} ({members.customers.length} customers)
            </h3>
            <button className="btn ghost small" onClick={() => setSelected(null)} aria-label="Close list">
              <X size={15} aria-hidden="true" />
            </button>
          </div>
          <table>
            <thead>
              <tr><th>Pelanggan</th><th>Email</th>
                <th className="right">Order</th><th className="right">Total spend</th></tr>
            </thead>
            <tbody>
              {members.customers.map((c: any) => (
                <tr key={c.id}>
                  <td style={{ fontWeight: 600 }}>{c.name}</td>
                  <td className="muted">{c.email}</td>
                  <td className="right num">{c.orders_count}</td>
                  <td className="right num" style={{ fontWeight: 700 }}>{rupiah(c.total_spent)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
