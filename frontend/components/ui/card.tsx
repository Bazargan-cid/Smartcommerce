"use client";

import { forwardRef } from "react";

type CardProps = React.HTMLAttributes<HTMLDivElement> & {
  hover?: boolean; padding?: number;
};

/** Token-based panel card. radius = --r-panel, hairline border, soft shadow. */
export const Card = forwardRef<HTMLDivElement, CardProps>(
  ({ hover = false, padding = 20, style, ...rest }, ref) => (
    <div
      ref={ref}
      style={{
        background: "var(--surface)",
        border: "1px solid var(--line)",
        borderRadius: "var(--r-panel)",
        padding,
        boxShadow: "var(--shadow-sm)",
        transition: "transform var(--t-fast), box-shadow var(--t-fast), background var(--t-fast)",
        ...(hover ? { cursor: "default" } : {}),
        ...style,
      }}
      onMouseEnter={(e) => {
        if (hover) {
          e.currentTarget.style.transform = "translateY(-2px)";
          e.currentTarget.style.boxShadow = "var(--shadow-md)";
        }
      }}
      onMouseLeave={(e) => {
        if (hover) {
          e.currentTarget.style.transform = "none";
          e.currentTarget.style.boxShadow = "var(--shadow-sm)";
        }
      }}
      {...rest}
    />
  ),
);
Card.displayName = "Card";

/** Badge/Pill — semantic coloring. tone: neutral | primary | success | warning | danger */
export function Badge({
  tone = "neutral", children, style, ...rest
}: React.HTMLAttributes<HTMLSpanElement> & { tone?: string }) {
  const tones: Record<string, React.CSSProperties> = {
    neutral: { background: "var(--bg-subtle)", color: "var(--text-secondary)" },
    primary: { background: "var(--primary-soft)", color: "var(--primary)" },
    success: { background: "var(--success-soft)", color: "var(--success)" },
    warning: { background: "var(--warning-soft)", color: "var(--warning)" },
    danger: { background: "var(--danger-soft)", color: "var(--danger)" },
  };
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", gap: 5,
      padding: "2px 10px", borderRadius: 99,
      fontSize: "var(--fs-xs)", fontWeight: 600,
      whiteSpace: "nowrap", ...tones[tone] || tones.neutral, ...style,
    }} {...rest}>{children}</span>
  );
}

/** Stat — KPI card: icon, label, big tabular value, delta chip, sparkline slot. */
export function Stat({
  label, value, delta, icon, iconBg, iconColor, sparkline, children,
}: {
  label: string; value: any; delta?: number | null;
  icon?: React.ReactNode; iconBg?: string; iconColor?: string;
  sparkline?: React.ReactNode; children?: React.ReactNode;
}) {
  return (
    <Card hover style={{ display: "flex", flexDirection: "column", gap: 6, padding: 16 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <span style={{
          fontSize: "var(--fs-xs)", fontWeight: 600, color: "var(--text-muted)",
          letterSpacing: "0.04em", textTransform: "uppercase",
        }}>{label}</span>
        {icon && (
          <span style={{
            width: 34, height: 34, borderRadius: "var(--r-ctl)",
            background: iconBg || "var(--primary-soft)",
            color: iconColor || "var(--primary)",
            display: "grid", placeItems: "center", flexShrink: 0,
          }} aria-hidden="true">{icon}</span>
        )}
      </div>
      <div className="kpi-value" style={{
        fontFamily: "var(--font-display)", fontSize: "var(--fs-2xl)",
        fontWeight: 700, letterSpacing: "-0.02em",
        minHeight: 36, display: "flex", alignItems: "center",
      }}>{value}</div>
      {delta !== null && delta !== undefined && (
        <Badge tone={delta >= 0 ? "success" : "danger"} style={{ alignSelf: "flex-start" }}>
          {delta >= 0 ? "▲" : "▼"} {Math.abs(delta)}% vs prev
        </Badge>
      )}
      {sparkline && <div style={{ marginTop: "auto", height: 34 }}>{sparkline}</div>}
      {children}
    </Card>
  );
}

/** Skeleton row/card blocks. */
export function Skeleton({ rows = 3, style }: { rows?: number; style?: React.CSSProperties }) {
  return (
    <div style={style}>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="skeleton sk-row" />
      ))}
    </div>
  );
}

/** EmptyState — simple SVG mark + message + CTA action. */
export function EmptyState({
  title, message, action, icon,
}: {
  title: string; message?: string;
  action?: React.ReactNode; icon?: React.ReactNode;
}) {
  return (
    <div style={{
      textAlign: "center", padding: "var(--s10) var(--s4)",
      display: "grid", gap: "var(--s2)", justifyItems: "center",
    }}>
      <span style={{
        width: 48, height: 48, borderRadius: "var(--r-panel)",
        background: "var(--bg-subtle)", color: "var(--text-muted)",
        display: "grid", placeItems: "center",
      }} aria-hidden="true">{icon || (
        <svg width="22" height="22" viewBox="0 0 22 22" fill="none">
          <rect x="3" y="3" width="16" height="16" rx="4" stroke="currentColor" strokeWidth="1.6"/>
          <path d="M7.5 11.5l2.5 2.5 4.5-5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
      )}</span>
      <div style={{ fontWeight: 650, fontSize: "var(--fs-lg)" }}>{title}</div>
      {message && <div className="muted" style={{ maxWidth: 380, fontSize: "var(--fs-sm)" }}>{message}</div>}
      {action && <div style={{ marginTop: "var(--s2)" }}>{action}</div>}
    </div>
  );
}
