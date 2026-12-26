"use client";

/** Token-based Button. Variants: primary | outline | ghost | danger.
 * Sizes: md | sm. */
import { forwardRef } from "react";

type Props = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "outline" | "ghost" | "danger";
  size?: "md" | "sm";
};

export const Button = forwardRef<HTMLButtonElement, Props>(
  ({ variant = "outline", size = "md", style, ...rest }, ref) => {
    const base: React.CSSProperties = {
      display: "inline-flex", alignItems: "center", justifyContent: "center",
      gap: 7, fontFamily: "inherit", fontWeight: 600, cursor: "pointer",
      borderRadius: "var(--r-ctl)", border: "1px solid transparent",
      transition: "all var(--t-fast)", whiteSpace: "nowrap",
      fontSize: size === "sm" ? "var(--fs-sm)" : "var(--fs-md)",
      padding: size === "sm" ? "5px 12px" : "8px 15px",
      lineHeight: 1.3,
      ...style,
    };
    const styles: Record<string, React.CSSProperties> = {
      primary: {
        background: "var(--primary)", color: "var(--on-primary)",
        borderColor: "var(--primary)",
      },
      outline: {
        background: "var(--surface)", color: "var(--text)",
        borderColor: "var(--line-strong)",
      },
      ghost: {
        background: "transparent", color: "var(--text-secondary)",
        borderColor: "transparent",
      },
      danger: {
        background: "var(--danger-soft)", color: "var(--danger)",
        borderColor: "transparent",
      },
    };
    return (
      <button
        ref={ref}
        style={{ ...base, ...styles[variant] }}
        onMouseEnter={(e) => {
          if (variant === "primary") e.currentTarget.style.background = "var(--primary-hover)";
          else if (variant !== "ghost") e.currentTarget.style.background = "var(--surface-hover)";
          else e.currentTarget.style.background = "var(--bg-subtle)";
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.background = styles[variant].background as string;
        }}
        {...rest}
      />
    );
  },
);
Button.displayName = "Button";
