"use client";

import { useEffect, useState } from "react";
import {
  Sparkles, RefreshCw, TrendingDown, PackageX, Flame, UserX, Repeat,
  AlertTriangle, Crown, Copy, Save, Send, X, History, Wand2, ChevronRight,
} from "lucide-react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { api, rupiah, fmtDate } from "@/lib/api";

const GAP_META: Record<string, any> = {
  dead_stock: { label: "Stok mati", icon: PackageX, tint: "#fef2f2" },
  best_seller_low_stock: { label: "Produk terlaris hampir habis", icon: Flame, tint: "#fff7ed" },
  inactive_customers: { label: "Pelanggan tidak aktif >90 hari", icon: UserX, tint: "#f0f9ff" },
  low_repeat_purchase: { label: "Repeat purchase rendah", icon: Repeat, tint: "#f5f3ff" },
  revenue_decline: { label: "Revenue turun", icon: TrendingDown, tint: "#fef2f2" },
  high_cancellations: { label: "Banyak order dibatalkan", icon: AlertTriangle, tint: "#fffbeb" },
  revenue_concentration: { label: "Pendapatan terkonsentrasi", icon: Crown, tint: "#fefce8" },
};

const LOADER_STEPS = [
  "Membaca data toko…", "Menghitung metrik…", "Mendeteksi gap…", "AI menulis rekomendasi…",
];

const PRIORITY_ORDER: Record<string, number> = { high: 0, medium: 1, low: 2 };

export default function InsightsPage() {
  const [data, setData] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(0);
  const [composer, setComposer] = useState<any>(null); // prefill object
  const [tab, setTab] = useState<"gaps" | "history">("gaps");
  const [campaigns, setCampaigns] = useState<any[]>([]);

  const analyze = async () => {
    setBusy(true);
    const timer = setInterval(() => setStep((s) => Math.min(s + 1, 3)), 900);
    try {
      const d = await api("/insights/analyze", { method: "POST", body: "{}" });
      setData(d);
    } catch (e: any) {
      toast.error("Analisis gagal: " + e.message);
    }
    clearInterval(timer);
    setBusy(false);
  };

  useEffect(() => {
    api("/insights").then((d: any) => {
      if (d?.gaps?.length) setData(d);
      else analyze();
    }).catch(() => analyze());
  }, []);

  const loadCampaigns = () => api("/campaigns").then(setCampaigns).catch((e: any) => toast.error("Backend tidak terhubung: " + (e?.message || "coba lagi")));
  useEffect(() => { if (tab === "history") loadCampaigns(); }, [tab]);

  const gaps = (data?.gaps || [])
    .slice()
    .sort((a: any, b: any) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority]);

  return (
    <>
      <div className="card" style={{
        background: "linear-gradient(120deg,#4f46e5,#7c3aed 55%,#a855f7)",
        border: "none", color: "#fff", display: "flex", justifyContent: "space-between",
        alignItems: "center", flexWrap: "wrap", gap: 14,
      }}>
        <div style={{ display: "flex", gap: 13, alignItems: "center" }}>
          <div style={{ width: 48, height: 48, borderRadius: 15, background: "rgba(255,255,255,.18)", display: "grid", placeItems: "center" }}>
            <Sparkles size={24} />
          </div>
          <div>
            <h1 style={{ fontSize: 20, fontWeight: 800 }}>Analisis Bisnis AI</h1>
            <div style={{ fontSize: 13, opacity: 0.8 }}>
              Backend menghitung gap dengan SQL dari data nyata — AI hanya menjelaskan (RAG).
            </div>
          </div>
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          {data && <span className="num" style={{ fontSize: 12.5, opacity: 0.75 }}>Terakhir: {fmtDate(data.generated_at)}</span>}
          <button className="btn" style={{ background: "rgba(255,255,255,.16)", borderColor: "transparent", color: "#fff" }}
            onClick={analyze} disabled={busy}>
            <RefreshCw size={15} className={busy ? "pulse" : ""} /> Jalankan analisis
          </button>
        </div>
      </div>

      <div className="pillrow mt mb">
        <button className={`pill ${tab === "gaps" ? "on" : ""}`} onClick={() => setTab("gaps")}>
          <Sparkles size={13} /> Gap ({gaps.length})
        </button>
        <button className={`pill ${tab === "history" ? "on" : ""}`} onClick={() => setTab("history")}>
          <History size={13} /> Riwayat kampanye
        </button>
      </div>

      {busy && !data && (
        <div className="card" style={{ display: "grid", placeItems: "center", padding: 60, gap: 10 }}>
          <Sparkles size={30} style={{ color: "#6366f1" }} className="pulse" />
          <div style={{ fontWeight: 800, fontSize: 15 }}>{LOADER_STEPS[step]}</div>
          <div className="muted" style={{ fontSize: 12.5 }}>mengambil data nyata dari database…</div>
        </div>
      )}

      {tab === "gaps" && !busy && data && gaps.length === 0 && (
        <div className="card" style={{ textAlign: "center", padding: 50 }}>
          <svg width="120" height="90" viewBox="0 0 120 90" style={{ margin: "0 auto 12px" }}>
            <rect x="14" y="30" width="26" height="40" rx="6" fill="#a5b4fc" />
            <rect x="47" y="18" width="26" height="52" rx="6" fill="#818cf8" />
            <rect x="80" y="34" width="26" height="36" rx="6" fill="#c7d2fe" />
            <path d="M28 52 L60 24 L92 46" stroke="#059669" strokeWidth="5" fill="none" strokeLinecap="round" />
            <circle cx="92" cy="46" r="6" fill="#059669" />
          </svg>
          <div style={{ fontWeight: 800, fontSize: 16, color: "var(--ok)" }}>Toko sehat, tidak ada gap</div>
          <div className="muted" style={{ fontSize: 13, lineHeight: 1.5 }}>
            Semua metrik dalam batas wajar. Jalankan analisis lagi setelah ada order baru —
            atau buat order pertama di halaman <b>Order</b> bila tokomu masih kosong.
          </div>
        </div>
      )}

      {tab === "gaps" && gaps.length > 0 && !busy && (
        <div className="grid stagger">
          {gaps.map((g: any) => (
            <GapCard key={g.id} gap={g} onAction={(action: any) => setComposer(action)} />
          ))}
        </div>
      )}

      {tab === "history" && (
        <div className="grid stagger">
          {campaigns.length === 0 && (
            <div className="card muted" style={{ textAlign: "center", padding: 40 }}>
              Belum ada kampanye tersimpan.
            </div>
          )}
          {campaigns.map((c: any) => (
            <div key={c.id} className="card lift">
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                <div>
                  <div style={{ fontWeight: 800, fontSize: 15 }}>{c.name}</div>
                  <div className="muted" style={{ fontSize: 12.5 }}>
                    {c.goal || "-"} · <span className="ch-channel ch-manual">{c.channel || "-"}</span>{" "}
                    {c.segment && <span className="seg-badge seg-aktif">{c.segment}</span>}
                  </div>
                </div>
                <div className="muted num" style={{ fontSize: 12.5 }}>{fmtDate(c.created_at)}</div>
              </div>
              {c.insight_note && (
                <div className="chip mt" style={{ background: "#f5f3ff", color: "#6d28d9" }}>
                  <Sparkles size={12} /> {c.insight_note}
                </div>
              )}
              <div className="bubble mt" style={{ marginTop: 10 }}>{c.content}</div>
            </div>
          ))}
        </div>
      )}

      {composer && (
        <CampaignComposer
          prefill={composer}
          onClose={() => setComposer(null)}
          onSaved={() => { setComposer(null); loadCampaigns(); }}
        />
      )}
    </>
  );
}

function GapCard({ gap, onAction }: any) {
  const meta = GAP_META[gap.type] || { label: gap.type, icon: Sparkles, tint: "#f1f5f9" };
  const Icon = meta.icon;
  const sd = gap.supporting_data || {};

  // angka besar + chips sesuai jenis gap
  let big = "", chips: any[] = [];
  if (gap.type === "dead_stock") {
    big = `${sd.total_products} produk`;
    chips = (sd.products || []).map((p: any) => ({ label: `${p.product_name} · stok ${p.stock}` }));
  } else if (gap.type === "best_seller_low_stock") {
    big = `stok ${sd.stock}`;
    chips = [{ label: `${sd.product_name} · terjual ${sd.sold}` }];
  } else if (gap.type === "inactive_customers") {
    big = `${sd.count} pelanggan`;
    chips = [{ label: "tanpa order > 90 hari" }];
  } else if (gap.type === "low_repeat_purchase") {
    big = `${Math.round(sd.rate * 100)}%`;
    chips = [{ label: "pelanggan repeat" }];
  } else if (gap.type === "revenue_decline") {
    const drop = sd.previous ? Math.round(((sd.current - sd.previous) / sd.previous) * 100) : 0;
    big = `${drop}%`;
    chips = [{ label: `${rupiah(sd.current)} vs ${rupiah(sd.previous)}` }];
  } else if (gap.type === "high_cancellations") {
    big = `${Math.round(sd.rate * 100)}%`;
    chips = [{ label: `${sd.cancelled} order dibatalkan` }];
  } else if (gap.type === "revenue_concentration") {
    big = `${Math.round(sd.top5_share * 100)}%`;
    chips = [{ label: "revenue dari 5 pelanggan teratas" }];
  }

  return (
    <div className={`card lift gapcard ${gap.priority}`}>
      <div className="bar" />
      <div style={{ display: "flex", gap: 14, paddingLeft: 8 }}>
        <div style={{
          width: 44, height: 44, borderRadius: 13, background: meta.tint,
          display: "grid", placeItems: "center", color: "#334155", flexShrink: 0,
        }}><Icon size={21} /></div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="gtype">
            {meta.label}
            <span className={`st-badge st-${gap.priority === "high" ? "cancelled" : gap.priority === "medium" ? "paid" : "shipped"}`}>
              {gap.priority}
            </span>
          </div>
          <div style={{ display: "flex", alignItems: "baseline", gap: 10, margin: "6px 0 8px" }}>
            <span className="bignum num">{big}</span>
          </div>
          <div className="pillrow" style={{ marginBottom: 10 }}>
            {chips.slice(0, 4).map((c, i) => <span key={i} className="chip">{c.label}</span>)}
          </div>
          <div style={{ display: "flex", gap: 10, alignItems: "flex-start", marginBottom: 10 }}>
            <div style={{
              width: 30, height: 30, borderRadius: 999, flexShrink: 0,
              background: "linear-gradient(135deg,#6366f1,#8b5cf6)", color: "#fff",
              display: "grid", placeItems: "center",
            }}><Sparkles size={14} /></div>
            <div className="bubble">{gap.ai_explanation}</div>
          </div>
          <div className="recbox">{gap.ai_recommendation}</div>
          <div className="mt">
            <GapAction gap={gap} onAction={onAction} />
          </div>
        </div>
      </div>
    </div>
  );
}

/* Bagian 4: aksi menyesuaikan jenis gap */
function GapAction({ gap, onAction }: any) {
  const router = useRouter();
  const sd = gap.supporting_data || {};

  if (gap.type === "best_seller_low_stock") {
    return (
      <button className="btn small" onClick={() => router.push("/products?low_stock=1")}>
        Lihat produk <ChevronRight size={14} />
      </button>
    );
  }
  if (gap.type === "high_cancellations") {
    return (
      <button className="btn small" onClick={() => router.push("/orders?status=cancelled")}>
        Lihat order dibatalkan <ChevronRight size={14} />
      </button>
    );
  }

  let label = "Buat kampanye";
  let goal = `tutup gap ${GAP_META[gap.type]?.label || gap.type}`;
  let productId: number | null = null;
  let segmentName: string | null = null;

  if (gap.type === "dead_stock") {
    const first = (sd.products || [])[0];
    productId = first?.product_id ?? null;
    goal = `bundling atau diskon untuk ${first?.product_name || "produk stok mati"}`;
  } else if (gap.type === "inactive_customers") {
    label = "Buat kampanye win-back";
    segmentName = "tidak_aktif";
    goal = "aktifkan kembali pelanggan tidak aktif";
  } else if (gap.type === "low_repeat_purchase") {
    label = "Buat kampanye loyalitas";
    segmentName = "aktif";
    goal = "dorong repeat purchase";
  }

  // ringkasan gap yang manusiawi untuk insight_note
  const note = buildNote(gap);

  return (
    <button className="btn small grad" onClick={() => onAction({
      name: `Kampanye ${GAP_META[gap.type]?.label || gap.type}`,
      goal, productId, segmentName, note,
    })}>
      <Wand2 size={14} /> {label}
    </button>
  );
}

function buildNote(gap: any): string {
  const sd = gap.supporting_data || {};
  const label = GAP_META[gap.type]?.label || gap.type;
  switch (gap.type) {
    case "dead_stock":
      return `${label}: ${sd.total_products} produk tidak laku 30 hari, teratas ${(sd.products || [])[0]?.product_name}`;
    case "best_seller_low_stock":
      return `${label}: ${sd.product_name} terjual ${sd.sold}, stok ${sd.stock}`;
    case "inactive_customers":
      return `${label}: ${sd.count} pelanggan tanpa order >90 hari`;
    case "low_repeat_purchase":
      return `Repeat purchase ${Math.round(sd.rate * 100)}% — di bawah ambang`;
    case "revenue_decline":
      return `Revenue turun dari ${rupiah(sd.previous)} ke ${rupiah(sd.current)}`;
    case "high_cancellations":
      return `${sd.cancelled} order dibatalkan (rate ${Math.round(sd.rate * 100)}%)`;
    default:
      return `${label} terdeteksi`;
  }
}

/* ---------- Komposer kampanye: panel geser (5.4) ---------- */
function CampaignComposer({ prefill, onClose, onSaved }: any) {
  const [products, setProducts] = useState<any[]>([]);
  const [segments, setSegments] = useState<any[]>([]);
  const [f, setF] = useState<any>({
    name: prefill.name || "Kampanye baru",
    goal: prefill.goal || "",
    product_id: prefill.productId ? String(prefill.productId) : "",
    segment_id: "",
    tone: "friendly", channel: "whatsapp",
    insight_note: prefill.note || "",
    generated: "", warnings: [] as string[],
  });
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    api("/products?limit=100").then((d: any) => setProducts(d.rows)).catch((e: any) => toast.error("Backend tidak terhubung: " + (e?.message || "coba lagi")));
    api("/segments").then((list: any[]) => setSegments(list)).catch((e: any) => toast.error("Backend tidak terhubung: " + (e?.message || "coba lagi")));
  }, []);

  // cocokkan segmen berdasarkan NAMA (bagian 4)
  useEffect(() => {
    if (prefill.segmentName && segments.length) {
      const found = segments.find((s: any) => s.name === prefill.segmentName);
      if (found) setF((prev: any) => ({ ...prev, segment_id: String(found.id) }));
    }
  }, [segments, prefill.segmentName]);

  const generate = async () => {
    setBusy(true);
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
      setF({ ...f, generated: res.generated_text, warnings: res.warnings || [] });
      res.warnings?.forEach((w: string) => toast.warning(w));
    } catch (e: any) { toast.error(e.message); }
    setBusy(false);
  };

  const save = async () => {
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
      toast.success("Kampanye tersimpan 🎉");
      setSaved(true);
      setTimeout(onSaved, 700);
    } catch (e: any) { toast.error(e.message); }
  };

  const copy = () => {
    navigator.clipboard.writeText(f.generated);
    toast.success("Konten tersalin ke clipboard");
  };

  return (
    <>
      <div className="backdrop show" onClick={onClose} />
      <div className="slidepanel open">
        <div className="head">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
              <Wand2 size={20} />
              <b style={{ fontSize: 16 }}>Komposer Kampanye</b>
            </div>
            <button onClick={onClose} aria-label="Tutup komposer" style={{ background: "none", border: "none", color: "#fff", cursor: "pointer" }}>
              <X size={20} aria-hidden="true" />
            </button>
          </div>
          <div style={{ fontSize: 12.5, opacity: 0.8, marginTop: 4 }}>
            RAG: data nyata → prompt → AI menulis. Jangan aranging angka.
          </div>
        </div>
        <div className="body">
          <div style={{ display: "grid", gap: 13 }}>
            <label className="field">Nama kampanye
              <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
            </label>
            <label className="field">Tujuan
              <input value={f.goal} onChange={(e) => setF({ ...f, goal: e.target.value })} />
            </label>
            <label className="field">Produk
              <select value={f.product_id} onChange={(e) => setF({ ...f, product_id: e.target.value })}>
                <option value="">Semua produk</option>
                {products.map((p: any) => (
                  <option key={p.id} value={p.id}>{p.name} — {rupiah(p.price)} (stok {p.stock})</option>
                ))}
              </select>
            </label>
            <label className="field">Segmen target
              <select value={f.segment_id} onChange={(e) => setF({ ...f, segment_id: e.target.value })}>
                <option value="">Semua pelanggan</option>
                {segments.map((s: any) => (
                  <option key={s.id} value={s.id}>{s.name} ({s.customers_count})</option>
                ))}
              </select>
            </label>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <label className="field">Tone
                <select value={f.tone} onChange={(e) => setF({ ...f, tone: e.target.value })}>
                  <option>friendly</option><option>formal</option><option>playful</option>
                </select>
              </label>
              <label className="field">Channel
                <select value={f.channel} onChange={(e) => setF({ ...f, channel: e.target.value })}>
                  <option value="whatsapp">WhatsApp</option>
                  <option value="email">Email</option>
                  <option value="instagram">Instagram</option>
                </select>
              </label>
            </div>
            {f.insight_note && (
              <div className="chip" style={{ background: "#f5f3ff", color: "#6d28d9" }}>
                <Sparkles size={12} /> {f.insight_note}
              </div>
            )}
            <button className="btn grad" onClick={generate} disabled={busy}>
              {busy ? <RefreshCw size={15} className="pulse" /> : <Wand2 size={15} />}
              {busy ? "AI sedang menulis…" : "Generate konten (RAG)"}
            </button>

            {f.generated && (
              <div style={{ display: "grid", gap: 12 }}>
                <div style={{ fontSize: 12.5, color: "var(--muted)", fontWeight: 700 }}>
                  PRATINJAU — {f.channel.toUpperCase()}
                </div>
                <ChannelPreview channel={f.channel} text={f.generated} />
                <div>
                  <div style={{ fontSize: 12.5, color: "var(--muted)", fontWeight: 700, marginBottom: 6 }}>
                    EDIT KONTEN SEBELUM SIMPAN
                  </div>
                  <textarea
                    style={{ width: "100%", minHeight: 150, borderRadius: 12 }}
                    value={f.generated}
                    onChange={(e) => setF({ ...f, generated: e.target.value })}
                  />
                </div>
                <div style={{ display: "flex", gap: 10 }}>
                  <button className="btn" onClick={copy}><Copy size={14} /> Salin</button>
                  <button className="btn grad" onClick={save} disabled={saved}>
                    <Save size={14} /> {saved ? "Tersimpan!" : "Simpan kampanye"}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

function ChannelPreview({ channel, text }: any) {
  const first = (text || "").slice(0, 90);
  if (channel === "whatsapp") {
    return (
      <div style={{ background: "#e5ddd5", padding: 14, borderRadius: 12 }}>
        <div className="wa-bubble">{text}</div>
      </div>
    );
  }
  if (channel === "email") {
    return (
      <div className="email-card">
        <div className="subj">✨ {first.split("\n")[0] || "Penawaran spesial untuk kamu"}</div>
        <div className="bodymail">{text}</div>
      </div>
    );
  }
  return (
    <div className="ig-card">
      <div className="visual">SMARTCOMMERCE</div>
      <div className="cap">{text}</div>
    </div>
  );
}
