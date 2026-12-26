"use client";

/** Input, Select, filter Pill, Tabs, Sheet (drawer), Table primitives — token based. */
import { forwardRef, useEffect } from "react";
import { X } from "lucide-react";

/* ---------- Input ---------- */
export const Input = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ style, ...rest }, ref) => (
    <input ref={ref} style={{
      fontFamily: "inherit", fontSize: "var(--fs-md)", color: "var(--text)",
      padding: "8px 12px", borderRadius: "var(--r-ctl)",
      border: "1px solid var(--line-strong)", background: "var(--surface)",
      outline: "none", width: "100%", minWidth: 0,
      transition: "border-color var(--t-fast), box-shadow var(--t-fast)",
      ...style,
    }}
      onFocus={(e) => {
        e.currentTarget.style.borderColor = "var(--primary)";
        e.currentTarget.style.boxShadow = "0 0 0 3px var(--primary-soft)";
      }}
      onBlur={(e) => {
        e.currentTarget.style.borderColor = "var(--line-strong)";
        e.currentTarget.style.boxShadow = "none";
      }}
      {...rest} />
  ),
);
Input.displayName = "Input";

export function Field({ label, children, htmlFor }: {
  label: string; children: React.ReactNode; htmlFor?: string;
}) {
  return (
    <label htmlFor={htmlFor} style={{
      display: "grid", gap: 5, fontSize: "var(--fs-xs)", color: "var(--text-secondary)",
      fontWeight: 600,
    }}>
      {label}
      {children}
    </label>
  );
}

/* ---------- Select ---------- */
export const Select = forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  ({ style, ...rest }, ref) => (
    <select ref={ref} style={{
      fontFamily: "inherit", fontSize: "var(--fs-md)", color: "var(--text)",
      padding: "8px 12px", borderRadius: "var(--r-ctl)",
      border: "1px solid var(--line-strong)", background: "var(--surface)",
      outline: "none", width: "100%", minWidth: 0,
      ...style,
    }} {...rest} />
  ),
);
Select.displayName = "Select";

/* ---------- Filter Pill (chip toggle) ---------- */
export function Pill({
  on, children, ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { on?: boolean }) {
  return (
    <button style={{
      fontSize: "var(--fs-sm)", padding: "5px 12px", borderRadius: 99,
      fontWeight: 600, border: "1px solid var(--line)", fontFamily: "inherit",
      cursor: "pointer", whiteSpace: "nowrap",
      transition: "all var(--t-fast)",
      background: on ? "var(--primary)" : "var(--surface)",
      color: on ? "var(--on-primary)" : "var(--text-secondary)",
      borderColor: on ? "var(--primary)" : "var(--line)",
    }}
      onMouseEnter={(e) => { if (!on) e.currentTarget.style.background = "var(--surface-hover)"; }}
      onMouseLeave={(e) => { if (!on) e.currentTarget.style.background = "var(--surface)"; }}
      aria-pressed={on}
      {...rest}>{children}</button>
  );
}

export function PillRow({ children, style }: {
  children: React.ReactNode; style?: React.CSSProperties;
}) {
  return (
    <div style={{
      display: "flex", gap: "var(--s2)", flexWrap: "wrap", alignItems: "center",
      ...style,
    }}>{children}</div>
  );
}

/* ---------- Tabs ---------- */
export function Tabs({
  tabs, active, onChange,
}: {
  tabs: { key: string; label: string; count?: number }[];
  active: string; onChange: (key: string) => void;
}) {
  return (
    <div role="tablist" style={{
      display: "inline-flex", gap: 2, padding: 3,
      background: "var(--bg-subtle)", borderRadius: "var(--r-ctl)",
    }}>
      {tabs.map((t) => (
        <button key={t.key} role="tab" aria-selected={active === t.key}
          onClick={() => onChange(t.key)}
          style={{
            fontSize: "var(--fs-sm)", fontWeight: 600, padding: "6px 14px",
            borderRadius: "calc(var(--r-ctl) - 3px)", border: "none",
            cursor: "pointer", fontFamily: "inherit",
            transition: "all var(--t-fast)",
            background: active === t.key ? "var(--surface)" : "transparent",
            color: active === t.key ? "var(--text)" : "var(--text-muted)",
            boxShadow: active === t.key ? "var(--shadow-sm)" : "none",
            display: "inline-flex", gap: 6, alignItems: "center",
          }}>
          {t.label}
          {t.count !== undefined && (
            <span className="num" style={{
              fontSize: "var(--fs-xs)", background: "var(--bg-subtle)",
              color: "var(--text-muted)", padding: "1px 7px", borderRadius: 99,
            }}>{t.count}</span>
          )}
        </button>
      ))}
    </div>
  );
}

/* ---------- Sheet (side drawer) ---------- */
export function Sheet({
  open, onClose, title, children, width = 460,
}: {
  open: boolean; onClose: () => void; title: string;
  children: React.ReactNode; width?: number;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    if (open) window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <>
      <div onClick={onClose} style={{
        position: "fixed", inset: 0, background: "rgba(10, 12, 16, 0.45)",
        zIndex: 49, animation: "fadeUp var(--t-fast) both",
      }} aria-hidden="true" />
      <div role="dialog" aria-modal="true" aria-label={title} style={{
        position: "fixed", top: 0, right: 0, bottom: 0,
        width: `min(${width}px, 92vw)`, background: "var(--surface)",
        zIndex: 50, boxShadow: "var(--shadow-panel)",
        display: "flex", flexDirection: "column",
        borderTopLeftRadius: "var(--r-panel)", borderBottomLeftRadius: "var(--r-panel)",
        animation: "sheetIn var(--t-med) cubic-bezier(0.2, 0.8, 0.2, 1) both",
      }}>
        <style>{`@keyframes sheetIn { from { transform: translateX(40px); opacity: 0; } to { transform: none; opacity: 1; } }`}</style>
        <div style={{
          display: "flex", justifyContent: "space-between", alignItems: "center",
          padding: "var(--s4) var(--s5)", borderBottom: "1px solid var(--line)",
          flexShrink: 0,
        }}>
          <h2>{title}</h2>
          <button onClick={onClose} aria-label="Close"
            style={{
              background: "none", border: "none", cursor: "pointer",
              color: "var(--text-muted)", padding: 6, borderRadius: "var(--r-ctl)",
              display: "inline-flex",
            }}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <div style={{
          padding: "var(--s5)", overflowY: "auto", flex: 1,
          overscrollBehavior: "contain",
        }}>{children}</div>
      </div>
    </>
  );
}

/* ---------- Table primitives ---------- */
export function TableWrap({ children, style }: {
  children: React.ReactNode; style?: React.CSSProperties;
}) {
  return (
    <div style={{
      border: "1px solid var(--line)", borderRadius: "var(--r-panel)",
      background: "var(--surface)", overflowX: "auto", boxShadow: "var(--shadow-sm)",
      ...style,
    }}>{children}</div>
  );
}

export function Th({ children, style }: {
  children?: React.ReactNode; style?: React.CSSProperties;
}) {
  return (
    <th style={{
      textAlign: "left", fontSize: "var(--fs-xs)", color: "var(--text-muted)",
      padding: "10px 12px", borderBottom: "1px solid var(--line)",
      textTransform: "uppercase", letterSpacing: "0.04em", fontWeight: 600,
      position: "sticky", top: 0, background: "var(--surface)",
      ...style,
    }}>{children}</th>
  );
}

export function Td({ children, style, ...rest }: React.TdHTMLAttributes<HTMLTableCellElement>) {
  return (
    <td style={{
      padding: "10px 12px", borderBottom: "1px solid var(--line)",
      fontSize: "var(--fs-md)", ...style,
    }} {...rest}>{children}</td>
  );
}
